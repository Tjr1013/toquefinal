import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  CalendarSync,
  Check,
  Copy,
  FileDown,
  Landmark,
  Lock,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  AccountBalanceSummary,
  AccountType,
  AcquirerReconciliation,
  CashRegisterShift,
  CostType,
  EfficiencyTipItem,
  FinancialMetrics,
  FinancialTransaction,
  RecurringFinancialEntry,
  SaleTransactionRecord,
  StoreStructuralSettings,
  TransactionStatus,
  TransactionType,
} from '../types/finance';
import {
  addMonthsISO,
  computeExpensesCategorySeries,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import { computeStructuralFinanceSummary } from '../lib/structuralFinance';
import { downloadCashShiftClosingPdf } from '../lib/pdfReport';

interface AccountsControlViewProps {
  accountBalances: AccountBalanceSummary[];
  transactions: FinancialTransaction[];
  metrics: FinancialMetrics;
  efficiencyTips: EfficiencyTipItem[];
  canOperateCashRegister?: boolean;
  structuralSettings?: StoreStructuralSettings;
  storeMonthlyHours?: number;
  onOpenStructuralSettings?: () => void;
  cashShifts?: CashRegisterShift[];
  reconciliations?: AcquirerReconciliation[];
  recurringEntries?: RecurringFinancialEntry[];
  salesRecords?: SaleTransactionRecord[];
  businessName?: string;
  onCreateAccount: (input: {
    name: string;
    type: AccountType;
    institution: string;
    initialBalance: number;
  }) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onCreateTransaction: (input: {
    type: TransactionType;
    costType: CostType;
    category: string;
    description: string;
    counterparty: string;
    accountId: string;
    amount: number;
    dueDate: string;
    paidDate: string;
    status: TransactionStatus;
  }) => Promise<void>;
  onToggleTxPaid: (txId: string, markPaid: boolean, accountId: string) => Promise<void>;
  onDeleteTx: (txId: string) => Promise<void>;
  onOpenCashShift?: (openingFloatBRL: number, notes: string) => Promise<void>;
  onAddCashShiftMovement?: (shiftId: string, type: 'suprimento' | 'sangria', amountBRL: number, reason: string) => Promise<void>;
  onCloseCashShift?: (params: {
    shiftId: string;
    countedCashBRL: number;
    countedPixBRL: number;
    countedDebitBRL: number;
    countedCreditBRL: number;
    notes: string;
  }) => Promise<void>;
  onCreateReconciliation?: (input: Omit<AcquirerReconciliation, 'id' | 'ownerId' | 'status'>) => Promise<void>;
  onCreateRecurringEntry?: (input: Omit<RecurringFinancialEntry, 'id' | 'ownerId' | 'lastGeneratedMonth'>) => Promise<void>;
  onGenerateRecurringForMonth?: (entryId: string) => Promise<void>;
  onToggleRecurringEntry?: (entryId: string, active: boolean) => Promise<void>;
}

type TxFilter = 'todos' | 'receita' | 'despesa' | 'pendente' | 'pago';

export const AccountsControlView: React.FC<AccountsControlViewProps> = ({
  accountBalances,
  transactions,
  metrics,
  efficiencyTips,
  canOperateCashRegister = true,
  structuralSettings,
  storeMonthlyHours = 176,
  onOpenStructuralSettings,
  cashShifts = [],
  reconciliations = [],
  recurringEntries = [],
  salesRecords = [],
  businessName = 'Toque Final Boutique',
  onCreateAccount,
  onDeleteAccount,
  onCreateTransaction,
  onToggleTxPaid,
  onDeleteTx,
  onOpenCashShift,
  onAddCashShiftMovement,
  onCloseCashShift,
  onCreateReconciliation,
  onCreateRecurringEntry,
  onGenerateRecurringForMonth,
  onToggleRecurringEntry,
}) => {
  const [subTab, setSubTab] = useState<'contas_dre' | 'caixa_turno' | 'conciliacao' | 'recorrencias'>('contas_dre');
  const [filter, setFilter] = useState<TxFilter>('todos');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [copiedTipId, setCopiedTipId] = useState<string | null>(null);
  const [simFixedCutPct, setSimFixedCutPct] = useState(10);
  const [simFeeCutPts, setSimFeeCutPts] = useState(1.0);

  const structuralSummary = useMemo(
    () => (structuralSettings ? computeStructuralFinanceSummary(structuralSettings, storeMonthlyHours) : null),
    [structuralSettings, storeMonthlyHours]
  );

  const simSavings = useMemo(() => {
    const fixedBase = structuralSummary?.totalFixedMonthlyBRL ?? metrics.fixedCostsTotal;
    const revBase = Math.max(metrics.totalRevenuePaid, structuralSettings?.monthlyRevenueGoal ?? 0, 1);
    const fixedMonthlyGain = fixedBase * (simFixedCutPct / 100);
    const varMonthlyGain = revBase * (simFeeCutPts / 100);
    const totalMonthlyGain = fixedMonthlyGain + varMonthlyGain;
    return {
      fixedMonthlyGain,
      varMonthlyGain,
      totalMonthlyGain,
      totalAnnualGain: totalMonthlyGain * 12,
    };
  }, [metrics.fixedCostsTotal, metrics.totalRevenuePaid, simFeeCutPts, simFixedCutPct, structuralSettings?.monthlyRevenueGoal, structuralSummary?.totalFixedMonthlyBRL]);

  // New Account state
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('corrente');
  const [accInst, setAccInst] = useState('');
  const [accInit, setAccInit] = useState('0');

  // New Transaction state
  const [txType, setTxType] = useState<TransactionType>('despesa');
  const [txCostType, setTxCostType] = useState<CostType>('fixo');
  const [txCategory, setTxCategory] = useState('Operacional');
  const [txDesc, setTxDesc] = useState('');
  const [txCounterparty, setTxCounterparty] = useState('');
  const [txAccountId, setTxAccountId] = useState(accountBalances[0]?.account.id ?? '');
  const [txAmount, setTxAmount] = useState('');
  const [txDueDate, setTxDueDate] = useState(todayISO());
  const [txStatus, setTxStatus] = useState<TransactionStatus>('pago');

  // Shift Cash Register state
  const [openingFloat, setOpeningFloat] = useState('250');
  const [shiftOpenNotes, setShiftOpenNotes] = useState('');
  const [movType, setMovType] = useState<'sangria' | 'suprimento'>('sangria');
  const [movAmount, setMovAmount] = useState('');
  const [movReason, setMovReason] = useState('');
  const [countedCash, setCountedCash] = useState('');
  const [countedPix, setCountedPix] = useState('');
  const [countedDebit, setCountedDebit] = useState('');
  const [countedCredit, setCountedCredit] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  // Acquirer reconciliation form
  const [recDate, setRecDate] = useState(todayISO());
  const [recChannel, setRecChannel] = useState<'pix' | 'debito' | 'credito'>('credito');
  const [recAcquirer, setRecAcquirer] = useState('Stone / PagBank');
  const [recStatementGross, setRecStatementGross] = useState('');
  const [recFee, setRecFee] = useState('');

  // Recurring entries form
  const [rType, setRType] = useState<TransactionType>('despesa');
  const [rCostType, setRCostType] = useState<CostType>('fixo');
  const [rDesc, setRDesc] = useState('');
  const [rCat, setRCat] = useState('Aluguel & Estrutura');
  const [rAmount, setRAmount] = useState('');
  const [rDay, setRDay] = useState('5');
  const [rAttachment, setRAttachment] = useState('');

  const activeShift = useMemo(
    () => cashShifts.find((s) => s.status === 'aberto') || null,
    [cashShifts]
  );

  const shiftLiveTotals = useMemo(() => {
    if (!activeShift) return null;
    const shiftSales = salesRecords.filter(
      (s) => s.shiftId === activeShift.id || (!s.shiftId && s.createdAt >= activeShift.openedAt)
    );
    const salesCash = shiftSales.filter((s) => s.paymentMethod === 'avista').reduce((acc, s) => acc + s.finalTotalBRL, 0);
    const salesPix = shiftSales.filter((s) => s.paymentMethod === 'pix').reduce((acc, s) => acc + s.finalTotalBRL, 0);
    const salesDebit = shiftSales.filter((s) => s.paymentMethod === 'cartao_debito').reduce((acc, s) => acc + s.finalTotalBRL, 0);
    const salesCredit = shiftSales.filter((s) => s.paymentMethod === 'cartao').reduce((acc, s) => acc + s.finalTotalBRL, 0);
    const suprimentos = activeShift.movements.filter((m) => m.type === 'suprimento').reduce((acc, m) => acc + m.amountBRL, 0);
    const sangrias = activeShift.movements.filter((m) => m.type === 'sangria').reduce((acc, m) => acc + m.amountBRL, 0);
    return {
      expectedCash: Number((activeShift.openingFloatBRL + salesCash + suprimentos - sangrias).toFixed(2)),
      expectedPix: Number(salesPix.toFixed(2)),
      expectedDebit: Number(salesDebit.toFixed(2)),
      expectedCredit: Number(salesCredit.toFixed(2)),
      suprimentos,
      sangrias,
    };
  }, [activeShift, salesRecords]);

  const filteredTx = useMemo(() => {
    return transactions
      .filter((t) => {
        if (filter === 'receita') return t.type === 'receita';
        if (filter === 'despesa') return t.type === 'despesa';
        if (filter === 'pendente') return t.status === 'pendente';
        if (filter === 'pago') return t.status === 'pago';
        return true;
      })
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [transactions, filter]);

  const categoryChartData = useMemo(() => {
    const map = new Map<string, { categoria: string; receita: number; despesa: number }>();
    for (const t of transactions) {
      const key = t.category || 'Geral';
      const entry = map.get(key) ?? { categoria: key, receita: 0, despesa: 0 };
      if (t.type === 'receita') entry.receita += t.amount;
      else entry.despesa += t.amount;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.receita + b.despesa - (a.receita + a.despesa)).slice(0, 8);
  }, [transactions]);

  const expensesTrendData = useMemo(() => computeExpensesCategorySeries(transactions, 6), [transactions]);

  const costStructureData = useMemo(() => {
    return [
      { name: 'Custos Fixos', value: metrics.fixedCostsTotal, color: '#DC2626' },
      { name: 'Custos Variáveis', value: metrics.variableCostsTotal, color: '#D4AF37' },
      { name: 'Despesas Financeiras', value: metrics.financialCostsTotal, color: '#71717A' },
    ].filter((r) => r.value > 0);
  }, [metrics.fixedCostsTotal, metrics.variableCostsTotal, metrics.financialCostsTotal]);

  const seasonalForecastData = useMemo(() => {
    const weights: Record<number, number> = { 0: 0.9, 1: 0.85, 2: 0.95, 3: 1.0, 4: 1.25, 5: 1.05, 6: 0.95, 7: 1.0, 8: 1.05, 9: 1.1, 10: 1.25, 11: 1.5 };
    const baseRev = Math.max(metrics.totalRevenuePaid / Math.max(1, new Date().getMonth() + 1), 15000);
    const recurringOut = recurringEntries.filter((r) => r.active && r.type === 'despesa').reduce((s, r) => s + r.amount, 0);
    const baseOut = Math.max(recurringOut, metrics.fixedCostsTotal / Math.max(1, new Date().getMonth() + 1));

    const pts = [];
    for (let i = 0; i < 6; i += 1) {
      const iso = addMonthsISO(todayISO(), i);
      const [y, m] = iso.split('-').map(Number);
      const mult = weights[(m - 1) % 12] || 1;
      const projectedIn = Number((baseRev * mult).toFixed(2));
      const projectedOut = Number((baseOut * (0.95 + (mult - 1) * 0.35)).toFixed(2));
      pts.push({
        label: `${String(m).padStart(2, '0')}/${String(y).slice(2)}`,
        entradas: projectedIn,
        saidas: projectedOut,
        saldoProjetado: Number((projectedIn - projectedOut).toFixed(2)),
      });
    }
    return pts;
  }, [metrics.totalRevenuePaid, metrics.fixedCostsTotal, recurringEntries]);

  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setSubmitting(true);
    try {
      await onCreateAccount({
        name: accName.trim(),
        type: accType,
        institution: accInst.trim(),
        initialBalance: Number(accInit.replace(',', '.')) || 0,
      });
      setAccName('');
      setAccInst('');
      setAccInit('0');
      setShowAccountModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(txAmount.replace(',', '.'));
    if (!txDesc.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setSubmitting(true);
    try {
      await onCreateTransaction({
        type: txType,
        costType: txCostType,
        category: txCategory.trim() || 'Geral',
        description: txDesc.trim(),
        counterparty: txCounterparty.trim(),
        accountId: txAccountId || accountBalances[0]?.account.id || '',
        amount: amt,
        dueDate: txDueDate,
        paidDate: txStatus === 'pago' ? txDueDate : '',
        status: txStatus,
      });
      setTxDesc('');
      setTxCounterparty('');
      setTxAmount('');
      setShowTxModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'contas_dre', label: 'Contas, DRE & Lançamentos', icon: Landmark },
            ...(canOperateCashRegister ? [{ id: 'caixa_turno', label: activeShift ? 'Caixa Aberto (Turno)' : 'Fechamento de Caixa', icon: Calculator }] : []),
            { id: 'conciliacao', label: `Conciliação Cartão & Pix (${reconciliations.length})`, icon: ReceiptText },
            { id: 'recorrencias', label: `Recorrências (${recurringEntries.length}) & Previsão`, icon: CalendarSync },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                active ? 'bg-red-600 text-white' : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'contas_dre' && (
        <>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Contas Bancárias &amp; Caixas</h2>
                <p className="text-xs text-zinc-400">
                  Saldo consolidado: <span className="font-mono tabular-nums font-semibold text-white">{formatCurrencyBRL(metrics.consolidatedBalance)}</span>
                </p>
              </div>
              <button type="button" onClick={() => setShowAccountModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-600 rounded-lg whitespace-nowrap">
                <Landmark className="w-3.5 h-3.5 text-red-400" />
                Nova Conta
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {accountBalances.map(({ account, currentBalance, inflows, outflows }) => (
                <div key={account.id} className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{account.name}</p>
                      <p className="text-xs text-zinc-500">{account.type.toUpperCase()} {account.institution ? `· ${account.institution}` : ''}</p>
                    </div>
                    {confirmDeleteAccountId === account.id ? (
                      <button type="button" onClick={() => { void onDeleteAccount(account.id); setConfirmDeleteAccountId(null); }} className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded">Confirmar</button>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteAccountId(account.id)} className="p-1 text-zinc-500 hover:text-red-400 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                  <p className={`font-mono tabular-nums text-xl font-bold mt-3 ${currentBalance >= 0 ? 'text-white' : 'text-red-500'}`}>
                    {formatCurrencyBRL(currentBalance)}
                  </p>
                  <div className="mt-3 pt-2.5 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                    <span>Entradas: <span className="font-mono text-emerald-400">{formatCurrencyBRL(inflows)}</span></span>
                    <span>Saídas: <span className="font-mono text-red-400">{formatCurrencyBRL(outflows)}</span></span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Otimizador de Custos Fixos & Variáveis + Simulador de Economia */}
          <section className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4 tf-card-enter">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                  Otimização Estrutural · Fixos &amp; Variáveis
                </span>
                <h3 className="font-display text-base font-bold text-white mt-0.5">
                  Raio-X de Custos &amp; Simulador de Economia no Lucro Líquido
                </h3>
              </div>
              {onOpenStructuralSettings && (
                <button
                  type="button"
                  onClick={onOpenStructuralSettings}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Editar Custos Estruturais &amp; Metas
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 tf-card-lift">
                <p className="text-zinc-400">Fixo Orçado vs. Realizado</p>
                <p className="font-mono tabular-nums text-base font-bold text-white mt-1">
                  {formatCurrencyBRL(structuralSummary?.totalFixedMonthlyBRL ?? metrics.fixedCostsTotal)}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Realizado: <span className="font-mono text-red-400">{formatCurrencyBRL(metrics.fixedCostsTotal)}</span>
                </p>
              </div>
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 tf-card-lift">
                <p className="text-zinc-400">Deduções Variáveis (%) &amp; Contrib.</p>
                <p className="font-mono tabular-nums text-base font-bold text-amber-300 mt-1">
                  {structuralSummary ? formatPercent(structuralSummary.totalVariableDeductionsPercent) : '—'}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Margem contrib.: <span className="font-mono text-emerald-400">{structuralSummary ? formatPercent(structuralSummary.contributionMarginPercent) : formatPercent(metrics.netMarginPct)}</span>
                </p>
              </div>
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 tf-card-lift">
                <p className="text-zinc-400">Custo-Hora Loja / Break-Even</p>
                <p className="font-mono tabular-nums text-base font-bold text-white mt-1">
                  {structuralSummary ? `${formatCurrencyBRL(structuralSummary.fixedCostPerHourBRL)}/h` : formatCurrencyBRL(metrics.breakEvenPoint)}
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Equilíbrio: <span className="font-mono text-amber-400">{formatCurrencyBRL(structuralSummary?.breakEvenRevenueBRL ?? metrics.breakEvenPoint)}</span>
                </p>
              </div>
              <div className="bg-emerald-950/30 border border-emerald-500/35 rounded-lg p-3.5 tf-card-lift">
                <p className="text-emerald-200">Ganho Simulado / Ano</p>
                <p className="font-mono tabular-nums text-base font-bold text-emerald-400 mt-1">
                  +{formatCurrencyBRL(simSavings.totalAnnualGain)}
                </p>
                <p className="text-[11px] text-emerald-300/80 mt-0.5">
                  +{formatCurrencyBRL(simSavings.totalMonthlyGain)} / mês no bolso
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 text-xs">
              <label className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-2 block">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300 font-medium">Redução nos Custos Fixos</span>
                  <span className="font-mono text-amber-300 font-bold">-{simFixedCutPct}% ({formatCurrencyBRL(simSavings.fixedMonthlyGain)}/mês)</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={simFixedCutPct}
                  onChange={(e) => setSimFixedCutPct(Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
              </label>

              <label className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-2 block">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300 font-medium">Economia em Taxas/Impostos/Variáveis</span>
                  <span className="font-mono text-emerald-400 font-bold">-{simFeeCutPts.toFixed(1)} p.p. ({formatCurrencyBRL(simSavings.varMonthlyGain)}/mês)</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={0.5}
                  value={simFeeCutPts}
                  onChange={(e) => setSimFeeCutPts(Number(e.target.value))}
                  className="w-full accent-emerald-400"
                />
              </label>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-white">Despesas &amp; Custos (DRE)</h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-400">Receita Bruta Realizada</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-400">{formatCurrencyBRL(metrics.totalRevenuePaid)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-400">Custos Fixos</span>
                  <span className="font-mono tabular-nums text-white">{formatCurrencyBRL(metrics.fixedCostsTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-400">Custos Variáveis</span>
                  <span className="font-mono tabular-nums text-white">{formatCurrencyBRL(metrics.variableCostsTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-400">Despesas Financeiras</span>
                  <span className="font-mono tabular-nums text-white">{formatCurrencyBRL(metrics.financialCostsTotal)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-zinc-800">
                  <span className="font-semibold text-white">Resultado Líquido</span>
                  <span className={`font-mono tabular-nums font-bold ${metrics.netResultPaid >= 0 ? 'text-emerald-400' : 'text-red-500'}`}>{formatCurrencyBRL(metrics.netResultPaid)}</span>
                </div>
                <div className="flex justify-between pt-1 text-xs text-zinc-400">
                  <span>Margem Líq.: <strong className="font-mono text-white">{formatPercent(metrics.netMarginPct)}</strong></span>
                  <span>Equilíbrio: <strong className="font-mono text-amber-400">{formatCurrencyBRL(metrics.breakEvenPoint)}</strong></span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-3 bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col">
              <h3 className="font-display text-sm font-semibold text-white mb-2">Fixo vs. Variável</h3>
              <div className="flex-1 min-h-[200px] w-full">
                {costStructureData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={costStructureData} dataKey="value" nameKey="name" innerRadius={44} outerRadius={70} paddingAngle={3}>
                        {costStructureData.map((entry, idx) => <Cell key={`cost-${idx}`} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={{ backgroundColor: '#111114', border: '1px solid #3f3f46', borderRadius: '8px', color: '#f4f4f5', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '11px', color: '#d4d4d8' }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">Sem despesas registradas.</div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
              <h3 className="font-display text-base font-semibold text-white mb-3">Receitas e Despesas por Categoria</h3>
              <div className="h-60 w-full">
                {categoryChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="categoria" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={{ backgroundColor: '#111114', border: '1px solid #3f3f46', borderRadius: '8px', color: '#f4f4f5', fontSize: '12px' }} />
                      <Bar dataKey="receita" name="Receitas" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="despesa" name="Despesas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">Sem lançamentos por categoria.</div>
                )}
              </div>
            </div>
          </section>

          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-white mb-4">Evolução de Despesas por Categoria (Últimos 6 Meses)</h3>
            <div className="h-64 w-full">
              {expensesTrendData.some((d) => d.total > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={expensesTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                    <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={{ backgroundColor: '#111114', border: '1px solid #3f3f46', borderRadius: '8px', color: '#f4f4f5', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#d4d4d8' }} />
                    <Bar dataKey="fixas" stackId="exp" name="Fixas" fill="#DC2626" maxBarSize={36} />
                    <Bar dataKey="mercadorias" stackId="exp" name="Mercadorias / Estoque" fill="#D4AF37" maxBarSize={36} />
                    <Bar dataKey="comissoes" stackId="exp" name="Folha & Comissões" fill="#F59E0B" maxBarSize={36} />
                    <Bar dataKey="impostosTaxas" stackId="exp" name="Impostos & Taxas" fill="#71717A" maxBarSize={36} />
                    <Bar dataKey="outros" stackId="exp" name="Outros" fill="#3F3F46" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-zinc-500">Sem despesas mensais suficientes.</div>
              )}
            </div>
          </section>

          {efficiencyTips.length > 0 && (
            <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-red-500" />
                <h3 className="font-display text-sm font-semibold text-white">Plano de Economia &amp; Renegociação com Fornecedores</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {efficiencyTips.slice(0, 3).map((tip) => (
                  <div key={tip.id} className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5 flex flex-col justify-between gap-3 text-xs">
                    <div>
                      <div className="flex justify-between gap-2 font-semibold">
                        <span className="text-white">{tip.category}</span>
                        <span className="font-mono text-emerald-400">-{formatCurrencyBRL(tip.estimatedAnnualSavings)}/ano</span>
                      </div>
                      <p className="text-zinc-400 mt-1">{tip.rationale}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(tip.negotiationScript);
                        setCopiedTipId(tip.id);
                        setTimeout(() => setCopiedTipId(null), 2000);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-700 rounded-lg"
                    >
                      <Copy className="w-3 h-3 text-red-400" />
                      {copiedTipId === tip.id ? 'Copiado!' : 'Copiar Roteiro'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Transactions Ledger */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
                {(
                  [
                    { id: 'todos', label: 'Todos Lançamentos' },
                    { id: 'receita', label: 'Receitas' },
                    { id: 'despesa', label: 'Despesas' },
                    { id: 'pendente', label: 'Pendentes' },
                    { id: 'pago', label: 'Pagos' },
                  ] as { id: TxFilter; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilter(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${filter === t.id ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button type="button" onClick={() => setShowTxModal(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" />
                Novo Lançamento
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-2.5 px-4">Descrição</th>
                    <th className="py-2.5 px-4">Categoria / Custo</th>
                    <th className="py-2.5 px-4">Vencimento</th>
                    <th className="py-2.5 px-4 text-right">Valor</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {filteredTx.map((tx) => (
                    <tr key={tx.id} className="hover:bg-zinc-900/50">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-white">{tx.description}</div>
                        {tx.counterparty && <div className="text-xs text-zinc-500">{tx.counterparty}</div>}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-zinc-400">
                        {tx.category} · {tx.costType === 'fixo' ? 'Fixo' : tx.costType === 'variavel' ? 'Variável' : 'Financeiro'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-zinc-300">{formatDateBR(tx.dueDate)}</td>
                      <td className={`py-2.5 px-4 font-mono tabular-nums text-right font-semibold ${tx.type === 'receita' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {tx.type === 'receita' ? '+' : '-'} {formatCurrencyBRL(tx.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        {tx.status === 'pago' ? (
                          <span className="text-emerald-400 font-medium">Pago ({formatDateBR(tx.paidDate || tx.dueDate)})</span>
                        ) : (
                          <span className="text-amber-400 font-medium">Pendente</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void onToggleTxPaid(tx.id, tx.status !== 'pago', tx.accountId || accountBalances[0]?.account.id || '')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 rounded"
                          >
                            <Check className="w-3 h-3 text-emerald-400" />
                            {tx.status === 'pago' ? 'Reabrir' : 'Pagar'}
                          </button>
                          <button type="button" onClick={() => void onDeleteTx(tx.id)} className="p-1 text-zinc-500 hover:text-red-400 rounded"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* SUBTAB 2: Fechamento de Caixa por Turno */}
      {canOperateCashRegister && subTab === 'caixa_turno' && (
        <div className="space-y-6">
          {!activeShift ? (
            <section className="bg-[#111114] border border-amber-500/35 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Unlock className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="font-display text-base font-bold text-white">Abrir Turno de Caixa</h3>
                  <p className="text-xs text-zinc-400">Informe o troco inicial da gaveta para iniciar a conferência do turno.</p>
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!onOpenCashShift) return;
                  await onOpenCashShift(Math.max(0, Number(openingFloat.replace(',', '.')) || 0), shiftOpenNotes.trim());
                  setShiftOpenNotes('');
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
              >
                <input type="number" step="0.01" min="0" value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} placeholder="Troco Inicial (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={shiftOpenNotes} onChange={(e) => setShiftOpenNotes(e.target.value)} placeholder="Observação de abertura (ex: Turno Manhã)" className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">
                  Abrir Caixa Agora
                </button>
              </form>
            </section>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Sangria & Suprimento */}
              <section className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-mono font-bold text-emerald-400">TURNO ABERTO · {activeShift.shiftCode}</span>
                    <h3 className="font-display text-base font-bold text-white">Sangrias &amp; Suprimentos</h3>
                  </div>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!onAddCashShiftMovement) return;
                    const amt = Number(movAmount.replace(',', '.'));
                    if (!Number.isFinite(amt) || amt <= 0) return;
                    await onAddCashShiftMovement(activeShift.id, movType, amt, movReason.trim() || movType);
                    setMovAmount('');
                    setMovReason('');
                  }}
                  className="space-y-3 text-xs"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <select value={movType} onChange={(e) => setMovType(e.target.value as 'sangria' | 'suprimento')} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                      <option value="sangria">Sangria (Retirada)</option>
                      <option value="suprimento">Suprimento (Reforço)</option>
                    </select>
                    <input type="number" step="0.01" min="0.01" required value={movAmount} onChange={(e) => setMovAmount(e.target.value)} placeholder="Valor (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                  </div>
                  <div className="flex gap-2">
                    <input type="text" required value={movReason} onChange={(e) => setMovReason(e.target.value)} placeholder="Motivo (ex: Pagamento motoboy)" className="flex-1 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                    <button type="submit" className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">Registrar</button>
                  </div>
                </form>

                <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
                  {activeShift.movements.map((m) => (
                    <div key={m.id} className="bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 flex justify-between">
                      <span className="text-zinc-200">{m.type.toUpperCase()} — {m.reason}</span>
                      <span className={`font-mono font-semibold ${m.type === 'suprimento' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {m.type === 'suprimento' ? '+' : '-'}{formatCurrencyBRL(m.amountBRL)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Expected vs Counted & Close */}
              <section className="lg:col-span-7 bg-[#111114] border border-amber-500/40 rounded-xl p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-400" />
                  Conferência Esperado vs. Contado &amp; Fechamento
                </h3>
                {shiftLiveTotals && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!onCloseCashShift) return;
                      await onCloseCashShift({
                        shiftId: activeShift.id,
                        countedCashBRL: Number(countedCash.replace(',', '.')) || 0,
                        countedPixBRL: Number(countedPix.replace(',', '.')) || 0,
                        countedDebitBRL: Number(countedDebit.replace(',', '.')) || 0,
                        countedCreditBRL: Number(countedCredit.replace(',', '.')) || 0,
                        notes: closingNotes.trim(),
                      });
                      setCountedCash('');
                      setCountedPix('');
                      setCountedDebit('');
                      setCountedCredit('');
                      setClosingNotes('');
                    }}
                    className="space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-zinc-400">Dinheiro Esperado:</span><strong className="font-mono text-white">{formatCurrencyBRL(shiftLiveTotals.expectedCash)}</strong></div>
                        <input type="number" step="0.01" min="0" required value={countedCash} onChange={(e) => setCountedCash(e.target.value)} placeholder="Contado em Gaveta (R$)" className="w-full px-3 py-1.5 font-mono bg-[#111114] border border-zinc-700 rounded text-white" />
                      </div>
                      <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-zinc-400">Pix Esperado:</span><strong className="font-mono text-white">{formatCurrencyBRL(shiftLiveTotals.expectedPix)}</strong></div>
                        <input type="number" step="0.01" min="0" required value={countedPix} onChange={(e) => setCountedPix(e.target.value)} placeholder="Conferido no Pix (R$)" className="w-full px-3 py-1.5 font-mono bg-[#111114] border border-zinc-700 rounded text-white" />
                      </div>
                      <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-zinc-400">Débito Esperado:</span><strong className="font-mono text-white">{formatCurrencyBRL(shiftLiveTotals.expectedDebit)}</strong></div>
                        <input type="number" step="0.01" min="0" required value={countedDebit} onChange={(e) => setCountedDebit(e.target.value)} placeholder="Conferido Débito (R$)" className="w-full px-3 py-1.5 font-mono bg-[#111114] border border-zinc-700 rounded text-white" />
                      </div>
                      <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-zinc-400">Crédito Esperado:</span><strong className="font-mono text-white">{formatCurrencyBRL(shiftLiveTotals.expectedCredit)}</strong></div>
                        <input type="number" step="0.01" min="0" required value={countedCredit} onChange={(e) => setCountedCredit(e.target.value)} placeholder="Conferido Crédito (R$)" className="w-full px-3 py-1.5 font-mono bg-[#111114] border border-zinc-700 rounded text-white" />
                      </div>
                    </div>
                    <input type="text" value={closingNotes} onChange={(e) => setClosingNotes(e.target.value)} placeholder="Justificativa de eventuais diferenças de caixa" className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                    <button type="submit" className="w-full py-2.5 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                      Encerrar Turno &amp; Gravar Fechamento
                    </button>
                  </form>
                )}
              </section>
            </div>
          )}

          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800">
              <h3 className="font-display text-sm font-semibold text-white">Histórico de Fechamentos de Caixa ({cashShifts.length})</h3>
            </div>
            <div className="divide-y divide-zinc-800 text-xs">
              {cashShifts.map((sh) => (
                <div key={sh.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-bold text-amber-400">{sh.shiftCode}</span>
                    <span className="text-white font-semibold ml-2">{sh.operatorName}</span>
                    <span className="text-zinc-400 ml-2">Abertura {sh.openedAt.slice(0, 16).replace('T', ' ')}</span>
                    <p className="text-zinc-400 mt-0.5">
                      Divergência total: <strong className={`font-mono ${Math.abs(sh.divergenceTotalBRL) < 0.05 ? 'text-emerald-400' : 'text-red-400'}`}>{formatCurrencyBRL(sh.divergenceTotalBRL)}</strong> · {sh.movements.length} sangria/suprimento(s)
                    </p>
                  </div>
                  <button type="button" onClick={() => downloadCashShiftClosingPdf({ businessName, shift: sh })} className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#18181B] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded-lg">
                    <FileDown className="w-3.5 h-3.5 text-amber-400" />
                    Relatório Caixa PDF
                  </button>
                </div>
              ))}
              {cashShifts.length === 0 && <div className="p-8 text-center text-xs text-zinc-500">Nenhum turno registrado ainda.</div>}
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 3: Conciliação Cartão & Pix */}
      {subTab === 'conciliacao' && (
        <div className="space-y-6">
          {onCreateReconciliation && (
            <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-white">Conciliar Extrato de Adquirente (Stone / PagBank / Pix)</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const grossStmt = Number(recStatementGross.replace(',', '.')) || 0;
                  const fee = Number(recFee.replace(',', '.')) || 0;
                  const systemGross = salesRecords
                    .filter((s) => s.saleDate === recDate && ((recChannel === 'pix' && s.paymentMethod === 'pix') || (recChannel === 'debito' && s.paymentMethod === 'cartao_debito') || (recChannel === 'credito' && s.paymentMethod === 'cartao')))
                    .reduce((sum, s) => sum + s.finalTotalBRL, 0);
                  await onCreateReconciliation({
                    date: recDate,
                    channel: recChannel,
                    acquirerName: recAcquirer.trim() || 'Stone',
                    grossSystemBRL: Number(systemGross.toFixed(2)),
                    grossStatementBRL: Number(grossStmt.toFixed(2)),
                    feeBRL: Number(fee.toFixed(2)),
                    netReceivedBRL: Number((grossStmt - fee).toFixed(2)),
                    notes: '',
                  });
                  setRecStatementGross('');
                  setRecFee('');
                }}
                className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
              >
                <input type="date" value={recDate} onChange={(e) => setRecDate(e.target.value)} className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <select value={recChannel} onChange={(e) => setRecChannel(e.target.value as 'pix' | 'debito' | 'credito')} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="credito">Crédito</option>
                  <option value="debito">Débito</option>
                  <option value="pix">Pix</option>
                </select>
                <input type="text" value={recAcquirer} onChange={(e) => setRecAcquirer(e.target.value)} placeholder="Adquirente / Banco" className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" step="0.01" required value={recStatementGross} onChange={(e) => setRecStatementGross(e.target.value)} placeholder="Bruto Extrato (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" step="0.01" required value={recFee} onChange={(e) => setRecFee(e.target.value)} placeholder="Taxa MDR (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">Conciliar</button>
              </form>
            </section>
          )}

          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase text-zinc-400">
                    <th className="py-3 px-4">Data · Canal</th>
                    <th className="py-3 px-4">Adquirente</th>
                    <th className="py-3 px-4 text-right">Sistema</th>
                    <th className="py-3 px-4 text-right">Extrato</th>
                    <th className="py-3 px-4 text-right">Taxa</th>
                    <th className="py-3 px-4 text-right">Líquido</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {reconciliations.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-2.5 px-4 font-mono text-zinc-300">{formatDateBR(rec.date)} · {rec.channel.toUpperCase()}</td>
                      <td className="py-2.5 px-4 text-white font-semibold">{rec.acquirerName}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-zinc-300">{formatCurrencyBRL(rec.grossSystemBRL)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-white">{formatCurrencyBRL(rec.grossStatementBRL)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-red-400">-{formatCurrencyBRL(rec.feeBRL)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-400 font-semibold">{formatCurrencyBRL(rec.netReceivedBRL)}</td>
                      <td className="py-2.5 px-4 text-center font-semibold">
                        <span className={rec.status === 'conciliado' ? 'text-emerald-400' : 'text-amber-400'}>{rec.status.toUpperCase()}</span>
                      </td>
                    </tr>
                  ))}
                  {reconciliations.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-zinc-500">Nenhuma conciliação realizada ainda.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 4: Recorrências, Anexos & Previsão Sazonal */}
      {subTab === 'recorrencias' && (
        <div className="space-y-6">
          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-white mb-1">Projeção Sazonal de Fluxo de Caixa (Próximos 6 Meses)</h3>
            <p className="text-xs text-zinc-400 mb-4">Considera multiplicadores sazonais de varejo de moda e recorrências fixas ativas</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={seasonalForecastData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={{ backgroundColor: '#111114', border: '1px solid #3f3f46', borderRadius: '8px', color: '#f4f4f5', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="entradas" name="Entradas Projetadas" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="saidas" name="Saídas Projetadas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="saldoProjetado" name="Saldo Previsto" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {onCreateRecurringEntry && (
            <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-white">Contas Recorrentes &amp; Comprovantes/Anexos</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const amt = Number(rAmount.replace(',', '.'));
                  if (!rDesc.trim() || !Number.isFinite(amt) || amt <= 0) return;
                  await onCreateRecurringEntry({
                    type: rType,
                    costType: rCostType,
                    category: rCat.trim() || 'Fixas',
                    description: rDesc.trim(),
                    counterparty: 'Recorrente',
                    accountId: accountBalances[0]?.account.id || '',
                    amount: amt,
                    dayOfMonth: Math.min(28, Math.max(1, Number(rDay) || 5)),
                    active: true,
                    attachmentRef: rAttachment.trim(),
                  });
                  setRDesc('');
                  setRAmount('');
                  setRAttachment('');
                }}
                className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
              >
                <select value={rType} onChange={(e) => setRType(e.target.value as TransactionType)} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="despesa">Despesa</option>
                  <option value="receita">Receita</option>
                </select>
                <input type="text" required value={rDesc} onChange={(e) => setRDesc(e.target.value)} placeholder="Descrição (ex: Aluguel Loja)" className="sm:col-span-2 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" step="0.01" required value={rAmount} onChange={(e) => setRAmount(e.target.value)} placeholder="Valor (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={rAttachment} onChange={(e) => setRAttachment(e.target.value)} placeholder="Ref. Boleto / NF / Link" className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">+ Recorrência</button>
              </form>

              <div className="divide-y divide-zinc-800 text-xs">
                {recurringEntries.map((entry) => (
                  <div key={entry.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">{entry.description} (Todo dia {entry.dayOfMonth})</p>
                      <p className="text-zinc-400">
                        {entry.category} · {entry.attachmentRef ? `Anexo: ${entry.attachmentRef}` : 'Sem anexo'} · Última geração: {entry.lastGeneratedMonth || 'Pendente'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white">{formatCurrencyBRL(entry.amount)}</span>
                      {onGenerateRecurringForMonth && (
                        <button type="button" onClick={() => void onGenerateRecurringForMonth(entry.id)} className="px-2.5 py-1 bg-emerald-600 text-white font-semibold rounded">
                          Gerar Mês Atual
                        </button>
                      )}
                      {onToggleRecurringEntry && (
                        <button type="button" onClick={() => void onToggleRecurringEntry(entry.id, !entry.active)} className="px-2.5 py-1 bg-zinc-800 text-zinc-200 rounded">
                          {entry.active ? 'Ativa' : 'Pausada'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Modal: Nova Conta */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">Nova Conta Financeira</h3>
              <button type="button" onClick={() => setShowAccountModal(false)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateAccountSubmit} className="mt-4 space-y-4">
              <input type="text" required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Nome da Conta *" className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              <div className="grid grid-cols-2 gap-3">
                <select value={accType} onChange={(e) => setAccType(e.target.value as AccountType)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="corrente">Conta Corrente</option>
                  <option value="caixa">Caixa Interno</option>
                  <option value="poupanca">Poupança</option>
                  <option value="investimento">Investimento</option>
                </select>
                <input type="number" step="0.01" value={accInit} onChange={(e) => setAccInit(e.target.value)} placeholder="Saldo Inicial" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <input type="text" value={accInst} onChange={(e) => setAccInst(e.target.value)} placeholder="Banco / Instituição" className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowAccountModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">Cancelar</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg">{submitting ? 'Salvando...' : 'Criar Conta'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Novo Lançamento */}
      {showTxModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">Novo Lançamento Financeiro</h3>
              <button type="button" onClick={() => setShowTxModal(false)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateTxSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <select value={txType} onChange={(e) => setTxType(e.target.value as TransactionType)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="despesa">Despesa (Saída)</option>
                  <option value="receita">Receita (Entrada)</option>
                </select>
                <select value={txCostType} onChange={(e) => setTxCostType(e.target.value as CostType)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="fixo">Custo Fixo</option>
                  <option value="variavel">Custo Variável</option>
                  <option value="financeiro">Financeiro</option>
                </select>
              </div>
              <input type="text" required value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="Descrição *" className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              <div className="grid grid-cols-2 gap-3">
                <input type="text" required value={txCategory} onChange={(e) => setTxCategory(e.target.value)} placeholder="Categoria *" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={txCounterparty} onChange={(e) => setTxCounterparty(e.target.value)} placeholder="Fornecedor / Pagador" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <input type="number" step="0.01" min="0.01" required value={txAmount} onChange={(e) => setTxAmount(e.target.value)} placeholder="Valor (R$)" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="date" required value={txDueDate} onChange={(e) => setTxDueDate(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <select value={txStatus} onChange={(e) => setTxStatus(e.target.value as TransactionStatus)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="pago">Pago</option>
                  <option value="pendente">Pendente</option>
                </select>
              </div>
              <select value={txAccountId} onChange={(e) => setTxAccountId(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                <option value="">Sem conta específica</option>
                {accountBalances.map((ab) => <option key={ab.account.id} value={ab.account.id}>{ab.account.name}</option>)}
              </select>
              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowTxModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">Cancelar</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg">{submitting ? 'Salvando...' : 'Salvar'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
