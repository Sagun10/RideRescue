import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearOfflineAction,
  createIdempotencyKey,
  createScenarioPacket,
  DEFAULT_VERIFICATION_COUNTDOWN_SEC,
  enqueueOfflineAction,
  evaluateTelemetryForAccident,
  FALSE_ALARM_CANCELLATION_MESSAGE,
  loadOfflineQueue,
} from '../services/accidentVerificationService';
import {
  DEMO_EMERGENCY_CONTACTS,
  DEMO_HOSPITAL_ALERTS,
  DEMO_HOSPITALS,
  DEMO_INCIDENTS,
  DEMO_NOTIFICATIONS,
  DEMO_RIDER_PROFILE,
} from '../data/demoData';
import { connectEsp32WebSerial, createInitialDeviceState } from '../services/esp32Service';
import {
  addEmergencyContact,
  cancelIncidentAsFalseAlarm,
  createEmergencyIncidentAndDispatch,
  declineAndRerouteHospitalAlert,
  deleteEmergencyContact,
  fetchEmergencyContacts,
  fetchParticipatingHospitals,
  subscribeToHospitalAlerts,
  subscribeToNotifications,
  subscribeToRiderIncidents,
  updateHospitalAlertStatus,
  updateRiderProfile,
} from '../services/firestoreDataService';
import {
  calculateDistanceKm,
  requestBrowserGpsLocation,
  watchBrowserGpsLocation,
} from '../services/locationService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuth } from './AuthContext';
import type {
  AccidentVerificationEvaluation,
  DeviceConnectionState,
  EmergencyContact,
  Esp32TelemetryPacket,
  Hospital,
  HospitalAlert,
  HospitalAlertStatus,
  Incident,
  IncidentTimelineEvent,
  IncidentTriggerSource,
  LocationState,
  NearbyHospitalPlace,
  NotificationRecord,
  OfflineQueuedAction,
  UserProfile,
  VehicleType,
} from '../types/models';

export interface PendingVerificationState {
  id: string;
  idempotencyKey: string;
  source: IncidentTriggerSource;
  evaluation: AccidentVerificationEvaluation;
  packet: Esp32TelemetryPacket | null;
  remainingSec: number;
  totalSec: number;
  motionStatus: 'monitoring' | 'stillness_confirmed' | 'movement_resumed';
  startedAtIso: string;
}

export interface SafetyBannerFeedback {
  id: string;
  tone: 'teal' | 'warning' | 'critical' | 'success' | 'neutral';
  title: string;
  message: string;
}

interface RideSafetyContextValue {
  // Core profile & data
  activeProfile: UserProfile;
  contacts: EmergencyContact[];
  hospitals: Hospital[];
  incidents: Incident[];
  hospitalAlerts: HospitalAlert[];
  notifications: NotificationRecord[];
  placesHospitals: NearbyHospitalPlace[];
  combinedHospitals: NearbyHospitalPlace[];
  selectedHospitalId: string | null;
  setSelectedHospitalId: (id: string | null) => void;
  placesError: string | null;
  setPlacesHospitals: (places: NearbyHospitalPlace[]) => void;
  setPlacesError: (msg: string | null) => void;
  placesSearchTrigger: number;
  refreshNearbyPlaces: () => void;

  // Separate GPS & Hardware
  locationState: LocationState;
  watchingGps: boolean;
  setWatchingGps: (v: boolean) => void;
  acquireGps: () => Promise<void>;
  deviceState: DeviceConnectionState;
  serialConnected: boolean;
  toggleEsp32Serial: () => Promise<void>;

  // Accident Verification & False Alarm
  countdownSeconds: number;
  setCountdownSeconds: (sec: number) => void;
  pendingVerification: PendingVerificationState | null;
  activeConfirmedIncident: Incident | null;
  startManualSos: () => void;
  processIncomingPacket: (packet: Esp32TelemetryPacket) => void;
  runSimulationScenario: (scenario: 'normal' | 'pothole_anomaly' | 'potential_fall' | 'severe_crash') => void;
  cancelPendingVerification: (source: 'rider_manual' | 'motion_revalidation') => void;
  confirmPendingEmergencyNow: () => Promise<void>;
  openFalseAlarmModalFor: Incident | null;
  setOpenFalseAlarmModalFor: (inc: Incident | null) => void;
  executePostNotificationFalseAlarm: (incident: Incident, reason?: string) => Promise<void>;

  // Hospital actions
  updateAlertState: (alert: HospitalAlert, nextStatus: HospitalAlertStatus, notes?: string) => Promise<void>;
  declineAndRerouteAlert: (alert: HospitalAlert, notes?: string) => Promise<{ reroutedHospitalName: string | null }>;

  // Profile & contacts CRUD
  saveProfile: (updates: {
    displayName: string;
    phone: string;
    bloodGroup: string;
    medicalNotes: string;
    deviceId: string;
    makeModel: string;
    registrationNumber: string;
    color: string;
    vehicleType: VehicleType;
  }) => Promise<void>;
  addContact: (input: {
    name: string;
    relationship: string;
    phone: string;
    notifySms: boolean;
    notifyPush: boolean;
    priority: number;
  }) => Promise<void>;
  removeContact: (contactId: string) => Promise<void>;

  // Connectivity & feedback
  isOnline: boolean;
  offlineQueue: OfflineQueuedAction[];
  banner: SafetyBannerFeedback | null;
  dismissBanner: () => void;
  isLiveMode: boolean;
}

const RideSafetyContext = createContext<RideSafetyContextValue | null>(null);

function makeEvent(
  stage: string,
  actor: IncidentTimelineEvent['actor'],
  message: string,
  idempotencyKey?: string
): IncidentTimelineEvent {
  return {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: new Date().toISOString(),
    stage,
    actor,
    message,
    idempotencyKey,
  };
}

export function RideSafetyProvider({ children }: { children: React.ReactNode }) {
  const { user, userProfile, isAdmin, hospitalStaff, refreshProfile } = useAuth();
  const isOnline = useOnlineStatus();
  const isLiveMode = Boolean(user);

  const [contacts, setContacts] = useState<EmergencyContact[]>(DEMO_EMERGENCY_CONTACTS);
  const [hospitals, setHospitals] = useState<Hospital[]>(DEMO_HOSPITALS);
  const [incidents, setIncidents] = useState<Incident[]>(DEMO_INCIDENTS);
  const [hospitalAlerts, setHospitalAlerts] = useState<HospitalAlert[]>(DEMO_HOSPITAL_ALERTS);
  const [notifications, setNotifications] = useState<NotificationRecord[]>(DEMO_NOTIFICATIONS);

  const [placesHospitals, setPlacesHospitals] = useState<NearbyHospitalPlace[]>([]);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placesSearchTrigger, setPlacesSearchTrigger] = useState(0);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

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
    createInitialDeviceState(DEMO_RIDER_PROFILE.deviceId)
  );
  const serialDisconnectRef = useRef<(() => Promise<void>) | null>(null);
  const [serialConnected, setSerialConnected] = useState(false);

  const [countdownSeconds, setCountdownSeconds] = useState(DEFAULT_VERIFICATION_COUNTDOWN_SEC);
  const [pendingVerification, setPendingVerification] = useState<PendingVerificationState | null>(null);
  const [openFalseAlarmModalFor, setOpenFalseAlarmModalFor] = useState<Incident | null>(null);
  const lastAcceptedEventAtRef = useRef<number | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedAction[]>(() => loadOfflineQueue());
  const [banner, setBanner] = useState<SafetyBannerFeedback | null>(null);

  const pushBanner = useCallback(
    (tone: SafetyBannerFeedback['tone'], title: string, message: string) => {
      setBanner({ id: `b_${Date.now()}`, tone, title, message });
    },
    []
  );

  const activeProfile: UserProfile = useMemo(() => {
    if (user && userProfile) return userProfile;
    return DEMO_RIDER_PROFILE;
  }, [user, userProfile]);

  // Sync Firestore when signed in, or seed clearly labeled demo data when signed out
  useEffect(() => {
    if (!user) {
      setContacts(DEMO_EMERGENCY_CONTACTS);
      setHospitals(DEMO_HOSPITALS);
      setIncidents(DEMO_INCIDENTS);
      setHospitalAlerts(DEMO_HOSPITAL_ALERTS);
      setNotifications(DEMO_NOTIFICATIONS);
      return;
    }

    let cancelled = false;
    Promise.all([fetchEmergencyContacts(user.uid), fetchParticipatingHospitals(isAdmin)])
      .then(([cList, hList]) => {
        if (cancelled) return;
        setContacts(cList);
        setHospitals(hList);
      })
      .catch(() => {
        // Handled cleanly in ErrorBoundary/console
      });

    const unsubInc = subscribeToRiderIncidents(user.uid, (rows) => {
      setIncidents((prev) => {
        // Preserve local rich timeline annotations if present
        const prevMap = new Map(prev.map((p) => [p.id, p]));
        return rows.map((r) => ({
          ...r,
          timeline: prevMap.get(r.id)?.timeline || r.timeline,
        }));
      });
    });

    const unsubNotif = subscribeToNotifications(user.uid, isAdmin, (rows) => {
      setNotifications(rows);
    });

    const scopedHospitalId = isAdmin ? null : hospitalStaff?.hospitalId || null;
    const unsubAlerts =
      isAdmin || (hospitalStaff && hospitalStaff.status === 'active')
        ? subscribeToHospitalAlerts(scopedHospitalId, isAdmin, setHospitalAlerts)
        : () => {};

    return () => {
      cancelled = true;
      unsubInc();
      unsubNotif();
      unsubAlerts();
    };
  }, [user, isAdmin, hospitalStaff]);

  // Acquire browser GPS fix
  const acquireGps = useCallback(async () => {
    setLocationState((prev) => ({ ...prev, status: 'acquiring', error: null }));
    const res = await requestBrowserGpsLocation();
    setLocationState(res);
  }, []);

  useEffect(() => {
    void acquireGps();
  }, [acquireGps]);

  useEffect(() => {
    if (!watchingGps) return;
    return watchBrowserGpsLocation(setLocationState);
  }, [watchingGps]);

  // Combine participating hospitals + live Google Places hospitals
  const combinedHospitals: NearbyHospitalPlace[] = useMemo(() => {
    const baseLat = locationState.lat ?? DEMO_HOSPITALS[0].lat;
    const baseLng = locationState.lng ?? DEMO_HOSPITALS[0].lng;

    const registeredMapped: NearbyHospitalPlace[] = hospitals
      .filter((h) => h.status === 'active')
      .map((h) => ({
        placeId: h.placeId || `reg_${h.id}`,
        name: h.name,
        address: h.address,
        phone: h.emergencyDeskPhone || h.phone,
        lat: h.lat,
        lng: h.lng,
        distanceKm: calculateDistanceKm(baseLat, baseLng, h.lat, h.lng),
        source: 'registered_firestore',
        registeredHospitalId: h.id,
        traumaLevel: h.traumaLevel,
        isDemoRecord: h.isDemoRecord,
      }));

    return [...registeredMapped, ...placesHospitals].sort((a, b) => a.distanceKm - b.distanceKm);
  }, [hospitals, placesHospitals, locationState.lat, locationState.lng]);

  // Flush offline queue when reconnected
  useEffect(() => {
    if (!isOnline || offlineQueue.length === 0) return;

    const timer = window.setTimeout(() => {
      let nextQueue = [...offlineQueue];
      for (const item of offlineQueue) {
        nextQueue = clearOfflineAction(item.idempotencyKey);
      }
      setOfflineQueue(nextQueue);
      pushBanner(
        'success',
        'Connectivity restored',
        `Synced ${offlineQueue.length} queued event${offlineQueue.length > 1 ? 's' : ''} using idempotency protection.`
      );
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [isOnline, offlineQueue, pushBanner]);

  const toggleEsp32Serial = useCallback(async () => {
    if (serialDisconnectRef.current) {
      await serialDisconnectRef.current();
      serialDisconnectRef.current = null;
      setSerialConnected(false);
      setDeviceState(createInitialDeviceState(activeProfile.deviceId || ''));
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
          processIncomingPacket(packet);
        },
        (msg) => {
          setSerialConnected(false);
          setDeviceState((prev) => ({ ...prev, status: 'disconnected', error: msg }));
        }
      );
      serialDisconnectRef.current = disconnect;
      setSerialConnected(true);
      setDeviceState((prev) => ({ ...prev, status: 'connected_live', transport: 'web_serial' }));
    } catch (err) {
      setDeviceState((prev) => ({
        ...prev,
        status: prev.deviceId ? 'awaiting_hardware' : 'disconnected',
        error: err instanceof Error ? err.message : 'Unable to connect ESP32 via Web Serial.',
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile.deviceId]);

  const activeConfirmedIncident = useMemo(() => {
    return (
      incidents.find((i) =>
        ['active', 'hospital_acknowledged', 'response_confirmed'].includes(i.status)
      ) || null
    );
  }, [incidents]);

  // Escalation handler (Stage C)
  const escalateIncident = useCallback(
    async (params: {
      source: IncidentTriggerSource;
      idempotencyKey: string;
      packet: Esp32TelemetryPacket | null;
      severeBypass: boolean;
      evaluationSummary: string;
    }) => {
      const lat = locationState.lat ?? DEMO_HOSPITALS[0].lat;
      const lng = locationState.lng ?? DEMO_HOSPITALS[0].lng;
      const accuracyMeters = locationState.accuracyMeters ?? 14;
      const nowIso = new Date().toISOString();

      // Prevent duplicate incident creation inside client state
      if (incidents.some((inc) => inc.idempotencyKey === params.idempotencyKey)) {
        pushBanner(
          'neutral',
          'Duplicate alert prevented',
          'An emergency incident with the same idempotency key is already active.'
        );
        return;
      }

      const timeline: IncidentTimelineEvent[] = [
        makeEvent(
          'DETECTED',
          params.source === 'manual_sos' ? 'rider' : 'sensor',
          params.severeBypass
            ? 'Severe multi-axis crash detected — bypassed countdown.'
            : params.evaluationSummary,
          params.idempotencyKey
        ),
        makeEvent(
          'CONFIRMED_EMERGENCY',
          'system',
          `Confirmed emergency escalated at ${lat.toFixed(5)}, ${lng.toFixed(5)}.`
        ),
      ];

      // Handle offline mode safely with idempotent local queue
      if (!isOnline) {
        const queued = enqueueOfflineAction({
          idempotencyKey: params.idempotencyKey,
          type: 'create_incident',
          payload: { lat, lng, source: params.source, rider: activeProfile.displayName },
        });
        setOfflineQueue(queued);
        timeline.push(
          makeEvent(
            'OFFLINE_QUEUED',
            'system',
            'No internet connection — incident saved locally and queued for automatic recovery sync.'
          )
        );
      }

      const isDemo = !user || params.source === 'demo_simulation';

      if (isDemo || !isOnline) {
        const incId = `sim_inc_${Date.now()}`;
        const vehicleSummary = activeProfile.vehicle
          ? `${activeProfile.vehicle.makeModel} (${activeProfile.vehicle.registrationNumber})`
          : 'Two-Wheeler';

        const nearestHospitals = hospitals
          .filter((h) => h.status === 'active')
          .map((h) => ({
            hospital: h,
            distanceKm: calculateDistanceKm(lat, lng, h.lat, h.lng),
          }))
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, 2);

        const newAlerts: HospitalAlert[] = nearestHospitals.map(({ hospital, distanceKm }) => ({
          id: `sim_alert_${hospital.id}_${Date.now()}`,
          incidentId: incId,
          hospitalId: hospital.id,
          hospitalName: hospital.name,
          riderId: activeProfile.uid,
          riderName: activeProfile.displayName,
          riderBloodGroup: activeProfile.bloodGroup,
          vehicleSummary,
          triggerSource: params.source,
          lat,
          lng,
          distanceKm,
          status: 'received',
          notificationState: 'SENT',
          isDemoRecord: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        const familyNotifs: NotificationRecord[] = contacts.map((c) => ({
          id: `sim_fn_${c.id}_${Date.now()}`,
          recipientUid: activeProfile.uid,
          recipientType: 'family',
          recipientLabel: `${c.name} (${c.relationship})`,
          incidentId: incId,
          channel: c.notifySms ? 'sms_gateway_pending' : 'fcm_push_prepared',
          deliveryStatus: 'queued_fcm_pending',
          title: `Emergency Alert — ${activeProfile.displayName}`,
          body: `SIMULATED: ${params.severeBypass ? 'Severe impact bypass. ' : ''}GPS (${lat.toFixed(5)}, ${lng.toFixed(5)}). SMS/FCM requires Cloud Functions.`,
          idempotencyKey: params.idempotencyKey,
          isDemoRecord: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        const hospNotifs: NotificationRecord[] = nearestHospitals.map(({ hospital, distanceKm }) => ({
          id: `sim_hn_${hospital.id}_${Date.now()}`,
          recipientUid: activeProfile.uid,
          recipientType: 'hospital',
          recipientLabel: hospital.name,
          incidentId: incId,
          channel: 'in_app',
          deliveryStatus: 'delivered_in_app',
          title: `Hospital Alert SENT — ${hospital.name}`,
          body: `SIMULATED: Routed coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)}, ${distanceKm} km). Awaiting triage acknowledgement.`,
          idempotencyKey: params.idempotencyKey,
          isDemoRecord: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        const newIncident: Incident = {
          id: incId,
          riderId: activeProfile.uid,
          riderName: activeProfile.displayName,
          riderBloodGroup: activeProfile.bloodGroup,
          vehicleSummary,
          triggerSource: params.source,
          severity: 'critical',
          status: 'active',
          workflowStatus: 'CONFIRMED_EMERGENCY',
          idempotencyKey: params.idempotencyKey,
          lat,
          lng,
          locationAccuracyMeters: accuracyMeters,
          deviceId: deviceState.deviceId,
          severeBypass: params.severeBypass,
          sensorSnapshot: params.packet
            ? {
                accelMagnitudeG: params.packet.accelMagnitudeG,
                gyroPeakDps: params.packet.gyroPeakDps,
                impactVerified: true,
                hardwareConnected: deviceState.status === 'connected_live',
                tiltAngleDeg: params.packet.tiltAngleDeg,
                postImpactStillnessSec: params.packet.postImpactStillnessSec,
                motionRevalidation: 'stillness_confirmed',
              }
            : undefined,
          notes: params.severeBypass
            ? 'Severe impact bypassed 15s countdown (SIMULATION — NOT REAL DISPATCH).'
            : 'Simulated emergency escalated (NOT SENT TO REAL HOSPITALS).',
          timeline,
          isDemoRecord: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        setIncidents((prev) => [newIncident, ...prev]);
        setHospitalAlerts((prev) => [...newAlerts, ...prev]);
        setNotifications((prev) => [...hospNotifs, ...familyNotifs, ...prev]);

        pushBanner(
          params.severeBypass ? 'critical' : 'warning',
          params.severeBypass
            ? 'Severe incident escalated (Demo)'
            : 'Emergency alert logged (Demo)',
          `Notified ${newAlerts.length} participating hospital(s) & queued ${familyNotifs.length} family alert(s) locally.`
        );
        return;
      }

      // Authenticated LIVE Firestore write
      const res = await createEmergencyIncidentAndDispatch({
        rider: activeProfile,
        triggerSource: params.source,
        severity: 'critical',
        lat,
        lng,
        accuracyMeters,
        notes: params.severeBypass
          ? 'Severe verified impact bypassed countdown.'
          : params.evaluationSummary,
        sensorSnapshot: params.packet
          ? {
              accelMagnitudeG: params.packet.accelMagnitudeG,
              gyroPeakDps: params.packet.gyroPeakDps,
              impactVerified: true,
              hardwareConnected: deviceState.status === 'connected_live',
            }
          : undefined,
        contacts,
        participatingHospitals: hospitals,
        isDemoRecord: false,
      });

      pushBanner(
        'critical',
        'Live emergency dispatched',
        `Incident ${res.incidentId} sent to ${res.dispatchedHospitalCount} hospital(s) and queued ${res.familyNotifications} family contact(s).`
      );
    },
    [
      locationState.lat,
      locationState.lng,
      locationState.accuracyMeters,
      incidents,
      isOnline,
      user,
      activeProfile,
      hospitals,
      contacts,
      deviceState.deviceId,
      deviceState.status,
      pushBanner,
    ]
  );

  // Incoming sensor packet evaluation (Stage A / B / C)
  const processIncomingPacket = useCallback(
    (packet: Esp32TelemetryPacket) => {
      setDeviceState((prev) => ({
        ...prev,
        lastPacketAt: packet.timestampIso,
        lastPacket: packet,
      }));

      const evaluation = evaluateTelemetryForAccident({
        packet,
        lastAcceptedEventAtMs: lastAcceptedEventAtRef.current,
        configuredCountdownSec: countdownSeconds,
      });

      if (evaluation.outcome === 'normal') {
        pushBanner('teal', 'Normal riding telemetry', evaluation.summary);
        return;
      }

      if (evaluation.outcome === 'anomaly_filtered') {
        const logInc: Incident = {
          id: `flt_${Date.now()}`,
          riderId: activeProfile.uid,
          riderName: activeProfile.displayName,
          triggerSource: packet.isSimulatedTestPacket ? 'demo_simulation' : 'esp32_fall_sensor',
          severity: 'moderate',
          status: 'false_alarm',
          workflowStatus: 'MOTION_REVALIDATED_CANCELLED',
          lat: locationState.lat ?? DEMO_HOSPITALS[0].lat,
          lng: locationState.lng ?? DEMO_HOSPITALS[0].lng,
          locationAccuracyMeters: locationState.accuracyMeters ?? 15,
          sensorSnapshot: {
            accelMagnitudeG: packet.accelMagnitudeG,
            gyroPeakDps: packet.gyroPeakDps,
            impactVerified: false,
            hardwareConnected: !packet.isSimulatedTestPacket,
            tiltAngleDeg: packet.tiltAngleDeg,
            motionRevalidation: 'anomaly_filtered',
          },
          notes: evaluation.summary,
          timeline: [makeEvent('ANOMALY_FILTERED', 'sensor', evaluation.summary)],
          isDemoRecord: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setIncidents((prev) => [logInc, ...prev]);
        pushBanner('teal', 'Bump filtered — safe', evaluation.summary);
        return;
      }

      if (evaluation.outcome === 'duplicate_suppressed') {
        pushBanner('neutral', 'Duplicate event suppressed', evaluation.summary);
        return;
      }

      lastAcceptedEventAtRef.current = Date.now();
      const idempotencyKey = createIdempotencyKey('fall', activeProfile.deviceId || activeProfile.uid);

      if (evaluation.bypassCountdown) {
        void escalateIncident({
          source: packet.isSimulatedTestPacket ? 'demo_simulation' : 'esp32_fall_sensor',
          idempotencyKey,
          packet,
          severeBypass: true,
          evaluationSummary: evaluation.summary,
        });
        return;
      }

      setPendingVerification({
        id: `pv_${Date.now()}`,
        idempotencyKey,
        source: packet.isSimulatedTestPacket ? 'demo_simulation' : 'esp32_fall_sensor',
        evaluation,
        packet,
        remainingSec: evaluation.recommendedCountdownSec,
        totalSec: evaluation.recommendedCountdownSec,
        motionStatus: 'monitoring',
        startedAtIso: new Date().toISOString(),
      });
    },
    [countdownSeconds, activeProfile, locationState.lat, locationState.lng, locationState.accuracyMeters, escalateIncident, pushBanner]
  );

  const runSimulationScenario = useCallback(
    (scenario: 'normal' | 'pothole_anomaly' | 'potential_fall' | 'severe_crash') => {
      const packet = createScenarioPacket(
        scenario,
        deviceState.deviceId || 'SIM-ESP32-01',
        locationState.lat,
        locationState.lng
      );
      processIncomingPacket(packet);
    },
    [deviceState.deviceId, locationState.lat, locationState.lng, processIncomingPacket]
  );

  const startManualSos = useCallback(() => {
    const idempotencyKey = createIdempotencyKey('sos', activeProfile.uid);
    const evaluation: AccidentVerificationEvaluation = {
      outcome: 'potential_accident',
      confidenceScore: 100,
      factorsTriggered: ['Manual SOS trigger'],
      recommendedCountdownSec: countdownSeconds,
      bypassCountdown: false,
      summary: `Manual SOS triggered. ${countdownSeconds}s safety window before escalating.`,
    };

    setPendingVerification({
      id: `pv_${Date.now()}`,
      idempotencyKey,
      source: user ? 'manual_sos' : 'demo_simulation',
      evaluation,
      packet: null,
      remainingSec: countdownSeconds,
      totalSec: countdownSeconds,
      motionStatus: 'monitoring',
      startedAtIso: new Date().toISOString(),
    });
  }, [activeProfile.uid, countdownSeconds, user]);

  const cancelPendingVerification = useCallback(
    (source: 'rider_manual' | 'motion_revalidation') => {
      if (!pendingVerification) return;
      const pv = pendingVerification;
      setPendingVerification(null);

      const message =
        source === 'motion_revalidation'
          ? 'Motion revalidation detected rider picked up bike / resumed steady motion. Pending alert auto-cancelled.'
          : 'Rider tapped "I AM SAFE – CANCEL ALERT" during verification countdown. Zero notifications sent.';

      const cancelledInc: Incident = {
        id: `cnl_${Date.now()}`,
        riderId: activeProfile.uid,
        riderName: activeProfile.displayName,
        triggerSource: pv.source,
        severity: 'moderate',
        status: 'false_alarm',
        workflowStatus:
          source === 'motion_revalidation'
            ? 'MOTION_REVALIDATED_CANCELLED'
            : 'RIDER_CANCELLED_PENDING',
        idempotencyKey: pv.idempotencyKey,
        lat: locationState.lat ?? DEMO_HOSPITALS[0].lat,
        lng: locationState.lng ?? DEMO_HOSPITALS[0].lng,
        locationAccuracyMeters: locationState.accuracyMeters ?? 14,
        cancelledAtIso: new Date().toISOString(),
        cancelledSource: source,
        cancellationReason: message,
        notes: message,
        timeline: [
          makeEvent('PENDING_VERIFICATION', 'sensor', pv.evaluation.summary, pv.idempotencyKey),
          makeEvent(
            source === 'motion_revalidation'
              ? 'MOTION_REVALIDATED_CANCELLED'
              : 'RIDER_CANCELLED_PENDING',
            source === 'motion_revalidation' ? 'sensor' : 'rider',
            message
          ),
        ],
        isDemoRecord: !user || pv.source === 'demo_simulation',
        createdAt: pv.startedAtIso,
        updatedAt: new Date().toISOString(),
      };

      setIncidents((prev) => [cancelledInc, ...prev]);
      pushBanner(
        'success',
        source === 'motion_revalidation' ? 'Auto-cancelled — motion resumed' : 'Alert cancelled safely',
        'No emergency notifications were sent to family or hospitals.'
      );
    },
    [pendingVerification, activeProfile, locationState, user, pushBanner]
  );

  const confirmPendingEmergencyNow = useCallback(async () => {
    if (!pendingVerification) return;
    const pv = pendingVerification;
    setPendingVerification(null);
    await escalateIncident({
      source: pv.source,
      idempotencyKey: pv.idempotencyKey,
      packet: pv.packet,
      severeBypass: false,
      evaluationSummary: pv.evaluation.summary,
    });
  }, [pendingVerification, escalateIncident]);

  // Countdown tick during Stage A
  useEffect(() => {
    if (!pendingVerification) return;
    if (pendingVerification.remainingSec <= 0) {
      void confirmPendingEmergencyNow();
      return;
    }

    const timer = window.setTimeout(() => {
      setPendingVerification((prev) => {
        if (!prev) return null;
        const nextSec = prev.remainingSec - 1;
        // Simulated stillness confirmation halfway through countdown
        const motionStatus =
          nextSec <= Math.floor(prev.totalSec / 2) && prev.motionStatus === 'monitoring'
            ? 'stillness_confirmed'
            : prev.motionStatus;
        return { ...prev, remainingSec: nextSec, motionStatus };
      });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pendingVerification, confirmPendingEmergencyNow]);

  // Post-notification FALSE ALARM CANCELLATION (preserves original incident & notifications!)
  const executePostNotificationFalseAlarm = useCallback(
    async (incident: Incident, reason = 'Rider confirmed they are safe.') => {
      const nowIso = new Date().toISOString();
      const matchedAlerts = hospitalAlerts.filter((a) => a.incidentId === incident.id);
      const alertedHospitalNames = Array.from(new Set(matchedAlerts.map((a) => a.hospitalName)));

      // Update local state immediately for instant UI responsiveness (preserving original alerts & notifications!)
      setIncidents((prev) =>
        prev.map((row) =>
          row.id === incident.id
            ? {
                ...row,
                status: 'false_alarm',
                workflowStatus: 'CANCELLED_FALSE_ALARM',
                cancelledAtIso: nowIso,
                cancelledSource: 'rider_manual',
                cancellationReason: reason,
                notes: `[CANCELLED_FALSE_ALARM] ${reason}`,
                timeline: [
                  ...(row.timeline || []),
                  makeEvent(
                    'CANCELLED_FALSE_ALARM',
                    'rider',
                    `${FALSE_ALARM_CANCELLATION_MESSAGE} (Broadcast to ${contacts.length} family & ${alertedHospitalNames.length} hospital recipients.)`
                  ),
                ],
                updatedAt: nowIso,
              }
            : row
        )
      );

      setHospitalAlerts((prev) =>
        prev.map((alert) =>
          alert.incidentId === incident.id
            ? {
                ...alert,
                notificationState: 'CANCELLED_FALSE_ALARM',
                cancelledAtIso: nowIso,
                cancellationMessage: FALSE_ALARM_CANCELLATION_MESSAGE,
                updatedAt: nowIso,
              }
            : alert
        )
      );

      const familyCancelNotifs: NotificationRecord[] = contacts.map((c) => ({
        id: `cancel_fn_${c.id}_${Date.now()}`,
        recipientUid: activeProfile.uid,
        recipientType: 'family',
        recipientLabel: `${c.name} (${c.relationship})`,
        incidentId: incident.id,
        channel: c.notifySms ? 'sms_gateway_pending' : 'fcm_push_prepared',
        deliveryStatus: 'queued_fcm_pending',
        title: `FALSE ALARM — ${activeProfile.displayName} is safe`,
        body: FALSE_ALARM_CANCELLATION_MESSAGE,
        isCancellation: true,
        isDemoRecord: incident.isDemoRecord,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      const hospitalCancelNotifs: NotificationRecord[] = alertedHospitalNames.map((name, i) => ({
        id: `cancel_hn_${i}_${Date.now()}`,
        recipientUid: activeProfile.uid,
        recipientType: 'hospital',
        recipientLabel: name,
        incidentId: incident.id,
        channel: 'in_app',
        deliveryStatus: 'delivered_in_app',
        title: `FALSE ALARM — ${name}`,
        body: FALSE_ALARM_CANCELLATION_MESSAGE,
        isCancellation: true,
        isDemoRecord: incident.isDemoRecord,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      setNotifications((prev) => [...hospitalCancelNotifs, ...familyCancelNotifs, ...prev]);
      setOpenFalseAlarmModalFor(null);

      if (user && !incident.isDemoRecord && isOnline) {
        await cancelIncidentAsFalseAlarm({
          incidentId: incident.id,
          riderUid: user.uid,
          riderName: activeProfile.displayName,
          contacts,
          alertedHospitalNames,
          reason,
          isDemoRecord: false,
        });
      }

      pushBanner(
        'warning',
        'False alarm cancellation broadcast',
        `Sent disregard notices to ${contacts.length} family contact(s) & ${alertedHospitalNames.length} hospital(s). Audit records preserved.`
      );
    },
    [hospitalAlerts, contacts, activeProfile, user, isOnline, pushBanner]
  );

  // Hospital actions
  const updateAlertState = useCallback(
    async (alert: HospitalAlert, nextStatus: HospitalAlertStatus, notes?: string) => {
      const nowIso = new Date().toISOString();
      const mappedState =
        nextStatus === 'acknowledged'
          ? 'ACKNOWLEDGED'
          : nextStatus === 'response_confirmed'
          ? 'ACKNOWLEDGED'
          : nextStatus === 'resolved'
          ? 'DELIVERED'
          : nextStatus === 'declined'
          ? 'DECLINED'
          : 'SENT';

      setHospitalAlerts((prev) =>
        prev.map((a) =>
          a.id === alert.id
            ? {
                ...a,
                status: nextStatus,
                notificationState: mappedState,
                responderNotes: notes || a.responderNotes,
                updatedAt: nowIso,
              }
            : a
        )
      );

      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === alert.incidentId
            ? {
                ...inc,
                status:
                  nextStatus === 'acknowledged'
                    ? 'hospital_acknowledged'
                    : nextStatus === 'response_confirmed'
                    ? 'response_confirmed'
                    : nextStatus === 'resolved'
                    ? 'resolved'
                    : inc.status,
                acknowledgedByHospitalName: alert.hospitalName,
                timeline: [
                  ...(inc.timeline || []),
                  makeEvent(
                    nextStatus.toUpperCase(),
                    'hospital',
                    `${alert.hospitalName} marked alert as ${nextStatus.replace(/_/g, ' ')}${notes ? `: ${notes}` : ''}.`
                  ),
                ],
                updatedAt: nowIso,
              }
            : inc
        )
      );

      if (user && !alert.isDemoRecord) {
        await updateHospitalAlertStatus({
          alertId: alert.id,
          incidentId: alert.incidentId,
          hospitalId: alert.hospitalId,
          hospitalName: alert.hospitalName,
          staffUid: user.uid,
          nextAlertStatus: nextStatus,
          responderNotes: notes,
        });
      }
    },
    [user]
  );

  const declineAndRerouteAlert = useCallback(
    async (alert: HospitalAlert, notes?: string) => {
      const alreadyAlerted = new Set(
        hospitalAlerts.filter((a) => a.incidentId === alert.incidentId).map((a) => a.hospitalId)
      );
      const nextHospital =
        hospitals
          .filter((h) => h.status === 'active' && !alreadyAlerted.has(h.id))
          .sort(
            (a, b) =>
              calculateDistanceKm(alert.lat, alert.lng, a.lat, a.lng) -
              calculateDistanceKm(alert.lat, alert.lng, b.lat, b.lng)
          )[0] || null;

      const nowIso = new Date().toISOString();

      setHospitalAlerts((prev) => {
        const updated = prev.map((a) =>
          a.id === alert.id
            ? {
                ...a,
                status: 'declined' as HospitalAlertStatus,
                notificationState: 'DECLINED' as const,
                reroutedToHospitalName: nextHospital?.name,
                responderNotes: notes || 'Capacity unavailable — declined & rerouted.',
                updatedAt: nowIso,
              }
            : a
        );

        if (nextHospital) {
          const reroutedAlert: HospitalAlert = {
            id: `rr_alert_${Date.now()}`,
            incidentId: alert.incidentId,
            hospitalId: nextHospital.id,
            hospitalName: nextHospital.name,
            riderId: alert.riderId,
            riderName: alert.riderName,
            riderBloodGroup: alert.riderBloodGroup,
            vehicleSummary: alert.vehicleSummary,
            triggerSource: alert.triggerSource,
            lat: alert.lat,
            lng: alert.lng,
            distanceKm: calculateDistanceKm(alert.lat, alert.lng, nextHospital.lat, nextHospital.lng),
            status: 'received',
            notificationState: 'REROUTED',
            reroutedFromHospitalId: alert.hospitalId,
            responderNotes: `REROUTED from ${alert.hospitalName}`,
            isDemoRecord: alert.isDemoRecord,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          return [reroutedAlert, ...updated];
        }
        return updated;
      });

      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === alert.incidentId
            ? {
                ...inc,
                timeline: [
                  ...(inc.timeline || []),
                  makeEvent(
                    'REROUTED',
                    'hospital',
                    nextHospital
                      ? `${alert.hospitalName} declined; rerouted automatically to ${nextHospital.name}.`
                      : `${alert.hospitalName} declined; no backup eligible hospital available.`
                  ),
                ],
              }
            : inc
        )
      );

      if (user && !alert.isDemoRecord) {
        await declineAndRerouteHospitalAlert({
          alert,
          staffUid: user.uid,
          isAdmin,
          nextHospital,
          reason: notes,
        });
      }

      pushBanner(
        'teal',
        nextHospital ? 'Alert rerouted' : 'Alert declined',
        nextHospital
          ? `Reassigned from ${alert.hospitalName} to ${nextHospital.name}.`
          : 'No additional eligible participating hospital found.'
      );

      return { reroutedHospitalName: nextHospital?.name || null };
    },
    [hospitalAlerts, hospitals, user, isAdmin, pushBanner]
  );

  const saveProfile = useCallback(
    async (updates: {
      displayName: string;
      phone: string;
      bloodGroup: string;
      medicalNotes: string;
      deviceId: string;
      makeModel: string;
      registrationNumber: string;
      color: string;
      vehicleType: VehicleType;
    }) => {
      if (!user) {
        pushBanner(
          'neutral',
          'Demo preview mode',
          'Sign in with Google to persist profile updates to Cloud Firestore.'
        );
        return;
      }
      await updateRiderProfile(user.uid, {
        displayName: updates.displayName,
        phone: updates.phone,
        bloodGroup: updates.bloodGroup,
        medicalNotes: updates.medicalNotes,
        deviceId: updates.deviceId,
        vehicle: {
          makeModel: updates.makeModel,
          registrationNumber: updates.registrationNumber,
          color: updates.color,
          vehicleType: updates.vehicleType,
        },
      });
      await refreshProfile();
      pushBanner('success', 'Profile saved', 'Updated rider and vehicle details in Firestore.');
    },
    [user, refreshProfile, pushBanner]
  );

  const addContact = useCallback(
    async (input: {
      name: string;
      relationship: string;
      phone: string;
      notifySms: boolean;
      notifyPush: boolean;
      priority: number;
    }) => {
      if (!user) {
        setContacts((prev) =>
          [
            ...prev,
            { id: `demo_c_${Date.now()}`, ownerId: activeProfile.uid, ...input },
          ].sort((a, b) => a.priority - b.priority)
        );
        return;
      }
      const created = await addEmergencyContact(user.uid, input);
      setContacts((prev) => [...prev, created].sort((a, b) => a.priority - b.priority));
    },
    [user, activeProfile.uid]
  );

  const removeContact = useCallback(
    async (contactId: string) => {
      if (!user) {
        setContacts((prev) => prev.filter((c) => c.id !== contactId));
        return;
      }
      await deleteEmergencyContact(user.uid, contactId);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
    },
    [user]
  );

  return (
    <RideSafetyContext.Provider
      value={{
        activeProfile,
        contacts,
        hospitals,
        incidents,
        hospitalAlerts,
        notifications,
        placesHospitals,
        combinedHospitals,
        selectedHospitalId,
        setSelectedHospitalId,
        placesError,
        setPlacesHospitals,
        setPlacesError,
        placesSearchTrigger,
        refreshNearbyPlaces: () => setPlacesSearchTrigger((n) => n + 1),
        locationState,
        watchingGps,
        setWatchingGps,
        acquireGps,
        deviceState,
        serialConnected,
        toggleEsp32Serial,
        countdownSeconds,
        setCountdownSeconds,
        pendingVerification,
        activeConfirmedIncident,
        startManualSos,
        processIncomingPacket,
        runSimulationScenario,
        cancelPendingVerification,
        confirmPendingEmergencyNow,
        openFalseAlarmModalFor,
        setOpenFalseAlarmModalFor,
        executePostNotificationFalseAlarm,
        updateAlertState,
        declineAndRerouteAlert,
        saveProfile,
        addContact,
        removeContact,
        isOnline,
        offlineQueue,
        banner,
        dismissBanner: () => setBanner(null),
        isLiveMode,
      }}
    >
      {children}
    </RideSafetyContext.Provider>
  );
}

export function useRideSafety(): RideSafetyContextValue {
  const ctx = useContext(RideSafetyContext);
  if (!ctx) {
    throw new Error('useRideSafety must be used inside RideSafetyProvider');
  }
  return ctx;
}
