import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  signInWithGooglePopup,
  signOutUser,
} from '../services/firebase';
import {
  ensureUserProfile,
  fetchHospitalStaffRecord,
} from '../services/firestoreDataService';
import type { HospitalStaff, UserProfile } from '../types/models';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userProfile: UserProfile | null;
  hospitalStaff: HospitalStaff | null;
  isAdmin: boolean;
  isDemoMode: boolean;
  authError: string | null;
  setDemoMode: (enabled: boolean) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [hospitalStaff, setHospitalStaff] = useState<HospitalStaff | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      (user.email === BOOTSTRAPPED_ADMIN_EMAIL || userProfile?.role === 'admin')
  );

  const loadProfileAndStaff = useCallback(async (firebaseUser: User) => {
    try {
      const adminMatch =
        firebaseUser.emailVerified &&
        firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

      const profile = await ensureUserProfile({
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || 'RideRescue Rider',
        email: firebaseUser.email || '',
        isAdmin: adminMatch,
      });
      setUserProfile(profile);

      const staff = await fetchHospitalStaffRecord(firebaseUser.uid).catch(() => null);
      setHospitalStaff(staff);
      setAuthError(null);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to load user profile from Firestore.'
      );
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setIsDemoMode(false);
        await loadProfileAndStaff(firebaseUser);
      } else {
        setUserProfile(null);
        setHospitalStaff(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadProfileAndStaff]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutUser();
      setUserProfile(null);
      setHospitalStaff(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadProfileAndStaff(user);
    }
  }, [user, loadProfileAndStaff]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        userProfile,
        hospitalStaff,
        isAdmin,
        isDemoMode,
        authError,
        setDemoMode: setIsDemoMode,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
