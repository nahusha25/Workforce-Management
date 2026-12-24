import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  SESSION_EXPIRED_EVENT,
  callMethod,
  clearAuthToken,
  getAuthToken,
  setAuthToken,
} from '@/lib/api';

const AuthContext = createContext(null);

export function getDefaultRoute(role) {
  switch (role) {
    case 'Field Employee':
      return '/field/attendance';
    case 'Supervisor':
      return '/supervisor/attendance';
    case 'Director':
    case 'Administrator':
    default:
      return '/admin';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');

  const fetchUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await callMethod('workforce_management.auth.wf_me');
      setConnectionError('');
      if (data?.authenticated && data.user && data.user !== 'Guest') {
        setUser(data);
      } else {
        clearAuthToken();
        setUser(null);
      }
    } catch (err) {
      // Only a rejected session signs the user out. Losing signal on site must not.
      if (err.status === 401) setUser(null);
      else setConnectionError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const loginWithEmail = async (email, password) => {
    const data = await callMethod('workforce_management.auth.wf_login', {
      usr: email,
      pwd: password,
    });
    if (data?.token) {
      setAuthToken(data.token);
    }
    setUser(data);
    return data;
  };

  const requestMobileOtp = async (mobile_number) => {
    return callMethod('workforce_management.api.auth.request_mobile_otp', {
      mobile_number,
    });
  };

  const verifyMobileOtp = async (mobile_number, otp) => {
    const data = await callMethod('workforce_management.auth.wf_verify_otp', {
      mobile_number,
      otp,
    });
    if (data?.token) {
      setAuthToken(data.token);
    }
    setUser(data);
    return data;
  };

  const logout = async () => {
    try {
      if (getAuthToken()) {
        await callMethod('workforce_management.auth.wf_logout');
      }
    } catch {
      // ignore logout error
    }
    clearAuthToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        connectionError,
        login: loginWithEmail,
        loginWithEmail,
        requestMobileOtp,
        verifyMobileOtp,
        logout,
        refreshUser: fetchUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
