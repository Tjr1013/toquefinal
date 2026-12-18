export type UserRole = 'super_admin' | 'dono_gestor' | 'gerente' | 'vendedora' | 'caixa';

export const SUPER_ADMIN_EMAIL = 'tarcisiodmt@gmail.com';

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
  | 'system:kill_switch';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [
    'sales:create', 'sales:refund', 'inventory:read', 'inventory:deduct',
    'inventory:edit_cost', 'customers:manage', 'finance:view_dre',
    'finance:view_cost_margin', 'audit:read', 'backup:manage', 'system:kill_switch'
  ],
  dono_gestor: [
    'sales:create', 'sales:refund', 'inventory:read', 'inventory:deduct',
    'inventory:edit_cost', 'customers:manage', 'finance:view_dre',
    'finance:view_cost_margin', 'audit:read', 'backup:manage'
  ],
  gerente: [
    'sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'
  ],
  vendedora: [
    'sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'
  ],
  caixa: [
    'sales:create', 'inventory:read', 'inventory:deduct', 'customers:manage'
  ]
};

export function hasPermission(role: UserRole, permission: Permission, email?: string): boolean {
  if (email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL) return true;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
