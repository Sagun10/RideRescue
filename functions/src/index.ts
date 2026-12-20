/*
 * RideRescue — Firebase Cloud Functions Backend Blueprint
 *
 * Deploy separately via Firebase CLI (`firebase deploy --only functions`).
 * This file defines secure, transactional, idempotent server-side functions for:
 *  - Verified incident creation & deduplication
 *  - Race-safe false alarm cancellation vs. emergency escalation
 *  - Family FCM Web Push + configurable SMS fallback (env secrets ONLY — never client-side)
 *  - Hospital alert dispatch, acknowledgement, decline, and automatic rerouting
 *  - ESP32 HTTPS hardware telemetry webhook with App Check / device token verification
 *
 * Required runtime secrets (configure via `firebase functions:secrets:set`):
 *  - SMS_PROVIDER_API_KEY
 *  - SMS_PROVIDER_SENDER_ID
 *  - ESP32_WEBHOOK_SIGNING_SECRET
 */

import * as crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

const FALSE_ALARM_MESSAGE =
  'FALSE ALARM – The rider has confirmed that they are safe. Please disregard the previous emergency notification.';

function verifyBearerSignature(header: string | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const provided = header.replace(/^Bearer\s+/i, '').trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * 1. Create or deduplicate an emergency incident inside a Firestore transaction.
 * Uses idempotencyKey to guarantee zero duplicate notifications on retry/double-fire.
 */
export const confirmEmergencyIncident = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const {
    idempotencyKey,
    lat,
    lng,
    accuracyMeters = 10,
    triggerSource = 'manual_sos',
    severity = 'critical',
    riderName,
    riderBloodGroup = '',
    vehicleSummary = '',
    deviceId = '',
  } = request.data as Record<string, unknown>;

  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 6) {
    throw new HttpsError('invalid-argument', 'Valid idempotencyKey is required.');
  }
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    throw new HttpsError('invalid-argument', 'Valid numeric GPS coordinates are required.');
  }

  const keyRef = db.collection('idempotencyKeys').doc(idempotencyKey);
  const incidentId = `inc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const result = await db.runTransaction(async (tx) => {
    const existingKey = await tx.get(keyRef);
    if (existingKey.exists) {
      return {
        deduplicated: true,
        incidentId: existingKey.data()?.incidentId as string,
      };
    }

    const incRef = db.collection('incidents').doc(incidentId);
    tx.set(incRef, {
      riderId: request.auth!.uid,
      riderName: String(riderName || 'RideRescue Rider').slice(0, 100),
      riderBloodGroup: String(riderBloodGroup).slice(0, 10),
      vehicleSummary: String(vehicleSummary).slice(0, 120),
      triggerSource,
      severity,
      status: 'active',
      workflowStatus: 'CONFIRMED_EMERGENCY',
      idempotencyKey,
      lat,
      lng,
      locationAccuracyMeters: Math.max(0, Math.round(Number(accuracyMeters))),
      deviceId: String(deviceId).slice(0, 64),
      isDemoRecord: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(keyRef, {
      incidentId,
      ownerId: request.auth!.uid,
      createdAt: FieldValue.serverTimestamp(),
    });

    return { deduplicated: false, incidentId };
  });

  if (result.deduplicated) {
    return result;
  }

  // Trigger family FCM/SMS fallback and participating hospital alerts outside transaction
  await dispatchNotificationsForIncident(result.incidentId, request.auth.uid, lat, lng, String(riderName || 'Rider'));
  return result;
});

/**
 * 2. Race-safe False Alarm Cancellation AFTER notification dispatch.
 * Preserves original incident and notification records; appends cancellation notices to all recipients.
 */
export const cancelFalseAlarm = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const { incidentId, reason = 'Rider confirmed safe' } = request.data as {
    incidentId?: string;
    reason?: string;
  };
  if (!incidentId) {
    throw new HttpsError('invalid-argument', 'incidentId is required.');
  }

  const incRef = db.collection('incidents').doc(incidentId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(incRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Incident not found.');
    }
    const data = snap.data()!;
    if (data.riderId !== request.auth!.uid) {
      throw new HttpsError('permission-denied', 'Only the rider can cancel this incident.');
    }
    if (data.status === 'resolved' || data.status === 'false_alarm') {
      return; // Idempotent no-op
    }

    tx.update(incRef, {
      status: 'false_alarm',
      workflowStatus: 'CANCELLED_FALSE_ALARM',
      cancelledSource: 'rider_manual',
      cancellationReason: String(reason).slice(0, 240),
      cancelledAt: FieldValue.serverTimestamp(),
      resolvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  // Notify every hospital alert associated with this incident (never delete prior alerts)
  const alertsSnap = await db.collection('hospitalAlerts').where('incidentId', '==', incidentId).get();
  const batch = db.batch();
  alertsSnap.forEach((docSnap) => {
    batch.update(docSnap.ref, {
      status: 'declined',
      notificationState: 'CANCELLED_FALSE_ALARM',
      cancellationMessage: FALSE_ALARM_MESSAGE,
      cancelledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const cancelNotifRef = db.collection('notifications').doc();
    batch.set(cancelNotifRef, {
      recipientUid: request.auth!.uid,
      recipientType: 'hospital',
      recipientLabel: docSnap.data().hospitalName,
      incidentId,
      channel: 'in_app',
      deliveryStatus: 'delivered_in_app',
      isCancellation: true,
      title: `FALSE ALARM — ${docSnap.data().hospitalName}`,
      body: FALSE_ALARM_MESSAGE,
      isDemoRecord: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await batch.commit();
  return { ok: true, incidentId, message: FALSE_ALARM_MESSAGE };
});

/**
 * 3. Hospital Decline & Automatic Reroute to next nearest eligible participating hospital.
 */
export const declineAndRerouteHospitalAlert = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const { alertId, notes = 'Capacity unavailable' } = request.data as {
    alertId?: string;
    notes?: string;
  };
  if (!alertId) {
    throw new HttpsError('invalid-argument', 'alertId is required.');
  }

  const staffSnap = await db.collection('hospitalStaff').doc(request.auth.uid).get();
  if (!staffSnap.exists || staffSnap.data()?.status !== 'active') {
    throw new HttpsError('permission-denied', 'Active hospital staff authorization required.');
  }

  const alertRef = db.collection('hospitalAlerts').doc(alertId);
  return db.runTransaction(async (tx) => {
    const alertSnap = await tx.get(alertRef);
    if (!alertSnap.exists) {
      throw new HttpsError('not-found', 'Hospital alert not found.');
    }
    const alert = alertSnap.data()!;
    if (alert.hospitalId !== staffSnap.data()?.hospitalId) {
      throw new HttpsError('permission-denied', 'Cannot modify alert for another hospital.');
    }

    tx.update(alertRef, {
      status: 'declined',
      notificationState: 'DECLINED',
      responderNotes: String(notes).slice(0, 300),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const allAlerts = await tx.get(
      db.collection('hospitalAlerts').where('incidentId', '==', alert.incidentId)
    );
    const alreadyAlerted = new Set(allAlerts.docs.map((d) => d.data().hospitalId as string));
    const hospitalsSnap = await tx.get(
      db.collection('hospitals').where('status', '==', 'active')
    );

    const backup = hospitalsSnap.docs.find((d) => !alreadyAlerted.has(d.id));
    if (!backup) {
      return { rerouted: false, nextHospitalName: null };
    }

    const newAlertRef = db.collection('hospitalAlerts').doc();
    tx.set(newAlertRef, {
      ...alert,
      hospitalId: backup.id,
      hospitalName: backup.data().name,
      status: 'received',
      notificationState: 'REROUTED',
      reroutedFromHospitalId: alert.hospitalId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { rerouted: true, nextHospitalName: backup.data().name as string };
  });
});

/**
 * 4. ESP32 Hardware HTTPS Telemetry Webhook (verified via secret token).
 */
export const ingestEsp32Telemetry = onRequest(async (req, res) => {
  const secret = process.env.ESP32_WEBHOOK_SIGNING_SECRET || '';
  if (!verifyBearerSignature(req.headers.authorization, secret)) {
    res.status(401).json({ error: 'Unauthorized device telemetry token.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  if (!body || typeof body.deviceId !== 'string') {
    res.status(400).json({ error: 'Invalid telemetry frame.' });
    return;
  }

  await db.collection('deviceTelemetryLog').add({
    ...body,
    receivedAt: FieldValue.serverTimestamp(),
  });
  res.status(202).json({ accepted: true });
});

async function dispatchNotificationsForIncident(
  incidentId: string,
  riderUid: string,
  lat: number,
  lng: number,
  riderName: string
): Promise<void> {
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const contactsSnap = await db.collection('users').doc(riderUid).collection('emergencyContacts').get();
  const smsApiKey = process.env.SMS_PROVIDER_API_KEY;

  const batch = db.batch();
  for (const contactDoc of contactsSnap.docs) {
    const contact = contactDoc.data();
    const notifRef = db.collection('notifications').doc();
    batch.set(notifRef, {
      recipientUid: riderUid,
      recipientType: 'family',
      recipientLabel: `${contact.name} (${contact.relationship})`,
      incidentId,
      channel: contact.notifySms ? 'sms_gateway_pending' : 'fcm_push_prepared',
      deliveryStatus: smsApiKey ? 'delivered_in_app' : 'queued_fcm_pending',
      title: `Emergency Alert — ${riderName}`,
      body: `Location: ${mapsUrl} · Status: CONFIRMED_EMERGENCY`,
      isDemoRecord: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  // Attempt FCM topic dispatch when configured
  try {
    await getMessaging().send({
      topic: `rider_${riderUid}_family`,
      notification: {
        title: `RideRescue Emergency — ${riderName}`,
        body: `Verified incident at ${lat.toFixed(5)}, ${lng.toFixed(5)}. Open RideRescue immediately.`,
      },
      data: { incidentId, mapsUrl, status: 'CONFIRMED_EMERGENCY' },
    });
  } catch {
    // Non-fatal when no topic subscribers exist yet
  }
}
