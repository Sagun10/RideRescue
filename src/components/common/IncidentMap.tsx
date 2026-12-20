import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { getGoogleMapsDirectionsUrl } from '../../services/locationService';
import type { NearbyHospitalPlace } from '../../types/models';

export interface MapIncidentPin {
  id: string;
  label: string;
  lat: number;
  lng: number;
  subtitle?: string;
  status?: 'active' | 'acknowledged' | 'response_confirmed' | 'resolved' | 'false_alarm';
}

export interface RouteSummary {
  distanceKm: number;
  durationMin: number;
  error: string | null;
  loading: boolean;
}

interface LatLngLiteralLike {
  lat: number;
  lng: number;
}

interface PolylineLike {
  setOptions: (options: Record<string, unknown>) => void;
  setMap: (map: unknown | null) => void;
  getMap: () => unknown | null;
}

interface RouteLike {
  createPolylines: () => PolylineLike[];
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
}

interface RoutesLibraryLike {
  Route: {
    computeRoutes: (request: Record<string, unknown>) => Promise<{ routes?: RouteLike[] }>;
  };
}

interface MapFitBoundsLike {
  fitBounds?: (bounds: unknown, padding?: number | Record<string, number>) => void;
}

function HospitalMarkerWithInfo({
  hospital,
  isSelected,
  onSelect,
}: {
  hospital: NearbyHospitalPlace;
  isSelected?: boolean;
  onSelect?: (hospital: NearbyHospitalPlace) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: hospital.lat, lng: hospital.lng }}
        title={hospital.name}
        zIndex={isSelected ? 30 : 10}
        onClick={() => {
          setOpen(true);
          onSelect?.(hospital);
        }}
      >
        <Pin
          background={isSelected ? '#0b111b' : '#0d9488'}
          borderColor={isSelected ? '#22d3ee' : '#0f766e'}
          glyphColor={isSelected ? '#22d3ee' : '#ffffff'}
          scale={isSelected ? 1.15 : 0.92}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)} maxWidth={260}>
          <div className="p-1 text-[#0b111b]">
            <p className="font-semibold text-sm leading-snug">{hospital.name}</p>
            <p className="text-xs text-[#475569] mt-1">{hospital.address}</p>
            <p className="text-[11px] text-[#64748b] mt-1 tabular-nums">
              {hospital.distanceKm > 0 ? `${hospital.distanceKm} km away` : ''}
              {hospital.traumaLevel ? ` · ${hospital.traumaLevel}` : ''}
            </p>
            {hospital.phone && (
              <p className="text-xs font-mono text-[#0f172a] mt-1 tabular-nums">
                {hospital.phone}
              </p>
            )}
            <a
              href={getGoogleMapsDirectionsUrl(hospital.lat, hospital.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0f766e] hover:underline"
            >
              <span>Directions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function IncidentMarkerWithInfo({ pin }: { pin: MapIncidentPin }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const isResolved = pin.status === 'resolved' || pin.status === 'false_alarm';
  const isAck = pin.status === 'acknowledged' || pin.status === 'response_confirmed';
  const pinBg = isResolved ? '#64748b' : isAck ? '#d97706' : '#dc2626';
  const pinBorder = isResolved ? '#475569' : isAck ? '#92400e' : '#991b1b';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: pin.lat, lng: pin.lng }}
        title={pin.label}
        zIndex={isResolved ? 5 : 40}
        onClick={() => setOpen(true)}
      >
        <Pin
          background={pinBg}
          borderColor={pinBorder}
          glyphColor="#ffffff"
          scale={isResolved ? 0.85 : 1.15}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)} maxWidth={250}>
          <div className="p-1 text-[#0b111b]">
            <p className="font-semibold text-sm leading-snug">{pin.label}</p>
            {pin.subtitle && <p className="text-xs text-[#475569] mt-1">{pin.subtitle}</p>}
            <p className="text-xs font-mono text-[#334155] mt-1 tabular-nums">
              {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
            </p>
            <a
              href={getGoogleMapsDirectionsUrl(pin.lat, pin.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0f766e] hover:underline"
            >
              <span>Navigate to coordinates</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

/**
 * Computes and renders driving routes using the modern Maps JavaScript SDK
 * Route.computeRoutes() wrapper (never legacy DirectionsService or REST fetch).
 */
function RouteRenderer({
  origin,
  destination,
  strokeColor = '#0d9488',
  onRouteSummary,
}: {
  origin: LatLngLiteralLike;
  destination: LatLngLiteralLike;
  strokeColor?: string;
  onRouteSummary?: (summary: RouteSummary) => void;
}) {
  const map = useMap();
  const routesLibRaw = useMapsLibrary('routes');
  const routesLib = routesLibRaw as unknown as RoutesLibraryLike | null;

  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ routes?: RouteLike[] }>;
  } | null>(null);
  const summaryCallbackRef = useRef(onRouteSummary);

  useEffect(() => {
    summaryCallbackRef.current = onRouteSummary;
  }, [onRouteSummary]);

  const originLat = origin.lat;
  const originLng = origin.lng;
  const destLat = destination.lat;
  const destLng = destination.lng;

  useEffect(() => {
    if (!routesLib?.Route?.computeRoutes || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:DRIVING`;

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: Promise<{ routes?: RouteLike[] }>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      summaryCallbackRef.current?.({
        distanceKm: 0,
        durationMin: 0,
        error: null,
        loading: true,
      });

      const request: Record<string, unknown> = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((result) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const route = result?.routes?.[0];
        if (!route) {
          summaryCallbackRef.current?.({
            distanceKm: 0,
            durationMin: 0,
            error: 'No driving route returned for these coordinates.',
            loading: false,
          });
          return;
        }

        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor,
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        const fitMap = map as unknown as MapFitBoundsLike;
        if (route.viewport && typeof fitMap.fitBounds === 'function') {
          fitMap.fitBounds(route.viewport, 48);
        }

        const distanceKm =
          typeof route.distanceMeters === 'number'
            ? Math.round((route.distanceMeters / 1000) * 10) / 10
            : 0;
        const durationMin =
          typeof route.durationMillis === 'number'
            ? Math.max(1, Math.round(route.durationMillis / 60000))
            : 0;

        summaryCallbackRef.current?.({
          distanceKm,
          durationMin,
          error: null,
          loading: false,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        // Latch on failure to prevent retry loops
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : 'Unable to compute driving route.';
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        summaryCallbackRef.current?.({
          distanceKm: 0,
          durationMin: 0,
          error: 'In-map route preview unavailable. Use external Google Maps directions.',
          loading: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, strokeColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function PlacesLibraryBridge({
  centerLat,
  centerLng,
  searchTrigger,
  onPlacesResolved,
  onPlacesError,
}: {
  centerLat: number | null;
  centerLng: number | null;
  searchTrigger: number;
  onPlacesResolved: (places: NearbyHospitalPlace[]) => void;
  onPlacesError: (msg: string | null) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);
  const onResolvedRef = useRef(onPlacesResolved);
  const onErrorRef = useRef(onPlacesError);

  useEffect(() => {
    onResolvedRef.current = onPlacesResolved;
    onErrorRef.current = onPlacesError;
  }, [onPlacesResolved, onPlacesError]);

  useEffect(() => {
    if (!placesLib || centerLat === null || centerLng === null) return;

    const roundedLat = centerLat.toFixed(3);
    const roundedLng = centerLng.toFixed(3);
    const requestKey = `${roundedLat},${roundedLng}#${searchTrigger}`;

    if (lastFetchedKeyRef.current === requestKey || inFlightKeyRef.current === requestKey) {
      return;
    }

    inFlightKeyRef.current = requestKey;
    let cancelled = false;

    const run = async () => {
      try {
        const { searchNearbyHospitalsWithPlaces } = await import(
          '../../services/locationService'
        );
        const results = await searchNearbyHospitalsWithPlaces(
          placesLib,
          { lat: centerLat, lng: centerLng },
          10000
        );
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        onErrorRef.current(null);
        onResolvedRef.current(results);
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to fetch nearby hospitals from Google Places.';
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onErrorRef.current(msg);
      } finally {
        if (inFlightKeyRef.current === requestKey) {
          inFlightKeyRef.current = null;
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [placesLib, centerLat, centerLng, searchTrigger]);

  return null;
}

export function IncidentMap({
  center,
  riderPosition,
  incidentPins = [],
  nearbyHospitals = [],
  selectedHospitalId = null,
  onSelectHospital,
  routeOrigin = null,
  routeDestination = null,
  routeLabel,
  onRouteSummary,
  heightClass = 'h-[340px]',
  defaultZoom = 13,
}: {
  center: { lat: number; lng: number } | null;
  riderPosition?: { lat: number; lng: number } | null;
  incidentPins?: MapIncidentPin[];
  nearbyHospitals?: NearbyHospitalPlace[];
  selectedHospitalId?: string | null;
  onSelectHospital?: (hospital: NearbyHospitalPlace) => void;
  routeOrigin?: { lat: number; lng: number } | null;
  routeDestination?: { lat: number; lng: number } | null;
  routeLabel?: string;
  onRouteSummary?: (summary: RouteSummary) => void;
  heightClass?: string;
  defaultZoom?: number;
}) {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();
  const mapsKeyConfigured = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const [zoom, setZoom] = useState(defaultZoom);
  const [internalRouteSummary, setInternalRouteSummary] = useState<RouteSummary | null>(null);

  const handleCameraChange = useCallback((ev: { detail: { zoom: number } }) => {
    setZoom(ev.detail.zoom);
  }, []);

  const handleRouteSummary = useCallback(
    (summary: RouteSummary) => {
      setInternalRouteSummary(summary);
      onRouteSummary?.(summary);
    },
    [onRouteSummary]
  );

  // Reset route summary badge when route clears
  useEffect(() => {
    if (!routeOrigin || !routeDestination) {
      setInternalRouteSummary(null);
    }
  }, [routeOrigin, routeDestination]);

  if (!mapsKeyConfigured) {
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl border border-[#233249] bg-[#0e1726] flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-6 h-6 text-teal-400" />
        <p className="mt-2.5 text-sm font-semibold text-white">
          Google Maps key not configured
        </p>
        <p className="mt-1 text-xs text-slate-400 max-w-sm">
          Set VITE_GOOGLE_MAPS_API_KEY to enable interactive maps, nearby hospitals, and driving routes.
        </p>
      </div>
    );
  }

  if (!center) {
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl border border-[#233249] bg-[#0e1726] flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-6 h-6 text-teal-400" />
        <p className="mt-2.5 text-sm font-semibold text-white">
          Waiting for GPS coordinates
        </p>
        <p className="mt-1 text-xs text-slate-400 max-w-sm">
          Grant location access or select an incident record to plot its location.
        </p>
      </div>
    );
  }

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl border border-amber-400/30 bg-amber-500/10 flex flex-col items-center justify-center p-6 text-center`}
      >
        <p className="text-sm font-semibold text-amber-200">
          Map view temporarily unavailable
        </p>
        <a
          href={getGoogleMapsDirectionsUrl(center.lat, center.lng)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 rr-btn-secondary"
        >
          <span>Open coordinates in Google Maps</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div
        className={`w-full ${heightClass} rounded-2xl border border-[#233249] bg-[#131d2d] animate-pulse`}
      />
    );
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-[#233249] bg-[#0e1726]`}>
      <GoogleMap
        center={routeOrigin && routeDestination ? undefined : center}
        defaultCenter={center}
        zoom={routeOrigin && routeDestination ? undefined : zoom}
        defaultZoom={defaultZoom}
        onCameraChanged={handleCameraChange}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        {riderPosition && (
          <AdvancedMarker position={riderPosition} title="Current Rider GPS Position" zIndex={35}>
            <Pin background="#0c1118" borderColor="#14b8a6" glyphColor="#2dd4bf" scale={1.08} />
          </AdvancedMarker>
        )}

        {incidentPins.map((pin) => (
          <IncidentMarkerWithInfo key={pin.id} pin={pin} />
        ))}

        {nearbyHospitals.map((hospital) => (
          <HospitalMarkerWithInfo
            key={hospital.placeId}
            hospital={hospital}
            isSelected={selectedHospitalId === hospital.placeId}
            onSelect={onSelectHospital}
          />
        ))}

        {routeOrigin && routeDestination && (
          <RouteRenderer
            origin={routeOrigin}
            destination={routeDestination}
            onRouteSummary={handleRouteSummary}
          />
        )}
      </GoogleMap>

      {/* Clean floating route telemetry readout when a driving route is active */}
      {routeOrigin && routeDestination && internalRouteSummary && (
        <div className="pointer-events-auto absolute top-3 left-3 right-3 sm:right-auto sm:max-w-xs bg-[#0c1118]/92 text-white border border-white/15 rounded-xl px-3.5 py-2.5 backdrop-blur-xs">
          <div className="flex items-center gap-2 text-xs">
            <Navigation className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span className="font-medium truncate">
              {routeLabel || 'Driving route'}
            </span>
          </div>
          {internalRouteSummary.loading ? (
            <p className="mt-1 text-[11px] text-slate-300">Calculating route...</p>
          ) : internalRouteSummary.error ? (
            <p className="mt-1 text-[11px] text-amber-300">{internalRouteSummary.error}</p>
          ) : (
            <p className="mt-1 text-xs font-mono text-teal-300 tabular-nums">
              {internalRouteSummary.durationMin} min · {internalRouteSummary.distanceKm} km
            </p>
          )}
        </div>
      )}
    </div>
  );
}
