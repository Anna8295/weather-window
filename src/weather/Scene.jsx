// RENDER LAYER — draws derived scene params as layered DOM/CSS.
// Reads ONLY the props below (never raw weather). Swappable: a future
// renderer can implement the same `scene` prop shape.

import { useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { SKY_IMAGES } from './scene.js'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const clamp01 = (value) => clamp(value, 0, 1)
const lerp = (a, b, t) => a + (b - a) * t
const randRange = (min, max) => min + Math.random() * (max - min)

const CLOUD_SRCS = ['/images/cloud-Photoroom.png', '/images/light_cloud-Photoroom.png']
const SNOWFLAKE_SRCS = [
  '/images/snowflake-Photoroom.png',
  '/images/snowflake2-Photoroom.png',
  '/images/snowflake3-Photoroom.png',
]

const MAX_CLOUDS = 10
const MIN_RAIN = 30
const MAX_RAIN = 60
const MIN_SNOW = 20
const MAX_SNOW = 70

// Rendered before the first scene arrives: a quiet, empty deep-night sky.
const DEFAULT_SCENE = {
  skyFrom: 0,
  skyTo: 0,
  skyBlend: 0,
  sunGradient: 'radial-gradient(circle, rgba(255,255,255,0) 0%, rgba(255,255,255,0) 100%)',
  sunOpacity: 0,
  sunX: 0.5,
  sunY: 0.5,
  cloudDensity: 0,
  precip: 'none',
  precipIntensity: 0,
  windDrift: 0,
}

const ANIMATED_DEFAULTS = { skyBlend: 0, sunOpacity: 0, cloudsOpacity: 0, rainOpacity: 0, snowOpacity: 0 }

function makeClouds() {
  return Array.from({ length: MAX_CLOUDS }, (_, i) => ({
    id: i,
    src: CLOUD_SRCS[i % CLOUD_SRCS.length],
    top: randRange(4, 42),
    scale: randRange(0.55, 1.45),
    duration: randRange(50, 110),
    delay: -randRange(0, 100),
    baseOpacity: randRange(0.55, 1),
  }))
}

function makeRainDrops() {
  return Array.from({ length: MAX_RAIN }, () => ({
    left: randRange(0, 100),
    height: randRange(60, 130),
    width: randRange(1.5, 3),
    speedJitter: randRange(0.85, 1.2),
    delaySeed: Math.random(),
    baseOpacity: randRange(0.35, 0.85),
  }))
}

function makeSnowflakes() {
  return Array.from({ length: MAX_SNOW }, () => ({
    src: SNOWFLAKE_SRCS[Math.floor(Math.random() * SNOWFLAKE_SRCS.length)],
    left: randRange(0, 100),
    size: randRange(10, 26),
    duration: randRange(7, 16),
    delaySeed: Math.random(),
    swayA: randRange(8, 26),
    swayB: -randRange(8, 26),
    baseOpacity: randRange(0.5, 0.95),
  }))
}

export default function Scene({ scene }) {
  const s = scene ?? DEFAULT_SCENE

  // Randomized once per mount so particles/clouds don't reshuffle on every render.
  const clouds = useMemo(() => makeClouds(), [])
  const rainDrops = useMemo(() => makeRainDrops(), [])
  const snowflakes = useMemo(() => makeSnowflakes(), [])

  const skyToRef = useRef(null)
  const sunRef = useRef(null)
  const cloudsLayerRef = useRef(null)
  const rainLayerRef = useRef(null)
  const snowLayerRef = useRef(null)
  const animatedRef = useRef({ ...ANIMATED_DEFAULTS })
  const tweenRef = useRef(null)

  // Ease the fading values toward the latest derived scene instead of
  // snapping. Falling/drifting motion itself stays pure CSS (see index.css).
  useEffect(() => {
    if (!scene) return

    const target = {
      skyBlend: scene.skyBlend,
      sunOpacity: scene.sunOpacity,
      cloudsOpacity: clamp01(scene.cloudDensity),
      rainOpacity: scene.precip === 'rain' ? scene.precipIntensity : 0,
      snowOpacity: scene.precip === 'snow' ? scene.precipIntensity : 0,
    }

    tweenRef.current?.kill()
    tweenRef.current = gsap.to(animatedRef.current, {
      ...target,
      duration: 3,
      ease: 'sine.inOut',
      overwrite: true,
      onUpdate: () => {
        const a = animatedRef.current
        if (skyToRef.current) skyToRef.current.style.opacity = a.skyBlend
        if (sunRef.current) sunRef.current.style.opacity = a.sunOpacity
        if (cloudsLayerRef.current) cloudsLayerRef.current.style.opacity = a.cloudsOpacity
        if (rainLayerRef.current) rainLayerRef.current.style.opacity = a.rainOpacity
        if (snowLayerRef.current) snowLayerRef.current.style.opacity = a.snowOpacity
      },
    })

    return () => tweenRef.current?.kill()
  }, [scene])

  const cloudCount = Math.round(clamp01(s.cloudDensity) * MAX_CLOUDS)
  const visibleClouds = clouds.slice(0, cloudCount)

  const rainCount =
    s.precip === 'rain' ? Math.round(lerp(MIN_RAIN, MAX_RAIN, clamp01(s.precipIntensity))) : 0
  const visibleRain = rainDrops.slice(0, rainCount)
  const rainDuration = lerp(1.3, 0.5, clamp01(s.precipIntensity))
  const rainTiltDeg = clamp(s.windDrift, 0, 2) * 9

  const snowCount =
    s.precip === 'snow' ? Math.round(lerp(MIN_SNOW, MAX_SNOW, clamp01(s.precipIntensity))) : 0
  const visibleSnow = snowflakes.slice(0, snowCount)
  const snowTiltDeg = clamp(s.windDrift, 0, 2) * 5

  return (
    <div className="absolute inset-0 h-full w-full overflow-hidden">
      {/* SKY — two cross-fading backdrops */}
      <img
        src={SKY_IMAGES[s.skyFrom]}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
      />
      <img
        ref={skyToRef}
        src={SKY_IMAGES[s.skyTo]}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        style={{ opacity: 0 }}
      />

      {/* SUN */}
      <div
        ref={sunRef}
        className="absolute rounded-full"
        style={{
          left: `${s.sunX * 100}%`,
          top: `${s.sunY * 100}%`,
          width: '14vmin',
          height: '14vmin',
          transform: 'translate(-50%, -50%)',
          background: s.sunGradient,
          filter: 'blur(3px)',
          boxShadow: '0 0 10vmin 3vmin rgba(255, 244, 214, 0.22)',
          opacity: 0,
          pointerEvents: 'none',
        }}
      />

      {/* CLOUDS */}
      <div
        ref={cloudsLayerRef}
        className="absolute inset-0"
        style={{ opacity: 0, pointerEvents: 'none' }}
      >
        {visibleClouds.map((cloud) => (
          <img
            key={cloud.id}
            src={cloud.src}
            alt=""
            style={{
              position: 'absolute',
              top: `${cloud.top}%`,
              left: 0,
              width: `${180 * cloud.scale}px`,
              opacity: cloud.baseOpacity,
              animation: `weather-cloud-drift ${cloud.duration}s linear infinite`,
              animationDelay: `${cloud.delay}s`,
              willChange: 'transform',
            }}
          />
        ))}
      </div>

      {/* RAIN */}
      <div
        ref={rainLayerRef}
        className="absolute inset-0"
        style={{
          opacity: 0,
          transform: `rotate(${rainTiltDeg}deg)`,
          pointerEvents: 'none',
        }}
      >
        {visibleRain.map((drop, i) => {
          const duration = rainDuration * drop.speedJitter
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: 0,
                left: `${drop.left}%`,
                width: `${drop.width}px`,
                height: `${drop.height}px`,
                opacity: drop.baseOpacity,
                background:
                  'linear-gradient(to bottom, rgba(210,225,255,0), rgba(210,225,255,0.85), rgba(210,225,255,0))',
                animation: `weather-rain-fall ${duration}s linear infinite`,
                animationDelay: `${-drop.delaySeed * duration}s`,
                willChange: 'transform',
              }}
            />
          )
        })}
      </div>

      {/* SNOW */}
      <div
        ref={snowLayerRef}
        className="absolute inset-0"
        style={{
          opacity: 0,
          transform: `rotate(${snowTiltDeg}deg)`,
          pointerEvents: 'none',
        }}
      >
        {visibleSnow.map((flake, i) => (
          <img
            key={i}
            src={flake.src}
            alt=""
            style={{
              position: 'absolute',
              top: 0,
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              opacity: flake.baseOpacity,
              '--sway-a': `${flake.swayA}px`,
              '--sway-b': `${flake.swayB}px`,
              animation: `weather-snow-fall ${flake.duration}s linear infinite`,
              animationDelay: `${-flake.delaySeed * flake.duration}s`,
              willChange: 'transform',
            }}
          />
        ))}
      </div>
    </div>
  )
}
