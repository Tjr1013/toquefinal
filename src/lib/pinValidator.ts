export interface PinValidationResult {
  ok: boolean;
  reason?: string;
}

export async function sha256Pin(pin: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API (SHA-256) indisponível. Use HTTPS.');
  }
  const data = new TextEncoder().encode(pin.trim());
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function validatePin(
  inputPin: string,
  expectedHash?: string
): Promise<PinValidationResult> {
  const cleanExpected = (expectedHash ?? '').trim().toLowerCase();
  if (!cleanExpected) {
    return {
      ok: false,
      reason: 'VITE_SUPER_ADMIN_PIN_HASH não configurado no Render/Vercel.',
    };
  }
  const computed = await sha256Pin(inputPin);
  if (computed === cleanExpected) {
    return { ok: true };
  }
  return { ok: false, reason: 'PIN incorreto. Tente novamente.' };
}
