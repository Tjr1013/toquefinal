import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  ShoppingBag,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ExcelColumnMapping,
  ExcelImportMode,
  FinancialAccount,
  ParsedAppointmentPreview,
  ParsedClientPreview,
  ParsedNotePreview,
  ParsedProductPreview,
  ParsedSellerPreview,
  ParsedTransactionPreview,
} from '../types/finance';
import {
  autoDetectMapping,
  buildImportPreviewAppointments,
  buildImportPreviewClients,
  buildImportPreviewNotes,
  buildImportPreviewProducts,
  buildImportPreviewSellers,
  buildImportPreviewTransactions,
  detectImportModeFromSheet,
  downloadExcelTemplate,
  LoadedWorkbook,
  readSpreadsheetFile,
  validateSpreadsheetRows,
} from '../lib/excelEngine';
import { formatCurrencyBRL, formatDateBR } from '../lib/financeEngine';

interface ExcelImportViewProps {
  accounts: FinancialAccount[];
  defaultInterestRate: number;
  onImportNotes: (previews: ParsedNotePreview[], accountId: string) => Promise<number>;
  onImportTransactions: (previews: ParsedTransactionPreview[], accountId: string) => Promise<number>;
  onImportProducts: (previews: ParsedProductPreview[]) => Promise<number>;
  onImportClients: (previews: ParsedClientPreview[]) => Promise<number>;
  onImportAppointments: (previews: ParsedAppointmentPreview[]) => Promise<number>;
  onImportSellers: (previews: ParsedSellerPreview[]) => Promise<number>;
  onCompleteRedirect: (mode: ExcelImportMode) => void;
}

const DESTINATION_TABS: {
  mode: ExcelImportMode;
  tabLabel: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    mode: 'notes_summary',
    tabLabel: 'Promissórias (Resumo)',
    desc: '1 linha por nota emitida',
    icon: <FileText className="w-4 h-4 text-red-400" />,
  },
  {
    mode: 'installments_detailed',
    tabLabel: 'Promissórias (Parcelas)',
    desc: 'Agrupa cliente + abertura',
    icon: <FileText className="w-4 h-4 text-amber-400" />,
  },
  {
    mode: 'clients',
    tabLabel: 'Clientes & Fichas',
    desc: 'Base e perfil de manequim',
    icon: <Users className="w-4 h-4 text-amber-400" />,
  },
  {
    mode: 'products',
    tabLabel: 'Catálogo & Barras',
    desc: 'Roupas, SKU, EAN-13 e CMV',
    icon: <ShoppingBag className="w-4 h-4 text-emerald-400" />,
  },
  {
    mode: 'transactions',
    tabLabel: 'Contas & DRE',
    desc: 'Receitas e despesas caixa',
    icon: <Landmark className="w-4 h-4 text-red-400" />,
  },
  {
    mode: 'appointments',
    tabLabel: 'Agenda / Histórico',
    desc: 'Consultorias e retornos',
    icon: <CalendarClock className="w-4 h-4 text-amber-400" />,
  },
  {
    mode: 'sellers',
    tabLabel: 'Vendedoras & Metas',
    desc: 'Equipe, comissões e metas',
    icon: <UserCheck className="w-4 h-4 text-emerald-400" />,
  },
];

export const ExcelImportView: React.FC<ExcelImportViewProps> = ({
  accounts,
  defaultInterestRate,
  onImportNotes,
  onImportTransactions,
  onImportProducts,
  onImportClients,
  onImportAppointments,
  onImportSellers,
  onCompleteRedirect,
}) => {
  const [workbook, setWorkbook] = useState<LoadedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [mode, setMode] = useState<ExcelImportMode>('notes_summary');
  const [mapping, setMapping] = useState<ExcelColumnMapping | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<string>(accounts[0]?.id ?? '');
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSheetData = workbook && selectedSheet ? workbook.sheets[selectedSheet] : null;
  const headers = activeSheetData?.headers ?? [];
  const rows = activeSheetData?.rows ?? [];

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setResultMsg(null);
    try {
      const loaded = await readSpreadsheetFile(file);
      const firstSheet = loaded.sheetNames[0] ?? '';
      setWorkbook(loaded);
      setSelectedSheet(firstSheet);
      if (firstSheet && loaded.sheets[firstSheet]) {
        const sheet = loaded.sheets[firstSheet];
        const detectedMode = detectImportModeFromSheet(firstSheet, sheet.headers);
        setMode(detectedMode);
        setMapping(autoDetectMapping(sheet.headers));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Não foi possível ler a planilha: ${err.message}`
          : 'Erro ao ler o arquivo Excel.'
      );
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setSelectedSheet(sheetName);
    if (workbook?.sheets[sheetName]) {
      const sheet = workbook.sheets[sheetName];
      setMode(detectImportModeFromSheet(sheetName, sheet.headers));
      setMapping(autoDetectMapping(sheet.headers));
    }
  };

  const notePreviews = useMemo(() => {
    if (!mapping || (mode !== 'notes_summary' && mode !== 'installments_detailed') || rows.length === 0) return [];
    return buildImportPreviewNotes(rows, mapping, mode, defaultInterestRate);
  }, [rows, mapping, mode, defaultInterestRate]);

  const txPreviews = useMemo(() => {
    if (!mapping || mode !== 'transactions' || rows.length === 0) return [];
    return buildImportPreviewTransactions(rows, mapping);
  }, [rows, mapping, mode]);

  const productPreviews = useMemo(() => {
    if (!mapping || mode !== 'products' || rows.length === 0) return [];
    return buildImportPreviewProducts(rows, mapping);
  }, [rows, mapping, mode]);

  const clientPreviews = useMemo(() => {
    if (!mapping || mode !== 'clients' || rows.length === 0) return [];
    return buildImportPreviewClients(rows, mapping);
  }, [rows, mapping, mode]);

  const appointmentPreviews = useMemo(() => {
    if (!mapping || mode !== 'appointments' || rows.length === 0) return [];
    return buildImportPreviewAppointments(rows, mapping);
  }, [rows, mapping, mode]);

  const sellerPreviews = useMemo(() => {
    if (!mapping || mode !== 'sellers' || rows.length === 0) return [];
    return buildImportPreviewSellers(rows, mapping);
  }, [rows, mapping, mode]);

  const totalPreviewAmount = useMemo(() => {
    if (mode === 'transactions') return txPreviews.reduce((s, t) => s + t.amount, 0);
    if (mode === 'products') return productPreviews.reduce((s, p) => s + p.salePrice * p.stockQty, 0);
    if (mode === 'clients') return clientPreviews.reduce((s, c) => s + c.creditLimit, 0);
    if (mode === 'appointments') return appointmentPreviews.reduce((s, a) => s + a.estimatedValue, 0);
    if (mode === 'sellers') return sellerPreviews.reduce((s, sl) => s + sl.monthlyGoal, 0);
    return notePreviews.reduce((s, n) => s + n.totalAmount, 0);
  }, [mode, notePreviews, txPreviews, productPreviews, clientPreviews, appointmentPreviews, sellerPreviews]);

  const alerts30to45PreviewCount = useMemo(
    () => notePreviews.filter((n) => n.hasAlert30to45).length,
    [notePreviews]
  );

  const validationIssues = useMemo(() => {
    if (!mapping || rows.length === 0) return [];
    return validateSpreadsheetRows(rows, mapping, mode);
  }, [rows, mapping, mode]);

  const duplicateCountInPreview = useMemo(() => {
    const countDups = (vals: string[]) => {
      const seen = new Set<string>();
      let dups = 0;
      vals.forEach((v) => {
        const clean = v.trim().toLowerCase();
        if (!clean) return;
        if (seen.has(clean)) dups += 1;
        else seen.add(clean);
      });
      return dups;
    };
    if (mode === 'products') {
      return countDups(productPreviews.map((p) => p.sku)) + countDups(productPreviews.map((p) => p.barcode));
    }
    if (mode === 'clients') {
      return (
        countDups(clientPreviews.map((c) => c.cpfCnpj.replace(/\D/g, ''))) +
        countDups(clientPreviews.map((c) => c.whatsapp.replace(/\D/g, '')))
      );
    }
    return 0;
  }, [mode, productPreviews, clientPreviews]);

  const handleDownloadValidationErrors = () => {
    if (validationIssues.length === 0) return;
    const esc = (v: unknown) => {
      const raw = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const lines = [
      ['Linha', 'Motivo', 'Resumo da Linha'].map(esc).join(';'),
      ...validationIssues.map((it) => [it.rowNumber, it.reason, it.rawSummary].map(esc).join(';')),
    ];
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Erros_Planilha_${selectedSheet || 'importacao'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activePreviewCount =
    mode === 'transactions'
      ? txPreviews.length
      : mode === 'products'
        ? productPreviews.length
        : mode === 'clients'
          ? clientPreviews.length
          : mode === 'appointments'
            ? appointmentPreviews.length
            : mode === 'sellers'
              ? sellerPreviews.length
              : notePreviews.length;

  const handleConfirmImport = async () => {
    setImporting(true);
    setErrorMsg(null);
    try {
      if (mode === 'transactions') {
        if (txPreviews.length === 0) return;
        const count = await onImportTransactions(txPreviews, targetAccountId);
        setResultMsg(`${count} lançamento(s) transferido(s) para a aba Contas & DRE.`);
      } else if (mode === 'products') {
        if (productPreviews.length === 0) return;
        const count = await onImportProducts(productPreviews);
        setResultMsg(`${count} peça(s) com código de barras transferida(s) para Catálogo & Estoque.`);
      } else if (mode === 'clients') {
        if (clientPreviews.length === 0) return;
        const count = await onImportClients(clientPreviews);
        setResultMsg(`${count} cliente(s) transferido(s) para Clientes & Fichas de Cadastro.`);
      } else if (mode === 'appointments') {
        if (appointmentPreviews.length === 0) return;
        const count = await onImportAppointments(appointmentPreviews);
        setResultMsg(`${count} agendamento(s) transferido(s) para Agenda / Histórico.`);
      } else if (mode === 'sellers') {
        if (sellerPreviews.length === 0) return;
        const count = await onImportSellers(sellerPreviews);
        setResultMsg(`${count} vendedora(s) transferida(s) para Equipe & Metas.`);
      } else {
        if (notePreviews.length === 0) return;
        const count = await onImportNotes(notePreviews, targetAccountId);
        setResultMsg(`${count} nota(s) promissória(s) transferida(s) para os Dashboards.`);
      }
      setTimeout(() => onCompleteRedirect(mode), 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar dados importados.');
    } finally {
      setImporting(false);
    }
  };

  const updateMapField = (field: keyof ExcelColumnMapping, colName: string) => {
    if (!mapping) return;
    setMapping({ ...mapping, [field]: colName });
  };

  const mappingFields =
    mode === 'transactions'
      ? [
          { key: 'txDescription', label: 'Descrição *' },
          { key: 'amount', label: 'Valor (R$) *' },
          { key: 'firstDueDate', label: 'Data Vencimento *' },
          { key: 'txType', label: 'Tipo (Receita/Despesa)' },
          { key: 'txCategory', label: 'Categoria' },
          { key: 'txCostType', label: 'Custo (Fixo/Variável)' },
          { key: 'clientName', label: 'Cliente / Fornecedor' },
          { key: 'sellerName', label: 'Vendedora' },
        ]
      : mode === 'products'
        ? [
            { key: 'prodName', label: 'Nome da Peça *' },
            { key: 'prodBrand', label: 'Marca / Grife' },
            { key: 'prodCollection', label: 'Coleção' },
            { key: 'prodSeason', label: 'Estação' },
            { key: 'prodBarcode', label: 'Código de Barras (EAN)' },
            { key: 'prodSku', label: 'SKU / Referência' },
            { key: 'prodCategory', label: 'Categoria' },
            { key: 'prodSize', label: 'Tamanho' },
            { key: 'prodColor', label: 'Cor' },
            { key: 'prodCostPrice', label: 'Preço de Custo (R$)' },
            { key: 'prodSalePrice', label: 'Preço de Venda (R$) *' },
            { key: 'prodStockQty', label: 'Qtd em Estoque' },
            { key: 'prodMinStockQty', label: 'Estoque Mínimo' },
            { key: 'prodSupplier', label: 'Fornecedor' },
          ]
        : mode === 'clients'
          ? [
              { key: 'clientName', label: 'Nome do Cliente *' },
              { key: 'clientDocument', label: 'CPF / CNPJ' },
              { key: 'clientPhone', label: 'WhatsApp / Telefone' },
              { key: 'clientEmail', label: 'E-mail' },
              { key: 'clientSize', label: 'Manequim / Tamanho' },
              { key: 'clientStyle', label: 'Estilo Favorito' },
              { key: 'clientAddress', label: 'Endereço' },
              { key: 'amount', label: 'Limite Crediário (R$)' },
            ]
          : mode === 'appointments'
            ? [
                { key: 'clientName', label: 'Nome do Cliente *' },
                { key: 'clientPhone', label: 'WhatsApp' },
                { key: 'openingDate', label: 'Data Atendimento *' },
                { key: 'startTime', label: 'Horário (HH:MM)' },
                { key: 'sellerName', label: 'Vendedora / Consultora' },
                { key: 'roomLabel', label: 'Canal / Atendimento' },
                { key: 'serviceType', label: 'Serviço / Tipo Atendimento' },
                { key: 'amount', label: 'Valor Estimado (R$)' },
              ]
            : mode === 'sellers'
              ? [
                  { key: 'sellerName', label: 'Nome da Vendedora *' },
                  { key: 'txType', label: 'Cargo (Vendedora/Gerente)' },
                  { key: 'commissionPercent', label: 'Comissão (%)' },
                  { key: 'amount', label: 'Meta Mensal (R$)' },
                  { key: 'roomLabel', label: 'Canal Padrão' },
                  { key: 'clientPhone', label: 'WhatsApp' },
                ]
              : [
                  { key: 'clientName', label: 'Nome do Cliente *' },
                  { key: 'openingDate', label: 'Data de Abertura *' },
                  { key: 'amount', label: 'Valor (R$) *' },
                  { key: 'installmentsCount', label: 'Qtd de Parcelas' },
                  { key: 'firstDueDate', label: 'Data Pagamento / Venc.' },
                  { key: 'status', label: 'Status (Pago/Pendente)' },
                  { key: 'sellerName', label: 'Vendedora Responsável' },
                  { key: 'clientPhone', label: 'Telefone / Contato' },
                ];

  return (
    <div className="space-y-6">
      {/* Upload & Template Card */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-zinc-800">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              Transferência Universal de Dados Excel
            </span>
            <h2 className="font-display text-lg font-semibold text-white mt-0.5">
              Converter Planilhas Já Existentes para Qualquer Aba do Sistema
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Suba sua planilha .xlsx, .xls ou .csv, escolha a aba de destino desejada e transfira com 1 clique.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadExcelTemplate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-amber-400" />
            Baixar Planilha Modelo Completa (.xlsx)
          </button>
        </div>

        {/* Step 1: Pick Destination Tab */}
        <div className="mt-5">
          <p className="text-xs font-semibold text-zinc-300 mb-2.5">
            1. Para qual aba do Gestão Toque Final deseja transferir os dados?
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {DESTINATION_TABS.map((dest) => {
              const active = mode === dest.mode;
              return (
                <button
                  key={dest.mode}
                  type="button"
                  onClick={() => setMode(dest.mode)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-red-600/20 border-amber-400 ring-1 ring-amber-400/50'
                      : 'bg-[#18181B] border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    {dest.icon}
                    <span className="text-xs font-bold text-white truncate">{dest.tabLabel}</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-tight">{dest.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFileChange(dropped);
          }}
          className={`mt-5 flex flex-col items-center justify-center border-2 border-dashed rounded-xl px-6 py-8 cursor-pointer transition-all ${
            dragging
              ? 'border-amber-400 bg-amber-500/10 scale-[1.005]'
              : 'border-zinc-700 hover:border-amber-400 bg-[#18181B]/60'
          }`}
        >
          <Upload className="w-7 h-7 text-amber-400 mb-2" />
          <span className="text-sm font-semibold text-white">
            {workbook
              ? `Arquivo carregado: ${workbook.fileName}`
              : '2. Arraste sua planilha aqui ou clique para selecionar (.xlsx, .xls, .csv)'}
          </span>
          <span className="text-xs text-zinc-400 mt-1 text-center">
            Detecta automaticamente separador CSV (; ou ,), pula linhas de título vazias, reconhece marcas/EAN-13 e valida cada linha antes de gravar
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleFileChange(file);
            }}
            className="hidden"
          />
        </label>
        {workbook && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span>
              Planilha ativa: <strong className="text-zinc-200">{workbook.fileName}</strong>
              {typeof activeSheetData?.detectedHeaderRowIndex === 'number' &&
                activeSheetData.detectedHeaderRowIndex > 0 && (
                  <span className="ml-2 text-amber-300">
                    · Cabeçalho detectado automaticamente na linha {activeSheetData.detectedHeaderRowIndex + 1}
                  </span>
                )}
            </span>
            <button
              type="button"
              onClick={() => {
                setWorkbook(null);
                setSelectedSheet('');
                setMapping(null);
                setErrorMsg(null);
                setResultMsg(null);
              }}
              className="text-zinc-400 hover:text-red-300 font-semibold underline underline-offset-2"
            >
              Limpar arquivo carregado
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg border border-red-800 bg-red-950/60 text-xs text-red-200">
            {errorMsg}
          </div>
        )}
        {resultMsg && (
          <div className="mt-4 p-3 rounded-lg border border-emerald-800 bg-emerald-950/50 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            {resultMsg}
          </div>
        )}
      </div>

      {/* Mapping & Preview */}
      {workbook && mapping && (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Aba da Planilha Origem</label>
              <select
                value={selectedSheet}
                onChange={(e) => handleSheetChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                {workbook.sheetNames.map((s) => (
                  <option key={s} value={s}>
                    {s} ({workbook.sheets[s]?.rows.length ?? 0} linhas)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Aba Destino no Sistema</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ExcelImportMode)}
                className="w-full px-3 py-2 text-xs bg-[#18181B] border border-amber-500/40 rounded-lg text-white font-semibold"
              >
                <option value="notes_summary">Promissórias (1 linha por nota)</option>
                <option value="installments_detailed">Promissórias (Parcelas Detalhadas)</option>
                <option value="clients">Clientes &amp; Fichas de Cadastro</option>
                <option value="products">Catálogo &amp; Código de Barras</option>
                <option value="transactions">Contas &amp; DRE</option>
                <option value="appointments">Agenda / Histórico</option>
                <option value="sellers">Equipe de Vendedoras &amp; Metas</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Vincular à Conta</label>
              <select
                value={targetAccountId}
                disabled={mode !== 'notes_summary' && mode !== 'installments_detailed' && mode !== 'transactions'}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white disabled:opacity-40"
              >
                <option value="">Sem conta vinculada</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-zinc-300">
                3. Mapeamento de Colunas Detectado (Ajuste se necessário)
              </h3>
              <button
                type="button"
                onClick={() => setMapping(autoDetectMapping(headers))}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2"
              >
                Re-detectar colunas automaticamente
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {mappingFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    {field.label}
                  </label>
                  <select
                    value={mapping[field.key as keyof ExcelColumnMapping]}
                    onChange={(e) => updateMapField(field.key as keyof ExcelColumnMapping, e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">— Ignorar —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Preview Summary Bar */}
          <div className="bg-[#18181B] border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <FileSpreadsheet className="w-4 h-4 text-amber-400" />
                {activePreviewCount} registro(s) pronto(s) para transferência
              </span>
              <span className="text-zinc-600">·</span>
              <span>
                Valor total:{' '}
                <strong className="font-mono tabular-nums text-amber-400">{formatCurrencyBRL(totalPreviewAmount)}</strong>
              </span>
              {(mode === 'notes_summary' || mode === 'installments_detailed') && alerts30to45PreviewCount > 0 && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {alerts30to45PreviewCount} com alerta 30–45 dias
                  </span>
                </>
              )}
              {duplicateCountInPreview > 0 && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {duplicateCountInPreview} possível(is) duplicidade(s) na planilha
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleConfirmImport()}
              disabled={importing || activePreviewCount === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {importing ? 'Transferindo...' : 'Transferir para Aba Designada'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {validationIssues.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                  <AlertTriangle className="w-4 h-4" />
                  {validationIssues.length} linha(s) ignorada(s) por dados ausentes ou inválidos (não travarão a importação)
                </span>
                <button
                  type="button"
                  onClick={handleDownloadValidationErrors}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#18181B] border border-amber-500/40 text-amber-300 hover:border-amber-300 rounded-lg"
                >
                  <Download className="w-3 h-3" />
                  Baixar Relatório de Erros (.csv)
                </button>
              </div>
              <ul className="max-h-28 overflow-y-auto space-y-0.5 text-[11px] text-amber-200/80 pl-1">
                {validationIssues.slice(0, 10).map((it) => (
                  <li key={`${it.rowNumber}-${it.reason}`}>
                    • Linha {it.rowNumber}: <strong>{it.reason}</strong> {it.rawSummary ? `(${it.rawSummary})` : ''}
                  </li>
                ))}
                {validationIssues.length > 10 && (
                  <li className="text-amber-300">... e mais {validationIssues.length - 10} linha(s) no CSV de erros.</li>
                )}
              </ul>
            </div>
          )}

          {/* Live Preview Table */}
          <div className="overflow-x-auto border border-zinc-800 rounded-lg">
            {mode === 'notes_summary' || mode === 'installments_detailed' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Nome do Cliente</th>
                    <th className="py-2.5 px-3">Vendedora</th>
                    <th className="py-2.5 px-3">Abertura</th>
                    <th className="py-2.5 px-3 text-right">Valor Total</th>
                    <th className="py-2.5 px-3 text-center">Parcelas</th>
                    <th className="py-2.5 px-3">Detecção de Atraso</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {notePreviews.slice(0, 25).map((item) => (
                    <tr key={item.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3 font-medium text-white">{item.clientName}</td>
                      <td className="py-2 px-3 text-zinc-400">{item.sellerName || '—'}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-zinc-400">{formatDateBR(item.openingDate)}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-white">{formatCurrencyBRL(item.totalAmount)}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-center text-zinc-300">{item.installmentsCount}x</td>
                      <td className="py-2 px-3">
                        {item.hasAlert30to45 ? (
                          <span className="font-semibold text-red-400">Alerta 30–45 dias ({item.maxOverdueDays}d)</span>
                        ) : item.maxOverdueDays > 0 ? (
                          <span className="text-amber-400">Atraso {item.maxOverdueDays}d</span>
                        ) : (
                          <span className="text-emerald-400">Regular</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : mode === 'clients' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Ficha</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">CPF/CNPJ</th>
                    <th className="py-2.5 px-3">WhatsApp</th>
                    <th className="py-2.5 px-3">Manequim &amp; Estilo</th>
                    <th className="py-2.5 px-3 text-right">Limite</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {clientPreviews.slice(0, 25).map((c) => (
                    <tr key={c.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3 font-mono text-zinc-400">{c.recordCode}</td>
                      <td className="py-2 px-3 font-medium text-white">{c.name}</td>
                      <td className="py-2 px-3 font-mono text-zinc-400">{c.cpfCnpj || '—'}</td>
                      <td className="py-2 px-3 text-zinc-300">{c.whatsapp || '—'}</td>
                      <td className="py-2 px-3 text-zinc-400">{[c.preferredSize, c.preferredStyle].filter(Boolean).join(' · ')}</td>
                      <td className="py-2 px-3 font-mono text-right text-white">{formatCurrencyBRL(c.creditLimit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : mode === 'products' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Marca · SKU</th>
                    <th className="py-2.5 px-3">Código de Barras</th>
                    <th className="py-2.5 px-3">Peça</th>
                    <th className="py-2.5 px-3">Categoria · Tam · Cor</th>
                    <th className="py-2.5 px-3 text-right">Custo</th>
                    <th className="py-2.5 px-3 text-right">Preço Venda</th>
                    <th className="py-2.5 px-3 text-center">Estoque</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {productPreviews.slice(0, 25).map((p) => (
                    <tr key={p.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3">
                        <div className="text-[10px] font-semibold text-amber-400">{p.brand || p.supplier}</div>
                        <div className="font-mono text-zinc-400">{p.sku}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-amber-400">{p.barcode}</td>
                      <td className="py-2 px-3 font-medium text-white">{p.name}</td>
                      <td className="py-2 px-3 text-zinc-400">{[p.category, p.size, p.color].filter(Boolean).join(' · ')}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-zinc-300">{formatCurrencyBRL(p.costPrice)}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-white">{formatCurrencyBRL(p.salePrice)}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-center text-zinc-300">{p.stockQty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : mode === 'appointments' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Data / Hora</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">Vendedora</th>
                    <th className="py-2.5 px-3">Canal</th>
                    <th className="py-2.5 px-3">Serviço</th>
                    <th className="py-2.5 px-3 text-right">Valor Est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {appointmentPreviews.slice(0, 25).map((a) => (
                    <tr key={a.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3 font-mono text-zinc-300">{formatDateBR(a.date)} {a.startTime}</td>
                      <td className="py-2 px-3 font-medium text-white">{a.clientName}</td>
                      <td className="py-2 px-3 text-amber-400">{a.sellerName}</td>
                      <td className="py-2 px-3 text-zinc-300">{a.roomLabel}</td>
                      <td className="py-2 px-3 text-zinc-400">{a.serviceType}</td>
                      <td className="py-2 px-3 font-mono text-right text-white">{formatCurrencyBRL(a.estimatedValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : mode === 'sellers' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Vendedora</th>
                    <th className="py-2.5 px-3">Cargo</th>
                    <th className="py-2.5 px-3">Canal Padrão</th>
                    <th className="py-2.5 px-3 text-right">Comissão</th>
                    <th className="py-2.5 px-3 text-right">Meta Mensal</th>
                    <th className="py-2.5 px-3">WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {sellerPreviews.slice(0, 25).map((s) => (
                    <tr key={s.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3 font-medium text-white">{s.name}</td>
                      <td className="py-2 px-3 text-zinc-300 uppercase">{s.role}</td>
                      <td className="py-2 px-3 text-zinc-400">{s.roomAssigned}</td>
                      <td className="py-2 px-3 font-mono text-right text-amber-400">{s.commissionPercent}%</td>
                      <td className="py-2 px-3 font-mono text-right text-white">{formatCurrencyBRL(s.monthlyGoal)}</td>
                      <td className="py-2 px-3 text-zinc-300">{s.whatsapp || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-zinc-400">
                    <th className="py-2.5 px-3">Descrição</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Categoria</th>
                    <th className="py-2.5 px-3">Vencimento</th>
                    <th className="py-2.5 px-3 text-right">Valor</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {txPreviews.slice(0, 25).map((tx) => (
                    <tr key={tx.tempId} className="hover:bg-zinc-900/50">
                      <td className="py-2 px-3 font-medium text-white">{tx.description}</td>
                      <td className="py-2 px-3 text-zinc-300">{tx.type === 'receita' ? 'Receita' : 'Despesa'}</td>
                      <td className="py-2 px-3 text-zinc-400">{tx.category}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-zinc-400">{formatDateBR(tx.dueDate)}</td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-white">{formatCurrencyBRL(tx.amount)}</td>
                      <td className="py-2 px-3 text-zinc-300">{tx.status === 'pago' ? 'Pago' : 'Pendente'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {activePreviewCount > 25 && (
            <p className="text-[11px] text-zinc-400 text-right">
              Exibindo prévia das primeiras 25 de{' '}
              <strong className="text-amber-300">{activePreviewCount}</strong> linhas válidas — todas serão convertidas e gravadas ao confirmar.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
