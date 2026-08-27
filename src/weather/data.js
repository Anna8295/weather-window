// DATA LAYER — talks to the outside world (geolocation, Open-Meteo APIs).
// Returns raw values only. No derived/render logic belongs here.

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

/**
 * Resolves the browser's geolocation to {lat, lon}.
 * Rejects with an Error carrying a human-readable message on denial/failure.
 */
export function getCoordsFromGeolocation() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported by this browser.'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        })
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new Error('Location access was denied.'))
        } else {
          reject(new Error('Could not determine your location.'))
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  })
}

/**
 * Searches Open-Meteo's geocoding API for a city name.
 * Returns an array of {name, country, lat, lon}.
 */
export async function searchCity(name) {
  const query = name.trim()
  if (!query) return []

  const url = new URL(GEOCODING_URL)
  url.searchParams.set('name', query)
  url.searchParams.set('count', '5')
  url.searchParams.set('language', 'en')
  url.searchParams.set('format', 'json')

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('City search failed.')
  }

  const data = await response.json()
  return (data.results ?? []).map((result) => ({
    name: result.name,
    country: result.country,
    lat: result.latitude,
    lon: result.longitude,
  }))
}

/**
 * Fetches current weather conditions for a coordinate pair.
 * Returns the raw Open-Meteo `current` object.
 */
export async function getWeather(lat, lon) {
  const url = new URL(FORECAST_URL)
  url.searchParams.set('latitude', lat)
  url.searchParams.set('longitude', lon)
  url.searchParams.set(
    'current',
    [
      'weather_code',
      'cloud_cover',
      'precipitation',
      'wind_speed_10m',
      'temperature_2m',
      'is_day',
    ].join(','),
  )

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Weather lookup failed.')
  }

  const data = await response.json()
  if (!data.current) {
    throw new Error('Weather data unavailable for this location.')
  }

  return data.current
}
