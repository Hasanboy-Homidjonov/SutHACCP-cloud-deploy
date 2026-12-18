'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getDashboardPathForRole,
  hasAnyPermission,
  hasPermission,
  normalizeRole,
  type AnyPermission,
  type Role,
} from '@/modules/auth/rbac';
import type { Lang } from '@/lib/i18n';

export interface AuthUser {
  id: string;
  email: string;
  login: string;
  fullName: string;
  role: Role;
  roleLabel: string;
  dashboardPath: string;
  tenantId: string;
  tenantName: string;
  tenantTimezone: string;
  assignedLineIds: string[];
  assignedStage?: string;
  auditStartsAt?: string | null;
  accessExpiresAt?: string | null;
  auditScope?: string;
  permissions: string[];
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshAuth: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  can: (perm: AnyPermission | AnyPermission[]) => boolean;
  defaultHome: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!res.ok) {
        setUser(null);
        return null;
      }
      const data = (await res.json()) as { user?: AuthUser };
      if (data.user) {
        const normalized: AuthUser = {
          ...data.user,
          role: normalizeRole(data.user.role),
          dashboardPath: data.user.dashboardPath || getDashboardPathForRole(data.user.role),
        };
        setUser(normalized);
        return normalized;
      }
      setUser(null);
      return null;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }, []);

  const can = useCallback(
    (perm: AnyPermission | AnyPermission[]): boolean => {
      if (!user) return false;
      return Array.isArray(perm)
        ? hasAnyPermission(user.role, perm)
        : hasPermission(user.role, perm);
    },
    [user]
  );

  const defaultHome = user ? getDashboardPathForRole(user.role) : '/login';

  return (
    <AuthContext.Provider value={{ user, loading, refreshAuth, logout, can, defaultHome }}>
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

export function usePermission(perm: AnyPermission | AnyPermission[]): boolean {
  const { can } = useAuth();
  return can(perm);
}

export type ClientUserWithLang = AuthUser & { activeLineId?: string; lang: Lang };
