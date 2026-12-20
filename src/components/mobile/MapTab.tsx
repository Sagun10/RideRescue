import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  LocateFixed,
  Navigation,
  Phone,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useRideSafety } from '../../context/RideSafetyContext';
import { DEMO_HOSPITALS } from '../../data/demoData';
import { getGoogleMapsDirectionsUrl } from '../../services/locationService';
import { IncidentMap } from '../common/IncidentMap';
import { ErrorBanner } from '../common/StateViews';

export function MapTab() {
  const {
    locationState,
    acquireGps,
    combinedHospitals,
    selectedHospitalId,
    setSelectedHospitalId,
    placesError,
    refreshNearbyPlaces,
    activeConfirmedIncident,
  } = useRideSafety();

  const [query, setQuery] = useState('');

  const filteredHospitals = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return combinedHospitals;
    return combinedHospitals.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.address.toLowerCase().includes(q) ||
        (h.traumaLevel || '').toLowerCase().includes(q)
    );
  }, [combinedHospitals, query]);

  const selectedHospital = useMemo(() => {
    return (
      filteredHospitals.find((h) => h.placeId === selectedHospitalId) ||
      filteredHospitals[0] ||
      null
    );
  }, [filteredHospitals, selectedHospitalId]);

  const riderPos =
    locationState.lat !== null && locationState.lng !== null
      ? { lat: locationState.lat, lng: locationState.lng }
      : null;

  const mapCenter = activeConfirmedIncident
    ? { lat: activeConfirmedIncident.lat, lng: activeConfirmedIncident.lng }
    : riderPos || { lat: DEMO_HOSPITALS[0].lat, lng: DEMO_HOSPITALS[0].lng };

  return (
    <div className="px-4 pt-4 pb-6 space-y-3.5">
      {/* Clean Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nearby hospitals..."
            className="rr-input !pl-9 !py-2.5 !text-xs"
          />
        </div>
        <button
          type="button"
          onClick={() => void acquireGps()}
          className="p-2.5 rounded-xl bg-[#131d2d] border border-[#233249] text-teal-300 hover:bg-[#182538]"
          aria-label="Center on my location"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={refreshNearbyPlaces}
          className="p-2.5 rounded-xl bg-[#131d2d] border border-[#233249] text-slate-300 hover:bg-[#182538]"
          aria-label="Refresh hospitals"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {placesError && <ErrorBanner message={placesError} />}

      {/* Interactive Map */}
      <IncidentMap
        center={
          selectedHospital
            ? { lat: selectedHospital.lat, lng: selectedHospital.lng }
            : mapCenter
        }
        riderPosition={riderPos}
        incidentPins={
          activeConfirmedIncident
            ? [
                {
                  id: activeConfirmedIncident.id,
                  label: activeConfirmedIncident.riderName,
                  lat: activeConfirmedIncident.lat,
                  lng: activeConfirmedIncident.lng,
                  subtitle: activeConfirmedIncident.vehicleSummary,
                  status: 'active',
                },
              ]
            : []
        }
        nearbyHospitals={filteredHospitals}
        selectedHospitalId={selectedHospital?.placeId || null}
        onSelectHospital={(h) => setSelectedHospitalId(h.placeId)}
        routeOrigin={riderPos || mapCenter}
        routeDestination={
          selectedHospital
            ? { lat: selectedHospital.lat, lng: selectedHospital.lng }
            : null
        }
        routeLabel={selectedHospital?.name}
        heightClass="h-[360px] sm:h-[400px]"
      />

      {/* Selected Hospital Card */}
      {selectedHospital && (
        <div className="rr-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white leading-snug">
                {selectedHospital.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">{selectedHospital.address}</p>
            </div>
            <span className="font-mono text-xs font-semibold text-teal-300 whitespace-nowrap shrink-0 tabular-nums">
              {selectedHospital.distanceKm} km
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href={getGoogleMapsDirectionsUrl(selectedHospital.lat, selectedHospital.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="rr-btn-primary flex-1 !py-2.5 !text-xs"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Directions</span>
              <ExternalLink className="w-3 h-3 opacity-70" />
            </a>
            {selectedHospital.phone && (
              <a
                href={`tel:${selectedHospital.phone}`}
                className="rr-btn-secondary !py-2.5 !px-4 !text-xs"
              >
                <Phone className="w-3.5 h-3.5 text-teal-300" />
                <span>Call</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Quick Hospital Switcher */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {filteredHospitals.map((hospital) => {
          const active = selectedHospital?.placeId === hospital.placeId;
          return (
            <button
              key={hospital.placeId}
              type="button"
              onClick={() => setSelectedHospitalId(hospital.placeId)}
              className={`min-w-[190px] max-w-[210px] p-3 rounded-xl border text-left shrink-0 transition-colors ${
                active
                  ? 'bg-teal-500/12 border-teal-400/45'
                  : 'bg-[#0e1726] border-[#1b283b] hover:border-[#2a3b54]'
              }`}
            >
              <p className="text-xs font-semibold text-white truncate">{hospital.name}</p>
              <p className="mt-1 text-[11px] font-mono text-teal-300 tabular-nums">
                {hospital.distanceKm} km
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
