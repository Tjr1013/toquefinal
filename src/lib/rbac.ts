import {
  ActiveTab,
  AuditLogEntry,
  BoutiqueAppointment,
  BoutiqueSeller,
  ClientRegistrationRecord,
  FinancialTransaction,
  InstallmentComputed,
  MAX_BOUTIQUE_SELLERS,
  PromissoryNote,
  UserRoleMode,
} from '../types/finance';

export const ALL_SELLERS_FILTER = 'todas';
export const MASTER_ACCOUNT_EMAIL = 'tarcisiodmt@gmail.com';
export const SECONDARY_MASTER_EMAIL = 'tmdojr@gmail.com';
export { MAX_BOUTIQUE_SELLERS };

export function normalizeEmailKey(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isMasterAccountEmail(email?: string | null): boolean {
  const normalized = normalizeEmailKey(email);
  return (
    normalized === MASTER_ACCOUNT_EMAIL ||
    normalized === SECONDARY_MASTER_EMAIL
  );
}

export interface RoleCapabilities {
  canViewAdminSection: boolean;
  canManageCostsAndDre: boolean;
  canManageCatalog: boolean;
  canViewCostData: boolean;
  canManageSellersAndGoals: boolean;
  canManageBackupAndAudit: boolean;
  canManageSettings: boolean;
  canDeleteCriticalRecords: boolean;
  canAccessAllSellersFilter: boolean;
  canManageMasterAccess: boolean;
}

export function getRoleCapabilities(
  role: UserRoleMode,
  isMaster = false
): RoleCapabilities {
  if (role === 'dono_gestor') {
    return {
      canViewAdminSection: true,
      canManageCostsAndDre: true,
      canManageCatalog: true,
      canViewCostData: true,
      canManageSellersAndGoals: true,
      canManageBackupAndAudit: true,
      canManageSettings: true,
      canDeleteCriticalRecords: true,
      canAccessAllSellersFilter: true,
      canManageMasterAccess: isMaster,
    };
  }
  return {
    canViewAdminSection: false,
    canManageCostsAndDre: false,
    canManageCatalog: false,
    canViewCostData: false,
    canManageSellersAndGoals: false,
    canManageBackupAndAudit: false,
    canManageSettings: false,
    canDeleteCriticalRecords: false,
    canAccessAllSellersFilter: isMaster,
    canManageMasterAccess: false,
  };
}

export const SELLER_ALLOWED_TABS: ActiveTab[] = [
  'overview',
  'catalog',
  'quotes',
  'lookbook',
  'stock',
  'clients',
  'legal',
  'appointments',
  'notes',
  'consignments',
  'alerts',
  'whatsapp',
];

export function isTabAllowedForRole(tab: ActiveTab, role: UserRoleMode): boolean {
  if (role === 'dono_gestor') return true;
  return SELLER_ALLOWED_TABS.includes(tab);
}

export function normalizeFilterKey(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function resolveUniqueSellersList(params: {
  sellers: BoutiqueSeller[];
  appointments: BoutiqueAppointment[];
  notes: PromissoryNote[];
  transactions: FinancialTransaction[];
}): string[] {
  const seen = new Map<string, string>();
  const add = (raw?: string | null) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = normalizeFilterKey(clean);
    if (!seen.has(key)) seen.set(key, clean);
  };
  params.sellers.forEach((s) => add(s.name));
  params.appointments.forEach((a) => add(a.sellerName));
  params.notes.forEach((n) => add(n.sellerName));
  params.transactions.forEach((t) => add(t.sellerName));
  if (seen.size === 0) {
    add('Amanda Ribeiro');
    add('Beatriz Nogueira');
  }
  return Array.from(seen.values());
}

export function filterNotesByGlobalScope(
  notes: PromissoryNote[],
  sellerFilter: string,
  allowAllSellers = true
): PromissoryNote[] {
  const sKey = normalizeFilterKey(sellerFilter);
  if (allowAllSellers && (!sKey || sKey === ALL_SELLERS_FILTER)) return notes;
  return notes.filter((n) => normalizeFilterKey(n.sellerName) === sKey);
}

export function filterInstallmentsByGlobalScope(
  installments: InstallmentComputed[],
  notesMap: Map<string, PromissoryNote>,
  sellerFilter: string,
  allowAllSellers = true
): InstallmentComputed[] {
  const sKey = normalizeFilterKey(sellerFilter);
  if (allowAllSellers && (!sKey || sKey === ALL_SELLERS_FILTER)) {
    return installments;
  }
  return installments.filter((inst) => {
    const note = notesMap.get(inst.noteId);
    const s = note?.sellerName || inst.sellerName || '';
    return normalizeFilterKey(s) === sKey;
  });
}

export function filterAppointmentsByGlobalScope(
  appointments: BoutiqueAppointment[],
  sellerFilter: string,
  allowAllSellers = true
): BoutiqueAppointment[] {
  const sKey = normalizeFilterKey(sellerFilter);
  if (allowAllSellers && (!sKey || sKey === ALL_SELLERS_FILTER)) return appointments;
  return appointments.filter((a) => normalizeFilterKey(a.sellerName) === sKey);
}

export function filterTransactionsByGlobalScope(
  transactions: FinancialTransaction[],
  sellerFilter: string,
  notesMap?: Map<string, PromissoryNote>,
  allowAllSellers = true
): FinancialTransaction[] {
  const sKey = normalizeFilterKey(sellerFilter);
  if (allowAllSellers && (!sKey || sKey === ALL_SELLERS_FILTER)) return transactions;
  return transactions.filter((t) => {
    const sellerName = (t.noteId ? notesMap?.get(t.noteId)?.sellerName : '') || t.sellerName;
    return normalizeFilterKey(sellerName) === sKey;
  });
}

export function filterRecordsBySeller(
  records: ClientRegistrationRecord[],
  sellerFilter: string
): ClientRegistrationRecord[] {
  const sKey = normalizeFilterKey(sellerFilter);
  if (!sKey || sKey === ALL_SELLERS_FILTER) return records;
  return records.filter((r) => normalizeFilterKey(r.sellerName) === sKey);
}

/**
 * Normalizes and hashes alphanumeric PINs (4 to 16 characters).
 */
export function normalizePinInput(pin: string): string {
  return String(pin || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()
    .toLowerCase()
    .slice(0, 16);
}

export async function hashPinCode(pin: string): Promise<string> {
  const clean = normalizePinInput(pin);
  const encoder = new TextEncoder();
  const data = encoder.encode(`toque-final-pin::${clean}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface AuditReviewEvaluation {
  isOverdue: boolean;
  daysSinceReview: number | null;
  blockedCount: number;
  pendingReviewCount: number;
}

export function evaluateAuditReviewStatus(
  auditLogs: AuditLogEntry[],
  lastAuditConsultedAt?: string,
  maxDays = 7
): AuditReviewEvaluation {
  const blockedCount = auditLogs.filter((l) => l.status === 'bloqueado').length;
  const lastMs = lastAuditConsultedAt ? Date.parse(lastAuditConsultedAt) : NaN;
  const nowMs = Date.now();
  if (!Number.isFinite(lastMs)) {
    return {
      isOverdue: auditLogs.length > 0,
      daysSinceReview: null,
      blockedCount,
      pendingReviewCount: auditLogs.length,
    };
  }
  const days = Math.floor(Math.max(0, nowMs - lastMs) / 86_400_000);
  const pendingReviewCount = auditLogs.filter((l) => {
    const t = Date.parse(l.occurredAt);
    return Number.isFinite(t) && t > lastMs;
  }).length;
  return {
    isOverdue: days >= maxDays || (blockedCount > 0 && pendingReviewCount > 0),
    daysSinceReview: days,
    blockedCount,
    pendingReviewCount,
  };
}
