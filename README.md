# LightLab — Optical Simulation Studio

An interactive 2D optical laboratory built with React, TypeScript, Canvas 2D, and Zustand. Light sources are traced through mirrors, dielectrics, lenses, prisms, filters, diffusers, slits, and detectors with wavelength-dependent refraction, Fresnel splitting, total internal reflection, absorption, scattering, and inverse-square falloff.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 26 physics/engine tests
npm run build      # production bundle
npm run lint
```

## Workflow

- Drag light sources or optics from the left library onto the plane, or click to add at the default position.
- Select an object and edit geometry, orientation, material, refractive index, Abbe number, reflectivity, roughness, transmission, and absorption in the inspector.
- Use the measurement tools (`M` distance, `P` irradiance probe, `A` angle) or enable the irradiance heatmap (`H`).
- Open the **Experiment guide** in the top-right of the bench to load one of twelve guided scenes and read the physics, equations, and approximations.
- Drag directly on the bench with **Live trace while dragging** enabled to update the optical result continuously; resize the library, inspector, and measurement panels by their edges.
- Save/open `.lightsim.json` projects, undo/redo, and export PNG screenshots.

## Architecture

```
src/
  engine/          physics and scene model, independent of React
    optics.ts      Snell, Fresnel, TIR, Abbe dispersion, lenses, diffraction
    raytracer.ts   light emitters, ray propagation, dielectric splitting
    illumination.ts irradiance, detector profiles, wave patterns, heatmaps
    geometry.ts    materials, object factories, 2D surface compilation
    experiments.ts twelve preconfigured scenes and explanations
  render2d/        Canvas 2D renderer, viewport, hit testing
  components/      application shell, library, inspector, telemetry
  store/           Zustand state, undo/redo, autosave, project I/O
```

The simulation engine does not import React or the renderer. `traceScene()` returns renderer-agnostic paths, interaction events, detector hits, and metrics; `buildSummary()` derives measurements. The 2D renderer draws the trace and the measurement overlays.

## Physics notes

Accurate within the stated model:

- Law of reflection and Snell refraction with wavelength-dependent Cauchy/Abbe indices.
- Total internal reflection and Fresnel reflectance/transmittance (unpolarised or linear polarisation).
- Beer–Lambert absorption, inverse-square point-light falloff, lensmaker focal lengths.
- Fraunhofer single-/double-slit far-field intensity and fringe spacing.

Deliberate approximations, surfaced in the interface:

- Rough surfaces, diffusers, and area lights use sampled stochastic ray directions and finite emitter samples.
- Wave optics (interference/diffraction) is computed as a far-field overlay separate from geometric rays; slits are drawn at laboratory scale while the pattern is displayed in micrometre-scale far-field coordinates.
- Coloured filters use spectral transmittance inferred from their tint. Polarisation uses the Malus approximation in 2D.
- Shadows are analytic occlusion wedges for readability.

The detector screen integrates a finite number of spectral samples; increase **Spectral samples** for smoother dispersion.
