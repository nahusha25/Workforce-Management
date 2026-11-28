import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { callMethod, setCsrfToken } from '@/lib/api';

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

  const fetchUser = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/method/workforce_management.api.master_data.get_current_user_context', {
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.message && json.message.user !== 'Guest') {
          setUser(json.message);
        } else {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const loginWithEmail = async (email, password) => {
    const data = await callMethod('workforce_management.api.auth.login_with_email', {
      email,
      password,
    });
    if (data?.csrf_token) {
      setCsrfToken(data.csrf_token);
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
    const data = await callMethod('workforce_management.api.auth.verify_mobile_otp', {
      mobile_number,
      otp,
    });
    if (data?.csrf_token) {
      setCsrfToken(data.csrf_token);
    }
    setUser(data);
    return data;
  };

  const logout = async () => {
    try {
      await callMethod('workforce_management.api.auth.logout');
    } catch {
      // ignore logout error
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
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
