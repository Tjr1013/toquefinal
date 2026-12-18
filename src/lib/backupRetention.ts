export interface BackupHealth {
  status: 'ok' | 'warning' | 'critical';
  hoursSinceLastBackup: number;
  retentionDays: number;
  message: string;
}

export interface BackupRetentionPolicySummary {
  tierLabel: string;
  retentionDays: number;
  status: 'ok' | 'warning' | 'critical';
  copiesTarget: string;
}

export const MULTI_YEAR_RETENTION_DAYS = 365 * 5; // 5 anos (padrão fiscal e auditoria)

/**
 * Avalia saúde da política de backup 3-2-1 com blindagem contra datas futuras
 * ou timestamps corrompidos/inválidos (NaN).
 */
export function evaluateBackupHealth(
  lastBackupIso: string | null | undefined,
  retentionDays = MULTI_YEAR_RETENTION_DAYS,
  nowMs = Date.now()
): BackupHealth {
  const safeRetention = Number.isFinite(retentionDays) && retentionDays > 0 ? Math.floor(retentionDays) : MULTI_YEAR_RETENTION_DAYS;
  if (!lastBackupIso || typeof lastBackupIso !== 'string') {
    return {
      status: 'critical',
      hoursSinceLastBackup: Infinity,
      retentionDays: safeRetention,
      message: 'Nenhum backup/checkpoint registrado ainda. Gere um ponto de restauração agora.',
    };
  }
  const parsedMs = new Date(lastBackupIso).getTime();
  if (!Number.isFinite(parsedMs) || parsedMs > nowMs + 60_000) {
    return {
      status: 'critical',
      hoursSinceLastBackup: Infinity,
      retentionDays: safeRetention,
      message: 'Data do último backup inválida ou no futuro. Exporte novo cofre validado.',
    };
  }
  const hours = Math.max(0, (nowMs - parsedMs) / (1000 * 60 * 60));
  if (hours <= 24) {
    return {
      status: 'ok',
      hoursSinceLastBackup: hours,
      retentionDays: safeRetention,
      message: `Backup recente (${hours.toFixed(1)}h atrás). Janela 24h em conformidade.`,
    };
  }
  if (hours <= 48) {
    return {
      status: 'warning',
      hoursSinceLastBackup: hours,
      retentionDays: safeRetention,
      message: `Atenção: último backup há ${hours.toFixed(1)}h. Recomendado exportar novo cofre hoje.`,
    };
  }
  return {
    status: 'critical',
    hoursSinceLastBackup: hours,
    retentionDays: safeRetention,
    message: `Crítico: último backup há ${(hours / 24).toFixed(1)} dia(s). Risco operacional em caso de falha.`,
  };
}

export function buildBackupRetention321Summary(
  lastCheckpointIso: string | null | undefined,
  hasCloudSync: boolean,
  hasLocalSnapshot: boolean,
  nowMs = Date.now()
): BackupRetentionPolicySummary[] {
  const health = evaluateBackupHealth(lastCheckpointIso, MULTI_YEAR_RETENTION_DAYS, nowMs);
  return [
    {
      tierLabel: 'Cópia 1 · Banco Local / Rollback',
      retentionDays: 30,
      status: hasLocalSnapshot ? 'ok' : health.status === 'ok' ? 'warning' : 'critical',
      copiesTarget: 'Memória local + snapshot pré-restauração',
    },
    {
      tierLabel: 'Cópia 2 · Cofre Criptografado AES-256',
      retentionDays: 365,
      status: health.status,
      copiesTarget: 'Arquivo .tfvault / SHA-256 (rotação diária)',
    },
    {
      tierLabel: 'Cópia 3 · Nuvem / Arquivo Fiscal 5 Anos',
      retentionDays: MULTI_YEAR_RETENTION_DAYS,
      status: hasCloudSync ? 'ok' : 'warning',
      copiesTarget: 'Sincronização externa / retenção de 5 anos',
    },
  ];
}
