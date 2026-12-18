'use client';

import React from 'react';
import { ForbiddenScreen } from '@/components/ProtectedRoute';
import { useAuth } from '@/context/AuthContext';

export default function ForbiddenPage() {
  const { defaultHome } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <ForbiddenScreen returnHref={defaultHome || '/login'} />
    </div>
  );
}
