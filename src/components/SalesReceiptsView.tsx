import React, { useMemo, useState } from 'react';
import * as XLSX from '@e965/xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  DollarSign,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AuditLogEntry,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  FinancialAccount,
  FinancialTransaction,
  InstallmentComputed,
  OfflineQueuedAction,
  SaleTransactionRecord,
} from '../types/finance';
import { addDaysISO, formatCurrencyBRL, formatDateBR, todayISO } from '../lib/financeEngine';
import { BoutiqueSaleInput } from '../lib/salesEngine';
import { printLedgerStatementReport, printSaleOrReceiptVoucher } from '../lib/reportExport';
import { VIP_TIER_MAP, resolveClientVipDiscount } from '../lib/vipLoyalty';
import { QuickSaleForm } from './QuickSaleModal';
import { QuickReceiptForm, QuickReceiptPayload } from './QuickReceiptModal';

interface SalesReceiptsViewProps {
  businessName: string;
  products: BoutiqueProduct[];
  clients: BoutiqueClient[];
  accounts: FinancialAccount[];
  sellersList: string[];
  activeSellerDefault?: string;
  saleRecords: SaleTransactionRecord[];
  transactions: FinancialTransaction[];
  installments: InstallmentComputed[];
  consignments: BoutiqueConsignment[];
  auditLogs?: AuditLogEntry[];
  offlineQueue: OfflineQueuedAction[];
  isOnline: boolean;
  syncingOffline: boolean;
  defaultInterestRate: number;
  defaultCardFeePercent?: number;
  defaultTaxPercent?: number;
  defaultCommissionPercent?: number;
  maxDiscountPercent?: number;
  canProcessReturns?: boolean;
  onSyncOfflineQueue: () => Promise<void>;
  onRecordSale: (input: BoutiqueSaleInput) => Promise<void>;
  onSubmitReceipt: (payload: QuickReceiptPayload) => Promise<void>;
  onRevertInstallmentPayment: (inst: InstallmentComputed) => Promise<void>;
}

type SubTabId = 'resumo' | 'venda' | 'recebimento' | 'livro';
type ChartRangeMode = 'diario' | 'semanal';
type LedgerEntryKind =
  | 'VENDA'
  | 'RECEBIMENTO'
  | 'ENTRADA'
  | 'BAIXA_PROMISSORIA'
  | 'CONSIGNADO'
  | 'ESTORNO';

const KIND_META: Record<LedgerEntryKind, { label: string; badgeClass: string }> = {
  VENDA: {
    label: 'Venda',
    badgeClass: 'bg-red-950/50 text-red-300 border-red-500/40',
  },
  RECEBIMENTO: {
    label: 'Recebimento',
    badgeClass: 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40',
  },
  ENTRADA: {
    label: 'Entrada',
    badgeClass: 'bg-teal-950/50 text-teal-300 border-teal-500/40',
  },
  BAIXA_PROMISSORIA: {
    label: 'Baixa Promissória',
    badgeClass: 'bg-amber-950/50 text-amber-300 border-amber-500/40',
  },
  CONSIGNADO: {
    label: 'Consignado',
    badgeClass: 'bg-violet-950/50 text-violet-300 border-violet-500/40',
  },
  ESTORNO: {
    label: 'Estorno',
    badgeClass: 'bg-rose-950/60 text-rose-200 border-rose-500/60',
  },
};

const PAYMENT_LABEL_MAP: Record<string, string> = {
  avista: 'Dinheiro / À Vista',
  pix: 'PIX',
  cartao_debito: 'Cartão Débito',
  cartao: 'Cartão Crédito',
  promissoria: 'Crediário / Promissória',
  credito_loja: 'Crédito em Loja',
  gift_card: 'Gift Card',
  consignado: 'Consignado',
  estorno: 'Estorno / Reversão',
  receita: 'Recebimento',
};

interface LedgerRow {
  id: string;
  date: string;
  timeLabel: string;
  sortKey: string;
  kind: LedgerEntryKind;
  code: string;
  clientName: string;
  vipTierLabel?: string;
  vipBadgeClass?: string;
  sellerName: string;
  description: string;
  paymentMethodKey: string;
  paymentMethodLabel: string;
  installmentLabel: string;
  status: string;
  grossBRL: number;
  discountBRL: number;
  interestBRL: number;
  netBRL: number;
  notes: string;
  installment?: InstallmentComputed;
}

function inferPaymentKeyFromCategory(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes('pix')) return 'pix';
  if (lower.includes('débito') || lower.includes('debito')) return 'cartao_debito';
  if (lower.includes('cartão') || lower.includes('cartao')) return 'cartao';
  if (lower.includes('promissória') || lower.includes('promissoria')) return 'promissoria';
  if (lower.includes('crédito') || lower.includes('credito')) return 'credito_loja';
  if (lower.includes('consignado')) return 'consignado';
  return 'avista';
}

function parseMetaAmount(text: string, labelPattern: RegExp): number {
  const match = text.match(labelPattern);
  if (!match || !match[1]) return 0;
  const cleaned = match[1].replace(/\./g, '').replace(',', '.');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : 0;
}

function formatTimeFromIso(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export const SalesReceiptsView: React.FC<SalesReceiptsViewProps> = ({
  businessName,
  products,
  clients,
  accounts,
  sellersList,
  activeSellerDefault,
  saleRecords,
  transactions,
  installments,
  consignments,
  auditLogs = [],
  offlineQueue,
  isOnline,
  syncingOffline,
  defaultInterestRate,
  defaultCardFeePercent,
  defaultTaxPercent,
  defaultCommissionPercent,
  maxDiscountPercent,
  canProcessReturns = true,
  onSyncOfflineQueue,
  onRecordSale,
  onSubmitReceipt,
  onRevertInstallmentPayment,
}) => {
  const [subTab, setSubTab] = useState<SubTabId>('resumo');
  const [chartRange, setChartRange] = useState<ChartRangeMode>('diario');
  const [dateFrom, setDateFrom] = useState(addDaysISO(todayISO(), -30));
  const [dateTo, setDateTo] = useState(todayISO());
  const [filterKind, setFilterKind] = useState<'todos' | LedgerEntryKind>('todos');
  const [filterSeller, setFilterSeller] = useState('todas');
  const [filterPayment, setFilterPayment] = useState('todos');
  const [filterStatus, setFilterStatus] = useState('todos');
  const [searchText, setSearchText] = useState('');
  const [revertingId, setRevertingId] = useState<string | null>(null);

  const today = todayISO();

  // Client lookup map for VIP badges
  const clientByNameMap = useMemo(() => {
    const map = new Map<string, BoutiqueClient>();
    for (const c of clients) {
      map.set(c.name.trim().toLowerCase(), c);
    }
    return map;
  }, [clients]);

  // Daily summary KPIs
  const dailySummary = useMemo(() => {
    const todaySales = saleRecords.filter(
      (s) => s.saleDate === today && s.status !== 'cancelada'
    );
    const totalSoldToday = todaySales.reduce((sum, s) => sum + s.finalTotalBRL, 0);
    const cashInSalesToday = todaySales
      .filter((s) => s.paymentMethod !== 'promissoria')
      .reduce((sum, s) => sum + s.finalTotalBRL, 0);
    const promissorySalesToday = todaySales
      .filter((s) => s.paymentMethod === 'promissoria')
      .reduce((sum, s) => sum + s.finalTotalBRL, 0);

    const todayReceiptsTx = transactions.filter(
      (t) => t.type === 'receita' && t.status === 'pago' && t.paidDate === today
    );
    const totalReceivedToday = todayReceiptsTx.reduce((sum, t) => sum + t.amount, 0);
    const receivedInstallmentsToday = todayReceiptsTx
      .filter((t) => Boolean(t.installmentId) || t.category.toLowerCase().includes('promissória'))
      .reduce((sum, t) => sum + t.amount, 0);

    const avgTicketToday =
      todaySales.length > 0 ? totalSoldToday / todaySales.length : 0;

    return {
      salesCountToday: todaySales.length,
      totalSoldToday,
      cashInSalesToday,
      promissorySalesToday,
      totalReceivedToday,
      receivedInstallmentsToday,
      avgTicketToday,
      receiptsCountToday: todayReceiptsTx.length,
    };
  }, [saleRecords, today, transactions]);

  // Interactive Recharts Series: Daily (last 14 days) / Weekly (last 8 weeks)
  const salesChartData = useMemo(() => {
    if (chartRange === 'diario') {
      const buckets: Array<{
        isoDate: string;
        label: string;
        vendas: number;
        recebimentos: number;
        count: number;
        ticketMedio: number;
      }> = [];
      for (let i = 13; i >= 0; i -= 1) {
        const d = addDaysISO(today, -i);
        const daySales = saleRecords.filter((s) => s.saleDate === d && s.status !== 'cancelada');
        const vendas = Number(daySales.reduce((acc, s) => acc + s.finalTotalBRL, 0).toFixed(2));
        const recebimentos = Number(
          transactions
            .filter((t) => t.type === 'receita' && t.status === 'pago' && (t.paidDate || t.dueDate) === d)
            .reduce((acc, t) => acc + t.amount, 0)
            .toFixed(2)
        );
        const count = daySales.length;
        buckets.push({
          isoDate: d,
          label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
          vendas,
          recebimentos,
          count,
          ticketMedio: count > 0 ? Number((vendas / count).toFixed(2)) : 0,
        });
      }
      return buckets;
    }

    // Weekly (last 8 weeks, each 7 days ending at today)
    const buckets: Array<{
      label: string;
      vendas: number;
      recebimentos: number;
      count: number;
      ticketMedio: number;
    }> = [];
    for (let w = 7; w >= 0; w -= 1) {
      const end = addDaysISO(today, -w * 7);
      const start = addDaysISO(end, -6);
      const weekSales = saleRecords.filter(
        (s) => s.status !== 'cancelada' && s.saleDate >= start && s.saleDate <= end
      );
      const vendas = Number(weekSales.reduce((acc, s) => acc + s.finalTotalBRL, 0).toFixed(2));
      const recebimentos = Number(
        transactions
          .filter((t) => {
            const d = t.paidDate || t.dueDate;
            return t.type === 'receita' && t.status === 'pago' && d >= start && d <= end;
          })
          .reduce((acc, t) => acc + t.amount, 0)
          .toFixed(2)
      );
      const count = weekSales.length;
      buckets.push({
        label: `${start.slice(8, 10)}/${start.slice(5, 7)}–${end.slice(8, 10)}/${end.slice(5, 7)}`,
        vendas,
        recebimentos,
        count,
        ticketMedio: count > 0 ? Number((vendas / count).toFixed(2)) : 0,
      });
    }
    return buckets;
  }, [chartRange, saleRecords, today, transactions]);

  const paidInstallmentsRecent = useMemo(
    () =>
      installments
        .filter((i) => i.paidAmount > 0 && i.status !== 'pendente')
        .sort((a, b) => (b.paidDate || b.dueDate).localeCompare(a.paidDate || a.dueDate))
        .slice(0, 12),
    [installments]
  );

  // Unified Daily Ledger (Livro Diário / Extrato)
  const ledgerRows = useMemo<LedgerRow[]>(() => {
    const instMap = new Map(installments.map((i) => [i.id, i]));
    const rows: LedgerRow[] = [];

    const resolveVipMeta = (clientName: string) => {
      const client = clientByNameMap.get(clientName.trim().toLowerCase());
      if (!client) return { label: undefined, badgeClass: undefined };
      const vip = resolveClientVipDiscount(client);
      if (vip.tier === 'padrao') return { label: undefined, badgeClass: undefined };
      return {
        label: vip.shortLabel,
        badgeClass: VIP_TIER_MAP[vip.tier].badgeClass,
      };
    };

    // 1. Vendas PDV (saleRecords)
    for (const s of saleRecords) {
      const vipMeta = resolveVipMeta(s.clientName);
      const itemsText =
        s.items
          .map((i) => `${i.quantity}x ${i.name}${i.sku ? ` (${i.sku})` : ''}`)
          .join(', ') || 'Venda PDV';
      const isReversed = s.status === 'cancelada' || s.status === 'devolvida';
      rows.push({
        id: `sale-${s.id}`,
        date: s.saleDate,
        timeLabel: formatTimeFromIso(s.createdAt),
        sortKey: s.createdAt || `${s.saleDate}T12:00:00.000Z`,
        kind: isReversed ? 'ESTORNO' : 'VENDA',
        code: s.saleCode,
        clientName: s.clientName,
        vipTierLabel: vipMeta.label,
        vipBadgeClass: vipMeta.badgeClass,
        sellerName: s.sellerName || 'Loja',
        description: itemsText,
        paymentMethodKey: s.paymentMethod,
        paymentMethodLabel: PAYMENT_LABEL_MAP[s.paymentMethod] || s.paymentMethod,
        installmentLabel: s.paymentMethod === 'promissoria' ? 'Crediário' : 'À vista',
        status: s.status === 'concluida' ? 'pago' : s.status,
        grossBRL: s.subtotalBRL,
        discountBRL: s.discountBRL,
        interestBRL: 0,
        netBRL: isReversed ? -Math.abs(s.finalTotalBRL) : s.finalTotalBRL,
        notes: s.notes || '',
      });
    }

    // 2. Recebimentos / Entradas / Baixas de Promissória / Consignados (transactions)
    const saleCodes = new Set(saleRecords.map((s) => s.saleCode));
    const matchedConsignmentCodes = new Set<string>();
    for (const t of transactions) {
      if (t.type !== 'receita') continue;
      let alreadyInSales = false;
      for (const code of saleCodes) {
        if (code && t.description.includes(code)) {
          alreadyInSales = true;
          break;
        }
      }
      if (alreadyInSales) continue;

      const lowerDesc = (t.description || '').toLowerCase();
      const lowerCat = (t.category || '').toLowerCase();
      const payKey = inferPaymentKeyFromCategory(t.category);
      const inst = t.installmentId ? instMap.get(t.installmentId) : undefined;
      const clientName = t.counterparty || inst?.clientName || 'Cliente';
      const vipMeta = resolveVipMeta(clientName);

      let kind: LedgerEntryKind = 'RECEBIMENTO';
      let code = `REC-${t.id.slice(-5).toUpperCase()}`;
      let installmentLabel = t.status === 'pago' ? 'Quitado' : 'Em aberto';

      if (t.installmentId || lowerCat.includes('promissória') || lowerCat.includes('promissoria')) {
        kind = 'BAIXA_PROMISSORIA';
        code = t.installmentId ? `PARC-${t.installmentId.slice(-5).toUpperCase()}` : `PROM-${t.id.slice(-5).toUpperCase()}`;
        installmentLabel = inst
          ? `Parcela ${inst.installmentNumber}/${inst.totalInstallments}`
          : 'Parcela crediário';
      } else if (lowerCat.includes('consignado') || lowerDesc.includes('consignado')) {
        kind = 'CONSIGNADO';
        const conCodeMatch = t.description.match(/CON-\d{4}-\d+/i);
        code = conCodeMatch ? conCodeMatch[0].toUpperCase() : `CON-${t.id.slice(-5).toUpperCase()}`;
        if (conCodeMatch) matchedConsignmentCodes.add(conCodeMatch[0].toUpperCase());
        installmentLabel = 'Baixa consignado';
      } else if (lowerDesc.includes('entrada') || lowerCat.includes('entrada')) {
        kind = 'ENTRADA';
        code = `ENT-${t.id.slice(-5).toUpperCase()}`;
        installmentLabel = 'Entrada';
      }

      const interestBRL = parseMetaAmount(t.description || '', /juros\/multa:\s*r\$\s*([\d.,]+)/i);
      const discountBRL = parseMetaAmount(t.description || '', /desconto:\s*r\$\s*([\d.,]+)/i);
      const grossBRL = Number((t.amount - interestBRL + discountBRL).toFixed(2));
      const dateStr = t.paidDate || t.dueDate;

      rows.push({
        id: `tx-${t.id}`,
        date: dateStr,
        timeLabel: '—',
        sortKey: `${dateStr}T10:00:00.000Z`,
        kind,
        code,
        clientName,
        vipTierLabel: vipMeta.label,
        vipBadgeClass: vipMeta.badgeClass,
        sellerName: t.sellerName || 'Loja',
        description: t.description || t.category,
        paymentMethodKey: payKey,
        paymentMethodLabel: PAYMENT_LABEL_MAP[payKey] || t.category,
        installmentLabel,
        status: t.status,
        grossBRL: grossBRL > 0 ? grossBRL : t.amount,
        discountBRL,
        interestBRL,
        netBRL: t.amount,
        notes: t.category,
        installment: inst,
      });
    }

    // 3. Consignados registrados (caso não tenham transação equivalente listada)
    for (const c of consignments) {
      if (matchedConsignmentCodes.has(c.consignmentCode.toUpperCase())) continue;
      const vipMeta = resolveVipMeta(c.clientName);
      rows.push({
        id: `con-${c.id}`,
        date: c.withdrawnDate,
        timeLabel: '—',
        sortKey: `${c.withdrawnDate}T09:00:00.000Z`,
        kind: 'CONSIGNADO',
        code: c.consignmentCode,
        clientName: c.clientName,
        vipTierLabel: vipMeta.label,
        vipBadgeClass: vipMeta.badgeClass,
        sellerName: c.sellerName || 'Loja',
        description: c.itemsSummary || `${c.totalItemsCount} peça(s) em consignação`,
        paymentMethodKey: 'consignado',
        paymentMethodLabel: 'Consignado',
        installmentLabel: `${c.convertedItemsCount}/${c.totalItemsCount} conv.`,
        status: c.status === 'convertido_venda' ? 'pago' : c.status,
        grossBRL: c.totalValue,
        discountBRL: 0,
        interestBRL: 0,
        netBRL: c.convertedValue > 0 ? c.convertedValue : c.totalValue,
        notes: c.notes || '',
      });
    }

    // 4. Estornos auditados (auditLogs)
    for (const log of auditLogs) {
      const upperAction = (log.action || '').toUpperCase();
      if (log.actionType !== 'ESTORNO' && !upperAction.includes('ESTORN')) continue;
      const dateStr = (log.occurredAt || today).slice(0, 10);
      const clientName = log.targetLabel || log.actorName || 'Cliente';
      const vipMeta = resolveVipMeta(clientName);
      const parsedVal = parseMetaAmount(log.summary || '', /r\$\s*([\d.,]+)/i);
      rows.push({
        id: `aud-${log.id}`,
        date: dateStr,
        timeLabel: formatTimeFromIso(log.occurredAt),
        sortKey: log.occurredAt || `${dateStr}T23:59:00.000Z`,
        kind: 'ESTORNO',
        code: `EST-${log.id.slice(-5).toUpperCase()}`,
        clientName,
        vipTierLabel: vipMeta.label,
        vipBadgeClass: vipMeta.badgeClass,
        sellerName: log.actorName || 'Sistema',
        description: log.summary,
        paymentMethodKey: 'estorno',
        paymentMethodLabel: 'Estorno Auditado',
        installmentLabel: 'Reversão',
        status: 'estornado',
        grossBRL: parsedVal,
        discountBRL: 0,
        interestBRL: 0,
        netBRL: parsedVal > 0 ? -parsedVal : 0,
        notes: log.details || log.action,
      });
    }

    return rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [auditLogs, clientByNameMap, consignments, installments, saleRecords, today, transactions]);

  const filteredLedger = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (filterKind !== 'todos' && row.kind !== filterKind) return false;
      if (filterSeller !== 'todas' && row.sellerName.toLowerCase() !== filterSeller.toLowerCase()) {
        return false;
      }
      if (filterPayment !== 'todos' && row.paymentMethodKey !== filterPayment) return false;
      if (filterStatus !== 'todos' && row.status !== filterStatus) return false;
      if (q) {
        const hay = `${row.code} ${row.clientName} ${row.sellerName} ${row.description} ${row.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dateFrom, dateTo, filterKind, filterPayment, filterSeller, filterStatus, ledgerRows, searchText]);

  const ledgerTotals = useMemo(() => {
    let soldBRL = 0;
    let receivedBRL = 0;
    let discountBRL = 0;
    let interestBRL = 0;
    let netBalanceBRL = 0;
    for (const r of filteredLedger) {
      if (r.kind === 'VENDA') soldBRL += r.netBRL;
      if (
        r.kind === 'RECEBIMENTO' ||
        r.kind === 'ENTRADA' ||
        r.kind === 'BAIXA_PROMISSORIA' ||
        (r.kind === 'CONSIGNADO' && r.status === 'pago')
      ) {
        receivedBRL += r.netBRL;
      }
      if (r.kind === 'ESTORNO' && r.netBRL < 0) {
        receivedBRL += r.netBRL;
      }
      discountBRL += r.discountBRL;
      interestBRL += r.interestBRL;
      netBalanceBRL += r.netBRL;
    }
    return {
      soldBRL: Number(soldBRL.toFixed(2)),
      receivedBRL: Number(receivedBRL.toFixed(2)),
      discountBRL: Number(discountBRL.toFixed(2)),
      interestBRL: Number(interestBRL.toFixed(2)),
      netBalanceBRL: Number(netBalanceBRL.toFixed(2)),
    };
  }, [filteredLedger]);

  const exportLedgerCsv = () => {
    const header = [
      'Data',
      'Hora',
      'Tipo',
      'Código',
      'Cliente',
      'VIP',
      'Vendedora',
      'Itens / Descrição',
      'Forma',
      'Parcelas / Status',
      'Bruto (R$)',
      'Desconto (R$)',
      'Juros/Multa (R$)',
      'Líquido (R$)',
      'Observação',
    ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const csvLines = [
      header.map(escapeCsv).join(';'),
      ...filteredLedger.map((r) =>
        [
          formatDateBR(r.date),
          r.timeLabel,
          KIND_META[r.kind].label,
          r.code,
          r.clientName,
          r.vipTierLabel || 'Padrão',
          r.sellerName,
          r.description,
          r.paymentMethodLabel,
          `${r.installmentLabel} · ${r.status}`,
          r.grossBRL.toFixed(2).replace('.', ','),
          r.discountBRL.toFixed(2).replace('.', ','),
          r.interestBRL.toFixed(2).replace('.', ','),
          r.netBRL.toFixed(2).replace('.', ','),
          r.notes,
        ]
          .map(escapeCsv)
          .join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Livro_Diario_Vendas_Recebimentos_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportLedgerExcel = () => {
    const sheetData = filteredLedger.map((r) => ({
      Data: formatDateBR(r.date),
      Hora: r.timeLabel,
      Tipo: KIND_META[r.kind].label,
      Código: r.code,
      Cliente: r.clientName,
      VIP: r.vipTierLabel || 'Padrão',
      Vendedora: r.sellerName,
      'Itens / Descrição': r.description,
      'Forma de Pagamento': r.paymentMethodLabel,
      'Parcelas / Status': `${r.installmentLabel} · ${r.status}`,
      'Valor Bruto (R$)': Number(r.grossBRL.toFixed(2)),
      'Desconto (R$)': Number(r.discountBRL.toFixed(2)),
      'Juros / Multa (R$)': Number(r.interestBRL.toFixed(2)),
      'Valor Líquido (R$)': Number(r.netBRL.toFixed(2)),
      'Observação / Comprovante': r.notes,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Livro Diário');
    XLSX.writeFile(wb, `Livro_Diario_Vendas_Recebimentos_${today}.xlsx`);
  };

  const handlePrintFilteredStatement = () => {
    printLedgerStatementReport({
      businessName,
      periodLabel: `${dateFrom ? formatDateBR(dateFrom) : 'Início'} até ${dateTo ? formatDateBR(dateTo) : 'Hoje'}`,
      filterSummary: [
        filterKind !== 'todos' ? `Tipo: ${KIND_META[filterKind].label}` : 'Todos os tipos',
        filterSeller !== 'todas' ? `Vendedora: ${filterSeller}` : 'Todas vendedoras',
        filterPayment !== 'todos' ? `Forma: ${PAYMENT_LABEL_MAP[filterPayment] || filterPayment}` : 'Todas formas',
        filterStatus !== 'todos' ? `Status: ${filterStatus}` : 'Todos status',
      ].join(' · '),
      totals: ledgerTotals,
      rows: filteredLedger.map((r) => ({
        dateTimeLabel: `${formatDateBR(r.date)} ${r.timeLabel !== '—' ? r.timeLabel : ''}`.trim(),
        kindLabel: KIND_META[r.kind].label,
        code: r.code,
        clientName: r.vipTierLabel ? `${r.clientName} (${r.vipTierLabel})` : r.clientName,
        sellerName: r.sellerName,
        description: r.description,
        paymentMethodLabel: r.paymentMethodLabel,
        statusLabel: `${r.installmentLabel} · ${r.status.toUpperCase()}`,
        grossBRL: r.grossBRL,
        discountBRL: r.discountBRL,
        interestBRL: r.interestBRL,
        netBRL: r.netBRL,
        notes: r.notes,
      })),
    });
  };

  const handleRevert = async (inst: InstallmentComputed) => {
    setRevertingId(inst.id);
    try {
      await onRevertInstallmentPayment(inst);
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-[#111114] via-[#18181B] to-red-950/35 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-[0.18em] text-amber-400 font-bold">
            Frente de Caixa &amp; Conciliação
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
            Vendas &amp; Recebimentos
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Resumo diário, gráfico de vendas diárias/semanais, lançamentos rápidos, estorno auditado e livro diário completo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
              isOnline
                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40'
                : 'bg-amber-950/40 text-amber-300 border-amber-500/40'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline'} · Fila: {offlineQueue.length}
          </span>
          <button
            type="button"
            onClick={() => void onSyncOfflineQueue()}
            disabled={!isOnline || syncingOffline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-500 hover:bg-amber-400 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
            {syncingOffline ? 'Sincronizando...' : 'Sincronizar Fila Offline'}
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2 p-1 rounded-xl bg-[#111114] border border-zinc-800">
        {(
          [
            { id: 'resumo', label: 'Resumo do Dia', icon: TrendingUp },
            { id: 'venda', label: 'Lançar Venda', icon: ShoppingBag },
            { id: 'recebimento', label: 'Lançar Recebimento', icon: DollarSign },
            { id: 'livro', label: 'Livro Diário / Extrato', icon: BookOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* RESUMO DO DIA */}
      {subTab === 'resumo' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Total Vendido Hoje</span>
                <ArrowUpRight className="w-4 h-4 text-red-400" />
              </div>
              <p className="text-2xl font-mono font-bold text-white mt-2">
                {formatCurrencyBRL(dailySummary.totalSoldToday)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {dailySummary.salesCountToday} venda(s) registrada(s) hoje
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Total Recebido Hoje</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-2xl font-mono font-bold text-emerald-300 mt-2">
                {formatCurrencyBRL(dailySummary.totalReceivedToday)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {dailySummary.receiptsCountToday} entrada(s) efetivada(s) no caixa
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Ticket Médio (Hoje)</span>
                <TrendingUp className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-2xl font-mono font-bold text-amber-300 mt-2">
                {formatCurrencyBRL(dailySummary.avgTicketToday)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Média por venda concluída hoje
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Fila Offline Pendente</span>
                {offlineQueue.length > 0 ? (
                  <WifiOff className="w-4 h-4 text-amber-400" />
                ) : (
                  <Wifi className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <p className="text-2xl font-mono font-bold text-white mt-2">
                {offlineQueue.length}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {offlineQueue.length === 0
                  ? 'Tudo sincronizado com a loja'
                  : 'Clique em Sincronizar Fila Offline acima'}
              </p>
            </div>
          </div>

          {/* Interactive Recharts Sales Chart */}
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-400" />
                  Desempenho de Vendas &amp; Recebimentos
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {chartRange === 'diario'
                    ? 'Comparativo diário dos últimos 14 dias (Vendas x Recebimentos).'
                    : 'Comparativo semanal das últimas 8 semanas (Vendas x Recebimentos).'}
                </p>
              </div>
              <div className="inline-flex rounded-lg bg-[#18181B] p-1 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setChartRange('diario')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    chartRange === 'diario'
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Diário (14 dias)
                </button>
                <button
                  type="button"
                  onClick={() => setChartRange('semanal')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    chartRange === 'semanal'
                      ? 'bg-amber-500 text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Semanal (8 semanas)
                </button>
              </div>
            </div>

            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#a1a1aa"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#27272a' }}
                  />
                  <YAxis
                    stroke="#a1a1aa"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `R$${(v / 1000).toFixed(1)}k` : `R$${v}`
                    }
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#111114',
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      borderRadius: '10px',
                      color: '#f4f4f5',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown, item: { payload?: { ticketMedio?: number; count?: number } }) => {
                      const num = Number(value) || 0;
                      const label = name === 'vendas' ? 'Vendas' : 'Recebimentos';
                      if (name === 'vendas' && item?.payload?.count) {
                        return [
                          `${formatCurrencyBRL(num)} (${item.payload.count} venda(s) · ticket ${formatCurrencyBRL(item.payload.ticketMedio || 0)})`,
                          label,
                        ];
                      }
                      return [formatCurrencyBRL(num), label];
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '12px', color: '#d4d4d8' }}
                    formatter={(val: string) => (val === 'vendas' ? 'Vendas (R$)' : 'Recebimentos (R$)')}
                  />
                  <Bar
                    dataKey="vendas"
                    name="vendas"
                    fill="#dc2626"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="recebimentos"
                    name="recebimentos"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* À Vista vs Parcelas / Promissórias */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">
                Entradas à Vista vs. Parcelas / Promissórias (Hoje)
              </h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Vendas à Vista / PIX / Cartão</span>
                  <strong className="font-mono text-emerald-300">
                    {formatCurrencyBRL(dailySummary.cashInSalesToday)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Vendas no Crediário / Promissória</span>
                  <strong className="font-mono text-amber-300">
                    {formatCurrencyBRL(dailySummary.promissorySalesToday)}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs border-t border-zinc-800 pt-2">
                  <span className="text-zinc-300">Parcelas de Promissória Recebidas Hoje</span>
                  <strong className="font-mono text-white">
                    {formatCurrencyBRL(dailySummary.receivedInstallmentsToday)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-white">Ações Rápidas do Balcão</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Lance uma nova venda com desconto VIP automático ou registre uma baixa de parcela, consignado ou entrada avulsa.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setSubTab('venda')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  <ShoppingBag className="w-4 h-4" />
                  + Lançar Venda
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('recebimento')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-black bg-amber-500 hover:bg-amber-400 rounded-lg"
                >
                  <DollarSign className="w-4 h-4" />
                  + Lançar Recebimento
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('livro')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400/50 rounded-lg"
                >
                  <BookOpen className="w-4 h-4 text-amber-400" />
                  Ver Livro Diário
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LANÇAR VENDA */}
      {subTab === 'venda' && (
        <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
          <h3 className="font-display text-base font-bold text-white mb-4 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-red-400" />
            Lançamento Completo de Venda
          </h3>
          <QuickSaleForm
            products={products}
            clients={clients}
            accounts={accounts}
            sellersList={sellersList}
            activeSellerDefault={activeSellerDefault}
            defaultInterestRate={defaultInterestRate}
            defaultCardFeePercent={defaultCardFeePercent}
            defaultTaxPercent={defaultTaxPercent}
            defaultCommissionPercent={defaultCommissionPercent}
            maxDiscountPercent={maxDiscountPercent}
            onRecordSale={onRecordSale}
          />
        </div>
      )}

      {/* LANÇAR RECEBIMENTO + ESTORNO AUDITADO */}
      {subTab === 'recebimento' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
            <h3 className="font-display text-base font-bold text-white mb-4 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-amber-400" />
              Lançar Recebimento (Baixa Parcial/Total, Consignado ou Avulso)
            </h3>
            <QuickReceiptForm
              installments={installments}
              consignments={consignments}
              clients={clients}
              accounts={accounts}
              sellersList={sellersList}
              activeSellerDefault={activeSellerDefault}
              onSubmitReceipt={onSubmitReceipt}
            />
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-red-400" />
              Baixas Recentes — Estorno Auditado
            </h3>
            {paidInstallmentsRecent.length === 0 ? (
              <p className="text-xs text-zinc-500">Nenhuma baixa de parcela registrada ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[10px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                    <tr>
                      <th className="py-2 pr-3">Cliente</th>
                      <th className="py-2 pr-3">Parcela</th>
                      <th className="py-2 pr-3">Pago em</th>
                      <th className="py-2 pr-3 text-right">Valor Pago</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {paidInstallmentsRecent.map((inst) => (
                      <tr key={inst.id}>
                        <td className="py-2.5 pr-3 font-medium text-white">{inst.clientName}</td>
                        <td className="py-2.5 pr-3 text-zinc-400">
                          {inst.installmentNumber}/{inst.totalInstallments}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-400">
                          {inst.paidDate ? formatDateBR(inst.paidDate) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-emerald-300 font-semibold">
                          {formatCurrencyBRL(inst.paidAmount)}
                        </td>
                        <td className="py-2.5 pr-3 uppercase text-[10px] text-amber-300 font-semibold">
                          {inst.status}
                        </td>
                        <td className="py-2.5 text-right">
                          {canProcessReturns && (
                            <button
                              type="button"
                              disabled={revertingId === inst.id}
                              onClick={() => void handleRevert(inst)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-300 bg-red-950/40 border border-red-500/40 hover:bg-red-900/50 rounded-md disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              {revertingId === inst.id ? 'Estornando...' : 'Estornar'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIVRO DIÁRIO / EXTRATO */}
      {subTab === 'livro' && (
        <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Livro Diário / Extrato Unificado
              </h3>
              <p className="text-xs text-zinc-400">
                {filteredLedger.length} lançamento(s) — ordem cronológica decrescente (vendas, entradas, baixas, consignados e estornos).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportLedgerCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400/60 rounded-lg"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={exportLedgerExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-black bg-amber-500 hover:bg-amber-400 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Exportar Excel
              </button>
              <button
                type="button"
                onClick={handlePrintFilteredStatement}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Extrato
              </button>
            </div>
          </div>

          {/* Top Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="rounded-xl bg-[#18181B] border border-zinc-800 px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400">Total Vendido</span>
              <p className="font-mono text-sm font-bold text-red-300 mt-0.5">
                {formatCurrencyBRL(ledgerTotals.soldBRL)}
              </p>
            </div>
            <div className="rounded-xl bg-[#18181B] border border-zinc-800 px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400">Total Recebido</span>
              <p className="font-mono text-sm font-bold text-emerald-300 mt-0.5">
                {formatCurrencyBRL(ledgerTotals.receivedBRL)}
              </p>
            </div>
            <div className="rounded-xl bg-[#18181B] border border-zinc-800 px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400">Descontos</span>
              <p className="font-mono text-sm font-bold text-amber-300 mt-0.5">
                {formatCurrencyBRL(ledgerTotals.discountBRL)}
              </p>
            </div>
            <div className="rounded-xl bg-[#18181B] border border-zinc-800 px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400">Juros / Multa</span>
              <p className="font-mono text-sm font-bold text-sky-300 mt-0.5">
                {formatCurrencyBRL(ledgerTotals.interestBRL)}
              </p>
            </div>
            <div className="rounded-xl bg-[#18181B] border border-amber-500/40 px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-amber-300">Saldo Líquido</span>
              <p className="font-mono text-sm font-bold text-white mt-0.5">
                {formatCurrencyBRL(ledgerTotals.netBalanceBRL)}
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Data inicial"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Data final"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
            <select
              value={filterKind}
              onChange={(e) => setFilterKind(e.target.value as 'todos' | LedgerEntryKind)}
              aria-label="Filtrar por tipo"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            >
              <option value="todos">Todos Tipos</option>
              <option value="VENDA">Venda</option>
              <option value="RECEBIMENTO">Recebimento</option>
              <option value="ENTRADA">Entrada</option>
              <option value="BAIXA_PROMISSORIA">Baixa Promissória</option>
              <option value="CONSIGNADO">Consignado</option>
              <option value="ESTORNO">Estorno</option>
            </select>
            <select
              value={filterSeller}
              onChange={(e) => setFilterSeller(e.target.value)}
              aria-label="Filtrar por vendedora"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            >
              <option value="todas">Todas Vendedoras</option>
              {sellersList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value)}
              aria-label="Filtrar por forma de pagamento"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            >
              <option value="todos">Todas Formas</option>
              {Object.entries(PAYMENT_LABEL_MAP)
                .filter(([k]) => k !== 'receita')
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filtrar por status"
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            >
              <option value="todos">Todos Status</option>
              <option value="pago">Pago / Concluído</option>
              <option value="pendente">Pendente</option>
              <option value="em_aberto">Em aberto</option>
              <option value="atrasado">Atrasado</option>
              <option value="estornado">Estornado</option>
              <option value="cancelada">Cancelada</option>
              <option value="devolvida">Devolvida</option>
            </select>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar cliente, código, item..."
              className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[1180px]">
              <thead className="text-[10px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                <tr>
                  <th className="py-2 pr-3">Data e Hora</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Código/ID</th>
                  <th className="py-2 pr-3">Cliente</th>
                  <th className="py-2 pr-3">Vendedora</th>
                  <th className="py-2 pr-3">Itens / Descrição</th>
                  <th className="py-2 pr-3">Forma de Pagamento</th>
                  <th className="py-2 pr-3">Parcelas / Status</th>
                  <th className="py-2 pr-3 text-right">Valor Bruto</th>
                  <th className="py-2 pr-3 text-right">Desconto</th>
                  <th className="py-2 pr-3 text-right">Juros/Multa</th>
                  <th className="py-2 pr-3 text-right">Valor Líquido</th>
                  <th className="py-2 pr-3">Obs / Comprovante</th>
                  <th className="py-2 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredLedger.map((row) => (
                  <tr key={row.id} className="hover:bg-[#18181B]/60">
                    <td className="py-2.5 pr-3 text-zinc-300 whitespace-nowrap">
                      <div>{formatDateBR(row.date)}</div>
                      {row.timeLabel !== '—' && (
                        <div className="text-[10px] text-zinc-500 font-mono">{row.timeLabel}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${KIND_META[row.kind].badgeClass}`}
                      >
                        {KIND_META[row.kind].label}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-zinc-400 whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-white whitespace-nowrap">{row.clientName}</div>
                      {row.vipTierLabel && (
                        <span
                          className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border ${row.vipBadgeClass}`}
                        >
                          {row.vipTierLabel}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-400 whitespace-nowrap">{row.sellerName}</td>
                    <td className="py-2.5 pr-3 text-zinc-300 max-w-[240px]">
                      <div className="truncate" title={row.description}>
                        {row.description}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-300 whitespace-nowrap">
                      {row.paymentMethodLabel}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <div className="text-zinc-300 text-[11px]">{row.installmentLabel}</div>
                      <div className="uppercase text-[10px] font-semibold text-amber-300">
                        {row.status}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-zinc-300 whitespace-nowrap">
                      {formatCurrencyBRL(row.grossBRL)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-amber-300 whitespace-nowrap">
                      {row.discountBRL > 0 ? `- ${formatCurrencyBRL(row.discountBRL)}` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-sky-300 whitespace-nowrap">
                      {row.interestBRL > 0 ? `+ ${formatCurrencyBRL(row.interestBRL)}` : '—'}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono font-bold whitespace-nowrap ${
                        row.netBRL < 0 ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {formatCurrencyBRL(row.netBRL)}
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-400 max-w-[180px]">
                      <div className="truncate" title={row.notes}>
                        {row.notes || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          printSaleOrReceiptVoucher({
                            businessName,
                            voucherType: KIND_META[row.kind].label.toUpperCase(),
                            code: row.code,
                            date: row.date,
                            clientName: row.clientName,
                            sellerName: row.sellerName,
                            paymentMethodLabel: row.paymentMethodLabel,
                            statusLabel: `${row.installmentLabel} · ${row.status.toUpperCase()}`,
                            description: row.description,
                            grossAmountBRL: row.grossBRL,
                            discountBRL: row.discountBRL,
                            interestBRL: row.interestBRL,
                            amountBRL: row.netBRL,
                            notes: row.notes,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-md"
                      >
                        <Printer className="w-3 h-3" />
                        Imprimir
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredLedger.length === 0 && (
                  <tr>
                    <td colSpan={14} className="py-6 text-center text-zinc-500">
                      Nenhum lançamento encontrado para os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="border-t-2 border-amber-500/40 bg-[#18181B]/80 font-mono text-xs font-bold">
                <tr>
                  <td colSpan={8} className="py-3 pr-3 font-sans text-zinc-200">
                    Resumo do extrato filtrado ({filteredLedger.length} registro(s)) — Vendido:{' '}
                    <span className="text-red-300">{formatCurrencyBRL(ledgerTotals.soldBRL)}</span> · Recebido:{' '}
                    <span className="text-emerald-300">{formatCurrencyBRL(ledgerTotals.receivedBRL)}</span>
                  </td>
                  <td className="py-3 pr-3 text-right text-zinc-400">—</td>
                  <td className="py-3 pr-3 text-right text-amber-300">
                    {formatCurrencyBRL(ledgerTotals.discountBRL)}
                  </td>
                  <td className="py-3 pr-3 text-right text-sky-300">
                    {formatCurrencyBRL(ledgerTotals.interestBRL)}
                  </td>
                  <td className="py-3 pr-3 text-right text-white">
                    {formatCurrencyBRL(ledgerTotals.netBalanceBRL)}
                  </td>
                  <td colSpan={2} className="py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
