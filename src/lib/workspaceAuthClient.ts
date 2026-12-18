import { auth } from './firebase';
import {
  AuthorizedSellerAccount,
  SellerAccessStatus,
  UserRoleMode,
} from '../types/finance';

export interface WorkspaceAuthStatusResponse {
  hasOwner: boolean;
  setupRequired: boolean;
  envMasterConfigured: boolean;
  masterImmutable?: boolean;
  defaultOwnerEmail: string;
  businessName: string;
  staffCount: number;
  maxStaff: number;
}

export interface WorkspacePublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRoleMode;
  status: SellerAccessStatus;
  isMaster: boolean;
  pinEnabled: boolean;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  notes?: string;
  approvedByEmail?: string;
  approvedAt?: string;
  lastLoginAt?: string;
}

export interface WorkspacePublicSession {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: UserRoleMode;
  isMaster: boolean;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export type WorkspaceLoginResponse =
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
    };

// Kept strictly in runtime memory (never persisted to browser storage).
let inMemoryWorkspaceToken: string | null = null;

export function getWorkspaceSessionToken(): string | null {
  return inMemoryWorkspaceToken;
}

export function setWorkspaceSessionToken(token: string | null): void {
  inMemoryWorkspaceToken = token && token.startsWith('tfw_') ? token : null;
}

export async function getActiveApiAuthToken(): Promise<string | null> {
  if (inMemoryWorkspaceToken) {
    return inMemoryWorkspaceToken;
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    return currentUser.getIdToken();
  }
  return null;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Erro na requisição (${res.status}).`;
    throw new Error(msg);
  }
  return data as T;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (inMemoryWorkspaceToken) {
    headers.Authorization = `Bearer ${inMemoryWorkspaceToken}`;
  }
  return headers;
}

export async function fetchWorkspaceAuthStatus(): Promise<WorkspaceAuthStatusResponse> {
  const res = await fetch('/api/auth/status', { cache: 'no-store' });
  return parseJsonOrThrow<WorkspaceAuthStatusResponse>(res);
}

export async function registerWorkspaceStaff(input: {
  name: string;
  email: string;
  password: string;
  role: Exclude<UserRoleMode, 'dono_gestor'>;
  pin?: string;
  whatsapp?: string;
  notes?: string;
}): Promise<{
  staff: WorkspacePublicUser;
  message: string;
}> {
  const res = await fetch('/api/auth/register-staff', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ staff: WorkspacePublicUser; message: string }>(res);
}

export async function verifyWorkspaceMasterPin(pin: string): Promise<boolean> {
  if (!inMemoryWorkspaceToken) return false;
  const res = await fetch('/api/auth/verify-master-pin', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ pin }),
  });
  if (res.status === 401) return false;
  const data = await parseJsonOrThrow<{ ok: boolean }>(res);
  return Boolean(data.ok);
}

export async function loginWorkspaceAccount(input: {
  email: string;
  password: string;
  pin?: string;
}): Promise<WorkspaceLoginResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<WorkspaceLoginResponse>(res);
  if (!data.mfaRequired) {
    setWorkspaceSessionToken(data.token);
  }
  return data;
}

export async function verifyWorkspaceMfa(input: {
  challengeToken: string;
  pin: string;
}): Promise<{
  token: string;
  session: WorkspacePublicSession;
  user: WorkspacePublicUser;
}> {
  const res = await fetch('/api/auth/mfa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{
    token: string;
    session: WorkspacePublicSession;
    user: WorkspacePublicUser;
  }>(res);
  setWorkspaceSessionToken(data.token);
  return data;
}

export async function fetchCurrentWorkspaceUser(): Promise<{
  session: WorkspacePublicSession;
  user: WorkspacePublicUser;
} | null> {
  if (!inMemoryWorkspaceToken) return null;
  const res = await fetch('/api/auth/me', {
    headers: authHeaders(),
    cache: 'no-store',
  });
  if (res.status === 401) {
    setWorkspaceSessionToken(null);
    return null;
  }
  return parseJsonOrThrow<{ session: WorkspacePublicSession; user: WorkspacePublicUser }>(res);
}

export async function logoutWorkspaceAccount(): Promise<void> {
  const token = inMemoryWorkspaceToken;
  setWorkspaceSessionToken(null);
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Token already cleared locally
  }
}

export async function fetchWorkspaceSessions(): Promise<WorkspacePublicSession[]> {
  if (!inMemoryWorkspaceToken) return [];
  const res = await fetch('/api/auth/sessions', {
    headers: authHeaders(),
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ sessions: WorkspacePublicSession[] }>(res);
  return data.sessions || [];
}

export async function revokeWorkspaceSession(sessionId: string): Promise<void> {
  const res = await fetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: 'POST',
    headers: authHeaders(),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function fetchWorkspaceStaff(ownerUid = 'workspace'): Promise<AuthorizedSellerAccount[]> {
  if (!inMemoryWorkspaceToken) return [];
  const res = await fetch('/api/auth/staff', {
    headers: authHeaders(),
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ staff: WorkspacePublicUser[] }>(res);
  return (data.staff || []).map((u) => toAuthorizedSellerAccount(u, ownerUid));
}

export async function createWorkspaceStaff(
  input: {
    name: string;
    email: string;
    password: string;
    role: Exclude<UserRoleMode, 'dono_gestor'>;
    pin?: string;
    commissionPercent: number;
    monthlyGoal: number;
    whatsapp: string;
    status: SellerAccessStatus;
    notes: string;
  },
  ownerUid = 'workspace'
): Promise<AuthorizedSellerAccount> {
  const res = await fetch('/api/auth/staff', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ staff: WorkspacePublicUser }>(res);
  return toAuthorizedSellerAccount(data.staff, ownerUid);
}

export async function updateWorkspaceStaff(
  staffId: string,
  patch: {
    status?: SellerAccessStatus;
    role?: Exclude<UserRoleMode, 'dono_gestor'>;
    newPassword?: string;
    pin?: string;
    disablePin?: boolean;
    commissionPercent?: number;
    monthlyGoal?: number;
    notes?: string;
  },
  ownerUid = 'workspace'
): Promise<AuthorizedSellerAccount> {
  const res = await fetch(`/api/auth/staff/${encodeURIComponent(staffId)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ staff: WorkspacePublicUser }>(res);
  return toAuthorizedSellerAccount(data.staff, ownerUid);
}

export async function deleteWorkspaceStaff(staffId: string): Promise<void> {
  const res = await fetch(`/api/auth/staff/${encodeURIComponent(staffId)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function fetchWorkspaceState(): Promise<Record<string, unknown> | null> {
  if (!inMemoryWorkspaceToken) return null;
  const res = await fetch('/api/auth/workspace-state', {
    headers: authHeaders(),
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ state: Record<string, unknown> | null }>(res);
  return data.state ?? null;
}

export async function saveWorkspaceStateRemote(state: Record<string, unknown>): Promise<void> {
  if (!inMemoryWorkspaceToken) return;
  const res = await fetch('/api/auth/workspace-state', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ state }),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

function toAuthorizedSellerAccount(u: WorkspacePublicUser, ownerId: string): AuthorizedSellerAccount {
  return {
    id: u.id,
    ownerId,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    pinEnabled: u.pinEnabled,
    commissionPercent: u.commissionPercent,
    monthlyGoal: u.monthlyGoal,
    whatsapp: u.whatsapp || '',
    approvedByEmail: u.approvedByEmail || '',
    approvedAt: u.approvedAt || '',
    lastLoginAt: u.lastLoginAt || '',
    notes: u.notes || '',
  };
}
