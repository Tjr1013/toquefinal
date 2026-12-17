import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  FileSpreadsheet,
  Layers,
  LoaderCircle,
  Minus,
  Plus,
  Ruler,
  ScanBarcode,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BoutiqueAppointment,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  FinancialTransaction,
  PromissoryNote,
  StockControlRow,
} from '../types/finance';
import {
  computeBoutiqueRetailKpis,
  computeCategoryInventorySummary,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';
import { getUserFacingErrorMessage } from '../lib/userErrors';
import { ListPaginationBar } from './ListPaginationBar';

interface StockControlViewProps {
  products: BoutiqueProduct[];
  inventoryMetrics: BoutiqueInventoryMetrics;
  stockRows: StockControlRow[];
  canViewCostData: boolean;
  canManageProducts: boolean;
  notes?: PromissoryNote[];
  transactions?: FinancialTransaction[];
  appointments?: BoutiqueAppointment[];
  onAdjustStock: (product: BoutiqueProduct, delta: number, reason: string) => Promise<void>;
  onOpenBarcodeLookup: () => void;
  onOpenImportProducts: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

export const StockControlView: React.FC<StockControlViewProps> = ({
  products,
  inventoryMetrics,
  stockRows,
  canViewCostData,
  canManageProducts,
  notes = [],
  transactions = [],
  appointments = [],
  onAdjustStock,
  onOpenBarcodeLookup,
  onOpenImportProducts,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | StockControlRow['stockStatus']>('todos');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [brandFilter, setBrandFilter] = useState('Todas');
  const [activeSubView, setActiveSubView] = useState<'estoque' | 'grade_abc'>('estoque');
  const [page, setPage] = useState(1);
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustingProductId, setAdjustingProductId] = useState<string | null>(null);
  const [stockAdjustError, setStockAdjustError] = useState<string | null>(null);

  const retailKpis = useMemo(
    () =>
      computeBoutiqueRetailKpis({
        products,
        notes,
        transactions,
        appointments,
      }),
    [products, notes, transactions, appointments]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const brands = useMemo(() => {
    const set = new Set<string>(['Todas']);
    products.forEach((p) => {
      const b = (p.brand || p.supplier || '').trim();
      if (b) set.add(b);
    });
    return Array.from(set);
  }, [products]);

  const categorySummary = useMemo(
    () => computeCategoryInventorySummary(products),
    [products]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (statusFilter !== 'todos' && row.stockStatus !== statusFilter) return false;
      if (categoryFilter !== 'Todas' && row.product.category !== categoryFilter) return false;
      const rowBrand = (row.product.brand || row.product.supplier || 'Toque Final').trim();
      if (brandFilter !== 'Todas' && rowBrand !== brandFilter) return false;
      if (!q) return true;
      return (
        row.product.name.toLowerCase().includes(q) ||
        row.product.sku.toLowerCase().includes(q) ||
        (row.product.barcode || '').toLowerCase().includes(q) ||
        (row.product.brand || '').toLowerCase().includes(q) ||
        (row.product.collection || '').toLowerCase().includes(q) ||
        row.product.supplier.toLowerCase().includes(q)
      );
    });
  }, [stockRows, statusFilter, categoryFilter, brandFilter, search]);

  const pageSize = 15;
  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page]
  );

  const handleAdjustStock = async (p: BoutiqueProduct, delta: number) => {
    const reason = adjustmentReason.trim();
    if (reason.length < 3) {
      setStockAdjustError('Informe o motivo do ajuste antes de alterar o estoque.');
      return;
    }

    setAdjustingProductId(p.id);
    setStockAdjustError(null);
    try {
      await onAdjustStock(p, delta, reason);
    } catch (error) {
      setStockAdjustError(getUserFacingErrorMessage(error, 'Não foi possível ajustar o estoque. Tente novamente.'));
    } finally {
      setAdjustingProductId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            Gestão de Estoque &amp; Coleções (Padrão Colcci &amp; Reserva)
          </span>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Grade de Tamanhos, Curva ABC &amp; Reposição Inteligente
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Controle de ruptura na grade, desempenho por marca, código de barras EAN-13 e remarcação estratégica
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenBarcodeLookup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Bipar Código de Barras
          </button>
          {canManageProducts && (
            <button
              type="button"
              onClick={onOpenImportProducts}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Importar Planilha
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <section className={`grid grid-cols-1 sm:grid-cols-2 ${canViewCostData ? 'xl:grid-cols-4' : 'xl:grid-cols-3'} gap-4`}>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Saúde da Grade &amp; Arara</span>
            <Boxes className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {inventoryMetrics.stockHealthPct}%
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {inventoryMetrics.totalPiecesInStock} peças · {inventoryMetrics.totalSkus} SKUs
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Rupturas / Estoque Baixo</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-400 mt-2">
            {inventoryMetrics.lowStockCount} SKUs
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {inventoryMetrics.outOfStockCount} zerado(s) na grade
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>P.A. &amp; Ticket Médio Loja</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-2">
            {retailKpis.piecesPerTicketPA.toFixed(2)} pçs/venda
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Ticket Médio: {formatCurrencyBRL(retailKpis.averageTicketBRL)}
          </p>
        </div>

        {canViewCostData && <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <span className="text-xs text-zinc-400">Capital em Custo (CMV)</span>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {formatCurrencyBRL(inventoryMetrics.inventoryCostValue)}
          </p>
          <p className="text-xs text-emerald-400 mt-1">
            Varejo potencial: {formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)}
          </p>
        </div>}
      </section>

      {/* Brand Performance Strip (Colcci, Reserva, Toque Final) */}
      {retailKpis.byBrand.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {retailKpis.byBrand.slice(0, 6).map((b) => (
            <div
              key={b.brand}
              className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-xs text-amber-400 font-semibold">{b.brand}</p>
                <p className="font-mono tabular-nums text-lg font-bold text-white mt-0.5">
                  {formatCurrencyBRL(b.retailValue)}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {b.units} peças em {b.skus} SKU(s)
                  {canViewCostData && ` · Mkp médio ${formatPercent(b.avgMarkupPct)}`}
                </p>
              </div>
              {b.lowStockCount > 0 ? (
                <span className="text-xs font-mono font-semibold text-red-400">
                  {b.lowStockCount} alerta(s)
                </span>
              ) : (
                <span className="text-xs font-mono font-semibold text-emerald-400">
                  Grade OK
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSubView('estoque')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeSubView === 'estoque'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          Estoque por SKU &amp; Ajuste Rápido
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('grade_abc')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeSubView === 'grade_abc'
              ? 'bg-amber-400 text-black'
              : 'bg-[#111114] text-amber-300 border border-amber-500/35 hover:border-amber-400'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
          Matriz de Grade &amp; Curva ABC (Colcci/Reserva)
        </button>
      </div>

      {activeSubView === 'grade_abc' ? (
        <div className="space-y-6">
          {/* Size Grid Break Matrix */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Ruler className="w-4 h-4 text-amber-400" />
                Detector de Ruptura na Grade de Tamanhos
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Identifica rapidamente tamanhos-chave esgotados (buracos na grade) que derrubam a conversão de vendas
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {retailKpis.sizeGridBreaks.map((sz) => (
                <div
                  key={sz.size}
                  className={`rounded-xl border p-3.5 ${
                    sz.healthLabel === 'ruptura_critica'
                      ? 'bg-red-950/35 border-red-800/60'
                      : sz.healthLabel === 'alerta_ruptura'
                        ? 'bg-amber-950/25 border-amber-600/50'
                        : 'bg-[#18181B] border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-bold text-white">{sz.size}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        sz.healthLabel === 'ruptura_critica'
                          ? 'text-red-400'
                          : sz.healthLabel === 'alerta_ruptura'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {sz.healthLabel === 'ruptura_critica'
                        ? 'Ruptura'
                        : sz.healthLabel === 'alerta_ruptura'
                          ? 'Baixo'
                          : 'OK'}
                    </span>
                  </div>
                  <p className="font-mono text-sm font-bold text-zinc-100 mt-1">
                    {sz.totalUnits} pçs
                  </p>
                  <p className="text-[11px] text-zinc-400">{sz.skusCount} SKU(s)</p>
                </div>
              ))}
            </div>
          </section>

          {/* Curva ABC Table */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-red-500" />
                  Curva ABC de Peças &amp; Sugestão de Giro / Remarcação
                </h3>
                <p className="text-xs text-zinc-400">
                  Classe A (70% do potencial em vitrine) · Classe B (20% complemento look) · Classe C (10% candidatos a bazar)
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">Classe</th>
                    <th className="py-3 px-4">Marca · Coleção · Peça</th>
                    <th className="py-3 px-4">Tam</th>
                    <th className="py-3 px-4 text-center">Qtd</th>
                    <th className="py-3 px-4 text-right">Potencial Venda</th>
                    <th className="py-3 px-4 text-right">% Acum.</th>
                    <th className="py-3 px-4">Ação Recomendada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {retailKpis.abcCurve.map((item) => (
                    <tr key={item.productId} className="hover:bg-zinc-900/50">
                      <td className="py-3 px-4 font-mono font-bold">
                        <span
                          className={
                            item.abcClass === 'A'
                              ? 'text-emerald-400'
                              : item.abcClass === 'B'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }
                        >
                          Curva {item.abcClass}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{item.name}</div>
                        <div className="text-[11px] text-zinc-400">
                          {item.brand} · {item.collection} · {item.sku}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-200">{item.size}</td>
                      <td className="py-3 px-4 text-center font-mono text-white">{item.stockQty}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-amber-400">
                        {formatCurrencyBRL(item.retailTotal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-300">
                        {formatPercent(item.cumulativePct)}
                      </td>
                      <td className="py-3 px-4 text-zinc-300">{item.markdownSuggestion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <>
          {/* Category Value Summary Chart */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <div className="mb-4">
              <h3 className="font-display text-base font-semibold text-white">
                {canViewCostData ? 'Valor de Estoque por Categoria (Custo vs Venda)' : 'Valor de Estoque por Categoria'}
              </h3>
              <p className="text-xs text-zinc-400">
                {canViewCostData
                  ? 'Concentração de capital e retorno potencial em cada linha da boutique'
                  : 'Valor potencial de venda do estoque por categoria'}
              </p>
            </div>
            <div className="h-64 w-full">
              {categorySummary.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categorySummary} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(1)}k`} />
                    <Tooltip formatter={(v: unknown) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    {canViewCostData && <Bar dataKey="costValue" name="Custo Investido" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={32} />}
                    <Bar dataKey="retailValue" name="Valor de Venda" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                  Cadastre peças para gerar o mapa de valor por categoria.
                </div>
              )}
            </div>
          </section>

          {/* Filters + Inventory Table */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'esgotado', label: 'Esgotado' },
                    { id: 'critico', label: 'Crítico' },
                    { id: 'baixo', label: 'No Limite' },
                    { id: 'saudavel', label: 'Saudável' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(f.id);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      statusFilter === f.id
                        ? 'bg-red-600 text-white'
                        : 'bg-[#18181B] border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <select
                  value={brandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-amber-300"
                >
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      Marca: {b}
                    </option>
                  ))}
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] text-zinc-400">
                  Motivo obrigatório do ajuste
                  <input
                    type="text"
                    value={adjustmentReason}
                    onChange={(event) => setAdjustmentReason(event.target.value)}
                    maxLength={120}
                    placeholder="Ex.: contagem física, avaria..."
                    className="mt-1 block w-56 rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-xs text-white"
                  />
                </label>
                <div className="relative w-64 self-end">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Buscar peça, marca, SKU ou EAN-13..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>
            </div>

            {stockAdjustError && (
              <div role="alert" className="mx-4 mt-3 rounded-lg border border-red-800 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                {stockAdjustError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">Marca · Peça · SKU · Barras</th>
                    <th className="py-3 px-4">Coleção / Categoria / Grade</th>
                    <th className="py-3 px-4 text-center">Atual / Mín</th>
                    <th className="py-3 px-4">Cobertura</th>
                    <th className="py-3 px-4">Status</th>
                    {canViewCostData && <th className="py-3 px-4 text-right">Reposição</th>}
                    <th className="py-3 px-4 text-right">Ajuste Rápido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {pagedRows.map((row) => (
                    <tr key={row.product.id} className="hover:bg-zinc-900/50">
                      <td className="py-3 px-4">
                        <div className="text-[11px] font-semibold text-amber-400">
                          {row.product.brand || row.product.supplier || 'Toque Final'}
                        </div>
                        <div className="font-semibold text-white text-sm">{row.product.name}</div>
                        <div className="font-mono text-[11px] text-zinc-400">
                          SKU: {row.product.sku} · EAN: {row.product.barcode || 'Não cadastrado'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        <div>{row.product.collection || 'Essencial'}</div>
                        <div className="text-zinc-400">
                          {row.product.category} · Tam {row.product.size}
                          {row.product.color ? ` · ${row.product.color}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-white font-semibold">
                        {row.product.stockQty} / {row.product.minStockQty}
                      </td>
                      <td className="py-3 px-4">
                        <div className="w-28 space-y-1">
                          <span className="font-mono text-[11px] text-zinc-400">{row.coveragePct}%</span>
                          <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.stockStatus === 'saudavel'
                                  ? 'bg-emerald-500'
                                  : row.stockStatus === 'baixo'
                                    ? 'bg-amber-400'
                                    : 'bg-red-600'
                              }`}
                              style={{ width: `${row.coveragePct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {row.stockStatus === 'esgotado' ? (
                          <span className="inline-flex items-center gap-1 text-red-500">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Esgotado
                          </span>
                        ) : row.stockStatus === 'critico' ? (
                          <span className="text-red-400">Crítico (-{row.deficitQty})</span>
                        ) : row.stockStatus === 'baixo' ? (
                          <span className="text-amber-400">No limite</span>
                        ) : (
                          <span className="text-emerald-400">Saudável</span>
                        )}
                      </td>
                      {canViewCostData && (
                        <td className="py-3 px-4 text-right font-mono text-zinc-200">
                          {row.replenishmentCost > 0 ? formatCurrencyBRL(row.replenishmentCost) : '—'}
                        </td>
                      )}
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={row.product.stockQty <= 0 || !adjustmentReason.trim() || Boolean(adjustingProductId)}
                            onClick={() => void handleAdjustStock(row.product, -1)}
                            className="p-1.5 bg-[#18181B] border border-zinc-800 hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg text-zinc-300"
                            title="Baixar 1 unidade (informe o motivo)"
                          >
                            {adjustingProductId === row.product.id ? <LoaderCircle className="w-3 h-3 animate-spin" /> : <Minus className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            disabled={!adjustmentReason.trim() || Boolean(adjustingProductId)}
                            onClick={() => void handleAdjustStock(row.product, 1)}
                            className="p-1.5 bg-[#18181B] border border-zinc-800 hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg text-emerald-400"
                            title="Adicionar 1 unidade (informe o motivo)"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={!adjustmentReason.trim() || Boolean(adjustingProductId)}
                            onClick={() => void handleAdjustStock(row.product, 5)}
                            className="px-2 py-1 text-[11px] font-mono font-semibold bg-[#18181B] border border-zinc-800 hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg text-amber-400"
                          >
                            +5
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={canViewCostData ? 7 : 6} className="py-10 text-center text-zinc-500">
                        Nenhuma peça encontrada com esses filtros.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <ListPaginationBar
              currentPage={page}
              totalItems={filteredRows.length}
              pageSize={pageSize}
              onPageChange={setPage}
              itemLabel="SKUs no estoque"
            />
          </section>
        </>
      )}
    </div>
  );
};
