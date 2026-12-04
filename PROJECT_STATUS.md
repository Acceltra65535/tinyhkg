# TinyHKG development handoff

Updated 2026-12-01 (America/New_York). This note records the current implementation and the next resume point.

## Current state

- Branch `main` is at `0434df8` and matched `origin/main` before this handoff edit.
- The home page opens in a full-viewport 3D HKIA map. The 2D SVG map remains available from the top-right switch.
- The 3D view uses a raster ground layer, extruded OSM building footprints, a merged grass mesh, and a separate canvas for map labels. HTML overlays hold map controls and attribution.
- The initial camera fits the airfield to the viewport. In portrait 3D view it rotates the airport so the runway layout uses more screen height. The 2D map stays north-up.
- Orbit, zoom, reset, 2D pan and zoom, and the WebGL-to-2D fallback are implemented.

## Data and rendering

- `src/data/hkia-airport.geojson` supplies the airport map. `scripts/build-airport-map.mjs` generates the labeled SVG and the label-free ground texture in `public/images/`.
- `src/data/hkia-buildings.geojson` supplies building footprints. Building heights are illustrative when OSM height data is missing.
- `src/data/hkia-grass.geojson` contains 205 OSM grass polygons. Overpass returned 318 candidate elements. The export kept closed areas whose rings fall within the convex hull of the airport aeroway features. It kept 204 ways and one multipolygon relation.
- The grass export uses OSM snapshot `2026-07-28T02:16:18Z` and was exported at `2026-12-02T02:08:37Z`. Its metadata includes the Overpass query and selection rule. No grass refresh script is checked in.
- `src/data/hkia-grass.ts` validates feature IDs, polygon rings, coordinates, and kinds before rendering. `src/components/hkia-3d-model.tsx` converts the polygons to one mesh above the ground texture and below the building bases.
- OSM grass polygons can be incomplete or out of date. Render only mapped areas until a sourced correction is available. The 2D fallback does not show grass overlays.

## Verification

The current implementation passed these checks:

- `npm run build`
- `npx tsc --noEmit --pretty false`
- `git diff --check`
- Production Chromium smoke at 1440 by 900, 390 by 844, and 320 by 568. It covered 3D orbit, zoom and reset, 2D pan and reset, mode switching, WebGL fallback, asset responses, viewport overflow, and browser errors.

The browser smoke script lived under `/tmp` and is not part of the repository. The project has no `test` script in `package.json`.

Vite reports a 608.46 kB minified client chunk (153.69 kB gzip), above its 500 kB warning threshold. This is a build-size warning, not a measured runtime regression. Profile on target devices before choosing a code-splitting change.

## Next resume point

1. Compare the 205 grass areas with a current, attributable airport source. Keep corrections separate from the downloaded OSM extract and record their provenance.
2. Recover the research report referenced at `/home/tinyhkg/Waku构建HKIA实时微缩模型研究.md`. That file is not present in this checkout. Reconcile its roadmap before selecting the next feature.
3. Then choose whether to add a documented live aircraft feed or improve airport surface and building detail. Live aircraft, weather, ATC, and transit data are not connected.

## Local commands

Use Node.js 22.15+, 24.x, or 26.x.

```sh
npm install
npm run dev
npm run build
npm run start
```

The build runs `npm run map:build` first. Run `npx tsc --noEmit --pretty false` for a standalone type check.
