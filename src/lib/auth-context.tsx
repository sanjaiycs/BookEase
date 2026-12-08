import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';

export interface SessionUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string | null;
  role: 'SUPER_ADMIN' | 'BUSINESS_ADMIN' | 'CUSTOMER' | string;
  avatarUrl: string | null;
  timezone: string;
}

export interface UserBusinessMembership {
  businessId: number;
  slug: string;
  name: string;
  businessType: string;
  status: string;
  onboardingCompleted: boolean;
  memberRole: string;
}

interface AuthContextValue {
  user: SessionUser | null;
  businesses: UserBusinessMembership[];
  activeBusinessId: number | null;
  setActiveBusinessId: (id: number) => void;
  loading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<SessionUser>;
  registerWithEmail: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role: 'CUSTOMER' | 'BUSINESS_ADMIN';
  }) => Promise<SessionUser>;
  loginWithGoogle: () => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [businesses, setBusinesses] = useState<UserBusinessMembership[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Store token strictly in memory (never localStorage or sessionStorage)
  const tokenRef = useRef<string | null>(null);
  const activeBizRef = useRef<number | null>(null);

  const setActiveBusinessId = useCallback((id: number) => {
    activeBizRef.current = id;
    setActiveBusinessIdState(id);
  }, []);

  const syncSessionFromServer = useCallback(async (token: string) => {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error('Failed to load session');
    }
    const data = await res.json();
    setUser(data.user);
    setBusinesses(data.businesses || []);
    if (data.businesses?.length > 0 && !activeBizRef.current) {
      activeBizRef.current = data.businesses[0].businessId;
      setActiveBusinessIdState(data.businesses[0].businessId);
    }
    return data.user as SessionUser;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          tokenRef.current = idToken;
          await syncSessionFromServer(idToken);
        } catch {
          tokenRef.current = null;
          setUser(null);
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, [syncSessionFromServer]);

  const apiFetch = useCallback(async <T = any,>(url: string, options: RequestInit = {}): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }

    // Refresh Firebase ID token if signed in via Firebase
    if (auth.currentUser && (!tokenRef.current || !tokenRef.current.startsWith('be.'))) {
      tokenRef.current = await auth.currentUser.getIdToken();
    }
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    if (activeBizRef.current) {
      headers.set('x-business-id', String(activeBizRef.current));
    }

    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { error: text || 'Unexpected server response' };
    }
    if (!res.ok) {
      throw new Error(json.error || `Request failed (${res.status})`);
    }
    return json as T;
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Sign-in failed');
    }
    tokenRef.current = data.token;
    setUser(data.user);
    setBusinesses(data.businesses || []);
    if (data.businesses?.length > 0) {
      activeBizRef.current = data.businesses[0].businessId;
      setActiveBusinessIdState(data.businesses[0].businessId);
    } else {
      activeBizRef.current = null;
      setActiveBusinessIdState(null);
    }
    return data.user as SessionUser;
  }, []);

  const registerWithEmail = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      role: 'CUSTOMER' | 'BUSINESS_ADMIN';
    }) => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Registration failed');
      }
      tokenRef.current = data.token;
      setUser(data.user);
      setBusinesses(data.businesses || []);
      activeBizRef.current = null;
      setActiveBusinessIdState(null);
      return data.user as SessionUser;
    },
    []
  );

  const loginWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    tokenRef.current = idToken;
    return await syncSessionFromServer(idToken);
  }, [syncSessionFromServer]);

  const logout = useCallback(async () => {
    tokenRef.current = null;
    activeBizRef.current = null;
    setUser(null);
    setBusinesses([]);
    setActiveBusinessIdState(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    if (tokenRef.current) {
      await syncSessionFromServer(tokenRef.current);
    }
  }, [syncSessionFromServer]);

  return (
    <AuthContext.Provider
      value={{
        user,
        businesses,
        activeBusinessId,
        setActiveBusinessId,
        loading,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        logout,
        refreshSession,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
