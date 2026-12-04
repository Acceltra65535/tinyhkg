import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'src/data/hkia-airport.geojson');
const configPath = resolve(root, 'src/data/airport-map-config.json');
const outputPath = resolve(root, 'public/images/hkia-airport.svg');
const groundOutputPath = resolve(root, 'public/images/hkia-ground.svg');

const [sourceText, configText] = await Promise.all([
  readFile(sourcePath, 'utf8'),
  readFile(configPath, 'utf8'),
]);
const source = JSON.parse(sourceText);
const config = JSON.parse(configText);

if (source.type !== 'FeatureCollection' || !Array.isArray(source.features)) {
  throw new Error('Airport map source must be a GeoJSON FeatureCollection');
}

const { width, height } = config.viewBox;
const { minLongitude, maxLongitude, minLatitude, maxLatitude } = config.bounds;
if (![width, height, minLongitude, maxLongitude, minLatitude, maxLatitude].every(Number.isFinite)) {
  throw new Error('Airport map config must contain finite viewBox and bounds values');
}

const kinds = new Set(['runway', 'taxiway', 'apron', 'terminal']);
const format = (value) => {
  const rounded = Number(value.toFixed(2));
  return Object.is(rounded, -0) ? '0' : String(rounded);
};
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
})[character]);

// A local equirectangular projection keeps the airport's small area proportional.
const project = ([longitude, latitude]) => ({
  x: ((longitude - minLongitude) / (maxLongitude - minLongitude)) * width,
  y: ((maxLatitude - latitude) / (maxLatitude - minLatitude)) * height,
});

function validateFeature(feature, index) {
  if (
    feature?.type !== 'Feature' ||
    !kinds.has(feature.properties?.kind) ||
    !['LineString', 'Polygon'].includes(feature.geometry?.type)
  ) {
    throw new Error(`Invalid airport feature at index ${index}`);
  }
}

function pathForLine(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    throw new Error('Airport lines must contain at least two coordinates');
  }
  return coordinates.map((coordinate, index) => {
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      throw new Error('Invalid coordinate in airport line');
    }
    const point = project(coordinate);
    return `${index === 0 ? 'M' : 'L'}${format(point.x)},${format(point.y)}`;
  }).join(' ');
}

function pathsForFeature(feature) {
  if (feature.geometry.type === 'LineString') {
    return [pathForLine(feature.geometry.coordinates)];
  }
  if (feature.geometry.type === 'Polygon') {
    if (!Array.isArray(feature.geometry.coordinates) || feature.geometry.coordinates.length === 0) {
      throw new Error('Airport polygons must contain at least one ring');
    }
    return feature.geometry.coordinates.map((ring) => `${pathForLine(ring)} Z`);
  }
  throw new Error(`Unsupported airport geometry type: ${feature.geometry.type}`);
}

function allCoordinates(feature) {
  return feature.geometry.type === 'LineString'
    ? feature.geometry.coordinates
    : feature.geometry.coordinates.flat();
}

function terminalLabel(feature) {
  return feature.properties.ref ?? null;
}

source.features.forEach(validateFeature);

const runwayFeatures = source.features.filter((feature) => feature.properties.kind === 'runway');
const runwayMetersAcross = (maxLongitude - minLongitude) * 111_320 * Math.cos((minLatitude + maxLatitude) * Math.PI / 360);
const svgUnitsPerMeter = width / runwayMetersAcross;

const allPoints = source.features.flatMap(allCoordinates).map(project);
const sortedPoints = allPoints.sort((first, second) => first.x - second.x || first.y - second.y);
function cross(origin, first, second) {
  return (first.x - origin.x) * (second.y - origin.y) - (first.y - origin.y) * (second.x - origin.x);
}
const lowerHull = [];
for (const point of sortedPoints) {
  while (lowerHull.length >= 2 && cross(lowerHull.at(-2), lowerHull.at(-1), point) <= 0) lowerHull.pop();
  lowerHull.push(point);
}
const upperHull = [];
for (const point of [...sortedPoints].reverse()) {
  while (upperHull.length >= 2 && cross(upperHull.at(-2), upperHull.at(-1), point) <= 0) upperHull.pop();
  upperHull.push(point);
}
const hull = [...lowerHull.slice(0, -1), ...upperHull.slice(0, -1)];
const center = hull.reduce((sum, point) => ({ x: sum.x + point.x / hull.length, y: sum.y + point.y / hull.length }), { x: 0, y: 0 });
const shoreline = hull.map((point) => {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: point.x + (dx / length) * 30, y: point.y + (dy / length) * 30 };
});
const landPath = shoreline.map((point, index) => `${index === 0 ? 'M' : 'L'}${format(point.x)},${format(point.y)}`).join(' ') + ' Z';

const terminalPaths = source.features
  .filter((feature) => feature.properties.kind === 'terminal')
  .map((feature) => `${pathsForFeature(feature).map((path) => `<path d="${path}"/>`).join('')}`)
  .join('');
const apronPaths = source.features
  .filter((feature) => feature.properties.kind === 'apron')
  .map((feature) => `${pathsForFeature(feature).map((path) => `<path d="${path}"/>`).join('')}`)
  .join('');
const taxiwayPaths = source.features
  .filter((feature) => feature.properties.kind === 'taxiway')
  .map((feature) => `<path d="${pathsForFeature(feature)[0]}"/>`)
  .join('');
const runwayPaths = runwayFeatures
  .map((feature) => {
    const widthMeters = feature.properties.widthMeters ?? 60;
    const strokeWidth = format(widthMeters * svgUnitsPerMeter);
    const ref = escapeXml(feature.properties.ref ?? 'runway');
    return `<path d="${pathsForFeature(feature)[0]}" stroke-width="${strokeWidth}" data-runway="${ref}"/>`;
  })
  .join('');

const terminalLabels = source.features
  .filter((feature) => feature.properties.kind === 'terminal' && terminalLabel(feature))
  .map((feature) => {
    const points = allCoordinates(feature).map(project);
    const centerX = points.reduce((sum, point) => sum + point.x / points.length, 0);
    const centerY = points.reduce((sum, point) => sum + point.y / points.length, 0);
    return `<text class="terminal-label" x="${format(centerX)}" y="${format(centerY)}">${escapeXml(terminalLabel(feature))}</text>`;
  })
  .join('');

const runwayLabels = config.runways.map((runway) => runway.ends.map((end) => {
  const point = project(end.position);
  const x = point.x + end.label.offsetX;
  const y = point.y + end.label.offsetY;
  const width = 44;
  const labelX = end.label.anchor === 'end' ? x - width : x;
  return `<g class="runway-label" transform="translate(${format(labelX)} ${format(y - 12)})"><rect width="${width}" height="24" rx="7"/><text x="${width / 2}" y="16">${escapeXml(end.designation)}</text></g>`;
}).join('')).join('');

const labelLayers = `  <g>${terminalLabels}</g>\n  <g class="runway-labels">${runwayLabels}</g>`;
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">
  <title id="title">Hong Kong International Airport airfield map</title>
  <desc id="description">OpenStreetMap ground layout showing three runways, taxiways, aprons, and terminal buildings.</desc>
  <metadata>Map data © OpenStreetMap contributors, available under the Open Database License. https://www.openstreetmap.org/copyright</metadata>
  <defs>
    <linearGradient id="water" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#0f2028"/><stop offset="1" stop-color="#12272c"/></linearGradient>
    <pattern id="water-grid" width="38" height="38" patternUnits="userSpaceOnUse"><path d="M 38 0 L 0 0 0 38" fill="none" stroke="#29404a" stroke-opacity=".26" stroke-width="1"/></pattern>
    <filter id="land-shadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="18"/></filter>
    <style>
      .terminal-label { fill: #13201c; font-family: Arial, sans-serif; font-size: 18px; font-weight: 700; text-anchor: middle; dominant-baseline: middle; paint-order: stroke; stroke: #c6d2c6; stroke-width: 3px; stroke-linejoin: round; }
      .runway-label rect { fill: #c5d8b6; stroke: #263631; stroke-width: 1.5px; }
      .runway-label text { fill: #15221f; font-family: Arial, sans-serif; font-size: 13px; font-weight: 700; text-anchor: middle; }
    </style>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#water)"/>
  <rect width="${width}" height="${height}" fill="url(#water-grid)"/>
  <path d="${landPath}" fill="#091218" opacity=".55" filter="url(#land-shadow)" transform="translate(0 12)"/>
  <path d="${landPath}" fill="#263735" stroke="#728c7d" stroke-opacity=".65" stroke-width="2"/>
  <g fill="#384542" stroke="#758178" stroke-opacity=".45" stroke-width="2">${apronPaths}</g>
  <g fill="none" stroke="#a1ae9e" stroke-opacity=".5" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${taxiwayPaths}</g>
  <g fill="#b3bfba" fill-opacity=".82" stroke="#d8dfda" stroke-opacity=".72" stroke-width="2">${terminalPaths}</g>
  <g fill="none" stroke="#1a252a" stroke-linecap="round" stroke-linejoin="round">${runwayPaths}</g>
  <g fill="none" stroke="#d5d8d2" stroke-opacity=".72" stroke-width="1.3" stroke-dasharray="14 16" stroke-linecap="butt">${runwayFeatures.map((feature) => `<path d="${pathsForFeature(feature)[0]}"/>`).join('')}</g>
${labelLayers}
</svg>
`;

const groundSvg = svg.replace(labelLayers, '');

if (groundSvg === svg) {
  throw new Error('Could not create the label-free airport ground map');
}

await Promise.all([
  writeFile(outputPath, svg),
  writeFile(groundOutputPath, groundSvg),
]);
console.log(`Built airport map layers from ${source.features.length} airport features and ${config.runways.length} runway records.`);
