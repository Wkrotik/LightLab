# LightLab

**A browser-based 2D optical bench for exploring how light actually behaves.**

[![MIT License](https://img.shields.io/github/license/Wkrotik/lightlab?color=d3a054)](LICENSE)
[![Deploy](https://img.shields.io/github/actions/workflow/status/Wkrotik/lightlab/deploy.yml?branch=main&label=build)](https://github.com/Wkrotik/lightlab/actions/workflows/deploy.yml)
[![React](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)

[**Open the live bench**](https://wkrotik.github.io/lightlab/) · [Report an issue](https://github.com/Wkrotik/lightlab/issues)

![LightLab optical bench](docs/lightlab.jpeg)

LightLab is a compact optical laboratory that runs entirely in the browser. Place emitters and optics on a millimetre-scale bench, then inspect the traced rays, detector profiles, wave patterns, and interaction events as you change the setup.

## What it does

- **Build on a bench.** Point, spot, area, laser, collimated, directional, solar, and RGB sources; mirrors, lenses, prisms, glass, filters, diffusers, slits, blockers, and detector screens.
- **Trace real paths.** Snell refraction, Fresnel reflection/transmission, total internal reflection, Abbe dispersion, Beer-Lambert absorption, polarisation, roughness, and inverse-square falloff.
- **See the result while you drag.** Live tracing runs in a Web Worker, so the interface stays responsive. Turn it off in the simulation settings if you prefer trace-on-drop.
- **Measure.** Irradiance probes, distance and angle tools, detector cross-sections, far-field interference patterns, heatmaps, and an interaction log.
- **Learn by doing.** Twelve worked scenes come with equations, assumptions, and a short explanation of the physics.
- **Keep a workspace.** Resizable panels, undo/redo, autosave, project save/open, and full-resolution PNG export.

## Quick start

```bash
git clone https://github.com/Wkrotik/lightlab.git
cd lightlab
npm install
npm run dev
```

Open `http://localhost:5173`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the physics and engine test suite |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run oxlint |

## Using the bench

- Drag a source or component from the library, or click it to place it at the centre of the view.
- Select anything on the bench to edit its geometry, spectrum, material, and orientation in the inspector.
- Toggle **Simulation & rendering settings** from the sliders button at the top-right of the canvas. This is where quality, spectral samples, bounces, live tracing, exposure, and overlays live.
- Open the experiment guide from the book button, or press `?` for the full shortcut list.
- Pan with the middle mouse button or by dragging empty canvas. Zoom with the wheel; press `F` to fit the bench.

## How it works

```
src/
  engine/           physics, scene model, experiment presets
    optics.ts       Snell, Fresnel, TIR, Abbe dispersion, lens and slit equations
    raytracer.ts    emitters, ray propagation, dielectric splitting
    illumination.ts detector profiles, irradiance, wave patterns, heatmaps
    geometry.ts     materials, object factories, 2D surface compilation
    simulate.ts     compile once, trace, summarize
    simulation.worker.ts
  render2d/         Canvas 2D renderer, viewport, hit testing
  components/       application shell, library, inspector, settings, telemetry
  store/            Zustand state, history, autosave, project I/O
```

The engine has no React or renderer dependency. The worker compiles the scene once and passes the shared compiled representation to both the ray tracer and the summary builder. The UI only draws the returned paths and measurements, which keeps the main thread free during live edits.

## Model limits

This is an exploratory bench, not a lens-design package. It uses exact geometric optics for the core paths and deliberately finite models elsewhere:

- Rough surfaces, diffusers, and area emitters are sampled.
- Wave optics is a far-field overlay; the slit geometry is drawn at laboratory scale while the pattern is displayed at micrometre scale.
- Thin-film and polarisation behaviour uses simplified 2D models.
- Detector profiles integrate a finite spectral sample count; raise **Spectral samples** for smoother dispersion.

## License

MIT © 2026 Wkrotik. See [LICENSE](LICENSE).
