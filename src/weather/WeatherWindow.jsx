import { useEffect, useRef, useState } from 'react'
import Scene from './Scene.jsx'
import { deriveScene } from './scene.js'
import { getCoordsFromGeolocation, getWeather, searchCity } from './data.js'

const REFRESH_INTERVAL_MS = 10 * 60 * 1000
const SEARCH_DEBOUNCE_MS = 350

// window_frame.png is a 768x1376 arched frame with a translucent glass pane.
// This traces the inner edge of that glass so the scene behind it is clipped
// to the pane instead of showing as a rectangle poking out past the arch.
const WINDOW_ASPECT_RATIO = '768 / 1376'
const WINDOW_GLASS_CLIP_PATH = 'polygon(50% 8%, 83% 19%, 83% 66%, 15% 66%, 15% 19%)'

const WEATHER_CODE_LABELS = {
  0: 'Clear sky',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light rain showers',
  81: 'Rain showers',
  82: 'Violent rain showers',
  85: 'Light snow showers',
  86: 'Snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with heavy hail',
}

function conditionLabel(weatherCode) {
  return WEATHER_CODE_LABELS[weatherCode] ?? 'Unknown'
}

export default function WeatherWindow() {
  const [place, setPlace] = useState(null) // { name, lat, lon }
  const [weather, setWeather] = useState(null)
  const [scene, setScene] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [showResults, setShowResults] = useState(false)

  const debounceRef = useRef(null)

  // Debounced city search as the user types.
  useEffect(() => {
    clearTimeout(debounceRef.current)
    if (!query.trim()) {
      setResults([])
      setSearching(false)
      return
    }

    setSearching(true)
    debounceRef.current = setTimeout(async () => {
      try {
        const found = await searchCity(query)
        setResults(found)
      } catch {
        setResults([])
      } finally {
        setSearching(false)
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => clearTimeout(debounceRef.current)
  }, [query])

  // Fetch (and periodically refresh) weather whenever the place changes.
  useEffect(() => {
    if (!place) return

    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const current = await getWeather(place.lat, place.lon)
        if (cancelled) return
        setWeather(current)
        setScene(
          deriveScene({ weather: current, lat: place.lat, lon: place.lon, date: new Date() }),
        )
      } catch {
        if (!cancelled) setError('Could not load weather for this location.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    const interval = setInterval(load, REFRESH_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [place])

  function handleSelectResult(result) {
    setPlace({ name: `${result.name}, ${result.country}`, lat: result.lat, lon: result.lon })
    setQuery('')
    setResults([])
    setShowResults(false)
  }

  async function handleUseMyLocation() {
    setLocating(true)
    setError(null)
    try {
      const { lat, lon } = await getCoordsFromGeolocation()
      setPlace({ name: 'My location', lat, lon })
    } catch (err) {
      setError(err.message)
    } finally {
      setLocating(false)
    }
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden text-white">
      {/* ROOM — wall + baseboard the window sits on */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 60% at 68% 42%, rgba(255,255,255,0.06), transparent 65%),' +
            'linear-gradient(180deg, #2c241f 0%, #241d19 55%, #1a1512 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0"
        style={{
          height: '9%',
          background: 'linear-gradient(180deg, #3d2b1f 0%, #2a1d15 100%)',
          boxShadow: '0 -6px 18px rgba(0,0,0,0.35)',
        }}
      />

      {/* WINDOW — big, right-aligned, allowed to run taller than the viewport */}
      <div
        className="absolute"
        style={{
          right: '4vw',
          top: '50%',
          transform: 'translateY(-50%)',
          height: '125vh',
          aspectRatio: WINDOW_ASPECT_RATIO,
          filter: 'drop-shadow(0 30px 70px rgba(0,0,0,0.55))',
        }}
      >
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: WINDOW_GLASS_CLIP_PATH }}
        >
          <Scene scene={scene} />
        </div>
        <img
          src="/images/window_frame.png"
          alt=""
          className="absolute inset-0 h-full w-full"
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        />
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
        <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-2 self-start">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setShowResults(true)
              }}
              onFocus={() => setShowResults(true)}
              placeholder="Search a city…"
              className="w-full rounded-full bg-white/10 px-4 py-2 text-sm text-white placeholder-white/60 backdrop-blur-md outline-none ring-1 ring-white/20 focus:ring-white/50"
            />
            {showResults && (searching || results.length > 0) && (
              <ul className="absolute left-0 right-0 top-full mt-2 max-h-64 overflow-auto rounded-2xl bg-black/60 backdrop-blur-md ring-1 ring-white/10">
                {searching && (
                  <li className="px-4 py-2 text-sm text-white/60">Searching…</li>
                )}
                {!searching &&
                  results.map((r, i) => (
                    <li key={`${r.name}-${r.lat}-${r.lon}-${i}`}>
                      <button
                        type="button"
                        onClick={() => handleSelectResult(r)}
                        className="block w-full px-4 py-2 text-left text-sm hover:bg-white/10"
                      >
                        {r.name}
                        <span className="text-white/50">, {r.country}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="w-fit rounded-full bg-white/10 px-4 py-2 text-sm backdrop-blur-md ring-1 ring-white/20 hover:bg-white/20 disabled:opacity-50"
          >
            {locating ? 'Locating…' : 'Use my location'}
          </button>

          {error && (
            <p className="w-fit rounded-2xl bg-red-950/60 px-4 py-2 text-sm text-red-100 backdrop-blur-md ring-1 ring-red-400/30">
              {error}
            </p>
          )}
        </div>

        {place && (
          <div className="pointer-events-auto self-start rounded-2xl bg-black/30 px-4 py-3 backdrop-blur-md ring-1 ring-white/10">
            <p className="text-lg font-medium">{place.name}</p>
            {loading && !weather && <p className="text-sm text-white/70">Loading weather…</p>}
            {weather && (
              <p className="text-sm text-white/80">
                {Math.round(weather.temperature_2m)}°C — {conditionLabel(weather.weather_code)}
              </p>
            )}
          </div>
        )}

        {!place && !error && (
          <p className="pointer-events-none self-start text-sm text-white/60">
            Search a city or use your location to begin.
          </p>
        )}
      </div>
    </div>
  )
}
