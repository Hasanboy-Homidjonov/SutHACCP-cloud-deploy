import { requireApiAuth } from '@/modules/auth/session';
import { subscribeTenantLive } from '@/modules/iot/liveHub';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const check = await requireApiAuth(req, 'iot:read');
  if (!check.ok) return check.response;
  const { auth } = check;

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup?.();
        }
      };

      send('connected', { tenantId: auth.tenantId, timestamp: new Date().toISOString() });

      const unsub = subscribeTenantLive(auth.tenantId, (ev) => {
        send('reading', ev);
      });

      pingTimer = setInterval(() => {
        send('ping', { ts: Date.now() });
      }, 20_000);

      cleanup = () => {
        unsub();
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = null;
      };

      req.signal.addEventListener('abort', () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
