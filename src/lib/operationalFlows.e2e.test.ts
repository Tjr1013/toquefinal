import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  decryptEncryptedBoutiqueVault,
  executeBackupRestoreWithRollback,
  exportEncryptedBoutiqueVault,
  inspectBackupRestoreCandidate,
  loadRollbackSnapshotState,
} from './backupVault';
import {
  computeDynamicMinStock,
  computeEan13CheckDigit,
  computeProductAvailableStock,
  createPhysicalCountSession,
  createStockMovementEntry,
  expireStaleReservations,
  generateVariantGridProducts,
  recalculateWeightedAverageCost,
} from './inventoryEngine';
import { normalizeLocalBoutiqueState, type LocalBoutiqueState } from './localBoutiqueStore';
import {
  BoutiqueSaleError,
  calculateReturnExchangeTotals,
  computePromoCampaignDiscount,
  prepareBoutiqueSale,
} from './salesEngine';
import type {
  BoutiqueProduct,
  PromoCampaign,
  SaleTransactionRecord,
  StockMovementEntry,
  StockReservation,
} from '../types/finance';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Operational Clothing Retail Flows E2E', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('generates variant grids with valid unique EAN-13 barcodes', () => {
    const variants = generateVariantGridProducts({
      ownerId: 'workspace_boutique',
      baseSkuPrefix: 'COL-BLZ',
      modelName: 'Blazer Alfaiataria Linho',
      brand: 'Colcci',
      collection: 'Outono Inverno',
      season: 'Inverno',
      category: 'Alfaiataria',
      supplier: 'Grupo Colcci',
      costPrice: 185,
      salePrice: 489.9,
      minStockQty: 2,
      colors: ['Preto', 'Off White'],
      sizes: ['P', 'M', 'G'],
      stockPerVariant: 4,
    });

    assert.equal(variants.length, 6);
    const barcodes = new Set(variants.map((v) => v.barcode));
    assert.equal(barcodes.size, 6);
    for (const v of variants) {
      assert.ok(v.barcode);
      assert.equal(v.barcode.length, 13);
      assert.equal(v.barcode[12], computeEan13CheckDigit(v.barcode.slice(0, 12)));
      assert.equal(v.stockQty, 4);
    }
  });

  it('blocks reserved stock from available PDV quantity and expires stale holds', () => {
    const prod: BoutiqueProduct = {
      id: 'prd_1',
      ownerId: 'workspace_boutique',
      sku: 'RES-CAM-M',
      barcode: '7890000000018',
      name: 'Camisa Linho Reserva',
      brand: 'Reserva',
      collection: 'Resort',
      season: 'Verão',
      category: 'Camisas',
      size: 'M',
      color: 'Branco',
      supplier: 'Reserva',
      costPrice: 120,
      avgCostPrice: 120,
      salePrice: 349,
      stockQty: 5,
      minStockQty: 2,
    };

    const reservations: StockReservation[] = [
      {
        id: 'res_active',
        ownerId: 'workspace_boutique',
        productId: 'prd_1',
        sku: 'RES-CAM-M',
        productName: prod.name,
        clientId: 'cli_1',
        clientName: 'Marina Silva',
        sellerName: 'Amanda Ribeiro',
        quantity: 2,
        reservedAt: '2026-10-10T10:00:00.000Z',
        expiresAt: '2026-10-12T10:00:00.000Z',
        status: 'ativa',
        notes: 'Reserva de balcão',
      },
      {
        id: 'res_old',
        ownerId: 'workspace_boutique',
        productId: 'prd_1',
        sku: 'RES-CAM-M',
        productName: prod.name,
        clientId: 'cli_2',
        clientName: 'Ana Paula',
        sellerName: 'Amanda Ribeiro',
        quantity: 2,
        reservedAt: '2026-10-01T10:00:00.000Z',
        expiresAt: '2026-10-03T10:00:00.000Z',
        status: 'ativa',
        notes: 'Expirada',
      },
    ];

    const nowIso = '2026-10-11T12:00:00.000Z';
    const availability = computeProductAvailableStock(prod, reservations, nowIso);
    assert.deepEqual(availability, { physicalQty: 5, reservedQty: 2, availableQty: 3 });

    const expiredList = expireStaleReservations(reservations, nowIso);
    assert.equal(expiredList.find((r) => r.id === 'res_old')?.status, 'expirada');
    assert.equal(expiredList.find((r) => r.id === 'res_active')?.status, 'ativa');
  });

  it('executes PDV sale validation with promo campaign, store credit, gift card, and Kardex entry', () => {
    const product: BoutiqueProduct = {
      id: 'prd_col_1',
      ownerId: 'workspace_boutique',
      sku: 'COL-VST-P',
      barcode: '7890000000025',
      name: 'Vestido Midi Colcci',
      brand: 'Colcci',
      collection: 'Noite',
      season: 'Meia-Estação',
      category: 'Vestidos',
      size: 'P',
      color: 'Rubi',
      supplier: 'Colcci',
      costPrice: 180,
      avgCostPrice: 180,
      salePrice: 500,
      stockQty: 6,
      minStockQty: 2,
    };

    const campaigns: PromoCampaign[] = [
      {
        id: 'cmp_1',
        ownerId: 'workspace_boutique',
        name: 'Combo 2+ Colcci 10% OFF',
        brandFilter: 'Colcci',
        categoryFilter: '',
        minPieces: 2,
        discountPercent: 10,
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
        active: true,
      },
    ];

    const items = [{ product, quantity: 2, unitPrice: 500 }];
    const promo = computePromoCampaignDiscount(items, campaigns, '2026-06-15');
    assert.ok(promo);
    assert.equal(promo.discountBRL, 100);

    const prepared = prepareBoutiqueSale(
      {
        clientId: 'cli_1',
        clientName: 'Beatriz Almeida',
        clientDocument: '123.456.789-00',
        clientPhone: '11999998888',
        paymentMethod: 'pix',
        accountId: 'acc_1',
        sellerName: 'Amanda Ribeiro',
        installmentsCount: 1,
        firstDueDate: '2026-06-15',
        interestRateMonthly: 0,
        items,
        discount: promo.discountBRL,
        storeCreditUsedBRL: 150,
        giftCardUsedBRL: 50,
        notes: 'Venda PDV teste',
      },
      'workspace_boutique'
    );

    assert.equal(prepared.subtotal, 1000);
    assert.equal(prepared.discount, 100);
    assert.equal(prepared.storeCreditUsedBRL, 150);
    assert.equal(prepared.giftCardUsedBRL, 50);
    assert.equal(prepared.finalTotal, 700);

    const movement = createStockMovementEntry({
      ownerId: 'workspace_boutique',
      product,
      movementType: 'venda',
      quantityDelta: -2,
      balanceBefore: 6,
      balanceAfter: 4,
      operatorName: 'Amanda Ribeiro',
      operatorEmail: 'amanda@toquefinal.com',
      reason: 'Venda PDV #VND-001',
      relatedRef: 'VND-001',
    });
    assert.equal(movement.balanceBefore, 6);
    assert.equal(movement.balanceAfter, 4);
    assert.equal(movement.movementType, 'venda');

    assert.throws(
      () =>
        prepareBoutiqueSale(
          {
            clientName: 'Outra Loja',
            clientDocument: '',
            clientPhone: '',
            paymentMethod: 'avista',
            accountId: 'acc_1',
            installmentsCount: 1,
            firstDueDate: '2026-06-15',
            interestRateMonthly: 0,
            items,
            discount: 0,
            notes: '',
          },
          'other_owner'
        ),
      BoutiqueSaleError
    );
  });

  it('computes return/exchange totals, weighted average cost with freight, dynamic min stock, and blind physical count', () => {
    const originalSale: SaleTransactionRecord = {
      id: 'sal_1',
      ownerId: 'workspace_boutique',
      saleCode: 'VND-100',
      saleDate: '2026-06-10',
      createdAt: '2026-06-10T14:00:00.000Z',
      clientId: 'cli_1',
      clientName: 'Clara Mendes',
      clientDocument: '',
      clientPhone: '',
      sellerName: 'Amanda Ribeiro',
      paymentMethod: 'cartao',
      accountId: 'acc_1',
      items: [
        {
          productId: 'prd_1',
          sku: 'COL-01',
          name: 'Calça Alfaiataria',
          brand: 'Colcci',
          size: 'M',
          color: 'Preto',
          quantity: 1,
          unitPrice: 400,
          unitCost: 160,
        },
      ],
      subtotalBRL: 400,
      discountBRL: 0,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 400,
      estimatedCostBRL: 160,
      estimatedFeesAndCommissionBRL: 50,
      estimatedNetProfitBRL: 190,
      status: 'concluida',
      notes: '',
    };

    const returnTotals = calculateReturnExchangeTotals({
      originalSale,
      returnedItems: [
        {
          productId: 'prd_1',
          sku: 'COL-01',
          productName: 'Calça Alfaiataria',
          quantity: 1,
          unitPrice: 400,
          condition: 'avaria',
        },
      ],
      sellerCommissionPercent: 5,
    });
    assert.equal(returnTotals.totalReturnedBRL, 400);
    assert.equal(returnTotals.commissionDeductedBRL, 20);

    // Weighted avg cost: 4 units @ R$100 + 6 received @ R$130 (incl freight) = 1180/10 = R$118.00
    const avgCost = recalculateWeightedAverageCost({
      currentQty: 4,
      currentUnitCost: 100,
      receivedQty: 6,
      receivedUnitCostWithFreight: 130,
    });
    assert.equal(avgCost, 118);

    const productForMin: BoutiqueProduct = {
      id: 'prd_1',
      ownerId: 'workspace_boutique',
      sku: 'COL-01',
      barcode: '7890000000032',
      name: 'Calça Alfaiataria',
      brand: 'Colcci',
      collection: 'Base',
      season: 'Atemporal',
      category: 'Calças',
      size: 'M',
      color: 'Preto',
      supplier: 'Colcci',
      costPrice: 100,
      avgCostPrice: 118,
      salePrice: 400,
      stockQty: 10,
      minStockQty: 2,
    };

    const recentIso = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const recentMovs: StockMovementEntry[] = [
      createStockMovementEntry({
        ownerId: 'workspace_boutique',
        product: productForMin,
        movementType: 'venda',
        quantityDelta: -15,
        balanceBefore: 25,
        balanceAfter: 10,
        operatorName: 'Amanda',
        operatorEmail: 'a@b.com',
        reason: 'Vendas mês',
        occurredAt: recentIso,
      }),
    ];
    const minStats = computeDynamicMinStock(productForMin, recentMovs, 1.2, 21);
    assert.equal(minStats.avgDailySales, 0.5);
    assert.equal(minStats.recommendedMinQty, Math.ceil(0.5 * 21 * 1.2));
    assert.equal(minStats.daysOfCover, 20);

    const blindCount = createPhysicalCountSession({
      ownerId: 'workspace_boutique',
      products: [productForMin],
      operatorName: 'Gerente',
      blindMode: true,
    });
    assert.equal(blindCount.blindMode, true);
    assert.equal(blindCount.items[0].countedQty, 0);
    assert.equal(blindCount.items[0].systemQty, 10);
  });

  it('previews encrypted vaults, validates store ownership, merges/replaces data, and protects rollback snapshot on failure', async () => {
    const baseState: LocalBoutiqueState = normalizeLocalBoutiqueState(
      {
        clients: [
          {
            id: 'cli_keep',
            ownerId: 'workspace_boutique',
            recordCode: 'CLI-001',
            name: 'Cliente Atual',
            cpfCnpj: '',
            whatsapp: '11999990000',
            email: '',
            birthDate: '',
            address: '',
            preferredSize: 'M',
            preferredStyle: 'Colcci',
            measurements: '',
            creditLimit: 2000,
            status: 'ativo',
            notes: '',
            loyaltyPoints: 100,
          },
        ],
      },
      'workspace_boutique',
      'tarcisiodmt@gmail.com',
      'Proprietária'
    );

    const payload = {
      schema: 'toque-final-boutique-vault-v1' as const,
      exportedAt: '2026-06-15T12:00:00.000Z',
      businessName: 'Toque Final Boutique',
      ownerEmail: 'tarcisiodmt@gmail.com',
      counts: {
        clients: 1,
        products: 0,
        notes: 0,
        installments: 0,
        accounts: 0,
        transactions: 0,
        appointments: 0,
        consignments: 0,
        sellers: 0,
      },
      data: {
        clients: [
          {
            id: 'cli_backup',
            ownerId: 'workspace_boutique',
            recordCode: 'CLI-002',
            name: 'Cliente Backup',
            cpfCnpj: '',
            whatsapp: '11988887777',
            email: '',
            birthDate: '',
            address: '',
            preferredSize: 'G',
            preferredStyle: 'Reserva',
            measurements: '',
            creditLimit: 1500,
            status: 'ativo',
            notes: '',
            loyaltyPoints: 50,
          },
        ],
      },
    };

    const envelope = await exportEncryptedBoutiqueVault(payload, 'MinhaSenhaForte99');
    const decrypted = await decryptEncryptedBoutiqueVault(
      JSON.stringify(envelope),
      'MinhaSenhaForte99'
    );
    assert.equal(decrypted.payload.counts.clients, 1);
    assert.equal((decrypted.payload.data.clients as unknown[]).length, 1);

    const preview = await inspectBackupRestoreCandidate({
      rawText: JSON.stringify(envelope),
      passphrase: 'MinhaSenhaForte99',
      currentBusinessName: 'Toque Final Boutique',
      currentOwnerEmail: 'tarcisiodmt@gmail.com',
      currentState: baseState,
    });
    assert.equal(preview.ownershipMatches, true);
    assert.equal(preview.totalBackupRecords, 1);

    // 1. Merge mode preserves existing + adds incoming
    const merged = executeBackupRestoreWithRollback({
      scopeId: 'workspace_boutique',
      currentState: baseState,
      preview,
      mode: 'mesclar',
    });
    assert.equal(merged.nextState.clients.length, 2);

    // 2. Replace mode keeps only backup items
    const replaced = executeBackupRestoreWithRollback({
      scopeId: 'workspace_boutique',
      currentState: baseState,
      preview,
      mode: 'substituir',
    });
    assert.equal(replaced.nextState.clients.length, 1);
    assert.equal(replaced.nextState.clients[0].id, 'cli_backup');

    // 3. Ownership mismatch rejection
    const alienPreview = await inspectBackupRestoreCandidate({
      rawText: JSON.stringify(envelope),
      passphrase: 'MinhaSenhaForte99',
      currentBusinessName: 'Outra Boutique LTDA',
      currentOwnerEmail: 'outra@loja.com',
      currentState: baseState,
    });
    assert.equal(alienPreview.ownershipMatches, false);
    assert.throws(() =>
      executeBackupRestoreWithRollback({
        scopeId: 'workspace_boutique',
        currentState: baseState,
        preview: alienPreview,
        mode: 'substituir',
      })
    );

    // 4. Simulated failure leaves intact rollback snapshot
    assert.throws(() =>
      executeBackupRestoreWithRollback({
        scopeId: 'workspace_boutique',
        currentState: baseState,
        preview,
        mode: 'substituir',
        simulateFailureForTest: true,
      })
    );
    const savedRollback = loadRollbackSnapshotState('workspace_boutique');
    assert.ok(savedRollback);
    assert.equal(savedRollback.state.clients[0].id, 'cli_keep');
  });
});
