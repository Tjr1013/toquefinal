import React, { useMemo } from 'react';
import { Printer, Tag, X } from 'lucide-react';
import { BoutiqueProduct } from '../types/finance';
import { formatCurrencyBRL } from '../lib/financeEngine';

interface BarcodeLabelModalProps {
  product: BoutiqueProduct | null;
  businessName: string;
  onClose: () => void;
}

function computeBarWidths(code: string): Array<{ x: number; w: number }> {
  const safe = (code || '7890000000001').padEnd(8, '0');
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 10;
  // Guard start bars
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 2 });
  cursor += 5;

  for (let i = 0; i < safe.length; i += 1) {
    const charCode = safe.charCodeAt(i);
    const pattern = [
      ((charCode >> 0) & 1) + 1,
      ((charCode >> 1) & 1) + 1,
      ((charCode >> 2) & 1) + 1,
      ((charCode >> 3) & 1) + 1,
    ];
    pattern.forEach((unit, idx) => {
      if (idx % 2 === 0) {
        bars.push({ x: cursor, w: unit * 1.4 });
      }
      cursor += unit * 1.6;
    });
  }

  // Guard end bars
  cursor += 2;
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 2 });

  return bars;
}

export const BarcodeLabelModal: React.FC<BarcodeLabelModalProps> = ({
  product,
  businessName,
  onClose,
}) => {
  const codeValue = product ? product.barcode || product.sku : '';
  const bars = useMemo(() => computeBarWidths(codeValue), [codeValue]);

  if (!product) return null;

  const totalWidth = bars.length > 0 ? bars[bars.length - 1].x + 12 : 220;

  const handleDownloadLabelSvg = () => {
    const rects = bars
      .map(
        (b) =>
          `<rect x="${b.x}" y="46" width="${b.w}" height="48" fill="#111114" />`
      )
      .join('');
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="150" viewBox="0 0 320 150">
  <rect width="320" height="150" fill="#ffffff" stroke="#d4af37" stroke-width="2" rx="8"/>
  <text x="16" y="22" font-family="sans-serif" font-size="11" font-weight="bold" fill="#8c6a10">${businessName}</text>
  <text x="16" y="38" font-family="sans-serif" font-size="12" font-weight="bold" fill="#111114">${product.name.slice(0, 32)} (${product.size})</text>
  <g transform="translate(16, 0) scale(${Math.min(1, 280 / Math.max(180, totalWidth))}, 1)">
    ${rects}
  </g>
  <text x="16" y="114" font-family="monospace" font-size="11" font-weight="bold" fill="#111114">${codeValue}</text>
  <text x="304" y="136" text-anchor="end" font-family="sans-serif" font-size="15" font-weight="bold" fill="#dc2626">${formatCurrencyBRL(product.salePrice)}</text>
  <text x="16" y="136" font-family="sans-serif" font-size="10" fill="#52525b">SKU ${product.sku} · ${product.color || 'Padrão'}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Etiqueta_${product.sku}_${codeValue}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[#111114] border border-amber-500/40 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-400" />
            <h3 className="font-display text-base font-bold text-white">
              Etiqueta de Cabide &amp; Código de Barras
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Print Preview Card (Crisp White & Gold Tag) */}
        <div className="bg-white text-zinc-950 border-2 border-[#D4AF37] rounded-xl p-4 space-y-2 shadow-inner">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#8C6A10]">
            <span>{businessName}</span>
            <span>SKU {product.sku}</span>
          </div>
          <p className="text-sm font-bold text-zinc-950 leading-tight">
            {product.name} · Tam. {product.size}
          </p>
          <p className="text-[11px] text-zinc-600">
            {product.category} · Cor: {product.color || 'Coleção'}
          </p>

          <div className="pt-1 pb-1 bg-white">
            <svg
              viewBox={`0 0 ${Math.max(200, totalWidth)} 58`}
              className="w-full h-14"
              aria-label={`Código de barras ${codeValue}`}
            >
              {bars.map((b, idx) => (
                <rect key={idx} x={b.x} y={4} width={b.w} height={46} fill="#09090B" />
              ))}
            </svg>
            <p className="font-mono text-xs font-bold tracking-[0.22em] text-center text-zinc-900">
              {codeValue}
            </p>
          </div>

          <div className="pt-2 border-t border-zinc-200 flex items-center justify-between">
            <span className="text-[11px] text-zinc-500">Valor à Vista / Etiqueta</span>
            <span className="font-mono text-lg font-extrabold text-red-600">
              {formatCurrencyBRL(product.salePrice)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-700 rounded-lg"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={handleDownloadLabelSvg}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            Baixar Etiqueta (.svg)
          </button>
        </div>
      </div>
    </div>
  );
};
