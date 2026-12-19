import React, { useEffect, useMemo, useState } from 'react';
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  AlertTriangle,
  Calculator,
  CalendarSync,
  CheckCircle2,
  LoaderCircle,
  Save,
  Settings2,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  BoutiqueSeller,
  CostType,
  FinancialMetrics,
  RecurringFinancialEntry,
  StoreStructuralSettings,
  TransactionType,
  UserProfile,
} from '../types/finance';
import { formatCurrencyBRL, formatPercent } from '../lib/financeEngine';
import {
  computeStructuralFinanceSummary,
  getFixedCostLineItems,
  resolveStructuralSettings,
} from '../lib/structuralFinance';

interface StructuralSettingsViewProps {
  profile: UserProfile | null;
  sellers: BoutiqueSeller[];
  metrics: FinancialMetrics;
  recurringEntries: RecurringFinancialEntry[];
  onSaveSettings: (params: {
    profilePatch: Partial<UserProfile>;
    structuralSettings: StoreStructuralSettings;
  }) => Promise<void>;
  onSyncFixedCostsToRecurring?: (
    items: Omit<RecurringFinancialEntry, 'id' | 'ownerId' | 'lastGeneratedMonth'>[]
  ) => Promise<number>;
  onApplyGoalToSellers?: (goalPerSeller: number) => Promise<void>;
}

const PIE_COLORS = ['#DC2626', '#D4AF37', '#F59E0B', '#10B981', '#71717A', '#EF4444', '#A855F7', '#3B82F6', '#EC4899', '#14B8A6'];

const parseNum = (raw: string, fallback = 0): number => {
  const n = Number(String(raw ?? '').replace(/\./g, (m, offset, str) => (str.includes(',') ? '' : m)).replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
};

export const StructuralSettingsView: React.FC<StructuralSettingsViewProps> = ({
  profile,
  sellers,
  metrics,
  recurringEntries,
  onSaveSettings,
  onSyncFixedCostsToRecurring,
  onApplyGoalToSellers,
}) => {
  const [draft, setDraft] = useState<StoreStructuralSettings>(() => resolveStructuralSettings(profile));
  const [businessName, setBusinessName] = useState(profile?.businessName || 'Toque Final Boutique');
  const [storeWhatsappNumber, setStoreWhatsappNumber] = useState(profile?.storeWhatsappNumber || '');
  const [storeMonthlyHours, setStoreMonthlyHours] = useState(String(profile?.storeMonthlyHours ?? 176));
  const [alertMinDays, setAlertMinDays] = useState(String(profile?.alertMinDays ?? 30));
  const [alertMaxDays, setAlertMaxDays] = useState(String(profile?.alertMaxDays ?? 45));
  const [autoBackupReminderDays, setAutoBackupReminderDays] = useState(String(profile?.autoBackupReminderDays ?? 7));

  const [saving, setSaving] = useState(false);
  const [syncingRecurring, setSyncingRecurring] = useState(false);
  const [applyingSellers, setApplyingSellers] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(resolveStructuralSettings(profile));
    setBusinessName(profile?.businessName || 'Toque Final Boutique');
    setStoreWhatsappNumber(profile?.storeWhatsappNumber || '');
    setStoreMonthlyHours(String(profile?.storeMonthlyHours ?? 176));
    setAlertMinDays(String(profile?.alertMinDays ?? 30));
    setAlertMaxDays(String(profile?.alertMaxDays ?? 45));
    setAutoBackupReminderDays(String(profile?.autoBackupReminderDays ?? 7));
  }, [profile]);

  const hoursNum = Math.max(1, Math.min(744, Number(storeMonthlyHours) || 176));
  const summary = useMemo(
    () => computeStructuralFinanceSummary(draft, hoursNum, Math.max(1, sellers.length || 2), 26),
    [draft, hoursNum, sellers.length]
  );

  const fixedLines = useMemo(() => getFixedCostLineItems(draft), [draft]);
  const fixedPieData = useMemo(
    () =>
      fixedLines
        .filter((item) => item.amount > 0)
        .map((item) => ({ name: item.label, value: item.amount }))
        .sort((a, b) => b.value - a.value),
    [fixedLines]
  );

  const setField = (key: keyof StoreStructuralSettings, raw: string) => {
    const val = parseNum(raw, 0);
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleApplySuggestedGoals = () => {
    setDraft((prev) => ({
      ...prev,
      monthlyRevenueGoal: summary.suggestedIdealGoalBRL,
      minSurvivalGoalBRL: summary.suggestedMinSurvivalGoalBRL,
      idealGoalBRL: summary.suggestedIdealGoalBRL,
      stretchGoalBRL: summary.suggestedStretchGoalBRL,
      dailyRevenueGoalBRL: summary.suggestedDailyGoalBRL,
    }));
    setFeedback(
      `Metas sugeridas aplicadas! Mensal: ${formatCurrencyBRL(summary.suggestedIdealGoalBRL)} · Diária: ${formatCurrencyBRL(summary.suggestedDailyGoalBRL)}. Clique em "Salvar Estrutura" para persistir.`
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const cleanMin = Math.max(1, Math.min(365, Math.round(Number(alertMinDays) || 30)));
      const cleanMax = Math.max(cleanMin, Math.min(365, Math.round(Number(alertMaxDays) || 45)));
      const payload: StoreStructuralSettings = {
        ...draft,
        updatedAt: new Date().toISOString(),
      };
      await onSaveSettings({
        structuralSettings: payload,
        profilePatch: {
          businessName: businessName.trim() || 'Toque Final Boutique',
          storeWhatsappNumber: storeWhatsappNumber.trim(),
          storeMonthlyHours: hoursNum,
          alertMinDays: cleanMin,
          alertMaxDays: cleanMax,
          autoBackupReminderDays: Math.max(1, Math.min(90, Math.round(Number(autoBackupReminderDays) || 7))),
          monthlyRevenueGoal: Math.max(100, payload.monthlyRevenueGoal),
          defaultTaxPercent: payload.taxPercent,
          defaultCardFeePercent: summary.avgCardFeePercent,
          defaultCommissionPercent: payload.avgCommissionPercent,
          defaultDesiredMarginPercent: payload.desiredNetMarginPercent,
          defaultInterestRate: payload.defaultInterestRateMonthly,
          structuralSettings: payload,
        },
      });
      setFeedback('Estrutura financeira, custos fixos/variáveis e metas salvos com sucesso!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar as configurações estruturais.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncRecurring = async () => {
    if (!onSyncFixedCostsToRecurring) return;
    setSyncingRecurring(true);
    setErrorMsg(null);
    try {
      const existingSet = new Set(recurringEntries.map((r) => r.description.trim().toLowerCase()));
      const newItems = fixedLines
        .filter((item) => item.amount > 0 && !existingSet.has(`[estrutural] ${item.label}`.toLowerCase()))
        .map((item) => ({
          type: 'despesa' as TransactionType,
          costType: 'fixo' as CostType,
          category: item.category,
          description: `[Estrutural] ${item.label}`,
          counterparty: 'Custo Estrutural Boutique',
          accountId: '',
          amount: item.amount,
          dayOfMonth: 5,
          active: true,
        }));
      if (newItems.length === 0) {
        setFeedback('Todos os custos fixos estruturais já estão sincronizados em Recorrências.');
        return;
      }
      const added = await onSyncFixedCostsToRecurring(newItems);
      setFeedback(`${added} custo(s) fixo(s) sincronizado(s) com Contas & Recorrências!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao sincronizar recorrências.');
    } finally {
      setSyncingRecurring(false);
    }
  };

  const handleDistributeSellerGoals = async () => {
    if (!onApplyGoalToSellers || sellers.length === 0) return;
    setApplyingSellers(true);
    setErrorMsg(null);
    try {
      const perSeller = Math.ceil(draft.monthlyRevenueGoal / sellers.length / 500) * 500;
      await onApplyGoalToSellers(perSeller);
      setFeedback(`Meta de ${formatCurrencyBRL(perSeller)} aplicada para cada uma das ${sellers.length} vendedora(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível atualizar as metas das vendedoras.');
    } finally {
      setApplyingSellers(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
            Exclusivo Conta Mestre · Engenharia Financeira da Loja
          </span>
          <h2 className="font-display text-lg font-bold text-white mt-0.5 flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-amber-400" />
            Configurações Estruturais, Custos &amp; Inteligência de Metas
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Defina aluguel, impostos, taxas de cartão, folha, margem alvo e metas editáveis com cálculo automático de ponto de equilíbrio e custo-hora.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleApplySuggestedGoals}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Sugerir Metas Auto
          </button>
          {onSyncFixedCostsToRecurring && (
            <button
              type="button"
              disabled={syncingRecurring}
              onClick={() => void handleSyncRecurring()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-emerald-400 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {syncingRecurring ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <CalendarSync className="w-3.5 h-3.5 text-emerald-400" />}
              Sincronizar Recorrências
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {saving ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Salvando...' : 'Salvar Estrutura'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2 tf-card-enter">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-800 bg-red-950/40 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!summary.isHealthyStructure && (
        <div role="alert" className="rounded-xl border border-amber-500/50 bg-amber-950/30 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Atenção: seus custos variáveis ({formatPercent(summary.totalVariableDeductionsPercent)}) deixam margem de contribuição de apenas{' '}
            <strong>{formatPercent(summary.contributionMarginPercent)}</strong>. Revise CMV, taxas ou comissão para manter rentabilidade saudável (mínimo recomendado: 25%).
          </span>
        </div>
      )}

      {/* Executive Summary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift tf-card-enter tf-delay-1">
          <p className="text-xs text-zinc-400">Custo Fixo Total / Mês</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-400 mt-1.5">
            {formatCurrencyBRL(summary.totalFixedMonthlyBRL)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            {formatCurrencyBRL(summary.fixedCostPerHourBRL)}/h · {formatCurrencyBRL(summary.fixedCostPerBusinessDayBRL)}/dia
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift tf-card-enter tf-delay-2">
          <p className="text-xs text-zinc-400">Deduções Variáveis / Margem Contrib.</p>
          <p className={`font-mono tabular-nums text-2xl font-bold mt-1.5 ${summary.isHealthyStructure ? 'text-emerald-400' : 'text-amber-400'}`}>
            {formatPercent(summary.contributionMarginPercent)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Variáveis: {formatPercent(summary.totalVariableDeductionsPercent)} · Cartão médio: {formatPercent(summary.avgCardFeePercent)}
          </p>
        </div>

        <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 tf-card-lift tf-card-enter tf-delay-3">
          <p className="text-xs text-zinc-400">Ponto de Equilíbrio (Break-Even)</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-300 mt-1.5">
            {formatCurrencyBRL(summary.breakEvenRevenueBRL)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Markup mín. sugerido: <strong className="font-mono text-zinc-300">{summary.effectiveMarkupNeeded.toFixed(2)}x</strong>
          </p>
        </div>

        <div className="bg-[#111114] border border-emerald-500/35 rounded-xl p-5 tf-card-lift tf-card-enter tf-delay-4">
          <p className="text-xs text-zinc-400">Meta Ideal Recomendada</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1.5">
            {formatCurrencyBRL(summary.suggestedIdealGoalBRL)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Diária: {formatCurrencyBRL(summary.suggestedDailyGoalBRL)} · Atual: {formatCurrencyBRL(metrics.totalRevenuePaid)}
          </p>
        </div>
      </section>

      {/* Fixed Costs & Breakdown Chart */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Calculator className="w-4 h-4 text-red-400" />
                1. Custos Fixos Mensais da Loja (R$)
              </h3>
              <p className="text-xs text-zinc-400">
                Despesas recorrentes que existem mesmo se a loja não realizar vendas no mês.
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-red-400">
              {formatCurrencyBRL(summary.totalFixedMonthlyBRL)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {fixedLines.map((item) => (
              <label key={item.key} className="text-zinc-300 font-medium">
                {item.label} <span className="text-zinc-500">({item.category})</span>
                <input
                  type="number"
                  step="10"
                  min={0}
                  value={draft[item.key] as number}
                  onChange={(e) => setField(item.key, e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono focus:border-amber-400 focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col">
          <h3 className="font-display text-base font-bold text-white mb-1">
            Distribuição dos Custos Fixos
          </h3>
          <p className="text-xs text-zinc-400 mb-3">
            Identifique rapidamente onde estão os maiores pesos mensais da boutique.
          </p>
          <div className="flex-1 min-h-[260px]">
            {fixedPieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fixedPieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {fixedPieData.map((_, idx) => (
                      <Cell key={`fixed-cell-${idx}`} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: unknown) => formatCurrencyBRL(Number(v ?? 0))}
                    contentStyle={{
                      backgroundColor: '#111114',
                      border: '1px solid #3f3f46',
                      borderRadius: '8px',
                      color: '#f4f4f5',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Preencha os custos fixos para visualizar o gráfico.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Variable Costs, Taxes & Fees */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              2. Custos Variáveis, Impostos, Taxas &amp; Margem (%)
            </h3>
            <p className="text-xs text-zinc-400">
              Percentuais e valores unitários incidentes diretamente sobre cada venda realizada.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-amber-300">
            Total Deduções Variáveis: {formatPercent(summary.totalVariableDeductionsPercent)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(
            [
              { key: 'estimatedCmvPercent', label: 'CMV Médio / Custo Peça (%)' },
              { key: 'taxPercent', label: 'Imposto Simples / DAS (%)' },
              { key: 'debitFeePercent', label: 'Taxa Cartão Débito (%)' },
              { key: 'creditCashFeePercent', label: 'Taxa Crédito à Vista (%)' },
              { key: 'creditInstallmentFeePercent', label: 'Taxa Crédito Parcelado (%)' },
              { key: 'avgCommissionPercent', label: 'Comissão Média Vendedoras (%)' },
              { key: 'expectedDelinquencyPercent', label: 'Inadimplência Estimada (%)' },
              { key: 'emergencyReservePercent', label: 'Reserva de Emergência (%)' },
              { key: 'desiredNetMarginPercent', label: 'Margem Líquida Alvo (%)' },
              { key: 'defaultInterestRateMonthly', label: 'Juros Promissória (%/mês)' },
              { key: 'packagingPerSaleBRL', label: 'Embalagem / Sacola (R$/venda)' },
              { key: 'freightPerSaleBRL', label: 'Frete / Delivery Médio (R$/venda)' },
            ] as const
          ).map((f) => (
            <label key={f.key} className="text-zinc-300 font-medium">
              {f.label}
              <input
                type="number"
                step="0.1"
                min={0}
                value={draft[f.key] as number}
                onChange={(e) => setField(f.key, e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono focus:border-amber-400 focus:outline-none"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Editable Goals & Auto-Suggestions */}
      <section className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-400" />
              3. Metas Financeiras Editáveis &amp; Sugestões Inteligentes
            </h3>
            <p className="text-xs text-zinc-400">
              Compare o sugerido pelo sistema (cobrindo fixos + variáveis + reserva + lucro) com suas metas definidas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleApplySuggestedGoals}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Aplicar Todas as Sugeridas
            </button>
            {onApplyGoalToSellers && sellers.length > 0 && (
              <button
                type="button"
                disabled={applyingSellers}
                onClick={() => void handleDistributeSellerGoals()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 hover:bg-emerald-900/50 rounded-lg disabled:opacity-50"
              >
                <Users className="w-3.5 h-3.5" />
                Dividir p/ {sellers.length} Vendedora(s)
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="text-zinc-300 font-medium">
            Meta Mensal Ativa (R$) · <span className="text-amber-400">Sug.: {formatCurrencyBRL(summary.suggestedIdealGoalBRL)}</span>
            <input
              type="number"
              step="500"
              min={0}
              value={draft.monthlyRevenueGoal}
              onChange={(e) => setField('monthlyRevenueGoal', e.target.value)}
              className="mt-1 w-full rounded-lg border border-amber-500/45 bg-[#18181B] px-3 py-2 text-amber-300 font-mono font-bold"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Meta Mínima / Sobrevivência (R$) · <span className="text-zinc-500">Sug.: {formatCurrencyBRL(summary.suggestedMinSurvivalGoalBRL)}</span>
            <input
              type="number"
              step="500"
              min={0}
              value={draft.minSurvivalGoalBRL}
              onChange={(e) => setField('minSurvivalGoalBRL', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Meta Ousada / Expansão (R$) · <span className="text-emerald-400">Sug.: {formatCurrencyBRL(summary.suggestedStretchGoalBRL)}</span>
            <input
              type="number"
              step="500"
              min={0}
              value={draft.stretchGoalBRL}
              onChange={(e) => setField('stretchGoalBRL', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-emerald-400 font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Meta Diária (R$) · <span className="text-zinc-500">Sug.: {formatCurrencyBRL(summary.suggestedDailyGoalBRL)}</span>
            <input
              type="number"
              step="100"
              min={0}
              value={draft.dailyRevenueGoalBRL}
              onChange={(e) => setField('dailyRevenueGoalBRL', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Ticket Médio Alvo (R$)
            <input
              type="number"
              step="10"
              min={1}
              value={draft.targetAvgTicketBRL}
              onChange={(e) => setField('targetAvgTicketBRL', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Peças por Atendimento (P.A. Alvo)
            <input
              type="number"
              step="0.1"
              min={0.5}
              value={draft.targetPiecesPerTicket}
              onChange={(e) => setField('targetPiecesPerTicket', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Taxa de Conversão Alvo (%)
            <input
              type="number"
              step="1"
              min={0}
              max={100}
              value={draft.targetConversionPct}
              onChange={(e) => setField('targetConversionPct', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Teto Máximo de Inadimplência (%)
            <input
              type="number"
              step="0.5"
              min={0}
              max={100}
              value={draft.maxDelinquencyPct}
              onChange={(e) => setField('maxDelinquencyPct', e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
        </div>
      </section>

      {/* General Store Parameters */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
        <h3 className="font-display text-base font-bold text-white">
          4. Parâmetros Gerais &amp; Operacionais da Boutique
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label className="text-zinc-300 font-medium">
            Nome da Boutique
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            WhatsApp Oficial da Loja
            <input
              type="text"
              value={storeWhatsappNumber}
              onChange={(e) => setStoreWhatsappNumber(e.target.value)}
              placeholder="(11) 99999-9999"
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Horas Operacionais / Mês (Custo-Hora)
            <input
              type="number"
              min={1}
              max={744}
              value={storeMonthlyHours}
              onChange={(e) => setStoreMonthlyHours(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Alerta de Cobrança — Início (dias)
            <input
              type="number"
              min={1}
              max={365}
              value={alertMinDays}
              onChange={(e) => setAlertMinDays(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Alerta de Cobrança — Limite (dias)
            <input
              type="number"
              min={2}
              max={365}
              value={alertMaxDays}
              onChange={(e) => setAlertMaxDays(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
          <label className="text-zinc-300 font-medium">
            Lembrete Revisão Auditoria / Backup (dias)
            <input
              type="number"
              min={1}
              max={90}
              value={autoBackupReminderDays}
              onChange={(e) => setAutoBackupReminderDays(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-white font-mono"
            />
          </label>
        </div>
      </section>
    </form>
  );
};
