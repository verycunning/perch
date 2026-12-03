import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '../../shared/types.ts';
import { api, DEFAULT_CENTER, getPosition } from './api';

// ------------------------------------------------------------------- auth ---

interface AuthState {
  user: User | null;
  loading: boolean;
  setUser: (u: User | null) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthState>({
  user: null, loading: true, setUser: () => {}, refresh: async () => {}, signOut: async () => {},
});

export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ user: User | null }>('/auth/me');
      setUser(r.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  return <AuthCtx.Provider value={{ user, loading, setUser, refresh, signOut }}>{children}</AuthCtx.Provider>;
}

// --------------------------------------------------------------- location ---

export interface Place { lat: number; lng: number; label: string }

interface LocState {
  place: Place;
  setPlace: (p: Place) => void;
  locate: () => Promise<void>;
  locating: boolean;
  denied: boolean;
}

const DEFAULT_PLACE: Place = { ...DEFAULT_CENTER, label: 'Bloomsbury, London' };

const LocCtx = createContext<LocState>({
  place: DEFAULT_PLACE, setPlace: () => {}, locate: async () => {}, locating: false, denied: false,
});

export const useLocation = () => useContext(LocCtx);

const STORE = 'perch.place.v1';

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [place, setPlaceState] = useState<Place>(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) return JSON.parse(raw) as Place;
    } catch { /* ignore */ }
    return DEFAULT_PLACE;
  });
  const [locating, setLocating] = useState(false);
  const [denied, setDenied] = useState(false);

  const setPlace = useCallback((p: Place) => {
    setPlaceState(p);
    try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* ignore */ }
  }, []);

  const locate = useCallback(async () => {
    setLocating(true);
    try {
      const pos = await getPosition();
      setPlace({ ...pos, label: 'Near you' });
      setDenied(false);
    } catch {
      setDenied(true);
      throw new Error('Location unavailable');
    } finally {
      setLocating(false);
    }
  }, [setPlace]);

  return (
    <LocCtx.Provider value={{ place, setPlace, locate, locating, denied }}>{children}</LocCtx.Provider>
  );
}
