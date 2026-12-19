import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  Boxes,
  CalendarCheck2,
  Check,
  Clock,
  Copy,
  DatabaseZap,
  Eye,
  FileSpreadsheet,
  Filter,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  AccountBalanceSummary,
  ActiveTab,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  ClientScoreSummary,
  ClientSummary,
  DelinquencyRiskSummary,
  EfficiencyTipItem,
  FinancialHealthMonthPoint,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
  SellerPerformancePoint,
  ThreeMonthCashFlowPoint,
  UserRoleMode,
} from '../types/finance';
import {
  AgingChartPoint,
  computeBoutiqueEnterpriseKpis,
  computeBoutiqueRetailKpis,
  computeMonthBusinessDaysStats,
  formatCompactBRL,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  getCurrentMonthKey,
  MonthlyCashFlowPoint,
} from '../lib/financeEngine';
import { ALL_SELLERS_FILTER } from '../lib/rbac';
import { SCORE_TIER_META } from '../lib/clientScoreEngine';
import { buildAgingList } from '../lib/executiveFinanceMetrics';
import { DailyRevenueGoalCard } from './DailyRevenueGoalCard';
import { CollectionUnitsControlPanel } from './CollectionUnitsControlPanel';

interface OverviewDashboardProps {
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  monthlyData: MonthlyCashFlowPoint[];
  agingData: AgingChartPoint[];
  accountBalances: AccountBalanceSummary[];
  clientSummaries: ClientSummary[];
  notes: PromissoryNote[];
  installments?: InstallmentComputed[];
  products?: BoutiqueProduct[];
  transactions?: FinancialTransaction[];
  appointments?: BoutiqueAppointment[];
  alerts30to45: InstallmentComputed[];
  alertMinDays: number;
  alertMaxDays: number;
  monthlyRevenueGoal: number;
  monthlyHealthSeries: FinancialHealthMonthPoint[];
  threeMonthProjection: ThreeMonthCashFlowPoint[];
  sellerPerformance: SellerPerformancePoint[];
  efficiencyTips: EfficiencyTipItem[];
  delinquencyRisk: DelinquencyRiskSummary;
  clientScores?: Map<string, ClientScoreSummary>;
  activeRole: UserRoleMode;
  canViewCostData: boolean;
  sellerFilter: string;
  storeMonthlyHours?: number;
  appointmentsCount?: number;
  completedAppointmentsCount?: number;
  clients?: BoutiqueClient[];
  seeding: boolean;
  canSeedSample?: boolean;
  onSeedSample: () => void;
  onUpdateMonthlyGoal: (goal: number) => Promise<void>;
  onOpenNewNote: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenClientDossier?: (clientName: string) => void;
}

const DARK_TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  metrics,
  inventoryMetrics,
  monthlyData,
  agingData,
  clientSummaries,
  notes,
  installments = [],
  products = [],
  transactions = [],
  appointments = [],
  alerts30to45,
  alertMinDays,
  alertMaxDays,
  monthlyRevenueGoal,
  monthlyHealthSeries,
  threeMonthProjection,
  sellerPerformance,
  efficiencyTips,
  delinquencyRisk,
  clientScores,
  activeRole,
  canViewCostData,
  sellerFilter,
  storeMonthlyHours = 176,
  appointmentsCount = 0,
  completedAppointmentsCount = 0,
  clients = [],
  seeding,
  canSeedSample = false,
  onSeedSample,
  onUpdateMonthlyGoal,
  onOpenNewNote,
  onNavigate,
  onOpenClientDossier,
}) => {
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(monthlyRevenueGoal || 45000));
  const [savingGoal, setSavingGoal] = useState(false);
  const [copiedTipId, setCopiedTipId] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<'todos' | 'critico' | 'moderado' | 'confirmar'>('todos');
  const [overviewSubTab, setOverviewSubTab] = useState<'gerencial' | 'unit_economics'>('gerencial');

  const costBreakdownData = [
    { name: 'Custos Fixos', value: Number(metrics.fixedCostsTotal.toFixed(2)), color: '#DC2626' },
    { name: 'Custos Variáveis', value: Number(metrics.variableCostsTotal.toFixed(2)), color: '#D4AF37' },
    { name: 'Custos Financeiros', value: Number(metrics.financialCostsTotal.toFixed(2)), color: '#71717A' },
  ].filter((d) => d.value > 0);

  const hasGlobalScope = sellerFilter !== ALL_SELLERS_FILTER;

  const isEmpty =
    !hasGlobalScope &&
    notes.length === 0 &&
    inventoryMetrics.totalSkus === 0 &&
    metrics.totalExpensePaid === 0 &&
    metrics.totalRevenuePaid === 0;

  const currentMonthKey = getCurrentMonthKey();
  const currentMonthHealth = monthlyHealthSeries.find((m) => m.monthKey === currentMonthKey);
  const currentMonthRevenue = currentMonthHealth?.revenue ?? metrics.totalRevenuePaid;
  const businessStats = computeMonthBusinessDaysStats(currentMonthKey, true);
  const effectiveGoal = Math.max(1, monthlyRevenueGoal || 45000);
  const goalPct = Math.min(100, (currentMonthRevenue / effectiveGoal) * 100);
  const expectedDailyPace = effectiveGoal / businessStats.totalBusinessDays;
  const actualDailyAvg = currentMonthRevenue / businessStats.elapsedBusinessDays;
  const remainingGoal = Math.max(0, effectiveGoal - currentMonthRevenue);
  const requiredDailyPace =
    businessStats.remainingBusinessDays > 0
      ? remainingGoal / businessStats.remainingBusinessDays
      : remainingGoal;

  const storeHoursSafe = Math.max(1, storeMonthlyHours);
  const revenuePerStoreHour = currentMonthRevenue / storeHoursSafe;
  const fixedCostPerStoreHour = metrics.fixedCostsTotal / storeHoursSafe;
  const profitPerStoreHour = revenuePerStoreHour - fixedCostPerStoreHour;
  const serviceConversionPct =
    appointmentsCount > 0 ? (completedAppointmentsCount / appointmentsCount) * 100 : 0;
  const [activeFormulaKpi, setActiveFormulaKpi] = useState<string | null>(null);

  const retailKpis = computeBoutiqueRetailKpis({
    products,
    notes,
    transactions,
    appointments,
  });
  const enterpriseKpis = computeBoutiqueEnterpriseKpis({
    metrics,
    inventoryMetrics,
    retailKpis,
    clients: [],
    notes,
    transactions,
    quotes: [],
    consignments: [],
    storeMonthlyHours: storeHoursSafe,
  });

  const filteredRiskItems = delinquencyRisk.items.filter((item) => {
    if (riskFilter === 'critico') return item.riskLevel === 'critico';
    if (riskFilter === 'moderado') return item.riskLevel === 'moderado';
    if (riskFilter === 'confirmar') return item.hasUnconfirmedUpcoming;
    return true;
  });

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(100, Number(goalInput.replace(',', '.')) || 45000);
    setSavingGoal(true);
    try {
      await onUpdateMonthlyGoal(val);
      setEditingGoal(false);
    } finally {
      setSavingGoal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Active Scope Filter Strip */}
      {hasGlobalScope && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <Filter className="w-4 h-4 text-amber-400" />
            <span>
              Visão filtrada em tempo real:{' '}
              {sellerFilter !== ALL_SELLERS_FILTER && (
                <strong className="text-white">Vendedora {sellerFilter}</strong>
              )}
            </span>
          </div>
          <span className="text-[11px] text-amber-300/90">
            Use o seletor de vendedora no topo para alternar ou limpar o filtro.
          </span>
        </div>
      )}

      {/* Sub-tab Switcher (Visão Gerencial vs Economia Unitária & Fluxo 6M) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111114] border border-zinc-800 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOverviewSubTab('gerencial')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              overviewSubTab === 'gerencial'
                ? 'bg-red-600 text-white'
                : 'bg-[#18181B] text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            Visão Gerencial
          </button>
          <button
            type="button"
            onClick={() => setOverviewSubTab('unit_economics')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              overviewSubTab === 'unit_economics'
                ? 'bg-red-600 text-white'
                : 'bg-[#18181B] text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            Economia Unitária &amp; Fluxo 6M
          </button>
        </div>
        <span className="text-[11px] text-zinc-400">
          {overviewSubTab === 'gerencial'
            ? 'Indicadores em tempo real de vendas, crediário, metas e vendedoras'
            : 'Custo unitário por atendimento, ticket médio e livro-razão semestral'}
        </span>
      </div>

      {overviewSubTab === 'unit_economics' && (() => {
        const serviceVolumeBase = Math.max(1, completedAppointmentsCount || appointmentsCount || notes.length || 1);
        const avgCostPerService = metrics.totalExpensePaid / serviceVolumeBase;
        const avgProfitPerService = metrics.netResultPaid / serviceVolumeBase;
        const unitSeries = monthlyHealthSeries.map((pt) => {
          const monthlyOpsBase = Math.max(1, Math.round(serviceVolumeBase / Math.max(1, monthlyHealthSeries.length)) + 4);
          return {
            shortLabel: pt.shortLabel,
            fullLabel: pt.fullLabel,
            custoUnitario: Number((pt.expenses / monthlyOpsBase).toFixed(2)),
            lucroUnitario: Number((pt.netProfit / monthlyOpsBase).toFixed(2)),
            revenue: pt.revenue,
            expenses: pt.expenses,
            netProfit: pt.netProfit,
            profitMarginPct: pt.profitMarginPct,
            cumulativeCashFlow: pt.cumulativeCashFlow,
          };
        });

        return (
          <div className="space-y-6">
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <p className="text-xs text-zinc-400">Custo Médio / Atendimento</p>
                <p className="font-mono text-2xl font-bold text-red-400 mt-2 tabular-nums">
                  {formatCurrencyBRL(avgCostPerService)}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Base: {serviceVolumeBase} atendimento(s)/operação(ões)
                </p>
              </div>
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <p className="text-xs text-zinc-400">Lucro Médio / Atendimento</p>
                <p
                  className={`font-mono text-2xl font-bold mt-2 tabular-nums ${
                    avgProfitPerService >= 0 ? 'text-emerald-400' : 'text-red-500'
                  }`}
                >
                  {formatCurrencyBRL(avgProfitPerService)}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Margem líquida atual: {formatPercent(metrics.netMarginPct)}
                </p>
              </div>
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <p className="text-xs text-zinc-400">Ticket Médio Promissórias</p>
                <p className="font-mono text-2xl font-bold text-amber-400 mt-2 tabular-nums">
                  {formatCurrencyBRL(metrics.averageNoteTicket)}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Parcela média: {formatCurrencyBRL(metrics.averageInstallmentTicket)}
                </p>
              </div>
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <p className="text-xs text-zinc-400">Receita vs Custo / Hora-Loja</p>
                <p className="font-mono text-2xl font-bold text-white mt-2 tabular-nums">
                  {formatCurrencyBRL(revenuePerStoreHour)}/h
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Custo fixo: {formatCurrencyBRL(fixedCostPerStoreHour)}/h · Carga {storeHoursSafe}h
                </p>
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <div className="mb-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Economia Unitária Mensal (Custo vs Lucro / Atendimento)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Evolução semestral da eficiência unitária por atendimento na boutique
                  </p>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={unitSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#a1a1aa' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `R$${Number(v).toFixed(0)}`}
                      />
                      <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="custoUnitario" name="Custo Médio / Atend." fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="lucroUnitario" name="Lucro Médio / Atend." fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
                <div className="mb-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Performance Comercial &amp; Resultado Líquido (6M)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Receita bruta, despesas consolidadas e curva de lucro líquido mensal
                  </p>
                </div>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={unitSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#a1a1aa' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `R$${(Number(v) / 1000).toFixed(0)}k`}
                      />
                      <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="revenue" name="Receita" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="expenses" name="Despesas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={26} />
                      <Line type="monotone" dataKey="netProfit" name="Lucro Líquido" stroke="#10B981" strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Livro-Razão de Caixa (Últimos 6 Meses)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Consolidado mensal de receitas realizadas, despesas pagas, resultado líquido e margem
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('annual')}
                  className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                >
                  Abrir Painel Anual 12M
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      <th className="py-3 px-5">Mês de Referência</th>
                      <th className="py-3 px-4 text-right">Receita Realizada</th>
                      <th className="py-3 px-4 text-right">Despesas Totais</th>
                      <th className="py-3 px-4 text-right">Resultado Líquido</th>
                      <th className="py-3 px-4 text-right">Margem %</th>
                      <th className="py-3 px-5 text-right">Fluxo Acumulado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {monthlyHealthSeries.map((pt) => (
                      <tr key={pt.monthKey} className="hover:bg-zinc-900/50">
                        <td className="py-3 px-5 font-semibold text-white capitalize">{pt.fullLabel}</td>
                        <td className="py-3 px-4 text-right font-mono text-amber-400">
                          {formatCurrencyBRL(pt.revenue)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-red-400">
                          {formatCurrencyBRL(pt.expenses)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-bold ${
                            pt.netProfit >= 0 ? 'text-emerald-400' : 'text-red-500'
                          }`}
                        >
                          {formatCurrencyBRL(pt.netProfit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-zinc-300">
                          {formatPercent(pt.profitMarginPct)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-white">
                          {formatCurrencyBRL(pt.cumulativeCashFlow)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        );
      })()}

      {overviewSubTab === 'gerencial' && (
        <>
      {/* Critical 30-45 day Alert Notice Banner */}
      {(alerts30to45.length > 0 || metrics.criticalOver45Count > 0) && (
        <div className="bg-red-950/40 border border-red-800/80 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">
                Alerta de Inadimplência ({alertMinDays} a {alertMaxDays} dias): {alerts30to45.length} parcela(s) totalizando{' '}
                <span className="font-mono tabular-nums text-red-400">
                  {formatCurrencyBRL(metrics.alert30to45Amount)}
                </span>
              </p>
              <p className="text-xs text-red-200/80 mt-0.5">
                {metrics.criticalOver45Count > 0
                  ? `Além disso, existem ${metrics.criticalOver45Count} parcela(s) com mais de ${alertMaxDays} dias de atraso (${formatCurrencyBRL(metrics.criticalOver45Amount)}).`
                  : 'Ação recomendada: realizar contato imediato de cobrança antes que ultrapassem 45 dias.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('whatsapp')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap"
            >
              Central WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Ver Alertas ({alerts30to45.length + metrics.criticalOver45Count})
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Aniversariantes dos Próximos 7 Dias / Mês */}
      {(() => {
        const now = new Date();
        const curMonth = now.getMonth() + 1;
        const birthdayCount = clients.filter((c) => {
          const parts = (c.birthDate || '').split('-');
          if (parts.length < 3) return false;
          const m = Number(parts[1]);
          return m === curMonth;
        }).length;
        if (birthdayCount === 0) return null;
        return (
          <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-200">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Lembrete de Aniversariantes:</strong> há <strong>{birthdayCount}</strong> cliente(s) fazendo aniversário neste mês para envio de mimo ou cupom VIP.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('whatsapp')}
              className="px-3.5 py-1.5 font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
            >
              Enviar Mensagem de Aniversário
            </button>
          </div>
        );
      })()}

      {/* Quick Navigation Pills for Multi-Dashboard Modules */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('stock')}
          className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Boxes className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">Estoque &amp; Barras</p>
            <p className="text-[11px] text-zinc-400 truncate">
              {inventoryMetrics.totalPiecesInStock} peças · {inventoryMetrics.lowStockCount} alertas
            </p>
          </div>
        </button>

        {activeRole === 'dono_gestor' ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate('annual')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-red-600/15 border border-red-600/30 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4 text-red-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Relatório Anual 12M</p>
                <p className="text-[11px] text-zinc-400 truncate">MoM, despesas &amp; hora-loja</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('sellers')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Award className="w-4 h-4 text-amber-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Vendedoras &amp; Metas</p>
                <p className="text-[11px] text-zinc-400 truncate">Comissões &amp; limite até 5</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('governance')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Cofre, PIN &amp; Auditoria</p>
                <p className="text-[11px] text-zinc-400 truncate">Backup JSON &amp; governança</p>
              </div>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-red-600/15 border border-red-600/30 flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4 text-red-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">PDV &amp; Código de Barras</p>
                <p className="text-[11px] text-zinc-400 truncate">Venda rápida no balcão</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <CalendarCheck2 className="w-4 h-4 text-amber-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Atendimentos &amp; Agenda</p>
                <p className="text-[11px] text-zinc-400 truncate">Horários e consultorias</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="bg-[#111114] border border-zinc-800 hover:border-amber-400/60 rounded-xl p-3.5 text-left transition-colors flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">Transferir Planilha Excel</p>
                <p className="text-[11px] text-zinc-400 truncate">Importar para qualquer aba</p>
              </div>
            </button>
          </>
        )}
      </section>

      {/* Empty State Onboarding */}
      {isEmpty && (
        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Bem-vinda ao Gestão Toque Final
            </h2>
            <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
              Comece cadastrando clientes e fichas da Toque Final Boutique, emitindo notas promissórias, importando sua planilha Excel já existente ou gerando um portfólio comercial completo com estoque com código de barras, equipe de vendedoras, score por cliente e alertas de 30–45 dias.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenNewNote}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nova Promissória
            </button>
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              Importar Excel
            </button>
            {canSeedSample && (
              <button
                type="button"
                onClick={onSeedSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <DatabaseZap className="w-4 h-4" />
                {seeding ? 'Carregando...' : 'Gerar Dados Boutique'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary KPI Grid (4 columns) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="group relative overflow-hidden bg-gradient-to-br from-[#16161b] via-[#111114] to-[#14110b] border border-zinc-800/90 hover:border-amber-400/60 rounded-xl p-5 shadow-sm hover:shadow-[0_14px_34px_-16px_rgba(212,175,55,0.45)] transition-all duration-300 ease-out hover:-translate-y-1 tf-card-enter tf-delay-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400/80 to-transparent opacity-40 group-hover:opacity-100 transition-opacity duration-300" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-amber-500/10 blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="relative flex items-center justify-between text-xs text-zinc-400">
            <span className="group-hover:text-zinc-200 transition-colors">Crediário Emitido (Promissórias)</span>
            <span className="font-mono tabular-nums text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-md">
              {metrics.totalNotesCount} notas
            </span>
          </div>
          <p className="relative font-mono tabular-nums text-2xl font-bold text-white mt-2.5 tracking-tight group-hover:text-amber-50 transition-colors">
            {formatCurrencyBRL(metrics.totalIssued)}
          </p>
          <p className="relative text-xs text-zinc-500 mt-2">
            Ticket médio: <span className="font-mono tabular-nums text-zinc-200 font-medium">{formatCurrencyBRL(metrics.averageNoteTicket)}</span> · Ativas: <span className="font-mono tabular-nums text-amber-300/90">{metrics.activeNotesCount}</span>
          </p>
        </div>

        <div className="group relative overflow-hidden bg-gradient-to-br from-[#141716] via-[#111114] to-[#0b1713] border border-zinc-800/90 hover:border-emerald-400/60 rounded-xl p-5 shadow-sm hover:shadow-[0_14px_34px_-16px_rgba(16,185,129,0.42)] transition-all duration-300 ease-out hover:-translate-y-1 tf-card-enter tf-delay-2">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent opacity-40 group-hover:opacity-100 transition-opacity duration-300" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-emerald-500/10 blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="relative flex items-center justify-between text-xs text-zinc-400">
            <span className="group-hover:text-zinc-200 transition-colors">Recebido de Promissórias</span>
            <span className="font-mono tabular-nums text-emerald-400 font-semibold bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-md">
              {formatPercent(metrics.recoveryRatePct)} rec.
            </span>
          </div>
          <p className="relative font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-2.5 tracking-tight group-hover:text-emerald-300 transition-colors">
            {formatCurrencyBRL(metrics.totalReceivedFromNotes)}
          </p>
          <p className="relative text-xs text-zinc-500 mt-2">
            Saldo a receber: <span className="font-mono tabular-nums text-zinc-200 font-medium">{formatCurrencyBRL(metrics.totalOpenFromNotes)}</span>
          </p>
        </div>

        <div className="group relative overflow-hidden bg-gradient-to-br from-[#191214] via-[#111114] to-[#1a0d10] border border-red-900/60 hover:border-red-500/80 rounded-xl p-5 shadow-sm hover:shadow-[0_14px_34px_-16px_rgba(220,38,38,0.48)] transition-all duration-300 ease-out hover:-translate-y-1 tf-card-enter tf-delay-3">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-red-500/90 to-transparent opacity-50 group-hover:opacity-100 transition-opacity duration-300" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-red-600/15 blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="relative flex items-center justify-between text-xs text-zinc-400">
            <span className="group-hover:text-red-100 transition-colors">Alerta Crítico ({alertMinDays}–{alertMaxDays} dias)</span>
            <span className="font-mono tabular-nums text-red-400 font-semibold bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded-md">
              {metrics.alert30to45Count} parcelas
            </span>
          </div>
          <p className="relative font-mono tabular-nums text-2xl font-bold text-red-500 mt-2.5 tracking-tight group-hover:text-red-400 transition-colors">
            {formatCurrencyBRL(metrics.alert30to45Amount)}
          </p>
          <p className="relative text-xs text-zinc-500 mt-2">
            Inadimplência: <span className="font-mono tabular-nums text-red-400 font-medium">{formatPercent(metrics.defaultRatePct)}</span> · Juros: <span className="font-mono tabular-nums text-zinc-300">{formatCurrencyBRL(metrics.accruedInterestTotal)}</span>
          </p>
        </div>

        <div className="group relative overflow-hidden bg-gradient-to-br from-[#18150f] via-[#111114] to-[#1a1308] border border-amber-500/40 hover:border-amber-400/80 rounded-xl p-5 shadow-sm hover:shadow-[0_14px_34px_-16px_rgba(245,158,11,0.48)] transition-all duration-300 ease-out hover:-translate-y-1 tf-card-enter tf-delay-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-amber-400/15 blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="relative flex items-center justify-between text-xs text-zinc-400">
            <span className="group-hover:text-amber-100 transition-colors">{canViewCostData ? 'Saldo Contas & Estoque' : 'Atendimentos da Carteira'}</span>
            <span className="font-mono tabular-nums text-amber-300 font-medium bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md">
              {canViewCostData ? `${inventoryMetrics.totalPiecesInStock} peças` : `${appointmentsCount} atend.`}
            </span>
          </div>
          <p className="relative font-mono tabular-nums text-2xl font-bold text-white mt-2.5 tracking-tight group-hover:text-amber-50 transition-colors">
            {canViewCostData ? formatCurrencyBRL(metrics.consolidatedBalance) : completedAppointmentsCount}
          </p>
          {canViewCostData ? (
            <p className="relative text-xs text-zinc-500 mt-2">
              Estoque (venda): <span className="font-mono tabular-nums text-amber-400 font-medium">{formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)}</span> · Mkp {formatPercent(inventoryMetrics.averageMarkupPct)}
            </p>
          ) : (
            <p className="relative text-xs text-zinc-500 mt-2">Atendimentos concluídos</p>
          )}
        </div>
      </section>

      {/* Secondary Financial Ratios Bar */}
      {canViewCostData && <section className="bg-gradient-to-r from-[#111114] via-[#131318] to-[#111114] border border-zinc-800/90 hover:border-zinc-700 transition-colors duration-300 rounded-xl px-5 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 tf-card-enter tf-delay-5">
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">Previsão 30 dias</p>
          <p className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
            {formatCurrencyBRL(metrics.forecast30Days)}
          </p>
        </div>
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">Previsão 60 / 90d</p>
          <p className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
            {formatCompactBRL(metrics.forecast60Days)} / {formatCompactBRL(metrics.forecast90Days)}
          </p>
        </div>
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">PMR / DSO</p>
          <p className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
            {metrics.pmrDays}d / {metrics.dsoDays}d
          </p>
        </div>
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">Resultado Líquido</p>
          <p className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${metrics.netResultPaid >= 0 ? 'text-emerald-400' : 'text-red-500'}`}>
            {formatCurrencyBRL(metrics.netResultPaid)} ({formatPercent(metrics.netMarginPct)})
          </p>
        </div>
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">Lucro Potencial Estoque</p>
          <p className="font-mono tabular-nums text-sm font-semibold text-emerald-400 mt-0.5">
            {formatCurrencyBRL(inventoryMetrics.potentialGrossProfit)}
          </p>
        </div>
        <div className="rounded-lg p-1.5 -m-1.5 transition-colors duration-200 hover:bg-zinc-900/60">
          <p className="text-xs text-zinc-500">Ponto de Equilíbrio</p>
          <p className="font-mono tabular-nums text-sm font-semibold text-amber-400 mt-0.5">
            {formatCurrencyBRL(metrics.breakEvenPoint)}
          </p>
        </div>
      </section>}

      {/* Enterprise Retail KPIs with Interactive Formula Tooltips */}
      {canViewCostData && (
        <section className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Indicadores de Varejo de Moda (Clique para ver fórmula)</span>
            <span className="text-[11px] text-zinc-400">GMROI · Sell-Through · Giro · Cobertura · Margem · Conversão</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              {
                id: 'gmroi',
                label: 'GMROI',
                value: `${enterpriseKpis.gmroi.toFixed(2)}x`,
                formula: 'Lucro Bruto Estimado ÷ Custo Médio do Estoque (retorno sobre cada R$ investido em peças).',
              },
              {
                id: 'sell_through',
                label: 'Sell-Through',
                value: `${enterpriseKpis.sellThroughPct.toFixed(1)}%`,
                formula: 'Peças Vendidas ÷ (Estoque Atual + Peças Vendidas) × 100.',
              },
              {
                id: 'giro',
                label: 'Giro Estoque',
                value: `${enterpriseKpis.inventoryTurnover.toFixed(2)}x`,
                formula: 'CMV Estimado ÷ Custo do Estoque Atual.',
              },
              {
                id: 'cobertura',
                label: 'Cobertura',
                value: `${enterpriseKpis.daysInventoryOnHand} dias`,
                formula: '365 ÷ Giro de Estoque (dias estimados até escoar o estoque atual).',
              },
              {
                id: 'margem',
                label: 'Margem Real',
                value: `${formatPercent(metrics.netMarginPct)}`,
                formula: '(Receita Líquida Recebida − Despesas Totais) ÷ Receita × 100.',
              },
              {
                id: 'conversao',
                label: 'Conversão VIP',
                value: `${formatPercent(serviceConversionPct)}`,
                formula: 'Atendimentos Concluídos ÷ Total de Agendamentos × 100.',
              },
            ].map((kpi) => (
              <button
                key={kpi.id}
                type="button"
                title={kpi.formula}
                onClick={() => setActiveFormulaKpi(activeFormulaKpi === kpi.id ? null : kpi.id)}
                className={`text-left bg-[#18181B] border rounded-lg p-3 transition-colors ${
                  activeFormulaKpi === kpi.id ? 'border-amber-400' : 'border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <span className="text-[11px] text-zinc-400 block">{kpi.label}</span>
                <span className="font-mono tabular-nums text-sm font-bold text-amber-300 mt-0.5 block">
                  {kpi.value}
                </span>
              </button>
            ))}
          </div>
          {activeFormulaKpi && (
            <div className="bg-[#18181B] border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-zinc-300">
              {
                {
                  gmroi: 'GMROI = Lucro Bruto Estimado ÷ Custo Médio do Estoque.',
                  sell_through: 'Sell-Through = Peças Vendidas ÷ (Estoque Atual + Vendidas) × 100.',
                  giro: 'Giro de Estoque = CMV Estimado ÷ Custo Atual do Estoque.',
                  cobertura: 'Cobertura em Dias = 365 ÷ Giro de Estoque.',
                  margem: 'Margem Real = Lucro Líquido Pago ÷ Receita Recebida × 100.',
                  conversao: 'Conversão VIP = Atendimentos Concluídos ÷ Total de Atendimentos × 100.',
                }[activeFormulaKpi]
              }
            </div>
          )}
        </section>
      )}

      {/* Meta Mensal & Diária de Faturamento + Fluxo 3 Meses */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                <Target className="w-3.5 h-3.5" />
                <span>Meta de Faturamento Mensal</span>
              </div>
              <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1.5">
                {formatCurrencyBRL(currentMonthRevenue)}
                <span className="text-xs font-normal text-zinc-400 ml-2">
                  de {formatCurrencyBRL(effectiveGoal)}
                </span>
              </p>
            </div>
            {activeRole === 'dono_gestor' && (!editingGoal ? (
              <button
                type="button"
                onClick={() => {
                  setGoalInput(String(effectiveGoal));
                  setEditingGoal(true);
                }}
                className="p-1.5 text-zinc-400 hover:text-white bg-[#18181B] border border-zinc-800 rounded-lg"
                title="Ajustar meta mensal"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            ) : (
              <form onSubmit={handleSaveGoal} className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="100"
                  step="500"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  className="w-28 px-2.5 py-1 text-xs font-mono bg-[#18181B] border border-zinc-700 rounded text-white"
                />
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="p-1.5 bg-red-600 hover:bg-red-700 text-white rounded"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono text-zinc-400">
              <span>Progresso do Mês ({businessStats.elapsedBusinessDays}/{businessStats.totalBusinessDays} dias úteis)</span>
              <span className="text-amber-400 font-semibold">{formatPercent(goalPct)}</span>
            </div>
            <div className="h-2.5 bg-[#18181B] rounded-full overflow-hidden border border-zinc-800">
              <div
                className={`h-full rounded-full transition-all ${
                  goalPct >= 80 ? 'bg-emerald-500' : goalPct >= 45 ? 'bg-amber-400' : 'bg-red-600'
                }`}
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-1 text-xs">
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-500 block">Ritmo Atual/Dia</span>
              <span className="font-mono font-semibold text-white mt-0.5 block">
                {formatCurrencyBRL(actualDailyAvg)}
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-500 block">Meta Diária Base</span>
              <span className="font-mono font-semibold text-zinc-300 mt-0.5 block">
                {formatCurrencyBRL(expectedDailyPace)}
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-500 block">Necessário/Dia</span>
              <span className={`font-mono font-semibold mt-0.5 block ${requiredDailyPace > expectedDailyPace ? 'text-red-400' : 'text-emerald-400'}`}>
                {formatCurrencyBRL(requiredDailyPace)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Projeção de Fluxo de Caixa (Próximos 3 Meses)
              </h2>
              <p className="text-xs text-zinc-400">
                Parcelas de promissórias a vencer vs despesas fixas previstas e saldo acumulado
              </p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={threeMonthProjection} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="monthLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#d4d4d8' }} />
                <Bar dataKey="projectedInflows" name="Entradas Previstas" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="projectedOutflows" name="Saídas Previstas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Line type="monotone" dataKey="cumulativeBalance" name="Saldo Projetado" stroke="#D4AF37" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Ritmo Diário da Meta + P.A. & Giro por Marca (Colcci & Reserva) */}
      <DailyRevenueGoalCard
        monthlyGoal={effectiveGoal}
        realizedRevenue={currentMonthRevenue}
      />

      {canViewCostData && products.length > 0 && (
        <CollectionUnitsControlPanel
          products={products}
          notes={notes}
          transactions={transactions}
          appointments={appointments}
        />
      )}

      {/* Main Charts Row 1: Monthly Flow & 30-45d Aging */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Fluxo de Caixa Mensal e Previsão
              </h2>
              <p className="text-xs text-zinc-400">
                Recebimentos liquidados, parcelas a vencer, despesas e saldo líquido mensal
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            {monthlyData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#a1a1aa' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip formatter={(value) => formatCurrencyBRL(Number(value ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="recebido" name="Recebido" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="previsto" name="A Receber" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="despesas" name="Despesas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Line type="monotone" dataKey="saldoLiquido" name="Saldo Líquido" stroke="#D4AF37" strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Sem movimentações mensais registradas ainda.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Envelhecimento &amp; Janela 30–45 Dias
              </h2>
              <p className="text-xs text-zinc-400">
                Distribuição das parcelas por status e dias de atraso
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agingData} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  dataKey="faixa"
                  type="category"
                  width={105}
                  tick={{ fontSize: 12, fill: '#e4e4e7', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value, _name, props) => [
                    `${formatCurrencyBRL(Number(value ?? 0))} (${(props?.payload as { quantidade?: number })?.quantidade ?? 0} parcelas)`,
                    'Montante',
                  ]}
                  contentStyle={DARK_TOOLTIP_STYLE}
                />
                <Bar dataKey="valor" radius={[0, 4, 4, 0]} maxBarSize={26}>
                  {agingData.map((entry) => (
                    <Cell key={entry.bucket} fill={entry.cor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {installments.length > 0 && (() => {
            const aging4 = buildAgingList(
              installments
                .filter((inst) => inst.noteStatus !== 'cancelada' && inst.remainingAmount > 0)
                .map((inst) => ({
                  amount: inst.remainingAmount,
                  dueDateIso: inst.dueDate,
                }))
            );
            const buckets = [
              { label: '1–15d', value: aging4.d1_15, tone: 'text-amber-300' },
              { label: '16–30d', value: aging4.d16_30, tone: 'text-orange-400' },
              { label: '31–60d', value: aging4.d31_60, tone: 'text-red-400' },
              { label: '+60d', value: aging4.d60_plus, tone: 'text-red-500' },
            ];
            return (
              <div className="mt-3 pt-3 border-t border-zinc-800 grid grid-cols-4 gap-2 text-center">
                {buckets.map((b) => (
                  <div key={b.label} className="bg-[#18181B] border border-zinc-800/80 rounded-lg px-2 py-1.5">
                    <p className="text-[10px] font-medium text-zinc-400">{b.label}</p>
                    <p className={`text-[11px] font-mono tabular-nums font-semibold ${b.tone}`}>
                      {formatCompactBRL(b.value)}
                    </p>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </section>

      {/* Saúde Financeira (6m) + Risco de Inadimplência */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Indicadores de Saúde Financeira (6 Meses)
            </h2>
            <p className="text-xs text-zinc-400">
              Evolução do lucro líquido mensal e fluxo de caixa acumulado da boutique
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyHealthSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="healthArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="cumulativeCashFlow"
                  name="Caixa Acumulado"
                  stroke="#D4AF37"
                  strokeWidth={2}
                  fill="url(#healthArea)"
                />
                <Line type="monotone" dataKey="netProfit" name="Lucro Líquido Mês" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-500" />
                <h2 className="font-display text-base font-semibold text-white">
                  Painel Risco de Inadimplência &amp; Assiduidade
                </h2>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pontuação 0–100 combinando atraso em promissórias (30–45d) e faltas em atendimentos
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 whitespace-nowrap"
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              Agenda ({delinquencyRisk.confirmationQueue.length})
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="bg-red-950/30 border border-red-900/50 rounded-lg p-3">
              <span className="text-red-300 block">Alto Risco (60–100)</span>
              <span className="font-mono text-lg font-bold text-red-400 mt-0.5 block">
                {delinquencyRisk.highRiskCount} clientes
              </span>
            </div>
            <div className="bg-amber-950/20 border border-amber-900/40 rounded-lg p-3">
              <span className="text-amber-300 block">Moderado (32–59)</span>
              <span className="font-mono text-lg font-bold text-amber-400 mt-0.5 block">
                {delinquencyRisk.mediumRiskCount} clientes
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-400 block">Risco Médio</span>
              <span className="font-mono text-lg font-bold text-white mt-0.5 block">
                {delinquencyRisk.averageRiskScore}/100
              </span>
            </div>
          </div>

          {/* Tier Risk BarChart + Quick Filter */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
            {(
              [
                { id: 'todos', label: `Todos (${delinquencyRisk.items.length})` },
                { id: 'critico', label: `Crítico (${delinquencyRisk.highRiskCount})` },
                { id: 'moderado', label: `Moderado (${delinquencyRisk.mediumRiskCount})` },
                { id: 'confirmar', label: `Confirmar Agenda (${delinquencyRisk.confirmationQueue.length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRiskFilter(f.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                  riskFilter === f.id ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {filteredRiskItems.slice(0, 5).map((item) => (
              <div
                key={item.key}
                className="bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{item.clientName}</div>
                  <div className="text-zinc-400 truncate">
                    {item.reasons[0] || 'Monitoramento ativo'}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <div
                      className={`font-mono font-bold ${
                        item.riskLevel === 'critico'
                          ? 'text-red-400'
                          : item.riskLevel === 'moderado'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      Score {item.riskScore}
                    </div>
                    <div className="font-mono text-zinc-400">
                      {formatCurrencyBRL(item.overdueAmount || item.openAmount)}
                    </div>
                  </div>
                  {onOpenClientDossier && (
                    <button
                      type="button"
                      onClick={() => onOpenClientDossier(item.clientName)}
                      className="p-1.5 text-amber-400 hover:text-amber-300 bg-[#111114] border border-zinc-700 rounded-lg"
                      title="Abrir Dossiê 360° da cliente"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {filteredRiskItems.length === 0 && (
              <p className="text-xs text-zinc-500 py-4 text-center">
                Nenhum cliente encontrado neste filtro de risco.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Produtividade por Hora-Loja + Receita Bruta vs Despesas 6 Meses */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                <Clock className="w-4 h-4" />
                <span>Produtividade da Boutique (Hora-Loja)</span>
              </div>
              <h2 className="font-display text-base font-semibold text-white mt-0.5">
                Desempenho Operacional &amp; Atendimento VIP
              </h2>
            </div>
            <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-400 block">Receita / Hora Aberta</span>
              <span className="font-mono text-lg font-bold text-emerald-400 mt-0.5 block">
                {formatCurrencyBRL(revenuePerStoreHour)}/h
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-400 block">Custo Fixo / Hora-Loja</span>
              <span className="font-mono text-lg font-bold text-red-400 mt-0.5 block">
                {formatCurrencyBRL(fixedCostPerStoreHour)}/h
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-400 block">Margem Líquida / Hora</span>
              <span
                className={`font-mono text-lg font-bold mt-0.5 block ${
                  profitPerStoreHour >= 0 ? 'text-amber-400' : 'text-red-500'
                }`}
              >
                {formatCurrencyBRL(profitPerStoreHour)}/h
              </span>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
              <span className="text-zinc-400 block">Conversão Atendimento VIP</span>
              <span className="font-mono text-lg font-bold text-white mt-0.5 block">
                {formatPercent(serviceConversionPct)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
            <span>Carga horária configurada: <strong className="font-mono text-white">{storeMonthlyHours}h/mês</strong></span>
            <span>Atendimentos concluídos: <strong className="font-mono text-emerald-400">{completedAppointmentsCount}/{appointmentsCount}</strong></span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Receita Bruta vs Despesas Totais (6 Meses)
              </h2>
              <p className="text-xs text-zinc-400">
                Comparativo de faturamento realizado contra despesas mensais consolidadas
              </p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyHealthSeries} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="revenue" name="Receita Bruta" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expenses" name="Despesas Totais" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Main Charts Row 2: Vendas por Vendedora + Custos Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Receita &amp; Metas por Vendedora
              </h2>
              <p className="text-xs text-zinc-400">
                Vendas diretas, crediário emitido e atendimentos concluídos por consultora
              </p>
            </div>
            {activeRole === 'dono_gestor' && (
              <button
                type="button"
                onClick={() => onNavigate('sellers')}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 whitespace-nowrap"
              >
                Gerir equipe
              </button>
            )}
          </div>
          <div className="h-60 w-full">
            {sellerPerformance.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sellerPerformance.map((s) => ({
                    sellerName: s.sellerName,
                    volume: Math.max(s.realizedSalesRevenue, s.estimatedRevenue),
                    meta: s.monthlyGoal,
                  }))}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="sellerName" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#a1a1aa' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `R$${(v / 1000).toFixed(1)}k`}
                  />
                  <Tooltip formatter={(value) => formatCurrencyBRL(Number(value ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="volume" name="Vendas & Notas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="meta" name="Meta Mensal" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Registre atendimentos ou vendas para acompanhar o ranking por vendedora.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Composição de Custos e Despesas
            </h2>
            <p className="text-xs text-zinc-400">
              Separação entre custos fixos, variáveis e financeiros
            </p>
          </div>
          <div className="flex-1 min-h-[200px] flex flex-col sm:flex-row items-center gap-4">
            {costBreakdownData.length > 0 ? (
              <>
                <div className="h-52 w-52 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={costBreakdownData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {costBreakdownData.map((item) => (
                          <Cell key={item.name} fill={item.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={DARK_TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 w-full space-y-3">
                  {costBreakdownData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-xs border-b border-zinc-800 pb-2">
                      <span className="font-medium text-zinc-300 flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: item.color }} />
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatCurrencyBRL(item.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="w-full h-48 flex items-center justify-center text-xs text-zinc-500">
                Cadastre despesas no Controle de Contas para visualizar o gráfico.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Dicas de Eficiência & Renegociação */}
      {canViewCostData && efficiencyTips.length > 0 && (
        <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Oportunidades de Economia &amp; Renegociação de Custos
                </h2>
                <p className="text-xs text-zinc-400">
                  Sugestões práticas para reduzir despesas fixas e de fornecedores na boutique
                </p>
              </div>
            </div>
            {activeRole === 'dono_gestor' && (
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="text-xs font-semibold text-red-400 hover:text-red-300 whitespace-nowrap"
              >
                Ver DRE completo
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {efficiencyTips.slice(0, 3).map((tip) => (
              <div key={tip.id} className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{tip.category}</span>
                    <span className="text-xs font-mono font-semibold text-emerald-400">
                      -{formatCurrencyBRL(tip.estimatedMonthlySavings)}/mês
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{tip.rationale}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(tip.negotiationScript);
                    setCopiedTipId(tip.id);
                    setTimeout(() => setCopiedTipId(null), 2000);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-700 hover:border-amber-400 rounded-lg"
                >
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                  {copiedTipId === tip.id ? 'Roteiro Copiado!' : 'Copiar Roteiro de Negociação'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top Clients Table */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Carteira por Cliente &amp; Data de Abertura
            </h2>
            <p className="text-xs text-zinc-400">
              Exposição em aberto, total quitado e alertas de atraso entre {alertMinDays} e {alertMaxDays} dias
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="text-xs font-semibold text-zinc-300 hover:text-white whitespace-nowrap"
            >
              Fichas de Clientes
            </button>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="text-xs font-semibold text-red-400 hover:text-red-300 whitespace-nowrap"
            >
              Ver todas as notas
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-5">Nome do Cliente</th>
                <th className="py-2.5 px-4">Score Boutique</th>
                <th className="py-2.5 px-4">Abertura da Nota</th>
                <th className="py-2.5 px-4 text-right">Qtd Notas</th>
                <th className="py-2.5 px-4 text-right">Total Emitido</th>
                <th className="py-2.5 px-4 text-right">Recebido</th>
                <th className="py-2.5 px-4 text-right">Em Aberto</th>
                <th className="py-2.5 px-5 text-right">Situação de Atraso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {clientSummaries.slice(0, 8).map((c) => {
                const scoreSummary = clientScores?.get(c.clientName.trim().toLowerCase());
                const tierMeta = scoreSummary ? SCORE_TIER_META[scoreSummary.tier] : null;
                return (
                <tr key={c.clientName} className="hover:bg-zinc-900/50 transition-colors">
                  <td className="py-2.5 px-5 font-medium text-white">
                    <div className="flex items-center gap-2">
                      {onOpenClientDossier ? (
                        <button
                          type="button"
                          onClick={() => onOpenClientDossier(c.clientName)}
                          className="text-left font-semibold text-white hover:text-amber-400 underline-offset-2 hover:underline cursor-pointer"
                        >
                          {c.clientName}
                        </button>
                      ) : (
                        <span>{c.clientName}</span>
                      )}
                    </div>
                    {(c.clientPhone || c.clientDocument) && (
                      <div className="text-xs text-zinc-500 font-normal">
                        {[c.clientDocument, c.clientPhone].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    {scoreSummary && tierMeta ? (
                      <div className="space-y-0.5">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-bold text-[11px] ${tierMeta.badgeClass}`}>
                          {scoreSummary.score}/1000 · {scoreSummary.tierLabel}
                        </span>
                      </div>
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-zinc-300">
                    {formatDateBR(c.lastOpeningDate)}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-zinc-300">
                    {c.notesCount}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-white">
                    {formatCurrencyBRL(c.totalIssued)}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-400">
                    {formatCurrencyBRL(c.totalPaid)}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold text-amber-400">
                    {formatCurrencyBRL(c.totalOpen)}
                  </td>
                  <td className="py-2.5 px-5 text-right text-xs">
                    {c.alert30to45Count > 0 ? (
                      <span className="font-semibold text-red-400">
                        Alerta {alertMinDays}–{alertMaxDays}d ({c.alert30to45Count} parc.)
                      </span>
                    ) : c.maxDaysOverdue > alertMaxDays ? (
                      <span className="font-semibold text-red-500">
                        Crítico ({c.maxDaysOverdue}d atraso)
                      </span>
                    ) : c.maxDaysOverdue > 0 ? (
                      <span className="font-medium text-amber-400">
                        Atraso {c.maxDaysOverdue}d
                      </span>
                    ) : c.totalOpen <= 0.01 ? (
                      <span className="font-medium text-emerald-400">Quitado</span>
                    ) : (
                      <span className="text-zinc-400">Em dia</span>
                    )}
                  </td>
                </tr>
                );
              })}
              {clientSummaries.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-zinc-500">
                    Nenhum cliente cadastrado até o momento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
