import { StoreStructuralSettings, UserProfile } from '../types/finance';

export const DEFAULT_STRUCTURAL_SETTINGS: StoreStructuralSettings = {
  rentBRL: 4500,
  utilitiesBRL: 650,
  internetPhoneBRL: 220,
  erpSoftwareBRL: 190,
  accountingBRL: 650,
  fixedPayrollBRL: 4800,
  proLaboreBRL: 3500,
  cleaningMaintenanceBRL: 380,
  fixedMarketingBRL: 800,
  insuranceOtherBRL: 310,
  taxPercent: 6.0,
  debitFeePercent: 1.5,
  creditCashFeePercent: 3.2,
  creditInstallmentFeePercent: 6.5,
  avgCommissionPercent: 5.0,
  packagingPerSaleBRL: 8.5,
  freightPerSaleBRL: 0,
  expectedDelinquencyPercent: 2.0,
  emergencyReservePercent: 5.0,
  desiredNetMarginPercent: 15.0,
  estimatedCmvPercent: 42.0,
  defaultInterestRateMonthly: 2.0,
  monthlyRevenueGoal: 65000,
  minSurvivalGoalBRL: 45000,
  idealGoalBRL: 72000,
  stretchGoalBRL: 90000,
  dailyRevenueGoalBRL: 2500,
  targetAvgTicketBRL: 380,
  targetPiecesPerTicket: 2.4,
  targetConversionPct: 35,
  maxDelinquencyPct: 4.0,
};

export function resolveStructuralSettings(profile?: UserProfile | null): StoreStructuralSettings {
  const base = DEFAULT_STRUCTURAL_SETTINGS;
  const saved = profile?.structuralSettings;
  const num = (v: unknown, fallback: number, min = 0, max = 100_000_000): number => {
    const parsed = Number(v);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  return {
    rentBRL: num(saved?.rentBRL, base.rentBRL),
    utilitiesBRL: num(saved?.utilitiesBRL, base.utilitiesBRL),
    internetPhoneBRL: num(saved?.internetPhoneBRL, base.internetPhoneBRL),
    erpSoftwareBRL: num(saved?.erpSoftwareBRL, base.erpSoftwareBRL),
    accountingBRL: num(saved?.accountingBRL, base.accountingBRL),
    fixedPayrollBRL: num(saved?.fixedPayrollBRL, base.fixedPayrollBRL),
    proLaboreBRL: num(saved?.proLaboreBRL, base.proLaboreBRL),
    cleaningMaintenanceBRL: num(saved?.cleaningMaintenanceBRL, base.cleaningMaintenanceBRL),
    fixedMarketingBRL: num(saved?.fixedMarketingBRL, base.fixedMarketingBRL),
    insuranceOtherBRL: num(saved?.insuranceOtherBRL, base.insuranceOtherBRL),
    taxPercent: num(saved?.taxPercent, profile?.defaultTaxPercent ?? base.taxPercent, 0, 100),
    debitFeePercent: num(saved?.debitFeePercent, base.debitFeePercent, 0, 100),
    creditCashFeePercent: num(saved?.creditCashFeePercent, profile?.defaultCardFeePercent ?? base.creditCashFeePercent, 0, 100),
    creditInstallmentFeePercent: num(saved?.creditInstallmentFeePercent, base.creditInstallmentFeePercent, 0, 100),
    avgCommissionPercent: num(saved?.avgCommissionPercent, profile?.defaultCommissionPercent ?? base.avgCommissionPercent, 0, 100),
    packagingPerSaleBRL: num(saved?.packagingPerSaleBRL, base.packagingPerSaleBRL, 0, 10000),
    freightPerSaleBRL: num(saved?.freightPerSaleBRL, base.freightPerSaleBRL, 0, 10000),
    expectedDelinquencyPercent: num(saved?.expectedDelinquencyPercent, base.expectedDelinquencyPercent, 0, 100),
    emergencyReservePercent: num(saved?.emergencyReservePercent, base.emergencyReservePercent, 0, 100),
    desiredNetMarginPercent: num(saved?.desiredNetMarginPercent, profile?.defaultDesiredMarginPercent ?? base.desiredNetMarginPercent, 0, 95),
    estimatedCmvPercent: num(saved?.estimatedCmvPercent, base.estimatedCmvPercent, 0, 95),
    defaultInterestRateMonthly: num(saved?.defaultInterestRateMonthly, profile?.defaultInterestRate ?? base.defaultInterestRateMonthly, 0, 100),
    monthlyRevenueGoal: num(saved?.monthlyRevenueGoal, profile?.monthlyRevenueGoal ?? base.monthlyRevenueGoal),
    minSurvivalGoalBRL: num(saved?.minSurvivalGoalBRL, base.minSurvivalGoalBRL),
    idealGoalBRL: num(saved?.idealGoalBRL, base.idealGoalBRL),
    stretchGoalBRL: num(saved?.stretchGoalBRL, base.stretchGoalBRL),
    dailyRevenueGoalBRL: num(saved?.dailyRevenueGoalBRL, base.dailyRevenueGoalBRL),
    targetAvgTicketBRL: num(saved?.targetAvgTicketBRL, base.targetAvgTicketBRL, 1),
    targetPiecesPerTicket: num(saved?.targetPiecesPerTicket, base.targetPiecesPerTicket, 0.5, 50),
    targetConversionPct: num(saved?.targetConversionPct, base.targetConversionPct, 0, 100),
    maxDelinquencyPct: num(saved?.maxDelinquencyPct, base.maxDelinquencyPct, 0, 100),
    updatedAt: saved?.updatedAt,
  };
}

export interface FixedCostLineItem {
  key: keyof StoreStructuralSettings;
  label: string;
  category: string;
  amount: number;
}

export function getFixedCostLineItems(s: StoreStructuralSettings): FixedCostLineItem[] {
  return [
    { key: 'rentBRL', label: 'Aluguel / Condomínio / IPTU', category: 'Estrutura', amount: s.rentBRL },
    { key: 'fixedPayrollBRL', label: 'Folha Fixa / Encargos', category: 'Equipe', amount: s.fixedPayrollBRL },
    { key: 'proLaboreBRL', label: 'Pró-Labore', category: 'Equipe', amount: s.proLaboreBRL },
    { key: 'fixedMarketingBRL', label: 'Marketing Fixo / Tráfego', category: 'Comercial', amount: s.fixedMarketingBRL },
    { key: 'utilitiesBRL', label: 'Energia & Água', category: 'Estrutura', amount: s.utilitiesBRL },
    { key: 'accountingBRL', label: 'Contabilidade & Assessoria', category: 'Administrativo', amount: s.accountingBRL },
    { key: 'cleaningMaintenanceBRL', label: 'Limpeza & Manutenção', category: 'Estrutura', amount: s.cleaningMaintenanceBRL },
    { key: 'insuranceOtherBRL', label: 'Seguros, Segurança & Outros', category: 'Administrativo', amount: s.insuranceOtherBRL },
    { key: 'internetPhoneBRL', label: 'Internet & Telefonia', category: 'Estrutura', amount: s.internetPhoneBRL },
    { key: 'erpSoftwareBRL', label: 'Sistemas / Softwares / ERP', category: 'Tecnologia', amount: s.erpSoftwareBRL },
  ];
}

export interface StructuralFinanceSummary {
  totalFixedMonthlyBRL: number;
  fixedCostPerHourBRL: number;
  fixedCostPerBusinessDayBRL: number;
  avgCardFeePercent: number;
  unitExtrasPercentOnTicket: number;
  totalVariableDeductionsPercent: number;
  contributionMarginPercent: number;
  breakEvenRevenueBRL: number;
  suggestedMinSurvivalGoalBRL: number;
  suggestedIdealGoalBRL: number;
  suggestedStretchGoalBRL: number;
  suggestedDailyGoalBRL: number;
  suggestedGoalPerSellerBRL: number;
  effectiveMarkupNeeded: number;
  isHealthyStructure: boolean;
}

export function computeStructuralFinanceSummary(
  s: StoreStructuralSettings,
  storeMonthlyHours = 176,
  activeSellersCount = 2,
  businessDaysPerMonth = 26
): StructuralFinanceSummary {
  const safeHours = Math.max(1, storeMonthlyHours);
  const safeSellers = Math.max(1, activeSellersCount);
  const safeDays = Math.max(1, businessDaysPerMonth);
  const safeTicket = Math.max(1, s.targetAvgTicketBRL || 350);

  const totalFixedMonthlyBRL = Number(
    getFixedCostLineItems(s).reduce((sum, item) => sum + Math.max(0, item.amount), 0).toFixed(2)
  );
  const avgCardFeePercent = Number(
    ((s.debitFeePercent * 0.25 + s.creditCashFeePercent * 0.35 + s.creditInstallmentFeePercent * 0.4)).toFixed(2)
  );
  const unitExtrasPercentOnTicket = Number(
    (((Math.max(0, s.packagingPerSaleBRL) + Math.max(0, s.freightPerSaleBRL)) / safeTicket) * 100).toFixed(2)
  );

  const totalVariableDeductionsPercent = Number(
    (
      s.estimatedCmvPercent +
      s.taxPercent +
      avgCardFeePercent +
      s.avgCommissionPercent +
      s.expectedDelinquencyPercent +
      unitExtrasPercentOnTicket
    ).toFixed(2)
  );

  const contributionMarginPercent = Number(Math.max(0, 100 - totalVariableDeductionsPercent).toFixed(2));
  const cmRatio = contributionMarginPercent / 100;
  const breakEvenRevenueBRL = cmRatio > 0.02 ? Number((totalFixedMonthlyBRL / cmRatio).toFixed(2)) : 0;

  const targetBufferRatio = Math.max(0.05, cmRatio - (s.emergencyReservePercent + s.desiredNetMarginPercent) / 100);
  const suggestedMinSurvivalGoalBRL = Math.ceil((breakEvenRevenueBRL * 1.1) / 500) * 500;
  const suggestedIdealRaw = totalFixedMonthlyBRL / (cmRatio > 0.05 ? Math.max(0.08, targetBufferRatio) : 0.25);
  const suggestedIdealGoalBRL = Math.max(
    suggestedMinSurvivalGoalBRL + 2000,
    Math.ceil(suggestedIdealRaw / 1000) * 1000
  );
  const suggestedStretchGoalBRL = Math.ceil((suggestedIdealGoalBRL * 1.25) / 1000) * 1000;
  const suggestedDailyGoalBRL = Math.ceil(suggestedIdealGoalBRL / safeDays / 50) * 50;
  const suggestedGoalPerSellerBRL = Math.ceil(suggestedIdealGoalBRL / safeSellers / 500) * 500;

  const nonCmvVarRatio =
    (s.taxPercent + avgCardFeePercent + s.avgCommissionPercent + s.expectedDelinquencyPercent + unitExtrasPercentOnTicket + s.desiredNetMarginPercent + s.emergencyReservePercent) /
    100;
  const effectiveMarkupNeeded =
    nonCmvVarRatio < 0.85 && s.estimatedCmvPercent > 0
      ? Number((1 / Math.max(0.15, 1 - nonCmvVarRatio)).toFixed(2))
      : 2.5;

  return {
    totalFixedMonthlyBRL,
    fixedCostPerHourBRL: Number((totalFixedMonthlyBRL / safeHours).toFixed(2)),
    fixedCostPerBusinessDayBRL: Number((totalFixedMonthlyBRL / safeDays).toFixed(2)),
    avgCardFeePercent,
    unitExtrasPercentOnTicket,
    totalVariableDeductionsPercent,
    contributionMarginPercent,
    breakEvenRevenueBRL,
    suggestedMinSurvivalGoalBRL,
    suggestedIdealGoalBRL,
    suggestedStretchGoalBRL,
    suggestedDailyGoalBRL,
    suggestedGoalPerSellerBRL,
    effectiveMarkupNeeded,
    isHealthyStructure: contributionMarginPercent >= 25 && totalVariableDeductionsPercent <= 75,
  };
}
