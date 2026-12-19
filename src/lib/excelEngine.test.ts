import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoDetectMapping,
  buildImportPreviewProducts,
  buildImportPreviewTransactions,
  detectImportModeFromSheet,
  parseBRLNumber,
  validateSpreadsheetRows,
} from './excelEngine';

test('detectImportModeFromSheet identifies products, clients, notes, transactions, and sellers', () => {
  assert.equal(detectImportModeFromSheet('Estoque', ['SKU', 'Produto', 'Marca', 'Preco Venda']), 'products');
  assert.equal(detectImportModeFromSheet('Clientes', ['Cliente', 'CPF', 'WhatsApp']), 'clients');
  assert.equal(detectImportModeFromSheet('Promissorias', ['Cliente', 'Valor', 'Parcelas', 'Vencimento']), 'notes_summary');
  assert.equal(detectImportModeFromSheet('DRE Caixa', ['Descricao', 'Categoria', 'Tipo', 'Valor']), 'transactions');
  assert.equal(detectImportModeFromSheet('Equipe', ['Vendedora', 'Comissao', 'Meta']), 'sellers');
});

test('buildImportPreviewProducts maps brand, collection, season, minStockQty and falls back on empty string mapping', () => {
  const headers = ['SKU', 'Produto', 'Marca', 'Colecao', 'Estacao', 'Tamanho', 'Custo', 'Valor', 'Estoque', 'Estoque Minimo'];
  const mapping = {
    ...autoDetectMapping(headers),
    prodSalePrice: '',
    amount: 'Valor',
  };
  const previews = buildImportPreviewProducts(
    [
      {
        SKU: 'VEST-01',
        Produto: 'Vestido Seda Rubi',
        Marca: 'Toque Atelier',
        Colecao: 'Noite',
        Estacao: 'Inverno 2026',
        Tamanho: 'P/M/G/GG/EXG-SUPER-LONGO-DEMAIS',
        Custo: '180,00',
        Valor: '459,90',
        Estoque: '5',
        'Estoque Minimo': '3',
      },
    ],
    mapping
  );
  assert.equal(previews.length, 1);
  assert.equal(previews[0].brand, 'Toque Atelier');
  assert.equal(previews[0].collection, 'Noite');
  assert.equal(previews[0].season, 'Inverno 2026');
  assert.equal(previews[0].salePrice, 459.9);
  assert.equal(previews[0].minStockQty, 3);
  assert.ok(previews[0].size.length <= 20);
});

test('buildImportPreviewTransactions falls back to counterparty when txDescription mapping is empty', () => {
  const headers = ['Cliente', 'Valor', 'Tipo', 'Status'];
  const mapping = {
    ...autoDetectMapping(headers),
    txDescription: '',
    clientName: 'Cliente',
  };
  const previews = buildImportPreviewTransactions(
    [{ Cliente: 'Energia Loja', Valor: '-620,50', Tipo: 'Despesa', Status: 'Pago' }],
    mapping
  );
  assert.equal(previews.length, 1);
  assert.equal(previews[0].description, 'Energia Loja');
  assert.equal(previews[0].type, 'despesa');
  assert.equal(previews[0].amount, 620.5);
  assert.equal(previews[0].status, 'pago');
});

test('validateSpreadsheetRows reports missing names and invalid amounts', () => {
  const mapping = autoDetectMapping(['Cliente', 'Valor']);
  const issues = validateSpreadsheetRows(
    [
      { Cliente: 'Ana Paula', Valor: '300,00' },
      { Cliente: '', Valor: '120,00' },
      { Cliente: 'Maria', Valor: '0' },
    ],
    mapping,
    'notes_summary'
  );
  assert.equal(issues.length, 2);
  assert.equal(issues[0].rowNumber, 3);
  assert.equal(issues[1].rowNumber, 4);
  assert.equal(parseBRLNumber('R$ 1.234,56'), 1234.56);
});
