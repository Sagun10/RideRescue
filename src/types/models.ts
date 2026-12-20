export type UserRole = 'rider' | 'family' | 'hospital' | 'admin';
export type DashboardPortal = 'rider' | 'hospital' | 'admin';
export type MobileTab = 'home' | 'map' | 'activity' | 'profile';

export type VehicleType = 'motorcycle' | 'scooter' | 'ev_two_wheeler';

export interface VehicleInfo {
  makeModel: string;
  registrationNumber: string;
  color: string;
  vehicleType: VehicleType;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  smsFallbackEnabled: boolean;
  soundAlertsEnabled: boolean;
  countdownSeconds: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  role: UserRole;
  bloodGroup: string;
  medicalNotes: string;
  vehicle?: VehicleInfo;
  deviceId?: string;
  fcmTokenStatus: 'unconfigured' | 'permission_pending' | 'ready';
  notificationPreferences?: NotificationPreferences;
  isDemoRecord: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmergencyContact {
  id: string;
  ownerId: string;
  name: string;
  relationship: string;
  phone: string;
  notifySms: boolean;
  notifyPush: boolean;
  priority: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TraumaLevel = 'Level 1' | 'Level 2' | 'Level 3' | 'Emergency Clinic';
export type HospitalStatus = 'active' | 'pending_verification' | 'suspended';

export interface Hospital {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  emergencyDeskPhone: string;
  lat: number;
  lng: number;
  traumaLevel: TraumaLevel;
  status: HospitalStatus;
  placeId?: string;
  isDemoRecord: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HospitalStaffStatus = 'active' | 'pending' | 'revoked';

export interface HospitalStaff {
  uid: string;
  hospitalId: string;
  hospitalName: string;
  staffName: string;
  email: string;
  department: string;
  status: HospitalStaffStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type IncidentTriggerSource = 'manual_sos' | 'esp32_fall_sensor' | 'demo_simulation';
export type IncidentSeverity = 'critical' | 'high' | 'moderate';

/**
 * Firestore-persisted incident status (compatible with deployed firestore.rules).
 */
export type IncidentStatus =
  | 'active'
  | 'hospital_acknowledged'
  | 'response_confirmed'
  | 'resolved'
  | 'false_alarm';

/**
 * Rich safety workflow state displayed across the mobile app.
 */
export type SafetyWorkflowStatus =
  | 'PENDING_VERIFICATION'
  | 'MOTION_REVALIDATED_CANCELLED'
  | 'RIDER_CANCELLED_PENDING'
  | 'CONFIRMED_EMERGENCY'
  | 'HOSPITAL_ACKNOWLEDGED'
  | 'RESPONSE_CONFIRMED'
  | 'RESOLVED'
  | 'CANCELLED_FALSE_ALARM';

/**
 * Distinct hospital notification lifecycle states (never conflating SENT with response).
 */
export type HospitalNotificationState =
  | 'PENDING'
  | 'SENT'
  | 'DELIVERED'
  | 'ACKNOWLEDGED'
  | 'DECLINED'
  | 'REROUTED'
  | 'CANCELLED_FALSE_ALARM';

export interface SensorSnapshot {
  accelMagnitudeG: number;
  gyroPeakDps: number;
  impactVerified: boolean;
  hardwareConnected: boolean;
  tiltAngleDeg?: number;
  postImpactStillnessSec?: number;
  motionRevalidation?: 'pending' | 'stillness_confirmed' | 'movement_resumed' | 'anomaly_filtered';
}

export interface IncidentTimelineEvent {
  id: string;
  timestampIso: string;
  stage: string;
  actor: 'sensor' | 'rider' | 'system' | 'family' | 'hospital' | 'admin';
  message: string;
  idempotencyKey?: string;
}

export interface Incident {
  id: string;
  riderId: string;
  riderName: string;
  riderBloodGroup?: string;
  vehicleSummary?: string;
  triggerSource: IncidentTriggerSource;
  severity: IncidentSeverity;
  status: IncidentStatus;
  workflowStatus?: SafetyWorkflowStatus;
  idempotencyKey?: string;
  lat: number;
  lng: number;
  locationAccuracyMeters: number;
  deviceId?: string;
  sensorSnapshot?: SensorSnapshot;
  acknowledgedByHospitalId?: string;
  acknowledgedByHospitalName?: string;
  acknowledgedAt?: unknown;
  responseConfirmedAt?: unknown;
  resolvedAt?: unknown;
  cancelledAtIso?: string;
  cancelledSource?: 'rider_manual' | 'motion_revalidation' | 'admin';
  cancellationReason?: string;
  severeBypass?: boolean;
  notes?: string;
  timeline?: IncidentTimelineEvent[];
  isDemoRecord: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HospitalAlertStatus =
  | 'received'
  | 'acknowledged'
  | 'response_confirmed'
  | 'resolved'
  | 'declined';

export interface HospitalAlert {
  id: string;
  incidentId: string;
  hospitalId: string;
  hospitalName: string;
  riderId: string;
  riderName: string;
  riderBloodGroup?: string;
  vehicleSummary?: string;
  triggerSource: IncidentTriggerSource;
  lat: number;
  lng: number;
  distanceKm: number;
  status: HospitalAlertStatus;
  notificationState?: HospitalNotificationState;
  reroutedFromHospitalId?: string;
  reroutedToHospitalName?: string;
  responderNotes?: string;
  acknowledgedByUid?: string;
  acknowledgedAt?: unknown;
  responseConfirmedAt?: unknown;
  cancelledAtIso?: string;
  cancellationMessage?: string;
  isDemoRecord: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationChannel = 'in_app' | 'fcm_push_prepared' | 'sms_gateway_pending';
export type NotificationDeliveryStatus =
  | 'delivered_in_app'
  | 'queued_fcm_pending'
  | 'failed'
  | 'acknowledged';

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  recipientType: 'family' | 'hospital' | 'rider' | 'admin';
  recipientLabel: string;
  incidentId: string;
  channel: NotificationChannel;
  deliveryStatus: NotificationDeliveryStatus;
  title: string;
  body: string;
  isCancellation?: boolean;
  idempotencyKey?: string;
  isDemoRecord: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Esp32TelemetryPacket {
  deviceId: string;
  accelX: number;
  accelY: number;
  accelZ: number;
  accelMagnitudeG: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
  gyroPeakDps: number;
  tiltAngleDeg?: number;
  postImpactStillnessSec?: number;
  accidentVerified: boolean;
  lat: number | null;
  lng: number | null;
  timestampIso: string;
  isSimulatedTestPacket: boolean;
}

export type DeviceConnectionStatus =
  | 'disconnected'
  | 'pairing_serial'
  | 'pairing_ble'
  | 'connected_live'
  | 'awaiting_hardware';

export interface DeviceConnectionState {
  status: DeviceConnectionStatus;
  deviceId: string;
  transport: 'none' | 'web_serial' | 'web_bluetooth' | 'cloud_function_webhook';
  firmwareProtocolVersion: string;
  lastPacketAt: string | null;
  lastPacket: Esp32TelemetryPacket | null;
  error: string | null;
}

export type GpsAvailabilityStatus =
  | 'idle'
  | 'acquiring'
  | 'available'
  | 'permission_denied'
  | 'unavailable'
  | 'error';

export interface LocationState {
  status: GpsAvailabilityStatus;
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  timestampIso: string | null;
  error: string | null;
}

export interface NearbyHospitalPlace {
  placeId: string;
  name: string;
  address: string;
  phone: string | null;
  lat: number;
  lng: number;
  distanceKm: number;
  businessStatus?: string;
  googleMapsUri?: string;
  source: 'google_places' | 'registered_firestore';
  registeredHospitalId?: string;
  traumaLevel?: TraumaLevel;
  isDemoRecord?: boolean;
}

export interface IntegrationCapabilityStatus {
  name: string;
  status: 'active' | 'prepared_config_required';
  detail: string;
}

export interface AccidentVerificationEvaluation {
  outcome: 'normal' | 'anomaly_filtered' | 'duplicate_suppressed' | 'potential_accident' | 'severe_bypass';
  confidenceScore: number; // 0..100
  factorsTriggered: string[];
  recommendedCountdownSec: number;
  bypassCountdown: boolean;
  summary: string;
}

export interface OfflineQueuedAction {
  id: string;
  idempotencyKey: string;
  type: 'create_incident' | 'cancel_false_alarm';
  createdAtIso: string;
  payload: Record<string, unknown>;
}

export interface VerificationScenarioResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}
