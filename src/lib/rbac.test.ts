import assert from 'node:assert/strict';
import test from 'node:test';
import { filterTransactionsByGlobalScope, getRoleCapabilities, isTabAllowedForRole } from './rbac';
import { FinancialTransaction, PromissoryNote } from '../types/finance';

test('seller access cannot manage catalog pricing or see cost data', () => {
  const capabilities = getRoleCapabilities('vendedora');
  assert.equal(capabilities.canManageCatalog, false);
  assert.equal(capabilities.canViewCostData, false);
  assert.equal(capabilities.canManageCostsAndDre, false);
  assert.equal(capabilities.canAccessAllSellersFilter, false);
});

test('bulk data import is restricted to owner-manager access', () => {
  assert.equal(isTabAllowedForRole('import', 'vendedora'), false);
  assert.equal(isTabAllowedForRole('import', 'dono_gestor'), true);
});

test('only the master owner session manages master access', () => {
  assert.equal(getRoleCapabilities('dono_gestor', false).canManageMasterAccess, false);
  assert.equal(getRoleCapabilities('dono_gestor', true).canManageMasterAccess, true);
});

test('only the master session can use the all-sellers filter while acting as a seller', () => {
  assert.equal(getRoleCapabilities('dono_gestor', false).canAccessAllSellersFilter, true);
  assert.equal(getRoleCapabilities('vendedora', false).canAccessAllSellersFilter, false);
  assert.equal(getRoleCapabilities('vendedora', true).canAccessAllSellersFilter, true);
});

test('seller transaction scope excludes unassigned and other sellers transactions', () => {
  const transaction = (id: string, type: FinancialTransaction['type'], sellerName?: string, noteId = ''): FinancialTransaction => ({
    id,
    ownerId: 'owner',
    type,
    costType: 'financeiro',
    category: 'Teste',
    description: 'Transação teste',
    counterparty: '',
    sellerName,
    accountId: '',
    noteId,
    installmentId: '',
    amount: 10,
    dueDate: '',
    paidDate: '',
    status: 'pendente',
  });
  const notesMap = new Map<string, PromissoryNote>([
    ['note-own', {
      id: 'note-own',
      ownerId: 'owner',
      clientName: 'Cliente',
      clientDocument: '',
      clientPhone: '',
      openingDate: '2025-01-01',
      firstDueDate: '2025-02-01',
      totalAmount: 10,
      installmentsCount: 1,
      interestRateMonthly: 0,
      accountId: '',
      sellerName: 'Ana',
      status: 'ativa',
      source: 'manual',
      notes: '',
    }],
  ]);
  const transactions = [
    transaction('own-sale', 'receita', 'Ana'),
    transaction('other-sale', 'receita', 'Bia'),
    transaction('unassigned-expense', 'despesa'),
    transaction('own-installment', 'receita', undefined, 'note-own'),
  ];

  assert.deepEqual(
    filterTransactionsByGlobalScope(transactions, 'Ana', notesMap).map(({ id }) => id),
    ['own-sale', 'own-installment']
  );
  assert.deepEqual(
    filterTransactionsByGlobalScope([transaction('seller-named-todas', 'receita', 'Todas')], 'Todas', undefined, false)
      .map(({ id }) => id),
    ['seller-named-todas']
  );
});

test('backup hub allows employees safe access while restricting critical backups and resets to owner', () => {
  const owner = getRoleCapabilities('dono_gestor', true);
  assert.equal(owner.canAccessBackupHub, true);
  assert.equal(owner.canExportCriticalBackups, true);
  assert.equal(owner.canResetModelData, true);

  for (const employeeRole of ['gerente', 'caixa', 'vendedora'] as const) {
    const caps = getRoleCapabilities(employeeRole, false);
    assert.equal(caps.canAccessBackupHub, true);
    assert.equal(caps.canExportCriticalBackups, false);
    assert.equal(caps.canResetModelData, false);
    assert.equal(caps.canSeedModelData, false);
    assert.equal(caps.canManageBackupAndAudit, false);
    assert.equal(caps.canManageCostsAndDre, false);
    assert.equal(caps.canDeleteCriticalRecords, false);
    assert.equal(caps.canManageMasterAccess, false);
    assert.equal(isTabAllowedForRole('backup_vault', employeeRole), true);
    assert.equal(isTabAllowedForRole('governance', employeeRole), false);
    assert.equal(isTabAllowedForRole('import', employeeRole), false);
    assert.equal(isTabAllowedForRole('appointments', employeeRole), false);
  }
});

test('sellers and cashiers are strictly blocked from critical administrative tabs', () => {
  const restrictedTabs = ['annual', 'sellers', 'pricing', 'reports', 'governance', 'import', 'structural_settings', 'appointments'] as const;
  for (const role of ['vendedora', 'caixa'] as const) {
    for (const tab of restrictedTabs) {
      assert.equal(isTabAllowedForRole(tab, role), false, `Expected ${role} to be blocked from ${tab}`);
    }
  }
  assert.equal(isTabAllowedForRole('structural_settings', 'gerente'), false);
  assert.equal(isTabAllowedForRole('structural_settings', 'dono_gestor'), true);
  assert.equal(isTabAllowedForRole('accounts', 'vendedora'), false);
  assert.equal(isTabAllowedForRole('stock', 'caixa'), false);
  assert.equal(isTabAllowedForRole('appointments', 'dono_gestor'), false);
  assert.equal(isTabAllowedForRole('attendance', 'vendedora'), true);
  assert.equal(isTabAllowedForRole('attendance', 'caixa'), true);
  assert.equal(isTabAllowedForRole('attendance', 'gerente'), true);
  assert.equal(isTabAllowedForRole('attendance', 'dono_gestor'), true);
});
