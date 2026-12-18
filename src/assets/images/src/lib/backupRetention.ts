export interface BackupHealth {
  status: 'ok' | 'warning' | 'critical';
  hoursSinceLastBackup: number;
  retentionDays: number;
}

export function evaluateBackupHealth(
  lastBackupIso: string | null,
  retentionDays = 30,
  nowMs = Date.now()
): BackupHealth {
  if (!lastBackupIso) {
    return { status: 'critical', hoursSinceLastBackup: Infinity, retentionDays };
  }
  const parsedMs = new Date(lastBackupIso).getTime();
  if (!Number.isFinite(parsedMs) || parsedMs > nowMs + 60_000) {
    return { status: 'critical', hoursSinceLastBackup: Infinity, retentionDays };
  }
  const hours = Math.max(0, (nowMs - parsedMs) / (1000 * 60 * 60));
  if (hours <= 24) return { status: 'ok', hoursSinceLastBackup: hours, retentionDays };
  if (hours <= 48) return { status: 'warning', hoursSinceLastBackup: hours, retentionDays };
  return { status: 'critical', hoursSinceLastBackup: hours, retentionDays };
}
