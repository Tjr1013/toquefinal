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
