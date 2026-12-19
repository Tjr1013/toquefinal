import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
  StoreStructuralSettings,
  UserRoleMode,
} from '../types/finance';
import {
  computeMultiYearComparisonTable,
  formatCurrencyBRL,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import { validateBrazilianTaxId } from '../lib/brazilianTaxId';
import { getActiveApiAuthToken } from '../lib/workspaceAuthClient';
import { isTabAllowedForRole } from '../lib/rbac';
import { computeStructuralFinanceSummary, DEFAULT_STRUCTURAL_SETTINGS } from '../lib/structuralFinance';

interface AiBoutiqueCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  businessName: string;
  metrics: FinancialMetrics;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  alerts30to45: InstallmentComputed[];
  activeRole?: UserRoleMode;
  structuralSettings?: StoreStructuralSettings;
  onNavigateTab: (tab: ActiveTab) => void;
}

interface CopilotResponse {
  headline: string;
  answer: string;
  actionPlan: string[];
  risksAndAlerts: string[];
  opportunities: string[];
  suggestedTab: string;
  model?: string;
  isLocalFallback?: boolean;
}

interface AuditInsightsResponse {
  executiveDiagnosis: string;
  registryQualityVerdict: string;
  priorityFixes: string[];
  pricingAndStockActions: string[];
  delinquencyAndCreditActions: string[];
  yoyGrowthRecommendations: string[];
  model?: string;
  isLocalFallback?: boolean;
}

interface SanityFinding {
  id: string;
  label: string;
  count: number;
  severity: 'critico' | 'atencao' | 'ok';
  detail: string;
  targetTab: ActiveTab;
  targetLabel: string;
}

const TAB_SET = new Set<string>([
  'overview',
  'sales_receipts',
  'annual',
  'sellers',
  'attendance',
  'catalog',
  'stock',
  'clients',
  'lookbook',
  'quotes',
  'legal',
  'notes',
  'consignments',
  'alerts',
  'accounts',
  'pricing',
  'structural_settings',
  'whatsapp',
  'import',
  'reports',
  'backup_vault',
  'governance',
]);

function countDuplicateValues(values: string[]): number {
  const counts = new Map<string, number>();
  values.filter(Boolean).forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  return Array.from(counts.values()).reduce((sum, n) => sum + (n > 1 ? n : 0), 0);
}

const QUICK_PROMPTS = [
  'Audite nossos cadastros, preços, estoque e inadimplência e liste as 3 ações de maior retorno imediato.',
  'Quais peças estão comprimindo nossa margem real e o que ajustar no markup ou reposição?',
  'Como recuperar as parcelas críticas de 30–45 dias e converter mais consignados este mês?',
];

export const AiBoutiqueCopilotDrawer: React.FC<AiBoutiqueCopilotDrawerProps> = ({
  open,
  onClose,
  activeTab,
  businessName,
  metrics,
  clients,
  products,
  notes,
  installments,
  transactions,
  appointments,
  consignments,
  alerts30to45,
  activeRole,
  structuralSettings,
  onNavigateTab,
}) => {
  const [question, setQuestion] = useState(QUICK_PROMPTS[0]);
  const [loadingMode, setLoadingMode] = useState<'copilot' | 'audit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copilotAnswer, setCopilotAnswer] = useState<CopilotResponse | null>(null);
  const [auditAnswer, setAuditAnswer] = useState<AuditInsightsResponse | null>(null);

  const diagnostics = useMemo(() => {
    const today = todayISO();
    const invalidTaxIds = clients.filter(
      (c) => Boolean(c.cpfCnpj.trim()) && Boolean(validateBrazilianTaxId(c.cpfCnpj))
    ).length;
    const incompleteClients = clients.filter((c) => {
      const checks = [
        c.name.trim(),
        c.cpfCnpj.trim(),
        c.whatsapp.trim(),
        c.preferredSize.trim(),
        c.address.trim(),
      ];
      return checks.filter(Boolean).length < 4;
    }).length;
    const dupDocs = countDuplicateValues(clients.map((c) => c.cpfCnpj.replace(/\W/g, '')));
    const dupPhones = countDuplicateValues(clients.map((c) => c.whatsapp.replace(/\D/g, '')));
    const registryAnomalies = invalidTaxIds + incompleteClients + dupDocs + dupPhones;

    const belowCostSkus = products.filter(
      (p) => p.costPrice > 0 && p.salePrice <= p.costPrice
    ).length;
    const missingCostSkus = products.filter((p) => p.costPrice <= 0).length;
    const stockoutSkus = products.filter((p) => p.stockQty <= 0).length;
    const lowStockSkus = products.filter((p) => p.stockQty > 0 && p.stockQty <= p.minStockQty).length;

    const overdueConsignments = consignments.filter(
      (c) =>
        c.status === 'atrasado' ||
        ((c.status === 'em_aberto' || c.status === 'devolvido_parcial') && c.returnDueDate < today)
    ).length;

    const overdueInstallments = installments.filter(
      (i) => i.noteStatus !== 'cancelada' && i.remainingAmount > 0 && i.daysOverdue > 0
    );
    const overdueAmount = overdueInstallments.reduce((s, i) => s + i.remainingAmount, 0);

    const findings: SanityFinding[] = [
      {
        id: 'cadastros',
        label: 'Cadastros de Clientes',
        count: registryAnomalies,
        severity: invalidTaxIds > 0 || dupDocs > 0 ? 'critico' : registryAnomalies > 0 ? 'atencao' : 'ok',
        detail: `${incompleteClients} incompletos · ${invalidTaxIds} CPF inválido · ${dupDocs + dupPhones} duplicados`,
        targetTab: 'clients',
        targetLabel: 'Corrigir Clientes',
      },
      {
        id: 'margem',
        label: 'Precificação & Margem',
        count: belowCostSkus + missingCostSkus,
        severity: belowCostSkus > 0 ? 'critico' : missingCostSkus > 0 ? 'atencao' : 'ok',
        detail: `${belowCostSkus} abaixo/igual custo · ${missingCostSkus} sem custo`,
        targetTab: 'pricing',
        targetLabel: 'Revisar Preços',
      },
      {
        id: 'estoque',
        label: 'Ruptura & Estoque Mínimo',
        count: stockoutSkus + lowStockSkus,
        severity: stockoutSkus > 0 ? 'critico' : lowStockSkus > 0 ? 'atencao' : 'ok',
        detail: `${stockoutSkus} zerado(s) · ${lowStockSkus} abaixo do mínimo`,
        targetTab: 'stock',
        targetLabel: 'Abrir Estoque',
      },
      {
        id: 'cobranca',
        label: 'Régua Crítica (30–45d)',
        count: alerts30to45.length,
        severity: alerts30to45.length > 0 ? 'critico' : 'ok',
        detail: `${alerts30to45.length} parcela(s) na janela crítica · atraso total ${formatCurrencyBRL(overdueAmount)}`,
        targetTab: 'alerts',
        targetLabel: 'Cobrar Agora',
      },
      {
        id: 'consignado',
        label: 'Consignados Vencidos',
        count: overdueConsignments,
        severity: overdueConsignments > 0 ? 'atencao' : 'ok',
        detail: `${overdueConsignments} malinha(s)/consignado(s) com prazo vencido`,
        targetTab: 'consignments',
        targetLabel: 'Ver Consignados',
      },
    ];

    const yearComparison = computeMultiYearComparisonTable({
      notes,
      installments,
      transactions,
      appointments,
      consignments,
    });

    return {
      findings,
      invalidTaxIds,
      incompleteClients,
      dupDocs,
      dupPhones,
      belowCostSkus,
      missingCostSkus,
      stockoutSkus,
      lowStockSkus,
      overdueConsignments,
      overdueInstallmentsCount: overdueInstallments.length,
      overdueAmount,
      yearComparison,
    };
  }, [
    alerts30to45.length,
    appointments,
    clients,
    consignments,
    installments,
    notes,
    products,
    transactions,
  ]);

  if (!open) return null;

  const buildPayloadContext = () => ({
    clients: {
      total: clients.length,
      invalidTaxIds: diagnostics.invalidTaxIds,
      incompleteClients: diagnostics.incompleteClients,
      duplicateTaxIds: diagnostics.dupDocs,
      duplicatePhones: diagnostics.dupPhones,
    },
    inventory: {
      skus: products.length,
      belowCost: diagnostics.belowCostSkus,
      missingCost: diagnostics.missingCostSkus,
      outOfStock: diagnostics.stockoutSkus,
      lowStock: diagnostics.lowStockSkus,
    },
    credit: {
      overdueInstallments: diagnostics.overdueInstallmentsCount,
      overdueAmount: diagnostics.overdueAmount,
      alerts30to45Count: alerts30to45.length,
      openPromissoryNotesAmount: metrics.totalOpenFromNotes,
      delinquencyRatePct: metrics.defaultRatePct,
      overdueConsignments: diagnostics.overdueConsignments,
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
  });

  const canOpenTab = (tab: string): boolean => {
    if (!TAB_SET.has(tab)) return false;
    if (!activeRole) return true;
    return isTabAllowedForRole(tab as ActiveTab, activeRole);
  };

  const buildLocalCopilotFallback = (promptText: string, reasonNote: string): CopilotResponse => {
    const struct = computeStructuralFinanceSummary(
      structuralSettings ?? DEFAULT_STRUCTURAL_SETTINGS,
      176,
      1
    );
    const lowerQ = promptText.toLowerCase();
    let suggestedTab: ActiveTab = 'overview';
    if (lowerQ.includes('preço') || lowerQ.includes('margem') || lowerQ.includes('markup')) {
      suggestedTab = canOpenTab('pricing') ? 'pricing' : 'stock';
    } else if (lowerQ.includes('estoque') || lowerQ.includes('peça') || lowerQ.includes('reposição')) {
      suggestedTab = 'stock';
    } else if (lowerQ.includes('cobr') || lowerQ.includes('inadimpl') || lowerQ.includes('atras') || lowerQ.includes('30')) {
      suggestedTab = 'alerts';
    } else if (lowerQ.includes('custo') || lowerQ.includes('aluguel') || lowerQ.includes('imposto') || lowerQ.includes('meta')) {
      suggestedTab = canOpenTab('structural_settings') ? 'structural_settings' : canOpenTab('accounts') ? 'accounts' : 'overview';
    } else if (diagnostics.overdueInstallmentsCount > 0) {
      suggestedTab = 'alerts';
    } else if (diagnostics.belowCostSkus > 0 || diagnostics.stockoutSkus > 0) {
      suggestedTab = 'stock';
    }

    const actionPlan: string[] = [];
    if (diagnostics.overdueAmount > 0) {
      actionPlan.push(
        `Acionar cobrança imediata de ${diagnostics.overdueInstallmentsCount} parcela(s) vencida(s) (${formatCurrencyBRL(diagnostics.overdueAmount)}), priorizando as ${alerts30to45.length} na janela crítica de 30–45 dias.`
      );
    }
    if (diagnostics.belowCostSkus > 0 || diagnostics.missingCostSkus > 0) {
      actionPlan.push(
        `Revisar ${diagnostics.belowCostSkus} SKU(s) vendidos abaixo/igual ao custo e preencher custo de ${diagnostics.missingCostSkus} peça(s) para proteger a margem real.`
      );
    }
    if (diagnostics.stockoutSkus > 0 || diagnostics.lowStockSkus > 0) {
      actionPlan.push(
        `Repor ${diagnostics.stockoutSkus} SKU(s) zerados e acompanhar ${diagnostics.lowStockSkus} item(ns) abaixo do mínimo na aba de Controle de Estoque.`
      );
    }
    if (diagnostics.overdueConsignments > 0) {
      actionPlan.push(
        `Confirmar retorno ou fechamento de ${diagnostics.overdueConsignments} consignado(s)/malinha(s) com prazo vencido.`
      );
    }
    if (actionPlan.length === 0) {
      actionPlan.push(
        `Operação equilibrada: foque em elevar o faturamento em direção à meta ideal estrutural de ${formatCurrencyBRL(struct.suggestedIdealGoalBRL)}/mês.`
      );
    }

    const risksAndAlerts: string[] = [];
    if (metrics.defaultRatePct > 8) {
      risksAndAlerts.push(`Inadimplência em ${formatPercent(metrics.defaultRatePct)} — acima do nível saudável de varejo moda.`);
    }
    if (!struct.isHealthyStructure) {
      risksAndAlerts.push(
        `Estrutura de deduções variáveis (${formatPercent(struct.totalVariableDeductionsPercent)}) + CMV deixa margem de contribuição apertada (${formatPercent(struct.contributionMarginPercent)}).`
      );
    }
    if (diagnostics.invalidTaxIds > 0 || diagnostics.dupDocs > 0) {
      risksAndAlerts.push(
        `${diagnostics.invalidTaxIds} CPF/CNPJ inválido(s) e ${diagnostics.dupDocs} documento(s) duplicado(s) na base.`
      );
    }

    const opportunities: string[] = [
      `Ponto de equilíbrio estrutural estimado: ${formatCurrencyBRL(struct.breakEvenRevenueBRL)}/mês (custos fixos ${formatCurrencyBRL(struct.totalFixedMonthlyBRL)}/mês · ${formatCurrencyBRL(struct.fixedCostPerBusinessDayBRL)}/dia útil).`,
      `Markup mínimo sugerido pela estrutura atual: ${struct.effectiveMarkupNeeded > 0 ? struct.effectiveMarkupNeeded.toFixed(2) + 'x' : 'revisar taxas/CMV'}.`,
      `Taxa de recuperação do crediário atual: ${formatPercent(metrics.recoveryRatePct)}.`,
    ];

    return {
      headline: 'Análise Executiva Local (Determinística)',
      answer: `${reasonNote}\n\nCom base nos dados reais carregados para ${businessName}: receita recebida de ${formatCurrencyBRL(metrics.totalRevenuePaid)}, resultado líquido de ${formatCurrencyBRL(metrics.netResultPaid)} (${formatPercent(metrics.netMarginPct)}), ${clients.length} cliente(s) e ${products.length} SKU(s) ativos.`,
      actionPlan,
      risksAndAlerts,
      opportunities,
      suggestedTab: canOpenTab(suggestedTab) ? suggestedTab : 'overview',
      model: 'Motor Analítico Local',
      isLocalFallback: true,
    };
  };

  const buildLocalAuditFallback = (reasonNote: string): AuditInsightsResponse => {
    const struct = computeStructuralFinanceSummary(
      structuralSettings ?? DEFAULT_STRUCTURAL_SETTINGS,
      176,
      1
    );
    const totalIssues = diagnostics.findings.reduce((sum, f) => sum + f.count, 0);
    return {
      executiveDiagnosis: `${reasonNote} Diagnóstico local de ${businessName}: ${totalIssues} pendência(s) operacional(is) detectada(s). Receita recebida: ${formatCurrencyBRL(metrics.totalRevenuePaid)} | Atraso em aberto: ${formatCurrencyBRL(diagnostics.overdueAmount)} | Ponto de equilíbrio estrutural: ${formatCurrencyBRL(struct.breakEvenRevenueBRL)}/mês.`,
      registryQualityVerdict:
        diagnostics.invalidTaxIds + diagnostics.dupDocs + diagnostics.incompleteClients > 0
          ? `Base de clientes com ${diagnostics.incompleteClients} cadastro(s) incompleto(s), ${diagnostics.invalidTaxIds} documento(s) inválido(s) e ${diagnostics.dupDocs + diagnostics.dupPhones} duplicidade(s).`
          : 'Qualidade cadastral de clientes regular (sem inconsistências críticas detectadas).',
      priorityFixes: diagnostics.findings
        .filter((f) => f.count > 0)
        .map((f) => `${f.label}: ${f.count} pendência(s) — ${f.detail}.`),
      pricingAndStockActions: [
        `${diagnostics.belowCostSkus} SKU(s) com preço abaixo ou igual ao custo; ${diagnostics.missingCostSkus} sem custo cadastrado.`,
        `${diagnostics.stockoutSkus} SKU(s) zerados e ${diagnostics.lowStockSkus} abaixo do estoque mínimo.`,
        `Meta ideal sugerida pelos custos estruturais: ${formatCurrencyBRL(struct.suggestedIdealGoalBRL)}/mês (contribuição ${formatPercent(struct.contributionMarginPercent)}).`,
      ],
      delinquencyAndCreditActions: [
        `${diagnostics.overdueInstallmentsCount} parcela(s) vencida(s) totalizando ${formatCurrencyBRL(diagnostics.overdueAmount)} (${alerts30to45.length} na janela crítica 30–45d).`,
        `${diagnostics.overdueConsignments} consignado(s) com prazo vencido para cobrança ou recolhimento.`,
        `Inadimplência atual: ${formatPercent(metrics.defaultRatePct)} | Recuperação: ${formatPercent(metrics.recoveryRatePct)}.`,
      ],
      yoyGrowthRecommendations: [
        `Reduzir custos variáveis totais (${formatPercent(struct.totalVariableDeductionsPercent)}) negociando taxas de cartão e prazos.`,
        `Usar o simulador na aba Custos Estruturais & Metas para calibrar metas por vendedora.`,
      ],
      model: 'Motor Analítico Local',
      isLocalFallback: true,
    };
  };

  const handleAskCopilot = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPrompt = question.trim();
    if (!cleanPrompt) {
      setError('Escreva uma dúvida ou instrução para consultar o copiloto.');
      return;
    }
    setLoadingMode('copilot');
    setError(null);
    try {
      const token = await getActiveApiAuthToken();
      if (!token) {
        setCopilotAnswer(
          buildLocalCopilotFallback(
            cleanPrompt,
            'Modo offline/local ativo (sem token de nuvem para IA externa). Exibindo diagnóstico determinístico com os dados reais da loja.'
          )
        );
        return;
      }
      const ctx = buildPayloadContext();
      const res = await fetch('/api/ai/boutique-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question: cleanPrompt,
          activeTab,
          businessName,
          summaryContext: ctx,
          enterpriseKpis: {
            customerCount: clients.length,
            skuCount: products.length,
            totalOpenNotesBRL: metrics.totalOpenFromNotes,
            overdueBalanceBRL: diagnostics.overdueAmount,
            netMarginPct: metrics.netMarginPct,
            breakEvenBRL: metrics.breakEvenPoint,
          },
          yoySummary: {
            recentYears: diagnostics.yearComparison.slice(0, 4),
          },
          auditIssues: diagnostics.findings
            .filter((f) => f.count > 0)
            .map((f) => ({ category: f.label, affectedCount: f.count, detail: f.detail })),
        }),
      });
      const data = (await res.json()) as Partial<CopilotResponse> & { error?: string; code?: string };
      if (!res.ok) {
        if (res.status === 503 || res.status === 401 || res.status === 404) {
          setCopilotAnswer(
            buildLocalCopilotFallback(
              cleanPrompt,
              'IA remota indisponível neste ambiente — exibindo diagnóstico determinístico local calculado sobre os dados reais da boutique.'
            )
          );
          return;
        }
        throw new Error(data.error || `Falha na consulta ao copiloto (HTTP ${res.status}).`);
      }
      setCopilotAnswer({
        headline: data.headline || 'Diagnóstico Executivo',
        answer: data.answer || '',
        actionPlan: Array.isArray(data.actionPlan) ? data.actionPlan : [],
        risksAndAlerts: Array.isArray(data.risksAndAlerts) ? data.risksAndAlerts : [],
        opportunities: Array.isArray(data.opportunities) ? data.opportunities : [],
        suggestedTab: data.suggestedTab && canOpenTab(data.suggestedTab) ? data.suggestedTab : '',
        model: data.model,
        isLocalFallback: false,
      });
    } catch {
      setCopilotAnswer(
        buildLocalCopilotFallback(
          cleanPrompt,
          'Sem conexão com o serviço externo de IA — exibindo análise determinística local baseada nos indicadores reais carregados.'
        )
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleRunFullAudit = async () => {
    setLoadingMode('audit');
    setError(null);
    try {
      const token = await getActiveApiAuthToken();
      if (!token) {
        setAuditAnswer(
          buildLocalAuditFallback(
            'Modo offline/local ativo (sem sessão de nuvem para IA externa).'
          )
        );
        return;
      }
      const ctx = buildPayloadContext();
      const res = await fetch('/api/ai/audit-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessName,
          completenessStats: ctx.clients,
          pricingStats: ctx.inventory,
          creditAndConsignmentStats: ctx.credit,
          enterpriseKpis: ctx.finance,
          yoySummary: diagnostics.yearComparison.slice(0, 4),
          auditIssues: diagnostics.findings.map((f) => ({
            category: f.label,
            affectedCount: f.count,
            severity: f.severity,
            detail: f.detail,
          })),
        }),
      });
      const data = (await res.json()) as Partial<AuditInsightsResponse> & { error?: string };
      if (!res.ok) {
        if (res.status === 503 || res.status === 401 || res.status === 404) {
          setAuditAnswer(
            buildLocalAuditFallback(
              'IA remota indisponível neste ambiente — parecer determinístico local:'
            )
          );
          return;
        }
        throw new Error(data.error || `Falha na auditoria IA (HTTP ${res.status}).`);
      }
      setAuditAnswer({
        executiveDiagnosis: data.executiveDiagnosis || '',
        registryQualityVerdict: data.registryQualityVerdict || '',
        priorityFixes: Array.isArray(data.priorityFixes) ? data.priorityFixes : [],
        pricingAndStockActions: Array.isArray(data.pricingAndStockActions) ? data.pricingAndStockActions : [],
        delinquencyAndCreditActions: Array.isArray(data.delinquencyAndCreditActions)
          ? data.delinquencyAndCreditActions
          : [],
        yoyGrowthRecommendations: Array.isArray(data.yoyGrowthRecommendations)
          ? data.yoyGrowthRecommendations
          : [],
        model: data.model,
        isLocalFallback: false,
      });
    } catch {
      setAuditAnswer(
        buildLocalAuditFallback(
          'Sem conexão com o serviço externo de IA — parecer determinístico local:'
        )
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const navigateAndClose = (tab: ActiveTab) => {
    if (!canOpenTab(tab)) return;
    onNavigateTab(tab);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-xl bg-[#111114] border-l border-zinc-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-white">
                Copiloto &amp; Auditoria IA da Boutique
              </h2>
              <p className="text-[11px] text-zinc-400">
                Verificação imediata de cadastros, margens, estoque e crediário
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Fechar copiloto"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Deterministic Sanity Checks */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Auditoria Instantânea da Operação
              </p>
              <button
                type="button"
                onClick={() => void handleRunFullAudit()}
                disabled={loadingMode !== null}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {loadingMode === 'audit' ? (
                  <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                {loadingMode === 'audit' ? 'Auditando...' : 'Auditoria IA Profunda'}
              </button>
            </div>

            <div className="space-y-2">
              {diagnostics.findings.map((finding) => (
                <div
                  key={finding.id}
                  className="rounded-xl border border-zinc-800 bg-[#18181B] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {finding.severity === 'critico' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      ) : finding.severity === 'atencao' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-white truncate">
                        {finding.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded font-mono tabular-nums ${
                          finding.severity === 'critico'
                            ? 'bg-red-950 text-red-300 border border-red-700/50'
                            : finding.severity === 'atencao'
                              ? 'bg-amber-950 text-amber-300 border border-amber-700/50'
                              : 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                        }`}
                      >
                        {finding.severity === 'ok' ? 'OK' : `${finding.count} pend.`}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{finding.detail}</p>
                  </div>
                  {canOpenTab(finding.targetTab) && (
                    <button
                      type="button"
                      onClick={() => navigateAndClose(finding.targetTab)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#111114] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {finding.targetLabel}
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Ask Copilot Form */}
          <form onSubmit={handleAskCopilot} className="space-y-3 border-t border-zinc-800 pt-4">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((preset, idx) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuestion(preset)}
                  className="px-2.5 py-1 text-[11px] font-medium bg-[#18181B] border border-zinc-800 hover:border-amber-500/40 text-zinc-300 rounded-lg text-left"
                >
                  Sugestão {idx + 1}
                </button>
              ))}
            </div>

            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={3}
              maxLength={1600}
              placeholder="Pergunte sobre faturamento, clientes, estoque ou próximos passos..."
              className="w-full rounded-xl border border-zinc-700 bg-[#09090B] px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-zinc-500 tabular-nums">
                Receita {formatCurrencyBRL(metrics.totalRevenuePaid)} · Margem{' '}
                {formatPercent(metrics.netMarginPct)}
              </span>
              <button
                type="submit"
                disabled={loadingMode !== null || !question.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {loadingMode === 'copilot' ? (
                  <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {loadingMode === 'copilot' ? 'Analisando...' : 'Consultar IA'}
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-800 bg-red-950/40 p-3 text-xs text-red-200 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {copilotAnswer && (
            <div className="rounded-xl border border-amber-500/30 bg-[#18181B] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-white">
                    {copilotAnswer.headline}
                  </h3>
                  {copilotAnswer.isLocalFallback && (
                    <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300">
                      Diagnóstico Local · Dados Reais
                    </span>
                  )}
                </div>
                {copilotAnswer.suggestedTab && canOpenTab(copilotAnswer.suggestedTab) && (
                  <button
                    type="button"
                    onClick={() => navigateAndClose(copilotAnswer.suggestedTab as ActiveTab)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-amber-500 text-black rounded-lg whitespace-nowrap shrink-0"
                  >
                    Ir para aba sugerida
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                {copilotAnswer.answer}
              </p>
              {copilotAnswer.actionPlan.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Plano de Ação Prioritário
                  </p>
                  <ol className="mt-1.5 list-decimal pl-4 space-y-1 text-xs text-zinc-300">
                    {copilotAnswer.actionPlan.map((step, i) => (
                      <li key={`${i}-${step}`}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
              {copilotAnswer.risksAndAlerts.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-red-300">
                    Riscos Identificados
                  </p>
                  <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-zinc-300">
                    {copilotAnswer.risksAndAlerts.map((item, i) => (
                      <li key={`${i}-${item}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {copilotAnswer.opportunities.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Oportunidades
                  </p>
                  <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-zinc-300">
                    {copilotAnswer.opportunities.map((item, i) => (
                      <li key={`${i}-${item}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {auditAnswer && (
            <div className="rounded-xl border border-zinc-700 bg-[#18181B] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-amber-300">
                  Parecer de Auditoria Completa
                </h3>
                {auditAnswer.isLocalFallback && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-amber-300">
                    Local
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed">{auditAnswer.executiveDiagnosis}</p>
              <p className="text-xs text-zinc-400">{auditAnswer.registryQualityVerdict}</p>
              {auditAnswer.priorityFixes.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-red-300">
                    Correções Prioritárias
                  </p>
                  <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-zinc-300">
                    {auditAnswer.priorityFixes.map((x, idx) => (
                      <li key={`${idx}-${x}`}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {auditAnswer.pricingAndStockActions.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Precificação &amp; Estoque
                  </p>
                  <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-zinc-300">
                    {auditAnswer.pricingAndStockActions.map((x, idx) => (
                      <li key={`${idx}-${x}`}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {auditAnswer.delinquencyAndCreditActions.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Crediário &amp; Consignados
                  </p>
                  <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-zinc-300">
                    {auditAnswer.delinquencyAndCreditActions.map((x, idx) => (
                      <li key={`${idx}-${x}`}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
