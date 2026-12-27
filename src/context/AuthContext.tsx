import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, extractFriendlyError, googleProvider } from '../lib/firebase';
import {
  createOrganizationWorkspace,
  ensureUserProfile,
  fetchOrganization,
  fetchUserMemberships,
} from '../services/firestoreService';
import type {
  DateFormatOption,
  Membership,
  Organization,
  SupportedCurrency,
} from '../types/domain';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  org: Organization | null;
  membership: Membership | null;
  memberships: Membership[];
  orgLoading: boolean;
  orgError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (params: {
    name: string;
    email: string;
    password: string;
    orgName: string;
    country: string;
    state: string;
    currency: SupportedCurrency;
    timeZone: string;
    dateFormat: DateFormatOption;
  }) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshUserAndOrg: () => Promise<void>;
  createOrg: (params: {
    orgName: string;
    trade: string;
    businessEmail?: string;
    phone?: string;
    country: string;
    state: string;
    city: string;
    currency: SupportedCurrency;
    timeZone: string;
    dateFormat: DateFormatOption;
    taxLabel?: string;
    defaultTaxRate?: number;
  }) => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [org, setOrg] = useState<Organization | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);
  const authInitUidRef = useRef<string | null>(null);
  const signInInProgressRef = useRef(false);

  const loadWorkspace = useCallback(async (firebaseUser: User, preferredOrgId?: string) => {
    setOrgLoading(true);
    setOrgError(null);
    try {
      const list = await fetchUserMemberships(firebaseUser.uid);
      setMemberships(list);
      const active = list.filter((m) => m.status === 'Active');
      const selected =
        (preferredOrgId ? active.find((m) => m.orgId === preferredOrgId) : undefined) ||
        active[0] ||
        null;
      setMembership(selected);
      if (selected) {
        const fetchedOrg = await fetchOrganization(selected.orgId);
        setOrg(fetchedOrg);
      } else {
        setOrg(null);
      }
    } catch (err) {
      setOrgError(extractFriendlyError(err));
      setOrg(null);
      setMembership(null);
    } finally {
      setOrgLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        // Avoid racing with signInWithGoogle / signInEmail while profile initialization runs
        if (signInInProgressRef.current || authInitUidRef.current === nextUser.uid) {
          return;
        }
        await loadWorkspace(nextUser);
      } else {
        setOrg(null);
        setMembership(null);
        setMemberships([]);
        setOrgError(null);
      }
    });
    return unsub;
  }, [loadWorkspace]);

  const signInWithGoogle = useCallback(async () => {
    signInInProgressRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      authInitUidRef.current = cred.user.uid;
      if (cred.user.emailVerified) {
        await cred.user.getIdToken(false);
        await ensureUserProfile({
          uid: cred.user.uid,
          email: cred.user.email || '',
          displayName: cred.user.displayName || 'User',
        });
      }
      await loadWorkspace(cred.user);
    } finally {
      authInitUidRef.current = null;
      signInInProgressRef.current = false;
    }
  }, [loadWorkspace]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      signInInProgressRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        authInitUidRef.current = cred.user.uid;
        if (cred.user.emailVerified) {
          await cred.user.getIdToken(false);
          await ensureUserProfile({
            uid: cred.user.uid,
            email: cred.user.email || email,
            displayName: cred.user.displayName || email.split('@')[0],
          });
        }
        await loadWorkspace(cred.user);
      } finally {
        authInitUidRef.current = null;
        signInInProgressRef.current = false;
      }
    },
    [loadWorkspace]
  );

  const registerEmail = useCallback(
    async (params: {
      name: string;
      email: string;
      password: string;
      orgName: string;
      country: string;
      state: string;
      currency: SupportedCurrency;
      timeZone: string;
      dateFormat: DateFormatOption;
    }) => {
      const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
      await updateProfile(cred.user, { displayName: params.name.trim() });
      await sendEmailVerification(cred.user);
      // Store intended org setup temporarily in sessionStorage until email is verified
      try {
        sessionStorage.setItem(
          'sp_pending_org',
          JSON.stringify({
            orgName: params.orgName,
            trade: 'HVAC',
            country: params.country,
            state: params.state,
            currency: params.currency,
            timeZone: params.timeZone,
            dateFormat: params.dateFormat,
          })
        );
      } catch {
        // ignore storage errors
      }
      setUser(cred.user);
    },
    []
  );

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) throw new Error('No signed-in user.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshUserAndOrg = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    // Force a fresh ID token so Firestore rules see the updated email_verified claim immediately
    await refreshed.getIdToken(true);
    setUser(refreshed);
    if (refreshed.emailVerified) {
      await ensureUserProfile({
        uid: refreshed.uid,
        email: refreshed.email || '',
        displayName: refreshed.displayName || refreshed.email?.split('@')[0] || 'User',
      });
    }
    await loadWorkspace(refreshed, org?.id);
  }, [loadWorkspace, org?.id]);

  const createOrg = useCallback(
    async (params: {
      orgName: string;
      trade: string;
      businessEmail?: string;
      phone?: string;
      country: string;
      state: string;
      city: string;
      currency: SupportedCurrency;
      timeZone: string;
      dateFormat: DateFormatOption;
      taxLabel?: string;
      defaultTaxRate?: number;
    }) => {
      if (!auth.currentUser) throw new Error('Please sign in first.');
      if (!auth.currentUser.emailVerified) {
        throw new Error('Please verify your email address before creating an organization workspace.');
      }
      await auth.currentUser.getIdToken(false);
      const created = await createOrganizationWorkspace({
        uid: auth.currentUser.uid,
        email: auth.currentUser.email || '',
        displayName: auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Owner',
        ...params,
      });
      setOrg(created.org);
      setMembership(created.membership);
      setMemberships((prev) => [
        created.membership,
        ...prev.filter((m) => m.id !== created.membership.id),
      ]);
      try {
        sessionStorage.removeItem('sp_pending_org');
      } catch {
        // ignore
      }
    },
    []
  );

  const switchOrg = useCallback(
    async (orgId: string) => {
      if (!auth.currentUser) return;
      await loadWorkspace(auth.currentUser, orgId);
    },
    [loadWorkspace]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        org,
        membership,
        memberships,
        orgLoading,
        orgError,
        signInWithGoogle,
        signInEmail,
        registerEmail,
        sendResetEmail,
        resendVerification,
        refreshUserAndOrg,
        createOrg,
        switchOrg,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
