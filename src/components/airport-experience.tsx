'use client';

import { useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { MAP_VIEWBOX } from '../data/airport-map';
import { Airport3DModel } from './hkia-3d-model';

type MapView = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

type DragStart = {
  clientX: number;
  clientY: number;
  offsetX: number;
  offsetY: number;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

function MapControls({
  scale,
  canReset,
  onZoom,
  onReset,
}: {
  scale: number;
  canReset: boolean;
  onZoom: (change: number) => void;
  onReset: () => void;
}) {
  return (
    <div className="map-controls" aria-label="Map controls">
      <button type="button" aria-label="Zoom in" disabled={scale >= MAX_ZOOM} onClick={() => onZoom(ZOOM_STEP)}>
        <span aria-hidden="true">+</span>
      </button>
      <button type="button" aria-label="Zoom out" disabled={scale <= MIN_ZOOM} onClick={() => onZoom(-ZOOM_STEP)}>
        <span aria-hidden="true">−</span>
      </button>
      <button type="button" className="reset-control" aria-label="Reset map view" disabled={!canReset} onClick={onReset}>
        <span aria-hidden="true">↺</span>
      </button>
    </div>
  );
}

export function AirportExperience() {
  const [view, setView] = useState<MapView>({ scale: 1, offsetX: 0, offsetY: 0 });
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const [modelUnavailable, setModelUnavailable] = useState(false);
  const dragStart = useRef<DragStart | null>(null);
  const centerX = MAP_VIEWBOX.width / 2;
  const centerY = MAP_VIEWBOX.height / 2;

  const zoomBy = (change: number) => {
    setView((current) => {
      const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((current.scale + change).toFixed(2))));
      return scale === MIN_ZOOM
        ? { scale, offsetX: 0, offsetY: 0 }
        : { ...current, scale };
    });
  };

  const beginDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    dragStart.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      offsetX: view.offsetX,
      offsetY: view.offsetY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const moveMap = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = dragStart.current;
    if (!start) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(bounds.width / MAP_VIEWBOX.width, bounds.height / MAP_VIEWBOX.height);
    if (scale <= 0) return;
    setView((current) => ({
      ...current,
      offsetX: start.offsetX + (event.clientX - start.clientX) / scale,
      offsetY: start.offsetY + (event.clientY - start.clientY) / scale,
    }));
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    dragStart.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const resetMap = () => {
    dragStart.current = null;
    setView({ scale: 1, offsetX: 0, offsetY: 0 });
  };

  const useMapFallback = useCallback(() => {
    setMode('2d');
    setModelUnavailable(true);
    setModeNotice('The 3D view is unavailable. Showing the 2D airport map instead.');
  }, []);

  const selectMode = (nextMode: '3d' | '2d') => {
    setMode(nextMode);
    setModeNotice(null);
    if (nextMode === '3d') setModelUnavailable(false);
  };

  return (
    <main className="airport-shell" data-mode={mode}>
      <h1 className="visually-hidden">Hong Kong International Airport interactive map</h1>
      <div className="map-viewport" role="region" aria-label="Hong Kong International Airport map">
        {!modelUnavailable && (
          <div className={`airport-3d-layer${mode === '2d' ? ' is-hidden' : ''}`} aria-hidden={mode === '2d'}>
            <Airport3DModel onUnavailable={useMapFallback} />
          </div>
        )}
        {mode === '2d' && (
          <>
            <svg
              className={`airport-svg${dragging ? ' is-dragging' : ''}`}
              viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Hong Kong International Airport runways, taxiways, aprons and terminals"
              onPointerDown={beginDrag}
              onPointerMove={moveMap}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <title>Hong Kong International Airport, runway and terminal layout</title>
              <g transform={`translate(${view.offsetX} ${view.offsetY}) translate(${centerX} ${centerY}) scale(${view.scale}) translate(${-centerX} ${-centerY})`}>
                <image href="/images/hkia-airport.svg" width={MAP_VIEWBOX.width} height={MAP_VIEWBOX.height} />
              </g>
            </svg>
            <MapControls
              scale={view.scale}
              canReset={view.scale !== MIN_ZOOM || view.offsetX !== 0 || view.offsetY !== 0}
              onZoom={zoomBy}
              onReset={resetMap}
            />
          </>
        )}
        {modeNotice && <div className="map-mode-notice" role="status">{modeNotice}</div>}
      </div>

      <div className="map-chrome">
        <a className="map-brand" href="/" aria-label="TinyHKG airport map home">
          <span className="map-brand-mark" aria-hidden="true">H</span>
          <span className="map-brand-copy">
            <strong>tiny<span>hkg</span></strong>
            <small>CHEK LAP KOK <i>·</i> VHHH</small>
          </span>
        </a>

        <div className="map-mode-switch" role="group" aria-label="Airport map view">
          <button type="button" className={mode === '3d' ? 'is-active' : ''} aria-pressed={mode === '3d'} onClick={() => selectMode('3d')}>
            3D
          </button>
          <button type="button" className={mode === '2d' ? 'is-active' : ''} aria-pressed={mode === '2d'} onClick={() => selectMode('2d')}>
            2D
          </button>
        </div>

        <div className="map-attribution">
          <span className="map-gesture-hint">
            {mode === '3d' ? 'DRAG TO ORBIT · SCROLL TO ZOOM' : 'DRAG TO PAN · USE + / − TO ZOOM'}
            {mode === '3d' && <i className="portrait-orientation-note"> · PORTRAIT VIEW ROTATED</i>}
          </span>
          <span>Map data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></span>
          <span className="map-data-note">Grass areas follow mapped OSM land cover <i>·</i> Live aircraft data not connected</span>
        </div>
      </div>
    </main>
  );
}
