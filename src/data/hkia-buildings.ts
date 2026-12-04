import type { AirportCoordinate } from './airport-map';

export type BuildingKind = 'terminal' | 'tower' | 'hangar' | 'support';

export type AirportBuilding = {
  id: string;
  kind: BuildingKind;
  name: string | null;
  levels: number | null;
  heightMeters: number | null;
  rings: readonly (readonly AirportCoordinate[])[];
};

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBuildingKind(value: unknown): BuildingKind {
  if (value === 'terminal' || value === 'tower' || value === 'hangar' || value === 'support') return value;
  throw new Error('Invalid building kind in HKIA building data');
}

function parseNullableNumber(value: unknown, field: string): number | null {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new Error(`Invalid ${field} in HKIA building data`);
}

function parseCoordinate(value: unknown): AirportCoordinate {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('Invalid coordinate in HKIA building data');
  }
  const [longitude, latitude] = value;
  if (
    typeof longitude !== 'number' || !Number.isFinite(longitude) ||
    typeof latitude !== 'number' || !Number.isFinite(latitude)
  ) {
    throw new Error('Invalid coordinate in HKIA building data');
  }
  return { longitude, latitude };
}

function parseRing(value: unknown): AirportCoordinate[] {
  if (!Array.isArray(value) || value.length < 4) {
    throw new Error('Invalid polygon ring in HKIA building data');
  }

  const coordinates = value.map(parseCoordinate);
  const first = coordinates[0];
  const last = coordinates.at(-1);
  if (!first || !last || first.longitude !== last.longitude || first.latitude !== last.latitude) {
    throw new Error('Open polygon ring in HKIA building data');
  }
  return coordinates;
}

function parseFeature(value: unknown): AirportBuilding {
  if (!isRecord(value) || value.type !== 'Feature' || !isRecord(value.properties) || !isRecord(value.geometry)) {
    throw new Error('Invalid feature in HKIA building data');
  }
  if (value.geometry.type !== 'Polygon' || !Array.isArray(value.geometry.coordinates)) {
    throw new Error('Unsupported building geometry in HKIA building data');
  }

  const { osmWayId, kind, name, levels, heightMeters } = value.properties;
  if (typeof value.id !== 'string' || value.id.length === 0) {
    throw new Error('Invalid building id in HKIA building data');
  }
  if (typeof osmWayId !== 'string' || value.id !== `way/${osmWayId}` || (name !== null && typeof name !== 'string')) {
    throw new Error('Invalid building properties in HKIA building data');
  }
  if (!Array.isArray(value.geometry.coordinates) || value.geometry.coordinates.length === 0) {
    throw new Error('Building polygon has no rings in HKIA building data');
  }

  return {
    id: value.id,
    kind: parseBuildingKind(kind),
    name,
    levels: parseNullableNumber(levels, 'building levels'),
    heightMeters: parseNullableNumber(heightMeters, 'building height'),
    rings: value.geometry.coordinates.map(parseRing),
  };
}

export function parseAirportBuildings(value: unknown): AirportBuilding[] {
  if (!isRecord(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features)) {
    throw new Error('Invalid HKIA building feature collection');
  }
  return value.features.map(parseFeature);
}
