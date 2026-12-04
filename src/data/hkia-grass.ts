import { MAP_BOUNDS, type AirportCoordinate } from './airport-map';

export type GrassPatchKind = 'managed' | 'natural';

export type GrassPatch = {
  id: string;
  kind: GrassPatchKind;
  rings: readonly (readonly AirportCoordinate[])[];
};

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseGrassKind(value: unknown): GrassPatchKind {
  if (value === 'managed' || value === 'natural') return value;
  throw new Error('Invalid grass kind in HKIA grass data');
}

function parseCoordinate(value: unknown): AirportCoordinate {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('Invalid coordinate in HKIA grass data');
  }

  const [longitude, latitude] = value;
  if (
    typeof longitude !== 'number' || !Number.isFinite(longitude) ||
    typeof latitude !== 'number' || !Number.isFinite(latitude) ||
    longitude < MAP_BOUNDS.minLongitude || longitude > MAP_BOUNDS.maxLongitude ||
    latitude < MAP_BOUNDS.minLatitude || latitude > MAP_BOUNDS.maxLatitude
  ) {
    throw new Error('Out-of-bounds coordinate in HKIA grass data');
  }

  return { longitude, latitude };
}

function parseRing(value: unknown): AirportCoordinate[] {
  if (!Array.isArray(value) || value.length < 4) {
    throw new Error('Invalid polygon ring in HKIA grass data');
  }

  const coordinates = value.map(parseCoordinate);
  const first = coordinates[0];
  const last = coordinates.at(-1);
  if (!first || !last || first.longitude !== last.longitude || first.latitude !== last.latitude) {
    throw new Error('Open polygon ring in HKIA grass data');
  }
  return coordinates;
}

function parseFeature(value: unknown): GrassPatch {
  if (!isRecord(value) || value.type !== 'Feature' || !isRecord(value.properties) || !isRecord(value.geometry)) {
    throw new Error('Invalid feature in HKIA grass data');
  }
  if (value.geometry.type !== 'Polygon' || !Array.isArray(value.geometry.coordinates) || value.geometry.coordinates.length === 0) {
    throw new Error('Unsupported grass geometry in HKIA grass data');
  }

  const { osmType, osmId, kind } = value.properties;
  if (
    typeof value.id !== 'string' ||
    (osmType !== 'way' && osmType !== 'relation') ||
    typeof osmId !== 'string' || !/^\d+$/.test(osmId) ||
    value.id !== `${osmType}/${osmId}`
  ) {
    throw new Error('Invalid feature properties in HKIA grass data');
  }

  return {
    id: value.id,
    kind: parseGrassKind(kind),
    rings: value.geometry.coordinates.map(parseRing),
  };
}

export function parseAirportGrass(value: unknown): GrassPatch[] {
  if (!isRecord(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features)) {
    throw new Error('Invalid HKIA grass feature collection');
  }

  const features = value.features.map(parseFeature);
  const ids = new Set(features.map(({ id }) => id));
  if (ids.size !== features.length) throw new Error('Duplicate feature id in HKIA grass data');
  return features;
}
