export interface BoutiqueVaultCounts {
  clients: number;
  products: number;
  notes: number;
  installments: number;
  accounts: number;
  transactions: number;
  appointments: number;
  consignments: number;
  sellers: number;
}

export interface BoutiqueVaultPayload {
  schema: 'toque-final-boutique-vault-v1';
  exportedAt: string;
  businessName: string;
  ownerEmail: string;
  counts: BoutiqueVaultCounts;
  data: Record<string, unknown>;
}

export interface EncryptedBoutiqueVaultEnvelope {
  schema: 'toque-final-encrypted-vault-v1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  exportedAt: string;
  businessName: string;
  counts: BoutiqueVaultCounts;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  innerSha256: string;
}

export interface BoutiqueCheckpointEntry {
  id: string;
  createdAt: string;
  fingerprint: string;
  counts: BoutiqueVaultCounts;
}

const PBKDF2_ITERATIONS = 150_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function sha256Hex(text: string): Promise<string> {
  const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeBoutiqueFingerprint(counts: BoutiqueVaultCounts): Promise<string> {
  const canonical = JSON.stringify(counts);
  return sha256Hex(canonical);
}

export async function exportEncryptedBoutiqueVault(
  payload: BoutiqueVaultPayload,
  passphrase: string
): Promise<EncryptedBoutiqueVaultEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 6) {
    throw new Error('Defina uma frase-senha com pelo menos 6 caracteres.');
  }
  const serialized = JSON.stringify(payload);
  const innerSha256 = await sha256Hex(serialized);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(cleanPass, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    new TextEncoder().encode(serialized)
  );

  return {
    schema: 'toque-final-encrypted-vault-v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    exportedAt: payload.exportedAt,
    businessName: payload.businessName,
    counts: payload.counts,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuf)),
    innerSha256,
  };
}

export async function decryptEncryptedBoutiqueVault(
  rawText: string,
  passphrase: string
): Promise<{
  payload: BoutiqueVaultPayload;
  verifiedSha256: string;
}> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Informe a frase-senha usada na exportação do cofre.');
  }
  const parsed = JSON.parse(rawText) as Partial<EncryptedBoutiqueVaultEnvelope>;
  if (
    parsed.schema !== 'toque-final-encrypted-vault-v1' ||
    !parsed.saltBase64 ||
    !parsed.ivBase64 ||
    !parsed.ciphertextBase64
  ) {
    throw new Error('Arquivo inválido: não corresponde ao formato Cofre Criptografado Toque Final (.tfvault.json).');
  }

  const salt = base64ToBytes(parsed.saltBase64);
  const iv = base64ToBytes(parsed.ivBase64);
  const ciphertext = base64ToBytes(parsed.ciphertextBase64);
  const aesKey = await deriveAesKey(cleanPass, salt);

  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      aesKey,
      ciphertext.buffer as ArrayBuffer
    );
  } catch {
    throw new Error('Senha incorreta ou arquivo adulterado: não foi possível descriptografar o cofre AES-256.');
  }

  const plainText = new TextDecoder().decode(plainBuf);
  const verifiedSha256 = await sha256Hex(plainText);
  if (parsed.innerSha256 && parsed.innerSha256 !== verifiedSha256) {
    throw new Error('Falha de integridade SHA-256 após descriptografia.');
  }

  const payload = JSON.parse(plainText) as BoutiqueVaultPayload;
  if (payload.schema !== 'toque-final-boutique-vault-v1' || !payload.counts) {
    throw new Error('Conteúdo interno do cofre inválido.');
  }

  return { payload, verifiedSha256 };
}

const CHECKPOINT_STORAGE_PREFIX = 'toque-final:vault-checkpoints:';

export function listBoutiqueCheckpoints(uid: string): BoutiqueCheckpointEntry[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${CHECKPOINT_STORAGE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BoutiqueCheckpointEntry[]) : [];
  } catch {
    return [];
  }
}

export async function recordBoutiqueCheckpoint(
  uid: string,
  counts: BoutiqueVaultCounts
): Promise<BoutiqueCheckpointEntry[]> {
  if (!uid.trim()) {
    throw new Error('Não foi possível vincular o checkpoint à conta autenticada.');
  }
  let storage: Storage | undefined;
  try {
    storage = globalThis.localStorage;
  } catch {
    throw new Error('O armazenamento local não está disponível neste navegador.');
  }
  if (!storage) {
    throw new Error('O armazenamento local não está disponível neste navegador.');
  }

  const fingerprint = await computeBoutiqueFingerprint(counts);
  const existing = listBoutiqueCheckpoints(uid);
  const entry: BoutiqueCheckpointEntry = {
    id: `chk-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    fingerprint,
    counts,
  };
  const next = [entry, ...existing].slice(0, 10);
  try {
    storage.setItem(`${CHECKPOINT_STORAGE_PREFIX}${uid}`, JSON.stringify(next));
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      ((error as { name: unknown }).name === 'QuotaExceededError' ||
        (error as { name: unknown }).name === 'NS_ERROR_DOM_QUOTA_REACHED')
    ) {
      throw new Error('O armazenamento local está cheio; o checkpoint não foi salvo. Exporte o cofre para outro local.');
    }
    throw error;
  }
  return next;
}
