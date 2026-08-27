# weather-window

A weather app that renders current conditions as a layered scene — sky, sun,
clouds, rain, and snow — viewed through a window frame.

- **`src/weather/data.js`** — talks to Open-Meteo (geolocation, city search, forecast).
- **`src/weather/scene.js`** — pure `deriveScene` transform: raw weather + astronomy → normalized render params.
- **`src/weather/Scene.jsx`** — layered DOM/CSS renderer (sky cross-fade, sun glow, drifting clouds, falling rain/snow), driven only by `deriveScene`'s output.
- **`src/weather/WeatherWindow.jsx`** — page shell: search UI, room/wall background, and the window frame the scene sits behind.

## Develop

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```
