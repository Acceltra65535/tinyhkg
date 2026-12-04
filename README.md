# TinyHKG

TinyHKG is a Waku app for Hong Kong International Airport (VHHH). It opens directly into a full-screen Three.js airport model with orbit and zoom controls, plus a 2D map view with pan and zoom. Grass areas follow mapped OpenStreetMap polygons. Building heights are illustrative. Live aircraft, weather, ATC, and transit data are not connected yet.

See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the current implementation, verified checks, and next development steps.

## Run locally

Use Node.js 22.15+, 24.x, or 26.x.

```sh
npm install
npm run dev
```

Open the local URL printed by Waku. Create a production build and serve it with:

```sh
npm run build
npm run start
```

The build runs `npm run map:build` first. That command regenerates the labeled 2D map and label-free 3D ground texture in `public/images/` from `src/data/hkia-airport.geojson` and `src/data/airport-map-config.json`. The Three.js model uses building footprints from `src/data/hkia-buildings.geojson` and grass polygons from `src/data/hkia-grass.geojson`.

## Airport map data

The airport GeoJSON extract was created on 2026-12-01. The grass extract contains 205 OpenStreetMap polygons tagged `natural=grassland` or `landuse=grass`, selected when their rings fall within the mapped airport aeroway hull. It was queried on 2026-12-02 UTC from an OSM snapshot dated 2026-07-28. Both datasets carry the Open Database License (ODbL-1.0). TinyHKG displays map attribution on the page. See the [OpenStreetMap copyright and license page](https://www.openstreetmap.org/copyright).
