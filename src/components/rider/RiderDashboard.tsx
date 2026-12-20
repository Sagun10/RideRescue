import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Bell,
  Bike,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  History,
  Hospital as HospitalIcon,
  LocateFixed,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Satellite,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Trash2,
  Usb,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  BLOOD_GROUP_OPTIONS,
  validateEmergencyContactForm,
  validateRiderProfileForm,
} from '../../config/validation';
import {
  DEMO_EMERGENCY_CONTACTS,
  DEMO_HOSPITALS,
  DEMO_INCIDENTS,
  DEMO_NOTIFICATIONS,
  DEMO_RIDER_PROFILE,
} from '../../data/demoData';
import {
  connectEsp32WebSerial,
  createInitialDeviceState,
  createSimulatedTestPacket,
  ESP32_FALL_G_THRESHOLD,
  ESP32_FALL_GYRO_THRESHOLD_DPS,
  isWebSerialSupported,
} from '../../services/esp32Service';
import {
  addEmergencyContact,
  createEmergencyIncidentAndDispatch,
  deleteEmergencyContact,
  fetchEmergencyContacts,
  fetchParticipatingHospitals,
  subscribeToNotifications,
  subscribeToRiderIncidents,
  updateIncidentStatus,
  updateRiderProfile,
} from '../../services/firestoreDataService';
import {
  calculateDistanceKm,
  formatCoordinates,
  getGoogleMapsDirectionsUrl,
  requestBrowserGpsLocation,
  watchBrowserGpsLocation,
} from '../../services/locationService';
import type {
  DeviceConnectionState,
  EmergencyContact,
  Hospital,
  Incident,
  LocationState,
  NearbyHospitalPlace,
  NotificationRecord,
  UserProfile,
  VehicleType,
} from '../../types/models';
import { IncidentMap, PlacesLibraryBridge } from '../common/IncidentMap';
import { EmptyState, ErrorBanner, LoadingRows } from '../common/StateViews';
import { IncidentStatusTag, SemanticStatusTag } from '../common/StatusBadge';

type RiderSection = 'overview' | 'hospitals' | 'profile' | 'incidents' | 'notifications';
type CountdownSource = 'manual_sos' | 'esp32_fall_sensor' | 'demo_simulation';

const COUNTDOWN_SECONDS = 10;

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return 'Recorded';
}

export function RiderDashboard() {
  const { user, userProfile, isDemoMode, setDemoMode, signIn, refreshProfile } = useAuth();
  const [section, setSection] = useState<RiderSection>('overview');

  // Data state
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Separate GPS & Hardware states
  const [locationState, setLocationState] = useState<LocationState>({
    status: 'idle',
    lat: null,
    lng: null,
    accuracyMeters: null,
    timestampIso: null,
    error: null,
  });
  const [watchingGps, setWatchingGps] = useState(false);

  const [deviceState, setDeviceState] = useState<DeviceConnectionState>(() =>
    createInitialDeviceState(userProfile?.deviceId || '')
  );
  const [serialDisconnectFn, setSerialDisconnectFn] = useState<(() => Promise<void>) | null>(
    null
  );
  const [showHardwareDetails, setShowHardwareDetails] = useState(false);

  // Nearby Hospitals via Google Places & route selection
  const [placesHospitals, setPlacesHospitals] = useState<NearbyHospitalPlace[]>([]);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placesSearchTrigger, setPlacesSearchTrigger] = useState(0);
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  // Interactive SOS / Fall Countdown state
  const [countdownSource, setCountdownSource] = useState<CountdownSource | null>(null);
  const [countdownRemaining, setCountdownRemaining] = useState(COUNTDOWN_SECONDS);
  const [sosSubmitting, setSosSubmitting] = useState(false);
  const [sosFeedback, setSosFeedback] = useState<{
    tone: 'info' | 'warning' | 'success';
    text: string;
  } | null>(null);

  // Forms: Rider Profile + Vehicle
  const activeProfile: UserProfile | null = user
    ? userProfile
    : isDemoMode
    ? DEMO_RIDER_PROFILE
    : null;

  const [profileForm, setProfileForm] = useState({
    displayName: '',
    phone: '',
    bloodGroup: '',
    medicalNotes: '',
    deviceId: '',
    makeModel: '',
    registrationNumber: '',
    color: '',
    vehicleType: 'motorcycle' as VehicleType,
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  // Forms: Emergency Contact
  const [contactForm, setContactForm] = useState({
    name: '',
    relationship: 'Family',
    phone: '',
    notifySms: true,
    notifyPush: true,
    priority: 1,
  });
  const [contactErrors, setContactErrors] = useState<Record<string, string>>({});
  const [contactSaving, setContactSaving] = useState(false);

  // Filters
  const [incidentFilter, setIncidentFilter] = useState<'all' | 'active' | 'resolved'>('all');

  useEffect(() => {
    if (!activeProfile) return;
    setProfileForm({
      displayName: activeProfile.displayName || '',
      phone: activeProfile.phone || '',
      bloodGroup: activeProfile.bloodGroup || '',
      medicalNotes: activeProfile.medicalNotes || '',
      deviceId: activeProfile.deviceId || '',
      makeModel: activeProfile.vehicle?.makeModel || '',
      registrationNumber: activeProfile.vehicle?.registrationNumber || '',
      color: activeProfile.vehicle?.color || '',
      vehicleType: activeProfile.vehicle?.vehicleType || 'motorcycle',
    });
    setDeviceState((prev) => ({
      ...prev,
      deviceId: activeProfile.deviceId || prev.deviceId,
      status:
        prev.status === 'connected_live'
          ? 'connected_live'
          : activeProfile.deviceId
          ? 'awaiting_hardware'
          : 'disconnected',
    }));
  }, [activeProfile]);

  useEffect(() => {
    if (!user) {
      if (isDemoMode) {
        setContacts(DEMO_EMERGENCY_CONTACTS);
        setHospitals(DEMO_HOSPITALS);
        setIncidents(DEMO_INCIDENTS);
        setNotifications(DEMO_NOTIFICATIONS);
        setDataError(null);
      } else {
        setContacts([]);
        setHospitals([]);
        setIncidents([]);
        setNotifications([]);
      }
      return;
    }

    let cancelled = false;
    setLoadingData(true);
    setDataError(null);

    Promise.all([fetchEmergencyContacts(user.uid), fetchParticipatingHospitals(false)])
      .then(([contactList, hospitalList]) => {
        if (cancelled) return;
        setContacts(contactList);
        setHospitals(hospitalList);
      })
      .catch((err) => {
        if (cancelled) return;
        setDataError(err instanceof Error ? err.message : 'Failed to load rider data.');
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    const unsubInc = subscribeToRiderIncidents(user.uid, (rows) => {
      setIncidents(rows);
    });
    const unsubNotif = subscribeToNotifications(user.uid, false, (rows) => {
      setNotifications(rows);
    });

    return () => {
      cancelled = true;
      unsubInc();
      unsubNotif();
    };
  }, [user, isDemoMode]);

  const handleAcquireGps = useCallback(async () => {
    setLocationState((prev) => ({ ...prev, status: 'acquiring', error: null }));
    const res = await requestBrowserGpsLocation();
    setLocationState(res);
  }, []);

  useEffect(() => {
    void handleAcquireGps();
  }, [handleAcquireGps]);

  useEffect(() => {
    if (!watchingGps) return;
    const stopWatch = watchBrowserGpsLocation((next) => {
      setLocationState(next);
    });
    return stopWatch;
  }, [watchingGps]);

  // Combine Google Places nearby hospitals with Firestore participating hospitals
  const combinedNearbyHospitals: NearbyHospitalPlace[] = useMemo(() => {
    const registeredMapped: NearbyHospitalPlace[] = hospitals
      .filter((h) => h.status === 'active')
      .map((h) => ({
        placeId: h.placeId || `reg_${h.id}`,
        name: h.name,
        address: h.address,
        phone: h.emergencyDeskPhone || h.phone,
        lat: h.lat,
        lng: h.lng,
        distanceKm:
          locationState.lat !== null && locationState.lng !== null
            ? calculateDistanceKm(locationState.lat, locationState.lng, h.lat, h.lng)
            : 0,
        source: 'registered_firestore',
        registeredHospitalId: h.id,
        traumaLevel: h.traumaLevel,
        isDemoRecord: h.isDemoRecord,
      }));

    return [...registeredMapped, ...placesHospitals].sort((a, b) => a.distanceKm - b.distanceKm);
  }, [hospitals, placesHospitals, locationState.lat, locationState.lng]);

  const filteredHospitals = useMemo(() => {
    const q = hospitalSearch.trim().toLowerCase();
    if (!q) return combinedNearbyHospitals;
    return combinedNearbyHospitals.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.address.toLowerCase().includes(q) ||
        (h.traumaLevel || '').toLowerCase().includes(q)
    );
  }, [combinedNearbyHospitals, hospitalSearch]);

  const selectedHospital = useMemo(() => {
    if (!selectedHospitalId) return combinedNearbyHospitals[0] || null;
    return (
      combinedNearbyHospitals.find((h) => h.placeId === selectedHospitalId) ||
      combinedNearbyHospitals[0] ||
      null
    );
  }, [combinedNearbyHospitals, selectedHospitalId]);

  // ESP32 Serial Pairing handler
  const handleConnectEsp32Serial = async () => {
    if (serialDisconnectFn) {
      await serialDisconnectFn();
      setSerialDisconnectFn(null);
      setDeviceState(createInitialDeviceState(profileForm.deviceId));
      return;
    }

    setDeviceState((prev) => ({ ...prev, status: 'pairing_serial', error: null }));
    try {
      const disconnect = await connectEsp32WebSerial(
        (packet) => {
          setDeviceState({
            status: 'connected_live',
            deviceId: packet.deviceId,
            transport: 'web_serial',
            firmwareProtocolVersion: 'RR-IMU-v1.0',
            lastPacketAt: packet.timestampIso,
            lastPacket: packet,
            error: null,
          });
          if (packet.accidentVerified) {
            openCountdown('esp32_fall_sensor');
          }
        },
        (msg) => {
          setDeviceState((prev) => ({
            ...prev,
            status: 'disconnected',
            error: msg,
          }));
        }
      );
      setSerialDisconnectFn(() => disconnect);
      setDeviceState((prev) => ({
        ...prev,
        status: 'connected_live',
        transport: 'web_serial',
      }));
    } catch (err) {
      setDeviceState((prev) => ({
        ...prev,
        status: prev.deviceId ? 'awaiting_hardware' : 'disconnected',
        error:
          err instanceof Error ? err.message : 'Unable to pair ESP32 over Web Serial.',
      }));
    }
  };

  // Explicit Countdown launcher
  const openCountdown = useCallback((source: CountdownSource) => {
    setSosFeedback(null);
    setCountdownRemaining(COUNTDOWN_SECONDS);
    setCountdownSource(source);
  }, []);

  const cancelCountdown = useCallback(() => {
    setCountdownSource(null);
    setCountdownRemaining(COUNTDOWN_SECONDS);
    setSosFeedback({
      tone: 'info',
      text: 'Alert cancelled. No emergency notifications were sent.',
    });
  }, []);

  // Explicit Software Fall Simulation (clearly marked as NOT real hardware)
  const handleRunFallSimulation = () => {
    const testPacket = createSimulatedTestPacket(
      profileForm.deviceId || 'DEMO-ESP32-TEST',
      locationState.lat,
      locationState.lng
    );
    setDeviceState((prev) => ({
      ...prev,
      lastPacketAt: testPacket.timestampIso,
      lastPacket: testPacket,
      error: null,
    }));
    openCountdown('demo_simulation');
  };

  // Dispatch Incident
  const handleTriggerSos = useCallback(
    async (source: CountdownSource) => {
      setSosFeedback(null);
      const fallbackLat = incidents[0]?.lat ?? DEMO_HOSPITALS[0].lat;
      const fallbackLng = incidents[0]?.lng ?? DEMO_HOSPITALS[0].lng;
      const hasRealGps = locationState.lat !== null && locationState.lng !== null;

      if (!hasRealGps && source !== 'demo_simulation' && user) {
        setCountdownSource(null);
        setSosFeedback({
          tone: 'warning',
          text: 'Cannot dispatch live SOS without GPS coordinates. Grant browser location access first.',
        });
        return;
      }

      const lat = hasRealGps ? locationState.lat! : fallbackLat;
      const lng = hasRealGps ? locationState.lng! : fallbackLng;

      if (!user || source === 'demo_simulation') {
        const newDemoInc: Incident = {
          id: `demo_inc_${Date.now()}`,
          riderId: activeProfile?.uid || DEMO_RIDER_PROFILE.uid,
          riderName: profileForm.displayName || DEMO_RIDER_PROFILE.displayName,
          riderBloodGroup: profileForm.bloodGroup || DEMO_RIDER_PROFILE.bloodGroup,
          vehicleSummary: `${profileForm.makeModel || 'Two-Wheeler'} (${profileForm.registrationNumber || 'DEMO'})`,
          triggerSource: 'demo_simulation',
          severity: 'critical',
          status: 'active',
          lat,
          lng,
          locationAccuracyMeters: locationState.accuracyMeters || 15,
          sensorSnapshot: deviceState.lastPacket
            ? {
                accelMagnitudeG: deviceState.lastPacket.accelMagnitudeG,
                gyroPeakDps: deviceState.lastPacket.gyroPeakDps,
                impactVerified: deviceState.lastPacket.accidentVerified,
                hardwareConnected: deviceState.status === 'connected_live',
              }
            : undefined,
          notes:
            source === 'demo_simulation'
              ? 'Simulated fall event logged locally (SIMULATION — NOT SENT TO REAL HOSPITALS).'
              : 'Demo SOS logged locally (sign in with Google to persist in Cloud Firestore).',
          isDemoRecord: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setIncidents((prev) => [newDemoInc, ...prev]);
        setCountdownSource(null);
        setSosFeedback({
          tone: 'warning',
          text:
            source === 'demo_simulation'
              ? 'Simulated fall alert logged locally. No real emergency dispatch or hospital alert was triggered.'
              : 'Demo SOS logged locally. Sign in with Google to send live Firestore alerts.',
        });
        return;
      }

      if (!activeProfile) return;
      setSosSubmitting(true);
      try {
        const res = await createEmergencyIncidentAndDispatch({
          rider: activeProfile,
          triggerSource: source,
          severity: 'critical',
          lat,
          lng,
          accuracyMeters: locationState.accuracyMeters || 10,
          notes:
            source === 'esp32_fall_sensor'
              ? 'Automatic trigger from verified ESP32 fall telemetry packet.'
              : 'Rider manual Emergency SOS trigger.',
          sensorSnapshot: deviceState.lastPacket
            ? {
                accelMagnitudeG: deviceState.lastPacket.accelMagnitudeG,
                gyroPeakDps: deviceState.lastPacket.gyroPeakDps,
                impactVerified: deviceState.lastPacket.accidentVerified,
                hardwareConnected: deviceState.status === 'connected_live',
              }
            : undefined,
          contacts,
          participatingHospitals: hospitals,
          isDemoRecord: false,
        });
        setCountdownSource(null);
        setSosFeedback({
          tone: 'success',
          text: `Emergency incident ${res.incidentId} recorded. Routed to ${res.dispatchedHospitalCount} participating hospital(s) and queued ${res.familyNotifications} family contact alert(s).`,
        });
      } catch (err) {
        setCountdownSource(null);
        setSosFeedback({
          tone: 'warning',
          text: err instanceof Error ? err.message : 'Failed to dispatch SOS to Firestore.',
        });
      } finally {
        setSosSubmitting(false);
      }
    },
    [
      user,
      activeProfile,
      locationState.lat,
      locationState.lng,
      locationState.accuracyMeters,
      incidents,
      profileForm.displayName,
      profileForm.bloodGroup,
      profileForm.makeModel,
      profileForm.registrationNumber,
      deviceState.lastPacket,
      deviceState.status,
      contacts,
      hospitals,
    ]
  );

  // Live 10-second verification countdown timer
  useEffect(() => {
    if (!countdownSource || sosSubmitting) return;
    if (countdownRemaining <= 0) {
      void handleTriggerSos(countdownSource);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdownRemaining((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdownSource, countdownRemaining, sosSubmitting, handleTriggerSos]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSavedMsg(null);
    const validation = validateRiderProfileForm(profileForm);
    setProfileErrors(validation.errors);
    if (!validation.valid) return;

    if (!user) {
      setProfileSavedMsg('Demo preview: Sign in with Google to save profile changes to Firestore.');
      return;
    }

    setProfileSaving(true);
    try {
      await updateRiderProfile(user.uid, {
        displayName: profileForm.displayName,
        phone: profileForm.phone,
        bloodGroup: profileForm.bloodGroup,
        medicalNotes: profileForm.medicalNotes,
        deviceId: profileForm.deviceId,
        vehicle: {
          makeModel: profileForm.makeModel,
          registrationNumber: profileForm.registrationNumber,
          color: profileForm.color,
          vehicleType: profileForm.vehicleType,
        },
      });
      await refreshProfile();
      setProfileSavedMsg('Rider profile and vehicle details saved.');
    } catch (err) {
      setProfileErrors({
        form: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateEmergencyContactForm(contactForm);
    setContactErrors(validation.errors);
    if (!validation.valid) return;

    if (!user) {
      const demoNew: EmergencyContact = {
        id: `demo_c_${Date.now()}`,
        ownerId: DEMO_RIDER_PROFILE.uid,
        name: contactForm.name.trim(),
        relationship: contactForm.relationship.trim(),
        phone: contactForm.phone.trim(),
        notifySms: contactForm.notifySms,
        notifyPush: contactForm.notifyPush,
        priority: Number(contactForm.priority),
      };
      setContacts((prev) => [...prev, demoNew]);
      setContactForm({
        name: '',
        relationship: 'Family',
        phone: '',
        notifySms: true,
        notifyPush: true,
        priority: Math.min(5, contacts.length + 2),
      });
      return;
    }

    setContactSaving(true);
    try {
      const created = await addEmergencyContact(user.uid, contactForm);
      setContacts((prev) => [...prev, created].sort((a, b) => a.priority - b.priority));
      setContactForm({
        name: '',
        relationship: 'Family',
        phone: '',
        notifySms: true,
        notifyPush: true,
        priority: Math.min(5, contacts.length + 2),
      });
    } catch (err) {
      setContactErrors({
        form: err instanceof Error ? err.message : 'Failed to save contact.',
      });
    } finally {
      setContactSaving(false);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!user) {
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      return;
    }
    try {
      await deleteEmergencyContact(user.uid, contactId);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to remove contact.');
    }
  };

  const handleMarkFalseAlarm = async (incidentId: string) => {
    if (!user) {
      setIncidents((prev) =>
        prev.map((i) => (i.id === incidentId ? { ...i, status: 'false_alarm' } : i))
      );
      return;
    }
    try {
      await updateIncidentStatus(incidentId, 'false_alarm', {
        notes: 'Marked as false alarm / rider safe.',
      });
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not update incident status.');
    }
  };

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (incidentFilter === 'active') {
        return ['active', 'hospital_acknowledged', 'response_confirmed'].includes(inc.status);
      }
      if (incidentFilter === 'resolved') {
        return ['resolved', 'false_alarm'].includes(inc.status);
      }
      return true;
    });
  }, [incidents, incidentFilter]);

  const activeIncidentCount = incidents.filter((i) =>
    ['active', 'hospital_acknowledged', 'response_confirmed'].includes(i.status)
  ).length;

  const mapCenter =
    locationState.lat !== null && locationState.lng !== null
      ? { lat: locationState.lat, lng: locationState.lng }
      : incidents[0]
      ? { lat: incidents[0].lat, lng: incidents[0].lng }
      : { lat: DEMO_HOSPITALS[0].lat, lng: DEMO_HOSPITALS[0].lng };

  const routeOrigin =
    locationState.lat !== null && locationState.lng !== null
      ? { lat: locationState.lat, lng: locationState.lng }
      : null;

  const countdownProgress = ((COUNTDOWN_SECONDS - countdownRemaining) / COUNTDOWN_SECONDS) * 100;
  const ringCircumference = 2 * Math.PI * 52;
  const ringOffset = ringCircumference * (1 - countdownRemaining / COUNTDOWN_SECONDS);

  // Sign-in / Demo gate
  if (!user && !isDemoMode) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <div className="rr-surface p-8 sm:p-10 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-lg bg-[#0b111b] text-[#22d3ee] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="rr-section-kicker">Personal Safety Portal</p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-[#0b111b]">
                Rider &amp; Family workspace
              </h2>
              <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                Sign in with Google to manage your two-wheeler profile, emergency family contacts,
                ESP32 fall-detection link, and live GPS SOS dispatch backed by Cloud Firestore.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button type="button" onClick={() => void signIn()} className="rr-btn-primary">
              Sign in with Google
            </button>
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              className="rr-btn-secondary"
            >
              Preview with sample data
            </button>
          </div>

          <p className="text-xs text-[#64748b] pt-2 border-t border-[#eef0f4]">
            Sample preview runs strictly locally with clearly labeled demo records—no real
            emergency alerts are dispatched.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hidden Google Places bridge */}
      <PlacesLibraryBridge
        centerLat={locationState.lat}
        centerLng={locationState.lng}
        searchTrigger={placesSearchTrigger}
        onPlacesResolved={setPlacesHospitals}
        onPlacesError={setPlacesError}
      />

      {/* INTERACTIVE 10-SECOND SOS / FALL COUNTDOWN MODAL */}
      {countdownSource && (
        <div
          className="fixed inset-0 z-50 bg-[#070b12]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sos-countdown-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0b111b] text-white border border-white/10 overflow-hidden shadow-2xl">
            <div
              className={`px-6 py-3 flex items-center justify-between text-xs font-medium ${
                countdownSource === 'demo_simulation'
                  ? 'bg-amber-500/20 text-amber-200 border-b border-amber-400/30'
                  : 'bg-red-600/25 text-red-200 border-b border-red-400/30'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                {countdownSource === 'demo_simulation'
                  ? 'SIMULATION MODE — NOT REAL EMERGENCY'
                  : countdownSource === 'esp32_fall_sensor'
                  ? 'ESP32 IMPACT DETECTED'
                  : 'MANUAL EMERGENCY SOS'}
              </span>
              <button
                type="button"
                onClick={cancelCountdown}
                className="p-1 rounded hover:bg-white/10"
                aria-label="Cancel countdown"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-8 text-center">
              {/* Circular SVG Countdown Ring */}
              <div className="relative mx-auto w-32 h-32 flex items-center justify-center">
                <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke={countdownSource === 'demo_simulation' ? '#f59e0b' : '#ef4444'}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                  />
                </svg>
                <span className="absolute font-mono text-4xl font-semibold tabular-nums">
                  {countdownRemaining}
                </span>
              </div>

              <h2
                id="sos-countdown-title"
                className="mt-5 font-display text-xl font-semibold text-white"
              >
                {sosSubmitting
                  ? 'Sending emergency alert...'
                  : countdownSource === 'demo_simulation'
                  ? 'Logging simulated fall event'
                  : 'Dispatching emergency alert'}
              </h2>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed max-w-xs mx-auto">
                {countdownSource === 'demo_simulation'
                  ? 'Testing the RideRescue countdown safely. No SMS, push alert, or hospital notification will be transmitted.'
                  : 'If you are safe, cancel below before the timer ends. Otherwise coordinates and vehicle profile will be dispatched.'}
              </p>

              {/* Progress strip */}
              <div className="mt-5 h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-700 ${
                    countdownSource === 'demo_simulation' ? 'bg-amber-400' : 'bg-red-500'
                  }`}
                  style={{ width: `${countdownProgress}%` }}
                />
              </div>

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={cancelCountdown}
                  disabled={sosSubmitting}
                  className="w-full py-3 rounded-lg bg-white text-[#0b111b] font-semibold text-sm hover:bg-slate-100 transition-colors"
                >
                  I&apos;m safe — cancel alert
                </button>
                <button
                  type="button"
                  onClick={() => void handleTriggerSos(countdownSource)}
                  disabled={sosSubmitting}
                  className={`w-full py-2.5 rounded-lg text-xs font-medium transition-colors border ${
                    countdownSource === 'demo_simulation'
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-100 hover:bg-amber-500/30'
                      : 'bg-red-600 border-red-500 text-white hover:bg-red-700'
                  }`}
                >
                  {sosSubmitting
                    ? 'Dispatching...'
                    : countdownSource === 'demo_simulation'
                    ? 'Log simulation now'
                    : 'Send emergency alert immediately'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Demo mode banner */}
      {!user && isDemoMode && (
        <div className="px-4 py-2.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <span>
            <strong className="font-semibold">Demo preview active.</strong> Showing sample rider,
            hospital, and incident data locally.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDemoMode(false)}
              className="text-amber-900 hover:underline font-medium"
            >
              Exit preview
            </button>
            <button
              type="button"
              onClick={() => void signIn()}
              className="font-semibold text-[#0b111b] hover:underline"
            >
              Sign in for live mode
            </button>
          </div>
        </div>
      )}

      {/* Workspace Header & Hairline Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#e2e6ec] pb-4">
        <div>
          <p className="rr-section-kicker">Rider &amp; Family Portal</p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#0b111b]">
            {activeProfile?.displayName?.split('(')[0].trim() || 'Safety Workspace'}
          </h1>
          <p className="mt-1 text-xs text-[#64748b] tabular-nums">
            {activeProfile?.vehicle?.makeModel || 'No vehicle saved'}
            {activeProfile?.bloodGroup ? ` · Blood group ${activeProfile.bloodGroup}` : ''}
            {` · ${contacts.length} emergency contact${contacts.length === 1 ? '' : 's'}`}
          </p>
        </div>

        <nav
          className="flex items-center gap-5 overflow-x-auto pb-0.5 -mb-[17px]"
          aria-label="Rider portal sections"
        >
          {(
            [
              { id: 'overview', label: 'Safety' },
              { id: 'hospitals', label: 'Hospitals & Routes' },
              { id: 'profile', label: 'Profile & Contacts' },
              {
                id: 'incidents',
                label: activeIncidentCount > 0 ? `Incidents (${activeIncidentCount})` : 'Incidents',
              },
              { id: 'notifications', label: 'Notifications' },
            ] as const
          ).map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`pb-4 text-[13px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-[#0d9488] text-[#0b111b]'
                    : 'border-transparent text-[#64748b] hover:text-[#0b111b]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {dataError && <ErrorBanner message={dataError} />}

      {sosFeedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border flex items-center justify-between gap-3 text-xs ${
            sosFeedback.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : sosFeedback.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <span>{sosFeedback.text}</span>
          <button
            type="button"
            onClick={() => setSosFeedback(null)}
            className="p-1 rounded hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SECTION: SAFETY OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-6">
          {/* Primary Command Band: Obsidian SOS Control + Separate Status Monitors */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Primary SOS & Fall Simulation */}
            <div className="lg:col-span-7 rounded-xl bg-[#0b111b] text-white p-6 sm:p-8 flex flex-col justify-between gap-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#22d3ee]">
                    Emergency Dispatch
                  </p>
                  <h2 className="mt-2 font-display text-xl sm:text-2xl font-semibold text-white">
                    {activeIncidentCount > 0
                      ? `${activeIncidentCount} active incident${activeIncidentCount > 1 ? 's' : ''} monitored`
                      : 'Standing by for instant alert'}
                  </h2>
                  <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
                    Triggering SOS starts a 10-second verification countdown so accidental taps can
                    be cancelled before family and nearby hospitals are alerted.
                  </p>
                </div>
                {activeIncidentCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSection('incidents')}
                    className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-xs font-medium text-red-200 whitespace-nowrap shrink-0"
                  >
                    View active
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openCountdown('manual_sos')}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#dc2626] hover:bg-[#b91c1c] text-white text-sm font-semibold transition-colors"
                >
                  <Siren className="w-4 h-4" />
                  <span>Emergency SOS</span>
                </button>
                <button
                  type="button"
                  onClick={handleRunFallSimulation}
                  className="inline-flex items-center gap-2 px-4 py-3.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs sm:text-sm font-medium transition-colors"
                >
                  <Activity className="w-4 h-4 text-amber-300" />
                  <span>Simulate fall event</span>
                </button>
              </div>
            </div>

            {/* Right: Strictly Separate GPS Availability & Hardware Connection */}
            <div className="lg:col-span-5 rr-surface divide-y divide-[#eef0f4] flex flex-col justify-between">
              {/* GPS Monitor */}
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Satellite className="w-4 h-4 text-[#0d9488] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#0b111b]">GPS location</h3>
                  </div>
                  <SemanticStatusTag
                    compact
                    label={
                      locationState.status === 'available'
                        ? 'Locked'
                        : locationState.status === 'acquiring'
                        ? 'Acquiring'
                        : locationState.status === 'permission_denied'
                        ? 'Denied'
                        : 'Unavailable'
                    }
                    tone={
                      locationState.status === 'available'
                        ? 'success'
                        : locationState.status === 'acquiring'
                        ? 'info'
                        : 'warning'
                    }
                  />
                </div>

                <div>
                  <p className="font-mono text-sm font-medium text-[#0b111b] tabular-nums">
                    {formatCoordinates(locationState.lat, locationState.lng)}
                  </p>
                  <p className="mt-1 text-xs text-[#64748b] tabular-nums">
                    {locationState.accuracyMeters !== null
                      ? `Accuracy ±${locationState.accuracyMeters} m · browser geolocation`
                      : locationState.error || 'Separate from ESP32 hardware sensor'}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleAcquireGps()}
                    className="rr-btn-secondary !py-1.5 !px-3 !text-xs"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>Refresh fix</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatchingGps((w) => !w)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      watchingGps
                        ? 'bg-[#0d9488]/10 border-[#0d9488]/30 text-[#0f766e]'
                        : 'bg-white border-[#d2d8e1] text-[#475569] hover:text-[#0b111b]'
                    }`}
                  >
                    {watchingGps ? 'Live tracking on' : 'Track live'}
                  </button>
                </div>
              </div>

              {/* ESP32 Hardware Sensor Monitor */}
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Cpu className="w-4 h-4 text-[#475569] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#0b111b]">ESP32 sensor</h3>
                  </div>
                  <SemanticStatusTag
                    compact
                    label={
                      deviceState.status === 'connected_live'
                        ? 'Connected'
                        : deviceState.status === 'awaiting_hardware'
                        ? 'Standby'
                        : 'Not paired'
                    }
                    tone={
                      deviceState.status === 'connected_live'
                        ? 'success'
                        : deviceState.status === 'awaiting_hardware'
                        ? 'info'
                        : 'neutral'
                    }
                  />
                </div>

                <div>
                  <p className="font-mono text-xs text-[#0b111b]">
                    {deviceState.deviceId || 'No hardware ID assigned'}
                  </p>
                  <p className="mt-1 text-xs text-[#64748b] tabular-nums">
                    {deviceState.lastPacket
                      ? `${deviceState.lastPacket.isSimulatedTestPacket ? 'Test packet · ' : ''}${deviceState.lastPacket.accelMagnitudeG}G · ${deviceState.lastPacket.gyroPeakDps}°/s`
                      : `Threshold ${ESP32_FALL_G_THRESHOLD}G / ${ESP32_FALL_GYRO_THRESHOLD_DPS}°/s`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleConnectEsp32Serial()}
                    className="rr-btn-secondary !py-1.5 !px-3 !text-xs"
                  >
                    <Usb className="w-3.5 h-3.5" />
                    <span>{serialDisconnectFn ? 'Disconnect USB' : 'Pair via USB'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHardwareDetails((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#64748b] hover:text-[#0b111b]"
                  >
                    <span>Protocol</span>
                    {showHardwareDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Collapsible Hardware Technical Drawer */}
          {showHardwareDetails && (
            <div className="rr-surface p-5 bg-[#f8f9fb] space-y-2 text-xs text-[#475569]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#0b111b]">
                  ESP32 telemetry integration ({deviceState.firmwareProtocolVersion})
                </p>
                <span className="font-mono text-[#64748b]">
                  Web Serial: {isWebSerialSupported() ? 'Supported' : 'Chromium desktop required'}
                </span>
              </div>
              <p>
                Physical ESP32-based IMU modules (MPU6050 / BMI160) stream newline-delimited JSON
                at 115200 baud over USB Web Serial or POST securely to the planned{' '}
                <code className="font-mono text-[#0b111b]">/ingestEsp32Telemetry</code> Cloud
                Function webhook.
              </p>
              {deviceState.error && (
                <p className="text-amber-800 font-medium pt-1">{deviceState.error}</p>
              )}
            </div>
          )}

          {/* Map & Context Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 rr-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-[#eef0f4] flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#0b111b]">Live safety map</h3>
                  <p className="text-xs text-[#64748b]">
                    Current GPS fix, nearest hospital markers, and active route preview
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('hospitals')}
                  className="text-xs font-medium text-[#0f766e] hover:underline whitespace-nowrap"
                >
                  Browse hospitals →
                </button>
              </div>
              <div className="p-4">
                <IncidentMap
                  center={mapCenter}
                  riderPosition={routeOrigin}
                  nearbyHospitals={combinedNearbyHospitals.slice(0, 8)}
                  routeOrigin={routeOrigin}
                  routeDestination={
                    selectedHospital
                      ? { lat: selectedHospital.lat, lng: selectedHospital.lng }
                      : null
                  }
                  routeLabel={selectedHospital?.name}
                  heightClass="h-[320px]"
                />
              </div>
            </div>

            <div className="lg:col-span-4 rr-surface flex flex-col">
              <div className="px-5 py-4 border-b border-[#eef0f4] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0b111b]">Recent activity</h3>
                <button
                  type="button"
                  onClick={() => setSection('incidents')}
                  className="text-xs font-medium text-[#64748b] hover:text-[#0b111b]"
                >
                  All
                </button>
              </div>

              {loadingData ? (
                <div className="p-5">
                  <LoadingRows count={3} />
                </div>
              ) : incidents.length === 0 ? (
                <div className="p-5 flex-1 flex items-center">
                  <EmptyState
                    icon={<History className="w-4 h-4" />}
                    title="No alerts recorded"
                    description="Any manual SOS or simulated fall event will appear here with timestamps and status."
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#eef0f4] flex-1">
                  {incidents.slice(0, 4).map((inc) => (
                    <div key={inc.id} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <IncidentStatusTag status={inc.status} />
                        {inc.isDemoRecord && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                            Demo
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-[#334155] tabular-nums">
                        {inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}
                      </p>
                      <p className="text-[11px] text-[#64748b]">
                        {inc.triggerSource.replace(/_/g, ' ')} · {formatTimestamp(inc.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {selectedHospital && (
                <div className="px-5 py-4 bg-[#f8f9fb] border-t border-[#eef0f4] rounded-b-xl">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748b]">
                    Nearest option
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#0b111b] truncate">
                    {selectedHospital.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748b] tabular-nums">
                    {selectedHospital.distanceKm > 0
                      ? `${selectedHospital.distanceKm} km away`
                      : 'Distance pending GPS'}
                    {selectedHospital.traumaLevel ? ` · ${selectedHospital.traumaLevel}` : ''}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION: HOSPITALS & DRIVING ROUTES */}
      {section === 'hospitals' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left list */}
          <div className="lg:col-span-5 rr-surface overflow-hidden">
            <div className="p-4 border-b border-[#eef0f4] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0b111b]">
                  Nearby hospitals ({filteredHospitals.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setPlacesSearchTrigger((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f766e] hover:underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={hospitalSearch}
                  onChange={(e) => setHospitalSearch(e.target.value)}
                  placeholder="Filter by name, area, or trauma level..."
                  className="rr-input !pl-9 !py-2 !text-xs"
                />
              </div>
              {placesError && <ErrorBanner message={placesError} />}
            </div>

            {filteredHospitals.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<HospitalIcon className="w-4 h-4" />}
                  title="No matching hospitals"
                  description="Grant GPS access to discover nearby emergency centers via Google Places."
                  action={
                    <button
                      type="button"
                      onClick={() => void handleAcquireGps()}
                      className="rr-btn-accent"
                    >
                      Acquire GPS location
                    </button>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-[#eef0f4] max-h-[540px] overflow-y-auto">
                {filteredHospitals.map((hospital) => {
                  const active = selectedHospital?.placeId === hospital.placeId;
                  return (
                    <button
                      key={hospital.placeId}
                      type="button"
                      onClick={() => setSelectedHospitalId(hospital.placeId)}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        active ? 'bg-[#0d9488]/8' : 'hover:bg-[#f8f9fb]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-semibold text-[#0b111b] leading-snug">
                          {hospital.name}
                        </p>
                        <span className="font-mono text-xs font-medium text-[#0f766e] whitespace-nowrap shrink-0 tabular-nums">
                          {hospital.distanceKm > 0 ? `${hospital.distanceKm} km` : '—'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#64748b] line-clamp-2">{hospital.address}</p>
                      <p className="mt-1.5 text-[11px] text-[#64748b]">
                        {hospital.source === 'registered_firestore'
                          ? hospital.isDemoRecord
                            ? 'Demo network sample'
                            : `RideRescue network · ${hospital.traumaLevel || 'Emergency'}`
                          : 'Google Places live result'}
                        {active ? ' · Route plotted' : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right map + selected hospital detail */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rr-surface overflow-hidden p-3">
              <IncidentMap
                center={
                  selectedHospital
                    ? { lat: selectedHospital.lat, lng: selectedHospital.lng }
                    : mapCenter
                }
                riderPosition={routeOrigin}
                nearbyHospitals={filteredHospitals}
                selectedHospitalId={selectedHospital?.placeId || null}
                onSelectHospital={(h) => setSelectedHospitalId(h.placeId)}
                routeOrigin={routeOrigin}
                routeDestination={
                  selectedHospital
                    ? { lat: selectedHospital.lat, lng: selectedHospital.lng }
                    : null
                }
                routeLabel={selectedHospital?.name}
                heightClass="h-[430px]"
              />
            </div>

            {selectedHospital && (
              <div className="rr-surface p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="rr-section-kicker">Selected destination</p>
                  <h3 className="mt-1 text-base font-semibold text-[#0b111b]">
                    {selectedHospital.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#64748b]">{selectedHospital.address}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={getGoogleMapsDirectionsUrl(selectedHospital.lat, selectedHospital.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rr-btn-primary"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Turn-by-turn</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                  {selectedHospital.phone && (
                    <a href={`tel:${selectedHospital.phone}`} className="rr-btn-secondary">
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION: PROFILE & CONTACTS */}
      {section === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={(e) => void handleSaveProfile(e)} className="lg:col-span-7 rr-surface p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#eef0f4] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#0b111b]">
                  Rider &amp; vehicle profile
                </h2>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Shared with participating hospitals during verified emergency alerts
                </p>
              </div>
              <User className="w-4 h-4 text-[#64748b]" />
            </div>

            {profileErrors.form && <ErrorBanner message={profileErrors.form} />}
            {profileSavedMsg && (
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{profileSavedMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="rr-label">Full name *</label>
                <input
                  type="text"
                  value={profileForm.displayName}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, displayName: e.target.value })
                  }
                  className="rr-input"
                />
                {profileErrors.displayName && (
                  <p className="mt-1 text-xs text-red-600">{profileErrors.displayName}</p>
                )}
              </div>

              <div>
                <label className="rr-label">Phone number</label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  placeholder="+1 555 010 2030"
                  className="rr-input"
                />
                {profileErrors.phone && (
                  <p className="mt-1 text-xs text-red-600">{profileErrors.phone}</p>
                )}
              </div>

              <div>
                <label className="rr-label">Blood group</label>
                <select
                  value={profileForm.bloodGroup}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, bloodGroup: e.target.value })
                  }
                  className="rr-input"
                >
                  {BLOOD_GROUP_OPTIONS.map((bg) => (
                    <option key={bg || 'none'} value={bg}>
                      {bg || 'Select blood group'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="rr-label">Paired ESP32 device ID</label>
                <input
                  type="text"
                  value={profileForm.deviceId}
                  onChange={(e) => setProfileForm({ ...profileForm, deviceId: e.target.value })}
                  placeholder="RR-ESP32-UNIT-01"
                  className="rr-input font-mono"
                />
                {profileErrors.deviceId && (
                  <p className="mt-1 text-xs text-red-600">{profileErrors.deviceId}</p>
                )}
              </div>
            </div>

            <div>
              <label className="rr-label">Medical notes / allergies</label>
              <textarea
                rows={2}
                value={profileForm.medicalNotes}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, medicalNotes: e.target.value })
                }
                placeholder="Allergies, medications, or critical conditions..."
                className="rr-input"
              />
            </div>

            <div className="pt-4 border-t border-[#eef0f4] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0b111b]">
                <Bike className="w-4 h-4 text-[#0d9488]" />
                <span>Two-wheeler vehicle details</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="rr-label">Make &amp; model</label>
                  <input
                    type="text"
                    value={profileForm.makeModel}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, makeModel: e.target.value })
                    }
                    placeholder="e.g. Honda CB350"
                    className="rr-input"
                  />
                </div>
                <div>
                  <label className="rr-label">Registration number</label>
                  <input
                    type="text"
                    value={profileForm.registrationNumber}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, registrationNumber: e.target.value })
                    }
                    placeholder="e.g. KA-05-AB-1234"
                    className="rr-input font-mono"
                  />
                </div>
                <div>
                  <label className="rr-label">Color</label>
                  <input
                    type="text"
                    value={profileForm.color}
                    onChange={(e) => setProfileForm({ ...profileForm, color: e.target.value })}
                    placeholder="e.g. Matte Graphite"
                    className="rr-input"
                  />
                </div>
                <div>
                  <label className="rr-label">Vehicle type</label>
                  <select
                    value={profileForm.vehicleType}
                    onChange={(e) =>
                      setProfileForm({
                        ...profileForm,
                        vehicleType: e.target.value as VehicleType,
                      })
                    }
                    className="rr-input"
                  >
                    <option value="motorcycle">Motorcycle</option>
                    <option value="scooter">Scooter</option>
                    <option value="ev_two_wheeler">Electric Two-Wheeler</option>
                  </select>
                </div>
              </div>
            </div>

            <button type="submit" disabled={profileSaving} className="rr-btn-primary">
              {profileSaving ? 'Saving...' : 'Save profile & vehicle'}
            </button>
          </form>

          <div className="lg:col-span-5 rr-surface p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#eef0f4] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#0b111b]">Emergency contacts</h2>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Prioritized family contacts notified during active alerts
                </p>
              </div>
              <Users className="w-4 h-4 text-[#64748b]" />
            </div>

            <form
              onSubmit={(e) => void handleAddContact(e)}
              className="space-y-3 p-4 rounded-lg bg-[#f8f9fb] border border-[#e2e6ec]"
            >
              {contactErrors.form && <ErrorBanner message={contactErrors.form} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="rr-label">Name *</label>
                  <input
                    type="text"
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    placeholder="Full name"
                    className="rr-input !py-2 !text-xs"
                  />
                  {contactErrors.name && (
                    <p className="mt-1 text-[11px] text-red-600">{contactErrors.name}</p>
                  )}
                </div>
                <div>
                  <label className="rr-label">Relationship *</label>
                  <input
                    type="text"
                    value={contactForm.relationship}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, relationship: e.target.value })
                    }
                    placeholder="Spouse, Parent"
                    className="rr-input !py-2 !text-xs"
                  />
                </div>
                <div>
                  <label className="rr-label">Phone *</label>
                  <input
                    type="tel"
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    placeholder="+1 555 010 4000"
                    className="rr-input !py-2 !text-xs"
                  />
                  {contactErrors.phone && (
                    <p className="mt-1 text-[11px] text-red-600">{contactErrors.phone}</p>
                  )}
                </div>
                <div>
                  <label className="rr-label">Priority (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={contactForm.priority}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, priority: Number(e.target.value) })
                    }
                    className="rr-input !py-2 !text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-4 text-[11px] text-[#475569]">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={contactForm.notifySms}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, notifySms: e.target.checked })
                      }
                    />
                    <span>SMS</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={contactForm.notifyPush}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, notifyPush: e.target.checked })
                      }
                    />
                    <span>Push</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={contactSaving}
                  className="rr-btn-accent !py-1.5 !px-3 !text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{contactSaving ? 'Adding...' : 'Add contact'}</span>
                </button>
              </div>
            </form>

            {loadingData ? (
              <LoadingRows count={2} />
            ) : contacts.length === 0 ? (
              <EmptyState
                icon={<Users className="w-4 h-4" />}
                title="No emergency contacts yet"
                description="Add trusted family numbers above to queue alert dispatches."
              />
            ) : (
              <div className="divide-y divide-[#eef0f4] border-t border-[#eef0f4]">
                {contacts.map((contact) => (
                  <div
                    key={contact.id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0b111b] truncate">
                        {contact.name}
                        <span className="ml-2 text-xs font-normal text-[#64748b]">
                          {contact.relationship} · P{contact.priority}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-mono text-[#475569] tabular-nums">
                        {contact.phone}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteContact(contact.id)}
                      className="p-2 rounded-lg text-[#94a3b8] hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                      aria-label={`Remove ${contact.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION: INCIDENTS */}
      {section === 'incidents' && (
        <div className="rr-surface overflow-hidden">
          <div className="px-6 py-4 border-b border-[#eef0f4] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0b111b]">Incident history</h2>
              <p className="text-xs text-[#64748b]">
                Timeline of SOS dispatches, fall alerts, and hospital response updates
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-[#eceef2]">
              {(['all', 'active', 'resolved'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setIncidentFilter(f)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                    incidentFilter === f
                      ? 'bg-white text-[#0b111b] shadow-2xs'
                      : 'text-[#64748b] hover:text-[#0b111b]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {loadingData ? (
            <div className="p-6">
              <LoadingRows count={3} />
            </div>
          ) : filteredIncidents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<AlertOctagon className="w-4 h-4" />}
                title="No incidents in this view"
                description="Triggered Emergency SOS events and simulated fall tests appear here with coordinates and status."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#eef0f4]">
              {filteredIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <IncidentStatusTag status={inc.status} />
                      <span className="text-xs text-[#64748b] tabular-nums">
                        {inc.isDemoRecord ? 'DEMO · ' : ''}
                        {inc.triggerSource.replace(/_/g, ' ')} · {formatTimestamp(inc.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm font-mono font-medium text-[#0b111b] tabular-nums">
                      {inc.lat.toFixed(5)}, {inc.lng.toFixed(5)}
                      {inc.acknowledgedByHospitalName && (
                        <span className="ml-2 font-sans font-normal text-xs text-[#475569]">
                          · Responding: {inc.acknowledgedByHospitalName}
                        </span>
                      )}
                    </p>
                    {inc.sensorSnapshot && (
                      <p className="text-xs font-mono text-[#64748b] tabular-nums">
                        Peak {inc.sensorSnapshot.accelMagnitudeG}G · {inc.sensorSnapshot.gyroPeakDps}°/s
                        {inc.sensorSnapshot.hardwareConnected ? ' · Live sensor' : ' · Simulation'}
                      </p>
                    )}
                    {inc.notes && <p className="text-xs text-[#475569]">{inc.notes}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={getGoogleMapsDirectionsUrl(inc.lat, inc.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rr-btn-secondary !py-1.5 !px-3 !text-xs"
                    >
                      <span>Map</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {inc.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleMarkFalseAlarm(inc.id)}
                        className="rr-btn-secondary !py-1.5 !px-3 !text-xs"
                      >
                        Cancel / safe
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION: NOTIFICATIONS */}
      {section === 'notifications' && (
        <div className="rr-surface overflow-hidden">
          <div className="px-6 py-4 border-b border-[#eef0f4]">
            <h2 className="text-base font-semibold text-[#0b111b]">Notification history</h2>
            <p className="text-xs text-[#64748b] mt-0.5">
              Ledger of in-app alerts and queued FCM / SMS webhooks awaiting Cloud Functions
            </p>
          </div>

          {loadingData ? (
            <div className="p-6">
              <LoadingRows count={3} />
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Bell className="w-4 h-4" />}
                title="No notifications logged yet"
                description="Family and hospital alert dispatch records appear here when an incident is triggered."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#eef0f4]">
              {notifications.map((notif) => (
                <div key={notif.id} className="px-6 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#0b111b]">{notif.title}</p>
                    <SemanticStatusTag
                      compact
                      label={notif.deliveryStatus.replace(/_/g, ' ')}
                      tone={
                        notif.deliveryStatus === 'delivered_in_app' ||
                        notif.deliveryStatus === 'acknowledged'
                          ? 'success'
                          : notif.deliveryStatus === 'failed'
                          ? 'critical'
                          : 'warning'
                      }
                    />
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">{notif.body}</p>
                  <p className="mt-1.5 text-[11px] text-[#64748b] tabular-nums">
                    {notif.recipientLabel} · {notif.channel.replace(/_/g, ' ')} ·{' '}
                    {formatTimestamp(notif.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
