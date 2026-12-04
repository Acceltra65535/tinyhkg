import config from './airport-map-config.json';

export type AirportCoordinate = {
  longitude: number;
  latitude: number;
};

export type AirportMapPoint = {
  x: number;
  y: number;
};

export type RunwayDirection = 'eastbound' | 'westbound';

export type RunwayEnd = {
  designation: string;
  arrivalDirection: RunwayDirection;
  departureDirection: RunwayDirection;
  position: AirportCoordinate;
  label: {
    offsetX: number;
    offsetY: number;
    anchor: 'start' | 'end';
  };
};

export type Runway = {
  id: string;
  widthMeters: number;
  ends: readonly [RunwayEnd, RunwayEnd];
};

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberField(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid airport map config field: ${field}`);
  }
  return value;
}

function stringField(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid airport map config field: ${field}`);
  }
  return value;
}

function directionField(value: unknown, field: string): RunwayDirection {
  if (value === 'eastbound' || value === 'westbound') return value;
  throw new Error(`Invalid airport map config field: ${field}`);
}

function parsePosition(value: unknown): AirportCoordinate {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('Invalid runway position in airport map config');
  }
  const [longitude, latitude] = value;
  return {
    longitude: numberField(longitude, 'runway position longitude'),
    latitude: numberField(latitude, 'runway position latitude'),
  };
}

function parseRunwayEnd(value: unknown): RunwayEnd {
  if (!isRecord(value) || !isRecord(value.label)) {
    throw new Error('Invalid runway end in airport map config');
  }

  const anchor = value.label.anchor;
  if (anchor !== 'start' && anchor !== 'end') {
    throw new Error('Invalid runway label anchor in airport map config');
  }

  return {
    designation: stringField(value.designation, 'runway designation'),
    arrivalDirection: directionField(value.arrivalDirection, 'runway arrival direction'),
    departureDirection: directionField(value.departureDirection, 'runway departure direction'),
    position: parsePosition(value.position),
    label: {
      offsetX: numberField(value.label.offsetX, 'runway label offset x'),
      offsetY: numberField(value.label.offsetY, 'runway label offset y'),
      anchor,
    },
  };
}

function parseRunway(value: unknown): Runway {
  if (!isRecord(value) || !Array.isArray(value.ends) || value.ends.length !== 2) {
    throw new Error('Invalid runway entry in airport map config');
  }
  const [firstEnd, secondEnd] = value.ends;
  if (firstEnd === undefined || secondEnd === undefined) {
    throw new Error('Invalid runway ends in airport map config');
  }
  return {
    id: stringField(value.id, 'runway id'),
    widthMeters: numberField(value.widthMeters, 'runway width'),
    ends: [parseRunwayEnd(firstEnd), parseRunwayEnd(secondEnd)],
  };
}

const runwayConfig: unknown = config.runways;
if (!Array.isArray(runwayConfig)) {
  throw new Error('Invalid runway list in airport map config');
}

export const RUNWAYS: readonly Runway[] = runwayConfig.map(parseRunway);
export const MAP_VIEWBOX = config.viewBox;
export const MAP_BOUNDS = config.bounds;

export function projectAirportCoordinate({ longitude, latitude }: AirportCoordinate): AirportMapPoint {
  return {
    x: ((longitude - MAP_BOUNDS.minLongitude) / (MAP_BOUNDS.maxLongitude - MAP_BOUNDS.minLongitude)) * MAP_VIEWBOX.width,
    y: ((MAP_BOUNDS.maxLatitude - latitude) / (MAP_BOUNDS.maxLatitude - MAP_BOUNDS.minLatitude)) * MAP_VIEWBOX.height,
  };
}
