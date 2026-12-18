import {
  BoutiqueProduct,
  PromoCampaign,
  ReturnedSaleItem,
  SalePaymentMethod,
  SaleTransactionRecord,
  VALIDATION_LIMITS,
} from '../types/finance';

export type BoutiqueSalePaymentMethod = SalePaymentMethod;

export interface BoutiqueSaleInput {
  clientId?: string;
  clientName: string;
  clientDocument: string;
  clientPhone: string;
  paymentMethod: BoutiqueSalePaymentMethod;
  accountId: string;
  sellerName?: string;
  roomLabel?: string;
  installmentsCount: number;
  firstDueDate: string;
  interestRateMonthly: number;
  items: { product: BoutiqueProduct; quantity: number; unitPrice: number }[];
  discount: number;
  storeCreditUsedBRL?: number;
  giftCardUsedBRL?: number;
  cardFeePercent?: number;
  taxPercent?: number;
  commissionPercent?: number;
  notes: string;
}

export interface PreparedBoutiqueSale {
  items: BoutiqueSaleInput['items'];
  subtotal: number;
  discount: number;
  storeCreditUsedBRL: number;
  giftCardUsedBRL: number;
  finalTotal: number;
  estimatedCostBRL: number;
  estimatedFeesAndCommissionBRL: number;
  estimatedNetProfitBRL: number;
  summaryText: string;
}

export class BoutiqueSaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoutiqueSaleError';
  }
}

export function computePromoCampaignDiscount(
  items: { product: BoutiqueProduct; quantity: number; unitPrice: number }[],
  campaigns: PromoCampaign[],
  todayStr: string
): { campaignName: string; discountBRL: number } | null {
  const active = campaigns.filter(
    (c) => c.active && (!c.validFrom || todayStr >= c.validFrom) && (!c.validUntil || todayStr <= c.validUntil)
  );
  if (active.length === 0) return null;

  let best: { campaignName: string; discountBRL: number } | null = null;
  for (const camp of active) {
    const eligible = items.filter((i) => {
      const brandOk =
        !camp.brandFilter ||
        (i.product.brand || '').toLowerCase().includes(camp.brandFilter.toLowerCase());
      const catOk =
        !camp.categoryFilter ||
        i.product.category.toLowerCase().includes(camp.categoryFilter.toLowerCase());
      return brandOk && catOk;
    });
    const totalEligibleQty = eligible.reduce((s, i) => s + i.quantity, 0);
    if (totalEligibleQty < Math.max(1, camp.minPieces)) continue;
    const eligibleSubtotal = eligible.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const disc = Number(((eligibleSubtotal * Math.max(0, Math.min(80, camp.discountPercent))) / 100).toFixed(2));
    if (disc > 0 && (!best || disc > best.discountBRL)) {
      best = { campaignName: camp.name, discountBRL: disc };
    }
  }
  return best;
}

export function prepareBoutiqueSale(
  input: BoutiqueSaleInput,
  ownerId?: string
): PreparedBoutiqueSale {
  if (!input.clientName.trim()) {
    throw new BoutiqueSaleError('Informe o nome do cliente para concluir a venda.');
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new BoutiqueSaleError('Adicione ao menos uma peça ao carrinho.');
  }
  if (input.items.length > 100) {
    throw new BoutiqueSaleError('Uma venda pode conter no máximo 100 peças diferentes.');
  }

  const groupedItems = new Map<string, BoutiqueSaleInput['items'][number]>();
  for (const item of input.items) {
    const { product, quantity, unitPrice } = item;
    if (
      !product?.id ||
      !VALIDATION_LIMITS.ID_REGEX.test(product.id) ||
      (ownerId && product.ownerId !== ownerId)
    ) {
      throw new BoutiqueSaleError('Uma peça do carrinho não pertence a esta loja. Atualize o catálogo e tente novamente.');
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
      throw new BoutiqueSaleError(`Quantidade inválida para "${product.name}".`);
    }
    if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > VALIDATION_LIMITS.MAX_AMOUNT) {
      throw new BoutiqueSaleError(`Preço inválido para "${product.name}".`);
    }
    if (!Number.isInteger(product.stockQty) || product.stockQty < 0 || product.stockQty > 1_000_000) {
      throw new BoutiqueSaleError(`O estoque de "${product.name}" está inválido. Corrija o cadastro antes de vender.`);
    }

    const existing = groupedItems.get(product.id);
    if (existing) {
      if (existing.unitPrice !== unitPrice) {
        throw new BoutiqueSaleError(`O preço de "${product.name}" diverge entre itens do carrinho.`);
      }
      const combinedQuantity = existing.quantity + quantity;
      if (combinedQuantity > 1_000_000) {
        throw new BoutiqueSaleError(`A quantidade para "${product.name}" excede o limite permitido.`);
      }
      groupedItems.set(product.id, { ...existing, quantity: combinedQuantity });
    } else {
      groupedItems.set(product.id, item);
    }
  }

  const items = Array.from(groupedItems.values());
  for (const item of items) {
    if (item.quantity > item.product.stockQty) {
      throw new BoutiqueSaleError(
        `Estoque insuficiente para "${item.product.name}". Disponível: ${item.product.stockQty}; solicitado: ${item.quantity}.`
      );
    }
  }

  const discount = Number(input.discount);
  if (!Number.isFinite(discount) || discount < 0 || discount > VALIDATION_LIMITS.MAX_AMOUNT) {
    throw new BoutiqueSaleError('Informe um desconto válido dentro do limite permitido.');
  }

  let subtotalCents = 0;
  let totalCostBRL = 0;
  for (const item of items) {
    const lineSubtotal = item.unitPrice * item.quantity;
    if (
      !Number.isFinite(lineSubtotal) ||
      lineSubtotal > VALIDATION_LIMITS.MAX_AMOUNT ||
      Math.round(item.unitPrice * 100) * item.quantity >
        VALIDATION_LIMITS.MAX_AMOUNT * 100 - subtotalCents
    ) {
      throw new BoutiqueSaleError('O subtotal da venda excede o limite permitido.');
    }
    subtotalCents += Math.round(item.unitPrice * 100) * item.quantity;
    const unitCost = item.product.avgCostPrice ?? item.product.costPrice ?? 0;
    totalCostBRL += unitCost * item.quantity;
  }

  const discountCents = Math.round(discount * 100);
  if (discountCents >= subtotalCents) {
    throw new BoutiqueSaleError('O desconto deve ser maior ou igual a zero e menor que o subtotal.');
  }

  const afterDiscountCents = subtotalCents - discountCents;
  const storeCreditCents = Math.min(
    afterDiscountCents,
    Math.max(0, Math.round((input.storeCreditUsedBRL || 0) * 100))
  );
  const giftCardCents = Math.min(
    afterDiscountCents - storeCreditCents,
    Math.max(0, Math.round((input.giftCardUsedBRL || 0) * 100))
  );
  const finalCents = Math.max(0, afterDiscountCents - storeCreditCents - giftCardCents);

  if (
    input.paymentMethod === 'promissoria' &&
    (!Number.isInteger(input.installmentsCount) ||
      input.installmentsCount < 1 ||
      input.installmentsCount > VALIDATION_LIMITS.MAX_INSTALLMENTS)
  ) {
    throw new BoutiqueSaleError(`Informe uma quantidade de parcelas entre 1 e ${VALIDATION_LIMITS.MAX_INSTALLMENTS}.`);
  }
  if (input.paymentMethod === 'promissoria' && !isValidCalendarDate(input.firstDueDate)) {
    throw new BoutiqueSaleError('Informe uma data válida para o vencimento da primeira parcela.');
  }
  if (input.paymentMethod === 'promissoria' && finalCents < input.installmentsCount) {
    throw new BoutiqueSaleError('O total da venda é insuficiente para gerar parcelas com valor positivo. Reduza a quantidade de parcelas.');
  }

  const netRevenueForMargin = afterDiscountCents / 100;
  const cardRate =
    input.paymentMethod === 'cartao'
      ? (input.cardFeePercent ?? 3.5)
      : input.paymentMethod === 'cartao_debito'
        ? 1.4
        : 0;
  const taxRate = input.taxPercent ?? 6.0;
  const commissionRate = input.commissionPercent ?? 5.0;
  const feesAndCommission = Number(
    ((netRevenueForMargin * (cardRate + taxRate + commissionRate)) / 100).toFixed(2)
  );
  const estimatedCostBRL = Number(totalCostBRL.toFixed(2));
  const estimatedNetProfitBRL = Number(
    (netRevenueForMargin - estimatedCostBRL - feesAndCommission).toFixed(2)
  );

  const summaryText = items
    .map((item) => `${item.quantity}x ${item.product.name} (${item.product.size})`)
    .join(', ');

  return {
    items,
    subtotal: subtotalCents / 100,
    discount: discountCents / 100,
    storeCreditUsedBRL: storeCreditCents / 100,
    giftCardUsedBRL: giftCardCents / 100,
    finalTotal: finalCents / 100,
    estimatedCostBRL,
    estimatedFeesAndCommissionBRL: feesAndCommission,
    estimatedNetProfitBRL,
    summaryText,
  };
}

export function calculateReturnExchangeTotals(params: {
  originalSale: SaleTransactionRecord;
  returnedItems: ReturnedSaleItem[];
  sellerCommissionPercent?: number;
}): {
  totalReturnedBRL: number;
  commissionDeductedBRL: number;
} {
  const totalReturnedBRL = Number(
    params.returnedItems
      .reduce((sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitPrice), 0)
      .toFixed(2)
  );
  const commRate = Math.max(0, params.sellerCommissionPercent ?? 5);
  const commissionDeductedBRL = Number(((totalReturnedBRL * commRate) / 100).toFixed(2));
  return { totalReturnedBRL, commissionDeductedBRL };
}

function isValidCalendarDate(value: string): boolean {
  if (!VALIDATION_LIMITS.DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}
