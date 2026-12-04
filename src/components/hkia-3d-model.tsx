'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import buildingDataUrl from '../data/hkia-buildings.geojson?url';
import grassDataUrl from '../data/hkia-grass.geojson?url';
import { MAP_BOUNDS, MAP_VIEWBOX, projectAirportCoordinate, RUNWAYS, type AirportCoordinate } from '../data/airport-map';
import { parseAirportBuildings, type AirportBuilding, type BuildingKind } from '../data/hkia-buildings';
import { parseAirportGrass, type GrassPatch } from '../data/hkia-grass';

const MAP_URL = '/images/hkia-ground.svg';
const BUILDINGS_URL = buildingDataUrl;
const GRASS_URL = grassDataUrl;
const latitudeMidpoint = (MAP_BOUNDS.minLatitude + MAP_BOUNDS.maxLatitude) / 2;
const WORLD_WIDTH = (MAP_BOUNDS.maxLongitude - MAP_BOUNDS.minLongitude) * 111_320 * Math.cos(latitudeMidpoint * Math.PI / 180);
const WORLD_DEPTH = (MAP_BOUNDS.maxLatitude - MAP_BOUNDS.minLatitude) * 110_540;
const MAP_HEIGHT = 1.5;
const HEIGHT_EXAGGERATION = 1.35;
const CAMERA_FOV = 38;
const CAMERA_ELEVATION = Math.PI / 4;
const FIT_PADDING = 1.12;
const BUILDING_KINDS: readonly BuildingKind[] = ['terminal', 'tower', 'hangar', 'support'];

type WorldPoint = { x: number; z: number };
type ModelLabel = {
  text: string;
  position: WorldPoint;
  height: number;
  tone: 'terminal' | 'tower' | 'runway';
};
type LabelBox = { left: number; top: number; right: number; bottom: number };

const LABEL_OFFSETS: readonly [number, number][] = [
  [0, 0], [0, -20], [0, 20], [-22, 0], [22, 0], [0, -38], [0, 38],
  [-22, -20], [22, -20], [-22, 20], [22, 20], [-42, 0], [42, 0],
];

const buildingColors = {
  terminal: { roof: 0xe7ddc4, side: 0x8a8778 },
  tower: { roof: 0x9fc0c4, side: 0x506b70 },
  hangar: { roof: 0xbfc6bd, side: 0x717b76 },
  support: { roof: 0x98a39a, side: 0x58635e },
} satisfies Record<BuildingKind, { roof: number; side: number }>;

function worldPoint(longitude: number, latitude: number): WorldPoint {
  const point = projectAirportCoordinate({ longitude, latitude });
  return {
    x: (point.x / MAP_VIEWBOX.width - 0.5) * WORLD_WIDTH,
    z: (point.y / MAP_VIEWBOX.height - 0.5) * WORLD_DEPTH,
  };
}

function estimatedHeight(building: AirportBuilding): number {
  if (building.heightMeters !== null && building.heightMeters > 0) {
    return building.heightMeters * HEIGHT_EXAGGERATION;
  }

  if (building.kind === 'tower') return Math.max(building.levels ?? 0, 16) * 3.4 * HEIGHT_EXAGGERATION;
  if (building.kind === 'terminal') return Math.max(building.levels ?? 0, 6) * 3.4 * HEIGHT_EXAGGERATION;
  if (building.kind === 'hangar') return Math.max(building.levels ?? 0, 4) * 3 * HEIGHT_EXAGGERATION;
  return Math.max(building.levels ?? 0, 1) * 3.2 * HEIGHT_EXAGGERATION;
}

function ringPath(path: THREE.Shape | THREE.Path, coordinates: readonly AirportCoordinate[]) {
  const first = coordinates[0];
  if (!first) return;
  const start = worldPoint(first.longitude, first.latitude);
  path.moveTo(start.x, -start.z);
  for (const coordinate of coordinates.slice(1, -1)) {
    const point = worldPoint(coordinate.longitude, coordinate.latitude);
    path.lineTo(point.x, -point.z);
  }
  path.closePath();
}

function polygonShape(rings: readonly (readonly AirportCoordinate[])[], featureId: string): THREE.Shape {
  const [outer, ...inner] = rings;
  if (!outer) throw new Error(`Polygon ${featureId} has no exterior ring`);
  const shape = new THREE.Shape();
  ringPath(shape, outer);
  for (const coordinates of inner) {
    const hole = new THREE.Path();
    ringPath(hole, coordinates);
    shape.holes.push(hole);
  }
  return shape;
}

function footprintGeometry(building: AirportBuilding): THREE.ExtrudeGeometry {
  const shape = polygonShape(building.rings, building.id);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: estimatedHeight(building),
    bevelEnabled: false,
    steps: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function grassGeometry(patches: readonly GrassPatch[]): THREE.BufferGeometry | null {
  if (patches.length === 0) return null;

  const patchGeometries = patches.map((patch) => {
    const geometry = new THREE.ShapeGeometry(polygonShape(patch.rings, patch.id));
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  });

  try {
    const merged = mergeGeometries(patchGeometries, false);
    if (!merged) throw new Error('Could not combine HKIA grass patches');
    return merged;
  } finally {
    for (const geometry of patchGeometries) geometry.dispose();
  }
}

function fitCamera(camera: THREE.PerspectiveCamera, width: number, height: number) {
  const aspect = width / Math.max(height, 1);
  const azimuth = aspect < 1 ? Math.PI / 2 : 0;
  const sinAzimuth = Math.abs(Math.sin(azimuth));
  const cosAzimuth = Math.abs(Math.cos(azimuth));
  const verticalHalfAngle = THREE.MathUtils.degToRad(CAMERA_FOV / 2);
  const horizontalHalfAngle = Math.atan(Math.tan(verticalHalfAngle) * aspect);
  const halfWidth = (WORLD_WIDTH * cosAzimuth + WORLD_DEPTH * sinAzimuth) / 2 * FIT_PADDING;
  const projectedHalfDepth = (
    (WORLD_WIDTH * sinAzimuth + WORLD_DEPTH * cosAzimuth) * Math.sin(CAMERA_ELEVATION) +
    120 * Math.cos(CAMERA_ELEVATION)
  ) / 2 * FIT_PADDING;
  const distance = Math.max(
    halfWidth / Math.tan(horizontalHalfAngle),
    projectedHalfDepth / Math.tan(verticalHalfAngle),
  );

  camera.aspect = aspect;
  camera.position.set(
    distance * Math.cos(CAMERA_ELEVATION) * Math.sin(azimuth),
    distance * Math.sin(CAMERA_ELEVATION),
    distance * Math.cos(CAMERA_ELEVATION) * Math.cos(azimuth),
  );
  camera.updateProjectionMatrix();
}

function ringCenter(building: AirportBuilding): WorldPoint {
  const outer = building.rings[0];
  if (!outer || outer.length < 2) throw new Error(`Building ${building.id} has no usable footprint`);
  const points = outer.slice(0, -1).map(({ longitude, latitude }) => worldPoint(longitude, latitude));
  const total = points.reduce((center, point) => ({ x: center.x + point.x, z: center.z + point.z }), { x: 0, z: 0 });
  return { x: total.x / points.length, z: total.z / points.length };
}

function modelLabels(buildings: readonly AirportBuilding[]): ModelLabel[] {
  const labels: ModelLabel[] = [];
  const terminalOne = buildings.find((building) => building.name === 'Terminal 1');
  const terminalTwo = buildings.find((building) => building.name === 'Terminal 2');
  const controlTower = buildings.find((building) => building.name === 'Air Traffic Control Tower');

  if (terminalOne) labels.push({ text: 'T1', position: ringCenter(terminalOne), height: estimatedHeight(terminalOne) + 8, tone: 'terminal' });
  if (terminalTwo) labels.push({ text: 'T2', position: ringCenter(terminalTwo), height: estimatedHeight(terminalTwo) + 8, tone: 'terminal' });
  if (controlTower) labels.push({ text: 'ATC', position: ringCenter(controlTower), height: estimatedHeight(controlTower) + 8, tone: 'tower' });

  for (const runway of RUNWAYS) {
    for (const end of runway.ends) {
      labels.push({
        text: end.designation,
        position: worldPoint(end.position.longitude, end.position.latitude),
        height: MAP_HEIGHT + 4,
        tone: 'runway',
      });
    }
  }
  return labels;
}

async function loadGroundTexture(): Promise<THREE.CanvasTexture> {
  const image = new Image();
  image.src = MAP_URL;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = MAP_VIEWBOX.width;
  canvas.height = MAP_VIEWBOX.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function drawLabels(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: THREE.PerspectiveCamera,
  labels: readonly ModelLabel[],
) {
  context.clearRect(0, 0, width, height);
  context.font = '700 10px Inter, system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 1;
  const placed: LabelBox[] = [];

  const orderedLabels = [...labels].sort((first, second) => {
    const priority = { terminal: 0, tower: 1, runway: 2 };
    return priority[first.tone] - priority[second.tone];
  });

  for (const label of orderedLabels) {
    const projected = new THREE.Vector3(label.position.x, label.height, label.position.z).project(camera);
    if (
      projected.z < -1 || projected.z > 1 ||
      projected.x < -1.1 || projected.x > 1.1 ||
      projected.y < -1.1 || projected.y > 1.1
    ) continue;

    const anchorX = (projected.x * 0.5 + 0.5) * width;
    const anchorY = (-projected.y * 0.5 + 0.5) * height;
    const textWidth = context.measureText(label.text).width;
    const boxWidth = textWidth + 12;
    const boxHeight = 18;
    const placement = LABEL_OFFSETS
      .map(([offsetX, offsetY]) => ({
        x: anchorX + offsetX,
        y: anchorY + offsetY,
        box: {
          left: anchorX + offsetX - boxWidth / 2,
          top: anchorY + offsetY - boxHeight / 2,
          right: anchorX + offsetX + boxWidth / 2,
          bottom: anchorY + offsetY + boxHeight / 2,
        },
      }))
      .find(({ box }) =>
        box.left >= 2 && box.top >= 2 && box.right <= width - 2 && box.bottom <= height - 2 &&
        placed.every((other) => box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom),
      );
    if (!placement) continue;

    const colors = label.tone === 'runway'
      ? { fill: '#bdcfb4', stroke: '#283631', text: '#17231f' }
      : { fill: label.tone === 'tower' ? '#93b7bd' : '#e8dfc9', stroke: '#172326', text: '#16201f' };
    if (placement.x !== anchorX || placement.y !== anchorY) {
      context.beginPath();
      context.moveTo(anchorX, anchorY);
      context.lineTo(placement.x, placement.y);
      context.strokeStyle = colors.stroke;
      context.stroke();
    }
    placed.push(placement.box);
    context.fillStyle = colors.fill;
    context.strokeStyle = colors.stroke;
    context.fillRect(placement.x - boxWidth / 2, placement.y - boxHeight / 2, boxWidth, boxHeight);
    context.strokeRect(placement.x - boxWidth / 2, placement.y - boxHeight / 2, boxWidth, boxHeight);
    context.fillStyle = colors.text;
    context.fillText(label.text, placement.x, placement.y + 0.5);
  }
}

export function Airport3DModel({ onUnavailable }: { onUnavailable: () => void }) {
  const sceneCanvasRef = useRef<HTMLCanvasElement>(null);
  const labelsCanvasRef = useRef<HTMLCanvasElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const userMovedRef = useRef(false);

  useEffect(() => {
    const sceneCanvas = sceneCanvasRef.current;
    const labelsCanvas = labelsCanvasRef.current;
    if (!sceneCanvas || !labelsCanvas) return;

    const abortController = new AbortController();
    let cancelled = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let observer: ResizeObserver | null = null;
    let texture: THREE.CanvasTexture | null = null;
    let scene: THREE.Scene | null = null;
    let resizeHandler: (() => void) | null = null;
    let controlStartHandler: (() => void) | null = null;
    const geometries: THREE.BufferGeometry[] = [];
    const materials = new Set<THREE.Material>();

    const cleanup = () => {
      observer?.disconnect();
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (controls && controlStartHandler) controls.removeEventListener('start', controlStartHandler);
      controls?.dispose();
      controlsRef.current = null;
      resetViewRef.current = null;
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      texture?.dispose();
      renderer?.dispose();
    };

    const initialize = async () => {
      try {
        const [buildingResponse, grassResponse] = await Promise.all([
          fetch(BUILDINGS_URL, { signal: abortController.signal }),
          fetch(GRASS_URL, { signal: abortController.signal }),
        ]);
        if (!buildingResponse.ok) throw new Error('Could not load building footprints');
        if (!grassResponse.ok) throw new Error('Could not load grass patches');
        const [buildingData, grassData]: [unknown, unknown] = await Promise.all([
          buildingResponse.json(),
          grassResponse.json(),
        ]);
        const buildings = parseAirportBuildings(buildingData);
        const grassPatches = parseAirportGrass(grassData);
        const groundTexture = await loadGroundTexture();
        if (cancelled) {
          groundTexture.dispose();
          return;
        }
        texture = groundTexture;

        const labelContext = labelsCanvas.getContext('2d');
        if (!labelContext) throw new Error('Canvas labels are unavailable');

        renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        scene = new THREE.Scene();
        scene.background = new THREE.Color('#10262a');
        scene.add(new THREE.HemisphereLight(0xe7eee8, 0x354044, 1.55));
        const sun = new THREE.DirectionalLight(0xffefd7, 1.4);
        sun.position.set(-2_800, 4_500, 2_000);
        scene.add(sun);

        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH),
          new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff }),
        );
        geometries.push(ground.geometry);
        if (Array.isArray(ground.material)) ground.material.forEach((material) => materials.add(material));
        else materials.add(ground.material);
        ground.rotation.x = -Math.PI / 2;
        scene.add(ground);

        const roofMaterials = new Map<BuildingKind, THREE.MeshStandardMaterial>();
        const sideMaterials = new Map<BuildingKind, THREE.MeshStandardMaterial>();
        for (const kind of BUILDING_KINDS) {
          const colors = buildingColors[kind];
          const roof = new THREE.MeshStandardMaterial({ color: colors.roof, roughness: 0.9 });
          const side = new THREE.MeshStandardMaterial({ color: colors.side, roughness: 0.95 });
          roofMaterials.set(kind, roof);
          sideMaterials.set(kind, side);
          materials.add(roof);
          materials.add(side);
        }

        for (const building of buildings) {
          const roof = roofMaterials.get(building.kind);
          const side = sideMaterials.get(building.kind);
          if (!roof || !side) continue;
          const geometry = footprintGeometry(building);
          geometries.push(geometry);
          const mesh = new THREE.Mesh(geometry, [roof, side]);
          mesh.position.y = MAP_HEIGHT;
          scene.add(mesh);
        }

        const grass = grassGeometry(grassPatches);
        if (grass) {
          geometries.push(grass);
          const grassMaterial = new THREE.MeshBasicMaterial({
            color: 0x617846,
            side: THREE.DoubleSide,
          });
          materials.add(grassMaterial);
          const grassMesh = new THREE.Mesh(grass, grassMaterial);
          grassMesh.position.y = 0.18;
          scene.add(grassMesh);
        }

        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 10, 50_000);
        fitCamera(camera, Math.max(sceneCanvas.clientWidth, 1), Math.max(sceneCanvas.clientHeight, 1));
        const activeControls = new OrbitControls(camera, labelsCanvas);
        activeControls.target.set(0, 0, 0);
        activeControls.enableDamping = false;
        activeControls.minDistance = 3_000;
        activeControls.maxDistance = 35_000;
        activeControls.maxPolarAngle = Math.PI / 2 - 0.06;
        activeControls.update();
        controlStartHandler = () => { userMovedRef.current = true; };
        activeControls.addEventListener('start', controlStartHandler);
        controls = activeControls;
        controlsRef.current = activeControls;

        const labels = modelLabels(buildings);
        const render = () => {
          if (cancelled || !renderer || !scene) return;
          renderer.render(scene, camera);
          drawLabels(labelContext, labelsCanvas.clientWidth, labelsCanvas.clientHeight, camera, labels);
        };

        const fitToViewport = () => {
          const width = sceneCanvas.clientWidth;
          const height = sceneCanvas.clientHeight;
          if (width <= 0 || height <= 0) return;
          fitCamera(camera, width, height);
          activeControls.update();
          activeControls.saveState();
          render();
        };
        resetViewRef.current = fitToViewport;

        const resize = () => {
          if (!renderer) return;
          const width = sceneCanvas.clientWidth;
          const height = sceneCanvas.clientHeight;
          if (width <= 0 || height <= 0) return;
          const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
          renderer.setPixelRatio(ratio);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          labelsCanvas.width = Math.round(width * ratio);
          labelsCanvas.height = Math.round(height * ratio);
          labelContext.setTransform(ratio, 0, 0, ratio, 0, 0);
          if (!userMovedRef.current) {
            fitCamera(camera, width, height);
            activeControls.update();
            activeControls.saveState();
          }
          render();
        };

        activeControls.addEventListener('change', render);
        observer = new ResizeObserver(resize);
        observer.observe(sceneCanvas);
        resizeHandler = resize;
        window.addEventListener('resize', resize);
        resize();
      } catch {
        if (!cancelled) onUnavailable();
      }
    };

    void initialize();
    return () => {
      cancelled = true;
      abortController.abort();
      cleanup();
    };
  }, [onUnavailable]);

  const zoom = (direction: 'in' | 'out') => {
    const controls = controlsRef.current;
    if (!controls) return;
    userMovedRef.current = true;
    if (direction === 'in') controls.dollyIn(1.25);
    else controls.dollyOut(1.25);
    controls.update();
  };

  const reset = () => {
    userMovedRef.current = false;
    resetViewRef.current?.();
  };

  return (
    <div className="airport-3d-scene" role="group" aria-label="Interactive illustrative 3D model of Hong Kong International Airport">
      <canvas ref={sceneCanvasRef} className="airport-3d-canvas" aria-hidden="true" />
      <canvas ref={labelsCanvasRef} className="airport-3d-labels" aria-hidden="true" />
      <div className="airport-3d-controls" aria-label="3D model controls">
        <button type="button" aria-label="Zoom in" onClick={() => zoom('in')}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom('out')}>−</button>
        <button type="button" aria-label="Reset 3D view" onClick={reset}>↺</button>
      </div>
      <span className="airport-3d-hint"><span>DRAG TO ORBIT</span><span className="airport-3d-hint-separator">·</span><span className="airport-3d-hint-zoom">SCROLL TO ZOOM</span></span>
    </div>
  );
}
