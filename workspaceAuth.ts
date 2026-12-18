import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type WorkspaceUserRole = 'dono_gestor' | 'gerente' | 'vendedora' | 'caixa';
export type WorkspaceStaffStatus = 'pendente' | 'aprovado' | 'bloqueado';

export interface WorkspaceUserRecord {
  id: string;
  name: string;
  email: string;
  role: WorkspaceUserRole;
  status: WorkspaceStaffStatus;
  isMaster: boolean;
  passwordSalt: string;
  passwordHash: string;
  pinEnabled: boolean;
  pinSalt: string;
  pinHash: string;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  notes: string;
  approvedByEmail: string;
  approvedAt: string;
  lastLoginAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceSessionRecord {
  id: string;
  tokenDigest: string;
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceUserRole;
  isMaster: boolean;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string;
}

export interface WorkspacePublicUser {
  id: string;
  name: string;
  email: string;
  role: WorkspaceUserRole;
  status: WorkspaceStaffStatus;
  isMaster: boolean;
  pinEnabled: boolean;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  notes: string;
  approvedByEmail: string;
  approvedAt: string;
  lastLoginAt: string;
}

export interface WorkspacePublicSession {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceUserRole;
  isMaster: boolean;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface PendingMfaChallenge {
  challengeToken: string;
  userId: string;
  expiresAtMs: number;
  userAgent: string;
}

interface LoginAttemptTracker {
  failures: number;
  lockedUntilMs: number;
  firstFailureMs: number;
}

interface WorkspaceStoreDisk {
  version: 1;
  businessName: string;
  ownerEmail: string;
  users: WorkspaceUserRecord[];
  sessions: WorkspaceSessionRecord[];
  workspaceState: Record<string, unknown> | null;
}

const MASTER_USER_ID = 'usr_owner_master';
const DEFAULT_MASTER_EMAIL = 'tarcisiodmt@gmail.com';
const SECONDARY_MASTER_EMAIL = 'tmdojr@gmail.com';
const RESERVED_MASTER_EMAILS = new Set([DEFAULT_MASTER_EMAIL, SECONDARY_MASTER_EMAIL]);
// Precomputed salted scrypt digests for the fixed, immutable Master credentials (never store plaintext)
const FIXED_MASTER_PASSWORD_SALT = '35eb0cc51bd7309b947ea54c9ca5688e';
const FIXED_MASTER_PASSWORD_HASH =
  '88df9cf69f2453a0da0f31bc50bac89f5468cad5e134bfaaa92e8e3cf5e37ea8824255ed086a37ab3ec6f4ec8a63dda2570be07f4503f52161163fd9f8599c85';
const FIXED_MASTER_PIN_SALT = 'c86640feb30bddeb0de0d2edf8ac935e';
const FIXED_MASTER_PIN_HASH =
  '9c822708b68537b7d6bf3249fe361c71351342950a8b1563739d5463022648dbfb984a787bb0bfe12e13300138545911b2935543a993af0ff41582504277b8c1';
const MAX_STAFF_ACCOUNTS = 5;
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MFA_CHALLENGE_TTL_MS = 1000 * 60 * 5; // 5 minutes
const RATE_LIMIT_WINDOW_MS = 1000 * 60 * 10; // 10 minutes
const MAX_LOGIN_FAILURES = 5;

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 200) : '';
}

function normalizePin(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.replace(/[^a-zA-Z0-9]/g, '').trim().toLowerCase().slice(0, 16)
    : '';
}

function scryptHash(secret: string, saltHex: string): string {
  return crypto.scryptSync(secret, saltHex, 64).toString('hex');
}

function createSaltedSecretHash(secret: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: scryptHash(secret, salt) };
}

function verifySaltedSecretHash(secret: string, salt: string, expectedHash: string): boolean {
  if (!secret || !salt || !expectedHash) return false;
  try {
    const computed = Buffer.from(scryptHash(secret, salt), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

export class WorkspaceAuthStore {
  private readonly storePath: string;
  private readonly tokenSecret: Buffer;
  private readonly pendingChallenges = new Map<string, PendingMfaChallenge>();
  private readonly loginAttempts = new Map<string, LoginAttemptTracker>();
  private data: WorkspaceStoreDisk;

  constructor(options?: { dataDir?: string; sessionSecret?: string }) {
    const baseDir = path.resolve(
      options?.dataDir || process.env.BOUTIQUE_DATA_DIR || path.join(process.cwd(), '.data')
    );
    fs.mkdirSync(baseDir, { recursive: true });
    this.storePath = path.resolve(baseDir, 'boutique-workspace-auth.json');
    if (!this.storePath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid workspace data directory path.');
    }
    const envSecret = options?.sessionSecret || process.env.SESSION_SECRET || '';
    this.tokenSecret = envSecret
      ? crypto.createHash('sha256').update(envSecret).digest()
      : crypto.randomBytes(32);
    this.data = this.loadFromDisk();
    this.ensureImmutableMasterUser();
  }

  private loadFromDisk(): WorkspaceStoreDisk {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<WorkspaceStoreDisk>;
        return {
          version: 1,
          businessName: typeof parsed.businessName === 'string' && parsed.businessName.trim()
            ? parsed.businessName.trim()
            : 'Toque Final Boutique',
          ownerEmail: DEFAULT_MASTER_EMAIL,
          users: Array.isArray(parsed.users) ? parsed.users : [],
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          workspaceState:
            parsed.workspaceState && typeof parsed.workspaceState === 'object'
              ? parsed.workspaceState
              : null,
        };
      }
    } catch {
      // Corrupt or unreadable disk cache falls back to clean store
    }
    return {
      version: 1,
      businessName: 'Toque Final Boutique',
      ownerEmail: DEFAULT_MASTER_EMAIL,
      users: [],
      sessions: [],
      workspaceState: null,
    };
  }

  private ensureImmutableMasterUser(): void {
    const nowIso = new Date().toISOString();
    const existingMaster = this.data.users.find(
      (u) => u.id === MASTER_USER_ID || (u.isMaster && u.email === DEFAULT_MASTER_EMAIL)
    );
    const staffOnly = this.data.users
      .filter((u) => !u.isMaster && !RESERVED_MASTER_EMAILS.has(normalizeEmail(u.email)))
      .map((u) => ({
        ...u,
        isMaster: false,
        role: (u.role === 'gerente' || u.role === 'caixa' ? u.role : 'vendedora') as WorkspaceUserRole,
      }));

    const masterRecord: WorkspaceUserRecord = {
      id: MASTER_USER_ID,
      name: 'Proprietária Toque Final (Mestre)',
      email: DEFAULT_MASTER_EMAIL,
      role: 'dono_gestor',
      status: 'aprovado',
      isMaster: true,
      passwordSalt: FIXED_MASTER_PASSWORD_SALT,
      passwordHash: FIXED_MASTER_PASSWORD_HASH,
      pinEnabled: true,
      pinSalt: FIXED_MASTER_PIN_SALT,
      pinHash: FIXED_MASTER_PIN_HASH,
      commissionPercent: 0,
      monthlyGoal: 0,
      whatsapp: existingMaster?.whatsapp || '',
      notes: 'Conta Mestre fixa e imutável (e-mail, senha e PIN pré-configurados no sistema).',
      approvedByEmail: DEFAULT_MASTER_EMAIL,
      approvedAt: existingMaster?.approvedAt || nowIso,
      lastLoginAt: existingMaster?.lastLoginAt || '',
      createdAt: existingMaster?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const masterChanged =
      !existingMaster ||
      existingMaster.id !== MASTER_USER_ID ||
      existingMaster.email !== DEFAULT_MASTER_EMAIL ||
      existingMaster.passwordHash !== FIXED_MASTER_PASSWORD_HASH ||
      existingMaster.pinHash !== FIXED_MASTER_PIN_HASH ||
      existingMaster.role !== 'dono_gestor' ||
      existingMaster.status !== 'aprovado' ||
      !existingMaster.isMaster ||
      !existingMaster.pinEnabled ||
      this.data.ownerEmail !== DEFAULT_MASTER_EMAIL ||
      staffOnly.length !== this.data.users.filter((u) => !u.isMaster).length;

    this.data.ownerEmail = DEFAULT_MASTER_EMAIL;
    this.data.users = [masterRecord, ...staffOnly];
    if (masterChanged || !fs.existsSync(this.storePath)) {
      this.saveToDisk();
    }
  }

  private saveToDisk(): void {
    const tmpPath = `${this.storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.storePath);
  }

  private hashToken(token: string): string {
    return crypto.createHmac('sha256', this.tokenSecret).update(token).digest('hex');
  }

  private findOwnerRecord(): WorkspaceUserRecord {
    const found = this.data.users.find((u) => u.id === MASTER_USER_ID && u.isMaster);
    if (!found) {
      this.ensureImmutableMasterUser();
      return this.data.users.find((u) => u.id === MASTER_USER_ID && u.isMaster)!;
    }
    return found;
  }

  private toPublicUser(user: WorkspaceUserRecord): WorkspacePublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      isMaster: user.isMaster,
      pinEnabled: user.pinEnabled,
      commissionPercent: user.commissionPercent,
      monthlyGoal: user.monthlyGoal,
      whatsapp: user.whatsapp,
      notes: user.notes,
      approvedByEmail: user.approvedByEmail,
      approvedAt: user.approvedAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  private pruneExpiredSessions(): void {
    const nowMs = Date.now();
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(
      (s) => !s.revokedAt && Date.parse(s.expiresAt) > nowMs
    );
    if (this.data.sessions.length !== before) {
      this.saveToDisk();
    }
    for (const [key, ch] of this.pendingChallenges.entries()) {
      if (ch.expiresAtMs <= nowMs) this.pendingChallenges.delete(key);
    }
  }

  public getAuthStatus(): {
    hasOwner: boolean;
    setupRequired: boolean;
    envMasterConfigured: boolean;
    masterImmutable: boolean;
    defaultOwnerEmail: string;
    businessName: string;
    staffCount: number;
    maxStaff: number;
  } {
    this.findOwnerRecord();
    return {
      hasOwner: true,
      setupRequired: false,
      envMasterConfigured: false,
      masterImmutable: true,
      defaultOwnerEmail: DEFAULT_MASTER_EMAIL,
      businessName: this.data.businessName,
      staffCount: this.data.users.filter((u) => !u.isMaster).length,
      maxStaff: MAX_STAFF_ACCOUNTS,
    };
  }

  public setupInitialOwner(_input: {
    email: string;
    name: string;
    password: string;
    pin?: string;
    businessName?: string;
    userAgent?: string;
  }): never {
    throw new WorkspaceAuthError(
      403,
      `A Conta Mestre (${DEFAULT_MASTER_EMAIL}) é fixa e não pode ser cadastrada ou alterada. Utilize apenas o login com a senha e PIN configurados.`
    );
  }

  private assertNotRateLimited(attemptKey: string): void {
    const tracker = this.loginAttempts.get(attemptKey);
    if (!tracker) return;
    const nowMs = Date.now();
    if (tracker.lockedUntilMs > nowMs) {
      const waitSec = Math.max(1, Math.ceil((tracker.lockedUntilMs - nowMs) / 1000));
      throw new WorkspaceAuthError(
        429,
        `Muitas tentativas de login. Aguarde ${waitSec}s antes de tentar novamente.`
      );
    }
    if (nowMs - tracker.firstFailureMs > RATE_LIMIT_WINDOW_MS) {
      this.loginAttempts.delete(attemptKey);
    }
  }

  private recordLoginFailure(attemptKey: string): void {
    const nowMs = Date.now();
    const existing = this.loginAttempts.get(attemptKey);
    if (!existing || nowMs - existing.firstFailureMs > RATE_LIMIT_WINDOW_MS) {
      this.loginAttempts.set(attemptKey, {
        failures: 1,
        firstFailureMs: nowMs,
        lockedUntilMs: 0,
      });
      return;
    }
    const failures = existing.failures + 1;
    const lockDurationMs =
      failures >= MAX_LOGIN_FAILURES
        ? Math.min(1000 * 60 * 15, 1000 * 30 * Math.pow(2, failures - MAX_LOGIN_FAILURES))
        : 0;
    this.loginAttempts.set(attemptKey, {
      failures,
      firstFailureMs: existing.firstFailureMs,
      lockedUntilMs: lockDurationMs > 0 ? nowMs + lockDurationMs : 0,
    });
  }

  private createSession(user: WorkspaceUserRecord, userAgent: string): {
    token: string;
    session: WorkspacePublicSession;
  } {
    this.pruneExpiredSessions();
    const rawToken = `tfw_${crypto.randomBytes(32).toString('base64url')}`;
    const now = new Date();
    const expires = new Date(now.getTime() + SESSION_TTL_MS);
    const record: WorkspaceSessionRecord = {
      id: `ses_${crypto.randomBytes(8).toString('hex')}`,
      tokenDigest: this.hashToken(rawToken),
      userId: user.id,
      email: user.email,
      displayName: user.name,
      role: user.role,
      isMaster: user.isMaster,
      userAgent: (userAgent || '').slice(0, 180),
      createdAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      revokedAt: '',
    };
    this.data.sessions = [record, ...this.data.sessions].slice(0, 50);
    this.saveToDisk();
    return {
      token: rawToken,
      session: {
        id: record.id,
        userId: record.userId,
        email: record.email,
        displayName: record.displayName,
        role: record.role,
        isMaster: record.isMaster,
        userAgent: record.userAgent,
        createdAt: record.createdAt,
        lastSeenAt: record.lastSeenAt,
        expiresAt: record.expiresAt,
        isCurrent: true,
      },
    };
  }

  public loginWithPassword(input: {
    email: string;
    password: string;
    pin?: string;
    clientKey?: string;
    userAgent?: string;
  }):
    | {
        mfaRequired: true;
        challengeToken: string;
        user: WorkspacePublicUser;
      }
    | {
        mfaRequired: false;
        token: string;
        session: WorkspacePublicSession;
        user: WorkspacePublicUser;
      } {
    const email = normalizeEmail(input.email);
    const password = String(input.password || '');
    const suppliedPin = normalizePin(input.pin || '');
    const attemptKey = `${input.clientKey || 'local'}::${email || 'unknown'}`;
    this.assertNotRateLimited(attemptKey);

    if (!email || !password) {
      this.recordLoginFailure(attemptKey);
      throw new WorkspaceAuthError(400, 'Informe seu e-mail e senha para entrar.');
    }

    this.ensureImmutableMasterUser();
    let user: WorkspaceUserRecord;

    if (email === DEFAULT_MASTER_EMAIL) {
      if (
        !verifySaltedSecretHash(
          password,
          FIXED_MASTER_PASSWORD_SALT,
          FIXED_MASTER_PASSWORD_HASH
        )
      ) {
        this.recordLoginFailure(attemptKey);
        throw new WorkspaceAuthError(401, 'Senha da Conta Mestre inválida.');
      }
      user = this.findOwnerRecord();
    } else {
      const foundStaff = this.data.users.find((u) => !u.isMaster && u.email === email);
      if (!foundStaff) {
        this.recordLoginFailure(attemptKey);
        throw new WorkspaceAuthError(
          401,
          'E-mail ou senha inválidos, ou acesso ainda não cadastrado pela Conta Mestre.'
        );
      }
      if (foundStaff.status === 'bloqueado') {
        throw new WorkspaceAuthError(403, 'Seu acesso foi bloqueado pela Conta Mestre.');
      }
      if (foundStaff.status === 'pendente') {
        throw new WorkspaceAuthError(
          403,
          `Seu cadastro está pendente de liberação pela Conta Mestre (${DEFAULT_MASTER_EMAIL}).`
        );
      }
      if (!verifySaltedSecretHash(password, foundStaff.passwordSalt, foundStaff.passwordHash)) {
        this.recordLoginFailure(attemptKey);
        throw new WorkspaceAuthError(401, 'E-mail ou senha inválidos.');
      }
      user = foundStaff;
    }

    this.loginAttempts.delete(attemptKey);

    const mfaEnabled = user.isMaster || user.pinEnabled;
    if (mfaEnabled) {
      if (suppliedPin) {
        const pinValid = user.isMaster
          ? verifySaltedSecretHash(suppliedPin, FIXED_MASTER_PIN_SALT, FIXED_MASTER_PIN_HASH)
          : verifySaltedSecretHash(suppliedPin, user.pinSalt, user.pinHash);
        if (!pinValid) {
          this.recordLoginFailure(attemptKey);
          throw new WorkspaceAuthError(401, 'PIN de segurança inválido.');
        }
      } else {
        const challengeToken = `mfa_${crypto.randomBytes(24).toString('base64url')}`;
        this.pendingChallenges.set(challengeToken, {
          challengeToken,
          userId: user.id,
          expiresAtMs: Date.now() + MFA_CHALLENGE_TTL_MS,
          userAgent: input.userAgent || '',
        });
        return {
          mfaRequired: true,
          challengeToken,
          user: this.toPublicUser(user),
        };
      }
    }

    user.lastLoginAt = new Date().toISOString();
    user.updatedAt = user.lastLoginAt;
    this.saveToDisk();

    const issued = this.createSession(user, input.userAgent || '');
    return {
      mfaRequired: false,
      token: issued.token,
      session: issued.session,
      user: this.toPublicUser(user),
    };
  }

  public verifyMfaChallenge(input: {
    challengeToken: string;
    pin: string;
    clientKey?: string;
  }): {
    token: string;
    session: WorkspacePublicSession;
    user: WorkspacePublicUser;
  } {
    const chToken = String(input.challengeToken || '').trim();
    const pin = normalizePin(input.pin);
    const challenge = this.pendingChallenges.get(chToken);
    if (!challenge || challenge.expiresAtMs <= Date.now()) {
      this.pendingChallenges.delete(chToken);
      throw new WorkspaceAuthError(401, 'Desafio de verificação MFA expirado. Faça login novamente.');
    }
    const user = this.data.users.find((u) => u.id === challenge.userId);
    if (!user || user.status !== 'aprovado') {
      this.pendingChallenges.delete(chToken);
      throw new WorkspaceAuthError(403, 'Conta indisponível ou bloqueada.');
    }

    const attemptKey = `${input.clientKey || 'local'}::mfa::${user.email}`;
    this.assertNotRateLimited(attemptKey);

    const pinOk = user.isMaster
      ? verifySaltedSecretHash(pin, FIXED_MASTER_PIN_SALT, FIXED_MASTER_PIN_HASH)
      : verifySaltedSecretHash(pin, user.pinSalt, user.pinHash);

    if (!pinOk) {
      this.recordLoginFailure(attemptKey);
      throw new WorkspaceAuthError(401, 'PIN / código MFA inválido.');
    }

    this.loginAttempts.delete(attemptKey);
    this.pendingChallenges.delete(chToken);
    user.lastLoginAt = new Date().toISOString();
    user.updatedAt = user.lastLoginAt;
    this.saveToDisk();

    const issued = this.createSession(user, challenge.userAgent);
    return {
      token: issued.token,
      session: issued.session,
      user: this.toPublicUser(user),
    };
  }

  public verifyMasterPin(pinInput: string, clientKey = 'local'): boolean {
    const attemptKey = `${clientKey}::verify-master-pin`;
    this.assertNotRateLimited(attemptKey);
    const pin = normalizePin(pinInput);
    const ok = verifySaltedSecretHash(pin, FIXED_MASTER_PIN_SALT, FIXED_MASTER_PIN_HASH);
    if (!ok) {
      this.recordLoginFailure(attemptKey);
      throw new WorkspaceAuthError(401, 'PIN da Conta Mestre incorreto.');
    }
    this.loginAttempts.delete(attemptKey);
    return true;
  }

  public registerStaffRequest(input: {
    name: string;
    email: string;
    password: string;
    role?: string;
    pin?: string;
    whatsapp?: string;
    notes?: string;
    clientKey?: string;
  }): WorkspacePublicUser {
    const attemptKey = `${input.clientKey || 'local'}::register-staff`;
    this.assertNotRateLimited(attemptKey);

    const name = String(input.name || '').trim().slice(0, 120);
    const email = normalizeEmail(input.email);
    const password = String(input.password || '');
    const pin = normalizePin(input.pin || '');
    const requestedRole = String(input.role || 'vendedora').trim().toLowerCase();

    if (RESERVED_MASTER_EMAILS.has(email)) {
      this.recordLoginFailure(attemptKey);
      throw new WorkspaceAuthError(
        403,
        `A Conta Mestre (${DEFAULT_MASTER_EMAIL}) é fixa e não pode ser recadastrada. Este cadastro é exclusivo para colaboradoras abaixo da Conta Mestre.`
      );
    }
    if (requestedRole === 'dono_gestor' || requestedRole === 'master' || requestedRole === 'admin') {
      throw new WorkspaceAuthError(
        403,
        'Não é permitido criar contas de nível Mestre/Proprietária. Selecione Vendedora, Gerente ou Caixa.'
      );
    }

    const currentStaff = this.data.users.filter((u) => !u.isMaster);
    if (currentStaff.length >= MAX_STAFF_ACCOUNTS) {
      throw new WorkspaceAuthError(
        400,
        `Limite máximo de ${MAX_STAFF_ACCOUNTS} funcionárias já preenchido na loja.`
      );
    }

    if (name.length < 2) {
      throw new WorkspaceAuthError(400, 'Informe seu nome completo.');
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new WorkspaceAuthError(400, 'Informe um e-mail válido.');
    }
    if (this.data.users.some((u) => u.email === email)) {
      throw new WorkspaceAuthError(409, `O e-mail ${email} já possui cadastro ou solicitação.`);
    }
    if (password.length < 6 || password.length > 128) {
      throw new WorkspaceAuthError(400, 'Defina uma senha com entre 6 e 128 caracteres.');
    }
    if (pin && (pin.length < 4 || pin.length > 16)) {
      throw new WorkspaceAuthError(400, 'O PIN opcional deve ter entre 4 e 16 caracteres.');
    }

    const allowedRole: Exclude<WorkspaceUserRole, 'dono_gestor'> =
      requestedRole === 'gerente' || requestedRole === 'caixa' ? requestedRole : 'vendedora';

    const nowIso = new Date().toISOString();
    const passCreds = createSaltedSecretHash(password);
    const pinCreds = pin ? createSaltedSecretHash(pin) : { salt: '', hash: '' };

    const created: WorkspaceUserRecord = {
      id: `usr_staff_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      role: allowedRole,
      status: 'pendente',
      isMaster: false,
      passwordSalt: passCreds.salt,
      passwordHash: passCreds.hash,
      pinEnabled: Boolean(pin),
      pinSalt: pinCreds.salt,
      pinHash: pinCreds.hash,
      commissionPercent: allowedRole === 'vendedora' ? 5 : 0,
      monthlyGoal: allowedRole === 'vendedora' ? 18000 : 0,
      whatsapp: String(input.whatsapp || '').trim().slice(0, 30),
      notes:
        String(input.notes || '').trim().slice(0, 300) ||
        'Auto-cadastro de equipe aguardando liberação da Conta Mestre.',
      approvedByEmail: '',
      approvedAt: '',
      lastLoginAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.data.users.push(created);
    this.saveToDisk();
    return this.toPublicUser(created);
  }

  public verifySessionToken(rawToken: string): {
    session: WorkspaceSessionRecord;
    user: WorkspaceUserRecord;
  } | null {
    if (!rawToken || !rawToken.startsWith('tfw_')) return null;
    this.pruneExpiredSessions();
    const digest = this.hashToken(rawToken);
    const session = this.data.sessions.find(
      (s) => s.tokenDigest === digest && !s.revokedAt && Date.parse(s.expiresAt) > Date.now()
    );
    if (!session) return null;
    const user = this.data.users.find((u) => u.id === session.userId);
    if (!user || user.status !== 'aprovado') return null;
    session.lastSeenAt = new Date().toISOString();
    return { session, user };
  }

  public revokeSessionByToken(rawToken: string): boolean {
    const verified = this.verifySessionToken(rawToken);
    if (!verified) return false;
    verified.session.revokedAt = new Date().toISOString();
    this.saveToDisk();
    return true;
  }

  public listActiveSessions(requester: {
    user: WorkspaceUserRecord;
    currentSessionId: string;
  }): WorkspacePublicSession[] {
    this.pruneExpiredSessions();
    return this.data.sessions
      .filter((s) => requester.user.isMaster || s.userId === requester.user.id)
      .map((s) => ({
        id: s.id,
        userId: s.userId,
        email: s.email,
        displayName: s.displayName,
        role: s.role,
        isMaster: s.isMaster,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        expiresAt: s.expiresAt,
        isCurrent: s.id === requester.currentSessionId,
      }));
  }

  public revokeSessionById(requester: WorkspaceUserRecord, sessionId: string): boolean {
    const target = this.data.sessions.find((s) => s.id === sessionId);
    if (!target) return false;
    if (!requester.isMaster && target.userId !== requester.id) {
      throw new WorkspaceAuthError(403, 'Sem permissão para encerrar sessão de outro usuário.');
    }
    target.revokedAt = new Date().toISOString();
    this.saveToDisk();
    return true;
  }

  public listStaffAccounts(requester: WorkspaceUserRecord): WorkspacePublicUser[] {
    if (!requester.isMaster && requester.role !== 'gerente') {
      throw new WorkspaceAuthError(403, 'Somente a Conta Mestre ou Gerente pode consultar acessos da equipe.');
    }
    return this.data.users.filter((u) => !u.isMaster).map((u) => this.toPublicUser(u));
  }

  public createStaffAccount(
    requester: WorkspaceUserRecord,
    input: {
      name: string;
      email: string;
      password: string;
      role: Exclude<WorkspaceUserRole, 'dono_gestor'>;
      pin?: string;
      commissionPercent?: number;
      monthlyGoal?: number;
      whatsapp?: string;
      status?: WorkspaceStaffStatus;
      notes?: string;
    }
  ): WorkspacePublicUser {
    if (!requester.isMaster) {
      throw new WorkspaceAuthError(403, 'Apenas a Conta Mestre pode cadastrar e liberar acessos da equipe.');
    }
    const currentStaff = this.data.users.filter((u) => !u.isMaster);
    if (currentStaff.length >= MAX_STAFF_ACCOUNTS) {
      throw new WorkspaceAuthError(400, `Limite máximo de ${MAX_STAFF_ACCOUNTS} funcionárias atingido.`);
    }
    const name = String(input.name || '').trim().slice(0, 120);
    const email = normalizeEmail(input.email);
    const password = String(input.password || '');
    const pin = normalizePin(input.pin || '');
    if (RESERVED_MASTER_EMAILS.has(email) || (input.role as string) === 'dono_gestor') {
      throw new WorkspaceAuthError(
        403,
        'A Conta Mestre é única e imutável; cadastre apenas funcionárias abaixo dela.'
      );
    }
    if (name.length < 2) {
      throw new WorkspaceAuthError(400, 'Informe o nome da colaboradora.');
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new WorkspaceAuthError(400, 'Informe um e-mail válido.');
    }
    if (this.data.users.some((u) => u.email === email)) {
      throw new WorkspaceAuthError(409, `O e-mail ${email} já está cadastrado.`);
    }
    if (password.length < 6 || password.length > 128) {
      throw new WorkspaceAuthError(400, 'Defina uma senha inicial com pelo menos 6 caracteres.');
    }
    if (pin && (pin.length < 4 || pin.length > 16)) {
      throw new WorkspaceAuthError(400, 'O PIN opcional deve ter entre 4 e 16 caracteres.');
    }

    const allowedRole: WorkspaceUserRole =
      input.role === 'gerente' || input.role === 'caixa' ? input.role : 'vendedora';
    const status: WorkspaceStaffStatus =
      input.status === 'pendente' || input.status === 'bloqueado' ? input.status : 'aprovado';

    const nowIso = new Date().toISOString();
    const passCreds = createSaltedSecretHash(password);
    const pinCreds = pin ? createSaltedSecretHash(pin) : { salt: '', hash: '' };
    const created: WorkspaceUserRecord = {
      id: `usr_staff_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      role: allowedRole,
      status,
      isMaster: false,
      passwordSalt: passCreds.salt,
      passwordHash: passCreds.hash,
      pinEnabled: Boolean(pin),
      pinSalt: pinCreds.salt,
      pinHash: pinCreds.hash,
      commissionPercent: Math.max(0, Math.min(100, Number(input.commissionPercent) || 5)),
      monthlyGoal: Math.max(0, Number(input.monthlyGoal) || 18000),
      whatsapp: String(input.whatsapp || '').trim().slice(0, 30),
      notes: String(input.notes || '').trim().slice(0, 300),
      approvedByEmail: status === 'aprovado' ? requester.email : '',
      approvedAt: status === 'aprovado' ? nowIso : '',
      lastLoginAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.data.users.push(created);
    this.saveToDisk();
    return this.toPublicUser(created);
  }

  public updateStaffAccount(
    requester: WorkspaceUserRecord,
    staffId: string,
    patch: {
      status?: WorkspaceStaffStatus;
      role?: Exclude<WorkspaceUserRole, 'dono_gestor'>;
      newPassword?: string;
      pin?: string;
      disablePin?: boolean;
      commissionPercent?: number;
      monthlyGoal?: number;
      notes?: string;
    }
  ): WorkspacePublicUser {
    if (!requester.isMaster) {
      throw new WorkspaceAuthError(403, 'Apenas a Conta Mestre pode alterar permissões da equipe.');
    }
    if (staffId === MASTER_USER_ID) {
      throw new WorkspaceAuthError(403, 'A Conta Mestre é fixa e não pode ser alterada.');
    }
    const target = this.data.users.find((u) => u.id === staffId);
    if (!target) {
      throw new WorkspaceAuthError(404, 'Conta da colaboradora não encontrada.');
    }
    if (target.isMaster || RESERVED_MASTER_EMAILS.has(normalizeEmail(target.email))) {
      throw new WorkspaceAuthError(403, 'A Conta Mestre é fixa e não pode ser alterada.');
    }

    const nowIso = new Date().toISOString();
    if (patch.status && (patch.status === 'aprovado' || patch.status === 'bloqueado' || patch.status === 'pendente')) {
      target.status = patch.status;
      if (patch.status === 'aprovado') {
        target.approvedByEmail = requester.email;
        target.approvedAt = nowIso;
      } else {
        // Immediately revoke active sessions if blocked/pending
        this.data.sessions.forEach((s) => {
          if (s.userId === target.id && !s.revokedAt) {
            s.revokedAt = nowIso;
          }
        });
      }
    }
    if (patch.role && (patch.role === 'gerente' || patch.role === 'vendedora' || patch.role === 'caixa')) {
      target.role = patch.role;
      this.data.sessions.forEach((s) => {
        if (s.userId === target.id && !s.revokedAt) {
          s.role = target.role;
        }
      });
    }
    if (typeof patch.newPassword === 'string' && patch.newPassword.length > 0) {
      if (patch.newPassword.length < 6) {
        throw new WorkspaceAuthError(400, 'A nova senha deve ter pelo menos 6 caracteres.');
      }
      const nextPass = createSaltedSecretHash(patch.newPassword);
      target.passwordSalt = nextPass.salt;
      target.passwordHash = nextPass.hash;
    }
    if (patch.disablePin) {
      target.pinEnabled = false;
      target.pinSalt = '';
      target.pinHash = '';
    } else if (typeof patch.pin === 'string' && patch.pin.trim()) {
      const cleanPin = normalizePin(patch.pin);
      if (cleanPin.length < 4) {
        throw new WorkspaceAuthError(400, 'O PIN deve ter pelo menos 4 caracteres.');
      }
      const nextPin = createSaltedSecretHash(cleanPin);
      target.pinEnabled = true;
      target.pinSalt = nextPin.salt;
      target.pinHash = nextPin.hash;
    }
    if (typeof patch.commissionPercent === 'number' && Number.isFinite(patch.commissionPercent)) {
      target.commissionPercent = Math.max(0, Math.min(100, patch.commissionPercent));
    }
    if (typeof patch.monthlyGoal === 'number' && Number.isFinite(patch.monthlyGoal)) {
      target.monthlyGoal = Math.max(0, patch.monthlyGoal);
    }
    if (typeof patch.notes === 'string') {
      target.notes = patch.notes.trim().slice(0, 300);
    }
    target.updatedAt = nowIso;
    this.saveToDisk();
    return this.toPublicUser(target);
  }

  public deleteStaffAccount(requester: WorkspaceUserRecord, staffId: string): boolean {
    if (!requester.isMaster) {
      throw new WorkspaceAuthError(403, 'Apenas a Conta Mestre pode excluir contas da equipe.');
    }
    if (staffId === MASTER_USER_ID) {
      throw new WorkspaceAuthError(403, 'A Conta Mestre é fixa e não pode ser excluída.');
    }
    const existing = this.data.users.find((u) => u.id === staffId);
    if (!existing) return false;
    if (existing.isMaster || RESERVED_MASTER_EMAILS.has(normalizeEmail(existing.email))) {
      throw new WorkspaceAuthError(403, 'A Conta Mestre é fixa e não pode ser excluída.');
    }
    const idx = this.data.users.indexOf(existing);
    this.data.users.splice(idx, 1);
    const nowIso = new Date().toISOString();
    this.data.sessions.forEach((s) => {
      if (s.userId === existing.id && !s.revokedAt) s.revokedAt = nowIso;
    });
    this.saveToDisk();
    return true;
  }

  public getWorkspaceState(): Record<string, unknown> | null {
    return this.data.workspaceState;
  }

  public saveWorkspaceState(state: Record<string, unknown>): void {
    this.data.workspaceState = state;
    if (
      state.profile &&
      typeof state.profile === 'object' &&
      'businessName' in state.profile &&
      typeof (state.profile as { businessName?: unknown }).businessName === 'string'
    ) {
      const nextName = (state.profile as { businessName: string }).businessName.trim();
      if (nextName) this.data.businessName = nextName.slice(0, 120);
    }
    this.saveToDisk();
  }
}
