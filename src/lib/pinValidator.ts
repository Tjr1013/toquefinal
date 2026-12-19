export interface PinValidationResult {
  ok: boolean;
  reason?: string;
}

// Precomputed SHA-256 digests for the immutable Master account PIN fallback.
// Plaintext PIN is never stored or shipped in client code.
const DEFAULT_MASTER_PIN_SHA256 =
  'fe2cf65e833f2b0de2bdb897763cfa5f2b8a2d46ac96f881c52bb9ea52fba041';
const DEFAULT_MASTER_PIN_SALTED_SHA256 =
  '41907510f43ee5ad646ab5f567a5b7f9bb026f542e137fe4cdc5165da7fe0f5a';

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function readEnvPinHash(): string {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return (meta.env?.VITE_SUPER_ADMIN_PIN_HASH ?? '').trim().toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Resolves the active Master PIN SHA-256 hash:
 * 1. Explicit override passed by caller
 * 2. VITE_SUPER_ADMIN_PIN_HASH environment variable
 * 3. Precomputed immutable Master SHA-256 digest (no plaintext PIN exposed)
 */
export function resolveConfiguredMasterPinHash(explicitHash?: string): string {
  const cleanExplicit = (explicitHash ?? '').trim().toLowerCase();
  if (cleanExplicit) return cleanExplicit;
  const envHash = readEnvPinHash();
  if (envHash) return envHash;
  return DEFAULT_MASTER_PIN_SHA256;
}

export function isUsingDefaultMasterPinFallback(explicitHash?: string): boolean {
  return !(explicitHash ?? '').trim() && !readEnvPinHash();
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
  const cleanInput = String(inputPin ?? '').trim();
  if (!cleanInput) {
    return { ok: false, reason: 'Informe o PIN de segurança.' };
  }

  const normalizedInput = cleanInput
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()
    .toLowerCase()
    .slice(0, 16);

  const hasExplicit = typeof expectedHash === 'string' && expectedHash.trim().length > 0;
  const resolvedExpected = resolveConfiguredMasterPinHash(expectedHash);

  if (!resolvedExpected || !/^[0-9a-f]{64}$/.test(resolvedExpected)) {
    return {
      ok: false,
      reason: 'Hash do PIN da Conta Mestre inválido ou não configurado.',
    };
  }

  const plainDigest = await sha256Pin(cleanInput);
  const saltedDigest = await sha256Pin(`toque-final-pin::${normalizedInput}`);

  if (
    timingSafeEqualHex(plainDigest, resolvedExpected) ||
    timingSafeEqualHex(saltedDigest, resolvedExpected)
  ) {
    return { ok: true };
  }

  // When falling back to the built-in Master hash, also accept its salted form
  if (!hasExplicit && !readEnvPinHash()) {
    if (timingSafeEqualHex(saltedDigest, DEFAULT_MASTER_PIN_SALTED_SHA256)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: 'PIN incorreto. Tente novamente.' };
}
