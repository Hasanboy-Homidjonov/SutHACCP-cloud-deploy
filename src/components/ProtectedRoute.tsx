'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isRouteAuthorized } from '@/config/sidebarConfig';
import type { AnyPermission, Role } from '@/modules/auth/rbac';

interface ProtectedRouteProps {
  permission?: AnyPermission;
  anyOf?: AnyPermission[];
  roles?: Role[];
  children: React.ReactNode;
}

export function ForbiddenScreen({ returnHref }: { returnHref: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-950 shadow-xs">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
          <ShieldOff className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-bold">403 — Kirish taqiqlangan</h2>
          <p className="mt-0.5 text-sm">Sizda ushbu sahifaga kirish huquqi mavjud emas</p>
        </div>
      </div>
      <Link
        href={returnHref}
        className="gradient-bg mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Bosh sahifaga qaytish
      </Link>
    </div>
  );
}

export function ProtectedRoute({ permission, anyOf, roles, children }: ProtectedRouteProps) {
  const { user, loading, can, defaultHome } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-10 w-48 animate-pulse rounded-xl bg-gray-200" />
      </div>
    );
  }

  const routeAllowed = isRouteAuthorized(pathname, user.role);
  const roleOk = !roles || roles.includes(user.role);
  const permOk = (!permission || can(permission)) && (!anyOf || can(anyOf));

  if (!routeAllowed || !roleOk || !permOk) {
    return <ForbiddenScreen returnHref={defaultHome} />;
  }

  return <>{children}</>;
}
