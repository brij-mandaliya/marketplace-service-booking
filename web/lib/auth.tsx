"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  ApiError,
  api,
  clearSession,
  cookieTransportHeaders,
  errorMessage,
  onSessionExpired,
  purgeLegacyTokens,
  refreshAccessToken,
  setAccessToken,
} from "@/lib/api";
import { hasSessionMarker, setSessionMarker } from "@/lib/session-marker";
import type { AuthResponse, Role, User } from "@/lib/types";

interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
  role: "CUSTOMER" | "VENDOR";
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  /** Retryable bootstrap error (network/5xx). The session is NOT cleared. */
  error: string | null;
  /** True after the user explicitly signed out in this tab or another tab. */
  signedOut: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const CHANNEL_NAME = "sb-auth";
type AuthMessage = { type: "login" } | { type: "logout" };

function openChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    return new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const broadcast = useCallback((message: AuthMessage) => {
    try {
      channelRef.current?.postMessage(message);
    } catch {
      // Closed channel: other tabs will notice on their next request.
    }
  }, []);

  const clearLocalState = useCallback(() => {
    clearSession();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  /**
   * Re-establish the session from the refresh cookie, then load /auth/me.
   * Only a 401 logs the user out; other failures keep current state.
   */
  const bootstrap = useCallback(async () => {
    // Anonymous visitors have no refresh cookie: skip the guaranteed-401
    // round trip (it would also eat into the endpoint's rate limit).
    if (!hasSessionMarker()) {
      setUser(null);
      setError(null);
      return;
    }
    const result = await refreshAccessToken(null);
    if (result.status === "unauthenticated") {
      setUser(null);
      setError(null);
      return;
    }
    if (result.status === "error") {
      setError(errorMessage(result.error, "Could not restore your session."));
      return;
    }
    try {
      const me = await api<User>("/auth/me");
      setUser(me);
      setError(null);
      setSignedOut(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearLocalState();
        setError(null);
      } else {
        setError(errorMessage(err, "Could not load your account."));
      }
    }
  }, [clearLocalState]);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      await bootstrap();
    } finally {
      setLoading(false);
    }
  }, [bootstrap]);

  // Initial bootstrap + legacy storage cleanup.
  useEffect(() => {
    purgeLegacyTokens();
    let active = true;
    (async () => {
      try {
        await bootstrap();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [bootstrap]);

  // API layer tells us the refresh cookie is gone.
  useEffect(
    () =>
      onSessionExpired(() => {
        clearLocalState();
      }),
    [clearLocalState],
  );

  // Cross-tab login/logout.
  useEffect(() => {
    const channel = openChannel();
    channelRef.current = channel;
    if (!channel) return;
    channel.onmessage = (event: MessageEvent<AuthMessage>) => {
      if (event.data?.type === "logout") {
        clearLocalState();
        setSignedOut(true);
      } else if (event.data?.type === "login") {
        setSignedOut(false);
        setAccessToken(null);
        queryClient.clear();
        void bootstrap();
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [bootstrap, clearLocalState, queryClient]);

  const acceptAuthResponse = useCallback(
    (response: AuthResponse) => {
      setAccessToken(response.access_token);
      setSessionMarker();
      queryClient.clear();
      setUser(response.user);
      setError(null);
      setSignedOut(false);
      broadcast({ type: "login" });
      return response.user;
    },
    [broadcast, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api<AuthResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
        headers: cookieTransportHeaders(),
        auth: false,
        skipRefresh: true,
      });
      return acceptAuthResponse(response);
    },
    [acceptAuthResponse],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const response = await api<AuthResponse>("/auth/register", {
        method: "POST",
        body: input,
        headers: cookieTransportHeaders(),
        auth: false,
        skipRefresh: true,
      });
      return acceptAuthResponse(response);
    },
    [acceptAuthResponse],
  );

  const logout = useCallback(async () => {
    try {
      // Refresh is allowed here so an expired access token still lets the
      // server revoke the refresh cookie.
      await api("/auth/logout", {
        method: "POST",
        body: {},
        headers: cookieTransportHeaders(),
      });
    } catch {
      // Logging out locally is always allowed.
    }
    setSignedOut(true);
    clearLocalState();
    setError(null);
    broadcast({ type: "logout" });
  }, [broadcast, clearLocalState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      error,
      signedOut,
      login,
      register,
      logout,
      refreshUser,
      hasRole: (...roles: Role[]) =>
        Boolean(user && roles.includes(user.role)),
    }),
    [user, loading, error, signedOut, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
