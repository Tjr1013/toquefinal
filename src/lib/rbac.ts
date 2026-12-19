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
export const SUPER_ADMIN_EMAIL = MASTER_ACCOUNT_EMAIL;
export const SECONDARY_MASTER_EMAIL = 'tmdojr@gmail.com';
export { MAX_BOUTIQUE_SELLERS };

export type UserRole = 'super_admin' | 'dono_gestor' | 'gerente' | 'vendedora' | 'caixa';

export type Permission =
  | 'sales:create'
  | 'sales:refund'
  | 'inventory:read'
  | 'inventory:deduct'
  | 'inventory:edit_cost'
  | 'customers:manage'
  | 'finance:view_dre'
  | 'finance:view_cost_margin'
  | 'audit:read'
  | 'backup:manage'
  | 'data:seed'
  | 'data:wipe'
  | 'system:kill_switch';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [
    'sales:create',
    'sales:refund',
    'inventory:read',
    'inventory:deduct',
    'inventory:edit_cost',
    'customers:manage',
    'finance:view_dre',
    'finance:view_cost_margin',
    'audit:read',
    'backup:manage',
    'data:seed',
    'data:wipe',
    'system:kill_switch',
  ],
  dono_gestor: [
    'sales:create',
    'sales:refund',
    'inventory:read',
    'inventory:deduct',
    'inventory:edit_cost',
    'customers:manage',
    'finance:view_dre',
    'finance:view_cost_margin',
    'audit:read',
    'backup:manage',
    'data:seed',
    'data:wipe',
  ],
  gerente: ['sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'],
  vendedora: ['sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'],
  caixa: ['sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'],
};

export function hasPermission(role: UserRole, permission: Permission, email?: string): boolean {
  if (isMasterAccountEmail(email)) return true;
  if (role === 'super_admin' || role === 'dono_gestor') {
    return ROLE_PERMISSIONS[role]?.includes(permission) ?? true;
  }
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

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
  canViewSensitiveClientPii: boolean;
  canOperateCashRegister: boolean;
  canProcessReturns: boolean;
  canApproveSensitiveActions: boolean;
  canManagePurchases: boolean;
  canAccessBackupHub: boolean;
  canExportCriticalBackups: boolean;
  canResetModelData: boolean;
  canSeedModelData: boolean;
  maxDiscountPercent: number;
}

export function getRoleDisplayLabel(role: UserRoleMode): string {
  switch (role) {
    case 'dono_gestor':
      return 'Proprietária / Mestre';
    case 'gerente':
      return 'Gerente de Loja';
    case 'caixa':
      return 'Operação de Caixa';
    default:
      return 'Vendedora';
  }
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
      canViewSensitiveClientPii: true,
      canOperateCashRegister: true,
      canProcessReturns: true,
      canApproveSensitiveActions: true,
      canManagePurchases: true,
      canAccessBackupHub: true,
      canExportCriticalBackups: isMaster,
      canResetModelData: isMaster,
      canSeedModelData: isMaster,
      maxDiscountPercent: 100,
    };
  }
  if (role === 'gerente') {
    return {
      canViewAdminSection: true,
      canManageCostsAndDre: false,
      canManageCatalog: true,
      canViewCostData: true,
      canManageSellersAndGoals: true,
      canManageBackupAndAudit: false,
      canManageSettings: false,
      canDeleteCriticalRecords: false,
      canAccessAllSellersFilter: true,
      canManageMasterAccess: false,
      canViewSensitiveClientPii: true,
      canOperateCashRegister: true,
      canProcessReturns: true,
      canApproveSensitiveActions: true,
      canManagePurchases: true,
      canAccessBackupHub: true,
      canExportCriticalBackups: false,
      canResetModelData: false,
      canSeedModelData: false,
      maxDiscountPercent: 20,
    };
  }
  if (role === 'caixa') {
    return {
      canViewAdminSection: false,
      canManageCostsAndDre: false,
      canManageCatalog: false,
      canViewCostData: false,
      canManageSellersAndGoals: false,
      canManageBackupAndAudit: false,
      canManageSettings: false,
      canDeleteCriticalRecords: false,
      canAccessAllSellersFilter: isMaster || true,
      canManageMasterAccess: false,
      canViewSensitiveClientPii: false,
      canOperateCashRegister: true,
      canProcessReturns: true,
      canApproveSensitiveActions: false,
      canManagePurchases: false,
      canAccessBackupHub: true,
      canExportCriticalBackups: false,
      canResetModelData: false,
      canSeedModelData: false,
      maxDiscountPercent: 5,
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
    canViewSensitiveClientPii: false,
    canOperateCashRegister: false,
    canProcessReturns: false,
    canApproveSensitiveActions: false,
    canManagePurchases: false,
    canAccessBackupHub: true,
    canExportCriticalBackups: false,
    canResetModelData: false,
    canSeedModelData: false,
    maxDiscountPercent: 8,
  };
}

export const SELLER_ALLOWED_TABS: ActiveTab[] = [
  'overview',
  'sales_receipts',
  'catalog',
  'quotes',
  'lookbook',
  'stock',
  'clients',
  'legal',
  'notes',
  'consignments',
  'alerts',
  'whatsapp',
  'attendance',
  'backup_vault',
];

export const CASHIER_ALLOWED_TABS: ActiveTab[] = [
  'overview',
  'sales_receipts',
  'catalog',
  'clients',
  'notes',
  'consignments',
  'alerts',
  'accounts',
  'attendance',
  'backup_vault',
];

export const MANAGER_ALLOWED_TABS: ActiveTab[] = [
  'overview',
  'sales_receipts',
  'annual',
  'sellers',
  'attendance',
  'catalog',
  'quotes',
  'pricing',
  'stock',
  'clients',
  'legal',
  'notes',
  'consignments',
  'alerts',
  'accounts',
  'whatsapp',
  'reports',
  'backup_vault',
  'lookbook',
];

export function isTabAllowedForRole(tab: ActiveTab, role: UserRoleMode): boolean {
  if (tab === 'appointments') return false;
  if (role === 'dono_gestor') return true;
  if (role === 'gerente') return MANAGER_ALLOWED_TABS.includes(tab);
  if (role === 'caixa') return CASHIER_ALLOWED_TABS.includes(tab);
  return SELLER_ALLOWED_TABS.includes(tab);
}

export function maskSensitiveDocument(doc: string, canViewFull: boolean): string {
  const clean = String(doc || '').trim();
  if (!clean) return '—';
  if (canViewFull) return clean;
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 11) {
    return `•••.${digits.slice(3, 6)}.•••-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    return `••.${digits.slice(2, 5)}.•••/••••-${digits.slice(12)}`;
  }
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

export function maskSensitivePhone(phone: string, canViewFull: boolean): string {
  const clean = String(phone || '').trim();
  if (!clean) return '—';
  if (canViewFull) return clean;
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 8) {
    return `(${digits.slice(0, 2)}) •••••-${digits.slice(-4)}`;
  }
  return '••••••';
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
    if (l.action === 'AUDITORIA_REVISADA') return false;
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
