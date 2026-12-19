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

export function printSaleOrReceiptVoucher(params: {
  businessName: string;
  voucherType: string;
  code: string;
  date: string;
  clientName: string;
  sellerName: string;
  paymentMethodLabel: string;
  statusLabel: string;
  description: string;
  amountBRL: number;
  grossAmountBRL?: number;
  discountBRL?: number;
  interestBRL?: number;
  notes?: string;
}): void {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante ${escapeHtml(params.code)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; padding: 28px; max-width: 520px; margin: 0 auto; }
    .card { border: 2px solid #991b1b; border-radius: 12px; padding: 20px; }
    .brand { font-size: 18px; font-weight: 800; color: #09090b; margin: 0; }
    .sub { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #b45309; font-weight: 700; margin-top: 2px; }
    .row { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px dashed #d4d4d8; font-size: 13px; }
    .total { display: flex; justify-content: space-between; margin-top: 14px; padding-top: 12px; border-top: 2px solid #18181b; font-size: 18px; font-weight: 800; color: #991b1b; }
    .foot { margin-top: 18px; font-size: 11px; color: #52525b; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <p class="brand">${escapeHtml(params.businessName)}</p>
    <p class="sub">Comprovante de ${escapeHtml(params.voucherType)} · ${escapeHtml(params.code)}</p>
    <div style="margin-top:14px">
      <div class="row"><span>Data</span><strong>${escapeHtml(formatDateBR(params.date))}</strong></div>
      <div class="row"><span>Cliente</span><strong>${escapeHtml(params.clientName)}</strong></div>
      <div class="row"><span>Vendedora</span><strong>${escapeHtml(params.sellerName || 'Loja')}</strong></div>
      <div class="row"><span>Pagamento</span><strong>${escapeHtml(params.paymentMethodLabel)}</strong></div>
      <div class="row"><span>Status</span><strong>${escapeHtml(params.statusLabel)}</strong></div>
    </div>
    <p style="font-size:12px;color:#27272a;margin:14px 0"><strong>Detalhes:</strong> ${escapeHtml(params.description)}</p>
    ${typeof params.grossAmountBRL === 'number' && params.grossAmountBRL !== params.amountBRL ? `<div class="row"><span>Valor Bruto</span><span>${escapeHtml(formatCurrencyBRL(params.grossAmountBRL))}</span></div>` : ''}
    ${typeof params.discountBRL === 'number' && params.discountBRL > 0 ? `<div class="row"><span>Desconto</span><span>- ${escapeHtml(formatCurrencyBRL(params.discountBRL))}</span></div>` : ''}
    ${typeof params.interestBRL === 'number' && params.interestBRL > 0 ? `<div class="row"><span>Juros / Multa</span><span>+ ${escapeHtml(formatCurrencyBRL(params.interestBRL))}</span></div>` : ''}
    ${params.notes ? `<p style="font-size:11px;color:#52525b;margin:8px 0">Obs: ${escapeHtml(params.notes)}</p>` : ''}
    <div class="total"><span>VALOR LÍQUIDO</span><span>${escapeHtml(formatCurrencyBRL(params.amountBRL))}</span></div>
    <p class="foot">Emitido em ${escapeHtml(new Date().toLocaleString('pt-BR'))} · Registro auditável Gestão Toque Final</p>
  </div>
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
    }, 150);
  }
}

export interface PrintableLedgerRow {
  dateTimeLabel: string;
  kindLabel: string;
  code: string;
  clientName: string;
  sellerName: string;
  description: string;
  paymentMethodLabel: string;
  statusLabel: string;
  grossBRL: number;
  discountBRL: number;
  interestBRL: number;
  netBRL: number;
  notes?: string;
}

export function printLedgerStatementReport(params: {
  businessName: string;
  periodLabel: string;
  filterSummary: string;
  totals: {
    soldBRL: number;
    receivedBRL: number;
    discountBRL: number;
    interestBRL: number;
    netBalanceBRL: number;
  };
  rows: PrintableLedgerRow[];
}): void {
  const rowsHtml = params.rows
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.dateTimeLabel)}</td>
        <td><strong>${escapeHtml(r.kindLabel)}</strong></td>
        <td style="font-family:monospace">${escapeHtml(r.code)}</td>
        <td>${escapeHtml(r.clientName)}</td>
        <td>${escapeHtml(r.sellerName)}</td>
        <td>${escapeHtml(r.description)}</td>
        <td>${escapeHtml(r.paymentMethodLabel)}</td>
        <td>${escapeHtml(r.statusLabel)}</td>
        <td style="text-align:right;font-family:monospace">${escapeHtml(formatCurrencyBRL(r.grossBRL))}</td>
        <td style="text-align:right;font-family:monospace">${escapeHtml(formatCurrencyBRL(r.discountBRL))}</td>
        <td style="text-align:right;font-family:monospace">${escapeHtml(formatCurrencyBRL(r.interestBRL))}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700">${escapeHtml(formatCurrencyBRL(r.netBRL))}</td>
        <td>${escapeHtml(r.notes || '—')}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Livro Diário — ${escapeHtml(params.businessName)}</title>
  <style>
    @page { size: landscape; margin: 12mm; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; font-size: 10px; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 2px; color: #09090b; }
    .meta { color: #52525b; margin-bottom: 10px; font-size: 11px; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #d4d4d8; border-radius: 8px; padding: 8px 10px; background: #fafafa; }
    .kpi span { display: block; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #52525b; }
    .kpi strong { font-size: 13px; color: #991b1b; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #e4e4e7; padding: 5px 6px; text-align: left; vertical-align: top; }
    th { background: #18181b; color: #f59e0b; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; }
    tr:nth-child(even) td { background: #fafafa; }
    tfoot td { background: #f4f4f5; font-weight: 700; }
  </style>
</head>
<body>
  <h1>${escapeHtml(params.businessName)} — Livro Diário / Extrato</h1>
  <div class="meta">Período: ${escapeHtml(params.periodLabel)} · ${escapeHtml(params.filterSummary)} · Emitido em ${escapeHtml(new Date().toLocaleString('pt-BR'))}</div>
  <div class="kpis">
    <div class="kpi"><span>Total Vendido</span><strong>${escapeHtml(formatCurrencyBRL(params.totals.soldBRL))}</strong></div>
    <div class="kpi"><span>Total Recebido</span><strong>${escapeHtml(formatCurrencyBRL(params.totals.receivedBRL))}</strong></div>
    <div class="kpi"><span>Descontos</span><strong>${escapeHtml(formatCurrencyBRL(params.totals.discountBRL))}</strong></div>
    <div class="kpi"><span>Juros / Multa</span><strong>${escapeHtml(formatCurrencyBRL(params.totals.interestBRL))}</strong></div>
    <div class="kpi"><span>Saldo Líquido</span><strong>${escapeHtml(formatCurrencyBRL(params.totals.netBalanceBRL))}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Data / Hora</th>
        <th>Tipo</th>
        <th>Código</th>
        <th>Cliente</th>
        <th>Vendedora</th>
        <th>Itens / Descrição</th>
        <th>Pagamento</th>
        <th>Parcelas / Status</th>
        <th style="text-align:right">Bruto</th>
        <th style="text-align:right">Desconto</th>
        <th style="text-align:right">Juros/Multa</th>
        <th style="text-align:right">Líquido</th>
        <th>Obs / Comp.</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="13" style="text-align:center">Nenhum lançamento no período filtrado.</td></tr>'}</tbody>
    <tfoot>
      <tr>
        <td colspan="8">TOTAIS DO EXTRATO (${params.rows.length} registro(s))</td>
        <td style="text-align:right">—</td>
        <td style="text-align:right">${escapeHtml(formatCurrencyBRL(params.totals.discountBRL))}</td>
        <td style="text-align:right">${escapeHtml(formatCurrencyBRL(params.totals.interestBRL))}</td>
        <td style="text-align:right">${escapeHtml(formatCurrencyBRL(params.totals.netBalanceBRL))}</td>
        <td>—</td>
      </tr>
    </tfoot>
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
      setTimeout(() => document.body.removeChild(iframe), 1200);
    }, 200);
  }
}


