import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Mail,
  MessageCircle,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  ConsignmentStatus,
  NotificationChannel,
  WhatsappLogCategory,
} from '../types/finance';
import {
  addDaysISO,
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  formatWhatsappDisplay,
  todayISO,
} from '../lib/financeEngine';
import { ListPaginationBar } from './ListPaginationBar';

interface ConsignmentViewProps {
  businessName: string;
  consignments: BoutiqueConsignment[];
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  sellersList: string[];
  activeSellerDefault?: string;
  prefillClient?: BoutiqueClient | null;
  onCreateConsignment: (
    input: Omit<BoutiqueConsignment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateConsignment: (
    consignmentId: string,
    patch: Partial<
      Pick<
        BoutiqueConsignment,
        'returnedItemsCount' | 'convertedItemsCount' | 'convertedValue' | 'status' | 'notes'
      >
    >
  ) => Promise<void>;
  onDeleteConsignment: (consignmentId: string) => Promise<void>;
  onConvertConsignmentToNote: (consignment: BoutiqueConsignment) => void;
  onLogNotification?: (input: {
    clientName: string;
    clientWhatsapp: string;
    channel: NotificationChannel;
    recipientEmail?: string;
    subject?: string;
    category: WhatsappLogCategory;
    message: string;
    relatedId?: string;
  }) => Promise<void>;
}

const STATUS_LABELS: Record<ConsignmentStatus, string> = {
  em_aberto: 'Em Aberto',
  devolvido_parcial: 'Devolução Parcial',
  convertido_venda: 'Convertido em Venda',
  devolvido_total: 'Devolvido 100%',
  atrasado: 'Prazo Vencido',
};

type ConsignmentFilter = 'todos' | ConsignmentStatus;

export const ConsignmentView: React.FC<ConsignmentViewProps> = ({
  businessName,
  consignments,
  clients,
  products,
  sellersList,
  activeSellerDefault = '',
  prefillClient,
  onCreateConsignment,
  onUpdateConsignment,
  onDeleteConsignment,
  onConvertConsignmentToNote,
  onLogNotification,
}) => {
  const [filter, setFilter] = useState<ConsignmentFilter>('todos');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [sellerName, setSellerName] = useState(activeSellerDefault || sellersList[0] || 'Amanda Ribeiro');
  const [withdrawnDate, setWithdrawnDate] = useState(todayISO());
  const [returnDueDate, setReturnDueDate] = useState(addDaysISO(todayISO(), 5));
  const [pickedProducts, setPickedProducts] = useState<{ product: BoutiqueProduct; qty: number }[]>([]);
  const [itemsSummary, setItemsSummary] = useState('');
  const [totalItemsCount, setTotalItemsCount] = useState('3');
  const [totalValue, setTotalValue] = useState('');
  const [notesText, setNotesText] = useState('');
  const [saving, setSaving] = useState(false);

  // Settlement / Return Modal
  const [settling, setSettling] = useState<BoutiqueConsignment | null>(null);
  const [returnedDraft, setReturnedDraft] = useState('0');
  const [convertedDraft, setConvertedDraft] = useState('0');
  const [convertedValueDraft, setConvertedValueDraft] = useState('0');
  const [notesDraft, setNotesDraft] = useState('');

  useEffect(() => {
    if (prefillClient) {
      setSelectedClientId(prefillClient.id);
      setClientName(prefillClient.name);
      setClientWhatsapp(prefillClient.whatsapp);
      setClientEmail(prefillClient.email);
      setCreateOpen(true);
    }
  }, [prefillClient]);

  const today = todayISO();

  const normalizedConsignments = useMemo(() => {
    return consignments.map((con) => {
      const remainingPieces = Math.max(
        0,
        con.totalItemsCount - con.returnedItemsCount - con.convertedItemsCount
      );
      const isOverdue =
        (con.status === 'em_aberto' ||
          con.status === 'devolvido_parcial' ||
          con.status === 'atrasado') &&
        con.returnDueDate < today &&
        remainingPieces > 0;
      const effectiveStatus: ConsignmentStatus = isOverdue ? 'atrasado' : con.status;
      return {
        ...con,
        remainingPieces,
        isOverdue,
        effectiveStatus,
      };
    });
  }, [consignments, today]);

  const metrics = useMemo(() => {
    const active = normalizedConsignments.filter(
      (c) =>
        c.effectiveStatus === 'em_aberto' ||
        c.effectiveStatus === 'atrasado' ||
        c.effectiveStatus === 'devolvido_parcial'
    );
    const overdueCount = normalizedConsignments.filter((c) => c.effectiveStatus === 'atrasado').length;
    const piecesOut = active.reduce((s, c) => s + c.remainingPieces, 0);
    const openValue = active.reduce((s, c) => s + Math.max(0, c.totalValue - c.convertedValue), 0);
    const totalOutValue = normalizedConsignments.reduce((s, c) => s + c.totalValue, 0);
    const totalConverted = normalizedConsignments.reduce((s, c) => s + c.convertedValue, 0);
    const conversionPct = totalOutValue > 0 ? (totalConverted / totalOutValue) * 100 : 0;

    return {
      activeCount: active.length,
      overdueCount,
      piecesOut,
      openValue,
      totalConverted,
      conversionPct,
    };
  }, [normalizedConsignments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedConsignments
      .filter((c) => {
        if (filter !== 'todos' && c.effectiveStatus !== filter) return false;
        if (!q) return true;
        return (
          c.consignmentCode.toLowerCase().includes(q) ||
          c.clientName.toLowerCase().includes(q) ||
          c.sellerName.toLowerCase().includes(q) ||
          c.itemsSummary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        return b.withdrawnDate.localeCompare(a.withdrawnDate);
      });
  }, [normalizedConsignments, filter, search]);

  const pageSize = 12;
  const paged = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const handleSelectClient = (cid: string) => {
    setSelectedClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setClientName(found.name);
      setClientWhatsapp(found.whatsapp);
      setClientEmail(found.email);
    }
  };

  const handleAddProductToBag = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setPickedProducts((prev) => {
      const existing = prev.find((i) => i.product.id === prod.id);
      const next = existing
        ? prev.map((i) => (i.product.id === prod.id ? { ...i, qty: i.qty + 1 } : i))
        : [...prev, { product: prod, qty: 1 }];
      const count = next.reduce((s, i) => s + i.qty, 0);
      const val = next.reduce((s, i) => s + i.product.salePrice * i.qty, 0);
      setTotalItemsCount(String(count));
      setTotalValue(val.toFixed(2));
      setItemsSummary(
        next.map((i) => `${i.qty}x ${i.product.name} (${i.product.size})`).join(', ')
      );
      return next;
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(totalValue.replace(',', '.'));
    const count = Math.max(1, Math.round(Number(totalItemsCount) || 1));
    if (!clientName.trim() || !Number.isFinite(val) || val <= 0) return;

    setSaving(true);
    try {
      const code = `CON-${today.slice(0, 4)}-${String(consignments.length + 1).padStart(3, '0')}`;
      await onCreateConsignment({
        consignmentCode: code,
        clientId: selectedClientId,
        clientName: clientName.trim(),
        clientWhatsapp: clientWhatsapp.trim(),
        clientEmail: clientEmail.trim(),
        sellerName: sellerName.trim() || sellersList[0] || 'Amanda Ribeiro',
        itemsSummary: itemsSummary.trim() || `${count} peça(s) em consignado`,
        totalItemsCount: count,
        returnedItemsCount: 0,
        convertedItemsCount: 0,
        totalValue: Number(val.toFixed(2)),
        convertedValue: 0,
        withdrawnDate,
        returnDueDate,
        status: returnDueDate < today ? 'atrasado' : 'em_aberto',
        notes: notesText.trim(),
      });
      setCreateOpen(false);
      setPickedProducts([]);
      setItemsSummary('');
      setTotalValue('');
      setNotesText('');
      setFeedback(`Consignado ${code} registrado para ${clientName.trim()}.`);
    } finally {
      setSaving(false);
    }
  };

  const openSettleModal = (con: BoutiqueConsignment) => {
    setSettling(con);
    setReturnedDraft(String(con.returnedItemsCount));
    setConvertedDraft(String(con.convertedItemsCount));
    setConvertedValueDraft(String(con.convertedValue));
    setNotesDraft(con.notes);
  };

  const handleSaveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settling) return;
    const ret = Math.max(0, Math.min(settling.totalItemsCount, Math.round(Number(returnedDraft) || 0)));
    const conv = Math.max(
      0,
      Math.min(settling.totalItemsCount - ret, Math.round(Number(convertedDraft) || 0))
    );
    const convVal = Math.max(0, Number(convertedValueDraft.replace(',', '.')) || 0);
    const remaining = Math.max(0, settling.totalItemsCount - ret - conv);

    let nextStatus: ConsignmentStatus = 'em_aberto';
    if (remaining === 0) {
      nextStatus = conv > 0 ? 'convertido_venda' : 'devolvido_total';
    } else if (ret > 0 || conv > 0) {
      nextStatus = 'devolvido_parcial';
    } else if (settling.returnDueDate < today) {
      nextStatus = 'atrasado';
    }

    setSaving(true);
    try {
      await onUpdateConsignment(settling.id, {
        returnedItemsCount: ret,
        convertedItemsCount: conv,
        convertedValue: Number(convVal.toFixed(2)),
        status: nextStatus,
        notes: notesDraft.trim(),
      });
      setSettling(null);
      setFeedback(`Retorno/acerto do consignado ${settling.consignmentCode} atualizado.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Codigo',
      'Cliente',
      'WhatsApp',
      'Email',
      'Vendedora',
      'Pecas',
      'Total_Itens',
      'Devolvidas',
      'Convertidas',
      'Pendentes',
      'Valor_Total',
      'Valor_Convertido',
      'Retirada',
      'Prazo_Retorno',
      'Status',
    ];
    const rows = filtered.map((c) => [
      `"${c.consignmentCode}"`,
      `"${c.clientName.replace(/"/g, '""')}"`,
      `"${c.clientWhatsapp}"`,
      `"${c.clientEmail}"`,
      `"${c.sellerName}"`,
      `"${c.itemsSummary.replace(/"/g, '""')}"`,
      String(c.totalItemsCount),
      String(c.returnedItemsCount),
      String(c.convertedItemsCount),
      String(c.remainingPieces),
      c.totalValue.toFixed(2),
      c.convertedValue.toFixed(2),
      formatDateBR(c.withdrawnDate),
      formatDateBR(c.returnDueDate),
      `"${STATUS_LABELS[c.effectiveStatus]}"`,
    ]);
    const csv = ['\uFEFF' + header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consignados_boutique_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildReminderMessage = (con: BoutiqueConsignment & { remainingPieces: number }) =>
    `Olá, ${con.clientName.split(' ')[0]}! Aqui é da ${businessName}. Lembrando do seu consignado ${con.consignmentCode} (${con.remainingPieces} peça(s) em aberto, total ${formatCurrencyBRL(con.totalValue)}), com retorno previsto para ${formatDateBR(con.returnDueDate)}. Deseja ficar com as peças ou agendar a devolução?`;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 text-xs rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-300 hover:text-white underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Consignados em Aberto</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {metrics.activeCount}
          </p>
          <p className={`text-xs mt-1 ${metrics.overdueCount > 0 ? 'text-red-400 font-semibold' : 'text-zinc-500'}`}>
            {metrics.overdueCount} com prazo vencido
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Peças Fora da Loja</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {metrics.piecesOut} <span className="text-xs font-normal text-zinc-400">un.</span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">Em prova com clientes</p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Valor em Consignação</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {formatCurrencyBRL(metrics.openValue)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Saldo aguardando acerto</p>
        </div>

        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Convertido em Vendas</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatCurrencyBRL(metrics.totalConverted)}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Taxa de conversão: <span className="font-mono text-white">{formatPercent(metrics.conversionPct)}</span>
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'em_aberto', label: 'Em Aberto' },
              { id: 'atrasado', label: `Atrasados (${metrics.overdueCount})` },
              { id: 'devolvido_parcial', label: 'Parciais' },
              { id: 'convertido_venda', label: 'Convertidos' },
              { id: 'devolvido_total', label: 'Devolvidos' },
            ] as { id: ConsignmentFilter; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setFilter(t.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === t.id ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar código, cliente, peça ou vendedora..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar (.csv)
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Consignado
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-3 px-4">Código &amp; Cliente</th>
                <th className="py-3 px-4">Peças Retiradas</th>
                <th className="py-3 px-4 text-center">Qtd (Pend./Tot.)</th>
                <th className="py-3 px-4">Retirada &amp; Prazo</th>
                <th className="py-3 px-4 text-right">Valor / Convertido</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {paged.map((con) => {
                const reminderMsg = buildReminderMessage(con);
                return (
                  <tr key={con.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">
                          {con.consignmentCode}
                        </span>
                        <span className="font-semibold text-white">{con.clientName}</span>
                      </div>
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Vend: {con.sellerName}
                        {con.clientWhatsapp ? ` · ${formatWhatsappDisplay(con.clientWhatsapp)}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-200 max-w-[260px]">
                      <div className="line-clamp-2">{con.itemsSummary}</div>
                      {con.notes && (
                        <div className="text-[11px] text-zinc-500 truncate mt-0.5">{con.notes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums text-xs">
                      <span className="font-bold text-white">{con.remainingPieces}</span>
                      <span className="text-zinc-500"> / {con.totalItemsCount}</span>
                      {(con.returnedItemsCount > 0 || con.convertedItemsCount > 0) && (
                        <div className="text-[10px] text-zinc-400">
                          Dev:{con.returnedItemsCount} · Venda:{con.convertedItemsCount}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs">
                      <div className="text-zinc-400">Saída: {formatDateBR(con.withdrawnDate)}</div>
                      <div className={con.isOverdue ? 'text-red-400 font-bold' : 'text-zinc-200'}>
                        Retorno: {formatDateBR(con.returnDueDate)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <div className="font-semibold text-white">
                        {formatCurrencyBRL(con.totalValue)}
                      </div>
                      {con.convertedValue > 0 && (
                        <div className="text-emerald-400">
                          Conv: {formatCurrencyBRL(con.convertedValue)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {con.effectiveStatus === 'atrasado' ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {STATUS_LABELS[con.effectiveStatus]}
                        </span>
                      ) : con.effectiveStatus === 'convertido_venda' ||
                        con.effectiveStatus === 'devolvido_total' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {STATUS_LABELS[con.effectiveStatus]}
                        </span>
                      ) : (
                        <span className="text-amber-300 font-medium">
                          {STATUS_LABELS[con.effectiveStatus]}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Registrar Devolução / Acerto Parcial"
                          onClick={() => openSettleModal(con)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3 text-amber-400" />
                          Acerto
                        </button>
                        {con.remainingPieces > 0 && (
                          <button
                            type="button"
                            title="Converter em Nota Promissória / Venda"
                            onClick={() => {
                              void onUpdateConsignment(con.id, {
                                convertedItemsCount:
                                  con.totalItemsCount - con.returnedItemsCount,
                                convertedValue: con.totalValue,
                                status: 'convertido_venda',
                              });
                              onConvertConsignmentToNote(con);
                            }}
                            className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}
                        {con.clientWhatsapp && (
                          <a
                            href={buildWhatsappLink(con.clientWhatsapp, reminderMsg)}
                            target="_blank"
                            rel="noreferrer"
                            title="Cobrar retorno no WhatsApp"
                            onClick={() => {
                              if (onLogNotification) {
                                void onLogNotification({
                                  clientName: con.clientName,
                                  clientWhatsapp: con.clientWhatsapp,
                                  channel: 'whatsapp',
                                  category: 'consignado_retorno',
                                  message: reminderMsg,
                                  relatedId: con.id,
                                });
                              }
                            }}
                            className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {con.clientEmail && (
                          <a
                            href={`mailto:${encodeURIComponent(con.clientEmail)}?subject=${encodeURIComponent(`${businessName} — Retorno Consignado ${con.consignmentCode}`)}&body=${encodeURIComponent(reminderMsg)}`}
                            title="Notificar retorno por E-mail"
                            onClick={() => {
                              if (onLogNotification) {
                                void onLogNotification({
                                  clientName: con.clientName,
                                  clientWhatsapp: con.clientWhatsapp,
                                  channel: 'email',
                                  recipientEmail: con.clientEmail,
                                  subject: `${businessName} — Retorno Consignado ${con.consignmentCode}`,
                                  category: 'consignado_retorno',
                                  message: reminderMsg,
                                  relatedId: con.id,
                                });
                              }
                            }}
                            className="p-1.5 text-zinc-300 hover:text-amber-300 hover:bg-zinc-800 rounded-lg"
                          >
                            <Mail className="w-4 h-4" />
                          </a>
                        )}
                        {confirmDeleteId === con.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteConsignment(con.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Excluir consignado"
                            onClick={() => setConfirmDeleteId(con.id)}
                            className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-zinc-500">
                    Nenhum consignado encontrado para os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <ListPaginationBar
          currentPage={page}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
          itemLabel="consignados"
        />
      </div>

      {/* Modal: Novo Consignado */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/35 rounded-2xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-lg font-bold text-white">
                  Registrar Saída em Consignado
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {clients.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Cliente Cadastrada
                  </label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Selecionar cliente ou preencher manualmente...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.recordCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Nome da Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Vendedora</label>
                  <select
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    {sellersList.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={clientWhatsapp}
                    onChange={(e) => setClientWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              {products.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Adicionar Peça do Estoque (Opcional)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) handleAddProductToBag(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Selecionar peça para incluir na sacola...</option>
                    {products
                      .filter((p) => p.stockQty > 0)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} · {p.name} ({p.size}) — {formatCurrencyBRL(p.salePrice)}
                        </option>
                      ))}
                  </select>
                  {pickedProducts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {pickedProducts.map((i) => (
                        <span
                          key={i.product.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-[#18181B] border border-amber-500/40 rounded text-amber-200"
                        >
                          <ShoppingBag className="w-3 h-3" />
                          {i.qty}x {i.product.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Descrição das Peças Levadas *
                </label>
                <input
                  type="text"
                  required
                  value={itemsSummary}
                  onChange={(e) => setItemsSummary(e.target.value)}
                  placeholder="Ex: 2x Blazer Alfaiataria Colcci, 1x Calça Reserva..."
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Qtd Peças *</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={totalItemsCount}
                    onChange={(e) => setTotalItemsCount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Valor Total (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalValue}
                    onChange={(e) => setTotalValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Data Retirada</label>
                  <input
                    type="date"
                    required
                    value={withdrawnDate}
                    onChange={(e) => setWithdrawnDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Prazo Retorno</label>
                  <input
                    type="date"
                    required
                    value={returnDueDate}
                    onChange={(e) => setReturnDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Observações</label>
                <input
                  type="text"
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  placeholder="Combinado de retorno, prova em casa, ajustes..."
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar Consignado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Acerto / Devolução de Consignado */}
      {settling && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-amber-500/35 rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-bold text-white">
                Acerto de Consignado — {settling.consignmentCode}
              </h3>
              <button
                type="button"
                onClick={() => setSettling(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSettlement} className="mt-4 space-y-4">
              <div className="text-xs text-zinc-400 space-y-1">
                <p>
                  Cliente: <strong className="text-white">{settling.clientName}</strong>
                </p>
                <p>
                  Total retirado: <strong className="font-mono text-white">{settling.totalItemsCount} peça(s)</strong> ({formatCurrencyBRL(settling.totalValue)})
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Peças Devolvidas
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={settling.totalItemsCount}
                    value={returnedDraft}
                    onChange={(e) => setReturnedDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Peças Compradas
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={settling.totalItemsCount}
                    value={convertedDraft}
                    onChange={(e) => setConvertedDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Valor Convertido em Venda (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={convertedValueDraft}
                  onChange={(e) => setConvertedValueDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Observações</label>
                <input
                  type="text"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setSettling(null)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar Acerto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
