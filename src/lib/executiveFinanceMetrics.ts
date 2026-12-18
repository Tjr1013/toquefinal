export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateBreakEven(fixedCosts: number, contributionMarginRatio: number): number {
  if (!Number.isFinite(fixedCosts) || fixedCosts <= 0) return 0;
  if (!Number.isFinite(contributionMarginRatio) || contributionMarginRatio <= 0) return 0;
  return roundCurrency(fixedCosts / contributionMarginRatio);
}

export function calculateGMROI(grossMarginValue: number, averageInventoryCost: number): number {
  if (
    !Number.isFinite(grossMarginValue) ||
    !Number.isFinite(averageInventoryCost) ||
    averageInventoryCost <= 0
  ) {
    return 0;
  }
  return roundCurrency(grossMarginValue / averageInventoryCost);
}

export interface ReceivableAgingItem {
  amount: number;
  dueDateIso: string; // YYYY-MM-DD
}

export interface FourBucketAgingList {
  d1_15: number;
  d16_30: number;
  d31_60: number;
  d60_plus: number;
  totalOverdue: number;
  countOverdue: number;
}

/**
 * Aging List de 4 faixas (1–15, 16–30, 31–60 e +60 dias) com proteção contra
 * datas inválidas, valores negativos e NaN silencioso.
 */
export function buildAgingList(
  items: ReceivableAgingItem[],
  refDate = new Date()
): FourBucketAgingList {
  const refUtc = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());
  const buckets: FourBucketAgingList = {
    d1_15: 0,
    d16_30: 0,
    d31_60: 0,
    d60_plus: 0,
    totalOverdue: 0,
    countOverdue: 0,
  };

  for (const item of items) {
    if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
    const datePart = typeof item.dueDateIso === 'string' ? item.dueDateIso.slice(0, 10) : '';
    if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) continue;
    const dueDate = new Date(`${datePart}T00:00:00Z`);
    const dueUtc = dueDate.getTime();
    if (!Number.isFinite(dueUtc) || dueDate.toISOString().slice(0, 10) !== datePart) continue;

    const daysLate = Math.floor((refUtc - dueUtc) / (1000 * 60 * 60 * 24));
    if (daysLate < 1) continue;

    buckets.countOverdue += 1;
    buckets.totalOverdue = roundCurrency(buckets.totalOverdue + item.amount);
    if (daysLate <= 15) buckets.d1_15 = roundCurrency(buckets.d1_15 + item.amount);
    else if (daysLate <= 30) buckets.d16_30 = roundCurrency(buckets.d16_30 + item.amount);
    else if (daysLate <= 60) buckets.d31_60 = roundCurrency(buckets.d31_60 + item.amount);
    else buckets.d60_plus = roundCurrency(buckets.d60_plus + item.amount);
  }
  return buckets;
}
