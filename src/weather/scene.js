// DERIVED SCENE STATE — the core abstraction.
// Pure, DOM-free transform: raw weather + astronomy -> normalized render params.
// The render layer must never read raw weather/API fields, only what this returns.

import { getPosition } from 'suncalc'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (a, b, t) => a + (b - a) * t

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHex([r, g, b]) {
  const toHex = (c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  return rgbToHex([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)])
}

// Ordered sky backdrops, indexed 0..4. skyFrom/skyTo below are indices into
// this array — the render layer maps an index to an actual asset path.
export const SKY_IMAGES = [
  '/images/Distant_stars_in_night_sky_202608271027.jpeg', // 0 — deep night
  '/images/Distant_stars_in_night_sky_202608271026.jpeg', // 1 — night / twilight
  '/images/Dawn_sky_gradient_background_202608271026.jpeg', // 2 — dawn
  '/images/Dawn_sky_gradient_background_202608271030.jpeg', // 3 — day
  '/images/Dusk_sky_gradient_background_202608271025.jpeg', // 4 — dusk
]

// Elevation control points, ascending. Rising and setting share the deep
// night/night/day stops but diverge at the twilight step (dawn vs dusk),
// since the same elevation occurs once on the way up and once on the way
// down but should read as a different image each time.
const SKY_KEYFRAMES_RISING = [
  { at: -18, index: 0 },
  { at: -8, index: 1 },
  { at: -2, index: 2 },
  { at: 10, index: 3 },
]
const SKY_KEYFRAMES_SETTING = [
  { at: -18, index: 0 },
  { at: -8, index: 1 },
  { at: -2, index: 4 },
  { at: 10, index: 3 },
]

function getSkyBlend(sunElevation, isRising) {
  const keyframes = isRising ? SKY_KEYFRAMES_RISING : SKY_KEYFRAMES_SETTING
  const first = keyframes[0]
  const last = keyframes[keyframes.length - 1]

  if (sunElevation <= first.at) return { skyFrom: first.index, skyTo: first.index, skyBlend: 0 }
  if (sunElevation >= last.at) return { skyFrom: last.index, skyTo: last.index, skyBlend: 0 }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const from = keyframes[i]
    const to = keyframes[i + 1]
    if (sunElevation >= from.at && sunElevation <= to.at) {
      const skyBlend = (sunElevation - from.at) / (to.at - from.at)
      return { skyFrom: from.index, skyTo: to.index, skyBlend }
    }
  }
  return { skyFrom: last.index, skyTo: last.index, skyBlend: 0 }
}

// Warm/orange near the horizon, pale and bright once the sun is well up.
const SUN_CORE_LOW = '#ffd9a0'
const SUN_MID_LOW = '#ff9550'
const SUN_CORE_HIGH = '#fffef6'
const SUN_MID_HIGH = '#fff2c4'

function getSunGradient(sunElevation) {
  const t = clamp(sunElevation / 50, 0, 1)
  const core = lerpColor(SUN_CORE_LOW, SUN_CORE_HIGH, t)
  const mid = lerpColor(SUN_MID_LOW, SUN_MID_HIGH, t)
  return `radial-gradient(circle, ${core} 0%, ${mid} 45%, rgba(255, 255, 255, 0) 75%)`
}

function getSunOpacity(sunElevation, cloudDensity) {
  const horizonFade = clamp((sunElevation + 4) / 8, 0, 1)
  const cloudFade = clamp(1 - cloudDensity * 0.9, 0, 1)
  return clamp(horizonFade * cloudFade, 0, 1)
}

function getSunPosition(sunAzimuth, sunElevation) {
  const sunX = (((sunAzimuth % 360) + 360) % 360) / 360
  const sunY = 1 - (clamp(sunElevation, -90, 90) + 90) / 180
  return { sunX, sunY }
}

// WMO weather codes (https://open-meteo.com/en/docs) grouped by precipitation type.
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86])
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99])

// Minimum intensity implied by the weather code alone, so a light drizzle
// still shows *some* particles even if the reported precipitation is ~0mm.
const CODE_INTENSITY_FLOOR = {
  51: 0.2, 56: 0.2, 61: 0.2, 66: 0.2, 71: 0.2, 80: 0.2, 85: 0.2,
  53: 0.5, 57: 0.5, 63: 0.5, 73: 0.5, 81: 0.5,
  55: 0.8, 65: 0.8, 67: 0.8, 75: 0.8, 77: 0.6, 82: 0.8, 86: 0.8,
  95: 0.7, 96: 0.9, 99: 0.9,
}

function getPrecip(weatherCode, temperature) {
  if (SNOW_CODES.has(weatherCode)) return 'snow'
  if (RAIN_CODES.has(weatherCode)) {
    // Freezing rain, or plain rain codes reported while below freezing, falls as snow.
    return temperature <= 0 ? 'snow' : 'rain'
  }
  return 'none'
}

function getPrecipIntensity(weatherCode, precipitationMm) {
  const fromAmount = clamp(precipitationMm / 10, 0, 1)
  const floor = CODE_INTENSITY_FLOOR[weatherCode] ?? 0
  return Math.max(fromAmount, precipitationMm > 0 ? floor : 0)
}

/**
 * Derives normalized scene render parameters from raw weather + astronomy.
 * Pure function: no DOM, no canvas, no side effects — safe to unit test directly.
 *
 * @param {{ weather: object, lat: number, lon: number, date?: Date }} input
 */
export function deriveScene({ weather, lat, lon, date = new Date() }) {
  const sunPos = getPosition(date, lat, lon)
  // This suncalc build already returns a north-based compass bearing in
  // degrees (0 = N, 90 = E) and altitude in degrees — no unit conversion.
  const sunElevation = sunPos.altitude
  const sunAzimuth = sunPos.azimuth

  // Sun east of south (azimuth < 180) is climbing toward/through morning;
  // west of south is descending toward/through evening. Used only to pick
  // dawn vs dusk imagery at matching elevations, not exposed to the renderer.
  const isRising = sunAzimuth < 180

  const cloudDensity = clamp((weather.cloud_cover ?? 0) / 100, 0, 1)

  const weatherCode = weather.weather_code ?? 0
  const temperature = weather.temperature_2m ?? 15
  const precipitationMm = weather.precipitation ?? 0

  const precip = getPrecip(weatherCode, temperature)
  const precipIntensity = precip === 'none' ? 0 : getPrecipIntensity(weatherCode, precipitationMm)

  // No wind direction is fetched (out of scope per data layer), so drift is
  // derived purely from wind speed magnitude; sign is reserved for a future
  // direction-aware data source.
  const windSpeed = weather.wind_speed_10m ?? 0
  const windDrift = clamp(windSpeed / 15, 0, 2)

  return {
    ...getSkyBlend(sunElevation, isRising),
    sunGradient: getSunGradient(sunElevation),
    sunOpacity: getSunOpacity(sunElevation, cloudDensity),
    ...getSunPosition(sunAzimuth, sunElevation),
    cloudDensity,
    precip,
    precipIntensity,
    windDrift,
  }
}
