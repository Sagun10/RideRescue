/**
 * RideRescue Firestore Security Rules Verification Suite (Phase 0 TDD)
 * Evaluates the "Dirty Dozen" adversarial payloads against firestore.rules.
 * Intended to run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`).
 */

export interface SecurityTestCase {
  id: string;
  description: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    description: 'Unauthenticated read on /users/{uid} must fail',
    collectionPath: 'users/rider_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Cross-user PII read on /users/rider_2 by rider_1 must fail',
    collectionPath: 'users/rider_2',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Self-escalation to admin role on /users/{uid} create must fail',
    collectionPath: 'users/rider_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Shadow field injection (isVerified: true) on user profile update must fail',
    collectionPath: 'users/rider_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Self-escalation to hospital role on user profile update must fail',
    collectionPath: 'users/rider_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Orphan emergency contact creation under another user must fail',
    collectionPath: 'users/rider_2/emergencyContacts/c_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Unverified email user write to /incidents must fail',
    collectionPath: 'incidents/inc_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Spoofed incident riderId != request.auth.uid must fail',
    collectionPath: 'incidents/inc_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Forged client timestamp createdAt != request.time must fail',
    collectionPath: 'incidents/inc_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Mutation of terminal-state resolved incident by non-admin must fail',
    collectionPath: 'incidents/inc_resolved',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Unauthorized hospital alert acknowledgement by rider must fail',
    collectionPath: 'hospitalAlerts/alert_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Path ID poisoning with oversized or illegal characters must fail',
    collectionPath: 'incidents/invalid$id_poison',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];
