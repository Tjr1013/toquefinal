import * as XLSX from '@e965/xlsx';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  CostType,
  ExcelColumnMapping,
  ExcelImportMode,
  FinancialAccount,
  FinancialTransaction,
  InstallmentComputed,
  InstallmentStatus,
  ParsedAppointmentPreview,
  ParsedClientPreview,
  ParsedNotePreview,
  ParsedProductPreview,
  ParsedSellerPreview,
  ParsedTransactionPreview,
  PromissoryNote,
  SellerStaffRole,
  TransactionType,
} from '../types/finance';
import { addMonthsISO, diffDays, formatDateBR, todayISO } from './financeEngine';

export interface LoadedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[]; detectedHeaderRowIndex?: number }>;
}

export interface SpreadsheetValidationIssue {
  rowNumber: number;
  reason: string;
  rawSummary: string;
}

function detectCsvDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 8).join('\n');
  const count = (ch: string) => (sample.match(new RegExp(`\\${ch}`, 'g')) || []).length;
  const semis = count(';');
  const commas = count(',');
  const tabs = count('\t');
  if (tabs >= semis && tabs >= commas && tabs > 2) return '\t';
  if (semis >= commas && semis > 0) return ';';
  return ',';
}

function parseSheetWithSmartHeaders(ws: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, unknown>[];
  detectedHeaderRowIndex: number;
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    raw: true,
  });
  let headerRowIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(8, matrix.length);
  for (let i = 0; i < maxScan; i += 1) {
    const row = matrix[i] ?? [];
    const nonEmptyCells = row.filter((cell) => String(cell ?? '').trim().length > 0);
    const textCells = nonEmptyCells.filter((cell) => isNaN(Number(String(cell).replace(',', '.'))));
    const score = nonEmptyCells.length * 2 + textCells.length;
    if (nonEmptyCells.length >= 2 && score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const rawHeaderRow = matrix[headerRowIdx] ?? [];
  const usedHeaders = new Set<string>();
  const headers: string[] = rawHeaderRow.map((cell, idx) => {
    const base = String(cell ?? '').trim() || `Coluna_${idx + 1}`;
    let candidate = base;
    let suffix = 2;
    while (usedHeaders.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    usedHeaders.add(candidate);
    return candidate;
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r] ?? [];
    const hasAnyValue = rawRow.some((cell) => String(cell ?? '').trim().length > 0);
    if (!hasAnyValue) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = rawRow[cIdx] ?? '';
    });
    rows.push(obj);
  }

  return {
    headers: headers.filter((h) => !h.startsWith('Coluna_') || rows.some((r) => String(r[h] ?? '').trim())),
    rows,
    detectedHeaderRowIndex: headerRowIdx,
  };
}

export async function readSpreadsheetFile(file: File): Promise<LoadedWorkbook> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
    // Handle common Brazilian Windows-1252 CSV encoding fallback when replacement chars appear
    if (text.includes('\uFFFD')) {
      try {
        text = new TextDecoder('windows-1252').decode(buffer);
      } catch {
        // Keep utf-8 fallback
      }
    }
    const delimiter = detectCsvDelimiter(text);
    workbook = XLSX.read(text, {
      type: 'string',
      FS: delimiter,
      raw: true,
      cellDates: true,
    });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  }

  const sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[]; detectedHeaderRowIndex?: number }> = {};

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    sheets[sheetName] = parseSheetWithSmartHeaders(ws);
  }

  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames,
    sheets,
  };
}

export function detectImportModeFromSheet(sheetName: string, headers: string[]): ExcelImportMode {
  const normSheet = normalizeHeader(sheetName);
  const normHeaders = headers.map(normalizeHeader);
  const hasAny = (keys: string[]) => keys.some((k) => normHeaders.some((h) => h.includes(k)));

  if (normSheet.includes('produt') || normSheet.includes('catalog') || normSheet.includes('estoqu') || normSheet.includes('peca')) {
    return 'products';
  }
  if (normSheet.includes('client') || normSheet.includes('ficha')) {
    return 'clients';
  }
  if (normSheet.includes('vendedor') || normSheet.includes('equipe')) {
    return 'sellers';
  }
  if (normSheet.includes('conta') || normSheet.includes('dre') || normSheet.includes('despes') || normSheet.includes('fluxo')) {
    return 'transactions';
  }
  if (normSheet.includes('parcela')) {
    return 'installments_detailed';
  }
  if (normSheet.includes('promissor') || normSheet.includes('nota')) {
    return 'notes_summary';
  }

  if (hasAny(['sku', 'ean', 'barcode', 'gtin', 'precovenda', 'estoque', 'manequim']) && hasAny(['peca', 'produto', 'tamanho'])) {
    return 'products';
  }
  if (hasAny(['comissao', 'metamensal']) && hasAny(['vendedora', 'cargo'])) {
    return 'sellers';
  }
  if (hasAny(['despesa', 'receita', 'tipocusto', 'centrodecusto'])) {
    return 'transactions';
  }
  if (hasAny(['cpf', 'cnpj', 'endereco', 'manequim']) && !hasAny(['parcela', 'vencimento'])) {
    return 'clients';
  }
  if (hasAny(['numparcela', 'nparcela'])) {
    return 'installments_detailed';
  }
  return 'notes_summary';
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function autoDetectMapping(headers: string[]): ExcelColumnMapping {
  const findMatch = (candidates: string[]): string => {
    for (const cand of candidates) {
      const exact = headers.find((h) => normalizeHeader(h) === cand);
      if (exact) return exact;
    }
    for (const cand of candidates) {
      const partial = headers.find((h) => normalizeHeader(h).includes(cand));
      if (partial) return partial;
    }
    return '';
  };

  return {
    clientName: findMatch(['nomedocliente', 'cliente', 'nome', 'sacado', 'devedor', 'comprador', 'client']),
    clientDocument: findMatch(['cpfcnpj', 'cpf', 'cnpj', 'documento', 'doc']),
    clientPhone: findMatch(['telefone', 'celular', 'whatsapp', 'fone', 'contato']),
    openingDate: findMatch(['datadeabertura', 'dataabertura', 'abertura', 'emissao', 'dataemissao', 'data']),
    firstDueDate: findMatch(['datadepagamento', 'datapagamento', 'vencimento', 'datavencimento', 'primeirovencimento', 'due']),
    amount: findMatch(['valor', 'valortotal', 'valorparcela', 'montante', 'total', 'quantia', 'limite']),
    paidAmount: findMatch(['valorpago', 'pago', 'recebido']),
    installmentsCount: findMatch(['quantidadedeparcelas', 'qtdparcelas', 'parcelas', 'numeroparcelas', 'qtd']),
    installmentNumber: findMatch(['parcela', 'numparcela', 'numerodaparcela', 'nparcela']),
    paidDate: findMatch(['dataquitacao', 'datapagamentoefetivo', 'pagamentoefetivo', 'quitacao']),
    status: findMatch(['status', 'situacao', 'estado', 'pago']),
    interestRateMonthly: findMatch(['juros', 'taxajuros', 'jurosmensal']),
    notes: findMatch(['observacoes', 'observacao', 'obs', 'notas', 'historico']),
    txType: findMatch(['tipo', 'natureza', 'movimento']),
    txCostType: findMatch(['tipocusto', 'custo', 'classificacao']),
    txCategory: findMatch(['categoria', 'plano', 'centrodecusto']),
    txDescription: findMatch(['descricao', 'historico', 'lancamento', 'titulo']),
    prodSku: findMatch(['sku', 'codigo', 'cod', 'referencia', 'ref']),
    prodBarcode: findMatch(['codigobarras', 'codigodebarras', 'ean', 'ean13', 'barcode', 'gtin', 'barras']),
    prodName: findMatch(['peca', 'produto', 'nome', 'item', 'roupa', 'descricao']),
    prodBrand: findMatch(['marca', 'grife', 'brand']),
    prodCollection: findMatch(['colecao', 'linha', 'collection']),
    prodSeason: findMatch(['estacao', 'temporada', 'season']),
    prodCategory: findMatch(['categoria', 'departamento', 'grupo']),
    prodSize: findMatch(['tamanho', 'tam', 'grade']),
    prodColor: findMatch(['cor', 'tonalidade']),
    prodSupplier: findMatch(['fornecedor', 'fabricante', 'confeccao', 'marca']),
    prodCostPrice: findMatch(['custo', 'precocusto', 'valorcusto', 'cmv']),
    prodSalePrice: findMatch(['precovenda', 'venda', 'preco', 'valorvenda', 'valor']),
    prodStockQty: findMatch(['estoque', 'qtd', 'quantidade', 'saldo']),
    prodMinStockQty: findMatch(['estoqueminimo', 'minimo', 'minstock']),
    clientEmail: findMatch(['email', 'correio']),
    clientSize: findMatch(['manequim', 'tamanho', 'tam', 'numeracao']),
    clientStyle: findMatch(['estilo', 'preferencia', 'perfil']),
    clientAddress: findMatch(['endereco', 'logradouro', 'bairro', 'cidade']),
    sellerName: findMatch(['vendedora', 'vendedor', 'consultora', 'atendente', 'responsavel']),
    roomLabel: findMatch(['canal', 'ponto', 'local', 'caixa', 'atendimento', 'balcao', 'setor']),
    startTime: findMatch(['horario', 'hora', 'inicio']),
    serviceType: findMatch(['servico', 'atendimento', 'tipoatendimento']),
    commissionPercent: findMatch(['comissao', 'percentualcomissao', 'taxa']),
  };
}

export function parseBRLNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  let str = String(raw).trim();
  if (!str) return 0;
  const isParenNegative = str.startsWith('(') && str.endsWith(')');
  str = str.replace(/[R$\s()]/g, '');
  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  const num = Number(str);
  if (!Number.isFinite(num)) return 0;
  return isParenNegative ? -Math.abs(num) : num;
}

export function parseFlexibleDate(raw: unknown): string {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (brMatch) {
    const d = brMatch[1].padStart(2, '0');
    const m = brMatch[2].padStart(2, '0');
    const yRaw = brMatch[3];
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m}-${d}`;
  }
  const fallback = new Date(str);
  if (!isNaN(fallback.getTime())) {
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}-${String(fallback.getDate()).padStart(2, '0')}`;
  }
  return '';
}

function parseInstallmentFraction(raw: unknown): { current: number; total: number } | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const match = s.match(/^(\d+)\s*[\/\\]\s*(\d+)$/);
  if (match) {
    return { current: Number(match[1]), total: Number(match[2]) };
  }
  const n = Math.round(parseBRLNumber(raw));
  if (n >= 1 && n <= 120) return { current: n, total: n };
  return null;
}

function interpretPaidStatus(
  rawStatus: unknown,
  paidDate: string,
  paidAmount: number,
  totalAmount: number
): InstallmentStatus {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (s.includes('pago') || s.includes('quitad') || s.includes('liquidad') || s === 'sim' || s === 'ok' || s === 'paid') {
    return 'pago';
  }
  if (s.includes('parcial')) return 'parcial';
  if (paidDate && paidAmount >= totalAmount * 0.99) return 'pago';
  if (paidAmount > 0 && paidAmount < totalAmount) return 'parcial';
  return 'pendente';
}

export function buildImportPreviewNotes(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping,
  mode: 'notes_summary' | 'installments_detailed',
  defaultInterestRate = 2.0
): ParsedNotePreview[] {
  const today = todayISO();

  if (mode === 'notes_summary') {
    const previews: ParsedNotePreview[] = [];
    rows.forEach((row, idx) => {
      const clientName = String(row[mapping.clientName] ?? '').trim();
      const amount = parseBRLNumber(row[mapping.amount]);
      if (!clientName || amount <= 0) return;

      const warnings: string[] = [];
      let openingDate = parseFlexibleDate(row[mapping.openingDate]);
      if (!openingDate) {
        openingDate = today;
        warnings.push('Data de abertura ausente; assumida data atual.');
      }

      let firstDueDate = parseFlexibleDate(row[mapping.firstDueDate]);
      if (!firstDueDate) {
        firstDueDate = addMonthsISO(openingDate, 1);
        warnings.push('Data da 1ª parcela ausente; assumido +30 dias da abertura.');
      }

      const rawCount = Math.round(parseBRLNumber(row[mapping.installmentsCount]));
      const installmentsCount = rawCount >= 1 && rawCount <= 120 ? rawCount : 1;
      const interestRate = mapping.interestRateMonthly
        ? Math.max(0, parseBRLNumber(row[mapping.interestRateMonthly]))
        : defaultInterestRate;

      const perInstallment = Number((amount / installmentsCount).toFixed(2));
      const paidDateRaw = mapping.paidDate ? parseFlexibleDate(row[mapping.paidDate]) : '';
      const rawPaidAmt = mapping.paidAmount ? parseBRLNumber(row[mapping.paidAmount]) : 0;
      const globalStatus = interpretPaidStatus(row[mapping.status], paidDateRaw, rawPaidAmt, amount);

      const installments: ParsedNotePreview['installments'] = [];
      let maxOverdueDays = 0;
      let hasAlert30to45 = false;

      for (let i = 1; i <= installmentsCount; i++) {
        const instAmt =
          i === installmentsCount
            ? Number((amount - perInstallment * (installmentsCount - 1)).toFixed(2))
            : perInstallment;
        const dueDate = addMonthsISO(firstDueDate, i - 1);
        const status: InstallmentStatus = globalStatus === 'pago' ? 'pago' : 'pendente';
        const paidAmount = status === 'pago' ? instAmt : 0;
        const paidDate = status === 'pago' ? paidDateRaw || dueDate : '';

        if (status !== 'pago') {
          const delay = Math.max(0, diffDays(dueDate, today));
          if (delay > maxOverdueDays) maxOverdueDays = delay;
          if (delay >= 30 && delay <= 45) hasAlert30to45 = true;
        }

        installments.push({
          installmentNumber: i,
          totalInstallments: installmentsCount,
          amount: instAmt,
          paidAmount,
          dueDate,
          paidDate,
          status,
          notes: '',
        });
      }

      previews.push({
        tempId: `note_row_${idx}`,
        clientName: clientName.slice(0, 140),
        clientDocument: String(row[mapping.clientDocument] ?? '').trim().slice(0, 30),
        clientPhone: String(row[mapping.clientPhone] ?? '').trim().slice(0, 30),
        openingDate,
        firstDueDate,
        totalAmount: Number(amount.toFixed(2)),
        installmentsCount,
        interestRateMonthly: interestRate,
        sellerName: String(row[mapping.sellerName] ?? '').trim().slice(0, 120),
        notes: String(row[mapping.notes] ?? '').trim().slice(0, 500),
        installments,
        hasAlert30to45,
        maxOverdueDays,
        warnings,
      });
    });
    return previews;
  }

  const groups = new Map<string, ParsedNotePreview>();
  rows.forEach((row, idx) => {
    const clientName = String(row[mapping.clientName] ?? '').trim();
    const amount = parseBRLNumber(row[mapping.amount]);
    if (!clientName || amount <= 0) return;

    const openingDate = parseFlexibleDate(row[mapping.openingDate]) || today;
    const dueDate = parseFlexibleDate(row[mapping.firstDueDate]) || addMonthsISO(openingDate, 1);
    const paidDateRaw = mapping.paidDate ? parseFlexibleDate(row[mapping.paidDate]) : '';
    const paidAmountRaw = mapping.paidAmount ? parseBRLNumber(row[mapping.paidAmount]) : 0;
    const status = interpretPaidStatus(row[mapping.status], paidDateRaw, paidAmountRaw, amount);
    const paidAmount = status === 'pago' ? amount : Math.min(amount, Math.max(0, paidAmountRaw));
    const paidDate = status === 'pago' ? paidDateRaw || dueDate : '';

    const frac = parseInstallmentFraction(row[mapping.installmentNumber] ?? row[mapping.installmentsCount]);
    const groupKey = `${clientName.toLowerCase()}__${openingDate}`;

    let group = groups.get(groupKey);
    if (!group) {
      group = {
        tempId: `note_grp_${idx}`,
        clientName: clientName.slice(0, 140),
        clientDocument: String(row[mapping.clientDocument] ?? '').trim().slice(0, 30),
        clientPhone: String(row[mapping.clientPhone] ?? '').trim().slice(0, 30),
        openingDate,
        firstDueDate: dueDate,
        totalAmount: 0,
        installmentsCount: 0,
        interestRateMonthly: mapping.interestRateMonthly
          ? Math.max(0, parseBRLNumber(row[mapping.interestRateMonthly]))
          : defaultInterestRate,
        sellerName: String(row[mapping.sellerName] ?? '').trim().slice(0, 120),
        notes: String(row[mapping.notes] ?? '').trim().slice(0, 500),
        installments: [],
        hasAlert30to45: false,
        maxOverdueDays: 0,
        warnings: [],
      };
      groups.set(groupKey, group);
    }

    const instNumber = frac ? frac.current : group.installments.length + 1;
    group.installments.push({
      installmentNumber: instNumber,
      totalInstallments: frac ? frac.total : group.installments.length + 1,
      amount: Number(amount.toFixed(2)),
      paidAmount: Number(paidAmount.toFixed(2)),
      dueDate,
      paidDate,
      status,
      notes: String(row[mapping.notes] ?? '').trim().slice(0, 500),
    });

    if (dueDate < group.firstDueDate) group.firstDueDate = dueDate;
    group.totalAmount = Number((group.totalAmount + amount).toFixed(2));
    if (status !== 'pago') {
      const delay = Math.max(0, diffDays(dueDate, today));
      if (delay > group.maxOverdueDays) group.maxOverdueDays = delay;
      if (delay >= 30 && delay <= 45) group.hasAlert30to45 = true;
    }
  });

  return Array.from(groups.values()).map((g) => {
    g.installments.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.installmentNumber - b.installmentNumber);
    const total = g.installments.length;
    g.installmentsCount = total;
    g.installments = g.installments.map((inst, i) => ({
      ...inst,
      installmentNumber: i + 1,
      totalInstallments: total,
    }));
    return g;
  });
}

export function buildImportPreviewTransactions(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping
): ParsedTransactionPreview[] {
  const today = todayISO();
  const list: ParsedTransactionPreview[] = [];

  rows.forEach((row, idx) => {
    const rawAmount = parseBRLNumber(row[mapping.amount]);
    if (rawAmount === 0) return;

    const rawDesc = String(row[mapping.txDescription] ?? '').trim();
    const rawCounterparty = String(row[mapping.clientName] ?? '').trim();
    const description = rawDesc || rawCounterparty || `Lançamento #${idx + 1}`;
    const rawType = String(row[mapping.txType] ?? '').toLowerCase();
    let type: TransactionType = rawAmount < 0 ? 'despesa' : 'receita';
    if (rawType.includes('desp') || rawType.includes('pag') || rawType.includes('said')) {
      type = 'despesa';
    } else if (rawType.includes('rec') || rawType.includes('entrad')) {
      type = 'receita';
    }

    const rawCost = String(row[mapping.txCostType] ?? '').toLowerCase();
    let costType: CostType = 'variavel';
    if (rawCost.includes('fix')) costType = 'fixo';
    else if (rawCost.includes('fin')) costType = 'financeiro';

    const dueDate = parseFlexibleDate(row[mapping.firstDueDate] || row[mapping.openingDate]) || today;
    const paidDate = parseFlexibleDate(row[mapping.paidDate]);
    const rawStatus = String(row[mapping.status] ?? '').toLowerCase();
    const isPaid =
      rawStatus.includes('pago') ||
      rawStatus.includes('quitad') ||
      rawStatus.includes('sim') ||
      Boolean(paidDate);

    list.push({
      tempId: `tx_row_${idx}`,
      type,
      costType,
      category: (String(row[mapping.txCategory] ?? '').trim() || (type === 'receita' ? 'Recebimentos' : 'Operacional')).slice(0, 120),
      description: description.slice(0, 500),
      counterparty: String(row[mapping.clientName] ?? '').trim().slice(0, 140),
      sellerName: String(row[mapping.sellerName] ?? '').trim().slice(0, 120),
      amount: Number(Math.abs(rawAmount).toFixed(2)),
      dueDate,
      paidDate: isPaid ? paidDate || dueDate : '',
      status: isPaid ? 'pago' : 'pendente',
      warnings: [],
    });
  });

  return list;
}

export function buildImportPreviewProducts(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping
): ParsedProductPreview[] {
  const list: ParsedProductPreview[] = [];

  rows.forEach((row, idx) => {
    const rawName = String(row[mapping.prodName] ?? '').trim();
    const fallbackName = String(row[mapping.clientName] ?? '').trim();
    const name = rawName || fallbackName;
    if (!name) return;

    const costPrice = Math.max(0, parseBRLNumber(row[mapping.prodCostPrice]));
    const rawSalePrimary = parseBRLNumber(row[mapping.prodSalePrice]);
    const rawSaleFallback = parseBRLNumber(row[mapping.amount]);
    const rawSale = rawSalePrimary > 0 ? rawSalePrimary : rawSaleFallback;
    const salePrice = rawSale > 0 ? rawSale : Number((costPrice * 2.2).toFixed(2)) || 1;
    const stockQty = Math.max(0, Math.round(parseBRLNumber(row[mapping.prodStockQty])));
    const rawMin = mapping.prodMinStockQty ? Math.round(parseBRLNumber(row[mapping.prodMinStockQty])) : 2;
    const minStockQty = Math.max(0, rawMin > 0 ? rawMin : 2);
    const sku = String(row[mapping.prodSku] ?? '').trim().slice(0, 40) || `TF-${String(idx + 1).padStart(3, '0')}`;
    const rawBarcode = String(row[mapping.prodBarcode] ?? '').trim().slice(0, 64);
    const brand = String(row[mapping.prodBrand] ?? '').trim().slice(0, 80);
    const supplier = String(row[mapping.prodSupplier] ?? '').trim().slice(0, 120) || brand || 'Fornecedor Geral';

    list.push({
      tempId: `prod_row_${idx}`,
      sku,
      barcode: rawBarcode || `7898600${String(100000 + idx).slice(-6)}`,
      name: name.slice(0, 140),
      brand: brand || supplier,
      collection: String(row[mapping.prodCollection] ?? '').trim().slice(0, 80) || 'Essencial',
      season: String(row[mapping.prodSeason] ?? '').trim().slice(0, 60) || 'Atemporal',
      category: String(row[mapping.prodCategory] ?? '').trim().slice(0, 120) || 'Vestuário',
      size: (String(row[mapping.prodSize] ?? '').trim() || 'Único').slice(0, 20),
      color: String(row[mapping.prodColor] ?? '').trim().slice(0, 40),
      supplier,
      costPrice: Number(costPrice.toFixed(2)),
      salePrice: Number(salePrice.toFixed(2)),
      stockQty,
      minStockQty,
    });
  });

  return list;
}

export function validateSpreadsheetRows(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping,
  mode: ExcelImportMode
): SpreadsheetValidationIssue[] {
  const issues: SpreadsheetValidationIssue[] = [];
  rows.forEach((row, idx) => {
    const rowNumber = idx + 2;
    const summary = Object.values(row)
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' · ')
      .slice(0, 90);

    if (mode === 'notes_summary' || mode === 'installments_detailed') {
      const name = String(row[mapping.clientName] ?? '').trim();
      const amount = parseBRLNumber(row[mapping.amount]);
      if (!name) issues.push({ rowNumber, reason: 'Nome do cliente vazio', rawSummary: summary || '(linha vazia)' });
      else if (amount <= 0) issues.push({ rowNumber, reason: 'Valor da nota zerado ou inválido', rawSummary: summary });
    } else if (mode === 'products') {
      const name = String(row[mapping.prodName] ?? '').trim() || String(row[mapping.clientName] ?? '').trim();
      if (!name) issues.push({ rowNumber, reason: 'Nome da peça/produto vazio', rawSummary: summary || '(linha vazia)' });
    } else if (mode === 'clients') {
      const name = String(row[mapping.clientName] ?? '').trim();
      if (!name) issues.push({ rowNumber, reason: 'Nome do cliente vazio', rawSummary: summary || '(linha vazia)' });
    } else if (mode === 'transactions') {
      const amt = parseBRLNumber(row[mapping.amount]);
      if (amt === 0) issues.push({ rowNumber, reason: 'Valor do lançamento zerado ou inválido', rawSummary: summary || '(linha vazia)' });
    } else if (mode === 'sellers') {
      const name = String(row[mapping.sellerName] ?? '').trim() || String(row[mapping.clientName] ?? '').trim();
      if (!name) issues.push({ rowNumber, reason: 'Nome da vendedora vazio', rawSummary: summary || '(linha vazia)' });
    }
  });
  return issues;
}

export function buildImportPreviewClients(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping
): ParsedClientPreview[] {
  const list: ParsedClientPreview[] = [];

  rows.forEach((row, idx) => {
    const name = String(row[mapping.clientName] ?? '').trim();
    if (!name) return;

    const creditLimit = Math.max(0, parseBRLNumber(row[mapping.amount]));

    list.push({
      tempId: `client_row_${idx}`,
      recordCode: String(row[mapping.prodSku] ?? '').trim().slice(0, 40) || `TF-CLI-${String(idx + 1).padStart(3, '0')}`,
      name: name.slice(0, 140),
      cpfCnpj: String(row[mapping.clientDocument] ?? '').trim().slice(0, 30),
      whatsapp: String(row[mapping.clientPhone] ?? '').trim().slice(0, 30),
      email: String(row[mapping.clientEmail] ?? '').trim().slice(0, 200),
      preferredSize: String(row[mapping.clientSize] ?? '').trim().slice(0, 40) || 'M / 38',
      preferredStyle: String(row[mapping.clientStyle] ?? '').trim().slice(0, 140),
      address: String(row[mapping.clientAddress] ?? '').trim().slice(0, 240),
      creditLimit: Number((creditLimit || 2000).toFixed(2)),
      notes: String(row[mapping.notes] ?? '').trim().slice(0, 500),
    });
  });

  return list;
}

export function buildImportPreviewAppointments(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping
): ParsedAppointmentPreview[] {
  const today = todayISO();
  const list: ParsedAppointmentPreview[] = [];

  rows.forEach((row, idx) => {
    const clientName = String(row[mapping.clientName] ?? '').trim();
    if (!clientName) return;

    const rawTime = String(row[mapping.startTime] ?? '').trim();
    const startTime = /^\d{1,2}:\d{2}/.test(rawTime)
      ? rawTime.slice(0, 5).padStart(5, '0')
      : '14:00';
    const date = parseFlexibleDate(row[mapping.openingDate] || row[mapping.firstDueDate]) || today;

    list.push({
      tempId: `apt_row_${idx}`,
      clientName: clientName.slice(0, 140),
      clientWhatsapp: String(row[mapping.clientPhone] ?? '').trim().slice(0, 30),
      sellerName: String(row[mapping.sellerName] ?? '').trim().slice(0, 120) || 'Amanda Ribeiro',
      roomLabel: String(row[mapping.roomLabel] ?? '').trim().slice(0, 60) || 'Balcão Principal',
      serviceType: String(row[mapping.serviceType] ?? row[mapping.txDescription] ?? '').trim().slice(0, 140) || 'Consultoria & Prova de Look',
      date,
      startTime,
      durationMinutes: 45,
      estimatedValue: Math.max(0, Number(parseBRLNumber(row[mapping.amount]).toFixed(2))),
      notes: String(row[mapping.notes] ?? '').trim().slice(0, 500),
    });
  });

  return list;
}

export function buildImportPreviewSellers(
  rows: Record<string, unknown>[],
  mapping: ExcelColumnMapping
): ParsedSellerPreview[] {
  const list: ParsedSellerPreview[] = [];

  rows.forEach((row, idx) => {
    const name = String(row[mapping.sellerName] ?? row[mapping.clientName] ?? '').trim();
    if (!name) return;

    const rawRole = String(row[mapping.txType] ?? row[mapping.status] ?? '').toLowerCase();
    let role: SellerStaffRole = 'vendedora';
    if (rawRole.includes('dono') || rawRole.includes('gestor')) role = 'dono_gestor';
    else if (rawRole.includes('gerent')) role = 'gerente';

    const commissionPercent = Math.max(0, Math.min(100, parseBRLNumber(row[mapping.commissionPercent]) || 5));
    const monthlyGoal = Math.max(0, parseBRLNumber(row[mapping.amount]) || 15000);

    list.push({
      tempId: `seller_row_${idx}`,
      name: name.slice(0, 120),
      role,
      commissionPercent: Number(commissionPercent.toFixed(1)),
      monthlyGoal: Number(monthlyGoal.toFixed(2)),
      roomAssigned: String(row[mapping.roomLabel] ?? '').trim().slice(0, 60) || 'Boutique',
      whatsapp: String(row[mapping.clientPhone] ?? '').trim().slice(0, 30),
    });
  });

  return list;
}

export function exportPortfolioToExcel(notes: PromissoryNote[], installments: InstallmentComputed[]): void {
  const wb = XLSX.utils.book_new();

  const notesRows = notes.map((n) => ({
    'Nome do Cliente': n.clientName,
    'CPF/CNPJ': n.clientDocument,
    Telefone: n.clientPhone,
    'Data de Abertura': formatDateBR(n.openingDate),
    '1º Vencimento': formatDateBR(n.firstDueDate),
    'Valor Total (R$)': n.totalAmount,
    'Qtd Parcelas': n.installmentsCount,
    'Juros Mensal (%)': n.interestRateMonthly,
    Status: n.status.toUpperCase(),
    Origem: n.source.toUpperCase(),
    Observações: n.notes,
  }));

  const instRows = installments.map((i) => ({
    'Nome do Cliente': i.clientName,
    'Data de Abertura': formatDateBR(i.openingDate),
    Parcela: `${i.installmentNumber}/${i.totalInstallments}`,
    'Valor Parcela (R$)': i.amount,
    'Valor Pago (R$)': i.paidAmount,
    'Saldo em Aberto (R$)': i.remainingAmount,
    'Data de Vencimento': formatDateBR(i.dueDate),
    'Data de Pagamento': i.paidDate ? formatDateBR(i.paidDate) : 'Em aberto',
    'Dias de Atraso': i.daysOverdue,
    'Faixa / Alerta':
      i.agingBucket === 'alerta_30_45'
        ? 'ALERTA 30-45 DIAS'
        : i.agingBucket === 'critico_45_plus'
          ? 'CRÍTICO >45 DIAS'
          : i.agingBucket === 'atraso_1_29'
            ? 'ATRASO 1-29 DIAS'
            : i.agingBucket === 'quitada'
              ? 'QUITADA'
              : 'A VENCER',
    'Juros Acumulados (R$)': i.accruedInterest,
    'Total Atualizado (R$)': i.updatedAmountDue,
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(notesRows), 'Notas Promissórias');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(instRows), 'Parcelas & Atrasos');

  XLSX.writeFile(wb, `Gestao_Toque_Final_Carteira_${todayISO()}.xlsx`);
}

export function exportFullBoutiqueWorkbook(params: {
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  transactions: FinancialTransaction[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
}): void {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.clients.map((c) => ({
        Ficha: c.recordCode,
        Cliente: c.name,
        'CPF/CNPJ': c.cpfCnpj,
        WhatsApp: c.whatsapp,
        Email: c.email,
        Manequim: c.preferredSize,
        Estilo: c.preferredStyle,
        Medidas: c.measurements,
        'Limite Crediário (R$)': c.creditLimit,
        Status: c.status.toUpperCase(),
      }))
    ),
    'Clientes'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.notes.map((n) => ({
        Cliente: n.clientName,
        'Data Abertura': formatDateBR(n.openingDate),
        '1º Vencimento': formatDateBR(n.firstDueDate),
        'Valor Total (R$)': n.totalAmount,
        Parcelas: n.installmentsCount,
        Status: n.status.toUpperCase(),
        Obs: n.notes,
      }))
    ),
    'Notas Promissórias'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.installments.map((i) => ({
        Cliente: i.clientName,
        Abertura: formatDateBR(i.openingDate),
        Parcela: `${i.installmentNumber}/${i.totalInstallments}`,
        Valor: i.amount,
        Pago: i.paidAmount,
        Saldo: i.remainingAmount,
        Vencimento: formatDateBR(i.dueDate),
        'Data Pagamento': i.paidDate ? formatDateBR(i.paidDate) : 'Em aberto',
        'Dias Atraso': i.daysOverdue,
        Alerta: i.agingBucket,
      }))
    ),
    'Parcelas'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.products.map((p) => ({
        Marca: p.brand || p.supplier || 'Toque Final',
        Coleção: p.collection || 'Essencial',
        Estação: p.season || 'Atemporal',
        SKU: p.sku,
        'Código de Barras': p.barcode || '',
        Peça: p.name,
        Categoria: p.category,
        Tamanho: p.size,
        Cor: p.color,
        Fornecedor: p.supplier,
        'Custo (R$)': p.costPrice,
        'Venda (R$)': p.salePrice,
        Estoque: p.stockQty,
        Mínimo: p.minStockQty,
      }))
    ),
    'Estoque Boutique'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.transactions.map((t) => ({
        Data: formatDateBR(t.paidDate || t.dueDate),
        Tipo: t.type.toUpperCase(),
        Custo: t.costType.toUpperCase(),
        Categoria: t.category,
        Descrição: t.description,
        Contraparte: t.counterparty,
        Vendedora: t.sellerName || '',
        'Valor (R$)': t.amount,
        Status: t.status.toUpperCase(),
      }))
    ),
    'Contas & DRE'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.appointments.map((a) => ({
        Data: formatDateBR(a.date),
        Horário: a.startTime,
        Cliente: a.clientName,
        Vendedora: a.sellerName,
        Canal: a.roomLabel,
        Serviço: a.serviceType,
        Status: a.status.toUpperCase(),
        'Valor Estimado (R$)': a.estimatedValue,
      }))
    ),
    'Atendimentos & Agenda'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.consignments.map((consignment) => ({
        Código: consignment.consignmentCode,
        Cliente: consignment.clientName,
        Vendedora: consignment.sellerName,
        Peças: consignment.itemsSummary,
        'Quantidade Total': consignment.totalItemsCount,
        'Quantidade Devolvida': consignment.returnedItemsCount,
        'Quantidade Convertida': consignment.convertedItemsCount,
        'Valor Total (R$)': consignment.totalValue,
        'Valor Convertido (R$)': consignment.convertedValue,
        Retirada: formatDateBR(consignment.withdrawnDate),
        'Prazo de Retorno': formatDateBR(consignment.returnDueDate),
        Status: consignment.status.toUpperCase(),
        Observações: consignment.notes,
      }))
    ),
    'Consignados'
  );

  XLSX.writeFile(wb, `Gestao_Toque_Final_Completo_${todayISO()}.xlsx`);
}

export function exportAlertsToExcel(alerts: InstallmentComputed[]): void {
  const wb = XLSX.utils.book_new();
  const rows = alerts.map((a) => ({
    'Nome do Cliente': a.clientName,
    Telefone: a.clientPhone,
    'Data de Abertura da Nota': formatDateBR(a.openingDate),
    Parcela: `${a.installmentNumber}/${a.totalInstallments}`,
    'Vencimento Original': formatDateBR(a.dueDate),
    'Dias de Atraso': a.daysOverdue,
    'Valor Original (R$)': a.remainingAmount,
    'Juros Estimados (R$)': a.accruedInterest,
    'Total Atualizado (R$)': a.updatedAmountDue,
    Prioridade: a.daysOverdue <= 45 ? 'ALERTA 30-45 DIAS' : 'CRÍTICO >45 DIAS',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Alertas 30-45 Dias');
  XLSX.writeFile(wb, `Gestao_Toque_Final_Alertas_${todayISO()}.xlsx`);
}

export function downloadExcelTemplate(): void {
  const wb = XLSX.utils.book_new();
  const sampleNotes = [
    {
      'Nome do Cliente': 'Camila Ferreira Souza',
      'CPF/CNPJ': '123.456.789-00',
      Telefone: '(11) 98765-4321',
      'Data de Abertura': '15/09/2026',
      Valor: 1890.0,
      'Quantidade de Parcelas': 4,
      'Data de Pagamento': '15/10/2026',
      'Juros Mensal (%)': 2,
      Vendedora: 'Amanda Ribeiro',
      Status: 'Pendente',
      Observações: 'Coleção Primavera - Vestido Midi + Blazer Alfaiataria',
    },
  ];
  const sampleProducts = [
    {
      Marca: 'Toque Final',
      Coleção: 'Primavera Verão',
      Estação: 'Verão',
      SKU: 'TF-VES-01',
      'Código de Barras': '7898600100011',
      Peça: 'Vestido Midi Linho Francês',
      Categoria: 'Vestidos',
      Tamanho: 'M',
      Cor: 'Off-White',
      Fornecedor: 'Ateliê Lumière',
      Custo: 185.0,
      'Preço Venda': 429.0,
      Estoque: 6,
      'Estoque Mínimo': 2,
    },
  ];
  const sampleClients = [
    {
      Código: 'TF-CLI-01',
      Cliente: 'Mariana Costa',
      'CPF/CNPJ': '111.222.333-44',
      WhatsApp: '(11) 98888-1122',
      Email: 'mariana@email.com',
      Manequim: 'M / 38',
      Estilo: 'Alfaiataria & Casual Chic',
      Endereço: 'Rua Oscar Freire, 420',
      Valor: 3500,
    },
  ];
  const sampleAppointments = [
    {
      Cliente: 'Mariana Costa',
      WhatsApp: '(11) 98888-1122',
      Data: '20/12/2026',
      Horário: '15:00',
      Vendedora: 'Beatriz Nogueira',
      Canal: 'Balcão Principal',
      Serviço: 'Consultoria de Estilo Privativa',
      Valor: 1200,
      Observações: 'Separar peças tamanho M em branco e dourado',
    },
  ];
  const sampleSellers = [
    {
      Vendedora: 'Amanda Ribeiro',
      Cargo: 'vendedora',
      'Comissão (%)': 6,
      'Meta Mensal (R$)': 18000,
      Canal: 'Boutique',
      WhatsApp: '(11) 99123-4455',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleNotes), 'Promissórias Boutique');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleProducts), 'Catálogo e Barras');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleClients), 'Clientes Boutique');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleAppointments), 'Atendimentos VIP');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleSellers), 'Equipe Vendedoras');
  XLSX.writeFile(wb, 'Modelo_Planilha_Toque_Final_Boutique.xlsx');
}
