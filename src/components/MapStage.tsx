import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowRight, BusFront, Car, CarTaxiFront, Footprints, MapPin, Maximize2, Minimize2 } from 'lucide-react';
import type { Place, TravelOption } from '../types';
import { formatDuration, waitNote } from '../lib/format';
import { WingIcon } from './WingIcon';
import '../results-actions.css';

type MapStageProps = {
  landing: Place | null;
  car: Place | null;
  pickup: Place | null;
  option: TravelOption | null;
  onTryExample: () => void;
  onMapPick: (kind: 'landing' | 'car', lat: number, lon: number) => Promise<void> | void;
};

const WING_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="24" height="24" fill="none" aria-hidden="true"><path d="M3.5 18.5C8.5 5.5 31.5 5.5 36.5 18.5L29.5 20.8C26.5 13.5 13.5 13.5 10.5 20.8L3.5 18.5Z" fill="#fffaf2"/><path d="M10.5 20.8 20 29.2M29.5 20.8 20 29.2M15.5 19.4 20 29.2M24.5 19.4 20 29.2" stroke="#122826" stroke-width="1.5" stroke-linecap="round"/><circle cx="20" cy="31.4" r="2.7" fill="#122826"/></svg>`;

const CAR_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;

const PICKUP_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/></svg>`;

function markerIcon(kind: 'landing' | 'car' | 'pickup'): L.DivIcon {
  const label = kind === 'landing' ? 'Landing' : kind === 'car' ? 'Your car' : 'Lyn pickup';
  const svg = kind === 'landing' ? WING_PIN_SVG : kind === 'car' ? CAR_PIN_SVG : PICKUP_PIN_SVG;
  return L.divIcon({
    className: 'pin-wrap',
    html: `<span class="map-marker map-marker--${kind}"><span class="map-marker-label">${label}</span><span class="map-pin map-pin--${kind}"><span class="map-pin-icon">${svg}</span></span></span>`,
    iconSize: [150, 78],
    iconAnchor: [75, 74],
  });
}

function Placeholder({ onTryExample, onPickOnMap }: { onTryExample: () => void; onPickOnMap: () => void }) {
  return (
    <div className="map-frame map-frame--placeholder">
      <div className="map-placeholder">
        <svg
          className="contour-art"
          viewBox="0 0 900 700"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          focusable="false"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.3">
            <path d="M-80 120 C 80 40 190 170 330 110 S 590 10 820 100 S 980 130 1020 90" />
            <path d="M-80 195 C 80 115 200 245 350 185 S 600 85 830 175 S 980 205 1020 165" />
            <path d="M-80 270 C 80 190 210 320 360 260 S 610 160 840 250 S 980 280 1020 240" />
            <path d="M-80 470 C 80 390 210 520 370 460 S 620 360 850 450 S 980 480 1020 440" />
            <path d="M-80 545 C 80 465 220 595 380 535 S 630 435 860 525 S 980 555 1020 515" />
            <path d="M-80 620 C 80 540 230 670 390 610 S 640 510 870 600 S 980 630 1020 590" />
            <path d="M-80 695 C 80 615 240 745 400 685 S 650 585 880 675 S 980 705 1020 665" />
          </g>
          <g fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".75">
            <ellipse cx="360" cy="360" rx="250" ry="170" transform="rotate(-16 360 360)" />
            <ellipse cx="360" cy="360" rx="195" ry="130" transform="rotate(-16 360 360)" />
            <ellipse cx="360" cy="360" rx="135" ry="86" transform="rotate(-16 360 360)" />
            <ellipse cx="360" cy="360" rx="72" ry="44" transform="rotate(-16 360 360)" />
          </g>
        </svg>

        <div className="placeholder-art" aria-hidden="true">
          <svg className="placeholder-path" viewBox="0 0 900 700" preserveAspectRatio="none">
            <path d="M 540 390 C 610 300 680 360 720 260 S 790 210 830 130" />
          </svg>
          <span className="art-pin art-pin--landing">
            <WingIcon size={24} color="#fffaf2" lineColor="#122826" />
          </span>
          <span className="art-label art-label--landing">Landing</span>
          <span className="art-chip art-chip--taxi">
            <CarTaxiFront size={13} strokeWidth={2.2} /> Taxi
          </span>
          <span className="art-chip art-chip--bus">
            <BusFront size={13} strokeWidth={2.2} /> Bus 62
          </span>
          <span className="art-chip art-chip--walk">
            <Footprints size={13} strokeWidth={2.2} /> Walk
          </span>
          <span className="art-pin art-pin--car">
            <Car size={21} strokeWidth={2.3} />
          </span>
          <span className="art-label art-label--car">Your car</span>
        </div>

        <div className="placeholder-panel">
          <h2>Your way back, mapped.</h2>
          <p>
            Set where you landed and where your car is. Taxi, train, bus and walking options will appear here
            on the map.
          </p>
          <div className="placeholder-actions">
            <button type="button" className="example-button" onClick={onTryExample}>
              Try the Peak District example
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="example-button" onClick={onPickOnMap}>
              <MapPin size={15} aria-hidden="true" />
              Place pins on the map
            </button>
          </div>
        </div>

        <span className="placeholder-credit">Map data © OpenStreetMap contributors</span>
      </div>
    </div>
  );
}

function captionFor(
  option: TravelOption | null,
  landing: Place | null,
  car: Place | null,
): { kicker: string; title: string; meta: string } | null {
  if (option) {
    const wait = option.kind === 'transit' ? waitNote(option.waitSec) : null;
    return {
      kicker: option.tag === 'Our pick' ? 'Our pick' : 'Selected route',
      title: option.title,
      meta: [formatDuration(option.durationSec), wait].filter(Boolean).join(' · '),
    };
  }
  if (landing && car) {
    return { kicker: 'Your retrieve', title: 'Places pinned', meta: 'Press Find my way back to draw the route' };
  }
  if (landing) {
    return { kicker: 'Your retrieve', title: 'Landing pinned', meta: 'Add where your car is' };
  }
  if (car) {
    return { kicker: 'Your retrieve', title: 'Car pinned', meta: 'Add where you landed' };
  }
  return null;
}

export function MapStage({ landing, car, pickup, option, onTryExample, onMapPick }: MapStageProps) {
  const mapElRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [pickMode, setPickMode] = useState<'landing' | 'car' | null>(null);
  const pickModeRef = useRef<'landing' | 'car' | null>(null);
  const landingRef = useRef<Place | null>(landing);
  const carRef = useRef<Place | null>(car);
  const onMapPickRef = useRef(onMapPick);
  onMapPickRef.current = onMapPick;
  const mapVisible = Boolean(landing || car) || pickMode !== null;

  useEffect(() => {
    landingRef.current = landing;
  }, [landing]);

  useEffect(() => {
    carRef.current = car;
  }, [car]);

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);

  // Expand the map over the whole page while full screen is on.
  useEffect(() => {
    if (!fullscreen) return;
    const panel = mapElRef.current?.closest('.map-panel');
    panel?.classList.add('is-map-fullscreen');
    document.body.classList.add('map-fullscreen-open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      panel?.classList.remove('is-map-fullscreen');
      document.body.classList.remove('map-fullscreen-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!mapVisible) setFullscreen(false);
  }, [mapVisible]);

  useEffect(() => {
    if (!mapVisible) return;
    const container = mapElRef.current;
    if (!container) return;

    const map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 3,
      worldCopyJump: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    map.setView([54.2, -2.5], 5);

    markerLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    leafletMapRef.current = map;

    map.on('click', (event: L.LeafletMouseEvent) => {
      let mode = pickModeRef.current;
      // Allow a tap on the map to set the first missing location without a separate toggle.
      if (!mode) {
        if (!landingRef.current) mode = 'landing';
        else if (!carRef.current) mode = 'car';
        else return;
      }
      // Ignore more clicks until the pin is set.
      pickModeRef.current = null;
      Promise.resolve(onMapPickRef.current(mode, event.latlng.lat, event.latlng.lng)).finally(() => {
        setPickMode((current) => (current === mode ? null : current));
      });
    });

    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    setReady(true);

    return () => {
      observer.disconnect();
      map.remove();
      leafletMapRef.current = null;
      markerLayerRef.current = null;
      routeLayerRef.current = null;
      setReady(false);
    };
  }, [mapVisible]);

  useEffect(() => {
    const map = leafletMapRef.current;
    const markerLayer = markerLayerRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !markerLayer || !routeLayer || !ready) return;

    markerLayer.clearLayers();
    routeLayer.clearLayers();

    const boundsPoints: L.LatLng[] = [];

    const addMarker = (place: Place, kind: 'landing' | 'car' | 'pickup') => {
      const marker = L.marker([place.lat, place.lon], {
        icon: markerIcon(kind),
        keyboard: false,
        draggable: kind !== 'pickup',
        zIndexOffset: kind === 'landing' ? 1000 : kind === 'car' ? 900 : 800,
      });
      if (kind !== 'pickup') {
        marker.on('dragend', () => {
          const position = marker.getLatLng();
          void onMapPickRef.current(kind, position.lat, position.lng);
        });
      }
      marker.addTo(markerLayer);
      boundsPoints.push(L.latLng(place.lat, place.lon));
    };

    if (landing) addMarker(landing, 'landing');
    if (car) addMarker(car, 'car');
    if (pickup) addMarker(pickup, 'pickup');

    if (option) {
      for (const segment of option.segments) {
        if (segment.coords.length < 2) continue;
        const latlngs = segment.coords.map(([lat, lon]) => L.latLng(lat, lon));
        L.polyline(latlngs, {
          color: '#ffffff',
          weight: 9,
          opacity: 0.92,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(routeLayer);
        L.polyline(latlngs, {
          color: segment.color,
          weight: 5,
          opacity: 1,
          lineJoin: 'round',
          lineCap: 'round',
          dashArray: segment.dash ? '1 11' : undefined,
          interactive: false,
        }).addTo(routeLayer);
        boundsPoints.push(...latlngs);
      }
    }

    if (boundsPoints.length === 0) return;
    const bounds = L.latLngBounds(boundsPoints);
    if (!bounds.isValid()) return;

    if (bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 250) {
      map.setView(bounds.getCenter(), 15, { animate: false });
    } else {
      map.fitBounds(bounds, {
        paddingTopLeft: [36, 66],
        paddingBottomRight: [36, 46],
        maxZoom: 14,
        animate: false,
      });
    }
  }, [landing, car, pickup, option, ready]);

  if (!mapVisible) {
    return <Placeholder onTryExample={onTryExample} onPickOnMap={() => setPickMode('landing')} />;
  }

  const caption = captionFor(option, landing, car);

  return (
    <div className={`map-frame${fullscreen ? ' is-fullscreen' : ''}`}>
      <div
        ref={mapElRef}
        className={`map-canvas${pickMode ? ' is-picking' : ''}`}
        role="region"
        aria-label="Map of your landing spot, your car and the selected route"
      />

      <div
        className={`map-pick-tools${pickMode ? ' is-active' : ''}`}
        role="group"
        aria-label="Set positions on the map"
      >
        {pickMode ? (
          <>
            <span className="map-pick-hint" role="status">
              Click the map to set {pickMode === 'landing' ? 'your landing spot' : 'your car'}.
            </span>
            <button type="button" className="map-pick-cancel" onClick={() => setPickMode(null)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="map-pick-button" onClick={() => setPickMode('landing')}>
              <MapPin size={13} aria-hidden="true" /> Set landing
            </button>
            <button type="button" className="map-pick-button" onClick={() => setPickMode('car')}>
              <MapPin size={13} aria-hidden="true" /> Set car
            </button>
          </>
        )}
      </div>

      <button
        type="button"
        className="map-fullscreen"
        aria-pressed={fullscreen}
        aria-label={fullscreen ? 'Exit full screen map' : 'Show map in full screen'}
        onClick={() => setFullscreen((current) => !current)}
      >
        {fullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
        {fullscreen ? 'Exit full screen' : 'Full screen'}
      </button>

      {caption ? (
        <div className="map-caption">
          <span className="map-caption-kicker">{caption.kicker}</span>
          <span className="map-caption-title">{caption.title}</span>
          <span className="map-caption-meta">{caption.meta}</span>
        </div>
      ) : null}

      {option ? (
        <div className="map-legend" aria-hidden="true">
          {option.segments.map((segment) => (
            <span key={segment.id} className="map-legend-item">
              <span
                className={`map-legend-swatch${segment.dash ? ' is-walk' : ''}`}
                style={
                  segment.dash
                    ? { backgroundImage: `repeating-linear-gradient(90deg, ${segment.color} 0 4px, transparent 4px 7px)` }
                    : { background: segment.color }
                }
              />
              {segment.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
