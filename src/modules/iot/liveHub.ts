export interface LiveReadingEvent {
  tenantId: string;
  deviceId: string;
  deviceCode: string;
  metric: string;
  value: number;
  unit: string;
  status: string;
  measuredAt: string;
  receivedAt: string;
  isBufferedLate: boolean;
}

type Listener = (event: LiveReadingEvent) => void;

const globalForHub = globalThis as unknown as {
  __iotLiveListeners?: Map<string, Set<Listener>>;
};

function getMap(): Map<string, Set<Listener>> {
  if (!globalForHub.__iotLiveListeners) {
    globalForHub.__iotLiveListeners = new Map();
  }
  return globalForHub.__iotLiveListeners;
}

export function subscribeTenantLive(tenantId: string, listener: Listener): () => void {
  const map = getMap();
  let set = map.get(tenantId);
  if (!set) {
    set = new Set();
    map.set(tenantId, set);
  }
  set.add(listener);
  return () => {
    const current = map.get(tenantId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) map.delete(tenantId);
  };
}

export function publishTenantLive(event: LiveReadingEvent): void {
  const map = getMap();
  const set = map.get(event.tenantId);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(event);
    } catch {
      // Ignore broken client stream listener
    }
  }
}
