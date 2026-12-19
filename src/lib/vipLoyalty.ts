import { BoutiqueClient, VipLoyaltyTier } from '../types/finance';

export interface VipTierConfig {
  tier: VipLoyaltyTier;
  label: string;
  shortLabel: string;
  discountPercent: number;
  description: string;
  badgeClass: string;
  accentHex: string;
}

export const VIP_LOYALTY_TIERS: VipTierConfig[] = [
  {
    tier: 'padrao',
    label: 'Padrão (0% desc.)',
    shortLabel: 'Padrão',
    discountPercent: 0,
    description: 'Cadastro regular sem desconto automático no PDV.',
    badgeClass: 'bg-zinc-800/80 text-zinc-300 border-zinc-700',
    accentHex: '#a1a1aa',
  },
  {
    tier: 'prata',
    label: 'VIP Prata (5% desc.)',
    shortLabel: 'VIP Prata · 5%',
    discountPercent: 5,
    description: 'Desconto automático de 5% em compras no PDV e Nova Venda.',
    badgeClass: 'bg-slate-400/15 text-slate-200 border-slate-400/40',
    accentHex: '#cbd5e1',
  },
  {
    tier: 'ouro',
    label: 'VIP Ouro (10% desc.)',
    shortLabel: 'VIP Ouro · 10%',
    discountPercent: 10,
    description: 'Desconto automático de 10% + prioridade em novidades.',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/50',
    accentHex: '#f59e0b',
  },
  {
    tier: 'diamante',
    label: 'VIP Diamante (15% desc.)',
    shortLabel: 'VIP Diamante · 15%',
    discountPercent: 15,
    description: 'Desconto automático de 15% + atendimento concierge exclusivo.',
    badgeClass: 'bg-red-600/20 text-amber-200 border-amber-400/70',
    accentHex: '#fbbf24',
  },
];

export const VIP_TIER_MAP: Record<VipLoyaltyTier, VipTierConfig> = VIP_LOYALTY_TIERS.reduce(
  (acc, item) => {
    acc[item.tier] = item;
    return acc;
  },
  {} as Record<VipLoyaltyTier, VipTierConfig>
);

export function normalizeVipTier(value?: string | null): VipLoyaltyTier {
  if (value === 'prata' || value === 'ouro' || value === 'diamante' || value === 'padrao') {
    return value;
  }
  return 'padrao';
}

export function getVipTierConfig(tier?: VipLoyaltyTier | null): VipTierConfig {
  return VIP_TIER_MAP[normalizeVipTier(tier)];
}

export function resolveClientVipDiscount(client?: BoutiqueClient | null): {
  tier: VipLoyaltyTier;
  label: string;
  shortLabel: string;
  discountPercent: number;
} {
  if (!client) {
    return {
      tier: 'padrao',
      label: VIP_TIER_MAP.padrao.label,
      shortLabel: VIP_TIER_MAP.padrao.shortLabel,
      discountPercent: 0,
    };
  }
  const tier = normalizeVipTier(client.vipTier);
  const cfg = VIP_TIER_MAP[tier];
  const explicitDiscount =
    typeof client.vipDiscountPercent === 'number' && Number.isFinite(client.vipDiscountPercent)
      ? Math.max(0, Math.min(50, client.vipDiscountPercent))
      : cfg.discountPercent;
  return {
    tier,
    label: cfg.label,
    shortLabel: cfg.shortLabel,
    discountPercent: explicitDiscount,
  };
}

export function computeVipDiscountAmount(subtotalBRL: number, discountPercent: number): number {
  if (!Number.isFinite(subtotalBRL) || subtotalBRL <= 0) return 0;
  const pct = Math.max(0, Math.min(50, Number(discountPercent) || 0));
  return Number(((subtotalBRL * pct) / 100).toFixed(2));
}
