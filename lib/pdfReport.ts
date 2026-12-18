import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AuditLogEntry,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  BoutiqueSeller,
  CashRegisterShift,
  ClientRegistrationRecord,
  ClientScoreSummary,
  ClientSummary,
  DailyComparisonPoint,
  FinancialAccount,
  FinancialHealthMonthPoint,
  FinancialMetrics,
  FinancialTransaction,
  InstallmentComputed,
  MonthlyYoYComparisonPoint,
  PromissoryNote,
  PurchaseOrder,
  SaleReturnExchange,
  SaleTransactionRecord,
  AnnualYearComparisonRow,
} from '../types/finance';
import { BackupRestoreReport } from './backupVault';
import { BoutiqueSecurityDiagnostic } from './auditEngine';
import { formatCurrencyBRL, formatDateBR, formatPercent, todayISO } from './financeEngine';

function applyBoutiquePdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  businessName: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  // Obsidian + Crimson + Gold header bar
  doc.setFillColor(17, 17, 20);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 32, pageWidth, 1.5, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 33.5, pageWidth, 1.0, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`Gestão Toque Final — ${title}`, 14, 13);

  doc.setTextColor(243, 211, 114);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(businessName, 14, 20);

  doc.setTextColor(212, 212, 216);
  doc.setFontSize(8.5);
  doc.text(`${subtitle}   |   Emitido em: ${formatDateBR(todayISO())}`, 14, 26.5);

  return 43;
}

export function downloadMonthlyExecutivePdf(params: {
  businessName: string;
  metrics: FinancialMetrics;
  inventoryMetrics: BoutiqueInventoryMetrics;
  alerts30to45: InstallmentComputed[];
  clientSummaries: ClientSummary[];
  alertMinDays: number;
  alertMaxDays: number;
}): string {
  const {
    businessName,
    metrics,
    inventoryMetrics,
    alerts30to45,
    clientSummaries,
    alertMinDays,
    alertMaxDays,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    'Relatório Executivo & DRE da Boutique',
    'Consolidado Financeiro, Crediário 30–45 Dias e Estoque',
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Indicadores Financeiros e Comerciais', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [['Indicador', 'Valor', 'Indicador', 'Valor']],
    body: [
      [
        'Saldo Consolidado Contas',
        formatCurrencyBRL(metrics.consolidatedBalance),
        'Total Emitido Crediário',
        formatCurrencyBRL(metrics.totalIssued),
      ],
      [
        'Recebido em Promissórias',
        formatCurrencyBRL(metrics.totalReceivedFromNotes),
        'Saldo a Receber',
        formatCurrencyBRL(metrics.totalOpenFromNotes),
      ],
      [
        `Alerta Crítico (${alertMinDays}–${alertMaxDays}d)`,
        `${formatCurrencyBRL(metrics.alert30to45Amount)} (${metrics.alert30to45Count})`,
        'Taxa de Inadimplência',
        formatPercent(metrics.defaultRatePct),
      ],
      [
        'Receita Bruta Realizada',
        formatCurrencyBRL(metrics.totalRevenuePaid),
        'Despesas Pagas',
        formatCurrencyBRL(metrics.totalExpensePaid),
      ],
      [
        'Resultado Líquido (DRE)',
        `${formatCurrencyBRL(metrics.netResultPaid)} (${formatPercent(metrics.netMarginPct)})`,
        'Ponto de Equilíbrio',
        formatCurrencyBRL(metrics.breakEvenPoint),
      ],
      [
        'Estoque (Preço de Venda)',
        `${formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)} (${inventoryMetrics.totalPiecesInStock} pçs)`,
        'Markup / Margem Média',
        `${formatPercent(inventoryMetrics.averageMarkupPct)} / ${formatPercent(inventoryMetrics.averageGrossMarginPct)}`,
      ],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 },
  });

  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 50;
  y = lastTableY + 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`2. Parcelas na Janela Crítica (${alertMinDays} a ${alertMaxDays} dias de atraso)`, 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [['Cliente', 'Abertura', 'Parcela', 'Vencimento', 'Atraso', 'Total Atualizado']],
    body: alerts30to45.length
      ? alerts30to45.map((a) => [
          a.clientName,
          formatDateBR(a.openingDate),
          `${a.installmentNumber}/${a.totalInstallments}`,
          formatDateBR(a.dueDate),
          `${a.daysOverdue} dias`,
          formatCurrencyBRL(a.updatedAmountDue),
        ])
      : [['Nenhuma parcela na faixa crítica configurada', '-', '-', '-', '-', 'R$ 0,00']],
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  const afterAlertsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
  if (afterAlertsY < 240) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('3. Maiores Saldos em Aberto por Cliente', 14, afterAlertsY + 9);
    autoTable(doc, {
      startY: afterAlertsY + 13,
      head: [['Cliente', 'Notas', 'Emitido', 'Pago', 'Em Aberto', 'Em Atraso']],
      body: clientSummaries.slice(0, 12).map((c) => [
        c.clientName,
        String(c.notesCount),
        formatCurrencyBRL(c.totalIssued),
        formatCurrencyBRL(c.totalPaid),
        formatCurrencyBRL(c.totalOpen),
        formatCurrencyBRL(c.overdueAmount),
      ]),
      headStyles: { fillColor: [24, 24, 27], textColor: [255, 255, 255] },
      styles: { fontSize: 8, cellPadding: 2.2 },
      margin: { left: 14, right: 14 },
    });
  }

  const filename = `Relatorio_Executivo_Toque_Final_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadAnnualReportPdf(params: {
  businessName: string;
  annualSeries: FinancialHealthMonthPoint[];
  monthlyRevenueGoal: number;
  storeMonthlyHours: number;
}): string {
  const { businessName, annualSeries, monthlyRevenueGoal, storeMonthlyHours } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const y = applyBoutiquePdfHeader(
    doc,
    'Fechamento Anual 12 Meses & Hora-Loja',
    `Meta Mensal Base: ${formatCurrencyBRL(monthlyRevenueGoal)} | Carga Horária: ${storeMonthlyHours}h/mês`,
    businessName
  );

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Mês',
        'Receita Realizada',
        'Despesas Totais',
        'Fixas',
        'Variáveis',
        'Lucro Líquido',
        'Margem %',
        'Variação MoM %',
        'Caixa Acumulado',
      ],
    ],
    body: annualSeries.map((m) => [
      m.fullLabel,
      formatCurrencyBRL(m.revenue),
      formatCurrencyBRL(m.expenses),
      formatCurrencyBRL(m.fixedExpenses),
      formatCurrencyBRL(m.variableExpenses),
      formatCurrencyBRL(m.netProfit),
      formatPercent(m.profitMarginPct),
      m.momRevenueDeltaPct === null ? 'Base' : `${m.momRevenueDeltaPct > 0 ? '+' : ''}${m.momRevenueDeltaPct.toFixed(1)}%`,
      formatCurrencyBRL(m.cumulativeCashFlow),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Relatorio_Anual_12M_Toque_Final_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadComparativeReportPdf(params: {
  businessName: string;
  selectedYear: number;
  dailySeries: DailyComparisonPoint[];
  monthlySeries: MonthlyYoYComparisonPoint[];
  annualSeries: AnnualYearComparisonRow[];
}): string {
  const { businessName, selectedYear, dailySeries, monthlySeries, annualSeries } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    'Comparativo Diário, Mensal & Histórico',
    `Comparação do ano ${selectedYear} com ${selectedYear - 1} e histórico disponível`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Comparativo diário — período atual vs mesmas datas do ano anterior', 14, y);
  autoTable(doc, {
    startY: y + 4,
    head: [[
      'Data',
      'Data ano ant.',
      'Vendas atuais',
      'Vendas ant.',
      'Receita atual',
      'Receita ant.',
      'Despesas atuais',
      'Despesas ant.',
      'Lucro atual',
      'Lucro ant.',
      'Var. receita',
    ]],
    body: dailySeries.map((day) => [
      `${day.weekday} ${day.dateLabel}`,
      day.prevYearDate.split('-').reverse().join('/'),
      String(day.salesCount),
      String(day.prevYearSalesCount),
      formatCurrencyBRL(day.currentRevenue),
      formatCurrencyBRL(day.prevYearRevenue),
      formatCurrencyBRL(day.currentExpenses),
      formatCurrencyBRL(day.prevYearExpenses),
      formatCurrencyBRL(day.currentProfit),
      formatCurrencyBRL(day.prevYearProfit),
      day.deltaRevenuePct === null ? 'Sem base' : `${day.deltaRevenuePct > 0 ? '+' : ''}${day.deltaRevenuePct.toFixed(1)}%`,
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 7, cellPadding: 1.8 },
    margin: { left: 14, right: 14 },
  });

  doc.addPage();
  y = applyBoutiquePdfHeader(
    doc,
    'Comparativo Diário — Vendas & Crédito',
    `Vendas, promissórias emitidas e ticket médio nos mesmos dias`,
    businessName
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Atividade comercial diária', 14, y);
  autoTable(doc, {
    startY: y + 4,
    head: [[
      'Data',
      'Vendas atuais',
      'Vendas ant.',
      'Promissórias atuais',
      'Promissórias ant.',
      'Ticket atual',
      'Ticket ant.',
      'Variação da receita',
    ]],
    body: dailySeries.map((day) => [
      `${day.weekday} ${day.dateLabel}`,
      String(day.salesCount),
      String(day.prevYearSalesCount),
      formatCurrencyBRL(day.currentIssued),
      formatCurrencyBRL(day.prevYearIssued),
      formatCurrencyBRL(day.avgTicketDay),
      formatCurrencyBRL(day.prevYearAvgTicketDay),
      day.deltaRevenuePct === null ? 'Sem base' : `${day.deltaRevenuePct > 0 ? '+' : ''}${day.deltaRevenuePct.toFixed(1)}%`,
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  doc.addPage();
  y = applyBoutiquePdfHeader(
    doc,
    'Comparativo Mensal YoY',
    `Receita, despesas, resultado e promissórias — ${selectedYear} vs ${selectedYear - 1}`,
    businessName
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`3. Comparativo mensal — ${selectedYear} vs ${selectedYear - 1}`, 14, y);
  autoTable(doc, {
    startY: y + 4,
    head: [[
      'Mês',
      'Receita ano',
      'Receita ant.',
      'Var. receita',
      'Despesas ano',
      'Despesas ant.',
      'Lucro ano',
      'Lucro ant.',
      'Margem ano',
      'Margem ant.',
      'Promissórias ano',
      'Promissórias ant.',
    ]],
    body: monthlySeries.map((month) => [
      month.monthFull,
      formatCurrencyBRL(month.currentRevenue),
      formatCurrencyBRL(month.prevYearRevenue),
      month.yoyRevenueDeltaPct === null ? 'Sem base' : `${month.yoyRevenueDeltaPct > 0 ? '+' : ''}${month.yoyRevenueDeltaPct.toFixed(1)}%`,
      formatCurrencyBRL(month.currentExpenses),
      formatCurrencyBRL(month.prevYearExpenses),
      formatCurrencyBRL(month.currentNetProfit),
      formatCurrencyBRL(month.prevYearNetProfit),
      formatPercent(month.currentMarginPct),
      formatPercent(month.prevYearMarginPct),
      formatCurrencyBRL(month.currentNotesIssued),
      formatCurrencyBRL(month.prevYearNotesIssued),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 7, cellPadding: 1.8 },
    margin: { left: 14, right: 14 },
  });

  doc.addPage();
  y = applyBoutiquePdfHeader(
    doc,
    'Histórico Anual — Financeiro',
    'Indicadores anuais e variações calculadas contra o ano calendário anterior',
    businessName
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. Resultado financeiro por ano', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    'O ano vigente acumula dados até a data de emissão; as variações YoY comparam o mesmo período no ano anterior.',
    14,
    y + 5
  );
  autoTable(doc, {
    startY: y + 9,
    head: [[
      'Ano',
      'Receita recebida',
      'Receita pendente',
      'Despesas total',
      'Resultado líquido',
      'Margem',
      'Var. receita YoY',
      'Var. resultado YoY',
    ]],
    body: annualSeries.map((year) => [
      String(year.year),
      formatCurrencyBRL(year.revenuePaid),
      formatCurrencyBRL(year.revenuePending),
      formatCurrencyBRL(year.totalExpenses),
      formatCurrencyBRL(year.netResult),
      formatPercent(year.netMarginPct),
      year.yoyRevenueDeltaPct === null ? 'Sem base' : `${year.yoyRevenueDeltaPct > 0 ? '+' : ''}${year.yoyRevenueDeltaPct.toFixed(1)}%`,
      year.yoyProfitDeltaPct === null ? 'Sem base' : `${year.yoyProfitDeltaPct > 0 ? '+' : ''}${year.yoyProfitDeltaPct.toFixed(1)}%`,
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  doc.addPage();
  y = applyBoutiquePdfHeader(
    doc,
    'Histórico Anual — Clientes, Crédito & Operação',
    'Promissórias, recuperação de carteira, atendimentos e consignados',
    businessName
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('5. Carteira e atividade por ano', 14, y);
  autoTable(doc, {
    startY: y + 4,
    head: [[
      'Ano',
      'Promissórias emitidas',
      'Notas',
      'Recebido notas',
      'Saldo aberto atual',
      'Recebido / emitido',
      'Ticket médio nota',
      'Atendimentos',
      'Consignado convertido',
    ]],
    body: annualSeries.map((year) => [
      String(year.year),
      formatCurrencyBRL(year.notesIssuedTotal),
      String(year.notesCount),
      formatCurrencyBRL(year.notesReceived),
      formatCurrencyBRL(year.notesOpen),
      formatPercent(year.recoveryRatePct),
      formatCurrencyBRL(year.avgTicketBRL),
      String(year.completedAppointments),
      formatCurrencyBRL(year.consignmentsConvertedBRL),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Comparativo_Diario_Mensal_Anual_Toque_Final_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadAuditSecurityPdf(params: {
  businessName: string;
  userEmail: string;
  pinEnabled: boolean;
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  sellers: BoutiqueSeller[];
  auditLogs: AuditLogEntry[];
}): Promise<string> {
  const {
    businessName,
    userEmail,
    pinEnabled,
    clients,
    products,
    notes,
    accounts,
    transactions,
    appointments,
    sellers,
    auditLogs,
  } = params;

  const digestSource = JSON.stringify({
    clients: clients.length,
    products: products.length,
    notes: notes.length,
    accounts: accounts.length,
    transactions: transactions.length,
    appointments: appointments.length,
    sellers: sellers.length,
    businessName,
    userEmail,
  });
  const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(digestSource));
  const sha256 = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    'Auditoria, Segurança & Governança',
    `Responsável: ${userEmail} | PIN Balcão: ${pinEnabled ? 'ATIVO' : 'INATIVO'}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Impressão Digital SHA-256 da Base: ${sha256.slice(0, 36)}...`, 14, y);
  y += 5;

  autoTable(doc, {
    startY: y,
    head: [['Módulo / Coleção', 'Registros Ativos', 'Módulo / Coleção', 'Registros Ativos']],
    body: [
      ['Clientes Cadastrados', String(clients.length), 'Peças no Catálogo/Estoque', String(products.length)],
      ['Notas Promissórias', String(notes.length), 'Contas Bancárias/Caixas', String(accounts.length)],
      ['Lançamentos (DRE)', String(transactions.length), 'Atendimentos Agendados', String(appointments.length)],
      ['Equipe de Vendedoras', String(sellers.length), 'Eventos de Auditoria', String(auditLogs.length)],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Últimos Eventos de Auditoria Registrados', 14, lastY + 9);

  autoTable(doc, {
    startY: lastY + 13,
    head: [['Data/Hora', 'Operador', 'Perfil', 'Ação', 'Resumo', 'Status']],
    body: auditLogs.slice(0, 40).map((l) => [
      new Date(l.occurredAt).toLocaleString('pt-BR'),
      l.actorEmail ? `${l.actorName} (${l.actorEmail})` : l.actorName,
      l.actorRole === 'dono_gestor' ? 'Gestor' : 'Vendedora',
      l.action,
      l.summary,
      l.status.toUpperCase(),
    ]),
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 7.5, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Auditoria_Seguranca_Toque_Final_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadGlobalActionsAuditPdf(params: {
  businessName: string;
  operatorEmail: string;
  startDateStr: string;
  endDateStr: string;
  filtersSummary: string;
  fingerprintSha256: string;
  logs: AuditLogEntry[];
}): string {
  const {
    businessName,
    operatorEmail,
    startDateStr,
    endDateStr,
    filtersSummary,
    fingerprintSha256,
    logs,
  } = params;

  const verificationCode = `TFB-LOG-${fingerprintSha256.slice(0, 8).toUpperCase()}`;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    'Livro-Razão Global de Auditoria (Quem Fez o Quê)',
    `Período: ${formatDateBR(startDateStr)} a ${formatDateBR(endDateStr)} | Operador: ${operatorEmail}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    `Selo de Integridade: ${verificationCode} · SHA-256: ${fingerprintSha256.slice(0, 28)}... · Filtros: ${filtersSummary}`,
    14,
    y
  );
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Data / Hora',
        'Autor / E-mail',
        'Perfil',
        'Tipo',
        'Ação / Entidade',
        'Alvo',
        'Resumo & Detalhes',
        'Status',
      ],
    ],
    body: logs.length
      ? logs.slice(0, 120).map((l) => [
          new Date(l.occurredAt).toLocaleString('pt-BR'),
          l.actorEmail ? `${l.actorName}\n(${l.actorEmail})` : l.actorName,
          l.actorRole === 'dono_gestor' ? 'Gestor' : 'Vendedora',
          l.actionType || 'SISTEMA',
          `${l.action}\n[${l.entity}]`,
          l.targetLabel || l.entityId || '-',
          l.details ? `${l.summary} — ${l.details}` : l.summary,
          l.status.toUpperCase(),
        ])
      : [['-', '-', '-', '-', '-', '-', 'Nenhum movimento registrado no período filtrado.', '-']],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 38 },
      2: { cellWidth: 18 },
      3: { cellWidth: 20 },
      4: { cellWidth: 36 },
      5: { cellWidth: 28 },
      6: { cellWidth: 'auto' },
      7: { cellWidth: 18 },
    },
    margin: { left: 14, right: 14 },
  });

  const filename = `Livro_Auditoria_Global_Toque_Final_${startDateStr}_a_${endDateStr}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadTechnicalSecurityAuditPdf(params: {
  businessName: string;
  operatorEmail: string;
  diagnostic: BoutiqueSecurityDiagnostic;
  auditLogsCount: number;
}): string {
  const { businessName, operatorEmail, diagnostic, auditLogsCount } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const verificationCode = `TFB-SEC-${diagnostic.fingerprintSha256.slice(0, 8).toUpperCase()}`;

  let y = applyBoutiquePdfHeader(
    doc,
    'Auditoria Técnica & Saúde de Segurança',
    `Saúde Global: ${diagnostic.healthScorePct}% | Selo: ${verificationCode} | Emissor: ${operatorEmail}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Impressão Digital SHA-256: ${diagnostic.fingerprintSha256}`, 14, y);
  y += 5;

  autoTable(doc, {
    startY: y,
    head: [['Métrica de Governança & Segurança', 'Valor', 'Métrica Operacional', 'Valor']],
    body: [
      [
        'Índice de Saúde Global',
        `${diagnostic.healthScorePct}%`,
        'Bloqueio PIN de Balcão',
        diagnostic.metrics.pinEnabled ? 'ATIVO' : 'DESATIVADO',
      ],
      [
        'Vendedoras Liberadas',
        `${diagnostic.metrics.approvedSellerAccountsCount}/${diagnostic.metrics.maxSellers}`,
        'Tentativas Bloqueadas',
        String(diagnostic.metrics.blockedLoginsCount),
      ],
      [
        'Idade do Último Hash de Contagens',
        diagnostic.metrics.checkpointAgeDays === null ? 'Sem registro' : `${diagnostic.metrics.checkpointAgeDays} dia(s)`,
        'Total Eventos Auditados',
        String(auditLogsCount),
      ],
      [
        'Parcelas Críticas (30–45d+)',
        String(diagnostic.metrics.overdueCriticalCount),
        'SKUs Abaixo Custo / Zerados',
        `${diagnostic.metrics.belowCostProductsCount} / ${diagnostic.metrics.stockoutCount}`,
      ],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    margin: { left: 14, right: 14 },
  });

  const afterMetricsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Achados Técnicos, Riscos & Recomendações Prioritárias', 14, afterMetricsY + 9);

  autoTable(doc, {
    startY: afterMetricsY + 13,
    head: [['Severidade', 'Domínio', 'Achado & Diagnóstico', 'Ação Recomendada']],
    body: diagnostic.issues.map((issue) => [
      issue.severity.toUpperCase(),
      issue.domain.toUpperCase(),
      `${issue.title}\n${issue.description}`,
      issue.recommendation,
    ]),
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8, cellPadding: 2.3, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 24 },
      2: { cellWidth: 72 },
      3: { cellWidth: 'auto' },
    },
    margin: { left: 14, right: 14 },
  });

  const filename = `Auditoria_Tecnica_Seguranca_Toque_Final_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadClientDossierPdf(params: {
  businessName: string;
  client: BoutiqueClient;
  clientScore?: ClientScoreSummary;
  records: ClientRegistrationRecord[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
}): string {
  const { businessName, client, clientScore, records, notes, installments, appointments } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    `Dossiê 360° da Cliente — ${client.name}`,
    `Ficha: ${client.recordCode || 'N/D'} | Status: ${client.status.toUpperCase()}`,
    businessName
  );

  const fitLabel =
    client.fitPreference === 'justo_slim'
      ? 'Justo / Slim'
      : client.fitPreference === 'solto_oversized'
        ? 'Solto / Oversized'
        : client.fitPreference === 'sob_medida'
          ? 'Sob Medida / Ajustes'
          : 'Clássico / Reto';

  const baseBody: string[][] = [
    ['Nome Completo', client.name, 'CPF / CNPJ', client.cpfCnpj || 'Não informado'],
    ['WhatsApp', client.whatsapp || '-', 'E-mail', client.email || '-'],
    ['Manequim / Numeração', client.preferredSize || '-', 'Caimento Preferido', fitLabel],
    ['Estilo Preferido', client.preferredStyle || '-', 'Limite Crediário', formatCurrencyBRL(client.creditLimit || 0)],
    ['Medidas Corporais', client.measurements || '-', 'Endereço', client.address || '-'],
  ];

  if (clientScore) {
    baseBody.push([
      'Score Toque Final',
      `${clientScore.score}/1000 (${clientScore.tierLabel})`,
      'Pontualidade / Limite Sugerido',
      `${clientScore.punctualityPct}% · ${
        clientScore.recommendedLimitBRL > 0
          ? formatCurrencyBRL(clientScore.recommendedLimitBRL)
          : 'À vista / Cartão'
      }`,
    ]);
  }

  autoTable(doc, {
    startY: y,
    head: [['Campo Cadastral', 'Informação', 'Campo Cadastral', 'Informação']],
    body: baseBody,
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    margin: { left: 14, right: 14 },
  });

  if (client.measurementHistory && client.measurementHistory.length > 0) {
    const mY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Histórico de Medidas (${client.measurementHistory.length} aferições)`, 14, mY);
    autoTable(doc, {
      startY: mY + 3,
      head: [['Data', 'Busto', 'Cintura', 'Quadril', 'Altura', 'Consultora', 'Ajustes']],
      body: client.measurementHistory.slice(0, 6).map((m) => [
        formatDateBR(m.date),
        m.bustCm > 0 ? `${m.bustCm}cm` : '-',
        m.waistCm > 0 ? `${m.waistCm}cm` : '-',
        m.hipCm > 0 ? `${m.hipCm}cm` : '-',
        m.heightCm > 0 ? `${m.heightCm}cm` : '-',
        m.recordedBy || '-',
        m.notes || '-',
      ]),
      headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      margin: { left: 14, right: 14 },
    });
  }

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Notas Promissórias e Parcelas (${notes.length} notas / ${installments.length} parcelas)`, 14, y);

  autoTable(doc, {
    startY: y + 4,
    head: [['Abertura', 'Parcela', 'Vencimento', 'Valor Original', 'Pago', 'Atualizado', 'Situação']],
    body: installments.length
      ? installments.map((i) => [
          formatDateBR(i.openingDate),
          `${i.installmentNumber}/${i.totalInstallments}`,
          formatDateBR(i.dueDate),
          formatCurrencyBRL(i.amount),
          formatCurrencyBRL(i.paidAmount),
          formatCurrencyBRL(i.updatedAmountDue),
          i.remainingAmount <= 0
            ? 'Quitada'
            : i.daysOverdue > 0
              ? `Atrasada ${i.daysOverdue}d`
              : 'Em Dia',
        ])
      : [['Sem parcelas registradas para esta cliente', '-', '-', '-', '-', '-', '-']],
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 9;
  if (y < 235) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`Atendimentos VIP & Fichas (${records.length + appointments.length} registros)`, 14, y);

    const historyRows: string[][] = [
      ...appointments.map((a) => [
        formatDateBR(a.date),
        'Atendimento VIP',
        a.serviceType,
        a.sellerName,
        a.status.toUpperCase(),
      ]),
      ...records.map((r) => [
        formatDateBR(r.date),
        `Ficha (${r.recordType})`,
        `${r.summary}${r.piecesOfInterest ? ` · Peças: ${r.piecesOfInterest}` : ''}`,
        r.sellerName,
        'REGISTRADO',
      ]),
    ];

    autoTable(doc, {
      startY: y + 4,
      head: [['Data', 'Tipo', 'Descrição / Peças', 'Consultora', 'Situação']],
      body: historyRows.length
        ? historyRows.slice(0, 20)
        : [['Nenhum atendimento ou ficha registrada ainda', '-', '-', '-', '-']],
      headStyles: { fillColor: [24, 24, 27], textColor: [255, 255, 255] },
      styles: { fontSize: 8, cellPadding: 2 },
      margin: { left: 14, right: 14 },
    });
  }

  const safeSlug = client.name.toLowerCase().replace(/[^a-z0-9]+/gi, '_').slice(0, 24);
  const filename = `Dossie_Cliente_${safeSlug}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadSaleReceiptPdf(params: {
  businessName: string;
  sale: SaleTransactionRecord;
}): string {
  const { businessName, sale } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    `Comprovante de Venda ${sale.saleCode}`,
    `Data: ${formatDateBR(sale.saleDate)} · Vendedora: ${sale.sellerName}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Cliente: ${sale.clientName}   |   Pagamento: ${sale.paymentMethod.toUpperCase()}`, 14, y);
  y += 6;

  autoTable(doc, {
    startY: y,
    head: [['SKU', 'Peça', 'Tam / Cor', 'Qtd', 'Unitário', 'Total']],
    body: sale.items.map((item) => [
      item.sku,
      item.name,
      `${item.size || '-'} · ${item.color || '-'}`,
      String(item.quantity),
      formatCurrencyBRL(item.unitPrice),
      formatCurrencyBRL(item.unitPrice * item.quantity),
    ]),
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  autoTable(doc, {
    startY: y,
    head: [['Resumo Financeiro da Venda', 'Valor']],
    body: [
      ['Subtotal das Peças', formatCurrencyBRL(sale.subtotalBRL)],
      ['Desconto Aplicado', `- ${formatCurrencyBRL(sale.discountBRL)}`],
      ['Crédito em Loja / Vale Utilizado', `- ${formatCurrencyBRL((sale.storeCreditUsedBRL || 0) + (sale.giftCardUsedBRL || 0))}`],
      ['Valor Final Líquido', formatCurrencyBRL(sale.finalTotalBRL)],
    ],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 9, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Venda_${sale.saleCode}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadReturnExchangePdf(params: {
  businessName: string;
  record: SaleReturnExchange;
}): string {
  const { businessName, record } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    `Comprovante de ${record.type === 'troca' ? 'Troca' : 'Devolução'} ${record.returnCode}`,
    `Venda Original: ${record.originalSaleCode} · Operadora: ${record.operatorName}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Cliente: ${record.clientName} · Resolução: ${record.resolution.toUpperCase()}`, 14, y);
  y += 6;

  autoTable(doc, {
    startY: y,
    head: [['SKU', 'Peça Devolvida', 'Qtd', 'Valor Unit.', 'Estado']],
    body: record.returnedItems.map((i) => [
      i.sku,
      i.productName,
      String(i.quantity),
      formatCurrencyBRL(i.unitPrice),
      i.condition === 'avaria' ? 'AVARIA (Perda)' : 'REVENDA (Devolvido ao Estoque)',
    ]),
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Total Devolvido: ${formatCurrencyBRL(record.totalReturnedBRL)}`, 14, y);
  doc.text(`Estorno Proporcional de Comissão (${record.sellerName}): ${formatCurrencyBRL(record.commissionDeductedBRL)}`, 14, y + 6);
  doc.text(`Motivo: ${record.reason}`, 14, y + 12);

  const filename = `Troca_Devolucao_${record.returnCode}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadPurchaseOrderPdf(params: {
  businessName: string;
  po: PurchaseOrder;
}): string {
  const { businessName, po } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    `Pedido de Compra ${po.poCode}`,
    `Fornecedor: ${po.supplierName} · Status: ${po.status.toUpperCase()}`,
    businessName
  );

  autoTable(doc, {
    startY: y,
    head: [['SKU', 'Peça', 'Tam / Cor', 'Pedido', 'Recebido', 'Custo Unit.', 'Subtotal']],
    body: po.lines.map((l) => [
      l.sku,
      l.productName,
      `${l.size || '-'} · ${l.color || '-'}`,
      String(l.orderedQty),
      String(l.receivedQty),
      formatCurrencyBRL(l.unitCostBRL),
      formatCurrencyBRL(l.orderedQty * l.unitCostBRL),
    ]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(9.5);
  doc.text(`Subtotal Mercadorias: ${formatCurrencyBRL(po.subtotalCostBRL)}`, 14, y);
  doc.text(`Frete + Extras Rateados: ${formatCurrencyBRL(po.freightCostBRL + po.extraCostsBRL)}`, 14, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total do Pedido de Compra: ${formatCurrencyBRL(po.totalCostBRL)}`, 14, y + 12);

  const filename = `Pedido_Compra_${po.poCode}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadCashShiftClosingPdf(params: {
  businessName: string;
  shift: CashRegisterShift;
}): string {
  const { businessName, shift } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    `Fechamento de Caixa ${shift.shiftCode}`,
    `Operadora: ${shift.operatorName} · Abertura: ${shift.openedAt.slice(0, 16).replace('T', ' ')}`,
    businessName
  );

  autoTable(doc, {
    startY: y,
    head: [['Canal de Recebimento', 'Esperado Sistema', 'Contado Balcão', 'Diferença']],
    body: [
      [
        'Dinheiro (inclui Troco Inicial e Sangrias)',
        formatCurrencyBRL(shift.expectedCashBRL),
        formatCurrencyBRL(shift.countedCashBRL),
        formatCurrencyBRL(shift.countedCashBRL - shift.expectedCashBRL),
      ],
      [
        'Pix Loja',
        formatCurrencyBRL(shift.expectedPixBRL),
        formatCurrencyBRL(shift.countedPixBRL),
        formatCurrencyBRL(shift.countedPixBRL - shift.expectedPixBRL),
      ],
      [
        'Cartão de Débito',
        formatCurrencyBRL(shift.expectedDebitBRL),
        formatCurrencyBRL(shift.countedDebitBRL),
        formatCurrencyBRL(shift.countedDebitBRL - shift.expectedDebitBRL),
      ],
      [
        'Cartão de Crédito',
        formatCurrencyBRL(shift.expectedCreditBRL),
        formatCurrencyBRL(shift.countedCreditBRL),
        formatCurrencyBRL(shift.countedCreditBRL - shift.expectedCreditBRL),
      ],
    ],
    headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    margin: { left: 14, right: 14 },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Sangrias & Suprimentos (${shift.movements.length} movimentos)`, 14, y);
  autoTable(doc, {
    startY: y + 4,
    head: [['Data/Hora', 'Tipo', 'Valor', 'Motivo', 'Operadora']],
    body: shift.movements.length
      ? shift.movements.map((m) => [
          m.occurredAt.slice(0, 16).replace('T', ' '),
          m.type.toUpperCase(),
          formatCurrencyBRL(m.amountBRL),
          m.reason,
          m.operatorName,
        ])
      : [['Sem sangrias ou suprimentos neste turno', '-', '-', '-', '-']],
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8, cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Fechamento_Caixa_${shift.shiftCode}_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadBackupRestoreReportPdf(params: {
  businessName: string;
  operatorEmail: string;
  report: BackupRestoreReport;
}): string {
  const { businessName, operatorEmail, report } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = applyBoutiquePdfHeader(
    doc,
    'Relatório Oficial de Restauração de Backup',
    `Modo: ${report.mode.toUpperCase()} · Operador: ${operatorEmail}`,
    businessName
  );

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Checksum SHA-256 verificado: ${report.checksumSha256}`, 14, y);
  doc.text(`Snapshot automático de Rollback: ${report.rollbackSnapshotId}`, 14, y + 5.5);
  y += 12;

  autoTable(doc, {
    startY: y,
    head: [['Coleção Restaurada', 'Registros Antes', 'Registros Após Restauração']],
    body: report.collectionsSummary.map((c) => [c.label, String(c.before), String(c.after)]),
    headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    margin: { left: 14, right: 14 },
  });

  const filename = `Relatorio_Restauracao_Backup_${todayISO()}.pdf`;
  doc.save(filename);
  return filename;
}

