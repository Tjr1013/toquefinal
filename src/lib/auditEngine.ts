import {
  ActiveTab,
  AuditLogEntry,
  AuthorizedSellerAccount,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  BoutiqueSeller,
  FinancialAccount,
  FinancialTransaction,
  InstallmentComputed,
  MAX_BOUTIQUE_SELLERS,
  PromissoryNote,
  UserProfile,
} from '../types/finance';
import {
  BoutiqueVaultCounts,
  computeBoutiqueFingerprint,
  listBoutiqueCheckpoints,
  sha256Hex,
} from './backupVault';
import { todayISO } from './financeEngine';
import { evaluateAuditReviewStatus } from './rbac';

export interface SecurityAuditIssue {
  id: string;
  severity: 'critico' | 'alerta' | 'info';
  domain: 'acesso' | 'backup' | 'crediario' | 'estoque' | 'governanca' | 'agenda';
  title: string;
  description: string;
  recommendation: string;
  targetTab: ActiveTab;
}

export interface BoutiqueSecurityDiagnostic {
  healthScorePct: number;
  issues: SecurityAuditIssue[];
  fingerprintSha256: string;
  generatedAt: string;
  metrics: {
    totalClients: number;
    totalProducts: number;
    totalNotes: number;
    overdueCriticalCount: number;
    belowCostProductsCount: number;
    stockoutCount: number;
    sellerCount: number;
    approvedSellerAccountsCount: number;
    maxSellers: number;
    blockedLoginsCount: number;
    unconfirmedAppointmentsCount: number;
    checkpointAgeDays: number | null;
    pinEnabled: boolean;
  };
}

export interface AuditChainInput {
  timestamp?: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  previousHash?: string;
}

export interface ImmutableAuditRecord {
  timestamp: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  prevHash: string;
  hash: string;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  chainHeadHash: string;
  brokenAtIndex: number | null;
  reason?: string;
}

/**
 * Serialização JSON canônica com ordenação determinística de chaves para garantir
 * hashes SHA-256 reproduzíveis independentemente da ordem de inserção das propriedades.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
}

export async function buildImmutableAuditRecord(input: AuditChainInput): Promise<ImmutableAuditRecord> {
  const payload = {
    timestamp: input.timestamp || new Date().toISOString(),
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    before: input.before ?? null,
    after: input.after ?? null,
    prevHash: input.previousHash || 'GENESIS',
  };
  const hash = await sha256Hex(canonicalizeJson(payload));
  return { ...payload, hash };
}

export async function verifyAuditChainIntegrity(
  records: ImmutableAuditRecord[]
): Promise<AuditChainVerificationResult> {
  if (!Array.isArray(records) || records.length === 0) {
    return { valid: true, checkedCount: 0, chainHeadHash: 'GENESIS', brokenAtIndex: null };
  }
  let expectedPrev = 'GENESIS';
  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (rec.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i,
        chainHeadHash: expectedPrev,
        brokenAtIndex: i,
        reason: `Quebra de encadeamento prevHash no registro #${i + 1}.`,
      };
    }
    const { hash: storedHash, ...body } = rec;
    const recomputed = await sha256Hex(canonicalizeJson(body));
    if (recomputed !== storedHash) {
      return {
        valid: false,
        checkedCount: i,
        chainHeadHash: expectedPrev,
        brokenAtIndex: i,
        reason: `Hash SHA-256 divergente no registro #${i + 1} (possível adulteração).`,
      };
    }
    expectedPrev = storedHash;
  }
  return {
    valid: true,
    checkedCount: records.length,
    chainHeadHash: expectedPrev,
    brokenAtIndex: null,
  };
}

export async function buildAuditChainFromLogs(
  logs: AuditLogEntry[]
): Promise<{ chain: ImmutableAuditRecord[]; verification: AuditChainVerificationResult }> {
  // Ordered oldest → newest so GENESIS anchors the history
  const ordered = [...logs].slice(0, 250).reverse();
  const chain: ImmutableAuditRecord[] = [];
  let prevHash = 'GENESIS';
  for (const entry of ordered) {
    const rec = await buildImmutableAuditRecord({
      timestamp: entry.occurredAt || '',
      actorId: entry.actorUid || entry.actorEmail || 'system',
      actorEmail: entry.actorEmail || entry.actorName || 'sistema@toquefinal',
      action: entry.action,
      targetType: entry.entity,
      targetId: entry.targetLabel || entry.id,
      after: { status: entry.status, actionType: entry.actionType || '', summary: entry.summary },
      previousHash: prevHash,
    });
    prevHash = rec.hash;
    chain.push(rec);
  }
  const verification = await verifyAuditChainIntegrity(chain);
  return { chain, verification };
}

export async function computeAuditEntriesDigest(
  logs: AuditLogEntry[],
  contextLabel: string
): Promise<string> {
  const payload = {
    contextLabel,
    count: logs.length,
    entries: logs.slice(0, 200).map((l) => ({
      id: l.id,
      occurredAt: l.occurredAt,
      actorEmail: l.actorEmail || l.actorName,
      action: l.action,
      actionType: l.actionType || '',
      entity: l.entity,
      status: l.status,
    })),
  };
  return sha256Hex(canonicalizeJson(payload));
}

export async function runBoutiqueSecurityDiagnostic(params: {
  checkpointScopeId: string;
  profile: UserProfile | null;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  sellers: BoutiqueSeller[];
  sellerAccessAccounts: AuthorizedSellerAccount[];
  auditLogs: AuditLogEntry[];
}): Promise<BoutiqueSecurityDiagnostic> {
  const counts: BoutiqueVaultCounts = {
    clients: params.clients.length,
    products: params.products.length,
    notes: params.notes.length,
    installments: params.installments.length,
    accounts: params.accounts.length,
    transactions: params.transactions.length,
    appointments: params.appointments.length,
    consignments: params.consignments.length,
    sellers: params.sellers.length,
  };

  const fingerprintSha256 = await computeBoutiqueFingerprint(counts);
  const checkpoints = listBoutiqueCheckpoints(params.checkpointScopeId);
  const latestCheckpoint = checkpoints[0] || null;
  const nowMs = Date.now();
  const checkpointAgeDays = latestCheckpoint
    ? Math.floor(Math.max(0, nowMs - Date.parse(latestCheckpoint.createdAt)) / 86_400_000)
    : null;

  const pinEnabled = Boolean(params.profile?.pinEnabled);
  const blockedLoginsCount = params.auditLogs.filter((l) => l.status === 'bloqueado').length;
  const overdueCriticalCount = params.installments.filter(
    (i) =>
      i.noteStatus !== 'cancelada' &&
      i.remainingAmount > 0 &&
      (i.agingBucket === 'alerta_30_45' || i.agingBucket === 'critico_45_plus')
  ).length;
  const belowCostProductsCount = params.products.filter(
    (p) => p.costPrice > 0 && p.salePrice <= p.costPrice
  ).length;
  const stockoutCount = params.products.filter((p) => p.stockQty <= 0).length;
  const approvedSellerAccountsCount = params.sellerAccessAccounts.filter(
    (a) => a.status === 'aprovado'
  ).length;
  const pendingSellerAccountsCount = params.sellerAccessAccounts.filter(
    (a) => a.status === 'pendente'
  ).length;

  const today = todayISO();
  const unconfirmedAppointmentsCount = params.appointments.filter(
    (a) => a.status === 'agendado' && a.date <= today
  ).length;

  const reviewEval = evaluateAuditReviewStatus(
    params.auditLogs,
    params.profile?.lastAuditConsultedAt,
    params.profile?.autoBackupReminderDays ?? 7
  );

  const issues: SecurityAuditIssue[] = [];
  let healthScore = 100;

  if (!pinEnabled) {
    healthScore -= 15;
    issues.push({
      id: 'sec-pin-off',
      severity: 'alerta',
      domain: 'acesso',
      title: 'PIN de Bloqueio de Balcão Desativado',
      description:
        'A tela administrativa e a troca de perfil dependem apenas da sessão ativa, sem bloqueio rápido por PIN.',
      recommendation:
        'Configure um PIN alfanumérico de 4 a 16 caracteres na aba de Governança para proteger o caixa.',
      targetTab: 'governance',
    });
  }

  if (checkpointAgeDays === null || checkpointAgeDays > 7) {
    const isCritical = checkpointAgeDays === null || checkpointAgeDays > 14;
    healthScore -= 15;
    issues.push({
      id: 'sec-checkpoint-stale',
      severity: isCritical ? 'critico' : 'alerta',
      domain: 'backup',
      title:
        checkpointAgeDays === null
          ? 'Nenhum Hash Local de Contagens Registrado'
          : `Hash Local de Contagens Desatualizado (${checkpointAgeDays} dias)`,
      description:
        'O registro local calcula um hash apenas das contagens; não valida o conteúdo dos registros nem contém dados recuperáveis.',
      recommendation:
        'Exporte o Cofre JSON/AES-256-GCM, armazene-o em local protegido e valide o arquivo; o hash de contagens não substitui um backup nem um teste de restauração.',
      targetTab: 'governance',
    });
  }

  if (blockedLoginsCount > 0) {
    healthScore -= Math.min(20, blockedLoginsCount * 10);
    issues.push({
      id: 'sec-blocked-attempts',
      severity: 'critico',
      domain: 'acesso',
      title: `${blockedLoginsCount} Tentativa(s) de Acesso Bloqueada(s)`,
      description:
        'Foram detectados logins negados por credencial inválida, senha incorreta ou falta de liberação pela Conta Mestre.',
      recommendation:
        'Revise os e-mails e horários na Trilha Global de Auditoria abaixo e confirme se a equipe está autorizada.',
      targetTab: 'governance',
    });
  }

  if (reviewEval.isOverdue) {
    healthScore -= 10;
    issues.push({
      id: 'sec-audit-review-overdue',
      severity: 'alerta',
      domain: 'governanca',
      title: 'Revisão Periódica da Auditoria Pendente',
      description:
        reviewEval.daysSinceReview === null
          ? 'A Conta Mestre ainda não registrou uma confirmação formal de leitura dos logs.'
          : `Última confirmação de auditoria ocorreu há ${reviewEval.daysSinceReview} dias (${reviewEval.pendingReviewCount} evento(s) novo(s)).`,
      recommendation: 'Inspecione os movimentos recentes e clique em "Marcar Auditoria Revisada".',
      targetTab: 'governance',
    });
  }

  if (belowCostProductsCount > 0) {
    healthScore -= 15;
    issues.push({
      id: 'sec-below-cost',
      severity: 'critico',
      domain: 'estoque',
      title: `${belowCostProductsCount} Peça(s) com Preço de Venda Abaixo ou Igual ao Custo`,
      description:
        'Existem SKUs cadastrados sem margem de lucro, gerando prejuízo direto nas vendas no balcão.',
      recommendation:
        'Revise os preços no Catálogo & Simulador de Markup para garantir margem líquida positiva.',
      targetTab: 'catalog',
    });
  }

  if (stockoutCount > 0) {
    healthScore -= 10;
    issues.push({
      id: 'sec-stockout',
      severity: 'alerta',
      domain: 'estoque',
      title: `${stockoutCount} SKU(s) Esgotado(s) no Estoque`,
      description: 'Há peças zeradas no catálogo que podem gerar perda de venda no atendimento.',
      recommendation: 'Programe reposição no Controle de Estoque ou importe atualização via Excel.',
      targetTab: 'stock',
    });
  }

  if (overdueCriticalCount > 0) {
    healthScore -= overdueCriticalCount >= 3 ? 15 : 10;
    issues.push({
      id: 'sec-overdue-notes',
      severity: overdueCriticalCount >= 3 ? 'critico' : 'alerta',
      domain: 'crediario',
      title: `${overdueCriticalCount} Parcela(s) em Janela Crítica (30–45d+)`,
      description:
        'Parcelas em atraso crítico impactam o caixa projetado e o Score de Relacionamento das clientes.',
      recommendation:
        'Acesse Alertas 30–45d para disparar cobrança via WhatsApp ou negociar quitação.',
      targetTab: 'alerts',
    });
  }

  if (pendingSellerAccountsCount > 0) {
    healthScore -= 5;
    issues.push({
      id: 'sec-pending-sellers',
      severity: 'info',
      domain: 'governanca',
      title: `${pendingSellerAccountsCount} Vendedora(s) Aguardando Liberação Mestre`,
      description:
        'Existem logins cadastrados com status pendente que permanecem bloqueados até liberação explícita.',
      recommendation: 'Libere ou remova o acesso no painel da Conta Mestre.',
      targetTab: 'governance',
    });
  }

  if (unconfirmedAppointmentsCount > 0) {
    healthScore -= 5;
    issues.push({
      id: 'sec-unconfirmed-apts',
      severity: 'info',
      domain: 'agenda',
      title: `${unconfirmedAppointmentsCount} Atendimento(s) Pendente(s) de Confirmação`,
      description: 'Atendimentos marcados até hoje ainda não foram confirmados nem concluídos.',
      recommendation: 'Confirme via WhatsApp na aba Atendimentos VIP para evitar faltas.',
      targetTab: 'appointments',
    });
  }

  if (issues.length === 0) {
    issues.push({
      id: 'sec-healthy',
      severity: 'info',
      domain: 'governanca',
      title: 'Governança & Controles em Conformidade Total',
      description:
        'PIN ativo, backup dentro da janela, zero tentativas bloqueadas pendentes e catálogo com margem íntegra.',
      recommendation: 'Mantenha a exportação periódica do cofre AES-256 e a revisão semanal dos logs.',
      targetTab: 'governance',
    });
  }

  return {
    healthScorePct: Math.max(0, Math.min(100, Math.round(healthScore))),
    issues,
    fingerprintSha256,
    generatedAt: new Date().toISOString(),
    metrics: {
      totalClients: params.clients.length,
      totalProducts: params.products.length,
      totalNotes: params.notes.length,
      overdueCriticalCount,
      belowCostProductsCount,
      stockoutCount,
      sellerCount: params.sellers.length,
      approvedSellerAccountsCount,
      maxSellers: MAX_BOUTIQUE_SELLERS,
      blockedLoginsCount,
      unconfirmedAppointmentsCount,
      checkpointAgeDays,
      pinEnabled,
    },
  };
}
