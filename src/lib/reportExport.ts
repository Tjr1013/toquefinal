import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  ClientSummary,
  FinancialAccount,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  PromissoryNote,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR, formatPercent, todayISO } from './financeEngine';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function exportFullJsonBackup(payload: {
  businessName: string;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
}): void {
  const backup = {
    app: 'Gestão Toque Final',
    businessName: payload.businessName,
    exportedAt: new Date().toISOString(),
    version: '2.0-boutique',
    summary: {
      clients: payload.clients.length,
      products: payload.products.length,
      promissoryNotes: payload.notes.length,
      installments: payload.installments.length,
      accounts: payload.accounts.length,
      transactions: payload.transactions.length,
      appointments: payload.appointments.length,
      consignments: payload.consignments.length,
    },
    data: payload,
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Backup_Gestao_Toque_Final_${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printExecutiveBoutiqueReport(params: {
  businessName: string;
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  alerts30to45: InstallmentComputed[];
  clientSummaries: ClientSummary[];
  alertMinDays: number;
  alertMaxDays: number;
}): void {
  const { businessName, metrics, inventoryMetrics, alerts30to45, clientSummaries, alertMinDays, alertMaxDays } = params;
  const safeBusinessName = escapeHtml(businessName);

  const alertsRowsHtml = alerts30to45.length
    ? alerts30to45
        .map(
          (a) => `
        <tr>
          <td>${escapeHtml(a.clientName)}</td>
          <td>${formatDateBR(a.openingDate)}</td>
          <td>${a.installmentNumber}/${a.totalInstallments}</td>
          <td>${formatDateBR(a.dueDate)}</td>
          <td style="color:#b91c1c;font-weight:700">${a.daysOverdue} dias</td>
          <td style="text-align:right;font-weight:700">${formatCurrencyBRL(a.updatedAmountDue)}</td>
        </tr>`
        )
        .join('')
    : `<tr><td colspan="6" style="text-align:center;color:#64748b">Nenhuma parcela na faixa de ${alertMinDays} a ${alertMaxDays} dias.</td></tr>`;

  const clientsRowsHtml = clientSummaries
    .slice(0, 15)
    .map(
      (c) => `
      <tr>
        <td>${escapeHtml(c.clientName)}</td>
        <td>${c.notesCount}</td>
        <td style="text-align:right">${formatCurrencyBRL(c.totalIssued)}</td>
        <td style="text-align:right">${formatCurrencyBRL(c.totalPaid)}</td>
        <td style="text-align:right;font-weight:600">${formatCurrencyBRL(c.totalOpen)}</td>
        <td style="text-align:right;color:${c.overdueAmount > 0 ? '#b91c1c' : '#166534'}">${formatCurrencyBRL(c.overdueAmount)}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Executivo - ${safeBusinessName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; padding: 32px; max-width: 960px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #dc2626; padding-bottom: 14px; margin-bottom: 24px; }
    .title { font-size: 22px; font-weight: 800; color: #09090b; margin: 0; }
    .sub { font-size: 12px; color: #52525b; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .card { border: 1px solid #e4e4e7; border-radius: 8px; padding: 12px; background: #fafafa; }
    .card-label { font-size: 11px; color: #52525b; text-transform: uppercase; letter-spacing: 0.04em; }
    .card-val { font-size: 17px; font-weight: 800; margin-top: 4px; color: #09090b; }
    .card-val.red { color: #dc2626; }
    h2 { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #dc2626; margin: 24px 0 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e4e4e7; padding: 8px 6px; text-align: left; }
    th { background: #18181b; color: #ffffff; font-weight: 600; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">GESTÃO TOQUE FINAL — ${safeBusinessName}</h1>
      <div class="sub">Relatório Gerencial, Crediário de Promissórias & Estoque Boutique</div>
    </div>
    <div class="sub">Emitido em ${formatDateBR(todayISO())}</div>
  </div>

  <div class="grid">
    <div class="card"><div class="card-label">Saldo Consolidado</div><div class="card-val">${formatCurrencyBRL(metrics.consolidatedBalance)}</div></div>
    <div class="card"><div class="card-label">Em Aberto (Promissórias)</div><div class="card-val">${formatCurrencyBRL(metrics.totalOpenFromNotes)}</div></div>
    <div class="card"><div class="card-label">Alerta ${alertMinDays}–${alertMaxDays} Dias</div><div class="card-val red">${formatCurrencyBRL(metrics.alert30to45Amount)} (${metrics.alert30to45Count})</div></div>
    <div class="card"><div class="card-label">Margem Líquida Caixa</div><div class="card-val">${formatPercent(metrics.netMarginPct)}</div></div>
  </div>

  <div class="grid">
    <div class="card"><div class="card-label">Total Emitido Crediário</div><div class="card-val">${formatCurrencyBRL(metrics.totalIssued)}</div></div>
    <div class="card"><div class="card-label">Taxa de Recuperação</div><div class="card-val">${formatPercent(metrics.recoveryRatePct)}</div></div>
    <div class="card"><div class="card-label">Estoque (Preço Venda)</div><div class="card-val">${formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)}</div></div>
    <div class="card"><div class="card-label">Lucro Potencial Estoque</div><div class="card-val">${formatCurrencyBRL(inventoryMetrics.potentialGrossProfit)}</div></div>
  </div>

  <h2>Alertas Críticos de Cobrança (${alertMinDays} a ${alertMaxDays} dias em atraso)</h2>
  <table>
    <thead>
      <tr>
        <th>Cliente</th>
        <th>Abertura Nota</th>
        <th>Parcela</th>
        <th>Vencimento</th>
        <th>Atraso</th>
        <th style="text-align:right">Total Atualizado</th>
      </tr>
    </thead>
    <tbody>${alertsRowsHtml}</tbody>
  </table>

  <h2>Carteira por Cliente (Top 15 em Aberto)</h2>
  <table>
    <thead>
      <tr>
        <th>Cliente</th>
        <th>Notas</th>
        <th style="text-align:right">Total Emitido</th>
        <th style="text-align:right">Total Pago</th>
        <th style="text-align:right">Em Aberto</th>
        <th style="text-align:right">Vencido</th>
      </tr>
    </thead>
    <tbody>${clientsRowsHtml}</tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc && iframe.contentWindow) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1000);
    }, 250);
  }
}
