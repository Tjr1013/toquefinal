import assert from 'node:assert/strict';
import test from 'node:test';
import { BoutiqueProduct } from '../types/finance';
import { BoutiqueSaleInput, prepareBoutiqueSale } from './salesEngine';

const product: BoutiqueProduct = {
  id: 'product_1',
  ownerId: 'owner_1',
  sku: 'BL-001',
  name: 'Blusa',
  category: 'Blusas',
  size: 'M',
  color: 'Azul',
  supplier: 'Fornecedor',
  costPrice: 20,
  salePrice: 30,
  stockQty: 3,
  minStockQty: 1,
};

function sale(overrides: Partial<BoutiqueSaleInput> = {}): BoutiqueSaleInput {
  return {
    clientName: 'Cliente',
    clientDocument: '',
    clientPhone: '',
    paymentMethod: 'avista',
    accountId: '',
    installmentsCount: 1,
    firstDueDate: '2026-12-20',
    interestRateMonthly: 0,
    items: [{ product, quantity: 1, unitPrice: 30 }],
    discount: 0,
    notes: '',
    ...overrides,
  };
}

test('prepares duplicate cart lines as one stock decrement and calculates the final total', () => {
  const prepared = prepareBoutiqueSale(
    sale({
      items: [
        { product, quantity: 1, unitPrice: 30 },
        { product, quantity: 2, unitPrice: 30 },
      ],
      discount: 10,
    }),
    'owner_1'
  );

  assert.equal(prepared.items.length, 1);
  assert.equal(prepared.items[0].quantity, 3);
  assert.equal(prepared.subtotal, 90);
  assert.equal(prepared.finalTotal, 80);
});

test('rejects a sale that exceeds the available stock', () => {
  assert.throws(
    () => prepareBoutiqueSale(sale({ items: [{ product, quantity: 4, unitPrice: 30 }] }), 'owner_1'),
    /Estoque insuficiente/
  );
});

test('rejects zero-value sales and discounts that consume the whole subtotal', () => {
  assert.throws(() => prepareBoutiqueSale(sale({ discount: 30 }), 'owner_1'), /desconto/i);
  assert.throws(() => prepareBoutiqueSale(sale({ items: [{ product, quantity: 0, unitPrice: 30 }] })), /Quantidade inválida/);
});

test('rejects promissory sales with an invalid due date or installment count', () => {
  assert.throws(
    () => prepareBoutiqueSale(sale({ paymentMethod: 'promissoria', firstDueDate: '2026-02-30' }), 'owner_1'),
    /data válida/
  );
  assert.throws(
    () => prepareBoutiqueSale(sale({ paymentMethod: 'promissoria', installmentsCount: 121 }), 'owner_1'),
    /quantidade de parcelas/
  );
  assert.throws(
    () => prepareBoutiqueSale(
      sale({
        paymentMethod: 'promissoria',
        installmentsCount: 2,
        items: [{ product: { ...product, salePrice: 0.01 }, quantity: 1, unitPrice: 0.01 }],
      }),
      'owner_1'
    ),
    /valor positivo/
  );
});

test('rejects products belonging to another owner', () => {
  const otherOwnerProduct = { ...product, ownerId: 'other_owner' };
  assert.throws(
    () => prepareBoutiqueSale(sale({ items: [{ product: otherOwnerProduct, quantity: 1, unitPrice: 30 }] }), 'owner_1'),
    /não pertence/
  );
});
