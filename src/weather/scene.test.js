import { describe, expect, it } from 'vitest'
import { deriveScene, SKY_IMAGES } from './scene.js'

// London — far enough from the equator/date line to give clearly-signed
// sun elevations for a fixed UTC date/time.
const LAT = 51.5
const LON = -0.13

describe('deriveScene', () => {
  it('midnight, clear sky -> deep night sky, sun hidden, no precipitation', () => {
    const scene = deriveScene({
      weather: {
        weather_code: 0,
        cloud_cover: 0,
        precipitation: 0,
        wind_speed_10m: 5,
        temperature_2m: 5,
        is_day: 0,
      },
      lat: LAT,
      lon: LON,
      date: new Date('2026-01-15T00:00:00Z'),
    })

    expect(scene.skyFrom).toBe(0)
    expect(scene.skyTo).toBe(0)
    expect(scene.skyBlend).toBe(0)
    expect(scene.sunOpacity).toBe(0)
    expect(scene.cloudDensity).toBe(0)
    expect(scene.precip).toBe('none')
    expect(scene.precipIntensity).toBe(0)
  })

  it('noon, clear sky -> day sky, sun fully visible, no precipitation', () => {
    const scene = deriveScene({
      weather: {
        weather_code: 0,
        cloud_cover: 0,
        precipitation: 0,
        wind_speed_10m: 5,
        temperature_2m: 22,
        is_day: 1,
      },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(scene.skyFrom).toBe(3)
    expect(scene.skyTo).toBe(3)
    expect(scene.skyBlend).toBe(0)
    expect(scene.sunOpacity).toBe(1)
    expect(scene.cloudDensity).toBe(0)
    expect(scene.precip).toBe('none')
  })

  it('sunrise-side twilight blends between two adjacent, distinct sky images', () => {
    // ~-3.2 deg elevation sits strictly between the -8 and -2 rising keyframes.
    const scene = deriveScene({
      weather: { weather_code: 0, cloud_cover: 0, precipitation: 0, wind_speed_10m: 0, temperature_2m: 10 },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T03:18:00Z'),
    })

    expect(scene.skyFrom).not.toBe(scene.skyTo)
    expect(scene.skyBlend).toBeGreaterThan(0)
    expect(scene.skyBlend).toBeLessThan(1)
  })

  it('exposes indices that resolve to real sky assets', () => {
    const scene = deriveScene({
      weather: { weather_code: 0, cloud_cover: 0, precipitation: 0, wind_speed_10m: 0, temperature_2m: 10 },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(SKY_IMAGES[scene.skyFrom]).toBeTypeOf('string')
    expect(SKY_IMAGES[scene.skyTo]).toBeTypeOf('string')
  })

  it('sun fades out as cloud cover rises, even with the sun high up', () => {
    const clear = deriveScene({
      weather: { weather_code: 3, cloud_cover: 0, precipitation: 0, wind_speed_10m: 0, temperature_2m: 20 },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })
    const overcast = deriveScene({
      weather: { weather_code: 3, cloud_cover: 100, precipitation: 0, wind_speed_10m: 0, temperature_2m: 20 },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(overcast.sunOpacity).toBeLessThan(clear.sunOpacity)
  })

  it('sunGradient is a CSS radial-gradient and sun position is screen-relative', () => {
    const scene = deriveScene({
      weather: { weather_code: 0, cloud_cover: 0, precipitation: 0, wind_speed_10m: 0, temperature_2m: 20 },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(scene.sunGradient).toMatch(/^radial-gradient\(/)
    expect(scene.sunX).toBeGreaterThanOrEqual(0)
    expect(scene.sunX).toBeLessThanOrEqual(1)
    expect(scene.sunY).toBeGreaterThanOrEqual(0)
    expect(scene.sunY).toBeLessThanOrEqual(1)
  })

  it('overcast with rain -> full cloud cover, rain particles', () => {
    const scene = deriveScene({
      weather: {
        weather_code: 63, // rain
        cloud_cover: 100,
        precipitation: 2.5,
        wind_speed_10m: 10,
        temperature_2m: 12,
        is_day: 1,
      },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(scene.cloudDensity).toBe(1)
    expect(scene.precip).toBe('rain')
    expect(scene.precipIntensity).toBeGreaterThan(0)
    expect(scene.precipIntensity).toBeLessThanOrEqual(1)
    expect(scene.windDrift).toBeGreaterThan(0)
  })

  it('overcast with snow -> full cloud cover, snow particles', () => {
    const scene = deriveScene({
      weather: {
        weather_code: 75, // heavy snow
        cloud_cover: 90,
        precipitation: 1.5,
        wind_speed_10m: 3,
        temperature_2m: -2,
        is_day: 1,
      },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(scene.cloudDensity).toBeCloseTo(0.9, 5)
    expect(scene.precip).toBe('snow')
    expect(scene.precipIntensity).toBeGreaterThan(0)
  })

  it('classifies rain-coded precipitation as snow when below freezing', () => {
    const scene = deriveScene({
      weather: {
        weather_code: 61, // "rain" code, but reported below 0°C
        cloud_cover: 80,
        precipitation: 1,
        wind_speed_10m: 2,
        temperature_2m: -1,
        is_day: 1,
      },
      lat: LAT,
      lon: LON,
      date: new Date('2026-06-21T12:00:00Z'),
    })

    expect(scene.precip).toBe('snow')
  })
})
