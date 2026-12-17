export type OfflineQueueJobType =
  | 'user_profile_ensure'
  | 'user_login'
  | 'user_daily_active'
  | 'user_increment_counts'
  | 'user_update_meta'
  | 'emailjs_send'
  | 'webhook_sync';

export interface OfflineQueueItem {
  key: string;
  type: OfflineQueueJobType;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  nextAttemptAt: number;
}

export type QueueHandlerResult = 'ok' | 'retry' | 'drop';
export type OfflineQueueHandler = (
  payload: Record<string, unknown>,
  item: OfflineQueueItem
) => Promise<QueueHandlerResult>;

export type OfflineQueueHandlers = Partial<Record<OfflineQueueJobType, OfflineQueueHandler>>;

const QUEUE_STORAGE_KEY = 'sehat_v2_offline_queue';
const DONE_KEYS_STORAGE_KEY = 'sehat_v2_offline_queue_done';
const MAX_DONE_KEYS = 400;
const MAX_RETRY_ATTEMPTS = 12;

let registeredHandlers: OfflineQueueHandlers = {};
let listenersAttached = false;
let flushing = false;
let retryTimer: number | null = null;

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readQueue(): OfflineQueueItem[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueueItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.key === 'string' &&
        typeof item.type === 'string' &&
        typeof item.payload === 'object' &&
        item.payload !== null
    );
  } catch {
    return [];
  }
}

function writeQueue(items: OfflineQueueItem[]): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
}

function readDoneKeys(): Record<string, number> {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(DONE_KEYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function markKeyDone(key: string): void {
  if (!canUseStorage()) return;
  try {
    const done = readDoneKeys();
    done[key] = Date.now();
    const entries = Object.entries(done);
    if (entries.length > MAX_DONE_KEYS) {
      entries.sort((a, b) => a[1] - b[1]);
      const trimmed = entries.slice(entries.length - MAX_DONE_KEYS);
      window.localStorage.setItem(DONE_KEYS_STORAGE_KEY, JSON.stringify(Object.fromEntries(trimmed)));
    } else {
      window.localStorage.setItem(DONE_KEYS_STORAGE_KEY, JSON.stringify(done));
    }
  } catch {
    // Ignore storage errors
  }
}

export function isQueueKeyCompletedOrPending(key: string): boolean {
  const done = readDoneKeys();
  if (typeof done[key] === 'number') return true;
  return readQueue().some((item) => item.key === key);
}

export function getPendingQueueCount(): number {
  return readQueue().length;
}

export function enqueue(
  idempotencyKey: string,
  type: OfflineQueueJobType,
  payload: Record<string, unknown>
): boolean {
  if (!idempotencyKey) return false;
  const done = readDoneKeys();
  if (typeof done[idempotencyKey] === 'number') {
    return false;
  }

  const queue = readQueue();
  if (queue.some((item) => item.key === idempotencyKey)) {
    return false;
  }

  queue.push({
    key: idempotencyKey,
    type,
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: 0,
  });
  writeQueue(queue);

  if (typeof navigator === 'undefined' || navigator.onLine) {
    void flushQueue();
  }
  return true;
}

function scheduleRetry(delayMs: number): void {
  if (typeof window === 'undefined') return;
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
  }
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    void flushQueue();
  }, delayMs);
}

export async function flushQueue(forceImmediate = false): Promise<void> {
  if (flushing) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const currentQueue = readQueue();
  if (currentQueue.length === 0) return;

  flushing = true;
  try {
    const now = Date.now();
    const remaining: OfflineQueueItem[] = [];
    let earliestRetryAt = Number.POSITIVE_INFINITY;

    for (const item of currentQueue) {
      const handler = registeredHandlers[item.type];
      if (!handler) {
        remaining.push(item);
        continue;
      }

      if (!forceImmediate && item.nextAttemptAt > now) {
        remaining.push(item);
        earliestRetryAt = Math.min(earliestRetryAt, item.nextAttemptAt);
        continue;
      }

      let outcome: QueueHandlerResult = 'retry';
      try {
        outcome = await handler(item.payload, item);
      } catch {
        outcome = 'retry';
      }

      if (outcome === 'ok') {
        markKeyDone(item.key);
      } else if (outcome === 'drop') {
        markKeyDone(item.key);
      } else {
        const nextAttempts = item.attempts + 1;
        if (nextAttempts <= MAX_RETRY_ATTEMPTS) {
          const backoffMs = Math.min(60_000, 1500 * Math.pow(2, Math.min(nextAttempts - 1, 5)));
          const nextAttemptAt = Date.now() + backoffMs;
          remaining.push({
            ...item,
            attempts: nextAttempts,
            nextAttemptAt,
          });
          earliestRetryAt = Math.min(earliestRetryAt, nextAttemptAt);
        }
      }
    }

    // Merge with any items enqueued while flushing
    const latest = readQueue();
    const processedKeys = new Set(currentQueue.map((i) => i.key));
    const newlyAdded = latest.filter((i) => !processedKeys.has(i.key));
    writeQueue([...remaining, ...newlyAdded]);

    if (earliestRetryAt < Number.POSITIVE_INFINITY && (typeof navigator === 'undefined' || navigator.onLine)) {
      scheduleRetry(Math.max(1500, earliestRetryAt - Date.now()));
    }
  } finally {
    flushing = false;
  }
}

export function startQueue(handlers: OfflineQueueHandlers): () => void {
  registeredHandlers = { ...registeredHandlers, ...handlers };

  if (typeof window !== 'undefined' && !listenersAttached) {
    listenersAttached = true;
    const triggerFlush = () => {
      if (navigator.onLine) {
        void flushQueue(true);
      }
    };
    window.addEventListener('online', triggerFlush);
    window.addEventListener('focus', triggerFlush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        triggerFlush();
      }
    });
  }

  if (typeof navigator === 'undefined' || navigator.onLine) {
    void flushQueue(true);
  }

  return () => {
    if (retryTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };
}

export function clearOfflineQueue(): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    window.localStorage.removeItem(DONE_KEYS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
