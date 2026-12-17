import assert from 'node:assert/strict';
import test from 'node:test';
import { BoutiqueClient, BoutiqueConsignment } from '../types/finance';
import { buildGlobalSearchResults } from './globalSearch';

const client: BoutiqueClient = {
  id: 'client-1',
  ownerId: 'owner-1',
  recordCode: 'CLI-001',
  name: 'João da Silva',
  cpfCnpj: '',
  whatsapp: '',
  email: '',
  birthDate: '',
  address: '',
  preferredSize: 'M',
  preferredStyle: '',
  measurements: '',
  creditLimit: 0,
  status: 'ativo',
  notes: '',
};

const consignment: BoutiqueConsignment = {
  id: 'consignment-1',
  ownerId: 'owner-1',
  consignmentCode: 'CON-001',
  clientId: client.id,
  clientName: client.name,
  clientWhatsapp: '',
  clientEmail: '',
  sellerName: 'Ana',
  itemsSummary: 'Vestido azul e bolsa',
  totalItemsCount: 2,
  returnedItemsCount: 0,
  convertedItemsCount: 0,
  totalValue: 200,
  convertedValue: 0,
  withdrawnDate: '2026-12-10',
  returnDueDate: '2026-12-20',
  status: 'em_aberto',
  notes: '',
};

test('global search is accent-insensitive for client records', () => {
  const results = buildGlobalSearchResults('joao', {
    clients: [client],
    notes: [],
    products: [],
    appointments: [],
    consignments: [],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].title, client.name);
  assert.equal(results[0].tab, 'clients');
});

test('global search locates consigned items by item description and routes to consignments', () => {
  const results = buildGlobalSearchResults('vestido azul', {
    clients: [],
    notes: [],
    products: [],
    appointments: [],
    consignments: [consignment],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].type, 'Consignado');
  assert.equal(results[0].tab, 'consignments');
});
