import {
  BoutiqueAppointment,
  BoutiqueClient,
  ClientScoreFactor,
  ClientScoreSummary,
  ClientScoreTier,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import { formatCurrencyBRL } from './financeEngine';

export const SCORE_TIER_META: Record<
  ClientScoreTier,
  {
    label: string;
    badgeClass: string;
    textClass: string;
    barClass: string;
    limitNote: string;
  }
> = {
  diamante_vip: {
    label: 'Diamante VIP',
    badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-400/50',
    textClass: 'text-amber-300',
    barClass: 'bg-amber-400',
    limitNote: 'Crédito prioritário e malinha VIP liberada',
  },
  ouro_fiel: {
    label: 'Ouro Fiel',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40',
    textClass: 'text-emerald-400',
    barClass: 'bg-emerald-500',
    limitNote: 'Excelente histórico com a boutique',
  },
  prata_regular: {
    label: 'Prata Regular',
    badgeClass: 'bg-zinc-700/40 text-zinc-200 border border-zinc-600',
    textClass: 'text-zinc-200',
    barClass: 'bg-zinc-400',
    limitNote: 'Crediário padrão ativo dentro do limite',
  },
  atencao_restrito: {
    label: 'Atenção / Restrito',
    badgeClass: 'bg-amber-950/60 text-amber-300 border border-amber-600/50',
    textClass: 'text-amber-400',
    barClass: 'bg-amber-500',
    limitNote: 'Reduzir exposição até regularizar parcelas',
  },
  risco_critico: {
    label: 'Risco Crítico',
    badgeClass: 'bg-red-950/70 text-red-300 border border-red-700/60',
    textClass: 'text-red-400',
    barClass: 'bg-red-600',
    limitNote: 'Somente vendas à vista / cartão até quitação',
  },
};

function resolveScoreTier(score: number): ClientScoreTier {
  if (score >= 850) return 'diamante_vip';
  if (score >= 700) return 'ouro_fiel';
  if (score >= 520) return 'prata_regular';
  if (score >= 350) return 'atencao_restrito';
  return 'risco_critico';
}

export function computeClientScore(params: {
  clientName: string;
  client?: BoutiqueClient;
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
}): ClientScoreSummary {
  const key = params.clientName.trim().toLowerCase();
  const client = params.client;
  const activeNotes = params.notes.filter(
    (n) => n.clientName.trim().toLowerCase() === key && n.status !== 'cancelada'
  );
  const clientInsts = params.installments.filter(
    (i) => i.clientName.trim().toLowerCase() === key && i.noteStatus !== 'cancelada'
  );
  const clientApts = params.appointments.filter(
    (a) =>
      (client && a.clientId === client.id) ||
      a.clientName.trim().toLowerCase() === key
  );

  const lifetimePurchasedBRL = Number(
    activeNotes.reduce((s, n) => s + (Number(n.totalAmount) || 0), 0).toFixed(2)
  );
  const totalPaid = clientInsts.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
  const totalInstallmentAmount = clientInsts.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const openBalanceBRL = Number(
    clientInsts.reduce((s, i) => s + Math.max(0, i.remainingAmount), 0).toFixed(2)
  );
  const overdueInsts = clientInsts.filter((i) => i.daysOverdue > 0 && i.remainingAmount > 0);
  const overdueBalanceBRL = Number(
    overdueInsts.reduce((s, i) => s + i.updatedAmountDue, 0).toFixed(2)
  );
  const maxDaysOverdue = overdueInsts.reduce((m, i) => Math.max(m, i.daysOverdue), 0);
  const punctualityPct =
    totalInstallmentAmount > 0
      ? Math.min(100, Math.round((totalPaid / totalInstallmentAmount) * 100))
      : client?.status === 'inadimplente'
        ? 45
        : 100;

  let score = 600;
  const factors: ClientScoreFactor[] = [];

  // 1. Pontualidade e quitação de crediário
  if (clientInsts.length > 0) {
    const recoveryRatio = totalInstallmentAmount > 0 ? totalPaid / totalInstallmentAmount : 1;
    if (overdueInsts.length === 0) {
      const bonus = Math.round(80 + recoveryRatio * 100);
      score += bonus;
      factors.push({
        label: 'Pontualidade no Crediário',
        impact: bonus,
        detail: `${punctualityPct}% quitado sem parcelas vencidas.`,
      });
    } else {
      const recoveredBonus = Math.round(recoveryRatio * 60);
      if (recoveredBonus > 0) {
        score += recoveredBonus;
      }
      const overduePenalty =
        maxDaysOverdue > 45
          ? -260
          : maxDaysOverdue >= 30
            ? -175
            : -80;
      const severityExtra = overdueBalanceBRL >= 1500 ? -45 : overdueBalanceBRL >= 500 ? -20 : 0;
      const totalPenalty = overduePenalty + severityExtra;
      score += totalPenalty;
      factors.push({
        label: 'Atraso em Parcelas',
        impact: totalPenalty,
        detail: `${overdueInsts.length} parcela(s) vencida(s), pico de ${maxDaysOverdue} dias (${formatCurrencyBRL(overdueBalanceBRL)}).`,
      });
    }
  } else if (client?.status === 'inadimplente') {
    score -= 180;
    factors.push({
      label: 'Status Cadastral em Atraso',
      impact: -180,
      detail: 'Ficha marcada com restrição de inadimplência.',
    });
  } else {
    score += 40;
    factors.push({
      label: 'Histórico Limpo',
      impact: 40,
      detail: 'Sem restrições ou parcelas vencidas na boutique.',
    });
  }

  // 2. Volume de relacionamento & compras
  if (lifetimePurchasedBRL >= 5000) {
    score += 120;
    factors.push({
      label: 'Alto Volume de Compras',
      impact: 120,
      detail: `Volume acumulado de ${formatCurrencyBRL(lifetimePurchasedBRL)}.`,
    });
  } else if (lifetimePurchasedBRL >= 2000) {
    score += 80;
    factors.push({
      label: 'Relacionamento Recorrente',
      impact: 80,
      detail: `Volume acumulado de ${formatCurrencyBRL(lifetimePurchasedBRL)}.`,
    });
  } else if (lifetimePurchasedBRL >= 500) {
    score += 35;
    factors.push({
      label: 'Carteira Ativa',
      impact: 35,
      detail: `${activeNotes.length} nota(s) emitida(s) totalizando ${formatCurrencyBRL(lifetimePurchasedBRL)}.`,
    });
  }

  // 3. Assiduidade em atendimentos agendados
  const completedApts = clientApts.filter((a) => a.status === 'concluido').length;
  const noShowApts = clientApts.filter((a) => a.status === 'faltou').length;
  if (completedApts > 0) {
    const bonus = Math.min(50, completedApts * 18);
    score += bonus;
    factors.push({
      label: 'Presença & Conversão',
      impact: bonus,
      detail: `${completedApts} atendimento(s) concluído(s) na loja.`,
    });
  }
  if (noShowApts > 0) {
    const pen = Math.max(-150, noShowApts * -55);
    score += pen;
    factors.push({
      label: 'Faltas em Agendamentos',
      impact: pen,
      detail: `${noShowApts} ausência(s) registrada(s) sem comparecimento.`,
    });
  }

  // 4. Perfil VIP, completude e uso de limite
  if (client?.status === 'vip') {
    score += 55;
    factors.push({
      label: 'Cliente VIP Boutique',
      impact: 55,
      detail: 'Categoria VIP ativa no cadastro.',
    });
  } else if (client?.status === 'inativo') {
    score -= 40;
    factors.push({
      label: 'Cadastro Inativo',
      impact: -40,
      detail: 'Cliente marcada como inativa.',
    });
  }

  if (client) {
    const hasCore = Boolean(client.cpfCnpj.trim() && client.whatsapp.trim());
    const hasMeasures = Boolean(
      client.measurements.trim() || (client.measurementHistory && client.measurementHistory.length > 0)
    );
    if (hasCore && hasMeasures) {
      score += 30;
      factors.push({
        label: 'Ficha 360° Completa',
        impact: 30,
        detail: 'CPF, WhatsApp e medidas corporais registrados.',
      });
    }
    const creditLimit = Math.max(0, Number(client.creditLimit) || 0);
    if (creditLimit > 0 && openBalanceBRL > creditLimit) {
      score -= 95;
      factors.push({
        label: 'Limite Excedido',
        impact: -95,
        detail: `Saldo aberto (${formatCurrencyBRL(openBalanceBRL)}) acima do limite (${formatCurrencyBRL(creditLimit)}).`,
      });
    }
  }

  const clampedScore = Math.max(0, Math.min(1000, Math.round(score)));
  const tier = resolveScoreTier(clampedScore);
  const currentLimit = Math.max(0, Number(client?.creditLimit) || 2500);
  const recommendedLimitBRL =
    tier === 'diamante_vip'
      ? Math.round(Math.max(currentLimit, 6000, lifetimePurchasedBRL * 1.5))
      : tier === 'ouro_fiel'
        ? Math.round(Math.max(currentLimit, 4000, lifetimePurchasedBRL * 1.25))
        : tier === 'prata_regular'
          ? Math.round(Math.max(currentLimit, 2500))
          : tier === 'atencao_restrito'
            ? Math.round(Math.min(currentLimit, 1200))
            : 0;

  return {
    clientId: client?.id,
    clientName: client?.name || params.clientName,
    score: clampedScore,
    tier,
    tierLabel: SCORE_TIER_META[tier].label,
    recommendedLimitBRL,
    punctualityPct,
    lifetimePurchasedBRL,
    openBalanceBRL,
    overdueBalanceBRL,
    maxDaysOverdue,
    factors,
  };
}

export function computeAllClientScores(params: {
  clients: BoutiqueClient[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
}): {
  byNameMap: Map<string, ClientScoreSummary>;
  rankedList: ClientScoreSummary[];
  averageScore: number;
} {
  const namesMap = new Map<string, { name: string; client?: BoutiqueClient }>();
  params.clients.forEach((c) => {
    const key = c.name.trim().toLowerCase();
    if (key) namesMap.set(key, { name: c.name, client: c });
  });
  params.notes.forEach((n) => {
    const key = n.clientName.trim().toLowerCase();
    if (key && !namesMap.has(key)) namesMap.set(key, { name: n.clientName });
  });

  const byNameMap = new Map<string, ClientScoreSummary>();
  const rankedList: ClientScoreSummary[] = [];

  namesMap.forEach(({ name, client }, key) => {
    const summary = computeClientScore({
      clientName: name,
      client,
      notes: params.notes,
      installments: params.installments,
      appointments: params.appointments,
    });
    byNameMap.set(key, summary);
    rankedList.push(summary);
  });

  rankedList.sort((a, b) => b.score - a.score);
  const averageScore =
    rankedList.length > 0
      ? Math.round(rankedList.reduce((acc, s) => acc + s.score, 0) / rankedList.length)
      : 0;

  return { byNameMap, rankedList, averageScore };
}
