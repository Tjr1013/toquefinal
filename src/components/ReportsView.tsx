import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Download, FileJson, FileSpreadsheet, Printer, TrendingUp } from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  BoutiqueSeller,
  ClientScoreSummary,
  ClientSummary,
  FinancialAccount,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
  SaleTransactionRecord,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR, formatPercent, todayISO } from '../lib/financeEngine';
import { SCORE_TIER_META } from '../lib/clientScoreEngine';
import { exportFullBoutiqueWorkbook } from '../lib/excelEngine';
import { exportFullJsonBackup, printExecutiveBoutiqueReport } from '../lib/reportExport';
import { downloadMonthlyExecutivePdf } from '../lib/pdfReport';
import { BusinessInsightsPanel } from './BusinessInsightsPanel';

interface ReportsViewProps {
  businessName: string;
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  clientSummaries: ClientSummary[];
  clientScores?: Map<string, ClientScoreSummary>;
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  alerts30to45: InstallmentComputed[];
  alertMinDays: number;
  alertMaxDays: number;
  saleRecords?: SaleTransactionRecord[];
  sellers?: BoutiqueSeller[];
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid rgba(245, 158, 11, 0.45)',
  borderRadius: '10px',
  color: '#f4f4f5',
  fontSize: '12px',
};

interface SellerMarginRow {
  sellerName: string;
  grossRevenueBRL: number;
  costAndFeesBRL: number;
  netProfitBRL: number;
  netMarginPct: number;
  salesCount: number;
  commissionPct: number;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  businessName,
  metrics,
  inventoryMetrics,
  clients,
  products,
  accounts,
  transactions,
  appointments,
  consignments,
  clientSummaries,
  clientScores,
  notes,
  installments,
  alerts30to45,
  alertMinDays,
  alertMaxDays,
  saleRecords = [],
  sellers = [],
}) => {
  const [selectedMarginMonth, setSelectedMarginMonth] = useState<string>(todayISO().slice(0, 7));

  const availableMonths = useMemo(() => {
    const set = new Set<string>([todayISO().slice(0, 7)]);
    for (const s of saleRecords) {
      if (s.saleDate && s.saleDate.length >= 7) set.add(s.saleDate.slice(0, 7));
    }
    for (const t of transactions) {
      const d = t.paidDate || t.dueDate;
      if (d && d.length >= 7) set.add(d.slice(0, 7));
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [saleRecords, transactions]);

  const sellerNetMarginData = useMemo<SellerMarginRow[]>(() => {
    const avgCostRatio =
      inventoryMetrics.inventoryRetailValue > 0
        ? Math.min(0.85, Math.max(0.25, inventoryMetrics.inventoryCostValue / inventoryMetrics.inventoryRetailValue))
        : 0.45;
    const sellerCommMap = new Map(
      sellers.map((s) => [s.name.trim().toLowerCase(), s.commissionPercent || 5])
    );

    const map = new Map<string, SellerMarginRow>();
    const ensure = (rawName: string) => {
      const name = rawName.trim() || 'Consultora Boutique';
      const key = name.toLowerCase();
      let row = map.get(key);
      if (!row) {
        row = {
          sellerName: name,
          grossRevenueBRL: 0,
          costAndFeesBRL: 0,
          netProfitBRL: 0,
          netMarginPct: 0,
          salesCount: 0,
          commissionPct: sellerCommMap.get(key) ?? 5,
        };
        map.set(key, row);
      }
      return row;
    };

    for (const s of sellers.filter((sel) => sel.active)) {
      ensure(s.name);
    }

    const matchesMonth = (dateStr?: string) =>
      selectedMarginMonth === 'todos' || (dateStr || '').startsWith(selectedMarginMonth);

    const countedSaleCodes = new Set<string>();
    for (const sale of saleRecords) {
      if (sale.status === 'cancelada' || !matchesMonth(sale.saleDate)) continue;
      const row = ensure(sale.sellerName);
      const revenue = sale.finalTotalBRL;
      const costAndFees = sale.estimatedCostBRL + sale.estimatedFeesAndCommissionBRL;
      const profit = sale.estimatedNetProfitBRL;
      row.grossRevenueBRL += revenue;
      row.costAndFeesBRL += costAndFees;
      row.netProfitBRL += profit;
      row.salesCount += 1;
      countedSaleCodes.add(sale.saleCode);
    }

    // Add direct revenue transactions not already represented in saleRecords
    for (const tx of transactions) {
      if (tx.type !== 'receita' || tx.status !== 'pago' || tx.installmentId || !tx.sellerName) continue;
      if (!matchesMonth(tx.paidDate || tx.dueDate)) continue;
      let dup = false;
      for (const code of countedSaleCodes) {
        if (code && tx.description.includes(code)) {
          dup = true;
          break;
        }
      }
      if (dup) continue;
      const row = ensure(tx.sellerName);
      const estCost = tx.amount * avgCostRatio;
      const estComm = tx.amount * (row.commissionPct / 100);
      const estProfit = tx.amount - estCost - estComm;
      row.grossRevenueBRL += tx.amount;
      row.costAndFeesBRL += estCost + estComm;
      row.netProfitBRL += estProfit;
      row.salesCount += 1;
    }

    return [...map.values()]
      .map((r) => ({
        ...r,
        grossRevenueBRL: Number(r.grossRevenueBRL.toFixed(2)),
        costAndFeesBRL: Number(r.costAndFeesBRL.toFixed(2)),
        netProfitBRL: Number(r.netProfitBRL.toFixed(2)),
        netMarginPct:
          r.grossRevenueBRL > 0
            ? Number(((r.netProfitBRL / r.grossRevenueBRL) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.netMarginPct - a.netMarginPct || b.netProfitBRL - a.netProfitBRL);
  }, [inventoryMetrics.inventoryCostValue, inventoryMetrics.inventoryRetailValue, saleRecords, selectedMarginMonth, sellers, transactions]);

  const metricGroups = [
    {
      title: 'Indicadores da Carteira de Notas Promissórias',
      items: [
        { label: 'Total de Notas Emitidas', value: `${metrics.totalNotesCount} notas` },
        { label: 'Notas Ativas / Quitadas', value: `${metrics.activeNotesCount} / ${metrics.settledNotesCount}` },
        { label: 'Volume Total Emitido', value: formatCurrencyBRL(metrics.totalIssued) },
        { label: 'Total Recebido (Liquidado)', value: formatCurrencyBRL(metrics.totalReceivedFromNotes) },
        { label: 'Saldo Total a Receber', value: formatCurrencyBRL(metrics.totalOpenFromNotes) },
        { label: 'Taxa de Recuperação', value: formatPercent(metrics.recoveryRatePct) },
        { label: 'Ticket Médio por Nota', value: formatCurrencyBRL(metrics.averageNoteTicket) },
        { label: 'Ticket Médio por Parcela', value: formatCurrencyBRL(metrics.averageInstallmentTicket) },
      ],
    },
    {
      title: 'Indicadores de Risco, Atrasos & Janela Crítica',
      items: [
        { label: 'Montante Total em Atraso', value: formatCurrencyBRL(metrics.totalOverdueAmount) },
        { label: 'Parcelas em Atraso (Qtd)', value: `${metrics.totalOverdueCount} parcelas` },
        { label: 'Índice de Inadimplência', value: formatPercent(metrics.defaultRatePct) },
        { label: `Alerta Crítico (${alertMinDays}–${alertMaxDays}d) Valor`, value: formatCurrencyBRL(metrics.alert30to45Amount) },
        { label: `Alerta Crítico (${alertMinDays}–${alertMaxDays}d) Qtd`, value: `${metrics.alert30to45Count} parcelas` },
        { label: `Atraso Severo (> ${alertMaxDays}d)`, value: formatCurrencyBRL(metrics.criticalOver45Amount) },
        { label: 'Atraso Inicial (1–29d)', value: formatCurrencyBRL(metrics.earlyOverdue1to29Amount) },
        { label: 'Juros Acumulados Estimados', value: formatCurrencyBRL(metrics.accruedInterestTotal) },
      ],
    },
    {
      title: 'Prazos Médios, Liquidez & Resultado (DRE)',
      items: [
        { label: 'PMR (Prazo Médio Recebimento)', value: `${metrics.pmrDays} dias` },
        { label: 'PMP (Prazo Médio Pagamento)', value: `${metrics.pmpDays} dias` },
        { label: 'DSO (Dias de Vendas em Aberto)', value: `${metrics.dsoDays} dias` },
        { label: 'Saldo Consolidado em Contas', value: formatCurrencyBRL(metrics.consolidatedBalance) },
        { label: 'Receita Bruta Realizada', value: formatCurrencyBRL(metrics.totalRevenuePaid) },
        { label: 'Despesas Pagas / Pendentes', value: `${formatCurrencyBRL(metrics.totalExpensePaid)} / ${formatCurrencyBRL(metrics.totalExpensePending)}` },
        { label: 'Resultado Líquido & Margem', value: `${formatCurrencyBRL(metrics.netResultPaid)} (${formatPercent(metrics.netMarginPct)})` },
        { label: 'Ponto de Equilíbrio (Break-Even)', value: formatCurrencyBRL(metrics.breakEvenPoint) },
      ],
    },
    {
      title: 'Comercial, Estoque & Precificação (Boutique)',
      items: [
        { label: 'Clientes na Base / Atendimentos Agendados', value: `${clients.length} / ${appointments.length}` },
        { label: 'Modelos (SKUs) / Peças em Estoque', value: `${inventoryMetrics.totalSkus} / ${inventoryMetrics.totalPiecesInStock} un.` },
        { label: 'Saúde Estoque / Reposição', value: `${inventoryMetrics.stockHealthPct}% (${formatCurrencyBRL(inventoryMetrics.replenishmentTotalCost)})` },
        { label: 'Capital Investido em Estoque (Custo)', value: formatCurrencyBRL(inventoryMetrics.inventoryCostValue) },
        { label: 'Valor de Estoque a Preço de Venda', value: formatCurrencyBRL(inventoryMetrics.inventoryRetailValue) },
        { label: 'Lucro Bruto Potencial do Estoque', value: formatCurrencyBRL(inventoryMetrics.potentialGrossProfit) },
        { label: 'Markup Médio / Margem Bruta Média', value: `${formatPercent(inventoryMetrics.averageMarkupPct)} / ${formatPercent(inventoryMetrics.averageGrossMarginPct)}` },
        { label: 'Previsão de Caixa 30 / 60 / 90d', value: `${formatCurrencyBRL(metrics.forecast30Days)} · ${formatCurrencyBRL(metrics.forecast60Days)} · ${formatCurrencyBRL(metrics.forecast90Days)}` },
      ],
    },
  ];

  const [csvExportedInfo, setCsvExportedInfo] = useState<string | null>(null);

  const handleExportAnalyticalCsv = () => {
    const esc = (v: unknown) => {
      const raw = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const lines: string[] = [
      ['SEÇÃO', 'INDICADOR / REGISTRO', 'DETALHE 1', 'DETALHE 2', 'DETALHE 3', 'VALOR'].map(esc).join(';'),
    ];

    for (const g of metricGroups) {
      for (const it of g.items) {
        lines.push([g.title, it.label, '', '', '', it.value].map(esc).join(';'));
      }
    }

    lines.push(['MARGEM POR VENDEDORA', `Período: ${selectedMarginMonth}`, 'Vendas', 'Receita (R$)', 'Lucro Líquido (R$)', 'Margem (%)'].map(esc).join(';'));
    for (const s of sellerNetMarginData) {
      lines.push(
        [
          'MARGEM POR VENDEDORA',
          s.sellerName,
          s.salesCount,
          s.grossRevenueBRL.toFixed(2).replace('.', ','),
          s.netProfitBRL.toFixed(2).replace('.', ','),
          s.netMarginPct.toFixed(1).replace('.', ',') + '%',
        ].map(esc).join(';')
      );
    }

    lines.push(['CLIENTES', 'Cliente', 'Score', 'Emitido (R$)', 'Pago (R$)', 'Em Atraso (R$)'].map(esc).join(';'));
    for (const c of clientSummaries) {
      const sc = clientScores?.get(c.clientName.trim().toLowerCase());
      lines.push(
        [
          'CLIENTES',
          c.clientName,
          sc ? `${sc.score}/1000 (${sc.tierLabel})` : '—',
          c.totalIssued.toFixed(2).replace('.', ','),
          c.totalPaid.toFixed(2).replace('.', ','),
          c.overdueAmount.toFixed(2).replace('.', ','),
        ].map(esc).join(';')
      );
    }

    lines.push(['CATÁLOGO & ESTOQUE', 'SKU / Marca', 'Produto', 'Qtd', 'Custo Unit. (R$)', 'Venda Unit. (R$)'].map(esc).join(';'));
    for (const p of products) {
      lines.push(
        [
          'CATÁLOGO & ESTOQUE',
          `${p.sku} · ${p.brand || 'Boutique'}`,
          p.name,
          p.stockQty,
          (p.costPrice || 0).toFixed(2).replace('.', ','),
          (p.salePrice || 0).toFixed(2).replace('.', ','),
        ].map(esc).join(';')
      );
    }

    lines.push(['LANÇAMENTOS DRE', 'Data', 'Tipo', 'Categoria', 'Descrição', 'Valor (R$)'].map(esc).join(';'));
    for (const tx of transactions.slice(0, 200)) {
      lines.push(
        [
          'LANÇAMENTOS DRE',
          tx.paidDate || tx.dueDate,
          tx.type,
          tx.category,
          tx.description,
          tx.amount.toFixed(2).replace('.', ','),
        ].map(esc).join(';')
      );
    }

    const aging1to29 = installments.filter((i) => i.noteStatus !== 'cancelada' && i.remainingAmount > 0 && i.daysOverdue >= 1 && i.daysOverdue <= 29);
    const aging30to45 = installments.filter((i) => i.noteStatus !== 'cancelada' && i.remainingAmount > 0 && i.daysOverdue >= 30 && i.daysOverdue <= 45);
    const agingOver45 = installments.filter((i) => i.noteStatus !== 'cancelada' && i.remainingAmount > 0 && i.daysOverdue > 45);
    lines.push(['AGING / INADIMPLÊNCIA', 'Faixa de Atraso', 'Parcelas', 'Clientes Únicos', 'Ticket Médio Atraso (R$)', 'Total em Aberto (R$)'].map(esc).join(';'));
    [
      { label: '1 a 29 dias', items: aging1to29 },
      { label: '30 a 45 dias (Alerta)', items: aging30to45 },
      { label: 'Acima de 45 dias (Crítico)', items: agingOver45 },
    ].forEach((bucket) => {
      const total = bucket.items.reduce((sum, i) => sum + i.remainingAmount, 0);
      const uniqueClients = new Set(bucket.items.map((i) => i.clientName.trim().toLowerCase())).size;
      const avg = bucket.items.length > 0 ? total / bucket.items.length : 0;
      lines.push(
        [
          'AGING / INADIMPLÊNCIA',
          bucket.label,
          bucket.items.length,
          uniqueClients,
          avg.toFixed(2).replace('.', ','),
          total.toFixed(2).replace('.', ','),
        ].map(esc).join(';')
      );
    });

    lines.push(['NOTAS PROMISSÓRIAS', 'Cliente', 'Emissão', 'Vendedora', 'Status', 'Total (R$)'].map(esc).join(';'));
    for (const n of notes.slice(0, 200)) {
      lines.push(
        [
          'NOTAS PROMISSÓRIAS',
          n.clientName,
          n.openingDate,
          n.sellerName || 'Loja',
          n.status,
          n.totalAmount.toFixed(2).replace('.', ','),
        ].map(esc).join(';')
      );
    }

    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Relatorio_Analitico_Auditoria_${todayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    const rowCount = lines.length - 1;
    setCsvExportedInfo(`${rowCount} linhas exportadas (${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`);
    window.setTimeout(() => setCsvExportedInfo(null), 5000);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Matriz Completa de Medidas Financeiras &amp; Auditoria
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Consolidado analítico de todas as métricas de promissórias, inadimplência, contas, estoque, score, margem por vendedora e atendimentos da boutique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportAnalyticalCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 hover:bg-emerald-900/50 rounded-lg whitespace-nowrap"
          >
            {csvExportedInfo ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            )}
            {csvExportedInfo ? `CSV exportado · ${csvExportedInfo}` : 'Exportar Analítico (.csv)'}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadMonthlyExecutivePdf({
                businessName,
                metrics,
                inventoryMetrics,
                alerts30to45,
                clientSummaries,
                alertMinDays,
                alertMaxDays,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar PDF Executivo (.pdf)
          </button>

          <button
            type="button"
            onClick={() =>
              printExecutiveBoutiqueReport({
                businessName,
                metrics,
                inventoryMetrics,
                alerts30to45,
                clientSummaries,
                alertMinDays,
                alertMaxDays,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-red-400" />
            Imprimir Relatório
          </button>

          <button
            type="button"
            onClick={() =>
              exportFullJsonBackup({
                businessName,
                clients,
                products,
                notes,
                installments,
                accounts,
                transactions,
                appointments,
                consignments,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5 text-red-400" />
            Backup Completo (.json)
          </button>

          <button
            type="button"
            onClick={() =>
              exportFullBoutiqueWorkbook({
                clients,
                products,
                notes,
                installments,
                accounts,
                transactions,
                appointments,
                consignments,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar Excel Multi-Abas (.xlsx)
          </button>
        </div>
      </div>

      {/* NEW: Recharts BarChart comparing monthly net profit margin per seller */}
      <section className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              Margem de Lucro Líquido Mensal por Vendedora (%)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Compara rentabilidade líquida (descontando custo, taxas e comissão) por consultora no período selecionado.
            </p>
          </div>
          <select
            aria-label="Mês da análise de margem por vendedora"
            value={selectedMarginMonth}
            onChange={(e) => setSelectedMarginMonth(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#18181B] border border-zinc-700 text-white"
          >
            <option value="todos">Todos os meses</option>
            {availableMonths.map((mk) => (
              <option key={mk} value={mk}>
                {mk.slice(5, 7)}/{mk.slice(0, 4)}
              </option>
            ))}
          </select>
        </div>

        <div className="h-[280px] w-full">
          {sellerNetMarginData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sellerNetMarginData}
                margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis
                  dataKey="sellerName"
                  tick={{ fontSize: 12, fill: '#d4d4d8' }}
                  axisLine={{ stroke: '#27272a' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <ReferenceLine y={0} stroke="#52525b" />
                <Tooltip
                  cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }}
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(
                    value: unknown,
                    _name: unknown,
                    item: { payload?: SellerMarginRow }
                  ) => {
                    const p = item?.payload;
                    return [
                      `${Number(value || 0).toFixed(1)}% · Lucro: ${formatCurrencyBRL(p?.netProfitBRL || 0)} · Rec: ${formatCurrencyBRL(p?.grossRevenueBRL || 0)} (${p?.salesCount || 0} venda(s))`,
                      'Margem Líquida',
                    ];
                  }}
                />
                <Bar
                  dataKey="netMarginPct"
                  name="Margem Líquida (%)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                >
                  {sellerNetMarginData.map((entry, idx) => (
                    <Cell
                      key={entry.sellerName}
                      fill={
                        entry.netMarginPct < 0
                          ? '#dc2626'
                          : idx === 0
                            ? '#f59e0b'
                            : '#10b981'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              Sem vendas registradas para o período selecionado.
            </div>
          )}
        </div>
      </section>

      <BusinessInsightsPanel
        businessName={businessName}
        metrics={metrics}
        clients={clients}
        products={products}
        appointments={appointments}
        notes={notes}
        installments={installments}
        transactions={transactions}
        consignments={consignments}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {metricGroups.map((group) => (
          <div key={group.title} className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-white pb-3 border-b border-zinc-800">
              {group.title}
            </h3>
            <div className="divide-y divide-zinc-800/70 mt-1">
              {group.items.map((item) => (
                <div key={item.label} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <span className="text-zinc-400">{item.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-white text-right">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Complete Client Risk Ranking */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h3 className="font-display text-base font-semibold text-white">
            Exposição e Histórico Consolidado por Cliente
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-4">Cliente</th>
                <th className="py-2.5 px-4">Score Boutique</th>
                <th className="py-2.5 px-4">Primeira Abertura</th>
                <th className="py-2.5 px-4">Última Abertura</th>
                <th className="py-2.5 px-4 text-right">Notas</th>
                <th className="py-2.5 px-4 text-right">Emitido</th>
                <th className="py-2.5 px-4 text-right">Pago</th>
                <th className="py-2.5 px-4 text-right">Em Aberto</th>
                <th className="py-2.5 px-4 text-right">Em Atraso</th>
                <th className="py-2.5 px-4 text-right">Alerta {alertMinDays}–{alertMaxDays}d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {clientSummaries.map((c) => {
                const sc = clientScores?.get(c.clientName.trim().toLowerCase());
                const meta = sc ? SCORE_TIER_META[sc.tier] : null;
                return (
                <tr key={c.clientName} className="hover:bg-zinc-900/50">
                  <td className="py-2.5 px-4 font-semibold text-white">{c.clientName}</td>
                  <td className="py-2.5 px-4">
                    {sc && meta ? (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded font-mono font-bold text-[11px] ${meta.badgeClass}`}>
                        {sc.score}/1000 · {sc.tierLabel}
                      </span>
                    ) : (
                      <span className="text-zinc-500">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-400">{formatDateBR(c.firstOpeningDate)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-400">{formatDateBR(c.lastOpeningDate)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-zinc-300">{c.notesCount}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-white">{formatCurrencyBRL(c.totalIssued)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-400">{formatCurrencyBRL(c.totalPaid)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold text-white">{formatCurrencyBRL(c.totalOpen)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-red-400">{formatCurrencyBRL(c.overdueAmount)}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold text-red-400">
                    {c.alert30to45Count > 0 ? `${c.alert30to45Count} (${formatCurrencyBRL(c.alert30to45Amount)})` : '—'}
                  </td>
                </tr>
                );
              })}
              {clientSummaries.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-zinc-500">
                    Nenhum cliente registrado.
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
