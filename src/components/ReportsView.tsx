import React from 'react';
import { Download, FileJson, Printer } from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  ClientScoreSummary,
  ClientSummary,
  FinancialAccount,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR, formatPercent } from '../lib/financeEngine';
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
}) => {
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

  return (
    <div className="space-y-6">
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Matriz Completa de Medidas Financeiras &amp; Auditoria
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Consolidado analítico de todas as métricas de promissórias, inadimplência, contas, estoque, score e atendimentos da boutique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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
