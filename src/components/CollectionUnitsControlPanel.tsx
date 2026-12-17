import React, { useMemo } from 'react';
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
import { Download, ShoppingBag } from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueProduct,
  FinancialTransaction,
  PromissoryNote,
} from '../types/finance';
import {
  computeBoutiqueRetailKpis,
  formatCurrencyBRL,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';

interface CollectionUnitsControlPanelProps {
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

export const CollectionUnitsControlPanel: React.FC<CollectionUnitsControlPanelProps> = ({
  products,
  notes,
  transactions,
  appointments,
}) => {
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

  const handleExportCsv = () => {
    const header = ['Marca', 'SKUs', 'Unidades', 'Custo_CMV', 'Valor_Varejo', 'Markup_Medio_%'];
    const rows = retailKpis.byBrand.map((b) => [
      `"${b.brand}"`,
      String(b.skus),
      String(b.units),
      b.costValue.toFixed(2),
      b.retailValue.toFixed(2),
      b.avgMarkupPct.toFixed(1),
    ]);
    const csv = ['\uFEFF' + header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `desempenho_marcas_colecoes_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            Varejo de Moda (Benchmark Colcci &amp; Reserva)
          </span>
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2 mt-0.5">
            <ShoppingBag className="w-4 h-4 text-red-500" />
            P.A., Ticket Médio &amp; Giro por Grife / Coleção
          </h3>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Exportar Ranking Marcas (.csv)
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-zinc-400">P.A. (Peças / Venda)</span>
          <p className="font-mono text-lg font-bold text-amber-400 mt-0.5">
            {retailKpis.piecesPerTicketPA.toFixed(2)} pçs
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-zinc-400">Ticket Médio</span>
          <p className="font-mono text-lg font-bold text-white mt-0.5">
            {formatCurrencyBRL(retailKpis.averageTicketBRL)}
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-zinc-400">Conversão Atendimento VIP</span>
          <p className="font-mono text-lg font-bold text-emerald-400 mt-0.5">
            {formatPercent(retailKpis.vipConversionRatePct)}
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-zinc-400">Tickets Computados</span>
          <p className="font-mono text-lg font-bold text-white mt-0.5">
            {retailKpis.totalTicketsCount} vendas
          </p>
        </div>
      </div>

      {retailKpis.byBrand.length > 0 && (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={retailKpis.byBrand} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
              <XAxis dataKey="brand" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${(v / 1000).toFixed(1)}k`} />
              <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="costValue" name="Custo Estoque" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={36} />
              <Bar dataKey="retailValue" name="Valor de Venda" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};
