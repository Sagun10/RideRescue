/**
 * Synchronized validation constraints matching firebase-blueprint.json and firestore.rules.
 */

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  idMaxLength: 128,
  displayNameMin: 1,
  displayNameMax: 100,
  emailMin: 3,
  emailMax: 150,
  phoneMin: 5,
  phoneMax: 30,
  bloodGroupMax: 10,
  medicalNotesMax: 500,
  deviceIdMax: 64,
  vehicleMakeModelMax: 80,
  vehicleRegMax: 32,
  vehicleColorMax: 32,
  relationshipMin: 1,
  relationshipMax: 50,
  hospitalNameMin: 2,
  hospitalNameMax: 150,
  hospitalCodeMin: 2,
  hospitalCodeMax: 32,
  hospitalAddressMin: 5,
  hospitalAddressMax: 250,
  departmentMin: 2,
  departmentMax: 80,
  notesMax: 500,
  titleMax: 150,
  bodyMax: 500,
} as const;

export const BLOOD_GROUP_OPTIONS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function validateRiderProfileForm(input: {
  displayName: string;
  phone: string;
  bloodGroup: string;
  medicalNotes: string;
  deviceId: string;
  makeModel: string;
  registrationNumber: string;
  color: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const name = input.displayName.trim();
  if (name.length < BLUEPRINT_LIMITS.displayNameMin || name.length > BLUEPRINT_LIMITS.displayNameMax) {
    errors.displayName = `Full name must be between 1 and ${BLUEPRINT_LIMITS.displayNameMax} characters.`;
  }

  const phone = input.phone.trim();
  if (phone.length > 0 && (phone.length < BLUEPRINT_LIMITS.phoneMin || phone.length > BLUEPRINT_LIMITS.phoneMax || !/^[+\d\s()-]+$/.test(phone))) {
    errors.phone = 'Enter a valid phone number (5–30 digits/symbols).';
  }

  if (input.bloodGroup.trim().length > BLUEPRINT_LIMITS.bloodGroupMax) {
    errors.bloodGroup = 'Blood group exceeds maximum length.';
  }

  if (input.medicalNotes.trim().length > BLUEPRINT_LIMITS.medicalNotesMax) {
    errors.medicalNotes = `Medical notes must be at most ${BLUEPRINT_LIMITS.medicalNotesMax} characters.`;
  }

  const deviceId = input.deviceId.trim();
  if (deviceId.length > 0 && (deviceId.length > BLUEPRINT_LIMITS.deviceIdMax || !BLUEPRINT_LIMITS.idPattern.test(deviceId))) {
    errors.deviceId = 'Device ID may only contain letters, numbers, hyphens, and underscores.';
  }

  if (input.makeModel.trim().length > BLUEPRINT_LIMITS.vehicleMakeModelMax) {
    errors.makeModel = `Vehicle model must be at most ${BLUEPRINT_LIMITS.vehicleMakeModelMax} characters.`;
  }

  if (input.registrationNumber.trim().length > BLUEPRINT_LIMITS.vehicleRegMax) {
    errors.registrationNumber = `Registration number must be at most ${BLUEPRINT_LIMITS.vehicleRegMax} characters.`;
  }

  if (input.color.trim().length > BLUEPRINT_LIMITS.vehicleColorMax) {
    errors.color = `Vehicle color must be at most ${BLUEPRINT_LIMITS.vehicleColorMax} characters.`;
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateEmergencyContactForm(input: {
  name: string;
  relationship: string;
  phone: string;
  priority: number;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  if (name.length < 1 || name.length > BLUEPRINT_LIMITS.displayNameMax) {
    errors.name = 'Contact name is required (max 100 characters).';
  }

  const rel = input.relationship.trim();
  if (rel.length < BLUEPRINT_LIMITS.relationshipMin || rel.length > BLUEPRINT_LIMITS.relationshipMax) {
    errors.relationship = 'Relationship is required (max 50 characters).';
  }

  const phone = input.phone.trim();
  if (phone.length < BLUEPRINT_LIMITS.phoneMin || phone.length > BLUEPRINT_LIMITS.phoneMax || !/^[+\d\s()-]+$/.test(phone)) {
    errors.phone = 'Valid phone number (5–30 chars) is required for emergency alerts.';
  }

  if (!Number.isFinite(input.priority) || input.priority < 1 || input.priority > 5) {
    errors.priority = 'Priority must be between 1 and 5.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateHospitalForm(input: {
  name: string;
  code: string;
  address: string;
  phone: string;
  emergencyDeskPhone: string;
  lat: string;
  lng: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (input.name.trim().length < BLUEPRINT_LIMITS.hospitalNameMin || input.name.trim().length > BLUEPRINT_LIMITS.hospitalNameMax) {
    errors.name = 'Hospital name must be 2–150 characters.';
  }
  if (input.code.trim().length < BLUEPRINT_LIMITS.hospitalCodeMin || input.code.trim().length > BLUEPRINT_LIMITS.hospitalCodeMax) {
    errors.code = 'Hospital code must be 2–32 characters.';
  }
  if (input.address.trim().length < BLUEPRINT_LIMITS.hospitalAddressMin || input.address.trim().length > BLUEPRINT_LIMITS.hospitalAddressMax) {
    errors.address = 'Address must be 5–250 characters.';
  }
  if (input.phone.trim().length < BLUEPRINT_LIMITS.phoneMin || input.phone.trim().length > BLUEPRINT_LIMITS.phoneMax) {
    errors.phone = 'Primary phone must be 5–30 characters.';
  }
  if (input.emergencyDeskPhone.trim().length < BLUEPRINT_LIMITS.phoneMin || input.emergencyDeskPhone.trim().length > BLUEPRINT_LIMITS.phoneMax) {
    errors.emergencyDeskPhone = 'Emergency desk phone must be 5–30 characters.';
  }
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.lat = 'Latitude must be between -90 and 90.';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.lng = 'Longitude must be between -180 and 180.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
