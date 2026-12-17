import {
  AuditActionType,
  AuthorizedSellerAccount,
  MAX_BOUTIQUE_SELLERS,
  OperatorSession,
  SellerAccessStatus,
  UserRoleMode,
} from '../types/finance';
import {
  isMasterAccountEmail,
  MASTER_ACCOUNT_EMAIL,
  normalizeEmailKey,
  normalizePinInput,
} from './rbac';

// PBKDF2-SHA256 (100,000 iterations) salted hashes for Master Account tarcisiodmt@gmail.com
// Zero plaintext secrets stored in client code.
const MASTER_PASSWORD_SALT_HEX = '9a0ef6b1bf77a6e0242bbd68273fb3e1';
const MASTER_PASSWORD_HASH_HEX = '6db145bb2bbb51a83893e5e31de245ce869b16f0ecc1fc1abb9ed8f4db358ea7';
const MASTER_PIN_SALT_HEX = '2db6ac049e9828d442c9fd89d4aefca5';
const MASTER_PIN_HASH_HEX = '483e795ec87cd880299b9aecf7cf6de2e4607dcc3b81f36b54284fa210bc94a4';

const PBKDF2_ITERATIONS = 100_000;
const AUTH_ACCOUNTS_KEY = 'toque_final_authorized_sellers_v1';
const OPERATOR_SESSION_KEY = 'toque_final_operator_session_v1';
const LOGIN_LOCKOUT_KEY = 'toque_final_login_lockout_v1';
const ACCESS_AUDIT_QUEUE_KEY = 'toque_final_pending_access_audit_v1';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

export interface PendingAccessAuditEvent {
  actorName: string;
  actorEmail: string;
  actorRole: UserRoleMode;
  action: string;
  actionType: AuditActionType;
  entity: string;
  entityId: string;
  targetLabel: string;
  summary: string;
  details: string;
  status: 'sucesso' | 'alerta' | 'bloqueado';
  occurredAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function derivePbkdf2Hex(secret: string, saltHex: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyMasterCredentials(
  email: string,
  password: string,
  pin: string
): Promise<{ ok: boolean; reason?: string }> {
  const normEmail = normalizeEmailKey(email);
  if (normEmail !== MASTER_ACCOUNT_EMAIL) {
    return { ok: false, reason: 'E-mail não pertence à Conta Mestre.' };
  }
  const derivedPassword = await derivePbkdf2Hex(password, MASTER_PASSWORD_SALT_HEX);
  if (!constantTimeHexEqual(derivedPassword, MASTER_PASSWORD_HASH_HEX)) {
    return { ok: false, reason: 'Senha da Conta Mestre incorreta.' };
  }
  const normPin = normalizePinInput(pin);
  if (!normPin) {
    return { ok: false, reason: 'Informe o PIN de segurança da Conta Mestre.' };
  }
  const derivedPin = await derivePbkdf2Hex(normPin, MASTER_PIN_SALT_HEX);
  if (!constantTimeHexEqual(derivedPin, MASTER_PIN_HASH_HEX)) {
    return { ok: false, reason: 'PIN de segurança da Conta Mestre incorreto.' };
  }
  return { ok: true };
}

export async function verifyMasterPinOnly(pin: string): Promise<boolean> {
  const normPin = normalizePinInput(pin);
  if (!normPin) return false;
  const derivedPin = await derivePbkdf2Hex(normPin, MASTER_PIN_SALT_HEX);
  return constantTimeHexEqual(derivedPin, MASTER_PIN_HASH_HEX);
}

export function emitAccessAuditEvent(event: Omit<PendingAccessAuditEvent, 'occurredAt'>): void {
  try {
    const raw = localStorage.getItem(ACCESS_AUDIT_QUEUE_KEY);
    const list: PendingAccessAuditEvent[] = raw ? JSON.parse(raw) : [];
    list.unshift({
      ...event,
      occurredAt: new Date().toISOString(),
    });
    localStorage.setItem(ACCESS_AUDIT_QUEUE_KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

export function drainPendingAccessAuditEvents(): PendingAccessAuditEvent[] {
  try {
    const raw = localStorage.getItem(ACCESS_AUDIT_QUEUE_KEY);
    if (!raw) return [];
    localStorage.removeItem(ACCESS_AUDIT_QUEUE_KEY);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadLocalSellerAccessAccounts(): AuthorizedSellerAccount[] {
  try {
    const raw = localStorage.getItem(AUTH_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSellerAccessAccounts(accounts: AuthorizedSellerAccount[]): void {
  try {
    localStorage.setItem(AUTH_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, MAX_BOUTIQUE_SELLERS)));
  } catch {
    // Ignore storage failure
  }
}

export function saveOperatorSession(session: OperatorSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(OPERATOR_SESSION_KEY);
    } else {
      localStorage.setItem(OPERATOR_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage failure
  }
}

export function loadOperatorSession(): OperatorSession | null {
  try {
    const raw = localStorage.getItem(OPERATOR_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OperatorSession;
    if (!parsed?.email || !parsed?.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface LockoutState {
  failedCount: number;
  lockedUntilMs: number;
}

function getLockoutState(): LockoutState {
  try {
    const raw = localStorage.getItem(LOGIN_LOCKOUT_KEY);
    if (!raw) return { failedCount: 0, lockedUntilMs: 0 };
    const parsed = JSON.parse(raw) as LockoutState;
    return {
      failedCount: Number(parsed.failedCount) || 0,
      lockedUntilMs: Number(parsed.lockedUntilMs) || 0,
    };
  } catch {
    return { failedCount: 0, lockedUntilMs: 0 };
  }
}

function recordFailedAttempt(): LockoutState {
  const prev = getLockoutState();
  const nextCount = prev.failedCount + 1;
  const nextState: LockoutState = {
    failedCount: nextCount,
    lockedUntilMs: nextCount >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0,
  };
  try {
    localStorage.setItem(LOGIN_LOCKOUT_KEY, JSON.stringify(nextState));
  } catch {
    // ignore
  }
  return nextState;
}

function resetFailedAttempts(): void {
  try {
    localStorage.removeItem(LOGIN_LOCKOUT_KEY);
  } catch {
    // ignore
  }
}

export function getRemainingLockoutSeconds(): number {
  const state = getLockoutState();
  if (state.lockedUntilMs <= Date.now()) return 0;
  return Math.ceil((state.lockedUntilMs - Date.now()) / 1000);
}

export async function createSellerAccessPayload(params: {
  ownerId: string;
  name: string;
  email: string;
  password: string;
  pin?: string;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  approvedByEmail: string;
  initialStatus?: SellerAccessStatus;
  existingAccountsCount: number;
  notes?: string;
}): Promise<Omit<AuthorizedSellerAccount, 'id' | 'createdAt' | 'updatedAt'>> {
  if (!isMasterAccountEmail(params.approvedByEmail)) {
    throw new Error('Somente a Conta Mestre pode criar e liberar acessos de vendedoras.');
  }
  if (params.existingAccountsCount >= MAX_BOUTIQUE_SELLERS) {
    throw new Error(
      `Limite máximo de ${MAX_BOUTIQUE_SELLERS} vendedoras atingido. Remova ou substitua uma vendedora antes de cadastrar outra.`
    );
  }
  const cleanEmail = normalizeEmailKey(params.email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Informe um e-mail válido para o cadastro da vendedora.');
  }
  if (isMasterAccountEmail(cleanEmail)) {
    throw new Error('O e-mail da Conta Mestre não pode ser cadastrado como vendedora.');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('A senha inicial da vendedora deve ter pelo menos 6 caracteres.');
  }

  const passwordSalt = generateSaltHex(16);
  const passwordHash = await derivePbkdf2Hex(params.password, passwordSalt);

  const cleanPin = normalizePinInput(params.pin || '');
  const pinEnabled = cleanPin.length >= 4;
  const pinSalt = pinEnabled ? generateSaltHex(16) : '';
  const pinHash = pinEnabled ? await derivePbkdf2Hex(cleanPin, pinSalt) : '';

  const status: SellerAccessStatus = params.initialStatus || 'aprovado';

  return {
    ownerId: params.ownerId,
    name: params.name.trim(),
    email: cleanEmail,
    role: 'vendedora',
    status,
    passwordSalt,
    passwordHash,
    pinSalt,
    pinHash,
    pinEnabled,
    commissionPercent: Math.max(0, Math.min(100, Number(params.commissionPercent) || 5)),
    monthlyGoal: Math.max(0, Number(params.monthlyGoal) || 15000),
    whatsapp: params.whatsapp.trim(),
    approvedByEmail: normalizeEmailKey(params.approvedByEmail),
    approvedAt: status === 'aprovado' ? new Date().toISOString() : '',
    lastLoginAt: '',
    notes: (params.notes || '').trim(),
  };
}

export async function buildSellerCredentialsResetPatch(params: {
  newPassword?: string;
  newPin?: string;
}): Promise<Partial<AuthorizedSellerAccount>> {
  const patch: Partial<AuthorizedSellerAccount> = {};
  if (params.newPassword && params.newPassword.trim().length >= 6) {
    const passwordSalt = generateSaltHex(16);
    patch.passwordSalt = passwordSalt;
    patch.passwordHash = await derivePbkdf2Hex(params.newPassword.trim(), passwordSalt);
  }
  if (params.newPin !== undefined) {
    const cleanPin = normalizePinInput(params.newPin);
    if (cleanPin.length >= 4) {
      const pinSalt = generateSaltHex(16);
      patch.pinSalt = pinSalt;
      patch.pinHash = await derivePbkdf2Hex(cleanPin, pinSalt);
      patch.pinEnabled = true;
    } else if (cleanPin.length === 0) {
      patch.pinSalt = '';
      patch.pinHash = '';
      patch.pinEnabled = false;
    }
  }
  return patch;
}

export async function authenticateOperatorCredentials(params: {
  email: string;
  password: string;
  pin?: string;
  sellerAccounts: AuthorizedSellerAccount[];
}): Promise<{ ok: true; session: OperatorSession } | { ok: false; error: string }> {
  const lockSec = getRemainingLockoutSeconds();
  if (lockSec > 0) {
    return {
      ok: false,
      error: `Muitas tentativas inválidas. Aguarde ${lockSec}s para tentar novamente.`,
    };
  }

  const normEmail = normalizeEmailKey(params.email);
  if (!normEmail || !params.password) {
    return { ok: false, error: 'Informe e-mail e senha para autenticar.' };
  }

  // 1. Master Account Check (tarcisiodmt@gmail.com)
  if (normEmail === MASTER_ACCOUNT_EMAIL) {
    const masterCheck = await verifyMasterCredentials(
      normEmail,
      params.password,
      params.pin || ''
    );
    if (!masterCheck.ok) {
      const lock = recordFailedAttempt();
      emitAccessAuditEvent({
        actorName: 'Tentativa Conta Mestre',
        actorEmail: normEmail,
        actorRole: 'dono_gestor',
        action: 'LOGIN_MESTRE_NEGADO',
        actionType: 'BLOQUEIO',
        entity: 'seguranca',
        entityId: '',
        targetLabel: normEmail,
        summary: `Tentativa de login mestre falhou (${masterCheck.reason}).`,
        details: `Tentativa ${lock.failedCount}/${MAX_FAILED_ATTEMPTS}`,
        status: 'bloqueado',
      });
      return { ok: false, error: masterCheck.reason || 'Credenciais mestres inválidas.' };
    }

    resetFailedAttempts();
    const session: OperatorSession = {
      email: MASTER_ACCOUNT_EMAIL,
      displayName: 'Conta Mestre (Dono / Gestor)',
      role: 'dono_gestor',
      isMaster: true,
      authMode: 'master_credentials',
      authenticatedAt: new Date().toISOString(),
    };
    saveOperatorSession(session);
    emitAccessAuditEvent({
      actorName: session.displayName,
      actorEmail: session.email,
      actorRole: 'dono_gestor',
      action: 'LOGIN_MESTRE_APROVADO',
      actionType: 'LOGIN',
      entity: 'seguranca',
      entityId: '',
      targetLabel: session.email,
      summary: 'Acesso liberado pela Conta Mestre com verificação de senha e PIN.',
      details: 'Modo administrativo completo habilitado.',
      status: 'sucesso',
    });
    return { ok: true, session };
  }

  // 2. Approved Seller Check (must exist in registry AND be approved by Master)
  const mergedAccounts =
    params.sellerAccounts.length > 0 ? params.sellerAccounts : loadLocalSellerAccessAccounts();
  const seller = mergedAccounts.find((s) => normalizeEmailKey(s.email) === normEmail);

  if (!seller) {
    recordFailedAttempt();
    emitAccessAuditEvent({
      actorName: normEmail,
      actorEmail: normEmail,
      actorRole: 'vendedora',
      action: 'ACESSO_NAO_CADASTRADO',
      actionType: 'BLOQUEIO',
      entity: 'seguranca',
      entityId: '',
      targetLabel: normEmail,
      summary: `Tentativa de login sem pré-cadastro pela Conta Mestre: ${normEmail}.`,
      details: 'Apenas a Conta Mestre pode cadastrar e liberar logins.',
      status: 'bloqueado',
    });
    return {
      ok: false,
      error: `Acesso bloqueado: ${normEmail} não possui cadastro liberado pela Conta Mestre (${MASTER_ACCOUNT_EMAIL}).`,
    };
  }

  if (seller.status !== 'aprovado') {
    emitAccessAuditEvent({
      actorName: seller.name,
      actorEmail: seller.email,
      actorRole: 'vendedora',
      action: 'ACESSO_SEM_LIBERACAO',
      actionType: 'BLOQUEIO',
      entity: 'seguranca',
      entityId: seller.id,
      targetLabel: seller.email,
      summary: `Login recusado para ${seller.name} (status: ${seller.status.toUpperCase()}).`,
      details: 'Liberação pendente ou revogada pela Conta Mestre.',
      status: 'bloqueado',
    });
    return {
      ok: false,
      error:
        seller.status === 'bloqueado'
          ? 'Seu acesso foi bloqueado pela Conta Mestre. Solicite reativação.'
          : `Cadastro localizado, mas aguardando liberação explícita da Conta Mestre (${MASTER_ACCOUNT_EMAIL}).`,
    };
  }

  const derivedPass = await derivePbkdf2Hex(params.password, seller.passwordSalt);
  if (!constantTimeHexEqual(derivedPass, seller.passwordHash)) {
    recordFailedAttempt();
    emitAccessAuditEvent({
      actorName: seller.name,
      actorEmail: seller.email,
      actorRole: 'vendedora',
      action: 'SENHA_VENDEDORA_INCORRETA',
      actionType: 'BLOQUEIO',
      entity: 'seguranca',
      entityId: seller.id,
      targetLabel: seller.email,
      summary: `Senha incorreta para vendedora ${seller.name}.`,
      details: 'Acesso negado na porta de entrada.',
      status: 'bloqueado',
    });
    return { ok: false, error: 'Senha incorreta para esta conta de vendedora.' };
  }

  if (seller.pinEnabled && seller.pinHash && seller.pinSalt) {
    const cleanPin = normalizePinInput(params.pin || '');
    if (!cleanPin) {
      return { ok: false, error: 'Esta conta exige PIN de segurança para entrar.' };
    }
    const derivedPin = await derivePbkdf2Hex(cleanPin, seller.pinSalt);
    if (!constantTimeHexEqual(derivedPin, seller.pinHash)) {
      recordFailedAttempt();
      emitAccessAuditEvent({
        actorName: seller.name,
        actorEmail: seller.email,
        actorRole: 'vendedora',
        action: 'PIN_VENDEDORA_INCORRETO',
        actionType: 'BLOQUEIO',
        entity: 'seguranca',
        entityId: seller.id,
        targetLabel: seller.email,
        summary: `PIN incorreto ao tentar entrar como ${seller.name}.`,
        details: 'Tentativa bloqueada.',
        status: 'bloqueado',
      });
      return { ok: false, error: 'PIN de segurança incorreto.' };
    }
  }

  resetFailedAttempts();
  const session: OperatorSession = {
    email: seller.email,
    displayName: seller.name,
    role: 'vendedora',
    isMaster: false,
    authMode: 'seller_credentials',
    sellerAccountId: seller.id,
    authenticatedAt: new Date().toISOString(),
  };
  saveOperatorSession(session);
  emitAccessAuditEvent({
    actorName: seller.name,
    actorEmail: seller.email,
    actorRole: 'vendedora',
    action: 'LOGIN_VENDEDORA',
    actionType: 'LOGIN',
    entity: 'seguranca',
    entityId: seller.id,
    targetLabel: seller.email,
    summary: `Login aprovado da vendedora ${seller.name} (${seller.email}).`,
    details: 'Sessão iniciada com permissão comercial restrita.',
    status: 'sucesso',
  });
  return { ok: true, session };
}

export function authorizeGoogleEmail(
  email: string | null | undefined,
  sellerAccounts: AuthorizedSellerAccount[]
): { allowed: true; session: OperatorSession } | { allowed: false; reason: string } {
  const norm = normalizeEmailKey(email);
  if (!norm) {
    return { allowed: false, reason: 'Conta Google sem e-mail identificado.' };
  }

  if (isMasterAccountEmail(norm)) {
    const session: OperatorSession = {
      email: norm,
      displayName: 'Conta Mestre (Dono / Gestor)',
      role: 'dono_gestor',
      isMaster: true,
      authMode: 'google_cloud',
      authenticatedAt: new Date().toISOString(),
    };
    return { allowed: true, session };
  }

  const mergedAccounts =
    sellerAccounts.length > 0 ? sellerAccounts : loadLocalSellerAccessAccounts();
  const match = mergedAccounts.find((s) => normalizeEmailKey(s.email) === norm);

  if (!match || match.status !== 'aprovado') {
    const reason = !match
      ? `E-mail ${norm} não está cadastrado pela Conta Mestre (${MASTER_ACCOUNT_EMAIL}).`
      : `Acesso de ${match.name} (${norm}) está com status "${match.status}" e precisa de liberação pela Conta Mestre.`;
    emitAccessAuditEvent({
      actorName: match?.name || norm,
      actorEmail: norm,
      actorRole: 'vendedora',
      action: 'GOOGLE_LOGIN_BLOQUEADO',
      actionType: 'BLOQUEIO',
      entity: 'seguranca',
      entityId: match?.id || '',
      targetLabel: norm,
      summary: reason,
      details: 'Bloqueio automático após autenticação Google não autorizada.',
      status: 'bloqueado',
    });
    return { allowed: false, reason };
  }

  const session: OperatorSession = {
    email: match.email,
    displayName: match.name,
    role: 'vendedora',
    isMaster: false,
    authMode: 'google_cloud',
    sellerAccountId: match.id,
    authenticatedAt: new Date().toISOString(),
  };
  return { allowed: true, session };
}
