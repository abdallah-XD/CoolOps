/**
 * CoolOps — Heat Intelligence Map
 * ------------------------------------------------------------------
 * ARCHITECTURE:
 *   Layer 1 (Live): FortyGuard GeoJSON thermal tiles — polygons colored
 *     by real measured temperature using a 7-stop thermal gradient.
 *     Rendered with Leaflet canvas renderer for 13k+ polygon performance.
 *     Batch-rendered in requestAnimationFrame chunks to avoid blocking.
 *
 *   Layer 2: Operational zone circle markers — always visible.
 *     Clickable, color-coded by risk level from deterministic engine.
 *
 * DATA SOURCE:
 *   After heatmap fetch, the result is dispatched to AppContext so the
 *   Header, ZoneDetail, and every other panel reads the SAME source state.
 *   There is NO local liveStatus — all state is global.
 *
 * SECURITY:
 *   The API key is NEVER in this component. The Vite proxy injects it.
 */

import {
  Circle,
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import { CITIES, findZone, zonesOfCity } from '../../config/cities';
import { useApp, DataSource } from '../../store/AppContext';
import { zoneLevelAt } from '../../domain/riskEngine';
import { RISK_COLORS, RiskBadge, Spinner } from '../ui/primitives';
import { BasemapTiles, BasemapSwitcher, type BaseLayerId } from './BaseMapLayers';
import {
  fetchLiveHeatmap,
  getCachedHeatmap,
  getLegendBreaks,
  tempToColor,
} from '../../services/fortyguard/heatmapService';
import { hasApiKey } from '../../services/fortyguard/client';
import { CreditGuard } from '../../services/fortyguard/creditGuard';
import { configuredMode as heatConfiguredMode } from '../../services/heatService';
import type { City } from '../../domain/types';

// ── Re-center helper ─────────────────────────────────────────────────────
// Keyed on city.id only — the full city object reference changes on every
// render which previously caused a spurious double-fly whenever a zone was
// selected (ZoneFlyTo + MapReCenter both animating at the same time).

function MapReCenter({ city }: { city: City }) {
  const map = useMap();
  const cityId = city.id;
  useEffect(() => {
    map.flyTo([city.center.lat, city.center.lon], city.zoom, {
      animate: true,
      duration: 1.2,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, cityId]); // ← city.id only — zone changes must NOT re-trigger this
  return null;
}

// ── Fly-to-selected-zone helper ──────────────────────────────────────────
// Selecting a zone (map circle, alert card, ranking bar) flies the camera
// to that zone and zooms in — the handbook's "selected area details" flow.
const ZONE_FOCUS_ZOOM = 13;

function ZoneFlyTo({
  lat,
  lon,
  trigger,
}: {
  lat: number;
  lon: number;
  /** Changes whenever the selected zone changes. */
  trigger: string;
}) {
  const map = useMap();
  const prevTrigger = useRef<string | null>(null);
  useEffect(() => {
    // Skip the very first run: the initial zone is already centered.
    if (prevTrigger.current === null) {
      prevTrigger.current = trigger;
      return;
    }
    if (prevTrigger.current === trigger) return;
    prevTrigger.current = trigger;
    map.flyTo([lat, lon], ZONE_FOCUS_ZOOM, { animate: true, duration: 0.9 });
  }, [map, lat, lon, trigger]);
  return null;
}

// ── Scale control ────────────────────────────────────────────────────────

function MapScale() {
  const map = useMap();
  useEffect(() => {
    const control = L.control.scale({ imperial: true, metric: true, position: 'bottomleft' });
    control.addTo(map);
    return () => {
      control.remove();
    };
  }, [map]);
  return null;
}

// ── Hottest / coolest callout markers ────────────────────────────────────

const HOT_ICON = L.divIcon({
  className: 'coolops-extreme-icon',
  html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:3px;background:rgba(127,29,29,.85);border:1px solid rgba(248,113,113,.6);color:#fecaca;border-radius:999px;padding:2px 7px;font:700 10px/1.4 ui-monospace,monospace;white-space:nowrap;backdrop-filter:blur(2px);">🔥 HOTTEST</div>`,
  iconSize: [0, 0],
});
const COOL_ICON = L.divIcon({
  className: 'coolops-extreme-icon',
  html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:3px;background:rgba(13,59,102,.85);border:1px solid rgba(125,211,252,.5);color:#bae6fd;border-radius:999px;padding:2px 7px;font:700 10px/1.4 ui-monospace,monospace;white-space:nowrap;backdrop-filter:blur(2px);">❄ COOLEST</div>`,
  iconSize: [0, 0],
});

function ExtremeZoneMarkers() {
  const { snapshots, hour } = useApp();

  const extremes = useMemo(() => {
    if (snapshots.length < 2) return null;
    const tempAt = (s: (typeof snapshots)[number]) =>
      s.hourly[hour]?.temperatureC ?? s.observation.temperatureC;
    let hot = snapshots[0];
    let cool = snapshots[0];
    for (const s of snapshots) {
      if (tempAt(s) > tempAt(hot)) hot = s;
      if (tempAt(s) < tempAt(cool)) cool = s;
    }
    if (hot.zone.id === cool.zone.id) return null;
    return { hot, cool };
  }, [snapshots, hour]);

  if (!extremes) return null;

  return (
    <>
      <Marker
        position={[extremes.hot.zone.center.lat, extremes.hot.zone.center.lon]}
        icon={HOT_ICON}
        interactive={false}
        zIndexOffset={800}
      />
      <Marker
        position={[extremes.cool.zone.center.lat, extremes.cool.zone.center.lon]}
        icon={COOL_ICON}
        interactive={false}
        zIndexOffset={800}
      />
    </>
  );
}

// ── Canvas GeoJSON layer (performance for 13k+ polygons) ──────────────
// Uses an atomic swap pattern: the NEW layer is added to the map first,
// then the OLD layer is removed — preventing the blank-map flash that
// occurred when remove() ran before the next layer was ready to paint.

function LiveHeatLayer({
  result,
  map,
  renderer,
}: {
  result: import('../../services/fortyguard/heatmapService').LiveHeatmapResult;
  map: L.Map;
  /** Shared canvas renderer — MUST come from the parent's persistent ref.
   *  Separate L.canvas() per zone stacks individual <canvas> elements;
   *  only the topmost one receives mouse events, so hover temperature
   *  only ever works on the last-rendered zone. Sharing one renderer
   *  keeps all zone tiles on the same canvas, fixing hit-testing. */
  renderer: L.Canvas;
}) {
  const layerRef = useRef<L.GeoJSON | null>(null);

  useEffect(() => {
    const { geojson, minTempC, maxTempC } = result;
    if (!geojson.features.length) {
      if (layerRef.current) {
        layerRef.current.remove();
        layerRef.current = null;
      }
      return;
    }

    const CHUNK_SIZE = 500;
    const features = geojson.features;
    const total = features.length;
    let rendered = 0;
    let cancelled = false;

    const newLayer = L.geoJSON(undefined, {
      renderer,
      // interactive: false — thermal tiles must NOT capture mouse events.
      // Hover temperature is handled by a map-level mousemove handler in
      // MapInner; keeping tiles non-interactive lets clicks fall through
      // to zone circle layers underneath.
      interactive: false,
      style: (feature: GeoJSON.Feature | undefined) => {
        const temp = ((feature?.properties as Record<string, number>)?.avgTemp) ?? 30;
        return {
          fillColor: tempToColor(temp, minTempC, maxTempC),
          fillOpacity: 0.62,
          color: 'transparent',
          weight: 0,
          interactive: false,
        } as L.PathOptions;
      },
      // No onEachFeature — tooltip handled by map-level mousemove below.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    // Atomic swap: add new → remove old (zero blank-map frames)
    const prevLayer = layerRef.current;
    newLayer.addTo(map);
    if (prevLayer) prevLayer.remove();
    layerRef.current = newLayer;

    function addChunk() {
      if (cancelled) return;
      const end = Math.min(rendered + CHUNK_SIZE, total);
      newLayer.addData({ ...geojson, features: features.slice(rendered, end) } as GeoJSON.FeatureCollection);
      rendered = end;
      if (rendered < total) requestAnimationFrame(addChunk);
    }
    requestAnimationFrame(addChunk);

    return () => {
      cancelled = true;
      if (layerRef.current === newLayer) {
        newLayer.remove();
        layerRef.current = null;
      }
    };
  // fetchedAt changes whenever a genuinely new result arrives.
  }, [result.fetchedAt, map, renderer]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}


// ── Inner map component (has map context) ─────────────────────────────

function MapInner() {
  const map = useMap();
  const {
    snapshots, zoneId, selectZone, hour,
    allZoneHeatmaps, dataSource,
  } = useApp();

  // ── Shared canvas renderer ─────────────────────────────────────────
  // ONE persistent L.canvas() for all zones. Creating a new L.canvas()
  // per zone stacks separate <canvas> DOM elements; only the topmost
  // responds to mouse events — so hover only ever works on the last zone.
  // A single shared renderer keeps all tiles on the same canvas context.
  const canvasRenderer = useRef(L.canvas({ padding: 0.5, tolerance: 3 }));

  // ── Thermal hover tooltip (map-level) ─────────────────────────────
  // Tiles are non-interactive (clicks fall through to zone circles).
  // Instead, a map mousemove event does point-in-bbox lookup across ALL
  // loaded zones and moves a single floating L.Tooltip to show temperature.
  const allZoneHeatmapsRef = useRef(allZoneHeatmaps);
  useEffect(() => { allZoneHeatmapsRef.current = allZoneHeatmaps; }, [allZoneHeatmaps]);

  useEffect(() => {
    const tt = L.tooltip({
      permanent: true,
      direction: 'top',
      opacity: 0.95,
      offset: [0, -6],
    }).setContent('');

    const onMove = (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      let foundTemp: number | null = null;

      // Iterate zones; break as soon as we find a tile bbox containing cursor.
      outer: for (const result of Object.values(allZoneHeatmapsRef.current)) {
        if (!result?.tiles.length) continue;
        for (const tile of result.tiles) {
          const coords = tile.geometry.coordinates[0];
          let minLon = coords[0][0], maxLon = coords[0][0];
          let minLat = coords[0][1], maxLat = coords[0][1];
          for (let i = 1; i < coords.length; i++) {
            const lo = coords[i][0], la = coords[i][1];
            if (lo < minLon) minLon = lo; if (lo > maxLon) maxLon = lo;
            if (la < minLat) minLat = la; if (la > maxLat) maxLat = la;
          }
          if (lng >= minLon && lng <= maxLon && lat >= minLat && lat <= maxLat) {
            foundTemp = tile.avgTemp;
            break outer;
          }
        }
      }

      if (foundTemp !== null) {
        tt.setLatLng(e.latlng).setContent(
          `<div style="font:700 11px/1.4 ui-monospace,monospace">${foundTemp.toFixed(1)}°C<div style="font-size:9px;font-weight:400;color:#8595b0">FortyGuard Live</div></div>`
        );
        if (!map.hasLayer(tt)) tt.addTo(map);
      } else {
        if (map.hasLayer(tt)) map.removeLayer(tt);
      }
    };

    const onOut = () => { if (map.hasLayer(tt)) map.removeLayer(tt); };

    map.on('mousemove', onMove);
    map.on('mouseout', onOut);
    return () => {
      map.off('mousemove', onMove);
      map.off('mouseout', onOut);
      if (map.hasLayer(tt)) map.removeLayer(tt);
    };
  }, [map]); // allZoneHeatmaps read via ref — no re-subscribe on zone load

  return (
    <>
      {/* All zone heatmaps share the same canvas renderer */}
      {Object.entries(allZoneHeatmaps).map(([zid, result]) =>
        result && result.tiles.length > 0 ? (
          <LiveHeatLayer
            key={`heat-${zid}`}
            result={result}
            map={map}
            renderer={canvasRenderer.current}
          />
        ) : null,
      )}

      {snapshots.map((snapshot) => {
        const level = zoneLevelAt(snapshot, hour);
        const selected = snapshot.zone.id === zoneId;
        const temp =
          snapshot.hourly[hour]?.temperatureC ?? snapshot.observation.temperatureC;

        // Per-zone heatmap indicator: zones WITH thermal data → dashed low-opacity
        // circle (heatmap tiles carry the visual weight); zones WITHOUT data →
        // solid, more-visible circle so the operator knows coverage is missing.
        const hasHeatmap = !!(allZoneHeatmaps as Record<string, unknown>)[snapshot.zone.id];
        const anyHeatmap = Object.keys(allZoneHeatmaps).length > 0;

        return (
          <Circle
            key={snapshot.zone.id}
            center={[snapshot.zone.center.lat, snapshot.zone.center.lon]}
            radius={snapshot.zone.radiusM ?? 800}
            pathOptions={{
              color: selected ? '#ffffff' : RISK_COLORS[level],
              fillColor: RISK_COLORS[level],
              fillOpacity: selected
                ? 0.22
                : hasHeatmap ? 0.06 : (anyHeatmap ? 0.20 : 0.20),
              weight: selected ? 3 : hasHeatmap ? 1.5 : 2,
              dashArray: (!selected && hasHeatmap) ? '6 4' : undefined,
            }}
            eventHandlers={{
              click: () => {
                // selectZone updates the right panel and triggers ZoneFlyTo
                // via useEffect — no duplicate flyTo here to avoid closing tooltip.
                selectZone(snapshot.zone.id);
              },
            }}
          >
            {/* Tooltip stays visible during map animation (unlike Popup which
                closes on flyTo). Shows full zone info + click hint. */}
            <Tooltip
              direction="top"
              offset={[0, -12]}
              opacity={1}
              sticky={false}
            >
              <div style={{ fontFamily: 'inherit', minWidth: 160 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 12 }}>{snapshot.zone.name}</span>
                  <code style={{ background: '#0f1a2e', color: '#8595b0', borderRadius: 3, padding: '1px 4px', fontSize: 9 }}>
                    {snapshot.zone.code}
                  </code>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 12px', fontSize: 11, marginBottom: 4 }}>
                  <div>
                    <div style={{ fontSize: 9, color: '#5e7090', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Temp</div>
                    <div style={{ fontFamily: 'monospace', fontWeight: 700, color: RISK_COLORS[level] }}>{temp.toFixed(1)}°C</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 9, color: '#5e7090', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Feels like</div>
                    <div style={{ fontFamily: 'monospace', fontWeight: 700 }}>{snapshot.observation.feelsLikeC.toFixed(1)}°C</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                  <RiskBadge level={level} small />
                  <span style={{ fontSize: 10, color: dataSource === 'live' ? '#34d399' : '#fbbf24', fontWeight: 600 }}>
                    {dataSource === 'live' ? '⚡ Live' : '⚙ Demo'}
                  </span>
                </div>
                <div style={{ fontSize: 9, color: '#6b7a94', borderTop: '1px solid #1e2d45', paddingTop: 3, marginTop: 1 }}>
                  Click to analyse →
                </div>
              </div>
            </Tooltip>
          </Circle>
        );
      })}
    </>
  );
}

// ── Status badge ─────────────────────────────────────────────────────────

function MapStatusBadge({ dataSource, label }: { dataSource: DataSource; label: string }) {
  const cfg: Record<DataSource, { dot: string; text: string; border: string }> = {
    live:    { dot: 'bg-emerald-400 animate-pulse', text: 'text-emerald-300', border: 'border-emerald-400/30' },
    loading: { dot: 'bg-sky-400 animate-pulse',     text: 'text-sky-300',     border: 'border-sky-400/30' },
    demo:    { dot: 'bg-amber-400',                  text: 'text-amber-300',   border: 'border-amber-400/30' },
    error:   { dot: 'bg-red-400',                    text: 'text-red-300',     border: 'border-red-400/30' },
  };
  const c = cfg[dataSource];

  return (
    <div className={`flex items-center gap-1.5 rounded-md bg-abyss-900/90 px-2 py-1 text-[10px] font-semibold backdrop-blur-sm border ${c.border}`}>
      {dataSource === 'loading'
        ? <Spinner size={10} />
        : <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      }
      <span className={c.text}>{label}</span>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────

export function HeatMap() {
  const {
    cityId, zoneId, hour, dataSource, operationalContext,
    liveHeatmap, setLiveHeatmap, reportHeatmapSource,
    setZoneHeatmap, clearAllZoneHeatmaps,
    loadingHeat,
  } = useApp();
  const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0];
  const [basemap, setBasemap] = useState<BaseLayerId>('dark');

  // Thermal-layer lifecycle, surfaced to the operator — the old silent
  // null made the live thermal layer look permanently missing.
  type ThermalState = 'idle' | 'generating' | 'live' | 'unavailable';
  const [thermal, setThermal] = useState<{ state: ThermalState; reason?: string }>({
    state: 'idle',
  });
  const [retryNonce, setRetryNonce] = useState(0);

  // Live elapsed counter while the LTM job runs — a static "(~1 min)" felt
  // frozen past 60s. Official docs: generation "may take several minutes";
  // measured reality for a ~9 mi² AOI is 20–90 s, hard client cap 180 s.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (thermal.state !== 'generating') {
      setElapsed(0);
      return;
    }
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [thermal.state]);

  // Fetch live heatmap — results go back to global state.
  // Per the handbook's "selected area details" flow, the thermal layer is
  // fetched for the SELECTED ZONE only (compact AOI → fast + few credits).
  // Keyed on zone only — NOT hour (see effect comment below).
  // ── Fetch heatmaps for ALL zones in parallel ──────────────────────────
  // Each zone's result is stored independently via setZoneHeatmap — no zone
  // clears another's layer. Zones already cached (15-min TTL) return instantly
  // from getCachedHeatmap so they cost 0 API credits on re-render.
  // When hour changes: clearAllZoneHeatmaps() wipes the cache so all zones
  // refetch fresh data for the new time window.
  const cityZones = useMemo(() => zonesOfCity(city.id), [city.id]);

  // Hour change — trigger a fresh fetch for all zones.
  // Incrementing retryNonce re-runs the main fetch effect below, which
  // checks getCachedHeatmap (keyed by hour) and issues new API calls for
  // the new hour. Old tiles stay visible during loading — no blank flash.
  useEffect(() => {
    if (heatConfiguredMode() === 'mock' || !hasApiKey()) return;
    setRetryNonce((n) => n + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hour]);

  // Fetch heatmaps for ALL zones whenever city changes or retryNonce bumps.
  // Each zone is fetched in parallel — no waiting, no queuing.
  useEffect(() => {
    if (heatConfiguredMode() === 'mock' || !hasApiKey()) {
      setLiveHeatmap(null);
      reportHeatmapSource('demo');
      setThermal({ state: 'idle' });
      return;
    }

    const currentHour = new Date().getHours();
    let anyGenerating = false;

    // Stagger zone API requests by 800ms each to avoid FortyGuard rate limiting.
    // Firing 6 parallel jobs simultaneously caused some to be silently dropped.
    // Selected zone is sorted first (0ms delay) so the operator's current zone
    // renders immediately; remaining zones load progressively in the background.
    const sortedZones = [...cityZones].sort((a) => (a.id === zoneId ? -1 : 1));
    const timers: ReturnType<typeof setTimeout>[] = [];
    let apiCallIndex = 0;

    sortedZones.forEach((zone) => {
      // Check cache first — zero credits if fresh cache hit.
      const cached = getCachedHeatmap(zone.id, currentHour);
      if (cached && cached.tiles.length > 0) {
        setZoneHeatmap(zone.id, cached);
        if (zone.id === zoneId) {
          reportHeatmapSource('live');
          setThermal({ state: 'live' });
        }
        return;
      }

      // No cache — stagger API submission by 800ms per non-cached zone.
      anyGenerating = true;
      if (zone.id === zoneId) {
        reportHeatmapSource('loading');
        setThermal({ state: 'generating' });
      }

      const delay = apiCallIndex * 800;
      apiCallIndex++;

      const t = setTimeout(() => {
        fetchLiveHeatmap(city, currentHour, zone.id).then(({ result, error }) => {
          if (result && result.tiles.length > 0) {
            setZoneHeatmap(zone.id, result);
            if (zone.id === zoneId) {
              reportHeatmapSource('live');
              setThermal({ state: 'live' });
            }
          } else if (zone.id === zoneId) {
            reportHeatmapSource('demo');
            const reason = !CreditGuard.allowHeatmap()
              ? `Thermal-layer budget spent today (${CreditGuard.statusSummary()}).`
              : (error ?? 'Zone thermal data unavailable for this time window.');
            setThermal({ state: 'unavailable', reason });
          }
        });
      }, delay);
      timers.push(t);
    });

    if (!anyGenerating) {
      reportHeatmapSource('live');
      setThermal({ state: 'live' });
    }

    // Cancel any pending zone-fetch timers if the effect re-runs (city/retry change).
    return () => { timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city.id, retryNonce]);

  const legendBreaks = useMemo(() => {
    if (!liveHeatmap) return null;
    return getLegendBreaks(liveHeatmap.minTempC, liveHeatmap.maxTempC);
  }, [liveHeatmap]);

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={[city.center.lat, city.center.lon]}
        zoom={city.zoom}
        className="h-full w-full"
        scrollWheelZoom
        attributionControl
        preferCanvas
      >
        <BasemapTiles id={basemap} />
        <MapReCenter city={city} />
        <ZoneFlyTo
          lat={findZone(zoneId)?.center.lat ?? city.center.lat}
          lon={findZone(zoneId)?.center.lon ?? city.center.lon}
          trigger={zoneId}
        />
        <MapScale />
        <ExtremeZoneMarkers />
        <MapInner />
      </MapContainer>

      {/* ── Basemap switcher (top-right) ──────────────────────────── */}
      <BasemapSwitcher value={basemap} onChange={setBasemap} />

      {/* ── Data source badge (top-left) — reads global state ─────── */}
      <div className="absolute left-2 top-2 z-[500] flex flex-col items-start gap-1.5">
        <MapStatusBadge
          dataSource={dataSource}
          label={operationalContext.dataSourceLabel}
        />

        {/* Thermal-layer lifecycle chip — never silent again */}
        {/* Thermal-layer lifecycle chip — improved progress indicator */}
        {thermal.state === 'generating' && (
          <div className="flex flex-col gap-1 rounded-md border border-sky-400/30 bg-abyss-900/95 px-2 py-1.5 text-[10px] font-semibold text-sky-300 backdrop-blur-sm">
            <div className="flex items-center gap-1.5">
              <Spinner size={10} />
              <span>
                Generating thermal map
                {' · '}
                <span className="font-mono">
                  {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                </span>
                {' · '}
                <span className="text-[9px] font-normal text-sky-400/70">60m · FortyGuard LTM</span>
              </span>
            </div>
            {/* Animated progress bar — estimates 0→100% over 90s (typical job time) */}
            <div className="h-0.5 w-full overflow-hidden rounded-full bg-sky-400/20">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-1000"
                style={{ width: `${Math.min(98, (elapsed / 90) * 100).toFixed(0)}%` }}
              />
            </div>
            {elapsed >= 90 && (
              <span className="text-[9px] font-normal text-sky-400/60">Taking longer than usual — still processing…</span>
            )}
          </div>
        )}
        {thermal.state === 'unavailable' && (
          <div
            className="max-w-[300px] rounded-md border border-amber-400/30 bg-abyss-900/90 px-2 py-1 text-[10px] font-medium text-amber-300 backdrop-blur-sm"
            title={thermal.reason}
          >
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
              Thermal layer unavailable — zone data stays live
            </span>
            {thermal.reason && (
              <span className="mt-0.5 block text-[9px] leading-snug text-amber-200/70">
                {thermal.reason.length > 110
                  ? `${thermal.reason.slice(0, 110)}…`
                  : thermal.reason}
              </span>
            )}
            <div className="mt-1 flex gap-1">
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="rounded border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-200 transition hover:bg-amber-400/10"
              >
                Retry
              </button>
              {!CreditGuard.allowHeatmap() && (
                <button
                  type="button"
                  onClick={() => {
                    CreditGuard.refill();
                    setRetryNonce((n) => n + 1);
                  }}
                  className="rounded border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-300 transition hover:bg-emerald-400/20"
                  title="Resets today's local credit guard (env + heatmap). The FortyGuard account itself is billed only for jobs that complete."
                >
                  Refill daily budget
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Thermal scale legend (above attribution, bottom-right) ── */}
      {liveHeatmap && legendBreaks && (
        <div className="absolute bottom-9 right-2 z-[500] rounded-lg bg-abyss-900/92 px-3 py-2 text-[10px] backdrop-blur-sm border border-abyss-700/60">
          <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-widest text-mist-500">
            Thermal Scale — FortyGuard Live
          </div>
          <div className="flex flex-col gap-1">
            {legendBreaks.map((b, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="h-2.5 w-5 rounded-sm shrink-0" style={{ background: b.color }} />
                <span className="font-mono text-mist-300">{b.label}</span>
              </div>
            ))}
          </div>
          {liveHeatmap.stats && (
            <div className="mt-1.5 border-t border-abyss-700/50 pt-1.5 font-mono text-[9px] leading-relaxed text-mist-400">
              stats_data · mean{' '}
              <span className="text-mist-200">
                {(liveHeatmap.stats.meanTempC ?? liveHeatmap.meanTempC).toFixed(1)}°C
              </span>
              {liveHeatmap.stats.stdDevC !== null && (
                <> · σ {liveHeatmap.stats.stdDevC.toFixed(1)}</>
              )}
              {' '}· n={liveHeatmap.tileCount.toLocaleString()} tiles
            </div>
          )}
        </div>
      )}

      {/* ── Updating indicator (non-blocking) ─────────────────────── */}
      {/* Snapshots are always pre-seeded, so a refresh never needs to hide
          the map. A slim top-center pill shows progress instead of the old
          full-screen overlay that made zones appear to vanish (~60s). */}
      {loadingHeat && (
        <div className="pointer-events-none absolute left-1/2 top-2 z-[600] -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-sky-400/30 bg-abyss-900/90 px-3 py-1 text-[10px] font-semibold text-sky-300 shadow-panel backdrop-blur-sm">
            <Spinner size={10} />
            Fetching live zone intelligence…
          </div>
        </div>
      )}
    </div>
  );
}
