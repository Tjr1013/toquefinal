import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  ActiveTab,
  ApprovalRequest,
  AuditActionType,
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
  SellerAccessStatus,
  UserProfile,
  UserRoleMode,
} from '../types/finance';
import {
  evaluateAuditReviewStatus,
  getRoleDisplayLabel,
  hashPinCode,
  MASTER_ACCOUNT_EMAIL,
  normalizePinInput,
} from '../lib/rbac';
import { exportFullBoutiqueWorkbook } from '../lib/excelEngine';
import { addDaysISO, formatCurrencyBRL, todayISO } from '../lib/financeEngine';
import {
  downloadAuditSecurityPdf,
  downloadBackupRestoreReportPdf,
  downloadGlobalActionsAuditPdf,
  downloadTechnicalSecurityAuditPdf,
} from '../lib/pdfReport';
import {
  BackupRestoreMode,
  BackupRestorePreview,
  BackupRestoreReport,
  BoutiqueCheckpointEntry,
  BoutiqueVaultPayload,
  decryptEncryptedBoutiqueVault,
  executeBackupRestoreWithRollback,
  exportEncryptedBoutiqueVault,
  inspectBackupRestoreCandidate,
  listBoutiqueCheckpoints,
  recordBoutiqueCheckpoint,
} from '../lib/backupVault';
import { LocalBoutiqueState } from '../lib/localBoutiqueStore';
import { WorkspacePublicSession } from '../lib/workspaceAuthClient';
import {
  BoutiqueSecurityDiagnostic,
  computeAuditEntriesDigest,
} from '../lib/auditEngine';
import { ListPaginationBar } from './ListPaginationBar';

interface AdminGovernanceViewProps {
  businessName: string;
  userEmail: string;
  isMasterAccount: boolean;
  profile: UserProfile | null;
  auditLogs: AuditLogEntry[];
  sellerAccessAccounts: AuthorizedSellerAccount[];
  diagnostic: BoutiqueSecurityDiagnostic;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  sellers: BoutiqueSeller[];
  activeSessions?: WorkspacePublicSession[];
  approvalRequests?: ApprovalRequest[];
  currentStateForBackup?: LocalBoutiqueState;
  lastRollbackMeta?: { id: string; createdAt: string; reason: string } | null;
  onUpdateProfile: (data: Partial<UserProfile>) => Promise<void>;
  onRecordAudit: (input: {
    action: string;
    actionType?: AuditActionType;
    entity: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
  }) => Promise<void>;
  onCreateSellerAccess: (input: {
    name: string;
    email: string;
    password?: string;
    role?: Exclude<UserRoleMode, 'dono_gestor'>;
    pin?: string;
    commissionPercent: number;
    monthlyGoal: number;
    whatsapp: string;
    initialStatus: SellerAccessStatus;
    notes: string;
  }) => Promise<void>;
  onUpdateSellerAccessStatus: (accessId: string, status: SellerAccessStatus) => Promise<void>;
  onDeleteSellerAccess: (accessId: string) => Promise<void>;
  onRefreshSessions?: () => Promise<void>;
  onRevokeSession?: (sessionId: string) => Promise<void>;
  onResolveApproval?: (approvalId: string, decision: 'aprovado' | 'rejeitado') => Promise<void>;
  onApplyRestoredState?: (nextState: LocalBoutiqueState, report: BackupRestoreReport) => Promise<void>;
  onRollbackLastRestore?: () => Promise<void>;
  onQueryAuditLogsRange?: (startDateStr: string, endDateStr: string) => Promise<AuditLogEntry[]>;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenSettings: () => void;
  onLockNow: () => void;
}

const ACTION_TYPE_OPTIONS: { value: 'todos' | AuditActionType; label: string }[] = [
  { value: 'todos', label: 'Todos os tipos' },
  { value: 'CRIADO', label: 'Adições (CRIADO)' },
  { value: 'ATUALIZADO', label: 'Edições (ATUALIZADO)' },
  { value: 'EXCLUIDO', label: 'Exclusões (EXCLUIDO)' },
  { value: 'BAIXA', label: 'Baixas de Parcelas' },
  { value: 'ESTORNO', label: 'Estornos' },
  { value: 'LOGIN', label: 'Logins Liberados' },
  { value: 'APROVACAO', label: 'Aprovações Mestre' },
  { value: 'BLOQUEIO', label: 'Bloqueios / Recusas' },
  { value: 'EXPORTACAO', label: 'Exportações & Backups' },
];

const ENTITY_OPTIONS = [
  { value: 'todas', label: 'Todos os módulos' },
  { value: 'seguranca', label: 'Segurança & Login' },
  { value: 'sellerAccess', label: 'Liberação de Vendedoras' },
  { value: 'clients', label: 'Clientes & Medidas' },
  { value: 'products', label: 'Catálogo & Estoque' },
  { value: 'sales', label: 'Vendas PDV' },
  { value: 'promissoryNotes', label: 'Promissórias' },
  { value: 'installments', label: 'Parcelas / Baixas' },
  { value: 'transactions', label: 'Contas & DRE' },
  { value: 'appointments', label: 'Atendimentos VIP' },
  { value: 'quotes', label: 'Orçamentos / Malinha' },
  { value: 'legalTerms', label: 'Termos Jurídicos' },
  { value: 'sellers', label: 'Equipe Comercial' },
  { value: 'backup', label: 'Backup & Cofre' },
];

function inferActionType(log: AuditLogEntry): AuditActionType {
  if (log.actionType) return log.actionType;
  const a = log.action.toUpperCase();
  if (a.includes('EXCLU') || a.includes('REMOV') || a.includes('DELET')) return 'EXCLUIDO';
  if (a.includes('ESTORN')) return 'ESTORNO';
  if (a.includes('BAIXA')) return 'BAIXA';
  if (a.includes('BLOQ') || a.includes('NEGAD') || a.includes('RECUS')) return 'BLOQUEIO';
  if (a.includes('APROV') || a.includes('LIBERA')) return 'APROVACAO';
  if (a.includes('LOGIN')) return 'LOGIN';
  if (a.includes('EXPORT') || a.includes('PDF') || a.includes('BACKUP') || a.includes('COFRE')) return 'EXPORTACAO';
  if (a.includes('CRIAR') || a.includes('CADASTR') || a.includes('EMITIR') || a.includes('IMPORT') || a.includes('VENDA')) return 'CRIADO';
  return 'ATUALIZADO';
}

export const AdminGovernanceView: React.FC<AdminGovernanceViewProps> = ({
  businessName,
  userEmail,
  isMasterAccount,
  profile,
  auditLogs,
  sellerAccessAccounts,
  diagnostic,
  clients,
  products,
  notes,
  installments,
  accounts,
  transactions,
  appointments,
  consignments,
  sellers,
  activeSessions = [],
  approvalRequests = [],
  currentStateForBackup,
  lastRollbackMeta = null,
  onUpdateProfile,
  onRecordAudit,
  onCreateSellerAccess,
  onUpdateSellerAccessStatus,
  onDeleteSellerAccess,
  onRefreshSessions,
  onRevokeSession,
  onResolveApproval,
  onApplyRestoredState,
  onRollbackLastRestore,
  onQueryAuditLogsRange,
  onNavigateTab,
  onOpenSettings,
  onLockNow,
}) => {
  // PIN configuration state (4-16 alphanumeric)
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // Master-only Staff Access creation state
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [sellerPassword, setSellerPassword] = useState('');
  const [sellerRole, setSellerRole] = useState<Exclude<UserRoleMode, 'dono_gestor'>>('vendedora');
  const [sellerPin, setSellerPin] = useState('');
  const [sellerCommission, setSellerCommission] = useState('5');
  const [sellerGoal, setSellerGoal] = useState('18000');
  const [sellerWhatsapp, setSellerWhatsapp] = useState('');
  const [sellerInitialStatus, setSellerInitialStatus] = useState<SellerAccessStatus>('aprovado');
  const [sellerNotes, setSellerNotes] = useState('');
  const [sellerBusy, setSellerBusy] = useState(false);
  const [sellerFeedback, setSellerFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  // Seller access delete confirmation state
  const [confirmDeleteAccessId, setConfirmDeleteAccessId] = useState<string | null>(null);

  // Global Audit Filter & Date Range State
  const today = todayISO();
  const [auditStartDate, setAuditStartDate] = useState<string>(addDaysISO(today, -30));
  const [auditEndDate, setAuditEndDate] = useState<string>(today);
  const [auditUseDateFilter, setAuditUseDateFilter] = useState(false);
  const [remoteRangeLogs, setRemoteRangeLogs] = useState<AuditLogEntry[] | null>(null);
  const [queryingLogs, setQueryingLogs] = useState(false);

  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatusFilter, setAuditStatusFilter] = useState<'todos' | 'sucesso' | 'alerta' | 'bloqueado'>('todos');
  const [auditActionTypeFilter, setAuditActionTypeFilter] = useState<'todos' | AuditActionType>('todos');
  const [auditEntityFilter, setAuditEntityFilter] = useState<string>('todas');
  const [auditPage, setAuditPage] = useState(1);

  // Vault / Backup & Real Restore state
  const [vaultInspectMsg, setVaultInspectMsg] = useState<string | null>(null);
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [encryptedMsg, setEncryptedMsg] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restorePreview, setRestorePreview] = useState<BackupRestorePreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('mesclar');
  const [restoreAllowMismatch, setRestoreAllowMismatch] = useState(false);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [lastRestoreReport, setLastRestoreReport] = useState<BackupRestoreReport | null>(null);
  const checkpointScopeId = profile?.uid || userEmail || 'boutique';
  const [checkpoints, setCheckpoints] = useState<BoutiqueCheckpointEntry[]>(() =>
    listBoutiqueCheckpoints(checkpointScopeId)
  );

  const reviewEval = useMemo(
    () =>
      evaluateAuditReviewStatus(
        auditLogs,
        profile?.lastAuditConsultedAt,
        profile?.autoBackupReminderDays ?? 7
      ),
    [auditLogs, profile?.lastAuditConsultedAt, profile?.autoBackupReminderDays]
  );

  const activeLogsSource = remoteRangeLogs ?? auditLogs;

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const startMs = auditUseDateFilter && auditStartDate
      ? Date.parse(`${auditStartDate}T00:00:00.000Z`)
      : null;
    const endMs = auditUseDateFilter && auditEndDate
      ? Date.parse(`${auditEndDate}T23:59:59.999Z`)
      : null;

    return [...activeLogsSource]
      .sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || ''))
      .filter((log) => {
        if (auditStatusFilter !== 'todos' && log.status !== auditStatusFilter) return false;
        const resolvedType = inferActionType(log);
        if (auditActionTypeFilter !== 'todos' && resolvedType !== auditActionTypeFilter) return false;
        if (auditEntityFilter !== 'todas' && log.entity !== auditEntityFilter) return false;
        if (auditUseDateFilter && startMs !== null && endMs !== null) {
          const logMs = Date.parse(log.occurredAt || '');
          if (Number.isFinite(logMs) && (logMs < startMs || logMs > endMs)) return false;
        }
        if (q) {
          return (
            log.action.toLowerCase().includes(q) ||
            log.entity.toLowerCase().includes(q) ||
            log.summary.toLowerCase().includes(q) ||
            (log.details || '').toLowerCase().includes(q) ||
            (log.targetLabel || '').toLowerCase().includes(q) ||
            log.actorName.toLowerCase().includes(q) ||
            (log.actorEmail || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [
    activeLogsSource,
    auditSearch,
    auditStatusFilter,
    auditActionTypeFilter,
    auditEntityFilter,
    auditUseDateFilter,
    auditStartDate,
    auditEndDate,
  ]);

  const auditPageSize = 12;
  const pagedLogs = useMemo(() => {
    const start = (auditPage - 1) * auditPageSize;
    return filteredAuditLogs.slice(start, start + auditPageSize);
  }, [filteredAuditLogs, auditPage]);

  const auditCounters = useMemo(() => {
    let created = 0;
    let deleted = 0;
    let blocked = 0;
    filteredAuditLogs.forEach((l) => {
      const t = inferActionType(l);
      if (t === 'CRIADO') created += 1;
      if (t === 'EXCLUIDO') deleted += 1;
      if (l.status === 'bloqueado' || t === 'BLOQUEIO') blocked += 1;
    });
    return { created, deleted, blocked };
  }, [filteredAuditLogs]);

  const handleQueryRange = async () => {
    setAuditUseDateFilter(true);
    setAuditPage(1);
    if (!onQueryAuditLogsRange) return;
    setQueryingLogs(true);
    try {
      const res = await onQueryAuditLogsRange(auditStartDate, auditEndDate);
      setRemoteRangeLogs(res);
    } finally {
      setQueryingLogs(false);
    }
  };

  const handleCreateSellerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMasterAccount) return;
    setSellerFeedback(null);
    if (sellerPassword.length < 6) {
      setSellerFeedback({
        type: 'err',
        text: 'Defina uma senha inicial de login com pelo menos 6 caracteres.',
      });
      return;
    }
    setSellerBusy(true);
    try {
      await onCreateSellerAccess({
        name: sellerName,
        email: sellerEmail,
        password: sellerPassword,
        role: sellerRole,
        pin: sellerPin.trim() || undefined,
        commissionPercent: Number(sellerCommission.replace(',', '.')) || 5,
        monthlyGoal: Number(sellerGoal.replace(',', '.')) || 18000,
        whatsapp: sellerWhatsapp,
        initialStatus: sellerInitialStatus,
        notes: sellerNotes,
      });
      setSellerFeedback({
        type: 'ok',
        text: `Conta de "${sellerName}" (${getRoleDisplayLabel(sellerRole)}) criada com status ${sellerInitialStatus}. Login independente liberado imediatamente no servidor.`,
      });
      setSellerName('');
      setSellerEmail('');
      setSellerPassword('');
      setSellerPin('');
      setSellerWhatsapp('');
      setSellerNotes('');
    } catch (err) {
      setSellerFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar acesso da equipe.',
      });
    } finally {
      setSellerBusy(false);
    }
  };

  const handleInspectRestoreFile = async (file: File | undefined) => {
    if (!file || !currentStateForBackup) return;
    setRestoreError(null);
    setLastRestoreReport(null);
    setRestorePreview(null);
    setRestoreConfirmed(false);
    setRestoreAllowMismatch(false);
    setRestoreBusy(true);
    try {
      const rawText = await file.text();
      const preview = await inspectBackupRestoreCandidate({
        rawText,
        passphrase: restorePassphrase,
        currentBusinessName: businessName,
        currentOwnerEmail: userEmail,
        currentState: currentStateForBackup,
      });
      setRestorePreview(preview);
      await onRecordAudit({
        action: 'INSPECIONAR_RESTAURACAO_BACKUP',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: file.name,
        summary: `Arquivo de backup "${file.name}" validado (${preview.totalBackupRecords} registros, SHA-256 ${preview.checksumSha256.slice(0, 12)}).`,
        status: preview.ownershipMatches ? 'sucesso' : 'alerta',
      });
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Falha ao ler o arquivo de backup.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !currentStateForBackup || !onApplyRestoredState) return;
    if (!restoreConfirmed) {
      setRestoreError('Marque a caixa de confirmação para executar a restauração.');
      return;
    }
    setRestoreError(null);
    setRestoreBusy(true);
    try {
      const { nextState, report } = executeBackupRestoreWithRollback({
        scopeId: checkpointScopeId,
        currentState: currentStateForBackup,
        preview: restorePreview,
        mode: restoreMode,
        allowOwnershipMismatch: restoreAllowMismatch,
      });
      await onApplyRestoredState(nextState, report);
      setLastRestoreReport(report);
      setRestorePreview(null);
      setRestoreConfirmed(false);
      await onRecordAudit({
        action: 'RESTAURAR_BACKUP',
        actionType: 'ATUALIZADO',
        entity: 'backup',
        targetLabel: `Modo ${report.mode}`,
        summary: `Backup restaurado (${report.mode}): ${report.totalAfterRecords} registros ativos. Snapshot rollback: ${report.rollbackSnapshotId}.`,
        status: 'sucesso',
      });
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Erro ao restaurar backup.');
      await onRecordAudit({
        action: 'RESTAURACAO_ROLLBACK_AUTOMATICO',
        actionType: 'BLOQUEIO',
        entity: 'backup',
        summary: err instanceof Error ? err.message : 'Falha na restauração revertida.',
        status: 'alerta',
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleDownloadGlobalAuditPdf = async () => {
    const digest = await computeAuditEntriesDigest(
      filteredAuditLogs,
      `${businessName}:${auditStartDate}:${auditEndDate}`
    );
    const filtersSummary = [
      auditUseDateFilter ? `${auditStartDate}..${auditEndDate}` : 'Todo o histórico em cache',
      auditActionTypeFilter !== 'todos' ? `Tipo=${auditActionTypeFilter}` : null,
      auditEntityFilter !== 'todas' ? `Módulo=${auditEntityFilter}` : null,
      auditStatusFilter !== 'todos' ? `Status=${auditStatusFilter}` : null,
      auditSearch.trim() ? `Busca="${auditSearch.trim()}"` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const file = downloadGlobalActionsAuditPdf({
      businessName,
      operatorEmail: userEmail,
      startDateStr: auditUseDateFilter ? auditStartDate : auditLogs[auditLogs.length - 1]?.occurredAt?.slice(0, 10) || today,
      endDateStr: auditUseDateFilter ? auditEndDate : today,
      filtersSummary,
      fingerprintSha256: digest,
      logs: filteredAuditLogs,
    });
    await onRecordAudit({
      action: 'EXPORTAR_AUDITORIA_GLOBAL_PDF',
      actionType: 'EXPORTACAO',
      entity: 'auditoria',
      targetLabel: file,
      summary: `Livro-razão global de auditoria exportado (${filteredAuditLogs.length} eventos).`,
      details: filtersSummary,
      status: 'sucesso',
    });
  };

  const handleDownloadAuditCsv = async () => {
    const header = ['DataHora', 'Autor', 'Email', 'Perfil', 'Tipo', 'Acao', 'Modulo', 'Alvo', 'Resumo', 'Detalhes', 'Status'];
    const escapeCsv = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = filteredAuditLogs.map((l) =>
      [
        l.occurredAt,
        l.actorName,
        l.actorEmail || '',
        l.actorRole,
        inferActionType(l),
        l.action,
        l.entity,
        l.targetLabel || l.entityId || '',
        l.summary,
        l.details || '',
        l.status,
      ]
        .map(escapeCsv)
        .join(';')
    );
    const csv = ['\uFEFF' + header.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Auditoria_Global_Toque_Final_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await onRecordAudit({
      action: 'EXPORTAR_AUDITORIA_CSV',
      actionType: 'EXPORTACAO',
      entity: 'auditoria',
      summary: `Trilha de auditoria exportada em CSV (${filteredAuditLogs.length} linhas).`,
      status: 'sucesso',
    });
  };

  const handleDownloadTechnicalAuditPdf = async () => {
    const file = downloadTechnicalSecurityAuditPdf({
      businessName,
      operatorEmail: userEmail,
      diagnostic,
      auditLogsCount: auditLogs.length,
    });
    await onRecordAudit({
      action: 'EXPORTAR_AUDITORIA_TECNICA_PDF',
      actionType: 'EXPORTACAO',
      entity: 'auditoria',
      targetLabel: file,
      summary: `Auditoria técnica de segurança emitida (Saúde ${diagnostic.healthScorePct}%).`,
      status: 'sucesso',
    });
  };

  const handleDownloadJsonVault = async () => {
    const payload = {
      schema: 'toque-final-boutique-vault-v1',
      exportedAt: new Date().toISOString(),
      businessName,
      ownerEmail: userEmail,
      counts: {
        clients: clients.length,
        products: products.length,
        notes: notes.length,
        installments: installments.length,
        accounts: accounts.length,
        transactions: transactions.length,
        appointments: appointments.length,
        consignments: consignments.length,
        sellers: sellers.length,
      },
      data: {
        clients,
        products,
        notes,
        installments,
        accounts,
        transactions,
        appointments,
        consignments,
        sellers,
      },
    };
    const jsonString = JSON.stringify(payload, null, 2);
    const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jsonString));
    const checksum = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const wrapped = JSON.stringify({ ...payload, integritySha256: checksum }, null, 2);

    const blob = new Blob([wrapped], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cofre_Backup_Toque_Final_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);

    await onRecordAudit({
      action: 'BACKUP_VAULT_EXPORT',
      actionType: 'EXPORTACAO',
      entity: 'backup',
      targetLabel: `SHA-256 ${checksum.slice(0, 12)}`,
      summary: `Cofre JSON exportado com ${notes.length} promissórias e ${products.length} peças (SHA-256 ${checksum.slice(0, 12)}...).`,
      status: 'sucesso',
    });
  };

  const handleVerifyVaultFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        schema?: string;
        exportedAt?: string;
        businessName?: string;
        ownerEmail?: string;
        counts?: Record<string, number>;
        data?: Record<string, unknown>;
        integritySha256?: string;
      };
      if (parsed.schema !== 'toque-final-boutique-vault-v1' || !parsed.counts || !parsed.data) {
        setVaultInspectMsg('Arquivo inválido: não corresponde ao padrão Cofre Toque Final.');
        return;
      }

      const payloadWithoutHash = {
        schema: parsed.schema,
        exportedAt: parsed.exportedAt,
        businessName: parsed.businessName,
        ownerEmail: parsed.ownerEmail,
        counts: parsed.counts,
        data: parsed.data,
      };
      const jsonString = JSON.stringify(payloadWithoutHash, null, 2);
      const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jsonString));
      const recomputedHash = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      if (parsed.integritySha256 && parsed.integritySha256 !== recomputedHash) {
        setVaultInspectMsg(
          `Atenção: falha na assinatura SHA-256 (esperado ${parsed.integritySha256.slice(0, 12)}..., calculado ${recomputedHash.slice(0, 12)}...). O arquivo pode ter sido alterado.`
        );
        await onRecordAudit({
          action: 'VALIDAR_COFRE_FALHA',
          actionType: 'BLOQUEIO',
          entity: 'backup',
          targetLabel: file.name,
          summary: `Validação de cofre JSON detectou divergência de hash SHA-256 (${file.name}).`,
          status: 'alerta',
        });
        return;
      }

      setVaultInspectMsg(
        `Assinatura SHA-256 íntegra (${recomputedHash.slice(0, 12)}...) · Exportado em ${parsed.exportedAt?.slice(0, 10) || ''} — ${parsed.counts.notes ?? 0} promissórias, ${parsed.counts.clients ?? 0} clientes, ${parsed.counts.products ?? 0} peças.`
      );
      await onRecordAudit({
        action: 'VALIDAR_COFRE_OK',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: file.name,
        summary: `Integridade criptográfica do cofre ${file.name} validada via SHA-256.`,
        status: 'sucesso',
      });
    } catch {
      setVaultInspectMsg('Não foi possível ler ou decodificar o arquivo JSON de backup.');
    }
  };

  const buildVaultPayload = (): BoutiqueVaultPayload => {
    const baseData: Record<string, unknown> = currentStateForBackup
      ? {
          clients: currentStateForBackup.clients,
          products: currentStateForBackup.products,
          notes: currentStateForBackup.notes,
          installments: currentStateForBackup.installments,
          accounts: currentStateForBackup.accounts,
          transactions: currentStateForBackup.transactions,
          appointments: currentStateForBackup.appointments,
          consignments: currentStateForBackup.consignments,
          sellers: currentStateForBackup.sellers,
          quotes: currentStateForBackup.quotes,
          legalTerms: currentStateForBackup.legalTerms,
          lookbooks: currentStateForBackup.lookbooks,
          whatsappLogs: currentStateForBackup.whatsappLogs,
          stockMovements: currentStateForBackup.stockMovements,
          suppliers: currentStateForBackup.suppliers,
          purchaseOrders: currentStateForBackup.purchaseOrders,
          stockReservations: currentStateForBackup.stockReservations,
          productKits: currentStateForBackup.productKits,
          physicalCounts: currentStateForBackup.physicalCounts,
          saleRecords: currentStateForBackup.saleRecords,
          salesReturns: currentStateForBackup.salesReturns,
          cashShifts: currentStateForBackup.cashShifts,
          storeCredits: currentStateForBackup.storeCredits,
          giftCards: currentStateForBackup.giftCards,
          wishlistItems: currentStateForBackup.wishlistItems,
          approvalRequests: currentStateForBackup.approvalRequests,
          reconciliations: currentStateForBackup.reconciliations,
          recurringEntries: currentStateForBackup.recurringEntries,
          promoCampaigns: currentStateForBackup.promoCampaigns,
        }
      : {
          clients,
          products,
          notes,
          installments,
          accounts,
          transactions,
          appointments,
          consignments,
          sellers,
        };
    return {
      schema: 'toque-final-boutique-vault-v1',
      exportedAt: new Date().toISOString(),
      businessName,
      ownerEmail: userEmail,
      counts: {
        clients: clients.length,
        products: products.length,
        notes: notes.length,
        installments: installments.length,
        accounts: accounts.length,
        transactions: transactions.length,
        appointments: appointments.length,
        consignments: consignments.length,
        sellers: sellers.length,
      },
      data: baseData,
    };
  };

  const handleDownloadEncryptedVault = async () => {
    setEncryptedMsg(null);
    setVaultBusy(true);
    try {
      const payload = buildVaultPayload();
      const envelope = await exportEncryptedBoutiqueVault(payload, vaultPassphrase);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Cofre_AES256_Toque_Final_${todayISO()}.tfvault.json`;
      a.click();
      URL.revokeObjectURL(url);
      setEncryptedMsg(
        `Cofre criptografado AES-256-GCM gerado com sucesso (checksum ${envelope.innerSha256.slice(0, 12)}...).`
      );
      await onRecordAudit({
        action: 'COFRE_AES256_EXPORT',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: `SHA-256 ${envelope.innerSha256.slice(0, 12)}`,
        summary: `Cofre criptografado AES-256-GCM exportado (${notes.length} promissórias, ${clients.length} clientes).`,
        status: 'sucesso',
      });
    } catch (err) {
      setEncryptedMsg(err instanceof Error ? err.message : 'Erro ao criptografar cofre.');
    } finally {
      setVaultBusy(false);
    }
  };

  const handleDecryptVaultFile = async (file: File | undefined) => {
    if (!file) return;
    setEncryptedMsg(null);
    setVaultBusy(true);
    try {
      const raw = await file.text();
      const { payload, verifiedSha256 } = await decryptEncryptedBoutiqueVault(raw, vaultPassphrase);
      setEncryptedMsg(
        `Cofre AES-256 descriptografado e íntegro (${verifiedSha256.slice(0, 12)}...) · ${payload.counts.clients} clientes, ${payload.counts.notes} notas, ${payload.counts.products} peças (exportado em ${payload.exportedAt.slice(0, 10)}).`
      );
      await onRecordAudit({
        action: 'VALIDAR_COFRE_AES256_OK',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: file.name,
        summary: `Cofre criptografado ${file.name} descriptografado e validado via AES-256-GCM + SHA-256.`,
        status: 'sucesso',
      });
    } catch (err) {
      setEncryptedMsg(err instanceof Error ? err.message : 'Falha ao validar cofre AES-256.');
      await onRecordAudit({
        action: 'VALIDAR_COFRE_AES256_FALHA',
        actionType: 'BLOQUEIO',
        entity: 'backup',
        targetLabel: file.name,
        summary: `Falha na descriptografia/validação de ${file.name}.`,
        status: 'alerta',
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleCreateCheckpoint = async () => {
    let checkpointSaved = false;
    try {
      const counts = buildVaultPayload().counts;
      const updated = await recordBoutiqueCheckpoint(checkpointScopeId, counts);
      const fingerprint = updated[0].fingerprint;
      checkpointSaved = true;
      setCheckpoints(updated);
      await onRecordAudit({
        action: 'HASH_CONTAGENS_LOCAL_CRIADO',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: `#${fingerprint.slice(0, 10)}`,
        summary: `Hash local das contagens registrado com ${clients.length} clientes e ${notes.length} promissórias; não valida os registros nem contém dados para restauração.`,
        status: 'sucesso',
      });
      setEncryptedMsg(`Hash local das contagens registrado (${fingerprint.slice(0, 12)}...).`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro inesperado.';
      setEncryptedMsg(
        checkpointSaved
          ? `Hash salvo localmente, mas não foi possível registrar a ação na auditoria: ${message}`
          : `Não foi possível salvar o hash das contagens: ${message}`
      );
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizePinInput(pinInput);
    if (clean.length < 4 || clean.length > 16) {
      setPinMsg('Informe entre 4 e 16 caracteres alfanuméricos no PIN.');
      return;
    }
    if (clean !== normalizePinInput(pinConfirm)) {
      setPinMsg('Os dois campos de PIN não coincidem.');
      return;
    }
    setSavingPin(true);
    try {
      const hash = await hashPinCode(clean);
      await onUpdateProfile({ pinEnabled: true, pinCodeHash: hash });
      await onRecordAudit({
        action: 'PIN_ATIVADO',
        actionType: 'ATUALIZADO',
        entity: 'seguranca',
        summary: 'PIN de segurança de balcão configurado/atualizado.',
        status: 'sucesso',
      });
      setPinInput('');
      setPinConfirm('');
      setPinMsg('PIN de segurança configurado e ativo!');
    } finally {
      setSavingPin(false);
    }
  };

  const handleDisablePin = async () => {
    setSavingPin(true);
    try {
      await onUpdateProfile({ pinEnabled: false, pinCodeHash: '' });
      await onRecordAudit({
        action: 'PIN_DESATIVADO',
        actionType: 'ATUALIZADO',
        entity: 'seguranca',
        summary: 'Bloqueio por PIN de balcão desativado pela gestão.',
        status: 'alerta',
      });
      setPinMsg('Bloqueio por PIN desativado.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleMarkAuditReviewed = async () => {
    await onRecordAudit({
      action: 'AUDITORIA_REVISADA',
      actionType: 'APROVACAO',
      entity: 'auditoria',
      summary: 'Revisão periódica de auditoria e segurança confirmada pela Conta Mestre.',
      status: 'sucesso',
    });
    const nowIso = new Date(Date.now() + 1000).toISOString();
    await onUpdateProfile({ lastAuditConsultedAt: nowIso });
  };

  const sellerSlotsUsed = sellerAccessAccounts.length;
  const reachedAccessCap = sellerSlotsUsed >= MAX_BOUTIQUE_SELLERS;

  return (
    <div className="space-y-6">
      {/* Audit Review Reminder Banner */}
      {reviewEval.isOverdue && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">
                Lembrete de Revisão de Auditoria &amp; Cofre de Segurança
              </p>
              <p className="text-xs text-zinc-300 mt-0.5">
                {reviewEval.daysSinceReview === null
                  ? 'Ainda não foi registrada uma confirmação de revisão da trilha de auditoria.'
                  : `Última revisão há ${reviewEval.daysSinceReview} dias (${reviewEval.pendingReviewCount} eventos novos).`}
                {reviewEval.blockedCount > 0 && ` Há ${reviewEval.blockedCount} tentativa(s) bloqueada(s) registrada(s).`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleMarkAuditReviewed()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Marcar Auditoria Revisada
          </button>
        </div>
      )}

      {/* 1. Security Health Diagnostic Panel (Adapted from OdontoCusto) */}
      <section className="bg-[#111114] border border-amber-500/35 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Activity className="w-4 h-4" />
              <span>Diagnóstico de Saúde de Segurança &amp; Conformidade</span>
            </div>
            <h3 className="font-display text-lg font-bold text-white">
              Índice de Segurança da Boutique: {diagnostic.healthScorePct}%
            </h3>
            <p className="text-xs text-zinc-400 font-mono truncate">
              SHA-256 das contagens atuais: {diagnostic.fingerprintSha256.slice(0, 28)}...
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadTechnicalAuditPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
            >
              <FileText className="w-4 h-4" />
              PDF Auditoria Técnica (.pdf)
            </button>
            <button
              type="button"
              onClick={() => void handleCreateCheckpoint()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Registrar Hash de Contagens
            </button>
          </div>
        </div>

        <div className="h-2.5 bg-[#18181B] rounded-full overflow-hidden border border-zinc-800">
          <div
            className={`h-full rounded-full transition-all ${
              diagnostic.healthScorePct >= 85
                ? 'bg-emerald-500'
                : diagnostic.healthScorePct >= 60
                  ? 'bg-amber-400'
                  : 'bg-red-600'
            }`}
            style={{ width: `${diagnostic.healthScorePct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
            <span className="text-zinc-500 block">Vendedoras Liberadas</span>
            <span className="font-mono font-bold text-white text-base">
              {diagnostic.metrics.approvedSellerAccountsCount} / {MAX_BOUTIQUE_SELLERS}
            </span>
          </div>
          <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
            <span className="text-zinc-500 block">Logins Bloqueados</span>
            <span
              className={`font-mono font-bold text-base ${
                diagnostic.metrics.blockedLoginsCount > 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {diagnostic.metrics.blockedLoginsCount}
            </span>
          </div>
          <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
            <span className="text-zinc-500 block">Idade do Último Hash de Contagens</span>
            <span className="font-mono font-bold text-amber-400 text-base">
              {diagnostic.metrics.checkpointAgeDays === null
                ? 'Sem registro'
                : `${diagnostic.metrics.checkpointAgeDays} dia(s)`}
            </span>
          </div>
          <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
            <span className="text-zinc-500 block">Parcelas Críticas 30–45d+</span>
            <span
              className={`font-mono font-bold text-base ${
                diagnostic.metrics.overdueCriticalCount > 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {diagnostic.metrics.overdueCriticalCount}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {diagnostic.issues.map((issue) => (
            <div
              key={issue.id}
              className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                issue.severity === 'critico'
                  ? 'bg-red-950/30 border-red-700/50'
                  : issue.severity === 'alerta'
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-[#18181B] border-zinc-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <ShieldAlert
                    className={`w-3.5 h-3.5 ${
                      issue.severity === 'critico'
                        ? 'text-red-400'
                        : issue.severity === 'alerta'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  />
                  {issue.title}
                </span>
                <span className="px-1.5 py-0.5 rounded uppercase text-[10px] font-bold bg-black/40 text-zinc-300">
                  {issue.domain}
                </span>
              </div>
              <p className="text-zinc-300">{issue.description}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-amber-300">{issue.recommendation}</span>
                {onNavigateTab && issue.targetTab !== 'governance' && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(issue.targetTab)}
                    className="px-2 py-1 text-[10px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-white rounded shrink-0"
                  >
                    Abrir Aba
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Master Account Exclusive Seller Access Control (Max 5 Sellers) */}
      <section className="bg-[#111114] border border-red-600/40 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-400">
              <Crown className="w-4 h-4 text-amber-400" />
              <span>Conta Mestre Fixa &amp; Imutável ({MASTER_ACCOUNT_EMAIL})</span>
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-0.5">
              Cadastro &amp; Liberação de Acessos da Equipe ({sellerSlotsUsed} / {MAX_BOUTIQUE_SELLERS})
            </h3>
            <p className="text-xs text-zinc-400">
              E-mail, senha e PIN da Conta Mestre são fixos e não podem ser recadastrados ou alterados. Gerencie abaixo até {MAX_BOUTIQUE_SELLERS} colaboradoras (Gerente, Vendedoras ou Caixa).
            </p>
          </div>
          <span
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
              isMasterAccount
                ? 'bg-emerald-950/50 border-emerald-700/50 text-emerald-300'
                : 'bg-red-950/50 border-red-700/50 text-red-300'
            }`}
          >
            {isMasterAccount
              ? 'Conta Mestre Autenticada · Controle Total'
              : 'Modo Leitura · Requer Login Conta Mestre'}
          </span>
        </div>

        {isMasterAccount && sellerAccessAccounts.some((a) => a.status === 'pendente') && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
            <div>
              <strong>{sellerAccessAccounts.filter((a) => a.status === 'pendente').length} solicitação(ões) de acesso aguardando liberação:</strong>{' '}
              revise a tabela abaixo e clique em <strong>Liberar</strong> ou <strong>Bloquear</strong>.
            </div>
          </div>
        )}

        {!isMasterAccount ? (
          <div className="p-4 rounded-xl bg-red-950/35 border border-red-700/50 text-xs text-red-200 flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              Apenas o proprietário (<strong>{MASTER_ACCOUNT_EMAIL}</strong>) pode cadastrar, aprovar, bloquear ou remover contas de funcionárias.
            </span>
          </div>
        ) : (
          <form onSubmit={handleCreateSellerSubmit} className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-amber-400" />
                Cadastrar Nova Colaboradora ({sellerSlotsUsed}/{MAX_BOUTIQUE_SELLERS} vagas usadas)
              </p>
              {reachedAccessCap && (
                <span className="text-[11px] font-semibold text-amber-300">
                  Limite de {MAX_BOUTIQUE_SELLERS} colaboradoras atingido
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-zinc-400 block mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  disabled={reachedAccessCap}
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="Ex: Amanda Ribeiro"
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">E-mail de Login *</label>
                <input
                  type="email"
                  required
                  disabled={reachedAccessCap}
                  value={sellerEmail}
                  onChange={(e) => setSellerEmail(e.target.value)}
                  placeholder="equipe@toquefinal.com"
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">Senha Inicial (mín. 6) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  disabled={reachedAccessCap}
                  value={sellerPassword}
                  onChange={(e) => setSellerPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">Perfil / Alçada *</label>
                <select
                  disabled={reachedAccessCap}
                  value={sellerRole}
                  onChange={(e) => setSellerRole(e.target.value as Exclude<UserRoleMode, 'dono_gestor'>)}
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                >
                  <option value="vendedora">Vendedora (PDV, Clientes, Crediário)</option>
                  <option value="gerente">Gerente (Estoque, Compras, Relatórios)</option>
                  <option value="caixa">Caixa (PDV, Recebimentos, Turno)</option>
                </select>
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">PIN MFA Opcional (4–16 chars)</label>
                <input
                  type="password"
                  maxLength={16}
                  disabled={reachedAccessCap}
                  value={sellerPin}
                  onChange={(e) => setSellerPin(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">Comissão (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  disabled={reachedAccessCap}
                  value={sellerCommission}
                  onChange={(e) => setSellerCommission(e.target.value)}
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">Meta Mensal (R$)</label>
                <input
                  type="number"
                  step="500"
                  min={0}
                  disabled={reachedAccessCap}
                  value={sellerGoal}
                  onChange={(e) => setSellerGoal(e.target.value)}
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-zinc-400 block mb-1">WhatsApp</label>
                <input
                  type="text"
                  disabled={reachedAccessCap}
                  value={sellerWhatsapp}
                  onChange={(e) => setSellerWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                disabled={reachedAccessCap}
                value={sellerInitialStatus}
                onChange={(e) => setSellerInitialStatus(e.target.value as SellerAccessStatus)}
                className="px-3 py-2 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
              >
                <option value="aprovado">Liberar Acesso Imediatamente</option>
                <option value="pendente">Cadastrar como Pendente</option>
              </select>
              <input
                type="text"
                disabled={reachedAccessCap}
                value={sellerNotes}
                onChange={(e) => setSellerNotes(e.target.value)}
                placeholder="Observação interna da Conta Mestre (turno, responsabilidade, etc.)"
                className="flex-1 px-3 py-2 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={sellerBusy || reachedAccessCap}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-45 rounded-lg whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5" />
                {sellerBusy ? 'Salvando...' : reachedAccessCap ? `Limite ${MAX_BOUTIQUE_SELLERS}/${MAX_BOUTIQUE_SELLERS}` : 'Cadastrar Acesso'}
              </button>
            </div>

            {sellerFeedback && (
              <div
                className={`p-2.5 rounded-lg text-xs border ${
                  sellerFeedback.type === 'ok'
                    ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                    : 'bg-red-950/60 border-red-700 text-red-200'
                }`}
              >
                {sellerFeedback.text}
              </div>
            )}
          </form>
        )}

        {/* Staff Access Accounts Table */}
        <div className="overflow-x-auto border border-zinc-800 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-4">Colaboradora &amp; E-mail</th>
                <th className="py-2.5 px-4 text-right">Comissão / Meta</th>
                <th className="py-2.5 px-4">Perfil &amp; MFA</th>
                <th className="py-2.5 px-4 text-center">Status</th>
                {isMasterAccount && <th className="py-2.5 px-4 text-right">Controles Mestre</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {sellerAccessAccounts.map((acc) => (
                <React.Fragment key={acc.id}>
                  <tr className="hover:bg-zinc-900/50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{acc.name}</div>
                      <div className="font-mono text-[11px] text-amber-300">{acc.email}</div>
                      {acc.whatsapp && <div className="text-[11px] text-zinc-500">{acc.whatsapp}</div>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      <div className="text-amber-400 font-semibold">{acc.commissionPercent}%</div>
                      <div className="text-zinc-400">{formatCurrencyBRL(acc.monthlyGoal)}</div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-zinc-300">
                      <div className="font-semibold text-white">{getRoleDisplayLabel(acc.role)}</div>
                      <div className={acc.pinEnabled ? 'text-emerald-400' : 'text-zinc-500'}>
                        {acc.pinEnabled ? 'MFA via PIN Ativo' : 'Senha padrão'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded font-semibold uppercase text-[10px] ${
                          acc.status === 'aprovado'
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/50'
                            : acc.status === 'bloqueado'
                              ? 'bg-red-950/70 text-red-300 border border-red-700/60'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {acc.status}
                      </span>
                    </td>
                    {isMasterAccount && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {acc.status !== 'aprovado' && (
                            <button
                              type="button"
                              onClick={() => void onUpdateSellerAccessStatus(acc.id, 'aprovado')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap"
                            >
                              <UserCheck className="w-3 h-3" />
                              Liberar
                            </button>
                          )}
                          {acc.status !== 'bloqueado' && (
                            <button
                              type="button"
                              onClick={() => void onUpdateSellerAccessStatus(acc.id, 'bloqueado')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-zinc-800 hover:bg-red-700 text-zinc-200 hover:text-white rounded whitespace-nowrap"
                            >
                              <UserX className="w-3 h-3" />
                              Bloquear
                            </button>
                          )}
                          {confirmDeleteAccessId === acc.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteSellerAccess(acc.id);
                                setConfirmDeleteAccessId(null);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 text-white rounded whitespace-nowrap"
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAccessId(acc.id)}
                              className="p-1 text-zinc-500 hover:text-red-400"
                              title="Excluir acesso"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                </React.Fragment>
              ))}
              {sellerAccessAccounts.length === 0 && (
                <tr>
                  <td colSpan={isMasterAccount ? 5 : 4} className="py-6 text-center text-zinc-500">
                    Nenhuma colaboradora cadastrada pela Conta Mestre ainda (0 / {MAX_BOUTIQUE_SELLERS}).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Active Sessions & Revocation */}
        {onRefreshSessions && (
          <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white">Sessões Ativas no Servidor ({activeSessions.length})</p>
                <p className="text-[11px] text-zinc-400">
                  Revogue remotamente qualquer sessão aberta no caixa, celular ou terminal antigo.
                </p>
              </div>
              <button
                type="button"
                disabled={sessionsBusy}
                onClick={async () => {
                  setSessionsBusy(true);
                  try {
                    await onRefreshSessions();
                  } finally {
                    setSessionsBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#111114] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${sessionsBusy ? 'animate-spin' : ''}`} />
                Atualizar Sessões
              </button>
            </div>
            {activeSessions.length > 0 && (
              <div className="divide-y divide-zinc-800/80 text-xs">
                {activeSessions.map((ses) => (
                  <div key={ses.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white">{ses.displayName}</span>{' '}
                      <span className="font-mono text-[11px] text-amber-300">({ses.email})</span>
                      <span className="text-[11px] text-zinc-500 ml-2">
                        {getRoleDisplayLabel(ses.role)} · Visto em {ses.lastSeenAt.slice(0, 16).replace('T', ' ')}
                        {ses.isCurrent ? ' · Sessão atual' : ''}
                      </span>
                    </div>
                    {onRevokeSession && !ses.isCurrent && (
                      <button
                        type="button"
                        onClick={() => void onRevokeSession(ses.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-red-950/70 border border-red-700/60 hover:bg-red-600 text-red-200 hover:text-white rounded whitespace-nowrap"
                      >
                        Encerrar Sessão
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2B. Sensitive Action Approvals Queue */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Fila de Aprovações &amp; Alçadas Sensíveis ({approvalRequests.filter((a) => a.status === 'pendente').length} pendente(s))
            </h3>
            <p className="text-xs text-zinc-400">
              Solicitações de descontos acima da alçada de vendedora/caixa, estornos e ajustes manuais de estoque.
            </p>
          </div>
        </div>
        {approvalRequests.length === 0 ? (
          <p className="text-xs text-zinc-500 py-2">Nenhuma solicitação sensível pendente ou registrada.</p>
        ) : (
          <div className="divide-y divide-zinc-800/80 text-xs">
            {approvalRequests.slice(0, 12).map((req) => (
              <div key={req.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{req.summary}</span>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        req.status === 'aprovado'
                          ? 'text-emerald-400'
                          : req.status === 'rejeitado'
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Por {req.requestedByName} ({getRoleDisplayLabel(req.requestedByRole)}) · {req.details} · {req.createdAt.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
                {req.status === 'pendente' && onResolveApproval && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onResolveApproval(req.id, 'aprovado')}
                      className="px-3 py-1.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap"
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolveApproval(req.id, 'rejeitado')}
                      className="px-3 py-1.5 text-[11px] font-semibold bg-zinc-800 hover:bg-red-700 text-zinc-200 hover:text-white rounded-lg whitespace-nowrap"
                    >
                      Recusar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Cofre de Backup + PIN Lock */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Backup Vault */}
        <div className="lg:col-span-7 bg-[#111114] border border-amber-500/35 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Cofre de Backup &amp; Contingência</span>
              </div>
              <h3 className="font-display text-base font-bold text-white mt-1">
                Exportações verificáveis e cofre criptografado
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Exporte os dados e proteja os arquivos fora deste dispositivo. SHA-256 verifica integridade, mas não é assinatura digital; fingerprints locais não guardam dados restauráveis.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5 text-amber-400" />
              Parâmetros
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleDownloadJsonVault()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <Download className="w-4 h-4" />
              Baixar Cofre JSON (.json)
            </button>
            <button
              type="button"
              onClick={async () => {
                const file = await downloadAuditSecurityPdf({
                  businessName,
                  userEmail,
                  pinEnabled: Boolean(profile?.pinEnabled),
                  clients,
                  products,
                  notes,
                  accounts,
                  transactions,
                  appointments,
                  sellers,
                  auditLogs,
                });
                await onRecordAudit({
                  action: 'AUDITORIA_PDF_EXPORT',
                  actionType: 'EXPORTACAO',
                  entity: 'auditoria',
                  targetLabel: file,
                  summary: `Relatório oficial de auditoria e segurança exportado (${file}).`,
                  status: 'sucesso',
                });
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
            >
              <FileText className="w-4 h-4" />
              Auditoria Resumida (.pdf)
            </button>
            <button
              type="button"
              onClick={() =>
                exportFullBoutiqueWorkbook({
                  clients,
                  products,
                  notes,
                  installments,
                  accounts,
                  transactions,
                  appointments,
                  consignments,
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              Exportar Pasta Excel (.xlsx)
            </button>
            <label className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              Validar Arquivo Cofre
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => void handleVerifyVaultFile(e.target.files?.[0])}
              />
            </label>
          </div>

          {vaultInspectMsg && (
            <div className="p-3 rounded-lg bg-[#18181B] border border-emerald-700/50 text-xs text-emerald-300">
              {vaultInspectMsg}
            </div>
          )}

          {/* Cofre Criptografado AES-256-GCM (.tfvault.json) */}
          <div className="pt-4 border-t border-zinc-800 space-y-3">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Cofre Criptografado PBKDF2 + AES-256-GCM (.tfvault.json)
              </p>
              <p className="text-[11px] text-zinc-400">
                Criptografa todo o banco da boutique com frase-senha pessoal antes de salvar em nuvem externa ou pendrive
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="password"
                value={vaultPassphrase}
                onChange={(e) => setVaultPassphrase(e.target.value)}
                placeholder="Frase-senha do cofre (mín. 6 caracteres)"
                className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
              />
              <button
                type="button"
                disabled={vaultBusy}
                onClick={() => void handleDownloadEncryptedVault()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                Exportar AES-256
              </button>
              <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                Abrir .tfvault.json
                <input
                  type="file"
                  accept=".json,.tfvault.json"
                  className="hidden"
                  onChange={(e) => void handleDecryptVaultFile(e.target.files?.[0])}
                />
              </label>
            </div>

            {encryptedMsg && (
              <div className="p-2.5 rounded-lg bg-[#18181B] border border-amber-500/40 text-xs text-amber-200">
                {encryptedMsg}
              </div>
            )}

            {checkpoints.length > 0 && (
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-1.5">
                <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  Hashes Locais de Contagens — não são backups ({checkpoints.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {checkpoints.slice(0, 4).map((cp) => (
                    <div
                      key={cp.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-300 border-b border-zinc-800/70 pb-1 last:border-none last:pb-0"
                    >
                      <span className="font-mono text-amber-400">
                        {cp.createdAt.slice(0, 16).replace('T', ' ')} · #{cp.fingerprint.slice(0, 8)}
                      </span>
                      <span className="text-zinc-400">
                        {cp.counts.clients} cli · {cp.counts.notes} notas · {cp.counts.products} peças
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Real Backup Restore Wizard w/ Diff Preview, Ownership Validation, Mode & Rollback */}
            {onApplyRestoredState && (
              <div className="pt-4 border-t border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Restauração Real de Backup (.json / .tfvault.json)
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Pré-visualiza diferenças, valida propriedade da loja, salva snapshot automático de rollback e permite Mesclar ou Substituir.
                    </p>
                  </div>
                  {lastRollbackMeta && onRollbackLastRestore && (
                    <button
                      type="button"
                      onClick={() => void onRollbackLastRestore()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-zinc-800 hover:bg-red-700 text-amber-300 hover:text-white border border-amber-500/40 rounded-lg whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Reverter Rollback ({lastRollbackMeta.createdAt.slice(11, 16)})
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="password"
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Frase-senha (somente se for .tfvault.json)"
                    className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {restoreBusy ? 'Lendo...' : 'Carregar Backup para Pré-Visualizar'}
                    <input
                      type="file"
                      accept=".json,.tfvault.json"
                      className="hidden"
                      onChange={(e) => void handleInspectRestoreFile(e.target.files?.[0])}
                    />
                  </label>
                </div>

                {restoreError && (
                  <div className="p-2.5 rounded-lg bg-red-950/70 border border-red-700 text-xs text-red-200">
                    {restoreError}
                  </div>
                )}

                {restorePreview && (
                  <div className="bg-[#18181B] border border-amber-500/40 rounded-xl p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                      <div>
                        <p className="font-bold text-white">
                          Pré-Visualização · {restorePreview.businessName} ({restorePreview.ownerEmail || 'sem e-mail'})
                        </p>
                        <p className="text-[11px] font-mono text-zinc-400">
                          SHA-256: {restorePreview.checksumSha256.slice(0, 18)}... · Exportado em {restorePreview.exportedAt.slice(0, 16).replace('T', ' ')}
                        </p>
                      </div>
                      <span className={`font-semibold text-[11px] ${restorePreview.ownershipMatches ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {restorePreview.ownershipMatches ? 'Propriedade Verificada' : 'Loja/E-mail Divergente'}
                      </span>
                    </div>

                    {restorePreview.ownershipWarning && (
                      <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={restoreAllowMismatch}
                          onChange={(e) => setRestoreAllowMismatch(e.target.checked)}
                          className="mt-0.5 accent-red-600"
                        />
                        <span>{restorePreview.ownershipWarning} Autorizar importação desta outra loja.</span>
                      </label>
                    )}

                    <div className="max-h-40 overflow-y-auto border border-zinc-800 rounded-lg">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#111114] text-zinc-400">
                          <tr>
                            <th className="py-1.5 px-3">Coleção</th>
                            <th className="py-1.5 px-3 text-right">Atual</th>
                            <th className="py-1.5 px-3 text-right">No Backup</th>
                            <th className="py-1.5 px-3 text-right">Novos (Mesclar)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70 font-mono">
                          {restorePreview.diffRows.map((row) => (
                            <tr key={row.key}>
                              <td className="py-1 px-3 font-sans text-zinc-200">{row.label}</td>
                              <td className="py-1 px-3 text-right text-zinc-400">{row.currentCount}</td>
                              <td className="py-1 px-3 text-right text-amber-300">{row.backupCount}</td>
                              <td className="py-1 px-3 text-right text-emerald-400">+{row.newInMergeCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="restoreMode"
                          checked={restoreMode === 'mesclar'}
                          onChange={() => setRestoreMode('mesclar')}
                          className="accent-red-600"
                        />
                        <span className="text-zinc-200">Mesclar (adiciona registros faltantes sem apagar atuais)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="restoreMode"
                          checked={restoreMode === 'substituir'}
                          onChange={() => setRestoreMode('substituir')}
                          className="accent-red-600"
                        />
                        <span className="text-red-300">Substituir tudo (gera rollback antes)</span>
                      </label>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreConfirmed}
                        onChange={(e) => setRestoreConfirmed(e.target.checked)}
                        className="accent-red-600"
                      />
                      <span>Confirmo a restauração dos dados acima após verificar o checksum e modo selecionado.</span>
                    </label>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRestorePreview(null)}
                        className="px-3 py-1.5 text-xs text-zinc-300 bg-[#111114] border border-zinc-700 rounded-lg"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={restoreBusy || !restoreConfirmed || (!restorePreview.ownershipMatches && !restoreAllowMismatch)}
                        onClick={() => void handleConfirmRestore()}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-45 rounded-lg whitespace-nowrap"
                      >
                        {restoreBusy ? 'Restaurando...' : 'Executar Restauração com Rollback'}
                      </button>
                    </div>
                  </div>
                )}

                {lastRestoreReport && (
                  <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-700/60 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
                    <div>
                      <strong>Restauração concluída ({lastRestoreReport.mode}):</strong>{' '}
                      {lastRestoreReport.totalAfterRecords} registros ativos · Snapshot {lastRestoreReport.rollbackSnapshotId}.
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBackupRestoreReportPdf({
                          businessName,
                          operatorEmail: userEmail,
                          report: lastRestoreReport,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400 hover:bg-amber-300 text-black font-semibold rounded text-[11px] whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      PDF da Restauração
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Counter PIN Lock Settings (4-16 Alphanumeric) */}
        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                Bloqueio de Balcão (PIN 4–16 Chars)
              </h3>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                profile?.pinEnabled ? 'bg-emerald-950/50 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {profile?.pinEnabled ? 'Ativo' : 'Desativado'}
            </span>
          </div>

          <p className="text-xs text-zinc-400">
            Bloqueio rápido de terminal de caixa ao se ausentar. O desbloqueio aceita este PIN local de balcão ou o PIN fixo da Conta Mestre (que permanece imutável no servidor).
          </p>

          <form onSubmit={handleSavePin} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Novo PIN (4–16 chars)</label>
                <input
                  type="password"
                  maxLength={16}
                  value={pinInput}
                  onChange={(e) => setPinInput(normalizePinInput(e.target.value))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white text-center tracking-widest"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Confirmar PIN</label>
                <input
                  type="password"
                  maxLength={16}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(normalizePinInput(e.target.value))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white text-center tracking-widest"
                />
              </div>
            </div>

            {pinMsg && <p className="text-xs text-amber-300">{pinMsg}</p>}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingPin}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
              >
                {profile?.pinEnabled ? 'Atualizar PIN' : 'Ativar PIN'}
              </button>
              {profile?.pinEnabled && (
                <>
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 rounded-lg"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Bloquear Agora
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisablePin()}
                    className="px-3 py-2 text-xs text-zinc-400 hover:text-red-400 border border-zinc-800 rounded-lg"
                  >
                    Desativar
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      </section>

      {/* 4. Global Audit Ledger ("Quem Adicionou, Editou ou Excluiu o Quê") */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-zinc-800 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Livro-Razão Global de Auditoria — Quem Adicionou, Editou ou Excluiu ({filteredAuditLogs.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Rastreamento por autor/e-mail, tipo de ação, alvo alterado e período ·{' '}
                <span className="text-emerald-400 font-semibold">{auditCounters.created} criações</span> ·{' '}
                <span className="text-amber-300 font-semibold">{auditCounters.deleted} exclusões</span> ·{' '}
                <span className="text-red-400 font-semibold">{auditCounters.blocked} bloqueios</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadAuditCsv()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadGlobalAuditPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF Global de Ações (.pdf)
              </button>
            </div>
          </div>

          {/* Date Range + Multi-Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Data Inicial</label>
              <input
                type="date"
                value={auditStartDate}
                onChange={(e) => setAuditStartDate(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Data Final</label>
              <input
                type="date"
                value={auditEndDate}
                onChange={(e) => setAuditEndDate(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Tipo de Movimento</label>
              <select
                value={auditActionTypeFilter}
                onChange={(e) => {
                  setAuditActionTypeFilter(e.target.value as 'todos' | AuditActionType);
                  setAuditPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                {ACTION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Módulo / Entidade</label>
              <select
                value={auditEntityFilter}
                onChange={(e) => {
                  setAuditEntityFilter(e.target.value);
                  setAuditPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                {ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Status</label>
              <select
                value={auditStatusFilter}
                onChange={(e) => {
                  setAuditStatusFilter(e.target.value as 'todos' | 'sucesso' | 'alerta' | 'bloqueado');
                  setAuditPage(1);
                }}
                className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                <option value="todos">Todos os status</option>
                <option value="sucesso">Sucesso</option>
                <option value="alerta">Alerta</option>
                <option value="bloqueado">Bloqueado</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Buscar Autor, E-mail ou Item</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="E-mail, cliente, ação..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => void handleQueryRange()}
              disabled={queryingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
            >
              <RefreshCw className={`w-3 h-3 ${queryingLogs ? 'animate-spin' : ''}`} />
              {queryingLogs ? 'Consultando...' : 'Aplicar Período'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuditStartDate(today);
                setAuditEndDate(today);
                setAuditUseDateFilter(true);
                setAuditPage(1);
              }}
              className="px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 hover:border-amber-400 text-zinc-300 rounded-lg"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => {
                setAuditStartDate(addDaysISO(today, -7));
                setAuditEndDate(today);
                setAuditUseDateFilter(true);
                setAuditPage(1);
              }}
              className="px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 hover:border-amber-400 text-zinc-300 rounded-lg"
            >
              Últimos 7 dias
            </button>
            {auditUseDateFilter && (
              <button
                type="button"
                onClick={() => {
                  setAuditUseDateFilter(false);
                  setRemoteRangeLogs(null);
                  setAuditPage(1);
                }}
                className="px-2.5 py-1.5 bg-amber-500/15 border border-amber-500/40 text-amber-300 rounded-lg"
              >
                Mostrar Tudo ({auditLogs.length})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-4">Data / Hora</th>
                <th className="py-2.5 px-4">Quem Executou</th>
                <th className="py-2.5 px-4">Tipo &amp; Ação</th>
                <th className="py-2.5 px-4">Alvo</th>
                <th className="py-2.5 px-4">O Que Foi Feito &amp; Detalhes</th>
                <th className="py-2.5 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {pagedLogs.map((log) => {
                const actionType = inferActionType(log);
                return (
                  <tr key={log.id} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 px-4 font-mono text-zinc-400 whitespace-nowrap">
                      {log.occurredAt.replace('T', ' ').slice(0, 16)}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-200">
                      <span className="font-semibold text-white block">{log.actorName}</span>
                      <span className="text-[10px] font-mono text-amber-300/90 block">
                        {log.actorEmail || log.actorRole}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold mr-1.5 ${
                          actionType === 'EXCLUIDO' || actionType === 'BLOQUEIO'
                            ? 'bg-red-950/70 text-red-300'
                            : actionType === 'CRIADO' || actionType === 'APROVACAO'
                              ? 'bg-emerald-950/60 text-emerald-300'
                              : 'bg-zinc-800 text-amber-300'
                        }`}
                      >
                        {actionType}
                      </span>
                      <span className="font-mono text-amber-400 block mt-0.5">{log.action}</span>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-300">
                      <span className="font-semibold text-white block">
                        {log.targetLabel || log.entityId || '—'}
                      </span>
                      <span className="text-[10px] text-zinc-500 uppercase">{log.entity}</span>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-300">
                      <div>{log.summary}</div>
                      {log.details && <div className="text-[11px] text-zinc-500 mt-0.5">{log.details}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                          log.status === 'bloqueado'
                            ? 'bg-red-950/60 text-red-400'
                            : log.status === 'alerta'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-950/50 text-emerald-400'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {pagedLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    Nenhum registro de auditoria encontrado para os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <ListPaginationBar
          currentPage={auditPage}
          totalItems={filteredAuditLogs.length}
          pageSize={auditPageSize}
          onPageChange={setAuditPage}
          itemLabel="registros de auditoria"
        />
      </section>
    </div>
  );
};
