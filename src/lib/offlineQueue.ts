import { OfflineQueuedAction } from '../types/finance';

const OFFLINE_QUEUE_KEY = 'toque_final_offline_queue_v1';

export function loadOfflineQueue(): OfflineQueuedAction[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedAction[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueuedAction[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage quota
  }
}

export function enqueueOfflineAction(input: {
  actionType: string;
  entity: string;
  summary: string;
  payload: Record<string, unknown>;
}): OfflineQueuedAction[] {
  const existing = loadOfflineQueue();
  const next: OfflineQueuedAction[] = [
    {
      id: `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      actionType: input.actionType,
      entity: input.entity,
      summary: input.summary,
      payload: input.payload,
      queuedAt: new Date().toISOString(),
      status: 'pendente',
    },
    ...existing,
  ];
  saveOfflineQueue(next);
  return next;
}
