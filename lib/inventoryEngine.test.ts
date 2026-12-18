import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAdjustedStockQuantity,
  StockAdjustmentError,
  validateStockAdjustment,
} from './inventoryEngine';

test('validates stock adjustments and trims the persisted reason', () => {
  assert.equal(validateStockAdjustment(5, '  Entrada de compra  '), 'Entrada de compra');
  assert.throws(() => validateStockAdjustment(0, 'contagem'), StockAdjustmentError);
  assert.throws(() => validateStockAdjustment(1.5, 'contagem'), StockAdjustmentError);
  assert.throws(() => validateStockAdjustment(1, 'ok'), StockAdjustmentError);
});

test('prevents stock adjustments from creating negative or excessive inventory', () => {
  assert.equal(getAdjustedStockQuantity(4, -1), 3);
  assert.equal(getAdjustedStockQuantity(4, 5), 9);
  assert.throws(() => getAdjustedStockQuantity(0, -1), StockAdjustmentError);
  assert.throws(() => getAdjustedStockQuantity(1_000_000, 1), StockAdjustmentError);
});
