'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export function SiteVisitTracker() {
  const pathname = usePathname() || '/';
  const lastSentRef = useRef<string>('');

  useEffect(() => {
    const key = pathname;
    if (lastSentRef.current === key) return;
    lastSentRef.current = key;

    const screenSize =
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : '';
    const timezone =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        : '';

    const payload = JSON.stringify({ path: pathname, screenSize, timezone });
    fetch('/api/public/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  }, [pathname]);

  return null;
}
