import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Percent,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { BoutiqueProduct } from '../types/finance';
import {
  calculateBoutiquePiecePricing,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';

interface PricingViewProps {
  products: BoutiqueProduct[];
  fixedMonthlyCosts: number;
  storeMonthlyHours: number;
  defaultTaxPercent?: number;
  defaultCardFeePercent?: number;
  defaultCommissionPercent?: number;
  defaultDesiredMarginPercent?: number;
  onUpdateProduct: (
    productId: string,
    input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onOpenCatalog: () => void;
}

export const PricingView: React.FC<PricingViewProps> = ({
  products,
  fixedMonthlyCosts,
  storeMonthlyHours,
  defaultTaxPercent = 6.0,
  defaultCardFeePercent = 3.5,
  defaultCommissionPercent = 5.0,
  defaultDesiredMarginPercent = 35.0,
  onUpdateProduct,
  onOpenCatalog,
}) => {
  const hourlyStoreCost = useMemo(
    () => (storeMonthlyHours > 0 ? fixedMonthlyCosts / storeMonthlyHours : 0),
    [fixedMonthlyCosts, storeMonthlyHours]
  );

  const [selectedProductId, setSelectedProductId] = useState('');
  const [costPrice, setCostPrice] = useState('180');
  const [packagingCost, setPackagingCost] = useState('12');
  const [overheadRateio, setOverheadRateio] = useState(() =>
    hourlyStoreCost > 0 ? String(Math.round(hourlyStoreCost * 0.4)) : '18'
  );
  const [taxPct, setTaxPct] = useState(String(defaultTaxPercent));
  const [cardPct, setCardPct] = useState(String(defaultCardFeePercent));
  const [commissionPct, setCommissionPct] = useState(String(defaultCommissionPercent));
  const [desiredMarginPct, setDesiredMarginPct] = useState(String(defaultDesiredMarginPercent));
  const [customPrice, setCustomPrice] = useState('');
  const [search, setSearch] = useState('');
  const [onlyLowMargin, setOnlyLowMargin] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleLoadProductIntoSimulator = (pid: string) => {
    setSelectedProductId(pid);
    const p = products.find((item) => item.id === pid);
    if (!p) return;
    setCostPrice(String(p.costPrice));
    setCustomPrice(String(p.salePrice));
  };

  const sim = useMemo(
    () =>
      calculateBoutiquePiecePricing({
        costPrice: Number(costPrice.replace(',', '.')) || 0,
        packagingAndTags: Number(packagingCost.replace(',', '.')) || 0,
        allocatedStoreOverhead: Number(overheadRateio.replace(',', '.')) || 0,
        taxPercent: Number(taxPct.replace(',', '.')) || 0,
        cardFeePercent: Number(cardPct.replace(',', '.')) || 0,
        commissionPercent: Number(commissionPct.replace(',', '.')) || 0,
        desiredMarginPercent: Number(desiredMarginPct.replace(',', '.')) || 0,
        customSalePrice: customPrice ? Number(customPrice.replace(',', '.')) : undefined,
      }),
    [costPrice, packagingCost, overheadRateio, taxPct, cardPct, commissionPct, desiredMarginPct, customPrice]
  );

  const catalogAuditRows = useMemo(() => {
    const tPct = Number(taxPct.replace(',', '.')) || 0;
    const cPct = Number(cardPct.replace(',', '.')) || 0;
    const comPct = Number(commissionPct.replace(',', '.')) || 0;
    const mPct = Number(desiredMarginPct.replace(',', '.')) || 0;
    const pack = Number(packagingCost.replace(',', '.')) || 0;
    const over = Number(overheadRateio.replace(',', '.')) || 0;
    const q = search.trim().toLowerCase();

    return products
      .map((product) => {
        const calc = calculateBoutiquePiecePricing({
          costPrice: product.costPrice,
          packagingAndTags: pack,
          allocatedStoreOverhead: over,
          taxPercent: tPct,
          cardFeePercent: cPct,
          commissionPercent: comPct,
          desiredMarginPercent: mPct,
          customSalePrice: product.salePrice,
        });
        const isLowMargin = calc.netMarginPercent < 20 || product.salePrice < calc.suggestedSalePrice * 0.92;
        return {
          product,
          calc,
          isLowMargin,
          priceGap: calc.suggestedSalePrice - product.salePrice,
        };
      })
      .filter((row) => {
        if (onlyLowMargin && !row.isLowMargin) return false;
        if (!q) return true;
        return (
          row.product.name.toLowerCase().includes(q) ||
          row.product.sku.toLowerCase().includes(q) ||
          (row.product.brand || '').toLowerCase().includes(q) ||
          row.product.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.calc.netMarginPercent - b.calc.netMarginPercent);
  }, [products, taxPct, cardPct, commissionPct, desiredMarginPct, packagingCost, overheadRateio, search, onlyLowMargin]);

  const auditSummary = useMemo(() => {
    const totalSkus = catalogAuditRows.length;
    const lowCount = catalogAuditRows.filter((r) => r.isLowMargin).length;
    const avgNetMargin =
      totalSkus > 0
        ? catalogAuditRows.reduce((s, r) => s + r.calc.netMarginPercent, 0) / totalSkus
        : 0;
    const avgMarkup =
      totalSkus > 0
        ? catalogAuditRows.reduce((s, r) => s + r.calc.markupFactor, 0) / totalSkus
        : 0;
    return { totalSkus, lowCount, avgNetMargin, avgMarkup };
  }, [catalogAuditRows]);

  const handleApplySuggestedPrice = async (row: (typeof catalogAuditRows)[number]) => {
    setUpdatingId(row.product.id);
    setFeedback(null);
    try {
      const { id, ownerId, createdAt, updatedAt, ...rest } = row.product;
      void id;
      void ownerId;
      void createdAt;
      void updatedAt;
      await onUpdateProduct(row.product.id, {
        ...rest,
        salePrice: row.calc.suggestedSalePrice,
      });
      setFeedback(
        `Preço de "${row.product.name}" ajustado para ${formatCurrencyBRL(row.calc.suggestedSalePrice)}.`
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const activeSimPrice =
    customPrice && Number(customPrice.replace(',', '.')) > 0
      ? Number(customPrice.replace(',', '.'))
      : sim.suggestedSalePrice;

  const installmentMatrix = [
    { label: 'À Vista / PIX (Taxa 0%)', factor: 0.95, parcels: 1, fee: 0 },
    { label: 'Cartão 3x Sem Juros', factor: 1.0, parcels: 3, fee: Number(cardPct) || 3.5 },
    { label: 'Cartão / Crediário 6x', factor: 1.04, parcels: 6, fee: (Number(cardPct) || 3.5) + 1.5 },
    { label: 'Parcelado 10x Boutique', factor: 1.08, parcels: 10, fee: (Number(cardPct) || 3.5) + 3.0 },
  ];

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 text-xs rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-300 hover:text-white underline text-xs"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Top KPIs: Hora-Loja & Saúde de Precificação */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Custo Hora-Loja</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {formatCurrencyBRL(hourlyStoreCost)}
            <span className="text-xs font-normal text-zinc-400">/h</span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Fixos {formatCurrencyBRL(fixedMonthlyCosts)} ÷ {storeMonthlyHours}h/mês
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Markup Médio Catálogo</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {auditSummary.avgMarkup.toFixed(2)}x
          </p>
          <p className="text-xs text-zinc-500 mt-1">Multiplicador sobre custo</p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Margem Líquida Média</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatPercent(auditSummary.avgNetMargin)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Após impostos, taxas e comissões</p>
        </div>

        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Peças Abaixo da Meta</p>
          <p className={`font-mono text-2xl font-bold mt-1 tabular-nums ${auditSummary.lowCount > 0 ? 'text-red-500' : 'text-emerald-400'}`}>
            {auditSummary.lowCount}
          </p>
          <p className="text-xs text-zinc-400 mt-1">De {auditSummary.totalSkus} SKUs avaliados</p>
        </div>
      </div>

      {/* Main Pricing Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-red-500" />
              <h2 className="font-display text-base font-semibold text-white">
                Simulador Estratégico de Preço de Peça
              </h2>
            </div>
            <span className="text-[11px] font-mono text-amber-400">
              Fator Divisor: {sim.effectiveMultiplier}x
            </span>
          </div>

          {products.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Carregar Peça do Catálogo (Opcional)
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleLoadProductIntoSimulator(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="">Simulação avulsa (ou escolha um SKU para testar)...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} · {p.name} — Custo {formatCurrencyBRL(p.costPrice)} / Venda {formatCurrencyBRL(p.salePrice)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-zinc-400 block mb-1">Custo Compra (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Embalagem / Tag / Ajuste</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={packagingCost}
                onChange={(e) => setPackagingCost(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Rateio Estrutura (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={overheadRateio}
                onChange={(e) => setOverheadRateio(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Impostos (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                value={taxPct}
                onChange={(e) => setTaxPct(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Taxa Cartão (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="30"
                value={cardPct}
                onChange={(e) => setCardPct(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Comissão Vendedora (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="40"
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <label className="text-amber-300 font-semibold block mb-1">
                Margem Líquida Alvo (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="75"
                value={desiredMarginPct}
                onChange={(e) => setDesiredMarginPct(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-amber-500/40 rounded-lg text-amber-300 font-mono font-bold"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">
                Testar Preço de Etiqueta (Opcional R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={customPrice}
                onChange={(e) => setCustomPrice(e.target.value)}
                placeholder={`Sugerido: ${sim.suggestedSalePrice.toFixed(2)}`}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
          </div>
        </div>

        {/* Simulation Results */}
        <div className="lg:col-span-5 bg-[#111114] border border-amber-500/40 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Resultado da Precificação
              </span>
              <span className="font-mono text-xs text-zinc-400">
                Markup {sim.markupFactor}x ({formatPercent(sim.markupPercent)})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
                <p className="text-[11px] text-zinc-400">Preço Sugerido Ideal</p>
                <p className="font-mono tabular-nums text-xl font-bold text-amber-400 mt-0.5">
                  {formatCurrencyBRL(sim.suggestedSalePrice)}
                </p>
              </div>
              <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
                <p className="text-[11px] text-zinc-400">Lucro Líquido / Peça</p>
                <p
                  className={`font-mono tabular-nums text-xl font-bold mt-0.5 ${
                    sim.netProfitPerPiece > 0 ? 'text-emerald-400' : 'text-red-500'
                  }`}
                >
                  {formatCurrencyBRL(sim.netProfitPerPiece)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs pt-1">
              <div className="flex justify-between py-1 border-b border-zinc-800/80">
                <span className="text-zinc-400">Custo Base Total (Compra + Emb. + Rateio)</span>
                <span className="font-mono text-white">{formatCurrencyBRL(sim.baseCost)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-800/80">
                <span className="text-zinc-400">Impostos ({taxPct}%)</span>
                <span className="font-mono text-zinc-300">{formatCurrencyBRL(sim.taxValue)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-800/80">
                <span className="text-zinc-400">Taxa Cartão ({cardPct}%)</span>
                <span className="font-mono text-zinc-300">{formatCurrencyBRL(sim.cardFeeValue)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-800/80">
                <span className="text-zinc-400">Comissão ({commissionPct}%)</span>
                <span className="font-mono text-zinc-300">{formatCurrencyBRL(sim.commissionValue)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="font-semibold text-white">Margem Líquida Resultante</span>
                <span className={`font-mono font-bold ${sim.netMarginPercent >= 25 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {formatPercent(sim.netMarginPercent)}
                </span>
              </div>
            </div>
          </div>

          {/* Payment Matrix */}
          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
              <Percent className="w-3 h-3 text-amber-400" />
              Tabela de Parcelamento Simulada
            </p>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {installmentMatrix.map((opt) => {
                const total = activeSimPrice * opt.factor;
                const parcelVal = total / opt.parcels;
                return (
                  <div
                    key={opt.label}
                    className="bg-[#18181B] border border-zinc-800 rounded-lg px-2.5 py-2"
                  >
                    <div className="text-zinc-400 truncate">{opt.label}</div>
                    <div className="font-mono tabular-nums font-bold text-white mt-0.5">
                      {opt.parcels}x {formatCurrencyBRL(parcelVal)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Catalog Margin Audit Table */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-400" />
              Auditoria de Margem &amp; Preço Sugerido por SKU
            </h3>
            <p className="text-xs text-zinc-400">
              Compare o preço atual de etiqueta com o preço sugerido pelos custos fixos e impostos da boutique
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar SKU, marca ou peça..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyLowMargin((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                onlyLowMargin
                  ? 'bg-red-600 text-white border-red-500'
                  : 'bg-[#18181B] text-zinc-300 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              Apenas Margem Baixa ({auditSummary.lowCount})
            </button>
            <button
              type="button"
              onClick={onOpenCatalog}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 rounded-lg whitespace-nowrap"
            >
              Abrir Catálogo
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-3 px-4">Peça / Marca</th>
                <th className="py-3 px-4 text-right">Custo Compra</th>
                <th className="py-3 px-4 text-right">Etiqueta Atual</th>
                <th className="py-3 px-4 text-right">Preço Sugerido</th>
                <th className="py-3 px-4 text-right">Markup</th>
                <th className="py-3 px-4 text-right">Margem Líq.</th>
                <th className="py-3 px-4 text-right">Ajuste Rápido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {catalogAuditRows.map((row) => (
                <tr key={row.product.id} className="hover:bg-zinc-900/40">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-white">{row.product.name}</div>
                    <div className="text-xs text-zinc-500 font-mono">
                      {row.product.sku} · {row.product.brand || row.product.category} ({row.product.size})
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-zinc-300">
                    {formatCurrencyBRL(row.product.costPrice)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white">
                    {formatCurrencyBRL(row.product.salePrice)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-amber-400">
                    {formatCurrencyBRL(row.calc.suggestedSalePrice)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-zinc-300">
                    {row.calc.markupFactor}x
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        row.isLowMargin ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {row.isLowMargin && <AlertTriangle className="w-3 h-3" />}
                      {formatPercent(row.calc.netMarginPercent)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {row.priceGap > 2 ? (
                      <button
                        type="button"
                        disabled={updatingId === row.product.id}
                        onClick={() => void handleApplySuggestedPrice(row)}
                        className="px-2.5 py-1 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap"
                      >
                        {updatingId === row.product.id ? 'Aplicando...' : 'Aplicar Sugerido'}
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-400 font-medium">Equilibrado</span>
                    )}
                  </td>
                </tr>
              ))}
              {catalogAuditRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-zinc-500">
                    Nenhuma peça encontrada no catálogo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
