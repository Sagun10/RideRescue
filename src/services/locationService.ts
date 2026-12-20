import type { LocationState, NearbyHospitalPlace } from '../types/models';

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function getGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat},${lng}`
  )}`;
}

export function formatCoordinates(lat: number | null, lng: number | null): string {
  if (lat === null || lng === null) return 'Coordinates unavailable';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function requestBrowserGpsLocation(): Promise<LocationState> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        status: 'unavailable',
        lat: null,
        lng: null,
        accuracyMeters: null,
        timestampIso: null,
        error: 'Geolocation API is not supported by this browser.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          status: 'available',
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyMeters: Math.round(position.coords.accuracy),
          timestampIso: new Date(position.timestamp).toISOString(),
          error: null,
        });
      },
      (geoError) => {
        const denied = geoError.code === geoError.PERMISSION_DENIED;
        resolve({
          status: denied ? 'permission_denied' : 'error',
          lat: null,
          lng: null,
          accuracyMeters: null,
          timestampIso: null,
          error: denied
            ? 'Location permission was denied. Enable browser location access to acquire real GPS coordinates.'
            : geoError.message || 'Unable to acquire GPS fix.',
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 10000,
      }
    );
  });
}

export function watchBrowserGpsLocation(
  onUpdate: (state: LocationState) => void
): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    onUpdate({
      status: 'unavailable',
      lat: null,
      lng: null,
      accuracyMeters: null,
      timestampIso: null,
      error: 'Geolocation API is not supported by this browser.',
    });
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      onUpdate({
        status: 'available',
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracyMeters: Math.round(position.coords.accuracy),
        timestampIso: new Date(position.timestamp).toISOString(),
        error: null,
      });
    },
    (geoError) => {
      const denied = geoError.code === geoError.PERMISSION_DENIED;
      onUpdate({
        status: denied ? 'permission_denied' : 'error',
        lat: null,
        lng: null,
        accuracyMeters: null,
        timestampIso: null,
        error: denied
          ? 'Location permission denied.'
          : geoError.message || 'GPS watch error.',
      });
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

export interface GooglePlacesLibraryLike {
  SearchNearbyRankPreference: {
    DISTANCE: string;
    POPULARITY: string;
  };
  Place: {
    searchNearby: (request: Record<string, unknown>) => Promise<{
      places: Array<{
        id: string;
        displayName?: string | null;
        formattedAddress?: string | null;
        location?: {
          lat: number | (() => number);
          lng: number | (() => number);
        } | null;
        nationalPhoneNumber?: string | null;
        internationalPhoneNumber?: string | null;
        businessStatus?: unknown;
        googleMapsURI?: string | null;
      }>;
    }>;
  };
}

/**
 * Fetches real nearby hospitals using Google Maps Places API (New) Place.searchNearby.
 * Never fabricates hospital locations.
 */
export async function searchNearbyHospitalsWithPlaces(
  placesLib: GooglePlacesLibraryLike,
  center: { lat: number; lng: number },
  radiusMeters = 10000
): Promise<NearbyHospitalPlace[]> {
  const clampedRadius = Math.min(Math.max(radiusMeters, 500), 50000);

  const request: Record<string, unknown> = {
    fields: [
      'id',
      'displayName',
      'formattedAddress',
      'location',
      'nationalPhoneNumber',
      'internationalPhoneNumber',
      'businessStatus',
      'googleMapsURI',
    ],
    locationRestriction: {
      center,
      radius: clampedRadius,
    },
    includedPrimaryTypes: ['hospital'],
    maxResultCount: 10,
    rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
    internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
  };

  const { places } = await placesLib.Place.searchNearby(request);
  if (!places || places.length === 0) {
    return [];
  }

  return places
    .filter((place) => Boolean(place.location))
    .map((place) => {
      const loc = place.location!;
      const pLat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
      const pLng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);

      return {
        placeId: place.id,
        name: place.displayName || 'Hospital',
        address: place.formattedAddress || 'Address unavailable from Google Places',
        phone: place.nationalPhoneNumber || place.internationalPhoneNumber || null,
        lat: pLat,
        lng: pLng,
        distanceKm: calculateDistanceKm(center.lat, center.lng, pLat, pLng),
        businessStatus: place.businessStatus ? String(place.businessStatus) : undefined,
        googleMapsUri: place.googleMapsURI || undefined,
        source: 'google_places' as const,
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
