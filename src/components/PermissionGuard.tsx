'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import type { AnyPermission, Role } from '@/modules/auth/rbac';

interface PermissionGuardProps {
  permission?: AnyPermission;
  anyOf?: AnyPermission[];
  roles?: Role[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Strictly omits unauthorized UI controls from the DOM (never renders disabled controls).
 */
export function PermissionGuard({
  permission,
  anyOf,
  roles,
  fallback = null,
  children,
}: PermissionGuardProps) {
  const { user, can } = useAuth();
  if (!user) return <>{fallback}</>;
  if (roles && !roles.includes(user.role)) return <>{fallback}</>;
  if (permission && !can(permission)) return <>{fallback}</>;
  if (anyOf && !can(anyOf)) return <>{fallback}</>;
  return <>{children}</>;
}
