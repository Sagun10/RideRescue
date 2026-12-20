import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { calculateDistanceKm } from './locationService';
import { clampString, BLUEPRINT_LIMITS } from '../config/validation';
import type {
  EmergencyContact,
  Hospital,
  HospitalAlert,
  HospitalAlertStatus,
  HospitalStaff,
  HospitalStaffStatus,
  HospitalStatus,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  IncidentTriggerSource,
  NotificationRecord,
  SensorSnapshot,
  TraumaLevel,
  UserProfile,
  UserRole,
  VehicleInfo,
} from '../types/models';

function createDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
}): Promise<UserProfile> {
  const existing = await fetchUserProfile(params.uid);
  if (existing) return existing;

  const path = `users/${params.uid}`;
  const profile: UserProfile = {
    uid: params.uid,
    displayName: clampString(params.displayName || 'RideRescue User', BLUEPRINT_LIMITS.displayNameMax),
    email: clampString(params.email, BLUEPRINT_LIMITS.emailMax),
    phone: '',
    role: params.isAdmin ? 'admin' : 'rider',
    bloodGroup: '',
    medicalNotes: '',
    deviceId: '',
    fcmTokenStatus: 'unconfigured',
    isDemoRecord: false,
  };

  try {
    await setDoc(doc(db, 'users', params.uid), {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRiderProfile(
  uid: string,
  updates: {
    displayName: string;
    phone: string;
    bloodGroup: string;
    medicalNotes: string;
    deviceId: string;
    vehicle?: VehicleInfo;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.displayNameMax),
      phone: clampString(updates.phone, BLUEPRINT_LIMITS.phoneMax),
      bloodGroup: clampString(updates.bloodGroup, BLUEPRINT_LIMITS.bloodGroupMax),
      medicalNotes: clampString(updates.medicalNotes, BLUEPRINT_LIMITS.medicalNotesMax),
      deviceId: clampString(updates.deviceId, BLUEPRINT_LIMITS.deviceIdMax),
      updatedAt: serverTimestamp(),
    };

    if (updates.vehicle) {
      payload.vehicle = {
        makeModel: clampString(updates.vehicle.makeModel, BLUEPRINT_LIMITS.vehicleMakeModelMax),
        registrationNumber: clampString(updates.vehicle.registrationNumber, BLUEPRINT_LIMITS.vehicleRegMax),
        color: clampString(updates.vehicle.color, BLUEPRINT_LIMITS.vehicleColorMax),
        vehicleType: updates.vehicle.vehicleType,
      };
    }

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchEmergencyContacts(uid: string): Promise<EmergencyContact[]> {
  const path = `users/${uid}/emergencyContacts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'emergencyContacts'),
      orderBy('priority', 'asc'),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyContact, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addEmergencyContact(
  uid: string,
  input: {
    name: string;
    relationship: string;
    phone: string;
    notifySms: boolean;
    notifyPush: boolean;
    priority: number;
  }
): Promise<EmergencyContact> {
  const contactId = createDocId('contact');
  const path = `users/${uid}/emergencyContacts/${contactId}`;
  const docData = {
    ownerId: uid,
    name: clampString(input.name, BLUEPRINT_LIMITS.displayNameMax),
    relationship: clampString(input.relationship, BLUEPRINT_LIMITS.relationshipMax),
    phone: clampString(input.phone, BLUEPRINT_LIMITS.phoneMax),
    notifySms: input.notifySms,
    notifyPush: input.notifyPush,
    priority: input.priority,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'emergencyContacts', contactId), docData);
    return {
      id: contactId,
      ownerId: uid,
      name: docData.name,
      relationship: docData.relationship,
      phone: docData.phone,
      notifySms: docData.notifySms,
      notifyPush: docData.notifyPush,
      priority: docData.priority,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteEmergencyContact(uid: string, contactId: string): Promise<void> {
  const path = `users/${uid}/emergencyContacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'emergencyContacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchParticipatingHospitals(isAdminView: boolean): Promise<Hospital[]> {
  const path = 'hospitals';
  try {
    const q = isAdminView
      ? query(collection(db, 'hospitals'), limit(50))
      : query(collection(db, 'hospitals'), where('status', '==', 'active'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Hospital, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createParticipatingHospital(
  adminUid: string,
  input: {
    name: string;
    code: string;
    address: string;
    phone: string;
    emergencyDeskPhone: string;
    lat: number;
    lng: number;
    traumaLevel: TraumaLevel;
    placeId?: string;
  }
): Promise<Hospital> {
  const hospitalId = createDocId('hosp');
  const path = `hospitals/${hospitalId}`;
  const docData = {
    name: clampString(input.name, BLUEPRINT_LIMITS.hospitalNameMax),
    code: clampString(input.code, BLUEPRINT_LIMITS.hospitalCodeMax),
    address: clampString(input.address, BLUEPRINT_LIMITS.hospitalAddressMax),
    phone: clampString(input.phone, BLUEPRINT_LIMITS.phoneMax),
    emergencyDeskPhone: clampString(input.emergencyDeskPhone, BLUEPRINT_LIMITS.phoneMax),
    lat: input.lat,
    lng: input.lng,
    traumaLevel: input.traumaLevel,
    status: 'active' as HospitalStatus,
    placeId: clampString(input.placeId || '', BLUEPRINT_LIMITS.idMaxLength),
    isDemoRecord: false,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'hospitals', hospitalId), docData);
    return {
      id: hospitalId,
      ...docData,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHospitalStatus(
  hospitalId: string,
  status: HospitalStatus
): Promise<void> {
  const path = `hospitals/${hospitalId}`;
  try {
    await updateDoc(doc(db, 'hospitals', hospitalId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchHospitalStaffRecord(uid: string): Promise<HospitalStaff | null> {
  const path = `hospitalStaff/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'hospitalStaff', uid));
    if (!snap.exists()) return null;
    return snap.data() as HospitalStaff;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllHospitalStaff(): Promise<HospitalStaff[]> {
  const path = 'hospitalStaff';
  try {
    const snap = await getDocs(query(collection(db, 'hospitalStaff'), limit(50)));
    return snap.docs.map((d) => d.data() as HospitalStaff);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitHospitalStaffAccessRequest(params: {
  uid: string;
  hospitalId: string;
  hospitalName: string;
  staffName: string;
  email: string;
  department: string;
  activateImmediatelyAsAdmin?: boolean;
}): Promise<HospitalStaff> {
  const path = `hospitalStaff/${params.uid}`;
  const status: HospitalStaffStatus = params.activateImmediatelyAsAdmin ? 'active' : 'pending';
  const payload = {
    uid: params.uid,
    hospitalId: params.hospitalId,
    hospitalName: clampString(params.hospitalName, BLUEPRINT_LIMITS.hospitalNameMax),
    staffName: clampString(params.staffName, BLUEPRINT_LIMITS.displayNameMax),
    email: clampString(params.email, BLUEPRINT_LIMITS.emailMax),
    department: clampString(params.department, BLUEPRINT_LIMITS.departmentMax),
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'hospitalStaff', params.uid), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHospitalStaffStatus(
  staffUid: string,
  status: HospitalStaffStatus
): Promise<void> {
  const path = `hospitalStaff/${staffUid}`;
  try {
    await updateDoc(doc(db, 'hospitalStaff', staffUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(50)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRoleByAdmin(uid: string, role: UserRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createEmergencyIncidentAndDispatch(params: {
  rider: UserProfile;
  triggerSource: IncidentTriggerSource;
  severity: IncidentSeverity;
  lat: number;
  lng: number;
  accuracyMeters: number;
  notes?: string;
  sensorSnapshot?: SensorSnapshot;
  contacts: EmergencyContact[];
  participatingHospitals: Hospital[];
  isDemoRecord: boolean;
}): Promise<{ incidentId: string; dispatchedHospitalCount: number; familyNotifications: number }> {
  const incidentId = createDocId('inc');
  const vehicleSummary = params.rider.vehicle
    ? `${params.rider.vehicle.makeModel || 'Two-Wheeler'} (${params.rider.vehicle.registrationNumber || 'No Plate'})`
    : 'Two-Wheeler Profile';

  const incidentData = {
    riderId: params.rider.uid,
    riderName: clampString(params.rider.displayName, BLUEPRINT_LIMITS.displayNameMax),
    riderBloodGroup: clampString(params.rider.bloodGroup || '', BLUEPRINT_LIMITS.bloodGroupMax),
    vehicleSummary: clampString(vehicleSummary, 120),
    triggerSource: params.triggerSource,
    severity: params.severity,
    status: 'active' as IncidentStatus,
    lat: params.lat,
    lng: params.lng,
    locationAccuracyMeters: Math.max(0, Math.round(params.accuracyMeters)),
    deviceId: clampString(params.rider.deviceId || '', BLUEPRINT_LIMITS.deviceIdMax),
    ...(params.sensorSnapshot ? { sensorSnapshot: params.sensorSnapshot } : {}),
    notes: clampString(params.notes || '', BLUEPRINT_LIMITS.notesMax),
    isDemoRecord: params.isDemoRecord,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'incidents', incidentId), incidentData);

    // Dispatch alerts to up to 3 nearest active participating hospitals
    const activeHospitals = params.participatingHospitals
      .filter((h) => h.status === 'active')
      .map((h) => ({
        hospital: h,
        distanceKm: calculateDistanceKm(params.lat, params.lng, h.lat, h.lng),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 3);

    for (const item of activeHospitals) {
      const alertId = createDocId('alert');
      batch.set(doc(db, 'hospitalAlerts', alertId), {
        incidentId,
        hospitalId: item.hospital.id,
        hospitalName: clampString(item.hospital.name, BLUEPRINT_LIMITS.hospitalNameMax),
        riderId: params.rider.uid,
        riderName: incidentData.riderName,
        riderBloodGroup: incidentData.riderBloodGroup,
        vehicleSummary: incidentData.vehicleSummary,
        triggerSource: params.triggerSource,
        lat: params.lat,
        lng: params.lng,
        distanceKm: item.distanceKm,
        status: 'received' as HospitalAlertStatus,
        isDemoRecord: params.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const hospNotifId = createDocId('notif');
      batch.set(doc(db, 'notifications', hospNotifId), {
        recipientUid: params.rider.uid,
        recipientType: 'hospital',
        recipientLabel: clampString(item.hospital.name, 120),
        incidentId,
        channel: 'in_app',
        deliveryStatus: 'delivered_in_app',
        title: clampString(`Hospital Alert Dispatched: ${item.hospital.name}`, BLUEPRINT_LIMITS.titleMax),
        body: clampString(
          `Emergency coordinates (${params.lat.toFixed(5)}, ${params.lng.toFixed(5)}) routed to ${item.hospital.name} (${item.distanceKm} km).`,
          BLUEPRINT_LIMITS.bodyMax
        ),
        isDemoRecord: params.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Create notification audit records for configured emergency contacts
    for (const contact of params.contacts.slice(0, 5)) {
      const contactNotifId = createDocId('notif');
      batch.set(doc(db, 'notifications', contactNotifId), {
        recipientUid: params.rider.uid,
        recipientType: 'family',
        recipientLabel: clampString(`${contact.name} (${contact.relationship})`, 120),
        incidentId,
        channel: contact.notifySms ? 'sms_gateway_pending' : 'fcm_push_prepared',
        deliveryStatus: 'queued_fcm_pending',
        title: clampString(`Family Alert Queued for ${contact.name}`, BLUEPRINT_LIMITS.titleMax),
        body: clampString(
          `Alert prepared for ${contact.phone} at GPS (${params.lat.toFixed(5)}, ${params.lng.toFixed(5)}). External SMS/FCM delivery requires Cloud Functions.`,
          BLUEPRINT_LIMITS.bodyMax
        ),
        isDemoRecord: params.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Rider confirmation notification
    const riderNotifId = createDocId('notif');
    batch.set(doc(db, 'notifications', riderNotifId), {
      recipientUid: params.rider.uid,
      recipientType: 'rider',
      recipientLabel: incidentData.riderName,
      incidentId,
      channel: 'in_app',
      deliveryStatus: 'delivered_in_app',
      title: 'Emergency Incident Logged in RideRescue',
      body: clampString(
        `Incident ${incidentId} logged at ${params.lat.toFixed(5)}, ${params.lng.toFixed(5)}. Dispatched to ${activeHospitals.length} participating hospital(s) and ${params.contacts.length} family contact record(s).`,
        BLUEPRINT_LIMITS.bodyMax
      ),
      isDemoRecord: params.isDemoRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      incidentId,
      dispatchedHospitalCount: activeHospitals.length,
      familyNotifications: params.contacts.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `incidents/${incidentId}`);
  }
}

export async function updateIncidentStatus(
  incidentId: string,
  status: IncidentStatus,
  extra?: {
    notes?: string;
    acknowledgedByHospitalId?: string;
    acknowledgedByHospitalName?: string;
  }
): Promise<void> {
  const path = `incidents/${incidentId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (extra?.notes !== undefined) {
      payload.notes = clampString(extra.notes, BLUEPRINT_LIMITS.notesMax);
    }
    if (extra?.acknowledgedByHospitalId) {
      payload.acknowledgedByHospitalId = extra.acknowledgedByHospitalId;
    }
    if (extra?.acknowledgedByHospitalName) {
      payload.acknowledgedByHospitalName = clampString(
        extra.acknowledgedByHospitalName,
        BLUEPRINT_LIMITS.hospitalNameMax
      );
    }
    if (status === 'hospital_acknowledged') {
      payload.acknowledgedAt = serverTimestamp();
    } else if (status === 'response_confirmed') {
      payload.responseConfirmedAt = serverTimestamp();
    } else if (status === 'resolved' || status === 'false_alarm') {
      payload.resolvedAt = serverTimestamp();
    }

    await updateDoc(doc(db, 'incidents', incidentId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateHospitalAlertStatus(params: {
  alertId: string;
  incidentId: string;
  hospitalId: string;
  hospitalName: string;
  staffUid: string;
  nextAlertStatus: HospitalAlertStatus;
  responderNotes?: string;
}): Promise<void> {
  const alertPath = `hospitalAlerts/${params.alertId}`;
  try {
    const batch = writeBatch(db);
    const alertUpdate: Record<string, unknown> = {
      status: params.nextAlertStatus,
      acknowledgedByUid: params.staffUid,
      updatedAt: serverTimestamp(),
    };
    if (params.responderNotes !== undefined) {
      alertUpdate.responderNotes = clampString(params.responderNotes, BLUEPRINT_LIMITS.notesMax);
    }
    if (params.nextAlertStatus === 'acknowledged') {
      alertUpdate.acknowledgedAt = serverTimestamp();
    } else if (params.nextAlertStatus === 'response_confirmed') {
      alertUpdate.responseConfirmedAt = serverTimestamp();
    }

    batch.update(doc(db, 'hospitalAlerts', params.alertId), alertUpdate);

    // Sync parent incident status when transitioning forward
    let nextIncidentStatus: IncidentStatus | null = null;
    if (params.nextAlertStatus === 'acknowledged') nextIncidentStatus = 'hospital_acknowledged';
    if (params.nextAlertStatus === 'response_confirmed') nextIncidentStatus = 'response_confirmed';
    if (params.nextAlertStatus === 'resolved') nextIncidentStatus = 'resolved';

    if (nextIncidentStatus) {
      const incUpdate: Record<string, unknown> = {
        status: nextIncidentStatus,
        acknowledgedByHospitalId: params.hospitalId,
        acknowledgedByHospitalName: clampString(
          params.hospitalName,
          BLUEPRINT_LIMITS.hospitalNameMax
        ),
        updatedAt: serverTimestamp(),
      };
      if (nextIncidentStatus === 'hospital_acknowledged') {
        incUpdate.acknowledgedAt = serverTimestamp();
      } else if (nextIncidentStatus === 'response_confirmed') {
        incUpdate.responseConfirmedAt = serverTimestamp();
      } else if (nextIncidentStatus === 'resolved') {
        incUpdate.resolvedAt = serverTimestamp();
      }
      batch.update(doc(db, 'incidents', params.incidentId), incUpdate);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, alertPath);
  }
}

const FALSE_ALARM_NOTICE =
  'FALSE ALARM – The rider has confirmed that they are safe. Please disregard the previous emergency notification.';

/**
 * Post-notification FALSE ALARM cancellation workflow.
 * Never deletes previously sent notifications or incident records; appends cancellation audit records.
 */
export async function cancelIncidentAsFalseAlarm(params: {
  incidentId: string;
  riderUid: string;
  riderName: string;
  contacts: EmergencyContact[];
  alertedHospitalNames: string[];
  reason?: string;
  isDemoRecord: boolean;
}): Promise<void> {
  const path = `incidents/${params.incidentId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'incidents', params.incidentId), {
      status: 'false_alarm' as IncidentStatus,
      notes: clampString(
        `[CANCELLED_FALSE_ALARM] ${params.reason || 'Rider confirmed safe.'}`,
        BLUEPRINT_LIMITS.notesMax
      ),
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const contact of params.contacts.slice(0, 5)) {
      const notifId = createDocId('notif_cancel');
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: params.riderUid,
        recipientType: 'family',
        recipientLabel: clampString(`${contact.name} (${contact.relationship})`, 120),
        incidentId: params.incidentId,
        channel: contact.notifySms ? 'sms_gateway_pending' : 'fcm_push_prepared',
        deliveryStatus: 'queued_fcm_pending',
        title: clampString(`FALSE ALARM — ${params.riderName} is safe`, BLUEPRINT_LIMITS.titleMax),
        body: clampString(FALSE_ALARM_NOTICE, BLUEPRINT_LIMITS.bodyMax),
        isDemoRecord: params.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const hospName of params.alertedHospitalNames.slice(0, 5)) {
      const hospCancelId = createDocId('notif_hcancel');
      batch.set(doc(db, 'notifications', hospCancelId), {
        recipientUid: params.riderUid,
        recipientType: 'hospital',
        recipientLabel: clampString(hospName, 120),
        incidentId: params.incidentId,
        channel: 'in_app',
        deliveryStatus: 'delivered_in_app',
        title: clampString(`FALSE ALARM — ${hospName}`, BLUEPRINT_LIMITS.titleMax),
        body: clampString(FALSE_ALARM_NOTICE, BLUEPRINT_LIMITS.bodyMax),
        isDemoRecord: params.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Declines a hospital alert and records reroute audit notification.
 * When executed by an Admin, also creates the new HospitalAlert doc on the next eligible hospital.
 */
export async function declineAndRerouteHospitalAlert(params: {
  alert: HospitalAlert;
  staffUid: string;
  isAdmin: boolean;
  nextHospital: Hospital | null;
  reason?: string;
}): Promise<{ reroutedHospitalName: string | null }> {
  const alertPath = `hospitalAlerts/${params.alert.id}`;
  try {
    const batch = writeBatch(db);
    const note = params.nextHospital
      ? `[DECLINED -> REROUTED to ${params.nextHospital.name}] ${params.reason || 'Capacity unavailable'}`
      : `[DECLINED] ${params.reason || 'Capacity unavailable — no backup hospital available'}`;

    batch.update(doc(db, 'hospitalAlerts', params.alert.id), {
      status: 'declined' as HospitalAlertStatus,
      acknowledgedByUid: params.staffUid,
      responderNotes: clampString(note, BLUEPRINT_LIMITS.notesMax),
      updatedAt: serverTimestamp(),
    });

    if (params.isAdmin && params.nextHospital) {
      const newAlertId = createDocId('alert_rr');
      const distanceKm = calculateDistanceKm(
        params.alert.lat,
        params.alert.lng,
        params.nextHospital.lat,
        params.nextHospital.lng
      );
      batch.set(doc(db, 'hospitalAlerts', newAlertId), {
        incidentId: params.alert.incidentId,
        hospitalId: params.nextHospital.id,
        hospitalName: clampString(params.nextHospital.name, BLUEPRINT_LIMITS.hospitalNameMax),
        riderId: params.alert.riderId,
        riderName: params.alert.riderName,
        riderBloodGroup: params.alert.riderBloodGroup || '',
        vehicleSummary: params.alert.vehicleSummary || '',
        triggerSource: params.alert.triggerSource,
        lat: params.alert.lat,
        lng: params.alert.lng,
        distanceKm,
        status: 'received' as HospitalAlertStatus,
        responderNotes: clampString(
          `REROUTED from ${params.alert.hospitalName}`,
          BLUEPRINT_LIMITS.notesMax
        ),
        isDemoRecord: params.alert.isDemoRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const rerouteNotifId = createDocId('notif_rr');
    batch.set(doc(db, 'notifications', rerouteNotifId), {
      recipientUid: params.alert.riderId,
      recipientType: 'hospital',
      recipientLabel: clampString(
        params.nextHospital ? params.nextHospital.name : params.alert.hospitalName,
        120
      ),
      incidentId: params.alert.incidentId,
      channel: 'in_app',
      deliveryStatus: 'delivered_in_app',
      title: clampString(
        params.nextHospital
          ? `Alert Rerouted to ${params.nextHospital.name}`
          : `Alert Declined by ${params.alert.hospitalName}`,
        BLUEPRINT_LIMITS.titleMax
      ),
      body: clampString(note, BLUEPRINT_LIMITS.bodyMax),
      isDemoRecord: params.alert.isDemoRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { reroutedHospitalName: params.nextHospital?.name || null };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, alertPath);
  }
}

export function subscribeToRiderIncidents(
  riderUid: string,
  onData: (incidents: Incident[]) => void
): Unsubscribe {
  const path = 'incidents';
  const q = query(
    collection(db, 'incidents'),
    where('riderId', '==', riderUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Incident, 'id'>),
      }));
      onData(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToAllIncidents(
  onData: (incidents: Incident[]) => void
): Unsubscribe {
  const path = 'incidents';
  const q = query(collection(db, 'incidents'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Incident, 'id'>),
      }));
      onData(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToHospitalAlerts(
  hospitalId: string | null,
  isAdmin: boolean,
  onData: (alerts: HospitalAlert[]) => void
): Unsubscribe {
  const path = 'hospitalAlerts';
  const q = isAdmin && !hospitalId
    ? query(collection(db, 'hospitalAlerts'), limit(50))
    : query(
        collection(db, 'hospitalAlerts'),
        where('hospitalId', '==', hospitalId || '__none__'),
        limit(50)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<HospitalAlert, 'id'>),
      }));
      onData(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToNotifications(
  uid: string,
  isAdmin: boolean,
  onData: (notifications: NotificationRecord[]) => void
): Unsubscribe {
  const path = 'notifications';
  const q = isAdmin
    ? query(collection(db, 'notifications'), limit(50))
    : query(
        collection(db, 'notifications'),
        where('recipientUid', '==', uid),
        limit(50)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<NotificationRecord, 'id'>),
      }));
      onData(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}
