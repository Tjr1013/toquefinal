const INACTIVITY_LOCK_KEY = 'toque_final_inactivity_lock_min_v1';

export type InactivityLockMinutes = 0 | 5 | 10 | 15 | 30;

export const INACTIVITY_LOCK_OPTIONS: Array<{ value: InactivityLockMinutes; label: string }> = [
  { value: 0, label: 'Desativado' },
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

export function loadInactivityLockMinutes(): InactivityLockMinutes {
  try {
    if (typeof localStorage === 'undefined') return 10;
    const raw = localStorage.getItem(INACTIVITY_LOCK_KEY);
    if (raw === null) return 10;
    const parsed = Number(raw);
    if (parsed === 0 || parsed === 5 || parsed === 10 || parsed === 15 || parsed === 30) {
      return parsed;
    }
    return 10;
  } catch {
    return 10;
  }
}

export function saveInactivityLockMinutes(minutes: InactivityLockMinutes): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(INACTIVITY_LOCK_KEY, String(minutes));
  } catch {
    // Preference storage failure should not disrupt counter operations.
  }
}

export function startInactivityLock(timeoutMs: number, onLock: () => void): () => void {
  if (typeof window === 'undefined' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout>;
  const safeTimeout = Math.max(10_000, timeoutMs);
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(onLock, safeTimeout);
  };
  const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
  events.forEach((evt) => window.addEventListener(evt, reset, { passive: true }));
  reset();
  return () => {
    clearTimeout(timer);
    events.forEach((evt) => window.removeEventListener(evt, reset));
  };
}
