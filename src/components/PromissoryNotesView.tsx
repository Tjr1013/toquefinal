import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  FinancialAccount,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import {
  addMonthsISO,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import { exportPortfolioToExcel } from '../lib/excelEngine';
import { buildCollectionMessage } from '../lib/firestoreService';
import { ListPaginationBar } from './ListPaginationBar';

interface PromissoryNotesViewProps {
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  clients: BoutiqueClient[];
  transactions?: FinancialTransaction[];
  sellersList?: string[];
  activeSellerDefault?: string;
  prefillClient?: BoutiqueClient | null;
  defaultInterestRate: number;
  alertMinDays: number;
  alertMaxDays: number;
  isModalOpen: boolean;
  onSetModalOpen: (open: boolean) => void;
  onCreateNote: (input: {
    clientName: string;
    clientDocument: string;
    clientPhone: string;
    openingDate: string;
    firstDueDate: string;
    totalAmount: number;
    installmentsCount: number;
    interestRateMonthly: number;
    accountId: string;
    sellerName?: string;
    roomLabel?: string;
    notes: string;
  }) => Promise<void>;
  onPayInstallment: (
    inst: InstallmentComputed,
    allNoteInsts: InstallmentComputed[],
    paidAmount: number,
    paidDate: string,
    accountId: string
  ) => Promise<void>;
  onRevertInstallment: (inst: InstallmentComputed) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

type NoteFilter = 'todas' | 'ativas' | 'alerta_30_45' | 'atrasadas' | 'quitadas';

export const PromissoryNotesView: React.FC<PromissoryNotesViewProps> = ({
  notes,
  installments,
  accounts,
  clients,
  transactions = [],
  sellersList = ['Amanda Ribeiro', 'Beatriz Nogueira'],
  activeSellerDefault = '',
  prefillClient,
  defaultInterestRate,
  alertMinDays,
  alertMaxDays,
  isModalOpen,
  onSetModalOpen,
  onCreateNote,
  onPayInstallment,
  onRevertInstallment,
  onDeleteNote,
}) => {
  const [viewMode, setViewMode] = useState<'notas' | 'compras'>('notas');
  const [filter, setFilter] = useState<NoteFilter>('todas');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);

  // Payment modal state
  const [payingInst, setPayingInst] = useState<InstallmentComputed | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payAccountId, setPayAccountId] = useState(accounts[0]?.id ?? '');
  const [submitting, setSubmitting] = useState(false);

  // New Note form state
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientDocument, setClientDocument] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [openingDate, setOpeningDate] = useState(todayISO());
  const [firstDueDate, setFirstDueDate] = useState(addMonthsISO(todayISO(), 1));
  const [totalAmount, setTotalAmount] = useState('');
  const [installmentsCount, setInstallmentsCount] = useState('3');
  const [interestRateMonthly, setInterestRateMonthly] = useState(String(defaultInterestRate));
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [sellerName, setSellerName] = useState(activeSellerDefault || sellersList[0] || 'Amanda Ribeiro');
  const [roomLabel] = useState('Balcão Principal');
  const [noteObs, setNoteObs] = useState('');

  useEffect(() => {
    if (prefillClient && isModalOpen) {
      setSelectedClientId(prefillClient.id);
      setClientName(prefillClient.name);
      setClientDocument(prefillClient.cpfCnpj);
      setClientPhone(prefillClient.whatsapp);
    }
  }, [prefillClient, isModalOpen]);

  const handleSelectClient = (cid: string) => {
    setSelectedClientId(cid);
    const c = clients.find((item) => item.id === cid);
    if (c) {
      setClientName(c.name);
      setClientDocument(c.cpfCnpj);
      setClientPhone(c.whatsapp);
    }
  };

  const installmentsByNote = useMemo(() => {
    const map = new Map<string, InstallmentComputed[]>();
    for (const inst of installments) {
      const list = map.get(inst.noteId) ?? [];
      list.push(inst);
      map.set(inst.noteId, list);
    }
    map.forEach((list) => list.sort((a, b) => a.installmentNumber - b.installmentNumber));
    return map;
  }, [installments]);

  const enrichedNotes = useMemo(() => {
    return notes
      .map((note) => {
        const insts = installmentsByNote.get(note.id) ?? [];
        const paidCount = insts.filter((i) => i.status === 'pago').length;
        const totalPaid = insts.reduce((acc, i) => acc + i.paidAmount, 0);
        const totalOpen = insts.reduce((acc, i) => acc + i.remainingAmount, 0);
        const nextPending = insts.find((i) => i.status !== 'pago');
        const has30to45 = insts.some((i) => i.agingBucket === 'alerta_30_45');
        const hasOverdue = insts.some((i) => i.daysOverdue > 0);
        const maxDelay = insts.reduce((m, i) => Math.max(m, i.daysOverdue), 0);

        return {
          note,
          insts,
          paidCount,
          totalPaid,
          totalOpen,
          nextPending,
          has30to45,
          hasOverdue,
          maxDelay,
        };
      })
      .filter((item) => {
        const q = search.trim().toLowerCase();
        if (q) {
          const matchesClient = item.note.clientName.toLowerCase().includes(q);
          const matchesDoc = item.note.clientDocument.toLowerCase().includes(q);
          const matchesSeller = (item.note.sellerName || '').toLowerCase().includes(q);
          if (!matchesClient && !matchesDoc && !matchesSeller) return false;
        }
        if (filter === 'ativas') return item.note.status === 'ativa';
        if (filter === 'quitadas') return item.note.status === 'quitada';
        if (filter === 'alerta_30_45') return item.has30to45;
        if (filter === 'atrasadas') return item.hasOverdue;
        return true;
      })
      .sort((a, b) => b.maxDelay - a.maxDelay || b.note.openingDate.localeCompare(a.note.openingDate));
  }, [notes, installmentsByNote, search, filter]);

  const pageSize = 12;
  const pagedNotes = useMemo(() => {
    const start = (page - 1) * pageSize;
    return enrichedNotes.slice(start, start + pageSize);
  }, [enrichedNotes, page]);

  // Unified Purchase Registry (Notes + Direct/Card Revenue Transactions)
  const unifiedPurchases = useMemo(() => {
    const noteItems = notes
      .filter((n) => n.status !== 'cancelada')
      .map((n) => ({
        id: `note-${n.id}`,
        date: n.openingDate,
        clientName: n.clientName,
        sellerName: n.sellerName || 'Consultora Boutique',
        channel: `Promissória ${n.installmentsCount}x`,
        description: n.notes || 'Crediário Toque Final Boutique',
        amount: n.totalAmount,
        statusLabel: n.status === 'quitada' ? 'Quitada' : 'Ativa / Parcelado',
        isCrediario: true,
      }));
    const directItems = transactions
      .filter((t) => t.type === 'receita' && !t.installmentId)
      .map((t) => ({
        id: `tx-${t.id}`,
        date: t.paidDate || t.dueDate,
        clientName: t.counterparty || 'Cliente Balcão',
        sellerName: t.sellerName || 'Consultora Boutique',
        channel: t.category || 'Venda Direta',
        description: t.description,
        amount: t.amount,
        statusLabel: t.status === 'pago' ? 'Pago' : 'Pendente',
        isCrediario: false,
      }));
    const q = search.trim().toLowerCase();
    return [...noteItems, ...directItems]
      .filter((p) => {
        if (!q) return true;
        return (
          p.clientName.toLowerCase().includes(q) ||
          p.sellerName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.channel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [notes, transactions, search]);

  // Dashboard Metrics & Charts
  const dashboardStats = useMemo(() => {
    const activeNotes = notes.filter((n) => n.status !== 'cancelada');
    const totalNotesAmount = activeNotes.reduce((s, n) => s + n.totalAmount, 0);
    const directSalesAmount = transactions
      .filter((t) => t.type === 'receita' && !t.installmentId)
      .reduce((s, t) => s + t.amount, 0);
    const totalPurchases = totalNotesAmount + directSalesAmount;
    const totalOrdersCount =
      activeNotes.length + transactions.filter((t) => t.type === 'receita' && !t.installmentId).length;
    const avgPurchaseTicket = totalOrdersCount > 0 ? totalPurchases / totalOrdersCount : 0;

    const activeInsts = installments.filter((i) => i.noteStatus !== 'cancelada');
    const totalOpen = activeInsts.reduce((s, i) => s + i.remainingAmount, 0);
    const totalOverdue = activeInsts
      .filter((i) => i.daysOverdue > 0 && i.remainingAmount > 0)
      .reduce((s, i) => s + i.updatedAmountDue, 0);
    const totalReceived = activeInsts.reduce((s, i) => s + i.paidAmount, 0);
    const recoveryPct =
      totalReceived + totalOpen > 0 ? (totalReceived / (totalReceived + totalOpen)) * 100 : 100;

    // Monthly 6m Chart (Compras vs Recebimentos)
    const now = new Date();
    const months: {
      key: string;
      label: string;
      promissorias: number;
      vistaCartao: number;
      recebimentos: number;
    }[] = [];
    for (let offset = 5; offset >= 0; offset--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
      months.push({ key, label, promissorias: 0, vistaCartao: 0, recebimentos: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.key, m]));
    for (const n of activeNotes) {
      const row = monthMap.get(n.openingDate.slice(0, 7));
      if (row) row.promissorias += n.totalAmount;
    }
    for (const t of transactions) {
      if (t.type !== 'receita') continue;
      const mKey = (t.paidDate || t.dueDate).slice(0, 7);
      const row = monthMap.get(mKey);
      if (!row) continue;
      if (!t.installmentId) row.vistaCartao += t.amount;
      if (t.status === 'pago') row.recebimentos += t.amount;
    }
    for (const i of activeInsts) {
      if (i.paidAmount > 0 && i.paidDate) {
        const row = monthMap.get(i.paidDate.slice(0, 7));
        if (row) row.recebimentos += i.paidAmount;
      }
    }

    // Aging Breakdown Chart
    const agingCounts = [
      { faixa: 'A vencer', valor: 0, color: '#3B82F6' },
      { faixa: '1–29d', valor: 0, color: '#F59E0B' },
      { faixa: `${alertMinDays}–${alertMaxDays}d`, valor: 0, color: '#DC2626' },
      { faixa: `${alertMaxDays}d+`, valor: 0, color: '#991B1B' },
      { faixa: 'Quitadas', valor: 0, color: '#10B981' },
    ];
    for (const i of activeInsts) {
      if (i.agingBucket === 'quitada') agingCounts[4].valor += i.paidAmount;
      else if (i.agingBucket === 'a_vencer') agingCounts[0].valor += i.remainingAmount;
      else if (i.agingBucket === 'atraso_1_29') agingCounts[1].valor += i.remainingAmount;
      else if (i.agingBucket === 'alerta_30_45') agingCounts[2].valor += i.remainingAmount;
      else agingCounts[3].valor += i.remainingAmount;
    }

    return {
      totalPurchases,
      totalOrdersCount,
      avgPurchaseTicket,
      totalOpen,
      totalOverdue,
      recoveryPct,
      monthlySeries: months,
      agingBreakdown: agingCounts,
    };
  }, [notes, transactions, installments, alertMinDays, alertMaxDays]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(totalAmount.replace(',', '.'));
    const count = Math.max(1, Math.min(120, Math.round(Number(installmentsCount) || 1)));
    if (!clientName.trim() || !Number.isFinite(val) || val <= 0) return;

    setSubmitting(true);
    try {
      await onCreateNote({
        clientName: clientName.trim(),
        clientDocument: clientDocument.trim(),
        clientPhone: clientPhone.trim(),
        openingDate,
        firstDueDate,
        totalAmount: val,
        installmentsCount: count,
        interestRateMonthly: Number(interestRateMonthly.replace(',', '.')) || 0,
        accountId: accountId || accounts[0]?.id || '',
        sellerName,
        roomLabel,
        notes: noteObs.trim(),
      });
      setSelectedClientId('');
      setClientName('');
      setClientDocument('');
      setClientPhone('');
      setTotalAmount('');
      setNoteObs('');
      onSetModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPay = (inst: InstallmentComputed) => {
    setPayingInst(inst);
    setPayAmount(String(inst.remainingAmount));
    setPayDate(todayISO());
    setPayAccountId(accounts[0]?.id ?? '');
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInst) return;
    const val = Number(payAmount.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return;
    setSubmitting(true);
    try {
      const allNoteInsts = installmentsByNote.get(payingInst.noteId) ?? [payingInst];
      await onPayInstallment(payingInst, allNoteInsts, val, payDate, payAccountId || accounts[0]?.id || '');
      setPayingInst(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCharge = (inst: InstallmentComputed) => {
    const msg = buildCollectionMessage(inst);
    void navigator.clipboard.writeText(msg);
    setCopiedId(inst.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const previewInstallmentValue = useMemo(() => {
    const val = Number(totalAmount.replace(',', '.'));
    const cnt = Math.max(1, Math.round(Number(installmentsCount) || 1));
    if (!Number.isFinite(val) || val <= 0) return 0;
    return val / cnt;
  }, [totalAmount, installmentsCount]);

  return (
    <div className="space-y-5">
      {/* Dashboard KPI Strip: Promissórias & Registro de Compras */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Total Compras Registradas</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {formatCurrencyBRL(dashboardStats.totalPurchases)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {dashboardStats.totalOrdersCount} operação(ões) na carteira
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Ticket Médio de Compra</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {formatCurrencyBRL(dashboardStats.avgPurchaseTicket)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Média promissória &amp; PDV</p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Promissórias em Aberto</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {formatCurrencyBRL(dashboardStats.totalOpen)}
          </p>
          <p className={`text-xs mt-1 font-mono tabular-nums ${dashboardStats.totalOverdue > 0 ? 'text-red-400 font-semibold' : 'text-emerald-400'}`}>
            Atraso: {formatCurrencyBRL(dashboardStats.totalOverdue)}
          </p>
        </div>

        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Taxa de Adimplência</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatPercent(dashboardStats.recoveryPct)}
          </p>
          <p className="text-xs text-zinc-400 mt-1">Recuperação sobre emitido</p>
        </div>
      </div>

      {/* Dedicated Charts: Compras vs Recebimentos + Aging */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Compras Registradas vs. Recebimentos (6 Meses)
            </h3>
            <p className="text-xs text-zinc-400">
              Volume mensal emitido em promissórias, vendas diretas e baixas recebidas
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboardStats.monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(v) => formatCurrencyBRL(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: '#111114',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#f4f4f5',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#d4d4d8' }} />
                <Bar dataKey="promissorias" name="Promissórias" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="vistaCartao" name="À Vista / Cartão" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="recebimentos" name="Recebimentos" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Distribuição do Crediário por Faixa de Prazo
            </h3>
            <p className="text-xs text-zinc-400">
              Volume aberto por vencimento versus parcelas já quitadas
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboardStats.agingBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="faixa" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(v) => formatCurrencyBRL(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: '#111114',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#f4f4f5',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="valor" name="Volume" radius={[4, 4, 0, 0]} maxBarSize={32}>
                  {dashboardStats.agingBreakdown.map((entry, idx) => (
                    <Cell key={`cell-${idx}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Mode Switch + Toolbar */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('notas')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewMode === 'notas'
                  ? 'bg-red-600 text-white'
                  : 'bg-[#18181B] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Notas Promissórias ({enrichedNotes.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compras')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewMode === 'compras'
                  ? 'bg-red-600 text-white'
                  : 'bg-[#18181B] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Registro Unificado de Compras ({unifiedPurchases.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar cliente, CPF ou vendedora..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="button"
              onClick={() => exportPortfolioToExcel(notes, installments)}
              disabled={notes.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={() => onSetModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Promissória
            </button>
          </div>
        </div>

        {viewMode === 'notas' && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg w-fit">
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'ativas', label: 'Ativas' },
                { id: 'alerta_30_45', label: `Alerta ${alertMinDays}–${alertMaxDays}d` },
                { id: 'atrasadas', label: 'Em Atraso' },
                { id: 'quitadas', label: 'Quitadas' },
              ] as { id: NoteFilter; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setFilter(t.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === t.id
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {viewMode === 'compras' ? (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-3 px-4">Data Compra</th>
                  <th className="py-3 px-4">Cliente &amp; Vendedora</th>
                  <th className="py-3 px-4">Modalidade</th>
                  <th className="py-3 px-4">Peças / Descrição</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-4">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-sm">
                {unifiedPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-900/40">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                      {formatDateBR(p.date)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{p.clientName}</div>
                      <div className="text-xs text-zinc-500">Vend: {p.sellerName}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          p.isCrediario
                            ? 'bg-red-950/60 text-red-300 border border-red-700/40'
                            : 'bg-amber-950/40 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {p.channel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-300 max-w-[280px] truncate">
                      {p.description}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-white">
                      {formatCurrencyBRL(p.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          p.statusLabel === 'Quitada' || p.statusLabel === 'Pago'
                            ? 'text-emerald-400 font-semibold'
                            : 'text-amber-300 font-medium'
                        }
                      >
                        {p.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))}
                {unifiedPurchases.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-zinc-500">
                      Nenhuma compra registrada para o filtro atual.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Notes Table */
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-3 px-4 w-8"></th>
                <th className="py-3 px-4">Cliente &amp; Vendedora</th>
                <th className="py-3 px-4">Data Abertura</th>
                <th className="py-3 px-4 text-right">Valor Total</th>
                <th className="py-3 px-4 text-center">Parcelas</th>
                <th className="py-3 px-4">Próx. Pagamento</th>
                <th className="py-3 px-4 text-right">Saldo Aberto</th>
                <th className="py-3 px-4">Situação / Alerta</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {pagedNotes.map(({ note, insts, paidCount, totalOpen, nextPending, has30to45, maxDelay }) => {
                const isExpanded = expandedNoteId === note.id;
                return (
                  <React.Fragment key={note.id}>
                    <tr
                      onClick={() => setExpandedNoteId(isExpanded ? null : note.id)}
                      className={`cursor-pointer transition-colors ${
                        isExpanded ? 'bg-zinc-900/80' : 'hover:bg-zinc-900/40'
                      }`}
                    >
                      <td className="py-3 px-4 text-zinc-500">
                        {isExpanded ? <ChevronDown className="w-4 h-4 text-amber-400" /> : <ChevronRight className="w-4 h-4" />}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{note.clientName}</div>
                        <div className="text-xs text-zinc-500">
                          {[
                            note.sellerName ? `Vend: ${note.sellerName}` : '',
                            note.clientPhone,
                            note.source === 'excel' ? 'Via Excel' : 'Manual',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                        {formatDateBR(note.openingDate)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right font-medium text-white">
                        {formatCurrencyBRL(note.totalAmount)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-center text-xs text-zinc-300">
                        {paidCount}/{note.installmentsCount}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                        {nextPending ? formatDateBR(nextPending.dueDate) : 'Quitada'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-amber-400">
                        {formatCurrencyBRL(totalOpen)}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {has30to45 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Alerta {maxDelay}d ({alertMinDays}–{alertMaxDays}d)
                          </span>
                        ) : maxDelay > alertMaxDays ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-500">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Crítico {maxDelay}d
                          </span>
                        ) : maxDelay > 0 ? (
                          <span className="font-medium text-amber-400">Atraso {maxDelay}d</span>
                        ) : note.status === 'quitada' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Quitada
                          </span>
                        ) : (
                          <span className="text-zinc-400">Em dia</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {confirmDeleteNoteId === note.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteNote(note.id);
                              setConfirmDeleteNoteId(null);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNoteId(note.id)}
                            title="Excluir nota promissória"
                            className="p-1.5 text-zinc-500 hover:text-red-400 rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr>
                        <td colSpan={9} className="bg-[#09090B] px-6 py-4 border-b border-zinc-800">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="text-xs text-zinc-400">
                              <span className="font-semibold text-white">Parcelas da Nota Promissória</span>
                              {' · '}Juros padrão: <span className="font-mono tabular-nums text-amber-400">{note.interestRateMonthly}%/mês</span>
                              {note.roomLabel && ` · ${note.roomLabel}`}
                              {note.notes && ` · Obs: ${note.notes}`}
                            </div>
                          </div>
                          <div className="overflow-x-auto bg-[#111114] border border-zinc-800 rounded-lg">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                                  <th className="py-2 px-3">Parcela</th>
                                  <th className="py-2 px-3">Data Vencimento</th>
                                  <th className="py-2 px-3">Data Pagamento</th>
                                  <th className="py-2 px-3 text-right">Valor</th>
                                  <th className="py-2 px-3 text-right">Pago</th>
                                  <th className="py-2 px-3 text-right">Juros Est.</th>
                                  <th className="py-2 px-3">Status / Atraso</th>
                                  <th className="py-2 px-3 text-right">Ações</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-800/70">
                                {insts.map((inst) => (
                                  <tr key={inst.id} className="hover:bg-zinc-900/40">
                                    <td className="py-2 px-3 font-mono tabular-nums font-medium text-white">
                                      {inst.installmentNumber}/{inst.totalInstallments}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-zinc-300">
                                      {formatDateBR(inst.dueDate)}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-zinc-400">
                                      {inst.paidDate ? formatDateBR(inst.paidDate) : '—'}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-right text-white">
                                      {formatCurrencyBRL(inst.amount)}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-right text-emerald-400">
                                      {formatCurrencyBRL(inst.paidAmount)}
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-right text-zinc-400">
                                      {inst.accruedInterest > 0 ? formatCurrencyBRL(inst.accruedInterest) : '—'}
                                    </td>
                                    <td className="py-2 px-3">
                                      {inst.agingBucket === 'quitada' ? (
                                        <span className="text-emerald-400 font-medium">Quitada</span>
                                      ) : inst.agingBucket === 'alerta_30_45' ? (
                                        <span className="text-red-400 font-semibold">
                                          Alerta {inst.daysOverdue}d (30–45d)
                                        </span>
                                      ) : inst.agingBucket === 'critico_45_plus' ? (
                                        <span className="text-red-500 font-semibold">
                                          Crítico {inst.daysOverdue}d
                                        </span>
                                      ) : inst.agingBucket === 'atraso_1_29' ? (
                                        <span className="text-amber-400 font-medium">
                                          Atraso {inst.daysOverdue}d
                                        </span>
                                      ) : (
                                        <span className="text-zinc-400">A vencer</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      <div className="inline-flex items-center gap-2">
                                        {inst.status !== 'pago' ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => handleOpenPay(inst)}
                                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded transition-colors whitespace-nowrap"
                                            >
                                              Dar Baixa
                                            </button>
                                            {inst.daysOverdue > 0 && (
                                              <button
                                                type="button"
                                                onClick={() => handleCopyCharge(inst)}
                                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded transition-colors whitespace-nowrap"
                                              >
                                                <Copy className="w-3 h-3 text-red-400" />
                                                {copiedId === inst.id ? 'Copiado' : 'Cobrar'}
                                              </button>
                                            )}
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => void onRevertInstallment(inst)}
                                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-zinc-400 hover:text-white border border-zinc-800 rounded transition-colors whitespace-nowrap"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                            Estornar
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {pagedNotes.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-zinc-500">
                    Nenhuma nota promissória encontrada para os filtros selecionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ListPaginationBar
          currentPage={page}
          totalItems={enrichedNotes.length}
          pageSize={pageSize}
          onPageChange={setPage}
          itemLabel="notas promissórias"
        />
      </div>
      )}

      {/* Modal: Nova Nota Promissória */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/35 rounded-2xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Cadastrar Nova Nota Promissória
                </h2>
                <p className="text-xs text-zinc-400">
                  Informe cliente, vendedora, data de abertura, valor e parcelamento para gerar alertas automáticos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSetModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
              {clients.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Puxar da Base de Clientes (Opcional)
                  </label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Selecionar cliente cadastrado ou digitar manualmente...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.recordCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Nome do Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Ex: Fernanda Albuquerque Costa"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Vendedora / Consultora
                  </label>
                  <select
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    {sellersList.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    CPF / CNPJ
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={clientDocument}
                    onChange={(e) => setClientDocument(e.target.value)}
                    placeholder="000.000.000-00"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Data de Abertura da Nota *
                  </label>
                  <input
                    type="date"
                    required
                    value={openingDate}
                    onChange={(e) => {
                      setOpeningDate(e.target.value);
                      if (e.target.value) setFirstDueDate(addMonthsISO(e.target.value, 1));
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Vencimento da 1ª Parcela *
                  </label>
                  <input
                    type="date"
                    required
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Valor Total da Promissória (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="1890.00"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Quantidade de Parcelas *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    required
                    value={installmentsCount}
                    onChange={(e) => setInstallmentsCount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Juros Mensal de Atraso (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={interestRateMonthly}
                    onChange={(e) => setInterestRateMonthly(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Conta de Destino Padrão
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  >
                    <option value="">Sem conta vinculada</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Peças Adquiridas / Observações
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={noteObs}
                    onChange={(e) => setNoteObs(e.target.value)}
                    placeholder="Ex: Vestido Midi Preto + Blazer Alfaiataria Rubi..."
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              {previewInstallmentValue > 0 && (
                <div className="bg-[#18181B] border border-zinc-800 rounded-lg px-4 py-3 text-xs text-zinc-300 flex items-center justify-between">
                  <span>
                    Previsão do parcelamento: <strong className="font-mono text-white">{installmentsCount}x</strong> mensais a partir de{' '}
                    <strong className="font-mono text-white">{formatDateBR(firstDueDate)}</strong>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-amber-400">
                    {formatCurrencyBRL(previewInstallmentValue)} / parcela
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => onSetModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
                >
                  {submitting ? 'Salvando...' : 'Salvar Nota Promissória'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Pagamento de Parcela */}
      {payingInst && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">
                Registrar Pagamento — Parcela {payingInst.installmentNumber}/{payingInst.totalInstallments}
              </h3>
              <button
                type="button"
                onClick={() => setPayingInst(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPay} className="mt-4 space-y-4">
              <div className="text-xs text-zinc-400 space-y-1">
                <p>
                  Cliente: <strong className="text-white">{payingInst.clientName}</strong>
                </p>
                <p>
                  Vencimento: <span className="font-mono text-zinc-200">{formatDateBR(payingInst.dueDate)}</span>
                  {payingInst.daysOverdue > 0 && ` · ${payingInst.daysOverdue} dias de atraso`}
                </p>
                {payingInst.accruedInterest > 0 && (
                  <p className="text-amber-400">
                    Juros estimados: <span className="font-mono">{formatCurrencyBRL(payingInst.accruedInterest)}</span> (Total c/ juros: {formatCurrencyBRL(payingInst.updatedAmountDue)})
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Valor Recebido na Parcela (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payingInst.amount}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Data do Pagamento
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Creditar na Conta Financeira
                </label>
                <select
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-red-600"
                >
                  <option value="">Apenas baixar parcela</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setPayingInst(null)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
                >
                  {submitting ? 'Confirmando...' : 'Confirmar Recebimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
