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
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Download, TrendingUp, Wallet } from 'lucide-react';
import {
  FinancialHealthMonthPoint,
  FinancialMetrics,
  FinancialTransaction,
} from '../types/finance';
import {
  computeExpenseBreakdownSlices,
  formatCompactBRL,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';
import { downloadAnnualReportPdf } from '../lib/pdfReport';

interface AnnualReportsViewProps {
  businessName: string;
  annualHealthSeries: FinancialHealthMonthPoint[];
  transactions: FinancialTransaction[];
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
  metrics,
  storeMonthlyHours,
  monthlyRevenueGoal,
}) => {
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
            <span>Receita Acumulada 12M</span>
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
            <span>Despesas Totais 12M</span>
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
            <span>Resultado Líquido 12M</span>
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
    </div>
  );
};
