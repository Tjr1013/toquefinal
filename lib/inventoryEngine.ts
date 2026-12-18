import {
  BoutiqueProduct,
  PhysicalCountItem,
  PhysicalCountSession,
  StockMovementEntry,
  StockMovementType,
  StockReservation,
} from '../types/finance';

export class StockAdjustmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StockAdjustmentError';
  }
}

export function validateStockAdjustment(delta: number, reason: string): string {
  const cleanReason = reason.trim().slice(0, 120);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100) {
    throw new StockAdjustmentError('O ajuste deve ser uma quantidade inteira entre 1 e 100 unidades.');
  }
  if (cleanReason.length < 3) {
    throw new StockAdjustmentError('Informe um motivo com pelo menos 3 caracteres.');
  }
  return cleanReason;
}

export function getAdjustedStockQuantity(currentQty: number, delta: number): number {
  const nextQty = currentQty + delta;
  if (
    !Number.isInteger(currentQty) ||
    currentQty < 0 ||
    currentQty > 1_000_000 ||
    nextQty < 0 ||
    nextQty > 1_000_000
  ) {
    throw new StockAdjustmentError(
      `Ajuste inválido. Estoque atual: ${currentQty}; quantidade solicitada: ${delta}.`
    );
  }
  return nextQty;
}

export function createStockMovementEntry(params: {
  id?: string;
  ownerId: string;
  product: Pick<BoutiqueProduct, 'id' | 'sku' | 'name' | 'size' | 'color' | 'costPrice' | 'avgCostPrice'>;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  unitCostBRL?: number;
  operatorName: string;
  operatorEmail: string;
  reason: string;
  relatedRef?: string;
  occurredAt?: string;
}): StockMovementEntry {
  return {
    id: params.id || `mov_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId: params.ownerId,
    productId: params.product.id,
    sku: params.product.sku,
    productName: params.product.name,
    size: params.product.size,
    color: params.product.color,
    movementType: params.movementType,
    quantityDelta: params.quantityDelta,
    balanceBefore: params.balanceBefore,
    balanceAfter: params.balanceAfter,
    unitCostBRL: Number(
      (params.unitCostBRL ?? params.product.avgCostPrice ?? params.product.costPrice ?? 0).toFixed(2)
    ),
    operatorName: params.operatorName || 'Operadora',
    operatorEmail: params.operatorEmail || '',
    reason: params.reason.trim().slice(0, 200) || params.movementType,
    relatedRef: params.relatedRef || '',
    occurredAt: params.occurredAt || new Date().toISOString(),
  };
}

export function expireStaleReservations(
  reservations: StockReservation[],
  nowIso = new Date().toISOString()
): StockReservation[] {
  const nowMs = Date.parse(nowIso);
  return reservations.map((res) => {
    if (res.status !== 'ativa') return res;
    const expMs = Date.parse(res.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return { ...res, status: 'expirada' };
    }
    return res;
  });
}

export function computeProductReservedQty(
  productId: string,
  reservations: StockReservation[],
  nowIso = new Date().toISOString()
): number {
  const nowMs = Date.parse(nowIso);
  return reservations.reduce((sum, res) => {
    if (res.productId !== productId || res.status !== 'ativa') return sum;
    const expMs = Date.parse(res.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) return sum;
    return sum + Math.max(0, res.quantity);
  }, 0);
}

export function computeProductAvailableStock(
  product: BoutiqueProduct,
  reservations: StockReservation[],
  nowIso = new Date().toISOString()
): { physicalQty: number; reservedQty: number; availableQty: number } {
  const physicalQty = Math.max(0, product.stockQty);
  const reservedQty = computeProductReservedQty(product.id, reservations, nowIso);
  return {
    physicalQty,
    reservedQty,
    availableQty: Math.max(0, physicalQty - reservedQty),
  };
}

export function computeEan13CheckDigit(base12: string): string {
  const clean = base12.replace(/\D/g, '').padStart(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(clean[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

export function generateEan13Barcode(seedNumber: number): string {
  const numericBody = String(Math.abs(Math.floor(seedNumber))).padStart(9, '0').slice(-9);
  const base12 = `789${numericBody}`;
  return `${base12}${computeEan13CheckDigit(base12)}`;
}

export function generateVariantGridProducts(params: {
  ownerId: string;
  baseSkuPrefix: string;
  modelName: string;
  brand: string;
  collection: string;
  season: string;
  category: string;
  supplier: string;
  costPrice: number;
  salePrice: number;
  minStockQty: number;
  colors: string[];
  sizes: string[];
  stockPerVariant: number;
}): Omit<BoutiqueProduct, 'id'>[] {
  const groupId = `grp_${Date.now().toString(36)}`;
  const cleanColors = params.colors.map((c) => c.trim()).filter(Boolean);
  const cleanSizes = params.sizes.map((s) => s.trim()).filter(Boolean);
  const prefix = params.baseSkuPrefix.trim().toUpperCase().replace(/\s+/g, '-') || 'TF';

  const output: Omit<BoutiqueProduct, 'id'>[] = [];
  let seq = Date.now() % 1_000_000;

  for (const color of cleanColors) {
    const colorTag = color
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 3) || 'COR';
    for (const size of cleanSizes) {
      seq += 1;
      const sizeTag = size.toUpperCase().replace(/\s+/g, '');
      output.push({
        ownerId: params.ownerId,
        variantGroupId: groupId,
        sku: `${prefix}-${colorTag}-${sizeTag}`,
        barcode: generateEan13Barcode(seq),
        name: params.modelName.trim(),
        brand: params.brand.trim() || 'Toque Final',
        collection: params.collection.trim() || 'Coleção Boutique',
        season: params.season.trim() || 'Atemporal',
        category: params.category.trim() || 'Moda Feminina',
        size: sizeTag,
        color: color.trim(),
        supplier: params.supplier.trim() || 'Fornecedor Padrão',
        costPrice: Number(Math.max(0, params.costPrice).toFixed(2)),
        avgCostPrice: Number(Math.max(0, params.costPrice).toFixed(2)),
        salePrice: Number(Math.max(0.01, params.salePrice).toFixed(2)),
        stockQty: Math.max(0, Math.floor(params.stockPerVariant)),
        minStockQty: Math.max(1, Math.floor(params.minStockQty)),
      });
    }
  }
  return output;
}

export function recalculateWeightedAverageCost(params: {
  currentQty: number;
  currentUnitCost: number;
  receivedQty: number;
  receivedUnitCostWithFreight: number;
}): number {
  const safeCurrentQty = Math.max(0, params.currentQty);
  const safeReceivedQty = Math.max(0, params.receivedQty);
  const totalQty = safeCurrentQty + safeReceivedQty;
  if (totalQty <= 0) {
    return Number(Math.max(0, params.receivedUnitCostWithFreight).toFixed(2));
  }
  const currentTotal = safeCurrentQty * Math.max(0, params.currentUnitCost);
  const incomingTotal = safeReceivedQty * Math.max(0, params.receivedUnitCostWithFreight);
  return Number(((currentTotal + incomingTotal) / totalQty).toFixed(2));
}

export function computeDynamicMinStock(
  product: BoutiqueProduct,
  movements: StockMovementEntry[],
  seasonalMultiplier = 1.0,
  targetCoverageDays = 21
): {
  avgDailySales: number;
  recommendedMinQty: number;
  daysOfCover: number | null;
} {
  const nowMs = Date.now();
  const windowDays = 30;
  const cutoffMs = nowMs - windowDays * 86_400_000;
  const soldQty = movements
    .filter((m) => {
      if (m.productId !== product.id || m.movementType !== 'venda') return false;
      const ms = Date.parse(m.occurredAt);
      return Number.isFinite(ms) && ms >= cutoffMs;
    })
    .reduce((sum, m) => sum + Math.abs(m.quantityDelta), 0);

  const avgDailySales = soldQty / windowDays;
  const recommendedMinQty = Math.max(
    product.minStockQty,
    Math.ceil(avgDailySales * targetCoverageDays * Math.max(0.5, seasonalMultiplier))
  );
  const daysOfCover =
    avgDailySales > 0 ? Number((product.stockQty / avgDailySales).toFixed(1)) : null;

  return {
    avgDailySales: Number(avgDailySales.toFixed(2)),
    recommendedMinQty,
    daysOfCover,
  };
}

export function createPhysicalCountSession(params: {
  ownerId: string;
  products: BoutiqueProduct[];
  operatorName: string;
  blindMode: boolean;
  notes?: string;
}): PhysicalCountSession {
  const items: PhysicalCountItem[] = params.products.map((p) => ({
    productId: p.id,
    sku: p.sku,
    productName: p.name,
    size: p.size,
    color: p.color,
    systemQty: p.stockQty,
    countedQty: params.blindMode ? 0 : p.stockQty,
    delta: params.blindMode ? -p.stockQty : 0,
    applied: false,
  }));
  return {
    id: `cnt_${Date.now().toString(36)}`,
    ownerId: params.ownerId,
    countCode: `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    countDate: new Date().toISOString().slice(0, 10),
    operatorName: params.operatorName,
    blindMode: params.blindMode,
    status: 'em_andamento',
    items,
    totalDivergenceUnits: items.reduce((sum, i) => sum + Math.abs(i.delta), 0),
    notes: params.notes || '',
  };
}
