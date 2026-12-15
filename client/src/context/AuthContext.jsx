import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import socket from '../services/socket';
import { clearSupabaseSession, syncSupabaseSession } from '../services/supabaseClient';

const AuthContext = createContext(null);

function readStoredSupabaseSession() {
  try {
    const raw = localStorage.getItem('supabaseSession');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Provides authentication state (user, token, loading) and auth actions
 * (login, register, logout) across SmartQueue.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [supabaseSession, setSupabaseSession] = useState(readStoredSupabaseSession);
  const [supabaseConfig, setSupabaseConfig] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));

  // Verify stored JWT on initial load by fetching /api/auth/me
  useEffect(() => {
    const verifySession = async () => {
      const storedToken = localStorage.getItem('token');
      if (!storedToken) {
        setLoading(false);
        return;
      }

      try {
        const { data } = await api.get('/auth/me');
        setUser(data.user);
        setToken(storedToken);
        if (data.supabaseConfig?.url) {
          setSupabaseConfig(data.supabaseConfig);
        }
        if (data.supabaseSession?.access_token) {
          localStorage.setItem('supabaseSession', JSON.stringify(data.supabaseSession));
          setSupabaseSession(data.supabaseSession);
          await syncSupabaseSession(data.supabaseSession, data.supabaseConfig);
        }
      } catch {
        localStorage.removeItem('token');
        localStorage.removeItem('supabaseSession');
        setToken(null);
        setSupabaseSession(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    verifySession();
  }, []);

  /**
   * Sign in an existing user via POST /api/auth/login.
   * When `expectedRole` is provided, rejects mismatched roles and clears auth state.
   */
  const login = async (credentials, expectedRole) => {
    const { data } = await api.post('/auth/login', credentials);

    if (expectedRole && data.user?.role !== expectedRole) {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
      if (socket.connected) {
        socket.disconnect();
      }
      const message =
        expectedRole === 'doctor'
          ? 'This account is not a doctor account'
          : 'This portal is for patients. Please use the doctor login link below.';
      const roleError = new Error(message);
      roleError.response = { data: { message } };
      throw roleError;
    }

    localStorage.setItem('token', data.token);
    if (data.supabaseConfig?.url) {
      setSupabaseConfig(data.supabaseConfig);
    }
    if (data.supabaseSession?.access_token) {
      localStorage.setItem('supabaseSession', JSON.stringify(data.supabaseSession));
      setSupabaseSession(data.supabaseSession);
      await syncSupabaseSession(data.supabaseSession, data.supabaseConfig);
    }
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  /**
   * Register a new patient or doctor via POST /api/auth/register.
   */
  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('token', data.token);
    if (data.supabaseConfig?.url) {
      setSupabaseConfig(data.supabaseConfig);
    }
    if (data.supabaseSession?.access_token) {
      localStorage.setItem('supabaseSession', JSON.stringify(data.supabaseSession));
      setSupabaseSession(data.supabaseSession);
      await syncSupabaseSession(data.supabaseSession, data.supabaseConfig);
    }
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  /**
   * Clear JWT and reset auth state.
   */
  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('supabaseSession');
    setToken(null);
    setSupabaseSession(null);
    setUser(null);
    clearSupabaseSession();
    if (socket.connected) {
      socket.disconnect();
    }
  };

  const value = {
    user,
    token,
    supabaseSession,
    supabaseConfig,
    loading,
    isAuthenticated: Boolean(user && token),
    setUser,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to access authentication state and helpers.
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
