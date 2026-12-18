export interface AuditEntryInput {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  previousHash?: string;
}

export interface ImmutableAuditRecord {
  timestamp: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  prevHash: string;
  hash: string;
}

export async function sha256Hex(payload: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API (SHA-256) indisponível. Use HTTPS ou ambiente Node 20+.');
  }
  const data = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildImmutableAuditRecord(input: AuditEntryInput): Promise<ImmutableAuditRecord> {
  const payload = {
    timestamp: new Date().toISOString(),
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    before: input.before ?? null,
    after: input.after ?? null,
    prevHash: input.previousHash ?? 'GENESIS',
  };
  const hash = await sha256Hex(JSON.stringify(payload));
  return { ...payload, hash };
}
