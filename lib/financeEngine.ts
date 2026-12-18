import {
  AccountBalanceSummary,
  AgingBucket,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiquePricingCalculation,
  BoutiqueProduct,
  ClientDelinquencyRiskItem,
  ClientSummary,
  CostType,
  DelinquencyRiskLevel,
  DelinquencyRiskSummary,
  EfficiencyTipItem,
  FinancialAccount,
  FinancialHealthMonthPoint,
  FinancialMetrics,
  FinancialTransaction,
  Installment,
  InstallmentComputed,
  PromissoryNote,
  SellerPerformancePoint,
  StockControlRow,
  ThreeMonthCashFlowPoint,
} from '../types/finance';

export function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function normalizeWhatsappDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function formatWhatsappDisplay(phone: string): string {
  const raw = String(phone || '').replace(/\D/g, '');
  const local = raw.startsWith('55') && raw.length >= 12 ? raw.slice(2) : raw;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return phone || 'Não informado';
}

export function buildWhatsappLink(phone: string, message: string): string {
  const digits = normalizeWhatsappDigits(phone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function computeStockControlRows(products: BoutiqueProduct[]): StockControlRow[] {
  return products
    .map((product) => {
      const targetQty = Math.max(1, product.minStockQty * 2 || 4);
      const deficitQty = Math.max(0, product.minStockQty - product.stockQty);
      const replenishmentQty = Math.max(0, targetQty - product.stockQty);
      const replenishmentCost = roundCurrency(replenishmentQty * product.costPrice);
      const coveragePct = Math.min(100, Math.round((product.stockQty / targetQty) * 100));
      const markupPct =
        product.costPrice > 0 ? ((product.salePrice - product.costPrice) / product.costPrice) * 100 : 0;
      const marginPct =
        product.salePrice > 0 ? ((product.salePrice - product.costPrice) / product.salePrice) * 100 : 0;

      let stockStatus: StockControlRow['stockStatus'] = 'saudavel';
      if (product.stockQty <= 0) stockStatus = 'esgotado';
      else if (product.stockQty < product.minStockQty) stockStatus = 'critico';
      else if (product.stockQty === product.minStockQty) stockStatus = 'baixo';

      return {
        product,
        stockStatus,
        deficitQty,
        replenishmentCost,
        coveragePct,
        markupPct,
        marginPct,
      };
    })
    .sort((a, b) => {
      const rank = { esgotado: 0, critico: 1, baixo: 2, saudavel: 3 };
      return rank[a.stockStatus] - rank[b.stockStatus] || a.product.stockQty - b.product.stockQty;
    });
}

export function computeBoutiqueInventoryMetrics(
  products: BoutiqueProduct[]
): BoutiqueInventoryMetrics {
  let totalPiecesInStock = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let inventoryCostValue = 0;
  let inventoryRetailValue = 0;
  let markupSum = 0;
  let marginSum = 0;
  let validCostCount = 0;
  let replenishmentTotalCost = 0;
  let healthyCount = 0;

  for (const p of products) {
    totalPiecesInStock += p.stockQty;
    if (p.stockQty <= 0) outOfStockCount += 1;
    if (p.stockQty <= p.minStockQty) {
      lowStockCount += 1;
      const targetQty = Math.max(1, p.minStockQty * 2 || 4);
      replenishmentTotalCost += Math.max(0, targetQty - p.stockQty) * p.costPrice;
    } else {
      healthyCount += 1;
    }
    inventoryCostValue += p.costPrice * p.stockQty;
    inventoryRetailValue += p.salePrice * p.stockQty;
    if (p.costPrice > 0) {
      markupSum += ((p.salePrice - p.costPrice) / p.costPrice) * 100;
      validCostCount += 1;
    }
    if (p.salePrice > 0) {
      marginSum += ((p.salePrice - p.costPrice) / p.salePrice) * 100;
    }
  }

  return {
    totalSkus: products.length,
    totalPiecesInStock,
    lowStockCount,
    outOfStockCount,
    inventoryCostValue: roundCurrency(inventoryCostValue),
    inventoryRetailValue: roundCurrency(inventoryRetailValue),
    potentialGrossProfit: roundCurrency(inventoryRetailValue - inventoryCostValue),
    averageMarkupPct: validCostCount > 0 ? markupSum / validCostCount : 0,
    averageGrossMarginPct: products.length > 0 ? marginSum / products.length : 0,
    replenishmentTotalCost: roundCurrency(replenishmentTotalCost),
    stockHealthPct: products.length > 0 ? Math.round((healthyCount / products.length) * 100) : 100,
  };
}

export function calculateBoutiquePiecePricing(params: {
  costPrice: number;
  packagingAndTags: number;
  allocatedStoreOverhead: number;
  taxPercent: number;
  cardFeePercent: number;
  commissionPercent: number;
  desiredMarginPercent: number;
  customSalePrice?: number;
}): BoutiquePricingCalculation {
  const costPrice = Math.max(0, params.costPrice);
  const packagingAndTags = Math.max(0, params.packagingAndTags);
  const allocatedStoreOverhead = Math.max(0, params.allocatedStoreOverhead);
  const baseCost = roundCurrency(costPrice + packagingAndTags + allocatedStoreOverhead);

  const taxPct = Math.max(0, Math.min(50, params.taxPercent));
  const cardPct = Math.max(0, Math.min(30, params.cardFeePercent));
  const commPct = Math.max(0, Math.min(40, params.commissionPercent));
  const marginPct = Math.max(0, Math.min(80, params.desiredMarginPercent));

  const deductionsPercentTotal = taxPct + cardPct + commPct + marginPct;
  const divisor = Math.max(0.1, 1 - deductionsPercentTotal / 100);
  const suggestedSalePrice = roundCurrency(baseCost / divisor);
  const activePrice =
    params.customSalePrice && params.customSalePrice > 0
      ? roundCurrency(params.customSalePrice)
      : suggestedSalePrice;

  const taxValue = roundCurrency(activePrice * (taxPct / 100));
  const cardFeeValue = roundCurrency(activePrice * (cardPct / 100));
  const commissionValue = roundCurrency(activePrice * (commPct / 100));
  const netProfitPerPiece = roundCurrency(
    activePrice - baseCost - taxValue - cardFeeValue - commissionValue
  );
  const netMarginPercent = activePrice > 0 ? (netProfitPerPiece / activePrice) * 100 : 0;
  const grossMarginPercent = activePrice > 0 ? ((activePrice - costPrice) / activePrice) * 100 : 0;
  const markupFactor = costPrice > 0 ? activePrice / costPrice : 0;
  const markupPercent = costPrice > 0 ? ((activePrice - costPrice) / costPrice) * 100 : 0;

  return {
    costPrice,
    packagingAndTags,
    allocatedStoreOverhead,
    baseCost,
    deductionsPercentTotal,
    effectiveMultiplier: Number((1 / divisor).toFixed(2)),
    suggestedSalePrice,
    markupFactor: Number(markupFactor.toFixed(2)),
    markupPercent,
    grossMarginPercent,
    netProfitPerPiece,
    netMarginPercent,
    taxValue,
    cardFeeValue,
    commissionValue,
  };
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return todayISO().slice(0, 7);
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function addMonthsISO(baseISO: string, monthsToAdd: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const targetMonthIndex = (m || 1) - 1 + monthsToAdd;
  const dt = new Date(y, targetMonthIndex, 1);
  const lastDayOfTargetMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
  dt.setDate(Math.min(d || 1, lastDayOfTargetMonth));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getLastNMonthKeys(n: number, anchorMonthKey = getCurrentMonthKey()): string[] {
  const [y, m] = anchorMonthKey.split('-').map(Number);
  const base = new Date(y || new Date().getFullYear(), (m || 1) - 1, 1);
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const dt = new Date(base.getFullYear(), base.getMonth() - i, 1);
    keys.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function getNextNMonthKeys(n: number, startMonthKey = getCurrentMonthKey()): string[] {
  const [y, m] = startMonthKey.split('-').map(Number);
  const base = new Date(y || new Date().getFullYear(), (m || 1) - 1, 1);
  const keys: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const dt = new Date(base.getFullYear(), base.getMonth() + i, 1);
    keys.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function diffDays(fromISO: string, toISO: string): number {
  if (!fromISO || !toISO) return 0;
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatCompactBRL(value: number): string {
  if (!Number.isFinite(value) || value === 0) return 'R$ 0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = abs / 1000;
    const formatted = Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1).replace('.', ',');
    return `${sign}R$ ${formatted}k`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatPercent(value: number): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(1).replace('.', ',')}%`;
}

export function getMonthKey(isoDate: string): string {
  return isoDate && isoDate.length >= 7 ? isoDate.slice(0, 7) : '';
}

export function formatMonthLabelBR(monthKey: string, full = false): string {
  if (!monthKey || monthKey.length < 7) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  if (full) {
    const dt = new Date(y, (m || 1) - 1, 1);
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(dt);
  }
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${months[(m || 1) - 1]}/${String(y).slice(-2)}`;
}

export function computeMonthBusinessDaysStats(monthKey: string, includeSaturday = true) {
  const [y, m] = monthKey.split('-').map(Number);
  const year = y || new Date().getFullYear();
  const month = m || new Date().getMonth() + 1;
  const totalDaysInMonth = new Date(year, month, 0).getDate();
  const currentMonthKey = getCurrentMonthKey();
  const todayDay = Number(todayISO().slice(8, 10)) || 1;
  const isCurrentMonth = monthKey === currentMonthKey;
  const cutoffDay = isCurrentMonth ? Math.min(totalDaysInMonth, Math.max(1, todayDay)) : totalDaysInMonth;

  let totalBusinessDays = 0;
  let elapsedBusinessDays = 0;
  for (let day = 1; day <= totalDaysInMonth; day += 1) {
    const dow = new Date(year, month - 1, day).getDay();
    const isWorkingDay = includeSaturday ? dow >= 1 && dow <= 6 : dow >= 1 && dow <= 5;
    if (isWorkingDay) {
      totalBusinessDays += 1;
      if (day <= cutoffDay) elapsedBusinessDays += 1;
    }
  }

  return {
    totalDaysInMonth,
    totalBusinessDays: Math.max(1, totalBusinessDays),
    elapsedBusinessDays: Math.max(1, elapsedBusinessDays),
    remainingBusinessDays: Math.max(0, totalBusinessDays - elapsedBusinessDays),
    currentDayOfMonth: cutoffDay,
  };
}

export function computeInstallments(
  installments: Installment[],
  notes: PromissoryNote[],
  alertMinDays = 30,
  alertMaxDays = 45,
  referenceDate = todayISO()
): InstallmentComputed[] {
  const notesMap = new Map<string, PromissoryNote>();
  for (const n of notes) notesMap.set(n.id, n);

  return installments.map((inst) => {
    const parentNote = notesMap.get(inst.noteId);
    const interestRateMonthly = parentNote?.interestRateMonthly ?? 0;
    const noteStatus = parentNote?.status ?? 'ativa';
    const remainingAmount = Math.max(0, roundCurrency(inst.amount - inst.paidAmount));
    const isSettled = inst.status === 'pago' || remainingAmount <= 0.009 || noteStatus === 'cancelada';

    const rawDelay = isSettled ? 0 : diffDays(inst.dueDate, referenceDate);
    const daysOverdue = Math.max(0, rawDelay);

    let agingBucket: AgingBucket = 'a_vencer';
    if (inst.status === 'pago' || remainingAmount <= 0.009) {
      agingBucket = 'quitada';
    } else if (daysOverdue === 0) {
      agingBucket = 'a_vencer';
    } else if (daysOverdue < alertMinDays) {
      agingBucket = 'atraso_1_29';
    } else if (daysOverdue <= alertMaxDays) {
      agingBucket = 'alerta_30_45';
    } else {
      agingBucket = 'critico_45_plus';
    }

    const accruedInterest =
      !isSettled && daysOverdue > 0 && interestRateMonthly > 0
        ? roundCurrency(remainingAmount * (interestRateMonthly / 100) * (daysOverdue / 30))
        : 0;

    return {
      ...inst,
      remainingAmount,
      daysOverdue,
      agingBucket,
      interestRateMonthly,
      accruedInterest,
      updatedAmountDue: roundCurrency(remainingAmount + accruedInterest),
      clientPhone: parentNote?.clientPhone ?? '',
      clientDocument: parentNote?.clientDocument ?? '',
      noteStatus,
      sellerName: parentNote?.sellerName ?? '',
      roomLabel: parentNote?.roomLabel ?? '',
    };
  });
}

export function computeAccountBalances(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[]
): AccountBalanceSummary[] {
  return accounts.map((account) => {
    let inflows = 0;
    let outflows = 0;
    let pendingInflows = 0;
    let pendingOutflows = 0;

    for (const tx of transactions) {
      if (tx.accountId !== account.id) continue;
      if (tx.status === 'pago') {
        if (tx.type === 'receita') inflows += tx.amount;
        else outflows += tx.amount;
      } else {
        if (tx.type === 'receita') pendingInflows += tx.amount;
        else pendingOutflows += tx.amount;
      }
    }

    return {
      account,
      inflows: roundCurrency(inflows),
      outflows: roundCurrency(outflows),
      currentBalance: roundCurrency(account.initialBalance + inflows - outflows),
      pendingInflows: roundCurrency(pendingInflows),
      pendingOutflows: roundCurrency(pendingOutflows),
    };
  });
}

export function computeClientSummaries(
  notes: PromissoryNote[],
  computedInstallments: InstallmentComputed[]
): ClientSummary[] {
  const byClient = new Map<string, ClientSummary>();

  for (const note of notes) {
    if (note.status === 'cancelada') continue;
    const key = note.clientName.trim().toLowerCase();
    const existing = byClient.get(key);
    if (!existing) {
      byClient.set(key, {
        clientName: note.clientName.trim(),
        clientPhone: note.clientPhone,
        clientDocument: note.clientDocument,
        notesCount: 1,
        firstOpeningDate: note.openingDate,
        lastOpeningDate: note.openingDate,
        totalIssued: note.totalAmount,
        totalPaid: 0,
        totalOpen: 0,
        overdueAmount: 0,
        alert30to45Count: 0,
        alert30to45Amount: 0,
        maxDaysOverdue: 0,
      });
    } else {
      existing.notesCount += 1;
      existing.totalIssued += note.totalAmount;
      if (note.openingDate < existing.firstOpeningDate) existing.firstOpeningDate = note.openingDate;
      if (note.openingDate > existing.lastOpeningDate) existing.lastOpeningDate = note.openingDate;
      if (!existing.clientPhone && note.clientPhone) existing.clientPhone = note.clientPhone;
      if (!existing.clientDocument && note.clientDocument) existing.clientDocument = note.clientDocument;
    }
  }

  for (const inst of computedInstallments) {
    if (inst.noteStatus === 'cancelada') continue;
    const key = inst.clientName.trim().toLowerCase();
    const summary = byClient.get(key);
    if (!summary) continue;
    summary.totalPaid += inst.paidAmount;
    summary.totalOpen += inst.remainingAmount;
    if (inst.daysOverdue > 0) {
      summary.overdueAmount += inst.remainingAmount;
      if (inst.daysOverdue > summary.maxDaysOverdue) summary.maxDaysOverdue = inst.daysOverdue;
    }
    if (inst.agingBucket === 'alerta_30_45') {
      summary.alert30to45Count += 1;
      summary.alert30to45Amount += inst.remainingAmount;
    }
  }

  return Array.from(byClient.values()).sort((a, b) => b.totalOpen - a.totalOpen);
}

export function computeFinancialMetrics(
  notes: PromissoryNote[],
  computedInstallments: InstallmentComputed[],
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  referenceDate = todayISO()
): FinancialMetrics {
  const validNotes = notes.filter((n) => n.status !== 'cancelada');
  const activeNotes = validNotes.filter((n) => n.status === 'ativa');
  const settledNotes = validNotes.filter((n) => n.status === 'quitada');
  const validInstallments = computedInstallments.filter((i) => i.noteStatus !== 'cancelada');

  const totalIssued = validNotes.reduce((acc, n) => acc + n.totalAmount, 0);
  const totalReceivedFromNotes = validInstallments.reduce((acc, i) => acc + i.paidAmount, 0);
  const totalOpenFromNotes = validInstallments.reduce((acc, i) => acc + i.remainingAmount, 0);

  const recoveryRatePct = totalIssued > 0 ? (totalReceivedFromNotes / totalIssued) * 100 : 0;
  const averageNoteTicket = validNotes.length > 0 ? totalIssued / validNotes.length : 0;
  const averageInstallmentTicket =
    validInstallments.length > 0
      ? validInstallments.reduce((acc, i) => acc + i.amount, 0) / validInstallments.length
      : 0;

  let totalOverdueAmount = 0;
  let totalOverdueCount = 0;
  let alert30to45Amount = 0;
  let alert30to45Count = 0;
  let criticalOver45Amount = 0;
  let criticalOver45Count = 0;
  let earlyOverdue1to29Amount = 0;
  let earlyOverdue1to29Count = 0;
  let accruedInterestTotal = 0;
  let dueUntilTodayTotal = 0;

  let forecast30Days = 0;
  let forecast60Days = 0;
  let forecast90Days = 0;
  const d30 = addDaysISO(referenceDate, 30);
  const d60 = addDaysISO(referenceDate, 60);
  const d90 = addDaysISO(referenceDate, 90);

  let pmrWeightedSum = 0;
  let pmrWeight = 0;

  for (const inst of validInstallments) {
    if (inst.dueDate <= referenceDate) dueUntilTodayTotal += inst.amount;

    if (inst.daysOverdue > 0 && inst.remainingAmount > 0) {
      totalOverdueAmount += inst.remainingAmount;
      totalOverdueCount += 1;
      accruedInterestTotal += inst.accruedInterest;
    }

    if (inst.agingBucket === 'atraso_1_29') {
      earlyOverdue1to29Amount += inst.remainingAmount;
      earlyOverdue1to29Count += 1;
    } else if (inst.agingBucket === 'alerta_30_45') {
      alert30to45Amount += inst.remainingAmount;
      alert30to45Count += 1;
    } else if (inst.agingBucket === 'critico_45_plus') {
      criticalOver45Amount += inst.remainingAmount;
      criticalOver45Count += 1;
    }

    if (inst.remainingAmount > 0 && inst.dueDate >= referenceDate) {
      if (inst.dueDate <= d30) forecast30Days += inst.remainingAmount;
      if (inst.dueDate <= d60) forecast60Days += inst.remainingAmount;
      if (inst.dueDate <= d90) forecast90Days += inst.remainingAmount;
    }

    if (inst.status === 'pago' && inst.paidDate) {
      const daysToReceive = Math.max(0, diffDays(inst.openingDate, inst.paidDate));
      pmrWeightedSum += daysToReceive * inst.paidAmount;
      pmrWeight += inst.paidAmount;
    }
  }

  const defaultRatePct =
    dueUntilTodayTotal > 0 ? Math.min(100, (totalOverdueAmount / dueUntilTodayTotal) * 100) : 0;
  const pmrDays = pmrWeight > 0 ? Math.round(pmrWeightedSum / pmrWeight) : 0;

  const accountBalances = computeAccountBalances(accounts, transactions);
  const consolidatedBalance = accountBalances.reduce((acc, a) => acc + a.currentBalance, 0);

  let totalRevenuePaid = 0;
  let totalRevenuePending = 0;
  let totalExpensePaid = 0;
  let totalExpensePending = 0;
  let fixedCostsTotal = 0;
  let variableCostsTotal = 0;
  let financialCostsTotal = 0;
  let pmpSum = 0;
  let pmpWeight = 0;
  let standaloneReceitaPaid = 0;

  for (const tx of transactions) {
    if (tx.type === 'receita') {
      if (tx.status === 'pago') {
        totalRevenuePaid += tx.amount;
        if (!tx.installmentId) standaloneReceitaPaid += tx.amount;
      } else {
        totalRevenuePending += tx.amount;
      }
    } else {
      if (tx.status === 'pago') {
        totalExpensePaid += tx.amount;
        if (tx.paidDate) {
          pmpSum += Math.max(0, diffDays(tx.dueDate, tx.paidDate)) * tx.amount;
          pmpWeight += tx.amount;
        }
      } else {
        totalExpensePending += tx.amount;
      }
      if (tx.costType === 'fixo') fixedCostsTotal += tx.amount;
      else if (tx.costType === 'variavel') variableCostsTotal += tx.amount;
      else financialCostsTotal += tx.amount;
    }
  }

  const pmpDays = pmpWeight > 0 ? Math.round(pmpSum / pmpWeight) : 0;
  const grossRevenueEffective = Math.max(totalRevenuePaid, totalReceivedFromNotes + standaloneReceitaPaid);
  const netResultPaid = grossRevenueEffective - totalExpensePaid;
  const netMarginPct = grossRevenueEffective > 0 ? (netResultPaid / grossRevenueEffective) * 100 : 0;

  const contributionMarginRatio =
    grossRevenueEffective > 0
      ? Math.max(0.1, (grossRevenueEffective - variableCostsTotal) / grossRevenueEffective)
      : 1;
  const breakEvenPoint = fixedCostsTotal > 0 ? fixedCostsTotal / contributionMarginRatio : 0;

  const dsoDays =
    grossRevenueEffective > 0 ? Math.round((totalOpenFromNotes / grossRevenueEffective) * 365) : 0;

  return {
    totalNotesCount: validNotes.length,
    activeNotesCount: activeNotes.length,
    settledNotesCount: settledNotes.length,
    totalIssued,
    totalReceivedFromNotes,
    totalOpenFromNotes,
    recoveryRatePct,
    averageNoteTicket,
    averageInstallmentTicket,
    totalOverdueAmount,
    totalOverdueCount,
    defaultRatePct,
    alert30to45Amount,
    alert30to45Count,
    criticalOver45Amount,
    criticalOver45Count,
    earlyOverdue1to29Amount,
    earlyOverdue1to29Count,
    accruedInterestTotal,
    pmrDays,
    pmpDays,
    dsoDays,
    forecast30Days,
    forecast60Days,
    forecast90Days,
    consolidatedBalance,
    totalRevenuePaid: grossRevenueEffective,
    totalRevenuePending,
    totalExpensePaid,
    totalExpensePending,
    fixedCostsTotal,
    variableCostsTotal,
    financialCostsTotal,
    netResultPaid,
    netMarginPct,
    breakEvenPoint,
  };
}

export interface MonthlyCashFlowPoint {
  monthKey: string;
  monthLabel: string;
  recebido: number;
  previsto: number;
  despesas: number;
  saldoLiquido: number;
  notasAbertasValor: number;
  notasAbertasQtd: number;
}

export function buildMonthlyCashFlowChart(
  notes: PromissoryNote[],
  installments: InstallmentComputed[],
  transactions: FinancialTransaction[]
): MonthlyCashFlowPoint[] {
  const map = new Map<string, MonthlyCashFlowPoint>();

  const ensureMonth = (mk: string) => {
    if (!mk) return null;
    let entry = map.get(mk);
    if (!entry) {
      entry = {
        monthKey: mk,
        monthLabel: formatMonthLabelBR(mk),
        recebido: 0,
        previsto: 0,
        despesas: 0,
        saldoLiquido: 0,
        notasAbertasValor: 0,
        notasAbertasQtd: 0,
      };
      map.set(mk, entry);
    }
    return entry;
  };

  for (const n of notes) {
    if (n.status === 'cancelada') continue;
    const e = ensureMonth(getMonthKey(n.openingDate));
    if (e) {
      e.notasAbertasValor += n.totalAmount;
      e.notasAbertasQtd += 1;
    }
  }

  for (const inst of installments) {
    if (inst.noteStatus === 'cancelada') continue;
    if (inst.paidAmount > 0) {
      const e = ensureMonth(getMonthKey(inst.paidDate || inst.dueDate));
      if (e) e.recebido += inst.paidAmount;
    }
    if (inst.remainingAmount > 0) {
      const e = ensureMonth(getMonthKey(inst.dueDate));
      if (e) e.previsto += inst.remainingAmount;
    }
  }

  for (const tx of transactions) {
    const mk = getMonthKey(tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate);
    const e = ensureMonth(mk);
    if (!e) continue;
    if (tx.type === 'receita') {
      if (!tx.installmentId) {
        if (tx.status === 'pago') e.recebido += tx.amount;
        else e.previsto += tx.amount;
      }
    } else {
      e.despesas += tx.amount;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-12)
    .map((p) => ({
      ...p,
      recebido: roundCurrency(p.recebido),
      previsto: roundCurrency(p.previsto),
      despesas: roundCurrency(p.despesas),
      saldoLiquido: roundCurrency(p.recebido - p.despesas),
      notasAbertasValor: roundCurrency(p.notasAbertasValor),
    }));
}

export function computeMonthlyHealthSeries(
  installments: InstallmentComputed[],
  transactions: FinancialTransaction[],
  months = 6,
  anchorMonthKey = getCurrentMonthKey()
): FinancialHealthMonthPoint[] {
  const keys = getLastNMonthKeys(months, anchorMonthKey);
  let cumulativeCashFlow = 0;
  let prevRevenue: number | null = null;

  return keys.map((mk) => {
    let revenue = 0;
    let fixedExpenses = 0;
    let variableExpenses = 0;
    let financialExpenses = 0;

    for (const inst of installments) {
      if (inst.noteStatus === 'cancelada' || inst.paidAmount <= 0) continue;
      if (getMonthKey(inst.paidDate || inst.dueDate) === mk) {
        revenue += inst.paidAmount;
      }
    }

    for (const tx of transactions) {
      const txMk = getMonthKey(tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate);
      if (txMk !== mk) continue;
      if (tx.type === 'receita') {
        if (!tx.installmentId && tx.status === 'pago') revenue += tx.amount;
      } else {
        if (tx.costType === 'fixo') fixedExpenses += tx.amount;
        else if (tx.costType === 'variavel') variableExpenses += tx.amount;
        else financialExpenses += tx.amount;
      }
    }

    const expenses = roundCurrency(fixedExpenses + variableExpenses + financialExpenses);
    revenue = roundCurrency(revenue);
    const netProfit = roundCurrency(revenue - expenses);
    const profitMarginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
    cumulativeCashFlow = roundCurrency(cumulativeCashFlow + netProfit);
    const momRevenueDeltaPct =
      prevRevenue !== null && prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : null;
    prevRevenue = revenue;

    return {
      monthKey: mk,
      shortLabel: formatMonthLabelBR(mk),
      fullLabel: formatMonthLabelBR(mk, true),
      revenue,
      expenses,
      fixedExpenses: roundCurrency(fixedExpenses),
      variableExpenses: roundCurrency(variableExpenses),
      financialExpenses: roundCurrency(financialExpenses),
      netProfit,
      profitMarginPct,
      cumulativeCashFlow,
      momRevenueDeltaPct,
    };
  });
}

export function computeThreeMonthCashFlowProjection(
  installments: InstallmentComputed[],
  transactions: FinancialTransaction[],
  consolidatedBalance: number
): ThreeMonthCashFlowPoint[] {
  const keys = getNextNMonthKeys(3);
  // Baseline monthly fixed expenses from existing fixed expense transactions
  const fixedTxs = transactions.filter((t) => t.type === 'despesa' && t.costType === 'fixo');
  const uniqueFixedCategories = new Map<string, number>();
  for (const t of fixedTxs) {
    uniqueFixedCategories.set(t.category, Math.max(uniqueFixedCategories.get(t.category) || 0, t.amount));
  }
  const baselineFixedMonthly = Array.from(uniqueFixedCategories.values()).reduce((a, b) => a + b, 0);

  let runningBalance = consolidatedBalance;

  return keys.map((mk) => {
    let projectedInflows = 0;
    let notesInstallmentsCount = 0;
    let pendingOutflows = 0;

    for (const inst of installments) {
      if (inst.noteStatus === 'cancelada' || inst.remainingAmount <= 0) continue;
      if (getMonthKey(inst.dueDate) === mk) {
        projectedInflows += inst.remainingAmount;
        notesInstallmentsCount += 1;
      }
    }

    for (const tx of transactions) {
      if (tx.status === 'pago') continue;
      if (getMonthKey(tx.dueDate) === mk) {
        if (tx.type === 'receita') projectedInflows += tx.amount;
        else pendingOutflows += tx.amount;
      }
    }

    const projectedOutflows = roundCurrency(Math.max(pendingOutflows, baselineFixedMonthly));
    projectedInflows = roundCurrency(projectedInflows);
    const netCashFlow = roundCurrency(projectedInflows - projectedOutflows);
    runningBalance = roundCurrency(runningBalance + netCashFlow);

    return {
      monthKey: mk,
      monthLabel: formatMonthLabelBR(mk),
      projectedInflows,
      projectedOutflows,
      netCashFlow,
      cumulativeBalance: runningBalance,
      notesInstallmentsCount,
    };
  });
}

export function computeSellerPerformance(
  appointments: BoutiqueAppointment[],
  notes: PromissoryNote[] = [],
  transactions: FinancialTransaction[] = [],
  sellers: import('../types/finance').BoutiqueSeller[] = []
): SellerPerformancePoint[] {
  const map = new Map<string, SellerPerformancePoint>();
  const ensure = (rawName: string) => {
    const clean = rawName.trim() || 'Consultora Boutique';
    const key = clean.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      const staff = sellers.find((s) => s.name.trim().toLowerCase() === key);
      entry = {
        sellerName: staff?.name || clean,
        completedAppointments: 0,
        totalAppointments: 0,
        estimatedRevenue: 0,
        realizedSalesRevenue: 0,
        notesIssuedValue: 0,
        commissionValue: 0,
        commissionPercent: staff?.commissionPercent ?? 5,
        monthlyGoal: staff?.monthlyGoal ?? 15000,
        goalAttainmentPct: 0,
        recordsCount: 0,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const s of sellers) {
    if (s.active) ensure(s.name);
  }

  for (const apt of appointments) {
    if (apt.status === 'cancelado') continue;
    const entry = ensure(apt.sellerName);
    entry.totalAppointments += 1;
    if (apt.status === 'concluido') {
      entry.completedAppointments += 1;
      entry.estimatedRevenue = roundCurrency(entry.estimatedRevenue + (apt.estimatedValue || 0));
    } else if (apt.status === 'confirmado' || apt.status === 'agendado') {
      entry.estimatedRevenue = roundCurrency(entry.estimatedRevenue + (apt.estimatedValue || 0) * 0.5);
    }
  }

  for (const n of notes) {
    if (n.status === 'cancelada') continue;
    if (!n.sellerName) continue;
    const entry = ensure(n.sellerName);
    entry.notesIssuedValue = roundCurrency(entry.notesIssuedValue + n.totalAmount);
    entry.realizedSalesRevenue = roundCurrency(entry.realizedSalesRevenue + n.totalAmount);
  }

  for (const tx of transactions) {
    if (tx.type !== 'receita' || tx.status !== 'pago' || tx.installmentId) continue;
    if (!tx.sellerName) continue;
    const entry = ensure(tx.sellerName);
    entry.realizedSalesRevenue = roundCurrency(entry.realizedSalesRevenue + tx.amount);
  }

  return Array.from(map.values())
    .map((entry) => {
      const effectiveBase = Math.max(entry.realizedSalesRevenue, entry.estimatedRevenue);
      const commissionValue = roundCurrency(effectiveBase * (entry.commissionPercent / 100));
      const goalAttainmentPct =
        entry.monthlyGoal > 0 ? Math.min(200, Math.round((effectiveBase / entry.monthlyGoal) * 100)) : 0;
      return {
        ...entry,
        commissionValue,
        goalAttainmentPct,
      };
    })
    .sort(
      (a, b) =>
        Math.max(b.realizedSalesRevenue, b.estimatedRevenue) -
        Math.max(a.realizedSalesRevenue, a.estimatedRevenue)
    );
}

export function computeRoomOccupancy(params: {
  appointments: BoutiqueAppointment[];
  fittingRoomsCount?: number;
  storeMonthlyHours?: number;
}): import('../types/finance').RoomOccupancySummary[] {
  const monthlyCapacityMinutes = Math.max(60, (params.storeMonthlyHours || 176) * 60);
  const channels = new Map<string, BoutiqueAppointment[]>();

  for (const apt of params.appointments) {
    const label = (apt.roomLabel || 'Balcão Principal').trim();
    const list = channels.get(label) ?? [];
    list.push(apt);
    channels.set(label, list);
  }

  return Array.from(channels.entries()).map(([roomLabel, apts]) => {
    const active = apts.filter((a) => a.status !== 'cancelado');
    const completedCount = active.filter((a) => a.status === 'concluido').length;
    const confirmedCount = active.filter((a) => a.status === 'confirmado').length;
    const noShowCount = active.filter((a) => a.status === 'faltou').length;
    const bookedMinutes = active.reduce((s, a) => s + Math.max(5, a.durationMinutes || 45), 0);
    const hours = Math.floor(bookedMinutes / 60);
    const mins = bookedMinutes % 60;
    const occupancyPercent = Number(
      Math.min(100, (bookedMinutes / monthlyCapacityMinutes) * 100).toFixed(1)
    );
    const estimatedRevenue = roundCurrency(
      active.reduce((s, a) => s + (a.estimatedValue || 0), 0)
    );
    const status: import('../types/finance').RoomOccupancySummary['status'] =
      occupancyPercent >= 80
        ? 'lotada'
        : occupancyPercent >= 50
          ? 'alta'
          : occupancyPercent >= 20
            ? 'moderada'
            : 'livre';

    return {
      roomLabel,
      activeCount: active.length,
      completedCount,
      confirmedCount,
      noShowCount,
      bookedMinutes,
      bookedHoursLabel: `${hours}h ${String(mins).padStart(2, '0')}m`,
      occupancyPercent,
      estimatedRevenue,
      status,
    };
  });
}

export function computeExpenseBreakdownSlices(
  transactions: FinancialTransaction[]
): import('../types/finance').ExpenseCategorySlice[] {
  const palette = ['#DC2626', '#D4AF37', '#F59E0B', '#E11D48', '#A16207', '#71717A', '#EF4444'];
  const map = new Map<string, number>();
  let total = 0;

  for (const tx of transactions) {
    if (tx.type !== 'despesa') continue;
    const cat = tx.category || 'Outros';
    map.set(cat, (map.get(cat) || 0) + tx.amount);
    total += tx.amount;
  }

  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount], idx) => ({
      category,
      amount: roundCurrency(amount),
      sharePct: total > 0 ? Number(((amount / total) * 100).toFixed(1)) : 0,
      color: palette[idx % palette.length],
    }));
}

export function computeCategoryInventorySummary(products: BoutiqueProduct[]) {
  const map = new Map<
    string,
    { category: string; skus: number; units: number; costValue: number; retailValue: number; lowCount: number }
  >();
  for (const p of products) {
    const cat = p.category || 'Vestuário';
    const curr = map.get(cat) || {
      category: cat,
      skus: 0,
      units: 0,
      costValue: 0,
      retailValue: 0,
      lowCount: 0,
    };
    curr.skus += 1;
    curr.units += p.stockQty;
    curr.costValue = roundCurrency(curr.costValue + p.costPrice * p.stockQty);
    curr.retailValue = roundCurrency(curr.retailValue + p.salePrice * p.stockQty);
    if (p.stockQty <= p.minStockQty) curr.lowCount += 1;
    map.set(cat, curr);
  }
  return Array.from(map.values()).sort((a, b) => b.retailValue - a.retailValue);
}

export function buildEfficiencyTips(transactions: FinancialTransaction[]): EfficiencyTipItem[] {
  const expenseTxs = transactions.filter((t) => t.type === 'despesa');
  const byCategory = new Map<string, { total: number; costType: CostType; supplier: string; count: number }>();

  for (const tx of expenseTxs) {
    const cat = tx.category || 'Operacional';
    const curr = byCategory.get(cat) || {
      total: 0,
      costType: tx.costType,
      supplier: tx.counterparty || '',
      count: 0,
    };
    curr.total += tx.amount;
    curr.count += 1;
    if (!curr.supplier && tx.counterparty) curr.supplier = tx.counterparty;
    byCategory.set(cat, curr);
  }

  return Array.from(byCategory.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 5)
    .map(([category, info], idx) => {
      const currentMonthlyCost = roundCurrency(info.total);
      const saveRate = info.costType === 'variavel' ? 0.08 : 0.05;
      const estimatedMonthlySavings = roundCurrency(currentMonthlyCost * saveRate);
      const actionType: EfficiencyTipItem['actionType'] =
        info.costType === 'variavel' ? 'renegociar' : idx === 0 ? 'otimizar_contrato' : 'renegociar';

      return {
        id: `tip-${idx + 1}`,
        category,
        costType: info.costType,
        actionType,
        priority: idx < 2 ? 'alta' : idx < 4 ? 'media' : 'baixa',
        currentMonthlyCost,
        estimatedMonthlySavings,
        estimatedAnnualSavings: roundCurrency(estimatedMonthlySavings * 12),
        rationale:
          info.costType === 'fixo'
            ? 'Revise cláusulas de reajuste, compare contratos similares e negocie desconto por pontualidade.'
            : 'Consolide pedidos com fornecedores principais da boutique para obter tabela de atacado e frete reduzido.',
        negotiationScript: `Olá${info.supplier ? `, equipe ${info.supplier}` : ''}! Estamos revisando o orçamento de ${category} na Toque Final Boutique para o próximo trimestre e gostaríamos de avaliar condições de desconto para compras recorrentes ou pagamento programado.`,
      };
    });
}

export function computeDelinquencyRiskSummary(params: {
  clients: BoutiqueClient[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
}): DelinquencyRiskSummary {
  const today = todayISO();
  const clientByName = new Map<string, BoutiqueClient>();
  const clientById = new Map<string, BoutiqueClient>();
  for (const c of params.clients) {
    clientById.set(c.id, c);
    clientByName.set(c.name.trim().toLowerCase(), c);
  }

  const summaries = computeClientSummaries(params.notes, params.installments);
  const allKeys = new Set<string>();
  summaries.forEach((s) => allKeys.add(s.clientName.trim().toLowerCase()));
  params.clients.forEach((c) => allKeys.add(c.name.trim().toLowerCase()));

  const items: ClientDelinquencyRiskItem[] = [];

  for (const key of allKeys) {
    if (!key) continue;
    const summary = summaries.find((s) => s.clientName.trim().toLowerCase() === key);
    const client = clientByName.get(key);
    const clientApts = params.appointments.filter(
      (a) =>
        (client && a.clientId === client.id) ||
        a.clientName.trim().toLowerCase() === key
    );

    const noShowCount = clientApts.filter((a) => a.status === 'faltou').length;
    const upcomingApts = clientApts
      .filter((a) => (a.status === 'agendado' || a.status === 'confirmado') && a.date >= today)
      .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
    const nextAppointment = upcomingApts[0] || null;
    const hasUnconfirmedUpcoming = Boolean(nextAppointment && nextAppointment.status === 'agendado');

    const openAmount = roundCurrency(summary?.totalOpen ?? 0);
    const overdueAmount = roundCurrency(summary?.overdueAmount ?? 0);
    const alert30to45Amount = roundCurrency(summary?.alert30to45Amount ?? 0);
    const maxDaysOverdue = summary?.maxDaysOverdue ?? 0;

    if (openAmount <= 0 && noShowCount === 0 && !client) continue;

    let riskScore = 0;
    const reasons: string[] = [];

    if (maxDaysOverdue > 45) {
      riskScore += 45;
      reasons.push(`Parcela com ${maxDaysOverdue}d de atraso (>45d)`);
    } else if (maxDaysOverdue >= 30) {
      riskScore += 36;
      reasons.push(`Janela crítica 30–45d (${maxDaysOverdue}d atraso)`);
    } else if (maxDaysOverdue > 0) {
      riskScore += 18;
      reasons.push(`Atraso inicial de ${maxDaysOverdue}d`);
    }

    if (overdueAmount >= 1000) {
      riskScore += 20;
      reasons.push(`Saldo vencido alto (${formatCurrencyBRL(overdueAmount)})`);
    } else if (overdueAmount > 0) {
      riskScore += 12;
    }

    if (openAmount > 0 && client && client.creditLimit > 0 && openAmount > client.creditLimit) {
      riskScore += 15;
      reasons.push('Acima do limite de crediário');
    } else if (openAmount >= 1500) {
      riskScore += 10;
    }

    if (noShowCount > 0) {
      riskScore += Math.min(20, noShowCount * 10);
      reasons.push(`${noShowCount} ausência(s) em atendimento`);
    }

    riskScore = Math.min(100, riskScore);
    const riskLevel: DelinquencyRiskLevel =
      riskScore >= 60 ? 'critico' : riskScore >= 32 ? 'moderado' : 'baixo';

    if (riskScore > 0 || openAmount > 0 || nextAppointment) {
      items.push({
        key,
        clientId: client?.id,
        clientName: client?.name || summary?.clientName || 'Cliente',
        clientPhone: client?.whatsapp || summary?.clientPhone || '',
        recordCode: client?.recordCode || 'PROM',
        riskScore,
        riskLevel,
        openAmount,
        overdueAmount,
        alert30to45Amount,
        maxDaysOverdue,
        noShowCount,
        nextAppointment,
        hasUnconfirmedUpcoming,
        reasons,
      });
    }
  }

  items.sort((a, b) => b.riskScore - a.riskScore || b.overdueAmount - a.overdueAmount);

  const high = items.filter((i) => i.riskLevel === 'critico');
  const med = items.filter((i) => i.riskLevel === 'moderado');
  const low = items.filter((i) => i.riskLevel === 'baixo');
  const confirmationQueue = items.filter((i) => i.hasUnconfirmedUpcoming);

  return {
    items,
    confirmationQueue,
    highRiskCount: high.length,
    mediumRiskCount: med.length,
    lowRiskCount: low.length,
    totalExposedAmount: roundCurrency(items.reduce((s, i) => s + i.openAmount, 0)),
    totalOverdueAmount: roundCurrency(items.reduce((s, i) => s + i.overdueAmount, 0)),
    averageRiskScore:
      items.length > 0 ? Math.round(items.reduce((s, i) => s + i.riskScore, 0) / items.length) : 0,
    tierChartData: [
      {
        tier: 'critico',
        label: 'Alto Risco (60–100)',
        clientes: high.length,
        valorExposto: roundCurrency(high.reduce((s, i) => s + i.openAmount, 0)),
        aguardandoConfirmacao: high.filter((i) => i.hasUnconfirmedUpcoming).length,
      },
      {
        tier: 'moderado',
        label: 'Risco Médio (32–59)',
        clientes: med.length,
        valorExposto: roundCurrency(med.reduce((s, i) => s + i.openAmount, 0)),
        aguardandoConfirmacao: med.filter((i) => i.hasUnconfirmedUpcoming).length,
      },
      {
        tier: 'baixo',
        label: 'Baixo Risco (0–31)',
        clientes: low.length,
        valorExposto: roundCurrency(low.reduce((s, i) => s + i.openAmount, 0)),
        aguardandoConfirmacao: low.filter((i) => i.hasUnconfirmedUpcoming).length,
      },
    ],
  };
}

export interface AgingChartPoint {
  faixa: string;
  bucket: AgingBucket;
  valor: number;
  quantidade: number;
  cor: string;
}

export function buildAgingChart(installments: InstallmentComputed[]): AgingChartPoint[] {
  const buckets: Record<AgingBucket, { faixa: string; valor: number; quantidade: number; cor: string }> = {
    a_vencer: { faixa: 'A Vencer', valor: 0, quantidade: 0, cor: '#3F3F46' },
    atraso_1_29: { faixa: '1–29 dias', valor: 0, quantidade: 0, cor: '#D97706' },
    alerta_30_45: { faixa: 'Alerta 30–45d', valor: 0, quantidade: 0, cor: '#DC2626' },
    critico_45_plus: { faixa: 'Acima de 45d', valor: 0, quantidade: 0, cor: '#991B1B' },
    quitada: { faixa: 'Quitadas', valor: 0, quantidade: 0, cor: '#10B981' },
  };

  for (const inst of installments) {
    if (inst.noteStatus === 'cancelada') continue;
    const b = buckets[inst.agingBucket];
    if (!b) continue;
    b.valor += inst.agingBucket === 'quitada' ? inst.paidAmount : inst.remainingAmount;
    b.quantidade += 1;
  }

  return (Object.keys(buckets) as AgingBucket[]).map((k) => ({
    bucket: k,
    faixa: buckets[k].faixa,
    valor: roundCurrency(buckets[k].valor),
    quantidade: buckets[k].quantidade,
    cor: buckets[k].cor,
  }));
}

export function buildFittingReminderMessage(apt: BoutiqueAppointment, businessName = 'Toque Final Boutique'): string {
  return `Olá, ${apt.clientName}! Passando para confirmar seu atendimento de ${apt.serviceType} na ${businessName} no dia ${formatDateBR(apt.date)} às ${apt.startTime} (${apt.roomLabel}, com ${apt.sellerName}). Podemos confirmar sua presença?`;
}

export interface DailyRevenueGoalStats {
  monthKey: string;
  monthLabel: string;
  totalBusinessDays: number;
  elapsedBusinessDays: number;
  remainingBusinessDays: number;
  dailyTarget: number;
  neededDailyPace: number;
  achievedAmount: number;
  remainingToGoal: number;
  progressPct: number;
  status: 'acima' | 'no_ritmo' | 'atrasado';
}

export function computeDailyRevenueGoal(params: {
  monthlyGoal: number;
  realizedRevenue: number;
  includeSaturday: boolean;
}): DailyRevenueGoalStats {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const currentDay = today.getDate();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  let totalBusinessDays = 0;
  let elapsedBusinessDays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(y, m, d).getDay();
    const isWorking = dow >= 1 && dow <= (params.includeSaturday ? 6 : 5);
    if (isWorking) {
      totalBusinessDays += 1;
      if (d <= currentDay) elapsedBusinessDays += 1;
    }
  }
  totalBusinessDays = Math.max(1, totalBusinessDays);
  const remainingBusinessDays = Math.max(0, totalBusinessDays - elapsedBusinessDays);
  const goal = Math.max(0, params.monthlyGoal);
  const realized = Math.max(0, params.realizedRevenue);
  const dailyTarget = roundCurrency(goal / totalBusinessDays);
  const remainingToGoal = roundCurrency(Math.max(0, goal - realized));
  const neededDailyPace =
    remainingBusinessDays > 0 ? roundCurrency(remainingToGoal / remainingBusinessDays) : remainingToGoal;
  const progressPct = goal > 0 ? Number(Math.min(200, (realized / goal) * 100).toFixed(1)) : 0;
  const expectedByToday = dailyTarget * elapsedBusinessDays;
  const status: DailyRevenueGoalStats['status'] =
    realized >= expectedByToday * 1.05
      ? 'acima'
      : realized >= expectedByToday * 0.85
        ? 'no_ritmo'
        : 'atrasado';

  const monthKey = getCurrentMonthKey();
  return {
    monthKey,
    monthLabel: formatMonthLabelBR(monthKey),
    totalBusinessDays,
    elapsedBusinessDays,
    remainingBusinessDays,
    dailyTarget,
    neededDailyPace,
    achievedAmount: roundCurrency(realized),
    remainingToGoal,
    progressPct,
    status,
  };
}

export interface ExpenseCategoryTrendPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  total: number;
  fixas: number;
  mercadorias: number;
  comissoes: number;
  impostosTaxas: number;
  outros: number;
}

export function computeExpensesCategorySeries(
  transactions: FinancialTransaction[],
  monthsBack = 6
): ExpenseCategoryTrendPoint[] {
  const keys = getLastNMonthKeys(monthsBack);
  return keys.map((mk) => {
    let fixas = 0;
    let mercadorias = 0;
    let comissoes = 0;
    let impostosTaxas = 0;
    let outros = 0;

    for (const tx of transactions) {
      if (tx.type !== 'despesa') continue;
      const eff = tx.paidDate || tx.dueDate;
      if (getMonthKey(eff) !== mk) continue;
      const cat = (tx.category || '').toLowerCase();
      if (tx.costType === 'fixo' && !cat.includes('comiss') && !cat.includes('folha')) {
        fixas += tx.amount;
      } else if (cat.includes('mercador') || cat.includes('fornecedor') || cat.includes('estoque') || cat.includes('compra')) {
        mercadorias += tx.amount;
      } else if (cat.includes('folha') || cat.includes('comiss') || cat.includes('sal')) {
        comissoes += tx.amount;
      } else if (cat.includes('impost') || cat.includes('taxa') || cat.includes('cartao') || tx.costType === 'financeiro') {
        impostosTaxas += tx.amount;
      } else {
        outros += tx.amount;
      }
    }

    const total = roundCurrency(fixas + mercadorias + comissoes + impostosTaxas + outros);
    return {
      monthKey: mk,
      shortLabel: formatMonthLabelBR(mk),
      fullLabel: formatMonthLabelBR(mk, true),
      total,
      fixas: roundCurrency(fixas),
      mercadorias: roundCurrency(mercadorias),
      comissoes: roundCurrency(comissoes),
      impostosTaxas: roundCurrency(impostosTaxas),
      outros: roundCurrency(outros),
    };
  });
}

export function computeBoutiqueRetailKpis(params: {
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
}): import('../types/finance').BoutiqueRetailKpis {
  const { products, notes, transactions, appointments } = params;

  // Tickets = active notes + direct POS sales revenues (excluding installment settlement txs)
  const validNotes = notes.filter((n) => n.status !== 'cancelada');
  const directSalesTxs = transactions.filter(
    (t) => t.type === 'receita' && t.status === 'pago' && !t.installmentId
  );
  const totalTicketsCount = validNotes.length + directSalesTxs.length;
  const totalRevenueTickets =
    validNotes.reduce((s, n) => s + n.totalAmount, 0) +
    directSalesTxs.reduce((s, t) => s + t.amount, 0);

  const avgItemPrice =
    products.length > 0
      ? products.reduce((s, p) => s + p.salePrice, 0) / products.length
      : 380;

  // Estimate pieces count from ticket descriptions/notes or price ratio (Colcci/Reserva PA benchmark)
  let estimatedPieces = 0;
  for (const n of validNotes) {
    const matchCount = n.notes.match(/(\d+)\s*x\b/gi);
    if (matchCount && matchCount.length > 0) {
      estimatedPieces += matchCount.reduce((s, tok) => s + Math.max(1, parseInt(tok, 10) || 1), 0);
    } else {
      estimatedPieces += Math.max(1, Math.round(n.totalAmount / Math.max(120, avgItemPrice)));
    }
  }
  for (const t of directSalesTxs) {
    const matchCount = t.description.match(/(\d+)\s*x\b/gi);
    if (matchCount && matchCount.length > 0) {
      estimatedPieces += matchCount.reduce((s, tok) => s + Math.max(1, parseInt(tok, 10) || 1), 0);
    } else {
      estimatedPieces += Math.max(1, Math.round(t.amount / Math.max(120, avgItemPrice)));
    }
  }

  const piecesPerTicketPA =
    totalTicketsCount > 0 ? Number((estimatedPieces / totalTicketsCount).toFixed(2)) : 0;
  const averageTicketBRL =
    totalTicketsCount > 0 ? roundCurrency(totalRevenueTickets / totalTicketsCount) : 0;

  const validApts = appointments.filter((a) => a.status !== 'cancelado');
  const completedApts = validApts.filter((a) => a.status === 'concluido').length;
  const vipConversionRatePct =
    validApts.length > 0 ? Number(((completedApts / validApts.length) * 100).toFixed(1)) : 0;

  // By Brand / Label (Colcci, Reserva, Toque Final, etc.)
  const brandMap = new Map<
    string,
    {
      brand: string;
      skus: number;
      units: number;
      costValue: number;
      retailValue: number;
      markupSum: number;
      lowStockCount: number;
    }
  >();

  for (const p of products) {
    const brandName = (p.brand || p.supplier || 'Toque Final').trim();
    const curr = brandMap.get(brandName) || {
      brand: brandName,
      skus: 0,
      units: 0,
      costValue: 0,
      retailValue: 0,
      markupSum: 0,
      lowStockCount: 0,
    };
    curr.skus += 1;
    curr.units += p.stockQty;
    curr.costValue = roundCurrency(curr.costValue + p.costPrice * p.stockQty);
    curr.retailValue = roundCurrency(curr.retailValue + p.salePrice * p.stockQty);
    const mk = p.costPrice > 0 ? ((p.salePrice - p.costPrice) / p.costPrice) * 100 : 100;
    curr.markupSum += mk;
    if (p.stockQty <= p.minStockQty) curr.lowStockCount += 1;
    brandMap.set(brandName, curr);
  }

  const byBrand = Array.from(brandMap.values())
    .map((b) => ({
      brand: b.brand,
      skus: b.skus,
      units: b.units,
      costValue: b.costValue,
      retailValue: b.retailValue,
      avgMarkupPct: b.skus > 0 ? Number((b.markupSum / b.skus).toFixed(1)) : 0,
      lowStockCount: b.lowStockCount,
    }))
    .sort((a, b) => b.retailValue - a.retailValue);

  // Curva ABC by retail inventory exposure (identifying Curva A heroes vs Curva C markdown candidates)
  const productValuations = products
    .map((p) => ({
      p,
      retailTotal: roundCurrency(p.salePrice * Math.max(1, p.stockQty)),
    }))
    .sort((a, b) => b.retailTotal - a.retailTotal);

  const totalAbcRetail = productValuations.reduce((s, x) => s + x.retailTotal, 0);
  let runningPct = 0;
  const abcCurve = productValuations.map(({ p, retailTotal }) => {
    const sharePct = totalAbcRetail > 0 ? Number(((retailTotal / totalAbcRetail) * 100).toFixed(1)) : 0;
    runningPct = Number(Math.min(100, runningPct + sharePct).toFixed(1));
    const abcClass: 'A' | 'B' | 'C' = runningPct <= 70 ? 'A' : runningPct <= 90 ? 'B' : 'C';
    const markdownSuggestion =
      p.stockQty === 0
        ? 'Repor grade com urgência'
        : abcClass === 'C' && p.stockQty > p.minStockQty * 2
          ? 'Sugestão: Bazar / Promoção -20%'
          : abcClass === 'A'
            ? 'Destaque vitrine & Look Consultoria VIP'
            : 'Manter preço cheio / cross-sell';

    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      brand: p.brand || p.supplier || 'Toque Final',
      collection: p.collection || 'Essencial',
      category: p.category,
      size: p.size || 'Único',
      stockQty: p.stockQty,
      retailTotal,
      sharePct,
      cumulativePct: runningPct,
      abcClass,
      markdownSuggestion,
    };
  });

  // Grade de Tamanhos ("Buraco na Grade" detector inspired by Colcci & Reserva)
  const standardOrder = ['PP', 'P', 'M', 'G', 'GG', '36', '38', '40', '42', '44', 'Único'];
  const sizeMap = new Map<string, { skusCount: number; totalUnits: number; zeroedSkus: number; lowSkus: number }>();

  for (const p of products) {
    const sz = (p.size || 'Único').trim().toUpperCase();
    const curr = sizeMap.get(sz) || { skusCount: 0, totalUnits: 0, zeroedSkus: 0, lowSkus: 0 };
    curr.skusCount += 1;
    curr.totalUnits += p.stockQty;
    if (p.stockQty === 0) curr.zeroedSkus += 1;
    else if (p.stockQty <= p.minStockQty) curr.lowSkus += 1;
    sizeMap.set(sz, curr);
  }

  const sizeGridBreaks = Array.from(sizeMap.entries())
    .map(([size, st]) => {
      const healthLabel: 'equilibrada' | 'alerta_ruptura' | 'ruptura_critica' =
        st.zeroedSkus > 0 || st.totalUnits === 0
          ? 'ruptura_critica'
          : st.lowSkus > 0
            ? 'alerta_ruptura'
            : 'equilibrada';
      return {
        size,
        ...st,
        healthLabel,
      };
    })
    .sort((a, b) => {
      const ia = standardOrder.indexOf(a.size);
      const ib = standardOrder.indexOf(b.size);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  return {
    totalSoldPiecesEstimate: estimatedPieces,
    totalTicketsCount,
    piecesPerTicketPA,
    averageTicketBRL,
    vipConversionRatePct,
    byBrand,
    abcCurve,
    sizeGridBreaks,
  };
}

const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTH_SHORT_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function shiftIsoYear(isoDate: string, deltaYears: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetYear = (y || new Date().getFullYear()) + deltaYears;
  const maxDay = new Date(targetYear, m || 1, 0).getDate();
  const safeDay = Math.min(d || 1, maxDay);
  return `${targetYear}-${String(m || 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function computeDailyComparativeSeries(params: {
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  transactions: FinancialTransaction[];
  days?: number;
  referenceDate?: string;
}): import('../types/finance').DailyComparisonPoint[] {
  const days = Math.max(7, Math.min(90, params.days ?? 30));
  const refDate = params.referenceDate || todayISO();

  type DayAgg = {
    revenue: number;
    issued: number;
    expenses: number;
    salesCount: number;
    salesAmount: number;
  };
  const byDay = new Map<string, DayAgg>();
  const ensureDay = (d: string): DayAgg | null => {
    if (!d || d.length < 10) return null;
    const key = d.slice(0, 10);
    let curr = byDay.get(key);
    if (!curr) {
      curr = { revenue: 0, issued: 0, expenses: 0, salesCount: 0, salesAmount: 0 };
      byDay.set(key, curr);
    }
    return curr;
  };

  for (const n of params.notes) {
    if (n.status === 'cancelada') continue;
    const d = ensureDay(n.openingDate);
    if (d) {
      d.issued += n.totalAmount;
      d.salesCount += 1;
      d.salesAmount += n.totalAmount;
    }
  }

  for (const inst of params.installments) {
    if (inst.noteStatus === 'cancelada' || inst.paidAmount <= 0) continue;
    const d = ensureDay(inst.paidDate || inst.dueDate);
    if (d) d.revenue += inst.paidAmount;
  }

  for (const tx of params.transactions) {
    const eff = tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate;
    const d = ensureDay(eff);
    if (!d) continue;
    if (tx.type === 'receita') {
      if (!tx.installmentId && tx.status === 'pago') {
        d.revenue += tx.amount;
        d.salesCount += 1;
        d.salesAmount += tx.amount;
      }
    } else if (tx.status === 'pago') {
      d.expenses += tx.amount;
    }
  }

  const points: import('../types/finance').DailyComparisonPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDaysISO(refDate, -i);
    const prevYearDate = shiftIsoYear(date, -1);
    const currAgg = byDay.get(date) || { revenue: 0, issued: 0, expenses: 0, salesCount: 0, salesAmount: 0 };
    const prevAgg = byDay.get(prevYearDate) || { revenue: 0, issued: 0, expenses: 0, salesCount: 0, salesAmount: 0 };

    const currentRevenue = roundCurrency(currAgg.revenue);
    const prevYearRevenue = roundCurrency(prevAgg.revenue);
    const currentExpenses = roundCurrency(currAgg.expenses);
    const prevYearExpenses = roundCurrency(prevAgg.expenses);
    const currentProfit = roundCurrency(currentRevenue - currentExpenses);
    const prevYearProfit = roundCurrency(prevYearRevenue - prevYearExpenses);
    const deltaRevenueBRL = roundCurrency(currentRevenue - prevYearRevenue);
    const deltaRevenuePct =
      prevYearRevenue > 0
        ? Number((((currentRevenue - prevYearRevenue) / prevYearRevenue) * 100).toFixed(1))
        : null;

    const [y, m, dNum] = date.split('-').map(Number);
    const dow = new Date(y, (m || 1) - 1, dNum || 1).getDay();

    points.push({
      date,
      dateLabel: `${String(dNum).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
      weekday: WEEKDAY_SHORT_PT[dow] || '',
      prevYearDate,
      currentRevenue,
      prevYearRevenue,
      currentIssued: roundCurrency(currAgg.issued),
      prevYearIssued: roundCurrency(prevAgg.issued),
      currentExpenses,
      currentProfit,
      prevYearExpenses,
      prevYearProfit,
      salesCount: currAgg.salesCount,
      prevYearSalesCount: prevAgg.salesCount,
      avgTicketDay: currAgg.salesCount > 0 ? roundCurrency(currAgg.salesAmount / currAgg.salesCount) : 0,
      prevYearAvgTicketDay: prevAgg.salesCount > 0 ? roundCurrency(prevAgg.salesAmount / prevAgg.salesCount) : 0,
      deltaRevenueBRL,
      deltaRevenuePct,
    });
  }
  return points;
}

export function computeMonthlyYoYComparison(params: {
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  transactions: FinancialTransaction[];
  baseYear?: number;
  referenceDate?: string;
}): import('../types/finance').MonthlyYoYComparisonPoint[] {
  const baseYear = params.baseYear ?? new Date().getFullYear();
  const prevYear = baseYear - 1;
  const [referenceYear, referenceMonth, referenceDay] = (params.referenceDate || todayISO())
    .split('-')
    .map(Number);
  const shouldIncludeDate = (date: string) => {
    if (baseYear !== referenceYear || Number(date.slice(5, 7)) !== referenceMonth) return true;
    const dateYear = Number(date.slice(0, 4));
    if (dateYear !== baseYear && dateYear !== prevYear) return true;
    return Number(date.slice(8, 10)) <= referenceDay;
  };

  type MonthAgg = { revenue: number; expenses: number; notesIssued: number };
  const byMonth = new Map<string, MonthAgg>();
  const ensureMonth = (mk: string): MonthAgg | null => {
    if (!mk || mk.length < 7) return null;
    const key = mk.slice(0, 7);
    let curr = byMonth.get(key);
    if (!curr) {
      curr = { revenue: 0, expenses: 0, notesIssued: 0 };
      byMonth.set(key, curr);
    }
    return curr;
  };

  for (const n of params.notes) {
    if (n.status === 'cancelada' || !shouldIncludeDate(n.openingDate)) continue;
    const m = ensureMonth(getMonthKey(n.openingDate));
    if (m) m.notesIssued += n.totalAmount;
  }

  for (const inst of params.installments) {
    const effectiveDate = inst.paidDate || inst.dueDate;
    if (inst.noteStatus === 'cancelada' || inst.paidAmount <= 0 || !shouldIncludeDate(effectiveDate)) continue;
    const m = ensureMonth(getMonthKey(effectiveDate));
    if (m) m.revenue += inst.paidAmount;
  }

  for (const tx of params.transactions) {
    const effectiveDate = tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate;
    if (!shouldIncludeDate(effectiveDate)) continue;
    const mk = getMonthKey(effectiveDate);
    const m = ensureMonth(mk);
    if (!m) continue;
    if (tx.type === 'receita') {
      if (!tx.installmentId && tx.status === 'pago') m.revenue += tx.amount;
    } else if (tx.status === 'pago') {
      m.expenses += tx.amount;
    }
  }

  let prevMonthRev: number | null = null;
  const rows: import('../types/finance').MonthlyYoYComparisonPoint[] = [];

  for (let monthIdx = 1; monthIdx <= 12; monthIdx += 1) {
    const mm = String(monthIdx).padStart(2, '0');
    const currentYearKey = `${baseYear}-${mm}`;
    const prevYearKey = `${prevYear}-${mm}`;

    const cAgg = byMonth.get(currentYearKey) || { revenue: 0, expenses: 0, notesIssued: 0 };
    const pAgg = byMonth.get(prevYearKey) || { revenue: 0, expenses: 0, notesIssued: 0 };

    const currentRevenue = roundCurrency(cAgg.revenue);
    const prevYearRevenue = roundCurrency(pAgg.revenue);
    const currentExpenses = roundCurrency(cAgg.expenses);
    const prevYearExpenses = roundCurrency(pAgg.expenses);
    const currentNetProfit = roundCurrency(currentRevenue - currentExpenses);
    const prevYearNetProfit = roundCurrency(prevYearRevenue - prevYearExpenses);
    const currentMarginPct = currentRevenue > 0 ? Number(((currentNetProfit / currentRevenue) * 100).toFixed(1)) : 0;
    const prevYearMarginPct = prevYearRevenue > 0 ? Number(((prevYearNetProfit / prevYearRevenue) * 100).toFixed(1)) : 0;

    const momDeltaPct =
      prevMonthRev !== null && prevMonthRev > 0
        ? Number((((currentRevenue - prevMonthRev) / prevMonthRev) * 100).toFixed(1))
        : null;
    prevMonthRev = currentRevenue;

    const yoyRevenueDeltaPct =
      prevYearRevenue > 0
        ? Number((((currentRevenue - prevYearRevenue) / prevYearRevenue) * 100).toFixed(1))
        : null;
    const yoyProfitDeltaPct =
      prevYearNetProfit !== 0
        ? Number((((currentNetProfit - prevYearNetProfit) / Math.abs(prevYearNetProfit)) * 100).toFixed(1))
        : null;

    rows.push({
      monthIndex: monthIdx,
      monthShort: MONTH_SHORT_PT[monthIdx - 1],
      monthFull: MONTH_FULL_PT[monthIdx - 1],
      currentYearKey,
      prevYearKey,
      currentRevenue,
      prevYearRevenue,
      currentExpenses,
      prevYearExpenses,
      currentNetProfit,
      prevYearNetProfit,
      currentMarginPct,
      prevYearMarginPct,
      currentNotesIssued: roundCurrency(cAgg.notesIssued),
      prevYearNotesIssued: roundCurrency(pAgg.notesIssued),
      momDeltaPct,
      yoyRevenueDeltaPct,
      yoyProfitDeltaPct,
    });
  }

  return rows;
}

export function computeMultiYearComparisonTable(params: {
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  transactions: FinancialTransaction[];
  appointments?: BoutiqueAppointment[];
  consignments?: import('../types/finance').BoutiqueConsignment[];
}): import('../types/finance').AnnualYearComparisonRow[] {
  const currentYear = new Date().getFullYear();
  const currentDate = todayISO();
  const previousYearCutoff = shiftIsoYear(currentDate, -1);
  const yearsSet = new Set<number>([currentYear, currentYear - 1]);

  const addYear = (iso: string) => {
    if (!iso || iso.length < 4) return;
    const y = Number(iso.slice(0, 4));
    if (Number.isFinite(y) && y >= 2000 && y <= 2100) yearsSet.add(y);
  };

  params.notes.forEach((n) => addYear(n.openingDate));
  params.installments.forEach((i) => addYear(i.paidDate || i.dueDate));
  params.transactions.forEach((t) => addYear(t.paidDate || t.dueDate));
  (params.appointments || []).forEach((a) => addYear(a.date));
  (params.consignments || []).forEach((c) => addYear(c.withdrawnDate));

  const years = Array.from(yearsSet).sort((a, b) => a - b);

  const rawRows = years.map((year) => {
    const yStr = String(year);
    const cutoffDate = year === currentYear ? currentDate : `${year}-12-31`;
    const yrNotes = params.notes.filter(
      (n) => n.status !== 'cancelada' && n.openingDate.startsWith(yStr) && n.openingDate <= cutoffDate
    );
    const yrInsts = params.installments.filter((i) => i.noteStatus !== 'cancelada');

    let revenuePaid = 0;
    let revenuePending = 0;
    let fixedExpenses = 0;
    let variableExpenses = 0;
    let financialExpenses = 0;
    let notesReceived = 0;
    let notesOpen = 0;

    for (const inst of yrInsts) {
      const effectiveDate = inst.paidDate || inst.dueDate;
      if (effectiveDate > cutoffDate) continue;
      const paidYr = effectiveDate.slice(0, 4);
      const dueYr = inst.dueDate.slice(0, 4);
      if (inst.paidAmount > 0 && paidYr === yStr) {
        revenuePaid += inst.paidAmount;
        notesReceived += inst.paidAmount;
      }
      if (inst.remainingAmount > 0 && dueYr === yStr && inst.dueDate <= cutoffDate) {
        notesOpen += inst.remainingAmount;
      }
    }

    for (const tx of params.transactions) {
      const eff = tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate;
      if (!eff.startsWith(yStr) || eff > cutoffDate) continue;
      if (tx.type === 'receita') {
        if (!tx.installmentId) {
          if (tx.status === 'pago') revenuePaid += tx.amount;
          else revenuePending += tx.amount;
        }
      } else {
        if (tx.status === 'pago') {
          if (tx.costType === 'fixo') fixedExpenses += tx.amount;
          else if (tx.costType === 'variavel') variableExpenses += tx.amount;
          else financialExpenses += tx.amount;
        }
      }
    }

    const notesIssuedTotal = roundCurrency(yrNotes.reduce((s, n) => s + n.totalAmount, 0));
    const totalExpenses = roundCurrency(fixedExpenses + variableExpenses + financialExpenses);
    revenuePaid = roundCurrency(revenuePaid);
    const netResult = roundCurrency(revenuePaid - totalExpenses);
    const netMarginPct = revenuePaid > 0 ? Number(((netResult / revenuePaid) * 100).toFixed(1)) : 0;
    const recoveryRatePct = notesIssuedTotal > 0 ? Number(((notesReceived / notesIssuedTotal) * 100).toFixed(1)) : 0;
    const avgTicketBRL = yrNotes.length > 0 ? roundCurrency(notesIssuedTotal / yrNotes.length) : 0;
    const completedAppointments = (params.appointments || []).filter(
      (a) => a.date.startsWith(yStr) && a.date <= cutoffDate && a.status === 'concluido'
    ).length;
    const consignmentsConvertedBRL = roundCurrency(
      (params.consignments || [])
        .filter((c) => c.withdrawnDate.startsWith(yStr) && c.withdrawnDate <= cutoffDate)
        .reduce((s, c) => s + (c.convertedValue || 0), 0)
    );

    return {
      year,
      revenuePaid,
      revenuePending: roundCurrency(revenuePending),
      fixedExpenses: roundCurrency(fixedExpenses),
      variableExpenses: roundCurrency(variableExpenses),
      financialExpenses: roundCurrency(financialExpenses),
      totalExpenses,
      netResult,
      netMarginPct,
      notesIssuedTotal,
      notesCount: yrNotes.length,
      notesReceived: roundCurrency(notesReceived),
      notesOpen: roundCurrency(notesOpen),
      recoveryRatePct,
      avgTicketBRL,
      completedAppointments,
      consignmentsConvertedBRL,
      yoyRevenueDeltaPct: null as number | null,
      yoyProfitDeltaPct: null as number | null,
    };
  });

  let previousYearToDateRevenue = 0;
  let previousYearToDateExpenses = 0;
  for (const inst of params.installments) {
    const effectiveDate = inst.paidDate || inst.dueDate;
    if (
      inst.noteStatus !== 'cancelada' &&
      inst.paidAmount > 0 &&
      effectiveDate.startsWith(String(currentYear - 1)) &&
      effectiveDate <= previousYearCutoff
    ) {
      previousYearToDateRevenue += inst.paidAmount;
    }
  }
  for (const tx of params.transactions) {
    const effectiveDate = tx.status === 'pago' && tx.paidDate ? tx.paidDate : tx.dueDate;
    if (!effectiveDate.startsWith(String(currentYear - 1)) || effectiveDate > previousYearCutoff) continue;
    if (tx.type === 'receita' && tx.status === 'pago' && !tx.installmentId) {
      previousYearToDateRevenue += tx.amount;
    } else if (tx.type === 'despesa' && tx.status === 'pago') {
      previousYearToDateExpenses += tx.amount;
    }
  }
  previousYearToDateRevenue = roundCurrency(previousYearToDateRevenue);
  const previousYearToDateResult = roundCurrency(
    previousYearToDateRevenue - previousYearToDateExpenses
  );

  const rowsByYear = new Map(rawRows.map((row) => [row.year, row]));
  return rawRows
    .map((row) => {
      const prev = rowsByYear.get(row.year - 1);
      if (!prev) return row;
      const previousRevenue =
        row.year === currentYear ? previousYearToDateRevenue : prev.revenuePaid;
      const previousNetResult =
        row.year === currentYear ? previousYearToDateResult : prev.netResult;
      return {
        ...row,
        yoyRevenueDeltaPct:
          previousRevenue > 0
            ? Number((((row.revenuePaid - previousRevenue) / previousRevenue) * 100).toFixed(1))
            : null,
        yoyProfitDeltaPct:
          previousNetResult !== 0
            ? Number((((row.netResult - previousNetResult) / Math.abs(previousNetResult)) * 100).toFixed(1))
            : null,
      };
    })
    .sort((a, b) => b.year - a.year);
}

export function computeBoutiqueEnterpriseKpis(params: {
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  retailKpis: import('../types/finance').BoutiqueRetailKpis;
  clients: BoutiqueClient[];
  notes: PromissoryNote[];
  transactions: FinancialTransaction[];
  quotes: import('../types/finance').BoutiqueQuote[];
  consignments: import('../types/finance').BoutiqueConsignment[];
  storeMonthlyHours: number;
}): import('../types/finance').BoutiqueEnterpriseKpis {
  const { metrics, inventoryMetrics, retailKpis, clients, notes, transactions, quotes, consignments, storeMonthlyHours } =
    params;

  const revenue = Math.max(0, metrics.totalRevenuePaid);
  const avgInvCost = Math.max(1, inventoryMetrics.inventoryCostValue);
  const estimatedGrossMarginRatio =
    inventoryMetrics.averageGrossMarginPct > 0 ? inventoryMetrics.averageGrossMarginPct / 100 : 0.45;
  const grossProfitEstimated = revenue * estimatedGrossMarginRatio;
  const gmroi =
    inventoryMetrics.inventoryCostValue > 0 ? Number((grossProfitEstimated / avgInvCost).toFixed(2)) : 0;

  const totalStockAvailable = Math.max(1, inventoryMetrics.totalPiecesInStock + retailKpis.totalSoldPiecesEstimate);
  const sellThroughPct =
    totalStockAvailable > 0
      ? Number(Math.min(100, (retailKpis.totalSoldPiecesEstimate / totalStockAvailable) * 100).toFixed(1))
      : 0;

  const estimatedCogs = Math.max(0, revenue * (1 - estimatedGrossMarginRatio));
  const inventoryTurnover =
    inventoryMetrics.inventoryCostValue > 0 ? Number((estimatedCogs / avgInvCost).toFixed(2)) : 0;
  const daysInventoryOnHand = inventoryTurnover > 0 ? Math.min(999, Math.round(365 / inventoryTurnover)) : 0;

  const contributionMarginBRL = roundCurrency(revenue - metrics.variableCostsTotal);
  const contributionMarginPct = revenue > 0 ? Number(((contributionMarginBRL / revenue) * 100).toFixed(1)) : 0;
  const fixedCostRatioPct = revenue > 0 ? Number(((metrics.fixedCostsTotal / revenue) * 100).toFixed(1)) : 0;

  const cashConversionCycleDays = metrics.pmrDays - metrics.pmpDays;
  const avgMonthlyBurn = Math.max(1, metrics.totalExpensePaid > 0 ? metrics.totalExpensePaid / 3 : metrics.fixedCostsTotal || 1);
  const cashRunwayMonths =
    metrics.consolidatedBalance > 0 && avgMonthlyBurn > 0
      ? Number((metrics.consolidatedBalance / avgMonthlyBurn).toFixed(1))
      : 0;

  const clientPurchaseCounts = new Map<string, number>();
  for (const n of notes) {
    if (n.status === 'cancelada') continue;
    const k = n.clientName.trim().toLowerCase();
    clientPurchaseCounts.set(k, (clientPurchaseCounts.get(k) || 0) + 1);
  }
  for (const tx of transactions) {
    if (tx.type !== 'receita' || tx.status !== 'pago' || tx.installmentId) continue;
    const k = (tx.counterparty || '').trim().toLowerCase();
    if (k) clientPurchaseCounts.set(k, (clientPurchaseCounts.get(k) || 0) + 1);
  }
  const activeClientsCount = Math.max(clients.length, clientPurchaseCounts.size);
  const repeatCount = Array.from(clientPurchaseCounts.values()).filter((c) => c >= 2).length;
  const repeatPurchaseClientPct =
    clientPurchaseCounts.size > 0 ? Number(((repeatCount / clientPurchaseCounts.size) * 100).toFixed(1)) : 0;
  const averageClientLtvBRL = activeClientsCount > 0 ? roundCurrency(revenue / activeClientsCount) : 0;

  const validQuotes = quotes.filter((q) => q.status !== 'rascunho');
  const convertedQuotes = validQuotes.filter((q) => q.status === 'aprovado' || q.status === 'convertido').length;
  const quotesConversionPct =
    validQuotes.length > 0 ? Number(((convertedQuotes / validQuotes.length) * 100).toFixed(1)) : 0;

  const totalConsValue = consignments.reduce((s, c) => s + (c.totalValue || 0), 0);
  const convertedConsValue = consignments.reduce((s, c) => s + (c.convertedValue || 0), 0);
  const consignmentConversionPct =
    totalConsValue > 0 ? Number(((convertedConsValue / totalConsValue) * 100).toFixed(1)) : 0;

  const storeHoursSafe = Math.max(1, storeMonthlyHours);
  const revenuePerHourBRL = roundCurrency(revenue / storeHoursSafe);
  const profitPerHourBRL = roundCurrency(metrics.netResultPaid / storeHoursSafe);

  return {
    gmroi,
    sellThroughPct,
    inventoryTurnover,
    daysInventoryOnHand,
    contributionMarginBRL,
    contributionMarginPct,
    fixedCostRatioPct,
    cashConversionCycleDays,
    cashRunwayMonths,
    averageClientLtvBRL,
    activeClientsCount,
    repeatPurchaseClientPct,
    quotesConversionPct,
    consignmentConversionPct,
    revenuePerHourBRL,
    profitPerHourBRL,
  };
}

