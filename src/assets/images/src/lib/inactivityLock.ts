export function startInactivityLock(timeoutMs: number, onLock: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout>;
  const safeTimeout = Math.max(10_000, timeoutMs);
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(onLock, safeTimeout);
  };
  const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'mousemove'];
  events.forEach((evt) => window.addEventListener(evt, reset, { passive: true }));
  reset();
  return () => {
    clearTimeout(timer);
    events.forEach((evt) => window.removeEventListener(evt, reset));
  };
}
