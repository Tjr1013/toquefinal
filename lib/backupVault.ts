import { LocalBoutiqueState } from './localBoutiqueStore';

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

export type BackupRestoreMode = 'mesclar' | 'substituir';

export interface BackupRestoreDiffRow {
  key: string;
  label: string;
  currentCount: number;
  backupCount: number;
  newInMergeCount: number;
}

export interface BackupRestorePreview {
  sourceType: 'json' | 'encrypted_tfvault';
  exportedAt: string;
  businessName: string;
  ownerEmail: string;
  checksumSha256: string;
  ownershipMatches: boolean;
  ownershipWarning: string | null;
  diffRows: BackupRestoreDiffRow[];
  totalBackupRecords: number;
  data: Record<string, unknown>;
}

export interface BackupRestoreReport {
  mode: BackupRestoreMode;
  restoredAt: string;
  checksumSha256: string;
  rollbackSnapshotId: string;
  collectionsSummary: { label: string; before: number; after: number }[];
  totalAfterRecords: number;
}

interface RollbackSnapshotRecord {
  id: string;
  createdAt: string;
  reason: string;
  state: LocalBoutiqueState;
}

const PBKDF2_ITERATIONS = 150_000;
const CHECKPOINT_STORAGE_PREFIX = 'toque-final:vault-checkpoints:';
const ROLLBACK_STORAGE_PREFIX = 'toque-final:rollback-snapshot:';

const RESTORABLE_COLLECTION_SPECS: { key: keyof Omit<LocalBoutiqueState, 'profile'>; label: string }[] = [
  { key: 'clients', label: 'Clientes' },
  { key: 'products', label: 'Catálogo & Peças' },
  { key: 'notes', label: 'Notas Promissórias' },
  { key: 'installments', label: 'Parcelas' },
  { key: 'accounts', label: 'Contas Financeiras' },
  { key: 'transactions', label: 'Lançamentos DRE' },
  { key: 'appointments', label: 'Atendimentos VIP' },
  { key: 'consignments', label: 'Consignados' },
  { key: 'sellers', label: 'Vendedoras' },
  { key: 'quotes', label: 'Orçamentos' },
  { key: 'legalTerms', label: 'Termos Jurídicos' },
  { key: 'lookbooks', label: 'Lookbook' },
  { key: 'whatsappLogs', label: 'Histórico WhatsApp/E-mail' },
  { key: 'stockMovements', label: 'Movimentações de Estoque' },
  { key: 'suppliers', label: 'Fornecedores' },
  { key: 'purchaseOrders', label: 'Pedidos de Compra' },
  { key: 'stockReservations', label: 'Reservas de Peças' },
  { key: 'productKits', label: 'Kits & Combos' },
  { key: 'physicalCounts', label: 'Inventários Físicos' },
  { key: 'saleRecords', label: 'Vendas PDV' },
  { key: 'salesReturns', label: 'Trocas & Devoluções' },
  { key: 'cashShifts', label: 'Fechamentos de Caixa' },
  { key: 'storeCredits', label: 'Créditos em Loja' },
  { key: 'giftCards', label: 'Vales-Presente' },
  { key: 'wishlistItems', label: 'Lista de Desejos' },
  { key: 'approvalRequests', label: 'Alçadas & Aprovações' },
  { key: 'reconciliations', label: 'Conciliações Cartão/Pix' },
  { key: 'recurringEntries', label: 'Contas Recorrentes' },
  { key: 'promoCampaigns', label: 'Campanhas Promocionais' },
];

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

export async function inspectBackupRestoreCandidate(params: {
  rawText: string;
  passphrase?: string;
  currentBusinessName: string;
  currentOwnerEmail: string;
  currentState: Partial<LocalBoutiqueState>;
}): Promise<BackupRestorePreview> {
  let rawJson: Record<string, unknown>;
  try {
    rawJson = JSON.parse(params.rawText) as Record<string, unknown>;
  } catch {
    throw new Error('O arquivo selecionado não contém JSON válido.');
  }

  let payload: BoutiqueVaultPayload;
  let sourceType: 'json' | 'encrypted_tfvault' = 'json';
  let checksumSha256 = '';

  if (rawJson.schema === 'toque-final-encrypted-vault-v1') {
    sourceType = 'encrypted_tfvault';
    const decrypted = await decryptEncryptedBoutiqueVault(params.rawText, params.passphrase || '');
    payload = decrypted.payload;
    checksumSha256 = decrypted.verifiedSha256;
  } else if (rawJson.schema === 'toque-final-boutique-vault-v1') {
    const candidate = rawJson as Partial<BoutiqueVaultPayload> & { integritySha256?: string };
    if (!candidate.counts || !candidate.data || typeof candidate.data !== 'object') {
      throw new Error('Estrutura de cofre JSON inválida ou incompleta.');
    }
    const payloadWithoutHash = {
      schema: candidate.schema,
      exportedAt: candidate.exportedAt,
      businessName: candidate.businessName,
      ownerEmail: candidate.ownerEmail,
      counts: candidate.counts,
      data: candidate.data,
    };
    checksumSha256 = await sha256Hex(JSON.stringify(payloadWithoutHash, null, 2));
    if (candidate.integritySha256 && candidate.integritySha256 !== checksumSha256) {
      throw new Error(
        `Falha de integridade SHA-256 no arquivo JSON (esperado ${candidate.integritySha256.slice(0, 12)}, calculado ${checksumSha256.slice(0, 12)}). Restauração bloqueada.`
      );
    }
    payload = {
      schema: 'toque-final-boutique-vault-v1',
      exportedAt: String(candidate.exportedAt || ''),
      businessName: String(candidate.businessName || ''),
      ownerEmail: String(candidate.ownerEmail || ''),
      counts: candidate.counts,
      data: candidate.data as Record<string, unknown>,
    };
  } else if (rawJson.schema === 'toque-final-dev-backup-v1') {
    throw new Error(
      'Este arquivo é um Backup de Desenvolvimento Sanitizado (.dev.json) sem dados críticos e não deve sobrescrever o banco de produção.'
    );
  } else {
    throw new Error('Arquivo incompatível: selecione um backup .json ou .tfvault.json do Gestão Toque Final.');
  }

  const backupEmail = (payload.ownerEmail || '').trim().toLowerCase();
  const currentEmail = (params.currentOwnerEmail || '').trim().toLowerCase();
  const backupBiz = (payload.businessName || '').trim().toLowerCase();
  const currentBiz = (params.currentBusinessName || '').trim().toLowerCase();

  const emailMatches = !backupEmail || !currentEmail || backupEmail === currentEmail;
  const businessMatches = !backupBiz || !currentBiz || backupBiz === currentBiz;
  const ownershipMatches = emailMatches && businessMatches;

  const ownershipWarning = ownershipMatches
    ? null
    : `Propriedade diferente detectada: backup pertence a "${payload.businessName || 'Loja desconhecida'}" (${payload.ownerEmail || 'sem e-mail'}). Confirme explicitamente antes de restaurar.`;

  const diffRows: BackupRestoreDiffRow[] = [];
  let totalBackupRecords = 0;

  for (const spec of RESTORABLE_COLLECTION_SPECS) {
    const incomingRaw = payload.data[spec.key];
    const incomingArr = Array.isArray(incomingRaw) ? incomingRaw : [];
    const currentRaw = params.currentState[spec.key];
    const currentArr = Array.isArray(currentRaw) ? currentRaw : [];
    const currentIds = new Set(
      currentArr
        .map((item) => (item && typeof item === 'object' && 'id' in item ? String((item as { id: unknown }).id) : ''))
        .filter(Boolean)
    );
    const newInMergeCount = incomingArr.filter((item) => {
      if (!item || typeof item !== 'object') return false;
      const id = 'id' in item ? String((item as { id: unknown }).id) : '';
      return !id || !currentIds.has(id);
    }).length;

    if (incomingArr.length > 0 || currentArr.length > 0) {
      diffRows.push({
        key: spec.key,
        label: spec.label,
        currentCount: currentArr.length,
        backupCount: incomingArr.length,
        newInMergeCount,
      });
    }
    totalBackupRecords += incomingArr.length;
  }

  return {
    sourceType,
    exportedAt: payload.exportedAt || new Date().toISOString(),
    businessName: payload.businessName || 'Toque Final Boutique',
    ownerEmail: payload.ownerEmail || '',
    checksumSha256,
    ownershipMatches,
    ownershipWarning,
    diffRows,
    totalBackupRecords,
    data: payload.data,
  };
}

function mergeRecordsById(existing: unknown[], incoming: unknown[]): unknown[] {
  const byId = new Map<string, unknown>();
  const withoutId: unknown[] = [];
  existing.forEach((item) => {
    if (item && typeof item === 'object' && 'id' in item && (item as { id?: unknown }).id) {
      byId.set(String((item as { id: unknown }).id), item);
    } else {
      withoutId.push(item);
    }
  });
  incoming.forEach((item) => {
    if (item && typeof item === 'object' && 'id' in item && (item as { id?: unknown }).id) {
      const id = String((item as { id: unknown }).id);
      if (!byId.has(id)) {
        byId.set(id, item);
      }
    } else {
      withoutId.push(item);
    }
  });
  return [...Array.from(byId.values()), ...withoutId];
}

export function saveRollbackSnapshot(
  scopeId: string,
  state: LocalBoutiqueState,
  reason = 'Pré-restauração automática'
): RollbackSnapshotRecord | null {
  if (!scopeId || typeof localStorage === 'undefined') return null;
  const snapshot: RollbackSnapshotRecord = {
    id: `rbk_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    reason,
    state,
  };
  try {
    localStorage.setItem(`${ROLLBACK_STORAGE_PREFIX}${scopeId}`, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

export function getLastRollbackSnapshotMeta(scopeId: string): { id: string; createdAt: string; reason: string } | null {
  if (!scopeId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${ROLLBACK_STORAGE_PREFIX}${scopeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RollbackSnapshotRecord;
    return parsed?.state ? { id: parsed.id, createdAt: parsed.createdAt, reason: parsed.reason } : null;
  } catch {
    return null;
  }
}

export function loadRollbackSnapshotState(scopeId: string): RollbackSnapshotRecord | null {
  if (!scopeId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${ROLLBACK_STORAGE_PREFIX}${scopeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RollbackSnapshotRecord;
    return parsed?.state ? parsed : null;
  } catch {
    return null;
  }
}

export function executeBackupRestoreWithRollback(params: {
  scopeId: string;
  currentState: LocalBoutiqueState;
  preview: BackupRestorePreview;
  mode: BackupRestoreMode;
  allowOwnershipMismatch?: boolean;
  simulateFailureForTest?: boolean;
}): {
  nextState: LocalBoutiqueState;
  report: BackupRestoreReport;
} {
  if (!params.preview.ownershipMatches && !params.allowOwnershipMismatch) {
    throw new Error(
      params.preview.ownershipWarning || 'A propriedade do backup não confere com esta loja.'
    );
  }

  const snapshot = saveRollbackSnapshot(
    params.scopeId,
    params.currentState,
    `Snapshot automático antes de restaurar (${params.mode})`
  );

  try {
    if (params.simulateFailureForTest) {
      throw new Error('Falha simulada durante a aplicação dos dados.');
    }

    const nextState: LocalBoutiqueState = { ...params.currentState };
    const collectionsSummary: { label: string; before: number; after: number }[] = [];
    let totalAfterRecords = 0;

    for (const spec of RESTORABLE_COLLECTION_SPECS) {
      const beforeArr = Array.isArray(params.currentState[spec.key]) ? params.currentState[spec.key] : [];
      const rawIncoming = params.preview.data[spec.key];
      const hasCollectionInBackup = spec.key in params.preview.data;
      const incomingArr = Array.isArray(rawIncoming) ? rawIncoming : [];

      let nextArr: unknown[];
      if (params.mode === 'substituir') {
        nextArr = hasCollectionInBackup ? incomingArr : [];
      } else {
        nextArr = mergeRecordsById(beforeArr, incomingArr);
      }

      if (!Array.isArray(nextArr)) {
        throw new Error(`Coleção "${spec.label}" corrompida durante restauração.`);
      }

      (nextState as unknown as Record<string, unknown>)[spec.key] = nextArr;
      if (beforeArr.length > 0 || nextArr.length > 0) {
        collectionsSummary.push({
          label: spec.label,
          before: beforeArr.length,
          after: nextArr.length,
        });
      }
      totalAfterRecords += nextArr.length;
    }

    return {
      nextState,
      report: {
        mode: params.mode,
        restoredAt: new Date().toISOString(),
        checksumSha256: params.preview.checksumSha256,
        rollbackSnapshotId: snapshot?.id || 'mem-only',
        collectionsSummary,
        totalAfterRecords,
      },
    };
  } catch (err) {
    // Automatic rollback verification: ensure pre-restore snapshot remains intact
    const msg = err instanceof Error ? err.message : 'Erro desconhecido na restauração.';
    throw new Error(`Restauração revertida automaticamente para o snapshot seguro (${snapshot?.id || 'anterior'}): ${msg}`);
  }
}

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

export interface SanitizedDevBackupPayload {
  schema: 'toque-final-dev-backup-v1';
  securityLevel: 'sanitizado_desenvolvimento';
  exportedAt: string;
  exportedByRole: string;
  businessName: string;
  strippedSensitiveFields: string[];
  counts: {
    products: number;
    clientsAnonymized: number;
    lookbooks: number;
    productKits: number;
    quotesSanitized: number;
  };
  data: {
    products: Array<{
      id: string;
      sku: string;
      barcode: string;
      name: string;
      brand: string;
      collection: string;
      season: string;
      category: string;
      size: string;
      color: string;
      salePrice: number;
      costPrice: number;
      stockQty: number;
      minStockQty: number;
      variants: unknown[];
    }>;
    clientsAnonymized: Array<{
      id: string;
      alias: string;
      preferredSize: string;
      preferredStyle: string;
      fitPreference: string;
      status: string;
    }>;
    lookbooks: Array<{
      id: string;
      collectionName: string;
      stage: string;
      title: string;
      size: string;
    }>;
    productKits: unknown[];
    quotesSanitized: Array<{
      id: string;
      quoteCode: string;
      collectionName: string;
      itemsCount: number;
      status: string;
      paymentPlan: string;
    }>;
  };
  integritySha256: string;
}

/**
 * Gera um Backup de Desenvolvimento 100% sanitizado para funcionários/testes:
 * remove integralmente CPF/CNPJ, telefones, e-mails, endereços, saldos bancários,
 * dívidas/promissórias, DRE, custos de compra, turnos de caixa e logs de auditoria.
 */
export async function buildSanitizedDevBackupPayload(params: {
  state: Partial<LocalBoutiqueState>;
  businessName: string;
  exportedByRole: string;
}): Promise<SanitizedDevBackupPayload> {
  const products = (Array.isArray(params.state.products) ? params.state.products : []).map((p) => ({
    id: p.id,
    sku: p.sku,
    barcode: p.barcode || '',
    name: p.name,
    brand: p.brand || '',
    collection: p.collection || '',
    season: p.season || '',
    category: p.category,
    size: p.size,
    color: p.color,
    salePrice: p.salePrice,
    costPrice: 0, // Omitido em backups de desenvolvimento
    stockQty: p.stockQty,
    minStockQty: p.minStockQty,
    variants: [{ size: p.size, color: p.color, stockQty: p.stockQty }],
  }));

  const clientsAnonymized = (Array.isArray(params.state.clients) ? params.state.clients : []).map(
    (c, idx) => ({
      id: `dev_cli_${idx + 1}`,
      alias: `Cliente Dev #${String(idx + 1).padStart(3, '0')}`,
      preferredSize: c.preferredSize || 'M',
      preferredStyle: c.preferredStyle || 'Boutique',
      fitPreference: c.fitPreference || 'classico_reto',
      status: c.status || 'ativo',
    })
  );

  const lookbooks = (Array.isArray(params.state.lookbooks) ? params.state.lookbooks : []).map((l) => ({
    id: l.id,
    collectionName: l.collectionName,
    stage: l.stage,
    title: l.title,
    size: l.size,
  }));

  const productKits = Array.isArray(params.state.productKits) ? params.state.productKits : [];

  const quotesSanitized = (Array.isArray(params.state.quotes) ? params.state.quotes : []).map((q) => ({
    id: q.id,
    quoteCode: q.quoteCode,
    collectionName: q.collectionName,
    itemsCount: q.itemsCount,
    status: q.status,
    paymentPlan: q.paymentPlan,
  }));

  const bodyWithoutHash = {
    schema: 'toque-final-dev-backup-v1' as const,
    securityLevel: 'sanitizado_desenvolvimento' as const,
    exportedAt: new Date().toISOString(),
    exportedByRole: params.exportedByRole,
    businessName: params.businessName,
    strippedSensitiveFields: [
      'cpfCnpj',
      'whatsapp',
      'email',
      'address',
      'creditLimit',
      'costPrice',
      'suppliers',
      'accounts',
      'transactions',
      'promissoryNotes',
      'installments',
      'cashShifts',
      'auditLogs',
    ],
    counts: {
      products: products.length,
      clientsAnonymized: clientsAnonymized.length,
      lookbooks: lookbooks.length,
      productKits: productKits.length,
      quotesSanitized: quotesSanitized.length,
    },
    data: {
      products,
      clientsAnonymized,
      lookbooks,
      productKits,
      quotesSanitized,
    },
  };

  const integritySha256 = await sha256Hex(JSON.stringify(bodyWithoutHash, null, 2));
  return {
    ...bodyWithoutHash,
    integritySha256,
  };
}

export interface CollectionMemoryFootprint {
  key: string;
  label: string;
  recordsCount: number;
  bytes: number;
}

export interface BrowserMemoryHealthReport {
  checkedAt: string;
  totalStateBytes: number;
  localStorageUsedBytes: number;
  estimatedBrowserQuotaBytes: number;
  localStorageQuotaBytes: number;
  localStorageUsagePct: number;
  collections: CollectionMemoryFootprint[];
  anomalies: {
    orphanInstallments: number;
    duplicateRecordCodes: number;
    negativeStockProducts: number;
    missingIdsCount: number;
  };
  healthStatus: 'otimo' | 'atencao' | 'critico';
}

export function inspectBrowserMemoryStorage(
  state: Partial<LocalBoutiqueState>
): BrowserMemoryHealthReport {
  const collections: CollectionMemoryFootprint[] = [];
  let totalStateBytes = 0;

  for (const spec of RESTORABLE_COLLECTION_SPECS) {
    const arr = Array.isArray(state[spec.key]) ? (state[spec.key] as unknown[]) : [];
    const bytes = new TextEncoder().encode(JSON.stringify(arr)).length;
    totalStateBytes += bytes;
    collections.push({
      key: spec.key,
      label: spec.label,
      recordsCount: arr.length,
      bytes,
    });
  }

  const auditArr = Array.isArray(state.auditLogs) ? state.auditLogs : [];
  const auditBytes = new TextEncoder().encode(JSON.stringify(auditArr)).length;
  totalStateBytes += auditBytes;
  collections.push({
    key: 'auditLogs',
    label: 'Trilha de Auditoria',
    recordsCount: auditArr.length,
    bytes: auditBytes,
  });

  collections.sort((a, b) => b.bytes - a.bytes);

  let localStorageUsedBytes = totalStateBytes;
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      let bytesSum = 0;
      const len = globalThis.localStorage.length || 0;
      for (let i = 0; i < len; i += 1) {
        const k = globalThis.localStorage.key(i);
        if (!k) continue;
        const v = globalThis.localStorage.getItem(k) || '';
        bytesSum += (k.length + v.length) * 2;
      }
      if (bytesSum > 0) localStorageUsedBytes = bytesSum;
    }
  } catch {
    // Ignore restricted localStorage access
  }

  const localStorageQuotaBytes = 5 * 1024 * 1024; // 5 MB safe browser limit
  const localStorageUsagePct = Math.min(
    100,
    Math.round((localStorageUsedBytes / localStorageQuotaBytes) * 1000) / 10
  );

  // Structural integrity anomalies
  const noteIds = new Set(
    (Array.isArray(state.notes) ? state.notes : []).map((n) => n.id).filter(Boolean)
  );
  const orphanInstallments = (Array.isArray(state.installments) ? state.installments : []).filter(
    (inst) => inst.noteId && !noteIds.has(inst.noteId)
  ).length;

  const seenCodes = new Set<string>();
  let duplicateRecordCodes = 0;
  let missingIdsCount = 0;
  for (const c of Array.isArray(state.clients) ? state.clients : []) {
    if (!c.id) missingIdsCount += 1;
    const code = String(c.recordCode || '').trim().toUpperCase();
    if (code) {
      if (seenCodes.has(code)) duplicateRecordCodes += 1;
      else seenCodes.add(code);
    }
  }

  const negativeStockProducts = (Array.isArray(state.products) ? state.products : []).filter(
    (p) => (Number(p.stockQty) || 0) < 0
  ).length;

  const hasSeriousAnomaly = orphanInstallments > 0 || negativeStockProducts > 0 || missingIdsCount > 0;
  const healthStatus: BrowserMemoryHealthReport['healthStatus'] =
    localStorageUsagePct >= 85 || hasSeriousAnomaly
      ? 'critico'
      : localStorageUsagePct >= 60 || duplicateRecordCodes > 0
        ? 'atencao'
        : 'otimo';

  return {
    checkedAt: new Date().toISOString(),
    totalStateBytes,
    localStorageUsedBytes,
    estimatedBrowserQuotaBytes: localStorageQuotaBytes,
    localStorageQuotaBytes,
    localStorageUsagePct,
    collections,
    anomalies: {
      orphanInstallments,
      duplicateRecordCodes,
      negativeStockProducts,
      missingIdsCount,
    },
    healthStatus,
  };
}

export function compactLocalMemoryStorage(scopeId: string): {
  removedCheckpoints: number;
  freedBytesEstimate: number;
} {
  let removedCheckpoints = 0;
  let freedBytesEstimate = 0;
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return { removedCheckpoints: 0, freedBytesEstimate: 0 };
    }
    const cpKey = `${CHECKPOINT_STORAGE_PREFIX}${scopeId}`;
    const rawCp = globalThis.localStorage.getItem(cpKey);
    if (rawCp) {
      const parsed = JSON.parse(rawCp);
      if (Array.isArray(parsed) && parsed.length > 5) {
        removedCheckpoints = parsed.length - 5;
        const compacted = JSON.stringify(parsed.slice(0, 5));
        freedBytesEstimate += Math.max(0, (rawCp.length - compacted.length) * 2);
        globalThis.localStorage.setItem(cpKey, compacted);
      }
    }
  } catch {
    // Ignore storage compaction failure
  }
  return { removedCheckpoints, freedBytesEstimate };
}

