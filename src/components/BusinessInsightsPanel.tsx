import React, { useMemo, useState } from 'react';
import { AlertTriangle, LoaderCircle, Sparkles } from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  FinancialTransaction,
  FinancialMetrics,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import {
  computeMultiYearComparisonTable,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';
import { validateBrazilianTaxId } from '../lib/brazilianTaxId';
import { auth } from '../lib/firebase';

interface BusinessInsightsPanelProps {
  businessName: string;
  metrics: FinancialMetrics;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  appointments: BoutiqueAppointment[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  transactions: FinancialTransaction[];
  consignments: BoutiqueConsignment[];
}

interface CopilotAnswer {
  headline: string;
  answer: string;
  actionPlan: string[];
  risksAndAlerts: string[];
  opportunities: string[];
  suggestedTab: string;
  model?: string;
}

function countDuplicateRecords(values: string[]): number {
  const counts = new Map<string, number>();
  values.filter(Boolean).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return Array.from(counts.values()).reduce((total, count) => total + (count > 1 ? count : 0), 0);
}

export const BusinessInsightsPanel: React.FC<BusinessInsightsPanelProps> = ({
  businessName,
  metrics,
  clients,
  products,
  appointments,
  notes,
  installments,
  transactions,
  consignments,
}) => {
  const [question, setQuestion] = useState(
    'Faça uma revisão geral dos cadastros, preços, estoque, crediário e resultados. Priorize os riscos e ações com maior impacto.'
  );
  const [answer, setAnswer] = useState<CopilotAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const auditSummary = useMemo(() => {
    const invalidTaxIds = clients.filter(
      (client) => Boolean(client.cpfCnpj.trim()) && Boolean(validateBrazilianTaxId(client.cpfCnpj))
    ).length;
    const noContact = clients.filter(
      (client) => !client.whatsapp.trim() && !client.email.trim()
    ).length;
    const duplicateTaxIds = countDuplicateRecords(
      clients.map((client) => client.cpfCnpj.replace(/\W/g, '').toUpperCase())
    );
    const duplicatePhones = countDuplicateRecords(
      clients.map((client) => client.whatsapp.replace(/\D/g, ''))
    );
    const belowCost = products.filter(
      (product) => product.costPrice > 0 && product.salePrice <= product.costPrice
    ).length;
    const missingCost = products.filter((product) => product.costPrice <= 0).length;
    const outOfStock = products.filter((product) => product.stockQty <= 0).length;
    const overdue = installments.filter(
      (item) => item.noteStatus !== 'cancelada' && item.remainingAmount > 0 && item.daysOverdue > 0
    );
    const openConsignments = consignments.filter(
      (item) => item.status === 'em_aberto' || item.status === 'devolvido_parcial' || item.status === 'atrasado'
    ).length;

    return {
      clients: {
        total: clients.length,
        invalidTaxIds,
        noContact,
        duplicateTaxIds,
        duplicatePhones,
      },
      inventory: {
        skus: products.length,
        belowCost,
        missingCost,
        outOfStock,
      },
      credit: {
        overdueInstallments: overdue.length,
        overdueAmount: overdue.reduce((total, item) => total + item.remainingAmount, 0),
        openPromissoryNotesAmount: metrics.totalOpenFromNotes,
        delinquencyRatePct: metrics.defaultRatePct,
        openConsignments,
      },
      finance: {
        receivedRevenue: metrics.totalRevenuePaid,
        pendingRevenue: metrics.totalRevenuePending,
        paidExpenses: metrics.totalExpensePaid,
        pendingExpenses: metrics.totalExpensePending,
        netResult: metrics.netResultPaid,
        netMarginPct: metrics.netMarginPct,
        breakEvenPoint: metrics.breakEvenPoint,
        recoveryRatePct: metrics.recoveryRatePct,
      },
    };
  }, [clients, products, installments, consignments, metrics]);
  const yearComparison = useMemo(
    () => computeMultiYearComparisonTable({ notes, installments, transactions, appointments, consignments }),
    [notes, installments, transactions, appointments, consignments]
  );

  const findings = [
    { label: 'CPFs/CNPJs inválidos', count: auditSummary.clients.invalidTaxIds },
    { label: 'Clientes sem telefone e e-mail', count: auditSummary.clients.noContact },
    { label: 'Registros com documento duplicado', count: auditSummary.clients.duplicateTaxIds },
    { label: 'Registros com telefone duplicado', count: auditSummary.clients.duplicatePhones },
    { label: 'Peças com preço abaixo/igual ao custo', count: auditSummary.inventory.belowCost },
    { label: 'Peças sem custo cadastrado', count: auditSummary.inventory.missingCost },
    { label: 'SKUs sem estoque', count: auditSummary.inventory.outOfStock },
    { label: 'Parcelas vencidas em aberto', count: auditSummary.credit.overdueInstallments },
    { label: 'Consignados em aberto', count: auditSummary.credit.openConsignments },
  ];

  const askCopilot = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt) {
      setError('Escreva uma pergunta para iniciar a análise.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Sua sessão expirou. Entre novamente para usar a consultoria IA.');
      }
      const idToken = await currentUser.getIdToken();
      const response = await fetch('/api/ai/boutique-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          question: prompt,
          activeTab: 'reports',
          businessName,
          summaryContext: auditSummary,
          enterpriseKpis: {
            customerCount: auditSummary.clients.total,
            skuCount: auditSummary.inventory.skus,
            totalOpenNotesBRL: auditSummary.credit.openPromissoryNotesAmount,
            overdueBalanceBRL: auditSummary.credit.overdueAmount,
            overdueInstallmentsCount: auditSummary.credit.overdueInstallments,
            openConsignmentsCount: auditSummary.credit.openConsignments,
            netMarginPct: auditSummary.finance.netMarginPct,
            breakEvenBRL: auditSummary.finance.breakEvenPoint,
          },
          yoySummary: {
            basis: 'Ano corrente pode estar parcial; anos anteriores usam os registros anuais disponíveis.',
            recentYears: yearComparison.slice(0, 5).map((year) => ({
              year: year.year,
              receivedRevenueBRL: year.revenuePaid,
              totalExpensesBRL: year.totalExpenses,
              netResultBRL: year.netResult,
              netMarginPct: year.netMarginPct,
              revenueYoYChangePct: year.yoyRevenueDeltaPct,
              netResultYoYChangePct: year.yoyProfitDeltaPct,
              promissoryIssuedBRL: year.notesIssuedTotal,
              amountReceivedFromNotesBRL: year.notesReceived,
              openPromissoryAmountBRL: year.notesOpen,
              completedAppointments: year.completedAppointments,
              consignmentsConvertedBRL: year.consignmentsConvertedBRL,
            })),
          },
          auditIssues: findings
            .filter((finding) => finding.count > 0)
            .map(({ label, count }) => ({ category: label, affectedCount: count })),
        }),
      });

      const result = (await response.json()) as Partial<CopilotAnswer> & { error?: string };
      if (!response.ok) {
        throw new Error(result.error || `Falha na consulta à IA (HTTP ${response.status}).`);
      }
      if (!result.headline || !result.answer || !Array.isArray(result.actionPlan)) {
        throw new Error('A resposta da IA veio incompleta. Tente novamente.');
      }
      setAnswer({
        headline: result.headline,
        answer: result.answer,
        actionPlan: result.actionPlan,
        risksAndAlerts: Array.isArray(result.risksAndAlerts) ? result.risksAndAlerts : [],
        opportunities: Array.isArray(result.opportunities) ? result.opportunities : [],
        suggestedTab: result.suggestedTab || '',
        model: result.model,
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Erro inesperado ao consultar a IA.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-[#111114] border border-violet-500/30 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-zinc-800 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg bg-violet-500/10 p-2 text-violet-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Assistente inteligente da boutique</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Auditoria local dos cadastros e análise Gemini para riscos, métricas e oportunidades.
            </p>
          </div>
        </div>
        <p className="max-w-xl text-[11px] leading-relaxed text-zinc-500">
          O contexto automático envia somente indicadores agregados — não inclui nomes, documentos, telefones ou e-mails cadastrados. A pergunta é encaminhada à API Gemini; evite inserir dados identificáveis. A chave precisa estar configurada no servidor.
        </p>
      </div>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {findings.map((finding) => (
            <div key={finding.label} className="rounded-lg border border-zinc-800 bg-[#18181B] p-3">
              <p className="text-[10px] leading-snug text-zinc-400">{finding.label}</p>
              <p className={`mt-1 font-mono text-lg font-bold ${finding.count > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                {finding.count}
              </p>
            </div>
          ))}
          <div className="rounded-lg border border-zinc-800 bg-[#18181B] p-3">
            <p className="text-[10px] leading-snug text-zinc-400">Saldo em atraso</p>
            <p className="mt-1 font-mono text-sm font-bold text-red-300">
              {formatCurrencyBRL(auditSummary.credit.overdueAmount)}
            </p>
          </div>
        </div>

        <form onSubmit={askCopilot} className="space-y-3">
          <label htmlFor="business-copilot-question" className="block text-xs font-medium text-zinc-300">
            Pergunte sobre finanças, clientes, estoque, preços ou próximos passos
          </label>
          <textarea
            id="business-copilot-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={1600}
            rows={3}
            className="w-full resize-y rounded-lg border border-zinc-700 bg-[#09090B] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500">
              Indicadores atuais: receita {formatCurrencyBRL(auditSummary.finance.receivedRevenue)} · margem {formatPercent(auditSummary.finance.netMarginPct)} · recuperação {formatPercent(auditSummary.finance.recoveryRatePct)}
            </span>
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Analisando...' : 'Consultar assistente'}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-800 bg-red-950/30 p-3 text-xs text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {answer && (
          <div aria-live="polite" className="rounded-xl border border-violet-500/25 bg-violet-950/10 p-4 space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-semibold text-white">{answer.headline}</h3>
                {answer.model && <span className="text-[10px] text-violet-300">{answer.model}</span>}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{answer.answer}</p>
            </div>
            {answer.actionPlan.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-300">Plano de ação</h4>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-zinc-300">
                  {answer.actionPlan.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                </ol>
              </div>
            )}
            {answer.risksAndAlerts.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-red-300">Riscos e alertas</h4>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-zinc-300">
                  {answer.risksAndAlerts.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                </ul>
              </div>
            )}
            {answer.opportunities.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Oportunidades</h4>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-zinc-300">
                  {answer.opportunities.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
