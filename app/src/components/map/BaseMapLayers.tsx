/**
 * CoolOps — Basemap switcher (dark / streets / satellite)
 * ------------------------------------------------------------------
 * Small segmented control overlaid on the map. Layers:
 *   dark      — Esri Dark Gray Canvas (command-center look, no API key)
 *   streets   — OpenStreetMap standard tiles (no API key, no watermark)
 *   satellite — Esri World Imagery (true satellite imagery, no API key)
 *
 * All providers are free public tile services requiring NO API key.
 * CARTO tiles were replaced because they now enforce API key registration
 * and stamp "API KEY REQUIRED" watermarks on unauthenticated requests.
 */

import { TileLayer } from 'react-leaflet';
import { Layers } from 'lucide-react';

type BaseLayerId = 'dark' | 'streets' | 'satellite';

export type { BaseLayerId };

interface BaseLayerDef {
  id: BaseLayerId;
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
  /** Sublayers composited on top of the base imagery (labels for satellite). */
  overlayUrl?: string;
  overlayAttribution?: string;
}

const BASE_LAYERS: BaseLayerDef[] = [
  {
    // Esri Dark Gray Canvas — 100% free ArcGIS Online public tile service.
    // No API key, no registration, no watermarks. Same provider as Satellite layer.
    // Works on localhost AND production without any configuration.
    id: 'dark',
    label: 'Dark',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution:
      '&copy; <a href="https://www.esri.com/">Esri</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 16,
    // Esri Dark Gray uses a separate reference layer for labels.
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    overlayAttribution: '&copy; Esri Reference Labels',
  },
  {
    // OpenStreetMap — the original free & open tile service, no API key ever.
    id: 'streets',
    label: 'Streets',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  {
    // Esri World Imagery — free ArcGIS Online public satellite service.
    id: 'satellite',
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 18,
    // Reference labels drawn above the photography so streets stay readable.
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    overlayAttribution: '&copy; Esri Reference labels',
  },
];

/** Segmented control rendered as a sibling of the MapContainer. */
export function BasemapSwitcher({
  value,
  onChange,
}: {
  value: BaseLayerId;
  onChange: (id: BaseLayerId) => void;
}) {
  return (
    <div
      className="absolute right-2 top-2 z-[500] flex items-center gap-0.5 rounded-lg border border-abyss-600/70 bg-abyss-900/90 p-0.5 backdrop-blur-sm"
      role="group"
      aria-label="Basemap layer"
    >
      <Layers className="ml-1 mr-0.5 h-3 w-3 text-mist-500" strokeWidth={2} />
      {BASE_LAYERS.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => onChange(l.id)}
          aria-pressed={value === l.id}
          className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition ${value === l.id
              ? 'bg-accent/20 text-accent ring-1 ring-accent/40'
              : 'text-mist-400 hover:bg-abyss-800/80 hover:text-mist-200'
            }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** Tile layers for the currently selected basemap (inside MapContainer). */
export function BasemapTiles({ id }: { id: BaseLayerId }) {
  const layer = BASE_LAYERS.find((l) => l.id === id) ?? BASE_LAYERS[0];
  return (
    <>
      <TileLayer
        key={layer.id}
        url={layer.url}
        attribution={layer.attribution}
        maxZoom={layer.maxZoom}
        className={
          layer.id === 'satellite' ? 'coolops-dim-satellite'
            : layer.id === 'dark' ? 'coolops-dark-basemap'
              : undefined
        }
      />
      {layer.overlayUrl && (
        <TileLayer
          key={`${layer.id}-overlay`}
          url={layer.overlayUrl}
          attribution={layer.overlayAttribution}
          maxZoom={layer.maxZoom}
        />
      )}
    </>
  );
}
