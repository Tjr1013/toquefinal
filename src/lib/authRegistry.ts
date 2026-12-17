import {
  AuthorizedSellerAccount,
  MAX_BOUTIQUE_SELLERS,
  SellerAccessStatus,
} from '../types/finance';
import {
  isMasterAccountEmail,
  normalizeEmailKey,
} from './rbac';

const AUTH_ACCOUNTS_KEY = 'toque_final_authorized_sellers_v1';

export function loadLocalSellerAccessAccounts(): AuthorizedSellerAccount[] {
  try {
    const raw = localStorage.getItem(AUTH_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as AuthorizedSellerAccount[] : [];
  } catch {
    return [];
  }
}

export function saveLocalSellerAccessAccounts(accounts: AuthorizedSellerAccount[]): void {
  try {
    localStorage.setItem(AUTH_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, MAX_BOUTIQUE_SELLERS)));
  } catch {
    // Local cache is non-authoritative; Firestore remains the source of truth.
  }
}

export async function createSellerAccessPayload(params: {
  ownerId: string;
  name: string;
  email: string;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  approvedByEmail: string;
  initialStatus?: SellerAccessStatus;
  existingAccountsCount: number;
  notes?: string;
}): Promise<Omit<AuthorizedSellerAccount, 'id' | 'createdAt' | 'updatedAt'>> {
  if (!isMasterAccountEmail(params.approvedByEmail)) {
    throw new Error('Somente o proprietário pode cadastrar e liberar acessos de funcionárias.');
  }
  if (params.existingAccountsCount >= MAX_BOUTIQUE_SELLERS) {
    throw new Error(
      `Limite máximo de ${MAX_BOUTIQUE_SELLERS} funcionárias atingido. Remova ou substitua um acesso antes de cadastrar outro.`
    );
  }
  const email = normalizeEmailKey(params.email);
  if (!email || !email.includes('@')) {
    throw new Error('Informe um e-mail válido para o cadastro da funcionária.');
  }
  if (isMasterAccountEmail(email)) {
    throw new Error('O e-mail do proprietário não pode ser cadastrado como funcionária.');
  }
  const status = params.initialStatus || 'aprovado';

  return {
    ownerId: params.ownerId,
    name: params.name.trim(),
    email,
    role: 'vendedora',
    status,
    commissionPercent: Math.max(0, Math.min(100, Number(params.commissionPercent) || 5)),
    monthlyGoal: Math.max(0, Number(params.monthlyGoal) || 15_000),
    whatsapp: params.whatsapp.trim(),
    approvedByEmail: normalizeEmailKey(params.approvedByEmail),
    approvedAt: status === 'aprovado' ? new Date().toISOString() : '',
    lastLoginAt: '',
    notes: (params.notes || '').trim(),
  };
}
