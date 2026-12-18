import React, { useMemo } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Download, TrendingUp, Wallet } from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueConsignment,
  FinancialHealthMonthPoint,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import {
  computeDailyComparativeSeries,
  computeExpenseBreakdownSlices,
  computeMonthlyYoYComparison,
  computeMultiYearComparisonTable,
  formatCompactBRL,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';
import { downloadAnnualReportPdf, downloadComparativeReportPdf } from '../lib/pdfReport';

interface AnnualReportsViewProps {
  businessName: string;
  annualHealthSeries: FinancialHealthMonthPoint[];
  transactions: FinancialTransaction[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  metrics: FinancialMetrics;
  storeMonthlyHours: number;
  monthlyRevenueGoal: number;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

export const AnnualReportsView: React.FC<AnnualReportsViewProps> = ({
  businessName,
  annualHealthSeries,
  transactions,
  notes,
  installments,
  appointments,
  consignments,
  metrics,
  storeMonthlyHours,
  monthlyRevenueGoal,
}) => {
  const [comparisonYear, setComparisonYear] = React.useState(new Date().getFullYear());
  const [comparisonDays, setComparisonDays] = React.useState(30);

  const dailyComparison = useMemo(
    () => computeDailyComparativeSeries({ notes, installments, transactions, days: comparisonDays }),
    [notes, installments, transactions, comparisonDays]
  );
  const monthlyComparison = useMemo(
    () => computeMonthlyYoYComparison({ notes, installments, transactions, baseYear: comparisonYear }),
    [notes, installments, transactions, comparisonYear]
  );
  const multiYearComparison = useMemo(
    () => computeMultiYearComparisonTable({ notes, installments, transactions, appointments, consignments }),
    [notes, installments, transactions, appointments, consignments]
  );
  const comparisonYears = useMemo(
    () => Array.from(new Set([new Date().getFullYear(), ...multiYearComparison.map((row) => row.year)])).sort((a, b) => b - a),
    [multiYearComparison]
  );

  const annualTotals = useMemo(() => {
    const revenue = annualHealthSeries.reduce((s, m) => s + m.revenue, 0);
    const expenses = annualHealthSeries.reduce((s, m) => s + m.expenses, 0);
    const fixed = annualHealthSeries.reduce((s, m) => s + m.fixedExpenses, 0);
    const variable = annualHealthSeries.reduce((s, m) => s + m.variableExpenses, 0);
    const financial = annualHealthSeries.reduce((s, m) => s + m.financialExpenses, 0);
    const netProfit = revenue - expenses;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
    const annualHours = Math.max(1, storeMonthlyHours * 12);
    const revenuePerHour = revenue / annualHours;
    const fixedCostPerHour = fixed / annualHours;
    const profitPerHour = netProfit / annualHours;
    const annualGoal = monthlyRevenueGoal * 12;
    const goalPct = annualGoal > 0 ? Math.min(200, (revenue / annualGoal) * 100) : 0;

    return {
      revenue,
      expenses,
      fixed,
      variable,
      financial,
      netProfit,
      marginPct,
      annualHours,
      revenuePerHour,
      fixedCostPerHour,
      profitPerHour,
      annualGoal,
      goalPct,
    };
  }, [annualHealthSeries, storeMonthlyHours, monthlyRevenueGoal]);

  const expenseSlices = useMemo(
    () => computeExpenseBreakdownSlices(transactions),
    [transactions]
  );

  const costSplitDonut = useMemo(
    () =>
      [
        { name: 'Custos Fixos', value: annualTotals.fixed, color: '#DC2626' },
        { name: 'Custos Variáveis', value: annualTotals.variable, color: '#D4AF37' },
        { name: 'Financeiros', value: annualTotals.financial, color: '#71717A' },
      ].filter((d) => d.value > 0),
    [annualTotals]
  );

  const momChartData = useMemo(
    () =>
      annualHealthSeries.map((m) => ({
        shortLabel: m.shortLabel,
        momPct: m.momRevenueDeltaPct !== null ? Number(m.momRevenueDeltaPct.toFixed(1)) : 0,
        revenue: m.revenue,
      })),
    [annualHealthSeries]
  );

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            Consolidação Anual — 12 Meses
          </span>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Performance Financeira, Despesas &amp; Produtividade Hora-Loja ({businessName})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Acompanhamento de crescimento mês a mês, composição de custos e rentabilidade por hora operacional
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="text-right">
            <p className="text-[11px] text-zinc-400">Meta Anual Projetada</p>
            <p className="font-mono text-lg font-bold text-amber-400">
              {formatCurrencyBRL(annualTotals.annualGoal)} ({formatPercent(annualTotals.goalPct)})
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadAnnualReportPdf({
                businessName,
                annualSeries: annualHealthSeries,
                monthlyRevenueGoal,
                storeMonthlyHours,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Anual (.pdf)
          </button>
        </div>
      </div>

      {/* Annual KPIs & Store-Hour Productivity (Adapted from ClinicalHourProductivityCard) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Faturamento Anual Bruto (12M)</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {formatCurrencyBRL(annualTotals.revenue)}
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Média mensal:{' '}
            <span className="font-mono text-zinc-300">
              {formatCurrencyBRL(annualTotals.revenue / 12)}
            </span>
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Despesas Fixas &amp; Variáveis (12M)</span>
            <Wallet className="w-4 h-4 text-red-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-500 mt-2">
            {formatCurrencyBRL(annualTotals.expenses)}
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Fixos: <span className="font-mono text-zinc-300">{formatCompactBRL(annualTotals.fixed)}</span> · Var:{' '}
            <span className="font-mono text-zinc-300">{formatCompactBRL(annualTotals.variable)}</span>
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Faturamento Líquido (12M)</span>
            <span className="font-mono text-emerald-400 font-semibold">
              {formatPercent(annualTotals.marginPct)} margem
            </span>
          </div>
          <p
            className={`font-mono tabular-nums text-2xl font-bold mt-2 ${
              annualTotals.netProfit >= 0 ? 'text-emerald-400' : 'text-red-500'
            }`}
          >
            {formatCurrencyBRL(annualTotals.netProfit)}
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Ponto de equilíbrio atual:{' '}
            <span className="font-mono text-amber-400">{formatCurrencyBRL(metrics.breakEvenPoint)}</span>
          </p>
        </div>

        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Produtividade Hora-Loja</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-2">
            {formatCurrencyBRL(annualTotals.revenuePerHour)}/h
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Custo fixo/h: <span className="font-mono text-zinc-300">{formatCurrencyBRL(annualTotals.fixedCostPerHour)}</span> · Lucro/h:{' '}
            <span className="font-mono text-emerald-400">{formatCurrencyBRL(annualTotals.profitPerHour)}</span>
          </p>
        </div>
      </section>

      {/* Minimalist & Ludic Strip: Bruto vs Líquido & Fixas vs Variáveis */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Equilíbrio Bruto vs. Resultado Líquido (12M)</span>
            <span className="font-mono tabular-nums text-amber-400 font-bold">
              Retenção {formatPercent(annualTotals.revenue > 0 ? Math.max(0, (annualTotals.netProfit / annualTotals.revenue) * 100) : 0)}
            </span>
          </div>
          <div className="h-3 w-full bg-[#18181B] border border-zinc-800 rounded-full overflow-hidden flex">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{
                width: `${
                  annualTotals.revenue > 0
                    ? Math.max(4, Math.min(100, (Math.max(0, annualTotals.netProfit) / annualTotals.revenue) * 100))
                    : 0
                }%`,
              }}
              title="Resultado Líquido"
            />
            <div
              className="h-full bg-red-600/80 transition-all"
              style={{
                width: `${
                  annualTotals.revenue > 0
                    ? Math.max(0, Math.min(100, (annualTotals.expenses / annualTotals.revenue) * 100))
                    : 0
                }%`,
              }}
              title="Despesas Operacionais"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono tabular-nums">
            <span>Líquido: {formatCurrencyBRL(annualTotals.netProfit)}</span>
            <span>Despesas: {formatCurrencyBRL(annualTotals.expenses)}</span>
          </div>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Peso Fixas vs. Variáveis nas Saídas Anuais</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {annualTotals.expenses > 0
                ? `${Math.round((annualTotals.fixed / annualTotals.expenses) * 100)}% fixo`
                : '0% fixo'}
            </span>
          </div>
          <div className="h-3 w-full bg-[#18181B] border border-zinc-800 rounded-full overflow-hidden flex">
            <div
              className="h-full bg-red-600 transition-all"
              style={{
                width: `${
                  annualTotals.expenses > 0 ? Math.min(100, (annualTotals.fixed / annualTotals.expenses) * 100) : 0
                }%`,
              }}
              title="Despesas Fixas"
            />
            <div
              className="h-full bg-amber-400 transition-all"
              style={{
                width: `${
                  annualTotals.expenses > 0 ? Math.min(100, (annualTotals.variable / annualTotals.expenses) * 100) : 0
                }%`,
              }}
              title="Despesas Variáveis"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono tabular-nums">
            <span>Fixas: {formatCurrencyBRL(annualTotals.fixed)}</span>
            <span>Variáveis: {formatCurrencyBRL(annualTotals.variable)}</span>
          </div>
        </div>
      </section>

      {/* Row 1: 12-Month Revenue/Expense/Profit + MoM Growth */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-white">
              Evolução Anual: Receita, Despesas &amp; Lucro Líquido
            </h3>
            <p className="text-xs text-zinc-400">
              Série histórica consolidada dos últimos 12 meses
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={annualHealthSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="annualRevGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="revenue" name="Receita" stroke="#D4AF37" strokeWidth={2} fill="url(#annualRevGrad)" />
                <Bar dataKey="expenses" name="Despesas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={20} />
                <Line type="monotone" dataKey="netProfit" name="Lucro Líquido" stroke="#10B981" strokeWidth={2} dot={{ r: 2.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-white">
              Variação Mensal de Faturamento (% MoM)
            </h3>
            <p className="text-xs text-zinc-400">
              Crescimento ou retração percentual em relação ao mês anterior
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={momChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip formatter={(v) => `${Number(v ?? 0).toFixed(1)}%`} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="momPct" name="Variação MoM (%)" radius={[4, 4, 0, 0]} maxBarSize={26}>
                  {momChartData.map((entry) => (
                    <Cell key={entry.shortLabel} fill={entry.momPct >= 0 ? '#10B981' : '#DC2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Row 2: Expenses Breakdown Pie + Fixed vs Variable vs Financial */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-white">
              Distribuição de Despesas por Categoria
            </h3>
            <p className="text-xs text-zinc-400">
              Participação de cada centro de custo nos gastos da boutique
            </p>
          </div>
          {expenseSlices.length > 0 ? (
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="h-60 w-60 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseSlices}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={54}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {expenseSlices.map((s) => (
                        <Cell key={s.category} fill={s.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {expenseSlices.map((s) => (
                  <div key={s.category} className="flex items-center justify-between text-xs border-b border-zinc-800 pb-2">
                    <span className="flex items-center gap-2 text-zinc-200 font-medium truncate">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="truncate">{s.category}</span>
                    </span>
                    <span className="font-mono text-white shrink-0 ml-2">
                      {formatCurrencyBRL(s.amount)} ({s.sharePct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-xs text-zinc-500">
              Lance despesas no Controle de Contas para visualizar a divisão por categoria.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-white">
              Fixos vs Variáveis vs Financeiros (12M)
            </h3>
            <p className="text-xs text-zinc-400">
              Estrutura anual de custos da operação comercial
            </p>
          </div>
          {costSplitDonut.length > 0 ? (
            <div className="space-y-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={annualHealthSeries.slice(-6)} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                    <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="fixedExpenses" stackId="cost" name="Fixos" fill="#DC2626" maxBarSize={28} />
                    <Bar dataKey="variableExpenses" stackId="cost" name="Variáveis" fill="#D4AF37" maxBarSize={28} />
                    <Bar dataKey="financialExpenses" stackId="cost" name="Financeiros" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {costSplitDonut.map((c) => (
                  <div key={c.name} className="bg-[#18181B] border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-zinc-400 block truncate">{c.name}</span>
                    <span className="font-mono font-bold text-white mt-0.5 block">
                      {formatCompactBRL(c.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-xs text-zinc-500">
              Sem despesas registradas nos últimos 12 meses.
            </div>
          )}
        </div>
      </section>

      {/* Full 12-Month DRE Consolidation Table */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h3 className="font-display text-base font-semibold text-white">
            Tabela Analítica Mês a Mês (DRE 12 Meses)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-4">Mês</th>
                <th className="py-2.5 px-4 text-right">Receita</th>
                <th className="py-2.5 px-4 text-right">Custos Fixos</th>
                <th className="py-2.5 px-4 text-right">Custos Var.</th>
                <th className="py-2.5 px-4 text-right">Despesas Total</th>
                <th className="py-2.5 px-4 text-right">Lucro Líquido</th>
                <th className="py-2.5 px-4 text-right">Margem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {annualHealthSeries.map((m) => (
                <tr key={m.monthKey} className="hover:bg-zinc-900/50">
                  <td className="py-2.5 px-4 font-semibold text-white capitalize">{m.fullLabel}</td>
                  <td className="py-2.5 px-4 font-mono text-right text-emerald-400">{formatCurrencyBRL(m.revenue)}</td>
                  <td className="py-2.5 px-4 font-mono text-right text-zinc-300">{formatCurrencyBRL(m.fixedExpenses)}</td>
                  <td className="py-2.5 px-4 font-mono text-right text-zinc-300">{formatCurrencyBRL(m.variableExpenses)}</td>
                  <td className="py-2.5 px-4 font-mono text-right text-red-400">{formatCurrencyBRL(m.expenses)}</td>
                  <td
                    className={`py-2.5 px-4 font-mono text-right font-bold ${
                      m.netProfit >= 0 ? 'text-white' : 'text-red-500'
                    }`}
                  >
                    {formatCurrencyBRL(m.netProfit)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right text-amber-400">
                    {formatPercent(m.profitMarginPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-5">
        <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              Histórico comparativo
            </span>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              Comparação diária, mensal e plurianual
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Receita recebida, despesas, resultado, promissórias, carteira e atividade operacional. Os dados vêm dos registros cadastrados.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-zinc-400">
              Ano para comparação mensal
              <select
                value={comparisonYear}
                onChange={(event) => setComparisonYear(Number(event.target.value))}
                className="mt-1 block rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-sm text-white"
              >
                {comparisonYears.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Janela diária
              <select
                value={comparisonDays}
                onChange={(event) => setComparisonDays(Number(event.target.value))}
                className="mt-1 block rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-sm text-white"
              >
                <option value={30}>30 dias</option>
                <option value={90}>90 dias</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() =>
                downloadComparativeReportPdf({
                  businessName,
                  selectedYear: comparisonYear,
                  dailySeries: dailyComparison,
                  monthlySeries: monthlyComparison,
                  annualSeries: multiYearComparison,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-black hover:bg-amber-300"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar comparativo PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-white">
              Receita diária: atual vs. ano anterior
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Comparação com os mesmos dias do ano anterior ({comparisonDays} dias).
            </p>
            <div className="h-72 w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyComparison} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 10, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#a1a1aa' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value) => `R$${(value / 1000).toFixed(0)}k`}
                  />
                  <Tooltip formatter={(value) => formatCurrencyBRL(Number(value ?? 0))} contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="currentRevenue" name={`Receita ${new Date().getFullYear()}`} stroke="#D4AF37" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="prevYearRevenue" name={`Receita ${new Date().getFullYear() - 1}`} stroke="#71717A" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-white">
              Faturamento mês a mês: {comparisonYear} vs. {comparisonYear - 1}
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Receitas recebidas; no mês corrente, os dois anos são comparados até o mesmo dia do mês.
            </p>
            <div className="h-72 w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyComparison} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="monthShort" tick={{ fontSize: 10, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#a1a1aa' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value) => `R$${(value / 1000).toFixed(0)}k`}
                  />
                  <Tooltip formatter={(value) => formatCurrencyBRL(Number(value ?? 0))} contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="currentRevenue" name={`Receita ${comparisonYear}`} fill="#D4AF37" radius={[3, 3, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="prevYearRevenue" name={`Receita ${comparisonYear - 1}`} fill="#71717A" radius={[3, 3, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800">
            <h3 className="font-display text-base font-semibold text-white">
              Tabela mensal comparativa — {comparisonYear} vs. {comparisonYear - 1}
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Variação é calculada somente quando existe uma base anterior maior que zero.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-2.5 px-3">Mês</th>
                  <th className="py-2.5 px-3 text-right">Receita {comparisonYear}</th>
                  <th className="py-2.5 px-3 text-right">Receita {comparisonYear - 1}</th>
                  <th className="py-2.5 px-3 text-right">Var. receita</th>
                  <th className="py-2.5 px-3 text-right">Despesas {comparisonYear}</th>
                  <th className="py-2.5 px-3 text-right">Despesas {comparisonYear - 1}</th>
                  <th className="py-2.5 px-3 text-right">Lucro {comparisonYear}</th>
                  <th className="py-2.5 px-3 text-right">Lucro {comparisonYear - 1}</th>
                  <th className="py-2.5 px-3 text-right">Margem atual/anterior</th>
                  <th className="py-2.5 px-3 text-right">Promissórias atual/anterior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {monthlyComparison.map((month) => (
                  <tr key={month.monthIndex} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 px-3 font-semibold text-white">{month.monthFull}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-emerald-400">{formatCurrencyBRL(month.currentRevenue)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(month.prevYearRevenue)}</td>
                    <td className={`py-2.5 px-3 font-mono text-right ${month.yoyRevenueDeltaPct !== null && month.yoyRevenueDeltaPct < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                      {month.yoyRevenueDeltaPct === null ? '—' : `${month.yoyRevenueDeltaPct > 0 ? '+' : ''}${month.yoyRevenueDeltaPct.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-red-300">{formatCurrencyBRL(month.currentExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(month.prevYearExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right font-semibold text-white">{formatCurrencyBRL(month.currentNetProfit)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(month.prevYearNetProfit)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-amber-300">{formatPercent(month.currentMarginPct)} / {formatPercent(month.prevYearMarginPct)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(month.currentNotesIssued)} / {formatCurrencyBRL(month.prevYearNotesIssued)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800">
            <h3 className="font-display text-base font-semibold text-white">
              Histórico anual — todos os anos com registros
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              O ano corrente é acumulado até hoje e comparado com o mesmo período do ano anterior; anos anteriores mostram anos-calendário completos.
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Recebimentos e emissões são fluxos atribuídos ao ano; saldo aberto é a posição atual das parcelas com vencimento naquele ano.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1900px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-2.5 px-3">Ano</th>
                  <th className="py-2.5 px-3 text-right">Receita recebida</th>
                  <th className="py-2.5 px-3 text-right">Receita pendente</th>
                  <th className="py-2.5 px-3 text-right">Custos fixos</th>
                  <th className="py-2.5 px-3 text-right">Custos variáveis</th>
                  <th className="py-2.5 px-3 text-right">Custos financeiros</th>
                  <th className="py-2.5 px-3 text-right">Despesas total</th>
                  <th className="py-2.5 px-3 text-right">Resultado líquido</th>
                  <th className="py-2.5 px-3 text-right">Margem</th>
                  <th className="py-2.5 px-3 text-right">Promissórias emitidas</th>
                  <th className="py-2.5 px-3 text-right">Qtd. notas</th>
                  <th className="py-2.5 px-3 text-right">Recebido notas</th>
                  <th className="py-2.5 px-3 text-right">Saldo aberto atual</th>
                  <th className="py-2.5 px-3 text-right">Recebido/emitido</th>
                  <th className="py-2.5 px-3 text-right">Ticket médio nota</th>
                  <th className="py-2.5 px-3 text-right">Atendimentos</th>
                  <th className="py-2.5 px-3 text-right">Consignado convertido</th>
                  <th className="py-2.5 px-3 text-right">Var. receita YoY</th>
                  <th className="py-2.5 px-3 text-right">Var. resultado YoY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {multiYearComparison.map((year) => (
                  <tr key={year.year} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 px-3 font-bold text-white">{year.year}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-emerald-400">{formatCurrencyBRL(year.revenuePaid)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-amber-300">{formatCurrencyBRL(year.revenuePending)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.fixedExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.variableExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.financialExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-red-300">{formatCurrencyBRL(year.totalExpenses)}</td>
                    <td className="py-2.5 px-3 font-mono text-right font-semibold">{formatCurrencyBRL(year.netResult)}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-amber-300">{formatPercent(year.netMarginPct)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.notesIssuedTotal)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{year.notesCount}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.notesReceived)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.notesOpen)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatPercent(year.recoveryRatePct)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.avgTicketBRL)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{year.completedAppointments}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{formatCurrencyBRL(year.consignmentsConvertedBRL)}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{year.yoyRevenueDeltaPct === null ? '—' : `${year.yoyRevenueDeltaPct > 0 ? '+' : ''}${year.yoyRevenueDeltaPct.toFixed(1)}%`}</td>
                    <td className="py-2.5 px-3 font-mono text-right">{year.yoyProfitDeltaPct === null ? '—' : `${year.yoyProfitDeltaPct > 0 ? '+' : ''}${year.yoyProfitDeltaPct.toFixed(1)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800">
            <h3 className="font-display text-base font-semibold text-white">
              Detalhamento diário — atual vs. mesma data no ano anterior
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              O ticket médio usa vendas registradas no dia; dias sem venda aparecem com valor zero.
            </p>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full min-w-[1450px] text-left border-collapse text-xs">
              <thead className="sticky top-0">
                <tr className="border-b border-zinc-800 bg-[#141418] text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-2.5 px-3">Dia</th>
                  <th className="py-2.5 px-3">Data ano anterior</th>
                  <th className="py-2.5 px-3 text-right">Vendas atual/anterior</th>
                  <th className="py-2.5 px-3 text-right">Receita atual</th>
                  <th className="py-2.5 px-3 text-right">Receita anterior</th>
                  <th className="py-2.5 px-3 text-right">Var. receita</th>
                  <th className="py-2.5 px-3 text-right">Despesas atual/anterior</th>
                  <th className="py-2.5 px-3 text-right">Lucro atual</th>
                  <th className="py-2.5 px-3 text-right">Lucro anterior</th>
                  <th className="py-2.5 px-3 text-right">Promissórias atuais</th>
                  <th className="py-2.5 px-3 text-right">Ticket atual/anterior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {dailyComparison.map((day) => (
                  <tr key={day.date} className="hover:bg-zinc-900/50">
                    <td className="py-2 px-3 font-semibold text-white">{day.weekday} {day.dateLabel}</td>
                    <td className="py-2 px-3 text-zinc-400">{day.prevYearDate.split('-').reverse().join('/')}</td>
                    <td className="py-2 px-3 font-mono text-right">{day.salesCount} / {day.prevYearSalesCount}</td>
                    <td className="py-2 px-3 font-mono text-right text-emerald-400">{formatCurrencyBRL(day.currentRevenue)}</td>
                    <td className="py-2 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(day.prevYearRevenue)}</td>
                    <td className={`py-2 px-3 font-mono text-right ${day.deltaRevenuePct !== null && day.deltaRevenuePct < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                      {day.deltaRevenuePct === null ? '—' : `${day.deltaRevenuePct > 0 ? '+' : ''}${day.deltaRevenuePct.toFixed(1)}%`}
                    </td>
                    <td className="py-2 px-3 font-mono text-right">{formatCurrencyBRL(day.currentExpenses)} / {formatCurrencyBRL(day.prevYearExpenses)}</td>
                    <td className="py-2 px-3 font-mono text-right font-semibold">{formatCurrencyBRL(day.currentProfit)}</td>
                    <td className="py-2 px-3 font-mono text-right text-zinc-300">{formatCurrencyBRL(day.prevYearProfit)}</td>
                    <td className="py-2 px-3 font-mono text-right">{formatCurrencyBRL(day.currentIssued)}</td>
                    <td className="py-2 px-3 font-mono text-right">{formatCurrencyBRL(day.avgTicketDay)} / {formatCurrencyBRL(day.prevYearAvgTicketDay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
