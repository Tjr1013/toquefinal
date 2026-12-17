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
import { Check, Copy, Landmark, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  AccountBalanceSummary,
  AccountType,
  CostType,
  EfficiencyTipItem,
  FinancialMetrics,
  FinancialTransaction,
  TransactionStatus,
  TransactionType,
} from '../types/finance';
import {
  computeExpensesCategorySeries,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';

interface AccountsControlViewProps {
  accountBalances: AccountBalanceSummary[];
  transactions: FinancialTransaction[];
  metrics: FinancialMetrics;
  efficiencyTips: EfficiencyTipItem[];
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
}

type TxFilter = 'todos' | 'receita' | 'despesa' | 'pendente' | 'pago';

export const AccountsControlView: React.FC<AccountsControlViewProps> = ({
  accountBalances,
  transactions,
  metrics,
  efficiencyTips,
  onCreateAccount,
  onDeleteAccount,
  onCreateTransaction,
  onToggleTxPaid,
  onDeleteTx,
}) => {
  const [filter, setFilter] = useState<TxFilter>('todos');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [copiedTipId, setCopiedTipId] = useState<string | null>(null);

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
    return Array.from(map.values())
      .sort((a, b) => b.receita + b.despesa - (a.receita + a.despesa))
      .slice(0, 8);
  }, [transactions]);

  const expensesTrendData = useMemo(
    () => computeExpensesCategorySeries(transactions, 6),
    [transactions]
  );

  const costStructureData = useMemo(() => {
    const rows = [
      { name: 'Custos Fixos', value: metrics.fixedCostsTotal, color: '#DC2626' },
      { name: 'Custos Variáveis', value: metrics.variableCostsTotal, color: '#D4AF37' },
      { name: 'Despesas Financeiras', value: metrics.financialCostsTotal, color: '#71717A' },
    ].filter((r) => r.value > 0);
    return rows;
  }, [metrics.fixedCostsTotal, metrics.variableCostsTotal, metrics.financialCostsTotal]);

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
      {/* Financial Accounts Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Contas Bancárias &amp; Caixas
            </h2>
            <p className="text-xs text-zinc-400">
              Saldo consolidado:{' '}
              <span className="font-mono tabular-nums font-semibold text-white">
                {formatCurrencyBRL(metrics.consolidatedBalance)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-600 rounded-lg whitespace-nowrap"
          >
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
                  <p className="text-xs text-zinc-500">
                    {account.type.toUpperCase()} {account.institution ? `· ${account.institution}` : ''}
                  </p>
                </div>
                {confirmDeleteAccountId === account.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteAccount(account.id);
                      setConfirmDeleteAccountId(null);
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                  >
                    Confirmar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccountId(account.id)}
                    className="p-1 text-zinc-500 hover:text-red-400 rounded"
                    title="Remover conta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
          {accountBalances.length === 0 && (
            <div className="col-span-full bg-[#111114] border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-500">
              Nenhuma conta financeira cadastrada ainda. Clique em &ldquo;Nova Conta&rdquo; para criar sua conta corrente ou caixa.
            </div>
          )}
        </div>
      </section>

      {/* DRE & Cost Structure Donut + Category Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-white">
            Despesas &amp; Custos (DRE)
          </h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between py-1.5 border-b border-zinc-800">
              <span className="text-zinc-400">Receita Bruta Realizada</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-400">
                {formatCurrencyBRL(metrics.totalRevenuePaid)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-zinc-800">
              <span className="text-zinc-400">Custos Fixos</span>
              <span className="font-mono tabular-nums text-white">
                {formatCurrencyBRL(metrics.fixedCostsTotal)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-zinc-800">
              <span className="text-zinc-400">Custos Variáveis</span>
              <span className="font-mono tabular-nums text-white">
                {formatCurrencyBRL(metrics.variableCostsTotal)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-zinc-800">
              <span className="text-zinc-400">Despesas Financeiras</span>
              <span className="font-mono tabular-nums text-white">
                {formatCurrencyBRL(metrics.financialCostsTotal)}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-zinc-800">
              <span className="font-semibold text-white">Resultado Líquido</span>
              <span className={`font-mono tabular-nums font-bold ${metrics.netResultPaid >= 0 ? 'text-emerald-400' : 'text-red-500'}`}>
                {formatCurrencyBRL(metrics.netResultPaid)}
              </span>
            </div>
            <div className="flex justify-between pt-1 text-xs text-zinc-400">
              <span>Margem Líq.: <strong className="font-mono text-white">{formatPercent(metrics.netMarginPct)}</strong></span>
              <span>Equilíbrio: <strong className="font-mono text-amber-400">{formatCurrencyBRL(metrics.breakEvenPoint)}</strong></span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col">
          <div className="mb-2">
            <h3 className="font-display text-sm font-semibold text-white">
              Fixo vs. Variável
            </h3>
            <p className="text-xs text-zinc-400">Estrutura de despesas pagas</p>
          </div>
          <div className="flex-1 min-h-[200px] w-full">
            {costStructureData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={costStructureData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={3}
                  >
                    {costStructureData.map((entry, idx) => (
                      <Cell key={`cost-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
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
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500 text-center">
                Sem despesas registradas para divisão.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="mb-3">
            <h3 className="font-display text-base font-semibold text-white">
              Receitas e Despesas por Categoria
            </h3>
            <p className="text-xs text-zinc-400">Comparativo das categorias com maior volume financeiro</p>
          </div>
          <div className="h-60 w-full">
            {categoryChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="categoria" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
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
                  <Bar dataKey="receita" name="Receitas" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="despesa" name="Despesas" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Sem lançamentos registrados por categoria.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Evolução de Despesas por Categoria (Barras Empilhadas - 6 Meses) */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-base font-semibold text-white">
            Evolução de Despesas por Categoria (Últimos 6 Meses)
          </h3>
          <p className="text-xs text-zinc-400">
            Distribuição mensal empilhada entre custos fixos, mercadorias/estoque, folha/comissões, impostos/taxas e outros
          </p>
        </div>
        <div className="h-64 w-full">
          {expensesTrendData.some((d) => d.total > 0) ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expensesTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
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
                <Legend wrapperStyle={{ fontSize: '12px', color: '#d4d4d8' }} />
                <Bar dataKey="fixas" stackId="exp" name="Fixas" fill="#DC2626" maxBarSize={36} />
                <Bar dataKey="mercadorias" stackId="exp" name="Mercadorias / Estoque" fill="#D4AF37" maxBarSize={36} />
                <Bar dataKey="comissoes" stackId="exp" name="Folha & Comissões" fill="#F59E0B" maxBarSize={36} />
                <Bar dataKey="impostosTaxas" stackId="exp" name="Impostos & Taxas" fill="#71717A" maxBarSize={36} />
                <Bar dataKey="outros" stackId="exp" name="Outros" fill="#3F3F46" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              Sem despesas mensais suficientes para compor a série empilhada.
            </div>
          )}
        </div>
      </section>

      {/* Dicas de Eficiência Financeira */}
      {efficiencyTips.length > 0 && (
        <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-red-500" />
            <h3 className="font-display text-sm font-semibold text-white">
              Plano de Economia &amp; Renegociação com Fornecedores
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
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
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-700 hover:border-zinc-500 rounded-lg"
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === t.id ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTxModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap shrink-0"
          >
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
                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-zinc-300">
                    {formatDateBR(tx.dueDate)}
                  </td>
                  <td
                    className={`py-2.5 px-4 font-mono tabular-nums text-right font-semibold ${
                      tx.type === 'receita' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {tx.type === 'receita' ? '+' : '-'} {formatCurrencyBRL(tx.amount)}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    {tx.status === 'pago' ? (
                      <span className="text-emerald-400 font-medium">
                        Pago ({formatDateBR(tx.paidDate || tx.dueDate)})
                      </span>
                    ) : (
                      <span className="text-amber-400 font-medium">Pendente</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleTxPaid(
                            tx.id,
                            tx.status !== 'pago',
                            tx.accountId || accountBalances[0]?.account.id || ''
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded"
                      >
                        <Check className="w-3 h-3 text-emerald-400" />
                        {tx.status === 'pago' ? 'Reabrir' : 'Pagar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTx(tx.id)}
                        className="p-1 text-zinc-500 hover:text-red-400 rounded"
                        title="Excluir lançamento"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredTx.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-zinc-500">
                    Nenhum lançamento encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Nova Conta */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">Nova Conta Financeira</h3>
              <button type="button" onClick={() => setShowAccountModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccountSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Nome da Conta *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Ex: Conta Corrente Itaú"
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Tipo</label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as AccountType)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="corrente">Conta Corrente</option>
                    <option value="caixa">Caixa Interno</option>
                    <option value="poupanca">Poupança</option>
                    <option value="investimento">Investimento</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Saldo Inicial (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={accInit}
                    onChange={(e) => setAccInit(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Banco / Instituição</label>
                <input
                  type="text"
                  maxLength={120}
                  value={accInst}
                  onChange={(e) => setAccInst(e.target.value)}
                  placeholder="Itaú, Banco do Brasil, Stone..."
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowAccountModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  {submitting ? 'Salvando...' : 'Criar Conta'}
                </button>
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
              <button type="button" onClick={() => setShowTxModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTxSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Tipo</label>
                  <select
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as TransactionType)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="despesa">Despesa (Saída)</option>
                    <option value="receita">Receita (Entrada)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Classificação de Custo</label>
                  <select
                    value={txCostType}
                    onChange={(e) => setTxCostType(e.target.value as CostType)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="fixo">Custo Fixo</option>
                    <option value="variavel">Custo Variável</option>
                    <option value="financeiro">Financeiro</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  maxLength={500}
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="Ex: Aluguel, Fornecedor, Energia..."
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Categoria *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Fornecedor / Pagador</label>
                  <input
                    type="text"
                    maxLength={140}
                    value={txCounterparty}
                    onChange={(e) => setTxCounterparty(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={txDueDate}
                    onChange={(e) => setTxDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Status</label>
                  <select
                    value={txStatus}
                    onChange={(e) => setTxStatus(e.target.value as TransactionStatus)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="pago">Pago</option>
                    <option value="pendente">Pendente</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Conta Financeira</label>
                <select
                  value={txAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  <option value="">Sem conta específica</option>
                  {accountBalances.map((ab) => (
                    <option key={ab.account.id} value={ab.account.id}>
                      {ab.account.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowTxModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  {submitting ? 'Salvando...' : 'Salvar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
