"use client";

import * as React from "react";
import {
  ApiError,
  UNAUTHORIZED_EVENT,
  clearAuthToken,
  getAuthToken,
  getMe,
  login as apiLogin,
  setAuthToken,
  signup as apiSignup,
} from "@/lib/api";
import type {
  LoginRequest,
  SignupRequest,
  UserPublic,
  UserRole,
} from "@/types/skillproof";

interface AuthContextValue {
  user: UserPublic | null;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<UserPublic>;
  signup: (payload: SignupRequest) => Promise<UserPublic>;
  logout: () => void;
  defaultRouteForRole: (role: UserRole) => string;
}

const ROLE_DEFAULT_ROUTES: Record<UserRole, string> = {
  student: "/student",
  recruiter: "/recruiter",
  university: "/university",
};

export function defaultRouteForRole(role: UserRole): string {
  return ROLE_DEFAULT_ROUTES[role] ?? "/";
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserPublic | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const token = getAuthToken();
    if (!token) {
      queueMicrotask(() => {
        if (!active) return;
        setUser(null);
        setIsLoading(false);
      });
      return () => {
        active = false;
        controller.abort();
      };
    }

    getMe(controller.signal)
      .then((me) => {
        if (!active) return;
        setUser(me);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearAuthToken();
        }
        setUser(null);
        setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  React.useEffect(() => {
    const handleUnauthorized = () => {
      clearAuthToken();
      setUser(null);
      setIsLoading(false);
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, []);

  const login = React.useCallback(async (payload: LoginRequest) => {
    const res = await apiLogin(payload);
    setAuthToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = React.useCallback(async (payload: SignupRequest) => {
    const res = await apiSignup(payload);
    setAuthToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = React.useCallback(() => {
    clearAuthToken();
    setUser(null);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      login,
      signup,
      logout,
      defaultRouteForRole,
    }),
    [user, isLoading, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
