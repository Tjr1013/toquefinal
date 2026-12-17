import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  PromissoryNote,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR } from './financeEngine';

export type GlobalSearchTab =
  | 'clients'
  | 'notes'
  | 'catalog'
  | 'appointments'
  | 'consignments';

export interface GlobalSearchResult {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  tab: GlobalSearchTab;
  icon: 'client' | 'note' | 'product' | 'appointment' | 'consignment';
}

function normalizeSearchValue(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesSearch(query: string, ...values: unknown[]): boolean {
  return values.some((value) => normalizeSearchValue(value).includes(query));
}

export function buildGlobalSearchResults(
  queryText: string,
  data: {
    clients: BoutiqueClient[];
    notes: PromissoryNote[];
    products: BoutiqueProduct[];
    appointments: BoutiqueAppointment[];
    consignments: BoutiqueConsignment[];
  }
): GlobalSearchResult[] {
  const query = normalizeSearchValue(queryText);
  if (!query) return [];

  const results: GlobalSearchResult[] = [];

  data.clients
    .filter((client) =>
      matchesSearch(query, client.name, client.recordCode, client.whatsapp, client.email)
    )
    .slice(0, 4)
    .forEach((client) =>
      results.push({
        id: `c-${client.id}`,
        type: 'Cliente',
        title: client.name,
        subtitle: `${client.recordCode} · Tam ${client.preferredSize}`,
        tab: 'clients',
        icon: 'client',
      })
    );

  data.notes
    .filter((note) => matchesSearch(query, note.clientName, note.notes, note.id))
    .slice(0, 4)
    .forEach((note) =>
      results.push({
        id: `n-${note.id}`,
        type: 'Promissória',
        title: `${note.clientName} (${formatCurrencyBRL(note.totalAmount)})`,
        subtitle: `Abertura ${formatDateBR(note.openingDate)} · ${note.installmentsCount}x`,
        tab: 'notes',
        icon: 'note',
      })
    );

  data.products
    .filter((product) =>
      matchesSearch(
        query,
        product.name,
        product.sku,
        product.barcode,
        product.category,
        product.brand,
        product.collection,
        product.size,
        product.color
      )
    )
    .slice(0, 4)
    .forEach((product) =>
      results.push({
        id: `p-${product.id}`,
        type: 'Peça',
        title: product.name,
        subtitle: `${product.sku} · Tam ${product.size} · ${formatCurrencyBRL(product.salePrice)}`,
        tab: 'catalog',
        icon: 'product',
      })
    );

  data.appointments
    .filter((appointment) =>
      matchesSearch(
        query,
        appointment.clientName,
        appointment.sellerName,
        appointment.serviceType,
        appointment.date
      )
    )
    .slice(0, 3)
    .forEach((appointment) =>
      results.push({
        id: `a-${appointment.id}`,
        type: 'Atendimento',
        title: `${appointment.clientName} — ${appointment.serviceType}`,
        subtitle: `${formatDateBR(appointment.date)} ${appointment.startTime} · ${appointment.sellerName}`,
        tab: 'appointments',
        icon: 'appointment',
      })
    );

  data.consignments
    .filter((consignment) =>
      matchesSearch(
        query,
        consignment.consignmentCode,
        consignment.clientName,
        consignment.itemsSummary,
        consignment.sellerName,
        consignment.status
      )
    )
    .slice(0, 3)
    .forEach((consignment) =>
      results.push({
        id: `g-${consignment.id}`,
        type: 'Consignado',
        title: `${consignment.clientName} · ${consignment.consignmentCode}`,
        subtitle: `${consignment.status.replaceAll('_', ' ')} · ${consignment.totalItemsCount} peça(s) · retorno ${formatDateBR(consignment.returnDueDate)}`,
        tab: 'consignments',
        icon: 'consignment',
      })
    );

  return results;
}
