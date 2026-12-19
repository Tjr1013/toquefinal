import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  DatabaseZap,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ActiveTab,
  AuditActionType,
  AuditLogEntry,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  BoutiqueSeller,
  ClientSummary,
  FinancialAccount,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
  UserProfile,
} from '../types/finance';
import {
  addDaysISO,
  formatCurrencyBRL,
  todayISO,
} from '../lib/financeEngine';
import {
  BackupRestoreMode,
  BackupRestorePreview,
  BackupRestoreReport,
  BoutiqueCheckpointEntry,
  BoutiqueVaultPayload,
  BrowserMemoryHealthReport,
  buildSanitizedDevBackupPayload,
  compactLocalMemoryStorage,
  decryptEncryptedBoutiqueVault,
  executeBackupRestoreWithRollback,
  exportEncryptedBoutiqueVault,
  inspectBackupRestoreCandidate,
  inspectBrowserMemoryStorage,
  listBoutiqueCheckpoints,
  recordBoutiqueCheckpoint,
} from '../lib/backupVault';
import {
  countSampleModelRecords,
  LocalBoutiqueState,
} from '../lib/localBoutiqueStore';
import {
  AuditChainVerificationResult,
  BoutiqueSecurityDiagnostic,
  buildAuditChainFromLogs,
  computeAuditEntriesDigest,
} from '../lib/auditEngine';
import {
  buildBackupRetention321Summary,
  evaluateBackupHealth,
} from '../lib/backupRetention';
import {
  INACTIVITY_LOCK_OPTIONS,
  InactivityLockMinutes,
} from '../lib/inactivityLock';
import {
  downloadBackupRestoreReportPdf,
  downloadGlobalActionsAuditPdf,
  downloadMonthlyExecutivePdf,
  downloadTechnicalSecurityAuditPdf,
} from '../lib/pdfReport';
import { exportFullBoutiqueWorkbook } from '../lib/excelEngine';
import { printExecutiveBoutiqueReport } from '../lib/reportExport';
import { ListPaginationBar } from './ListPaginationBar';

type HubSubTab = 'backups' | 'memoria' | 'dados_modelo' | 'auditoria' | 'relatorios';

interface BackupsMemoryHubViewProps {
  businessName: string;
  userEmail: string;
  operatorName: string;
  activeRoleLabel: string;
  isMasterAccount: boolean;
  canExportCriticalBackups: boolean;
  canResetModelData: boolean;
  canManageBackupAndAudit: boolean;
  canViewCostData: boolean;
  profile: UserProfile | null;
  diagnostic: BoutiqueSecurityDiagnostic;
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  sellers: BoutiqueSeller[];
  clientSummaries: ClientSummary[];
  alerts30to45: InstallmentComputed[];
  alertMinDays: number;
  alertMaxDays: number;
  auditLogs: AuditLogEntry[];
  currentStateForBackup: LocalBoutiqueState;
  lastRollbackMeta: { id: string; createdAt: string; reason: string } | null;
  seeding: boolean;
  onRecordAudit: (input: {
    action: string;
    actionType?: AuditActionType;
    entity: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
  }) => Promise<void>;
  onApplyRestoredState: (
    nextState: LocalBoutiqueState,
    report: BackupRestoreReport
  ) => Promise<void>;
  onRollbackLastRestore: () => Promise<void>;
  onSeedSample: () => Promise<boolean | void>;
  onClearSampleModel: () => Promise<number>;
  onResetAllSandbox?: () => Promise<void>;
  onQueryAuditLogsRange?: (startDateStr: string, endDateStr: string) => Promise<AuditLogEntry[]>;
  onNavigateTab: (tab: ActiveTab) => void;
  inactivityLockMinutes?: InactivityLockMinutes;
  onChangeInactivityLockMinutes?: (minutes: InactivityLockMinutes) => void;
  hasCloudSync?: boolean;
}

function formatBytesHuman(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferActionType(log: AuditLogEntry): AuditActionType {
  if (log.actionType) return log.actionType;
  const a = log.action.toUpperCase();
  if (a.includes('EXCLU') || a.includes('REMOV') || a.includes('ZERAR')) return 'EXCLUIDO';
  if (a.includes('ESTORN') || a.includes('ROLLBACK')) return 'ESTORNO';
  if (a.includes('BAIXA')) return 'BAIXA';
  if (a.includes('BLOQ') || a.includes('NEGAD')) return 'BLOQUEIO';
  if (a.includes('APROV') || a.includes('LIBERA')) return 'APROVACAO';
  if (a.includes('LOGIN')) return 'LOGIN';
  if (a.includes('EXPORT') || a.includes('PDF') || a.includes('BACKUP') || a.includes('COFRE')) return 'EXPORTACAO';
  if (a.includes('CRIAR') || a.includes('CADASTR') || a.includes('SEED')) return 'CRIADO';
  return 'ATUALIZADO';
}

export const BackupsMemoryHubView: React.FC<BackupsMemoryHubViewProps> = ({
  businessName,
  userEmail,
  operatorName,
  activeRoleLabel,
  isMasterAccount,
  canExportCriticalBackups,
  canResetModelData,
  canManageBackupAndAudit,
  canViewCostData,
  profile,
  diagnostic,
  metrics,
  inventoryMetrics,
  clients,
  products,
  notes,
  installments,
  accounts,
  transactions,
  appointments,
  consignments,
  sellers,
  clientSummaries,
  alerts30to45,
  alertMinDays,
  alertMaxDays,
  auditLogs,
  currentStateForBackup,
  lastRollbackMeta,
  seeding,
  onRecordAudit,
  onApplyRestoredState,
  onRollbackLastRestore,
  onSeedSample,
  onClearSampleModel,
  onResetAllSandbox,
  onQueryAuditLogsRange,
  onNavigateTab,
  inactivityLockMinutes = 10,
  onChangeInactivityLockMinutes,
  hasCloudSync = false,
}) => {
  const [subTab, setSubTab] = useState<HubSubTab>('backups');
  const today = todayISO();
  const checkpointScopeId = profile?.uid || userEmail || 'boutique';

  // Memory & Quota State
  const [browserQuotaEstimate, setBrowserQuotaEstimate] = useState<{
    usageBytes: number;
    quotaBytes: number;
  } | null>(null);
  const [checkpoints, setCheckpoints] = useState<BoutiqueCheckpointEntry[]>(() =>
    listBoutiqueCheckpoints(checkpointScopeId)
  );
  const [hubFeedback, setHubFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );

  // Critical Owner Vault & Encrypted Restore State
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restorePreview, setRestorePreview] = useState<BackupRestorePreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('mesclar');
  const [restoreAllowMismatch, setRestoreAllowMismatch] = useState(false);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [lastRestoreReport, setLastRestoreReport] = useState<BackupRestoreReport | null>(null);

  // Model Data & Wipe State
  const [modelBusy, setModelBusy] = useState(false);
  const [confirmClearModel, setConfirmClearModel] = useState(false);
  const [wipeConfirmInput, setWipeConfirmInput] = useState('');

  // Audit Filters
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStartDate, setAuditStartDate] = useState(addDaysISO(today, -30));
  const [auditEndDate, setAuditEndDate] = useState(today);
  const [auditUseDateFilter, setAuditUseDateFilter] = useState(false);
  const [auditTypeFilter, setAuditTypeFilter] = useState<'todos' | AuditActionType>('todos');
  const [remoteLogs, setRemoteLogs] = useState<AuditLogEntry[] | null>(null);
  const [queryingAudit, setQueryingAudit] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [chainVerifying, setChainVerifying] = useState(false);
  const [chainResult, setChainResult] = useState<AuditChainVerificationResult | null>(null);

  useEffect(() => {
    if (subTab === 'dados_modelo' && (!isMasterAccount || !canResetModelData)) {
      setSubTab('backups');
    }
  }, [subTab, isMasterAccount, canResetModelData]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (typeof est.usage === 'number' && typeof est.quota === 'number') {
            setBrowserQuotaEstimate({ usageBytes: est.usage, quotaBytes: est.quota });
          }
        })
        .catch(() => {
          // Storage estimate unavailable
        });
    }
  }, []);

  const memoryReport: BrowserMemoryHealthReport = useMemo(
    () => inspectBrowserMemoryStorage(currentStateForBackup),
    [currentStateForBackup]
  );

  const sampleRecordsCount = useMemo(
    () => countSampleModelRecords(currentStateForBackup),
    [currentStateForBackup]
  );

  const totalLiveRecords = useMemo(
    () =>
      clients.length +
      products.length +
      notes.length +
      installments.length +
      accounts.length +
      transactions.length +
      appointments.length +
      consignments.length +
      sellers.length,
    [clients, products, notes, installments, accounts, transactions, appointments, consignments, sellers]
  );

  const buildOwnerVaultPayload = (): BoutiqueVaultPayload => ({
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
    },
  });

  const downloadBlob = (content: string, filename: string, mime = 'application/json;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Backup Handlers ---
  const handleExportDevSanitizedBackup = async () => {
    setVaultBusy(true);
    setHubFeedback(null);
    try {
      const payload = await buildSanitizedDevBackupPayload({
        state: currentStateForBackup,
        businessName,
        exportedByRole: activeRoleLabel,
      });
      const filename = `Backup_Dev_Sanitizado_Toque_Final_${today}.dev.json`;
      downloadBlob(JSON.stringify(payload, null, 2), filename);
      setHubFeedback({
        type: 'ok',
        text: `Backup de desenvolvimento gerado (${payload.counts.products} peças, ${payload.counts.clientsAnonymized} clientes anonimizados). Todos os dados críticos e financeiros foram omitidos.`,
      });
      await onRecordAudit({
        action: 'EXPORTAR_BACKUP_DESENVOLVIMENTO',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: filename,
        summary: `Backup de desenvolvimento sanitizado gerado por ${operatorName} (${activeRoleLabel}).`,
        status: 'sucesso',
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleExportOwnerJsonVault = async () => {
    if (!canExportCriticalBackups) return;
    setVaultBusy(true);
    setHubFeedback(null);
    try {
      const payload = buildOwnerVaultPayload();
      const rawJson = JSON.stringify(payload, null, 2);
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawJson));
      const checksum = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const wrapped = JSON.stringify({ ...payload, integritySha256: checksum }, null, 2);
      const filename = `Cofre_Completo_Toque_Final_${today}.json`;
      downloadBlob(wrapped, filename);
      setHubFeedback({
        type: 'ok',
        text: `Cofre completo JSON exportado (${totalLiveRecords} registros · SHA-256 ${checksum.slice(0, 12)}...).`,
      });
      await onRecordAudit({
        action: 'BACKUP_VAULT_EXPORT',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: filename,
        summary: `Cofre completo JSON exportado pelo proprietário (${totalLiveRecords} registros).`,
        status: 'sucesso',
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleExportOwnerEncryptedVault = async () => {
    if (!canExportCriticalBackups) return;
    setVaultBusy(true);
    setHubFeedback(null);
    try {
      const payload = buildOwnerVaultPayload();
      const envelope = await exportEncryptedBoutiqueVault(payload, vaultPassphrase);
      const filename = `Cofre_AES256_Toque_Final_${today}.tfvault.json`;
      downloadBlob(JSON.stringify(envelope, null, 2), filename);
      setHubFeedback({
        type: 'ok',
        text: `Cofre criptografado AES-256-GCM gerado com sucesso (SHA-256 ${envelope.innerSha256.slice(0, 12)}...).`,
      });
      await onRecordAudit({
        action: 'COFRE_AES256_EXPORT',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: filename,
        summary: `Cofre criptografado AES-256-GCM exportado (${totalLiveRecords} registros).`,
        status: 'sucesso',
      });
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao criptografar cofre.',
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleInspectRestoreFile = async (file: File | undefined) => {
    if (!file || !canExportCriticalBackups) return;
    setHubFeedback(null);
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
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao validar arquivo de backup.',
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !canExportCriticalBackups) return;
    if (!restoreConfirmed) {
      setHubFeedback({ type: 'warn', text: 'Marque a confirmação antes de restaurar os dados.' });
      return;
    }
    setRestoreBusy(true);
    setHubFeedback(null);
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
      setHubFeedback({
        type: 'ok',
        text: `Restauração (${report.mode}) aplicada com sucesso! Snapshot de rollback: ${report.rollbackSnapshotId}.`,
      });
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro na restauração.',
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  // --- Memory & Storage Handlers ---
  const handleCreateMemoryCheckpoint = async () => {
    try {
      const counts = buildOwnerVaultPayload().counts;
      const updated = await recordBoutiqueCheckpoint(checkpointScopeId, counts);
      setCheckpoints(updated);
      setHubFeedback({
        type: 'ok',
        text: `Checkpoint SHA-256 salvo na memória local (#${updated[0].fingerprint.slice(0, 12)}).`,
      });
      await onRecordAudit({
        action: 'CHECKPOINT_MEMORIA_SHA256',
        actionType: 'EXPORTACAO',
        entity: 'backup',
        targetLabel: `#${updated[0].fingerprint.slice(0, 10)}`,
        summary: `Checkpoint de memória registrado por ${operatorName} (${totalLiveRecords} registros).`,
        status: 'sucesso',
      });
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao registrar checkpoint.',
      });
    }
  };

  const handleCompactMemory = async () => {
    const res = compactLocalMemoryStorage(checkpointScopeId);
    setCheckpoints(listBoutiqueCheckpoints(checkpointScopeId));
    setHubFeedback({
      type: 'ok',
      text:
        res.removedCheckpoints > 0
          ? `Memória compactada: ${res.removedCheckpoints} checkpoint(s) antigo(s) removido(s) (~${formatBytesHuman(res.freedBytesEstimate)} liberados).`
          : 'Memória já está otimizada — nenhum cache redundante encontrado.',
    });
    await onRecordAudit({
      action: 'COMPACTAR_MEMORIA_CACHE',
      actionType: 'ATUALIZADO',
      entity: 'backup',
      summary: `Compactação segura executada (${res.removedCheckpoints} checkpoint(s) antigo(s) podado(s)).`,
      status: 'sucesso',
    });
  };

  // --- Model Data & Cleanup Handlers ---
  const handleSeedModelAction = async () => {
    if (!isMasterAccount || !canResetModelData) {
      setHubFeedback({
        type: 'err',
        text: 'Somente a Conta Mestre (Proprietária) pode gerar dados modelo.',
      });
      return;
    }
    setModelBusy(true);
    setHubFeedback(null);
    try {
      const ok = await onSeedSample();
      if (ok === false) {
        setHubFeedback({
          type: 'err',
          text: 'A geração de dados modelo não foi confirmada (verifique permissão de Conta Mestre ou execução em andamento).',
        });
        return;
      }
      setHubFeedback({
        type: 'ok',
        text: 'Dados modelo da Boutique (Colcci, Reserva, clientes, notas, vendas, consignados, ponto e histórico anual) gerados e verificados!',
      });
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao gerar dados modelo.',
      });
    } finally {
      setModelBusy(false);
    }
  };

  const handleClearModelAction = async () => {
    if (!canResetModelData) return;
    setModelBusy(true);
    setHubFeedback(null);
    try {
      const removed = await onClearSampleModel();
      setConfirmClearModel(false);
      setHubFeedback({
        type: 'ok',
        text:
          removed > 0
            ? `Dados modelo zerados com segurança: ${removed} registro(s) de demonstração removido(s). Seus registros reais foram preservados e um snapshot de rollback foi salvo.`
            : 'Nenhum dado modelo ativo foi encontrado para remover.',
      });
    } catch (err) {
      setHubFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao zerar dados modelo.',
      });
    } finally {
      setModelBusy(false);
    }
  };

  const handleFullSandboxWipe = async () => {
    if (!canResetModelData || !onResetAllSandbox) return;
    if (wipeConfirmInput.trim().toUpperCase() !== 'ZERAR') {
      setHubFeedback({
        type: 'warn',
        text: 'Digite ZERAR exatamente para confirmar a limpeza total com snapshot de rollback.',
      });
      return;
    }
    setModelBusy(true);
    setHubFeedback(null);
    try {
      await onResetAllSandbox();
      setWipeConfirmInput('');
      setHubFeedback({
        type: 'ok',
        text: 'Base zerada para estado limpo. Um snapshot automático de rollback foi salvo antes da limpeza.',
      });
    } finally {
      setModelBusy(false);
    }
  };

  // --- Audit Filtering ---
  const auditSource = useMemo(() => {
    const base = remoteLogs ?? auditLogs;
    if (canManageBackupAndAudit) return base;
    // Employees see only their own non-critical operational events
    return base.filter(
      (l) =>
        (l.actorEmail && l.actorEmail.toLowerCase() === userEmail.toLowerCase()) ||
        l.entity === 'backup'
    );
  }, [remoteLogs, auditLogs, canManageBackupAndAudit, userEmail]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const startMs = auditUseDateFilter ? Date.parse(`${auditStartDate}T00:00:00.000Z`) : null;
    const endMs = auditUseDateFilter ? Date.parse(`${auditEndDate}T23:59:59.999Z`) : null;
    return [...auditSource]
      .sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || ''))
      .filter((log) => {
        const t = inferActionType(log);
        if (auditTypeFilter !== 'todos' && t !== auditTypeFilter) return false;
        if (auditUseDateFilter && startMs !== null && endMs !== null) {
          const lm = Date.parse(log.occurredAt || '');
          if (Number.isFinite(lm) && (lm < startMs || lm > endMs)) return false;
        }
        if (q) {
          return (
            log.action.toLowerCase().includes(q) ||
            log.summary.toLowerCase().includes(q) ||
            log.actorName.toLowerCase().includes(q) ||
            (log.targetLabel || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [auditSource, auditSearch, auditTypeFilter, auditUseDateFilter, auditStartDate, auditEndDate]);

  const auditPageSize = 10;
  const pagedAudit = useMemo(() => {
    const start = (auditPage - 1) * auditPageSize;
    return filteredAudit.slice(start, start + auditPageSize);
  }, [filteredAudit, auditPage]);

  const handleExportNonCriticalCatalogCsv = async () => {
    const header = canViewCostData
      ? ['SKU', 'CodigoBarras', 'Nome', 'Marca', 'Colecao', 'Tam', 'Cor', 'Qtd', 'PrecoVenda', 'Custo']
      : ['SKU', 'CodigoBarras', 'Nome', 'Marca', 'Colecao', 'Tam', 'Cor', 'Qtd', 'PrecoVenda'];
    const esc = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = products.map((p) => {
      const base: Array<string | number | undefined> = [p.sku, p.barcode, p.name, p.brand, p.collection, p.size, p.color, p.stockQty, p.salePrice];
      if (canViewCostData) base.push(p.costPrice);
      return base.map(esc).join(';');
    });
    downloadBlob(['\uFEFF' + header.join(';'), ...rows].join('\n'), `Catalogo_Operacional_${today}.csv`, 'text/csv;charset=utf-8');
    await onRecordAudit({
      action: 'EXPORTAR_CATALOGO_OPERACIONAL_CSV',
      actionType: 'EXPORTACAO',
      entity: 'products',
      summary: `Catálogo operacional exportado em CSV (${products.length} peças).`,
      status: 'sucesso',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <HardDrive className="w-4 h-4" />
            <span>Central de Backups, Memória, Auditorias &amp; Dados Modelo</span>
          </div>
          <h2 className="font-display text-xl font-bold text-white">
            Cofre Seguro, Armazenamento &amp; Exportações
          </h2>
          <p className="text-xs text-zinc-400">
            {canExportCriticalBackups
              ? 'Perfil Proprietário autenticado · Acesso irrestrito a backups críticos, cofre AES-256, auditoria global e limpeza de base modelo.'
              : `Perfil ${activeRoleLabel} · Acesso liberado para Backups de Desenvolvimento Sanitizados, Checkpoints de Memória e Exportações não críticas.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isMasterAccount && (
            <button
              type="button"
              onClick={() => onNavigateTab('governance')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              Acessos &amp; PIN Mestre
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCreateMemoryCheckpoint()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Checkpoint SHA-256
          </button>
        </div>
      </div>

      {/* Top KPI Strip (Tabular Numerals, Single Elevation) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Registros Totais na Loja</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {totalLiveRecords}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {sampleRecordsCount > 0
              ? `${sampleRecordsCount} registro(s) modelo detectado(s)`
              : 'Base 100% operacional'}
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Memória Local Ocupada</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-1">
            {formatBytesHuman(memoryReport.localStorageUsedBytes)}
          </p>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {memoryReport.localStorageUsagePct}% da cota segura (5 MB)
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Saúde &amp; Integridade</p>
          <p
            className={`font-mono tabular-nums text-2xl font-bold mt-1 ${
              memoryReport.healthStatus === 'otimo'
                ? 'text-emerald-400'
                : memoryReport.healthStatus === 'atencao'
                  ? 'text-amber-400'
                  : 'text-red-400'
            }`}
          >
            {canManageBackupAndAudit ? `${diagnostic.healthScorePct}%` : 'Íntegro'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {memoryReport.anomalies.orphanInstallments +
              memoryReport.anomalies.negativeStockProducts +
              memoryReport.anomalies.duplicateRecordCodes}{' '}
            anomalia(s) estrutural(is)
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Trilha &amp; Checkpoints</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {auditSource.length} <span className="text-sm font-normal text-zinc-500">/ {checkpoints.length}</span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">Eventos auditados · Hashes SHA-256</p>
        </div>
      </div>

      {/* Feedback Banner */}
      {hubFeedback && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs flex items-center gap-2.5 ${
            hubFeedback.type === 'ok'
              ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
              : hubFeedback.type === 'warn'
                ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                : 'bg-red-950/50 border-red-700/60 text-red-200'
          }`}
        >
          {hubFeedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>{hubFeedback.text}</span>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#111114] border border-zinc-800 rounded-xl">
        {(
          [
            { id: 'backups', label: 'Backups & Cofre' },
            { id: 'memoria', label: 'Memória & Armazenamento' },
            ...(isMasterAccount && canResetModelData
              ? [{ id: 'dados_modelo', label: 'Dados Modelo & Limpeza' }]
              : []),
            { id: 'auditoria', label: 'Auditorias' },
            { id: 'relatorios', label: 'Relatórios & Exportações' },
          ] as { id: HubSubTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              subTab === tab.id
                ? 'bg-red-600 text-white'
                : 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: BACKUPS & COFRE */}
      {subTab === 'backups' && (() => {
        const latestCheckpointIso = checkpoints[0]?.createdAt || null;
        const retentionHealth = evaluateBackupHealth(latestCheckpointIso);
        const retention321 = buildBackupRetention321Summary(
          latestCheckpointIso,
          hasCloudSync,
          Boolean(lastRollbackMeta)
        );
        return (
        <div className="space-y-6">
          {/* Política 3-2-1 & Auto-bloqueio por Inatividade */}
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Política 3-2-1 · Retenção 5 Anos
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    retentionHealth.status === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : retentionHealth.status === 'warning'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-red-500/15 text-red-400'
                  }`}
                >
                  {retentionHealth.status === 'ok'
                    ? 'Em conformidade'
                    : retentionHealth.status === 'warning'
                    ? 'Atenção >24h'
                    : 'Ação necessária'}
                </span>
              </div>
              <p className="text-xs text-zinc-400">{retentionHealth.message}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {retention321.map((tier) => (
                  <div
                    key={tier.tierLabel}
                    className="bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200 truncate">{tier.tierLabel}</span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          tier.status === 'ok'
                            ? 'bg-emerald-400'
                            : tier.status === 'warning'
                            ? 'bg-amber-400'
                            : 'bg-red-500'
                        }`}
                      />
                    </div>
                    <p className="text-zinc-500 mt-0.5">{tier.copiesTarget}</p>
                  </div>
                ))}
              </div>
            </div>

            {onChangeInactivityLockMinutes && (
              <div className="xl:w-64 shrink-0 bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    Auto-bloqueio PIN
                  </span>
                  <span className="font-mono text-[11px] text-amber-400">
                    {inactivityLockMinutes === 0 ? 'Off' : `${inactivityLockMinutes}m`}
                  </span>
                </div>
                <select
                  value={inactivityLockMinutes}
                  onChange={(e) =>
                    onChangeInactivityLockMinutes(Number(e.target.value) as InactivityLockMinutes)
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white focus:border-amber-400"
                >
                  {INACTIVITY_LOCK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-zinc-500">
                  Bloqueia o balcão automaticamente por inatividade quando o PIN está ativo.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Employee / Safe Dev Backup Card (Always available to Staff AND Owner) */}
          <div className="lg:col-span-5 bg-[#111114] border border-emerald-700/40 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-emerald-400" />
                <h3 className="font-display text-base font-bold text-white">
                  Backup de Desenvolvimento (Sanitizado)
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-emerald-400">Liberado à Equipe</span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Gera um pacote estrutural seguro (<code className="font-mono text-zinc-300">.dev.json</code>) para testes, layout e homologação. Remove automaticamente CPF/CNPJ, telefones, e-mails, endereços, saldos bancários, custos de compra, promissórias e auditorias.
            </p>

            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between text-zinc-300">
                <span>Peças de catálogo (sem custo)</span>
                <span className="font-mono tabular-nums text-white">{products.length}</span>
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Clientes anonimizados (aliases)</span>
                <span className="font-mono tabular-nums text-white">{clients.length}</span>
              </div>
              <div className="flex justify-between text-zinc-300">
                <span>Lookbooks &amp; Kits</span>
                <span className="font-mono tabular-nums text-white">
                  {currentStateForBackup.lookbooks.length + currentStateForBackup.productKits.length}
                </span>
              </div>
              <div className="flex justify-between text-emerald-400 pt-1 border-t border-zinc-800">
                <span>Dados críticos (PII, Caixa, DRE)</span>
                <span className="font-mono font-semibold">Omitidos 100%</span>
              </div>
            </div>

            <button
              type="button"
              disabled={vaultBusy}
              onClick={() => void handleExportDevSanitizedBackup()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
            >
              <Download className="w-4 h-4" />
              Exportar Backup de Desenvolvimento (.dev.json)
            </button>
          </div>

          {/* Owner-Only Critical Backups & Encrypted Restore */}
          <div className="lg:col-span-7 bg-[#111114] border border-amber-500/40 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-base font-bold text-white">
                  Cofre Crítico de Produção &amp; Restauração
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-amber-400">
                Exclusivo Proprietário
              </span>
            </div>

            {!canExportCriticalBackups ? (
              <div className="bg-red-950/30 border border-red-700/50 rounded-xl p-5 space-y-2 text-xs text-red-200">
                <p className="font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                  Área Protegida — Somente Conta Mestre / Proprietário
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  Backups completos contendo CPF/CNPJ de clientes, lançamentos financeiros, promissórias, turnos de caixa e restauração sobre a base real são acessíveis exclusivamente pelo proprietário. Utilize o card ao lado para gerar seu backup sanitizado de desenvolvimento.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={vaultBusy}
                    onClick={() => void handleExportOwnerJsonVault()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                  >
                    <FileJson className="w-4 h-4 text-amber-400" />
                    Exportar Cofre Completo (.json + SHA-256)
                  </button>

                  {lastRollbackMeta && (
                    <button
                      type="button"
                      onClick={() => void onRollbackLastRestore()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:bg-red-700 hover:text-white rounded-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reverter Rollback ({lastRollbackMeta.createdAt.slice(11, 16)})
                    </button>
                  )}
                </div>

                <div className="pt-3 border-t border-zinc-800 space-y-2.5">
                  <p className="text-xs font-semibold text-amber-300">
                    Cofre Criptografado AES-256-GCM (.tfvault.json)
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="password"
                      value={vaultPassphrase}
                      onChange={(e) => setVaultPassphrase(e.target.value)}
                      placeholder="Frase-senha forte (mín. 6 caracteres)"
                      className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                    />
                    <button
                      type="button"
                      disabled={vaultBusy}
                      onClick={() => void handleExportOwnerEncryptedVault()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Gerar .tfvault.json AES-256
                    </button>
                  </div>
                </div>

                {/* Real Restore Wizard */}
                <div className="pt-3 border-t border-zinc-800 space-y-3">
                  <p className="text-xs font-semibold text-white">
                    Restauração Real com Pré-Visualização &amp; Rollback Automático
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="password"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      placeholder="Frase-senha (apenas para .tfvault.json)"
                      className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      {restoreBusy ? 'Validando...' : 'Inspecionar Arquivo'}
                      <input
                        type="file"
                        accept=".json,.tfvault.json"
                        className="hidden"
                        onChange={(e) => void handleInspectRestoreFile(e.target.files?.[0])}
                      />
                    </label>
                  </div>

                  {restorePreview && (
                    <div className="bg-[#18181B] border border-amber-500/40 rounded-xl p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                        <div>
                          <p className="font-bold text-white">
                            {restorePreview.businessName} · {restorePreview.totalBackupRecords} registros
                          </p>
                          <p className="font-mono text-[11px] text-zinc-400">
                            SHA-256: {restorePreview.checksumSha256.slice(0, 16)}...
                          </p>
                        </div>
                        <span
                          className={`font-semibold ${
                            restorePreview.ownershipMatches ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {restorePreview.ownershipMatches ? 'Loja Verificada' : 'Loja Divergente'}
                        </span>
                      </div>

                      {restorePreview.ownershipWarning && (
                        <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/40 text-[11px] text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={restoreAllowMismatch}
                            onChange={(e) => setRestoreAllowMismatch(e.target.checked)}
                            className="mt-0.5 accent-red-600"
                          />
                          <span>{restorePreview.ownershipWarning} Autorizar restauração mesmo assim.</span>
                        </label>
                      )}

                      <div className="max-h-36 overflow-y-auto border border-zinc-800 rounded-lg">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-[#111114] text-zinc-400">
                            <tr>
                              <th className="py-1.5 px-3">Coleção</th>
                              <th className="py-1.5 px-3 text-right">Atual</th>
                              <th className="py-1.5 px-3 text-right">Backup</th>
                              <th className="py-1.5 px-3 text-right">Novos</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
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

                      <div className="flex flex-wrap gap-4">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={restoreMode === 'mesclar'}
                            onChange={() => setRestoreMode('mesclar')}
                            className="accent-red-600"
                          />
                          <span>Mesclar faltantes</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={restoreMode === 'substituir'}
                            onChange={() => setRestoreMode('substituir')}
                            className="accent-red-600"
                          />
                          <span className="text-red-300">Substituir tudo (gera rollback antes)</span>
                        </label>
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300">
                        <input
                          type="checkbox"
                          checked={restoreConfirmed}
                          onChange={(e) => setRestoreConfirmed(e.target.checked)}
                          className="accent-red-600"
                        />
                        <span>Confirmo executar a restauração após checar as contagens e o SHA-256.</span>
                      </label>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setRestorePreview(null)}
                          className="px-3 py-1.5 border border-zinc-700 text-zinc-300 rounded-lg"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={
                            restoreBusy ||
                            !restoreConfirmed ||
                            (!restorePreview.ownershipMatches && !restoreAllowMismatch)
                          }
                          onClick={() => void handleConfirmRestore()}
                          className="px-4 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white font-semibold rounded-lg"
                        >
                          Executar Restauração
                        </button>
                      </div>
                    </div>
                  )}

                  {lastRestoreReport && (
                    <div className="p-3 rounded-lg bg-emerald-950/45 border border-emerald-700/50 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
                      <span>
                        Restauração ({lastRestoreReport.mode}) concluída · Snapshot {lastRestoreReport.rollbackSnapshotId}.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBackupRestoreReportPdf({
                            businessName,
                            operatorEmail: userEmail,
                            report: lastRestoreReport,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 bg-amber-400 text-black font-semibold rounded"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        PDF Restauração
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        </div>
        );
      })()}

      {/* SUBTAB 2: MEMÓRIA & ARMAZENAMENTO */}
      {subTab === 'memoria' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Uso de Memória por Módulo ({formatBytesHuman(memoryReport.totalStateBytes)})
                </h3>
                <p className="text-xs text-zinc-400">
                  {browserQuotaEstimate
                    ? `Armazenamento global do navegador: ${formatBytesHuman(browserQuotaEstimate.usageBytes)} de ${formatBytesHuman(browserQuotaEstimate.quotaBytes)}`
                    : `Cota segura localStorage: ${formatBytesHuman(memoryReport.localStorageUsedBytes)} / 5.00 MB`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCompactMemory()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Compactar Cache Seguro
              </button>
            </div>

            <div className="h-2.5 bg-[#18181B] rounded-full overflow-hidden border border-zinc-800">
              <div
                className={`h-full rounded-full ${
                  memoryReport.localStorageUsagePct >= 85
                    ? 'bg-red-600'
                    : memoryReport.localStorageUsagePct >= 60
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(4, memoryReport.localStorageUsagePct)}%` }}
              />
            </div>

            <div className="overflow-x-auto border border-zinc-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#141418] text-zinc-400 border-b border-zinc-800">
                    <th className="py-2 px-3">Coleção / Módulo</th>
                    <th className="py-2 px-3 text-right">Registros</th>
                    <th className="py-2 px-3 text-right">Memória</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {memoryReport.collections.slice(0, 12).map((col) => (
                    <tr key={col.key} className="hover:bg-zinc-900/40">
                      <td className="py-2 px-3 text-zinc-200">{col.label}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                        {col.recordsCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-300">
                        {formatBytesHuman(col.bytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-400" />
                Verificador de Integridade Estrutural
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-300">Parcelas órfãs (sem nota pai)</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      memoryReport.anomalies.orphanInstallments > 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {memoryReport.anomalies.orphanInstallments}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-300">Códigos de ficha duplicados</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      memoryReport.anomalies.duplicateRecordCodes > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    {memoryReport.anomalies.duplicateRecordCodes}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-zinc-800">
                  <span className="text-zinc-300">Produtos com estoque negativo</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      memoryReport.anomalies.negativeStockProducts > 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {memoryReport.anomalies.negativeStockProducts}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-zinc-300">Registros sem ID válido</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      memoryReport.anomalies.missingIdsCount > 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {memoryReport.anomalies.missingIdsCount}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Checkpoints SHA-256 Locais ({checkpoints.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCreateMemoryCheckpoint()}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-amber-400 text-black rounded"
                >
                  + Registrar
                </button>
              </div>
              {checkpoints.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Nenhum checkpoint salvo ainda. Clique em + Registrar para selar as contagens atuais.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                  {checkpoints.map((cp) => (
                    <div
                      key={cp.id}
                      className="bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-amber-300">
                        {cp.createdAt.slice(0, 16).replace('T', ' ')} · #{cp.fingerprint.slice(0, 8)}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400 text-[11px]">
                        {cp.counts.clients}c · {cp.counts.products}p · {cp.counts.notes}n
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: DADOS MODELO & LIMPEZA */}
      {subTab === 'dados_modelo' && isMasterAccount && canResetModelData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#111114] border border-amber-500/40 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <DatabaseZap className="w-5 h-5 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                Gerar Base Modelo da Boutique (Demonstração)
              </h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Preenche rapidamente a loja com peças Colcci, Reserva e Toque Final, 3 clientes com histórico e medidas, notas promissórias com parcelas, consignados, agenda VIP e séries comparativas do ano anterior para demonstrações e testes.
            </p>
            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3.5 text-xs flex items-center justify-between">
              <span className="text-zinc-300">Registros modelo detectados atualmente</span>
              <span className="font-mono tabular-nums font-bold text-amber-400">
                {sampleRecordsCount} registro(s)
              </span>
            </div>
            {!isMasterAccount || !canResetModelData ? (
              <div className="p-4 rounded-xl bg-red-950/30 border border-red-700/50 text-xs text-red-200">
                Apenas a Conta Mestre (Proprietária) pode gerar dados modelo ou demonstração.
              </div>
            ) : (
              <button
                type="button"
                disabled={seeding || modelBusy}
                onClick={() => void handleSeedModelAction()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg"
              >
                <DatabaseZap className="w-4 h-4" />
                {seeding || modelBusy ? 'Gerando Base Modelo...' : 'Gerar Dados Modelo'}
              </button>
            )}
          </div>

          <div className="lg:col-span-6 bg-[#111114] border border-red-600/40 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-400" />
                <h3 className="font-display text-base font-bold text-white">
                  Zerar Dados Modelo &amp; Reinício Seguro
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-red-400">Exclusivo Proprietário</span>
            </div>

            {!canResetModelData ? (
              <div className="p-4 rounded-xl bg-red-950/30 border border-red-700/50 text-xs text-red-200">
                Apenas o proprietário pode zerar dados modelo ou limpar a base operacional, garantindo proteção contra remoção acidental de vendas ou cadastros reais.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-4 space-y-3">
                  <p className="text-xs font-semibold text-white">
                    1. Zerar Apenas Registros Modelo (Preserva Dados Reais)
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Remove exclusivamente os clientes, peças, notas e transações gerados pelo botão de modelo, preservando todos os seus cadastros reais e criando um snapshot de rollback automático antes.
                  </p>
                  {!confirmClearModel ? (
                    <button
                      type="button"
                      disabled={modelBusy || sampleRecordsCount === 0}
                      onClick={() => setConfirmClearModel(true)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg"
                    >
                      Zerar Dados Modelo ({sampleRecordsCount})
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={modelBusy}
                        onClick={() => void handleClearModelAction()}
                        className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        {modelBusy ? 'Removendo...' : 'Confirmar Remoção dos Dados Modelo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearModel(false)}
                        className="px-3 py-2 text-xs text-zinc-300 border border-zinc-700 rounded-lg"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>

                {onResetAllSandbox && (
                  <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-red-300">
                      2. Zerar Toda a Base Local (Sandbox Limpo com Rollback)
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Salva um snapshot completo de segurança na memória e limpa todas as coleções locais para iniciar do zero absoluto.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={wipeConfirmInput}
                        onChange={(e) => setWipeConfirmInput(e.target.value)}
                        placeholder="Digite ZERAR"
                        className="w-36 px-3 py-1.5 text-xs font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                      />
                      <button
                        type="button"
                        disabled={modelBusy || wipeConfirmInput.trim().toUpperCase() !== 'ZERAR'}
                        onClick={() => void handleFullSandboxWipe()}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-40 rounded-lg"
                      >
                        Zerar Base Completa
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: AUDITORIAS */}
      {subTab === 'auditoria' && (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-zinc-800 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  {canManageBackupAndAudit
                    ? `Auditoria Completa de Segurança & Movimentos (${filteredAudit.length})`
                    : `Seus Registros Operacionais & Backups (${filteredAudit.length})`}
                </h3>
                <p className="text-xs text-zinc-400">
                  {canManageBackupAndAudit
                    ? 'Rastreamento completo de quem adicionou, editou, excluiu ou exportou dados.'
                    : 'Logs críticos da proprietária e de outras colaboradoras permanecem protegidos.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={chainVerifying}
                  onClick={async () => {
                    setChainVerifying(true);
                    try {
                      const { verification } = await buildAuditChainFromLogs(filteredAudit);
                      setChainResult(verification);
                    } finally {
                      setChainVerifying(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-[#18181B] border border-emerald-700/50 hover:border-emerald-400 disabled:opacity-50 rounded-lg"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {chainVerifying ? 'Verificando...' : 'Verificar Cadeia SHA-256'}
                </button>
                {canManageBackupAndAudit && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTechnicalSecurityAuditPdf({
                          businessName,
                          operatorEmail: userEmail,
                          diagnostic,
                          auditLogsCount: auditLogs.length,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                      PDF Segurança Técnica
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const digest = await computeAuditEntriesDigest(filteredAudit, `${businessName}:${today}`);
                        downloadGlobalActionsAuditPdf({
                          businessName,
                          operatorEmail: userEmail,
                          startDateStr: auditUseDateFilter ? auditStartDate : today,
                          endDateStr: auditUseDateFilter ? auditEndDate : today,
                          filtersSummary: `Hub Backups (${filteredAudit.length} registros)`,
                          fingerprintSha256: digest,
                          logs: filteredAudit,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      PDF Global Auditoria
                    </button>
                  </>
                )}
              </div>
            </div>

            {chainResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                  chainResult.valid
                    ? 'bg-emerald-950/30 border-emerald-700/40 text-emerald-300'
                    : 'bg-red-950/30 border-red-700/40 text-red-300'
                }`}
              >
                <span>
                  {chainResult.valid
                    ? `Cadeia imutável íntegra (${chainResult.checkedCount} eventos encadeados via SHA-256).`
                    : chainResult.reason || 'Falha na verificação da cadeia SHA-256.'}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  Head: {chainResult.chainHeadHash.slice(0, 16)}…
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="Buscar ação, autor ou item..."
                  className="w-full pl-8 pr-3 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <select
                value={auditTypeFilter}
                onChange={(e) => {
                  setAuditTypeFilter(e.target.value as 'todos' | AuditActionType);
                  setAuditPage(1);
                }}
                className="px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                <option value="todos">Todos os tipos</option>
                <option value="CRIADO">Criações</option>
                <option value="ATUALIZADO">Edições</option>
                <option value="EXCLUIDO">Exclusões</option>
                <option value="EXPORTACAO">Backups &amp; Exports</option>
                <option value="BLOQUEIO">Bloqueios</option>
              </select>
              <input
                type="date"
                value={auditStartDate}
                onChange={(e) => setAuditStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={auditEndDate}
                  onChange={(e) => setAuditEndDate(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
                <button
                  type="button"
                  disabled={queryingAudit}
                  onClick={async () => {
                    setAuditUseDateFilter(true);
                    setAuditPage(1);
                    if (onQueryAuditLogsRange && canManageBackupAndAudit) {
                      setQueryingAudit(true);
                      try {
                        setRemoteLogs(await onQueryAuditLogsRange(auditStartDate, auditEndDate));
                      } finally {
                        setQueryingAudit(false);
                      }
                    }
                  }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg whitespace-nowrap"
                >
                  Filtrar
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                  <th className="py-2.5 px-4">Data / Hora</th>
                  <th className="py-2.5 px-4">Responsável</th>
                  <th className="py-2.5 px-4">Ação</th>
                  <th className="py-2.5 px-4">Resumo</th>
                  <th className="py-2.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {pagedAudit.map((l) => (
                  <tr key={l.id} className="hover:bg-zinc-900/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                      {l.occurredAt.replace('T', ' ').slice(0, 16)}
                    </td>
                    <td className="py-2.5 px-4 text-white font-medium">{l.actorName}</td>
                    <td className="py-2.5 px-4 font-mono text-amber-300">{l.action}</td>
                    <td className="py-2.5 px-4 text-zinc-300">{l.summary}</td>
                    <td className="py-2.5 px-4 text-center uppercase text-[10px] font-bold">
                      <span
                        className={
                          l.status === 'bloqueado'
                            ? 'text-red-400'
                            : l.status === 'alerta'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }
                      >
                        {l.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {pagedAudit.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-zinc-500">
                      Nenhum evento encontrado para o filtro selecionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <ListPaginationBar
            currentPage={auditPage}
            totalItems={filteredAudit.length}
            pageSize={auditPageSize}
            onPageChange={setAuditPage}
            itemLabel="eventos"
          />
        </div>
      )}

      {/* SUBTAB 5: RELATÓRIOS & EXPORTAÇÕES */}
      {subTab === 'relatorios' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              Exportação Operacional de Catálogo
            </h3>
            <p className="text-xs text-zinc-400">
              Planilha CSV com SKUs, códigos EAN-13, estoque atual e preços de venda{canViewCostData ? ' (inclui custo)' : ' (custos ocultos pela alçada)'}.
            </p>
            <button
              type="button"
              onClick={() => void handleExportNonCriticalCatalogCsv()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Catálogo (.csv)
            </button>
          </div>

          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              Pacote de Desenvolvimento Seguro
            </h3>
            <p className="text-xs text-zinc-400">
              Snapshot sanitizado em JSON para testes e homologação sem dados sensíveis de clientes ou caixa.
            </p>
            <button
              type="button"
              onClick={() => void handleExportDevSanitizedBackup()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <Archive className="w-4 h-4" />
              Baixar .dev.json Sanitizado
            </button>
          </div>

          {canExportCriticalBackups ? (
            <>
              <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Planilha Completa da Boutique (.xlsx)
                </h3>
                <p className="text-xs text-zinc-400">
                  Exportação completa de notas, parcelas, clientes, transações DRE, estoque e atendimentos.
                </p>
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
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Baixar Excel Completo (.xlsx)
                </button>
              </div>

              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Relatório Executivo Mensal (.pdf)
                </h3>
                <p className="text-xs text-zinc-400">
                  PDF consolidado com faturamento, inadimplência, estoque e clientes em atraso crítico.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    downloadMonthlyExecutivePdf({
                      businessName,
                      metrics,
                      inventoryMetrics,
                      alerts30to45,
                      clientSummaries,
                      alertMinDays,
                      alertMaxDays,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  Baixar PDF Executivo
                </button>
              </div>

              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Impressão Direta Gerencial
                </h3>
                <p className="text-xs text-zinc-400">
                  Gera versão formatada para impressão física ou arquivamento gerencial da boutique.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    printExecutiveBoutiqueReport({
                      businessName,
                      metrics,
                      inventoryMetrics,
                      alerts30to45,
                      clientSummaries,
                      alertMinDays,
                      alertMaxDays,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-red-500 rounded-lg"
                >
                  <Printer className="w-4 h-4" />
                  Imprimir Relatório
                </button>
              </div>

              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white">
                  Comparativo Anual YoY &amp; DRE
                </h3>
                <p className="text-xs text-zinc-400">
                  Acesse os gráficos comparativos de anos anteriores e faturamento anual bruto e líquido.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('annual')}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                >
                  <FileText className="w-4 h-4 text-amber-400" />
                  Abrir Comparativos Anuais
                </button>
              </div>
            </>
          ) : (
            <div className="bg-[#111114] border border-red-700/40 rounded-xl p-5 space-y-2 text-xs text-zinc-300">
              <p className="font-bold text-white flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-red-400" />
                Relatórios Financeiros Restritos
              </p>
              <p className="text-zinc-400">
                Exportações de DRE, planilhas financeiras completas e PDFs executivos de inadimplência são liberadas exclusivamente para a conta do proprietário.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
