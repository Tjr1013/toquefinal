import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  MessageCircle,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BoutiqueClient,
  BoutiqueProduct,
  BoutiqueQuote,
  QuoteStatus,
} from '../types/finance';
import {
  addDaysISO,
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  todayISO,
} from '../lib/financeEngine';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { ListPaginationBar } from './ListPaginationBar';

interface QuotesViewProps {
  businessName: string;
  quotes: BoutiqueQuote[];
  clients: BoutiqueClient[];
  products: BoutiqueProduct[];
  sellersList: string[];
  activeSellerDefault?: string;
  onCreateQuote: (
    input: Omit<BoutiqueQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateStatus: (quoteId: string, status: QuoteStatus) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onConvertQuoteToNote: (quote: BoutiqueQuote) => void;
  onScheduleFittingFromQuote: (quote: BoutiqueQuote) => Promise<void>;
}

const STATUS_LABELS: Record<QuoteStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado / Condicional',
  aprovado: 'Aprovado pela Cliente',
  convertido: 'Convertido em Venda',
  recusado: 'Recusado / Devolvido',
};

const PAGE_SIZE = 12;

export const QuotesView: React.FC<QuotesViewProps> = ({
  businessName,
  quotes,
  clients,
  products,
  sellersList,
  activeSellerDefault,
  onCreateQuote,
  onUpdateStatus,
  onDeleteQuote,
  onConvertQuoteToNote,
  onScheduleFittingFromQuote,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | QuoteStatus>('todos');
  const [condicionalOnly, setCondicionalOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoutiqueQuote | null>(null);
  const [deleting, setDeleting] = useState(false);

  // New Quote / Malinha VIP Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [sellerName, setSellerName] = useState(activeSellerDefault || sellersList[0] || 'Amanda Ribeiro');
  const [roomLabel] = useState('Balcão Principal');
  const [collectionName, setCollectionName] = useState('Colcci & Reserva · Outono/Inverno');
  const [isCondicional, setIsCondicional] = useState(true);
  const [paymentPlan, setPaymentPlan] = useState<'avista' | 'cartao' | 'promissoria'>('promissoria');
  const [installmentsCount, setInstallmentsCount] = useState(3);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [validUntil, setValidUntil] = useState(addDaysISO(todayISO(), 7));
  const [notes, setNotes] = useState('');
  const [pickedItems, setPickedItems] = useState<
    { product: BoutiqueProduct; qty: number }[]
  >([]);
  const [manualItemsText, setManualItemsText] = useState('');
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => {
    const active = quotes.filter((q) => q.status !== 'recusado');
    const condicionais = active.filter((q) => q.isCondicional && q.status !== 'convertido');
    const converted = active.filter((q) => q.status === 'convertido');
    const avgPA =
      active.length > 0
        ? (active.reduce((s, q) => s + q.itemsCount, 0) / active.length).toFixed(2)
        : '0.00';
    return {
      totalCount: quotes.length,
      pipelineValue: active
        .filter((q) => q.status !== 'convertido')
        .reduce((s, q) => s + q.totalAmount, 0),
      condicionalCount: condicionais.length,
      convertedCount: converted.length,
      avgPA,
    };
  }, [quotes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes
      .filter((item) => {
        if (statusFilter !== 'todos' && item.status !== statusFilter) return false;
        if (condicionalOnly && !item.isCondicional) return false;
        if (!q) return true;
        return (
          item.clientName.toLowerCase().includes(q) ||
          item.quoteCode.toLowerCase().includes(q) ||
          item.collectionName.toLowerCase().includes(q) ||
          item.itemsSummary.toLowerCase().includes(q) ||
          item.sellerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  }, [quotes, search, statusFilter, condicionalOnly]);

  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const pickedSubtotal = useMemo(
    () => pickedItems.reduce((s, x) => s + x.product.salePrice * x.qty, 0),
    [pickedItems]
  );
  const pickedCount = useMemo(
    () => pickedItems.reduce((s, x) => s + x.qty, 0),
    [pickedItems]
  );
  const computedTotal = Math.max(0, pickedSubtotal - discountAmount);

  const handleSelectClient = (cid: string) => {
    setSelectedClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setClientName(found.name);
      setClientWhatsapp(found.whatsapp);
    }
  };

  const handleAddProductToBag = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setPickedItems((prev) => {
      const idx = prev.findIndex((i) => i.product.id === productId);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, qty: item.qty + 1 } : item));
      }
      return [...prev, { product: prod, qty: 1 }];
    });
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      const summary =
        pickedItems.length > 0
          ? pickedItems
              .map(
                (i) =>
                  `${i.qty}x ${i.product.name} (${i.product.brand || i.product.supplier || 'Boutique'} · ${i.product.size})`
              )
              .join(', ')
          : manualItemsText.trim() || 'Seleção Personalizada Boutique';
      const totalAmt = pickedItems.length > 0 ? computedTotal : Math.max(0, 450 - discountAmount);
      const subAmt = pickedItems.length > 0 ? pickedSubtotal : 450;

      await onCreateQuote({
        quoteCode: `ORC-${Math.floor(100 + Math.random() * 899)}`,
        clientId: selectedClientId,
        clientName: clientName.trim(),
        clientWhatsapp: clientWhatsapp.trim(),
        sellerName,
        roomLabel,
        collectionName,
        isCondicional,
        itemsSummary: summary,
        itemsCount: Math.max(1, pickedCount || 1),
        subtotalAmount: subAmt,
        discountAmount,
        totalAmount: totalAmt,
        paymentPlan,
        installmentsCount,
        validUntil,
        status: isCondicional ? 'enviado' : 'rascunho',
        notes: notes.trim(),
        createdDate: todayISO(),
      });

      setModalOpen(false);
      setPickedItems([]);
      setManualItemsText('');
      setDiscountAmount(0);
      setNotes('');
      setFeedback(
        `${isCondicional ? 'Malinha Condicional' : 'Orçamento'} emitido para ${clientName.trim()} com sucesso.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadQuotePdf = (q: BoutiqueQuote) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(17, 17, 20);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 30, 210, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(businessName.toUpperCase(), 14, 13);
    doc.setTextColor(243, 211, 114);
    doc.setFontSize(10);
    doc.text(
      `${q.isCondicional ? 'MALINHA CONDICIONAL VIP' : 'ORÇAMENTO DE LOOK'} · ${q.quoteCode}`,
      14,
      22
    );

    autoTable(doc, {
      startY: 38,
      head: [['Dados do Atendimento', 'Detalhe']],
      body: [
        ['Cliente', q.clientName],
        ['WhatsApp', q.clientWhatsapp || 'Não informado'],
        ['Consultora Responsável', `${q.sellerName}`],
        ['Coleção / Seleção', q.collectionName],
        ['Peças Selecionadas (P.A. ' + q.itemsCount + ')', q.itemsSummary],
        ['Subtotal das Peças', formatCurrencyBRL(q.subtotalAmount)],
        ['Desconto Cortesia', formatCurrencyBRL(q.discountAmount)],
        ['Total Líquido', formatCurrencyBRL(q.totalAmount)],
        [
          'Plano de Pagamento',
          `${q.paymentPlan.toUpperCase()} (${q.installmentsCount}x de ${formatCurrencyBRL(
            q.totalAmount / Math.max(1, q.installmentsCount)
          )})`,
        ],
        ['Validade / Devolução Condicional', formatDateBR(q.validUntil)],
      ],
      headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
      styles: { fontSize: 9, cellPadding: 3 },
      margin: { left: 14, right: 14 },
    });

    doc.save(`Orcamento_${q.quoteCode}_${todayISO()}.pdf`);
    setFeedback(`PDF de ${q.quoteCode} baixado.`);
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 text-xs rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline text-emerald-300 hover:text-white"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Retail Metrics (Colcci & Reserva inspired: P.A., Condicionais & Pipeline) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Orçamentos em Aberto</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-1">
            {formatCurrencyBRL(metrics.pipelineValue)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {metrics.totalCount} proposta(s) registrada(s)
          </p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Malinhas Condicionais Ativas</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {metrics.condicionalCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Peças fora da loja p/ prova</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">P.A. Médio das Propostas</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
            {metrics.avgPA} peças
          </p>
          <p className="text-xs text-zinc-500 mt-1">Meta Colcci/Reserva: ≥ 2,40 pçs</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Convertidos em Venda</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {metrics.convertedCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Faturamento fechado no PDV/Crediário</p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar cliente, código ORC, coleção..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white placeholder:text-zinc-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'todos' | QuoteStatus);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
          >
            <option value="todos">Todos os status</option>
            {(Object.keys(STATUS_LABELS) as QuoteStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setCondicionalOnly((v) => !v);
              setPage(1);
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              condicionalOnly
                ? 'bg-amber-400 text-black border-amber-400'
                : 'bg-[#18181B] text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Somente Malinhas Condicionais
          </button>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo Orçamento / Malinha VIP
        </button>
      </div>

      {/* Quotes List */}
      <div className="space-y-3">
        {paginated.length === 0 ? (
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
            Nenhum orçamento ou condicional encontrado com os filtros selecionados.
          </div>
        ) : (
          paginated.map((q) => {
            const waText = `Olá, ${q.clientName}! Segue sua seleção ${
              q.isCondicional ? 'em Malinha Condicional VIP' : 'de Orçamento'
            } (${q.quoteCode}) da ${businessName}: ${q.itemsSummary}. Total: ${formatCurrencyBRL(
              q.totalAmount
            )} em até ${q.installmentsCount}x (${q.paymentPlan.toUpperCase()}). Validade até ${formatDateBR(
              q.validUntil
            )}.`;
            const waUrl = buildWhatsappLink(q.clientWhatsapp, waText);

            return (
              <div
                key={q.id}
                className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="font-mono font-bold text-amber-400">{q.quoteCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.isCondicional ? 'Malinha Condicional VIP' : 'Orçamento Look'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.collectionName}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          q.status === 'convertido'
                            ? 'text-emerald-400'
                            : q.status === 'aprovado'
                              ? 'text-amber-400'
                              : q.status === 'recusado'
                                ? 'text-red-400'
                                : 'text-zinc-200'
                        }`}
                      >
                        {STATUS_LABELS[q.status]}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">{q.clientName}</h3>
                    <p className="text-xs text-zinc-300">{q.itemsSummary}</p>
                    <p className="text-xs text-zinc-500">
                      Consultora: {q.sellerName} · {q.roomLabel} · P.A.: {q.itemsCount} peça(s) · Validade:{' '}
                      {formatDateBR(q.validUntil)}
                    </p>
                  </div>

                  <div className="text-left lg:text-right shrink-0 space-y-1">
                    <div className="font-mono tabular-nums text-xl font-bold text-white">
                      {formatCurrencyBRL(q.totalAmount)}
                    </div>
                    <div className="text-xs text-zinc-400 font-mono">
                      {q.paymentPlan.toUpperCase()} · {q.installmentsCount}x de{' '}
                      {formatCurrencyBRL(q.totalAmount / Math.max(1, q.installmentsCount))}
                    </div>
                    {q.discountAmount > 0 && (
                      <div className="text-xs text-emerald-400 font-mono">
                        Desconto: -{formatCurrencyBRL(q.discountAmount)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={q.status}
                      onChange={(e) => onUpdateStatus(q.id, e.target.value as QuoteStatus)}
                      className="px-2.5 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
                    >
                      {(Object.keys(STATUS_LABELS) as QuoteStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => handleDownloadQuotePdf(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-zinc-700 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                      PDF
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-300 bg-[#18181B] border border-zinc-800 hover:border-emerald-700 rounded-lg"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Enviar WhatsApp
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await onScheduleFittingFromQuote(q);
                        setFeedback(`Atendimento VIP agendado para ${q.clientName}.`);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Agendar Atendimento
                    </button>

                    {q.status !== 'convertido' && (
                      <button
                        type="button"
                        onClick={() => onConvertQuoteToNote(q)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Converter em Promissória
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(q)}
                      className="p-1.5 text-zinc-400 hover:text-red-400 rounded-lg"
                      title="Excluir orçamento"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ListPaginationBar
        currentPage={page}
        totalItems={filtered.length}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
        itemLabel="orçamentos"
      />

      {/* Modal Novo Orçamento / Malinha VIP */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitQuote}
            className="bg-[#111114] border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 my-6"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-red-500" />
                <h3 className="font-display text-base font-bold text-white">
                  Novo Orçamento de Look ou Malinha Condicional VIP
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">Selecionar Cliente Cadastrada</label>
                <select
                  value={selectedClientId}
                  onChange={(e) => handleSelectClient(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  <option value="">-- Digitar cliente avulsa --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.preferredSize})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Nome da Cliente *</label>
                <input
                  required
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">WhatsApp</label>
                <input
                  type="text"
                  value={clientWhatsapp}
                  onChange={(e) => setClientWhatsapp(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Coleção / Marca Principal</label>
                <select
                  value={collectionName}
                  onChange={(e) => setCollectionName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  <option value="Colcci & Reserva · Outono/Inverno">Colcci &amp; Reserva · Outono/Inverno</option>
                  <option value="Colcci Jeans & L’Arte">Colcci Jeans &amp; L’Arte</option>
                  <option value="Reserva Urbano & Pima">Reserva Urbano &amp; Pima</option>
                  <option value="Toque Final Alfaiataria & Festa">Toque Final Alfaiataria &amp; Festa</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">Consultora Responsável</label>
                <select
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  {sellersList.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Catalog Selector */}
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Adicionar Peças do Catálogo (Colcci, Reserva, Toque Final)
                </span>
                <span className="font-mono text-zinc-400">P.A. atual: {pickedCount} peça(s)</span>
              </div>

              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleAddProductToBag(e.target.value);
                }}
                className="w-full px-3 py-2 bg-[#111114] border border-zinc-700 rounded-lg text-white"
              >
                <option value="">+ Selecionar peça do catálogo para incluir no look...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.brand || p.supplier || 'Boutique'} · {p.name} ({p.size}) —{' '}
                    {formatCurrencyBRL(p.salePrice)} [Est: {p.stockQty}]
                  </option>
                ))}
              </select>

              {pickedItems.length > 0 ? (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {pickedItems.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between gap-2 bg-[#111114] px-3 py-1.5 rounded-lg"
                    >
                      <span className="text-zinc-200 truncate">
                        {item.qty}x {item.product.name} ({item.product.size})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-amber-400">
                          {formatCurrencyBRL(item.product.salePrice * item.qty)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPickedItems((prev) =>
                              prev.filter((p) => p.product.id !== item.product.id)
                            )
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <input
                  type="text"
                  value={manualItemsText}
                  onChange={(e) => setManualItemsText(e.target.value)}
                  placeholder="Ou descreva manualmente as peças (ex.: Vestido Midi Colcci + Calça Reserva)..."
                  className="w-full px-3 py-2 bg-[#111114] border border-zinc-800 rounded-lg text-white"
                />
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">Pagamento</label>
                <select
                  value={paymentPlan}
                  onChange={(e) =>
                    setPaymentPlan(e.target.value as 'avista' | 'cartao' | 'promissoria')
                  }
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  <option value="promissoria">Promissória</option>
                  <option value="cartao">Cartão</option>
                  <option value="avista">À Vista / PIX</option>
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Parcelas</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={installmentsCount}
                  onChange={(e) => setInstallmentsCount(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Desconto (R$)</label>
                <input
                  type="number"
                  min={0}
                  step="10"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Validade / Devolução</label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-800 text-xs">
              <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCondicional}
                  onChange={(e) => setIsCondicional(e.target.checked)}
                  className="accent-red-600"
                />
                <span>Marcar como Malinha Condicional VIP (peças levadas para prova)</span>
              </label>

              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-amber-400 text-sm">
                  Total: {formatCurrencyBRL(pickedItems.length > 0 ? computedTotal : Math.max(0, 450 - discountAmount))}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar Orçamento'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir Orçamento / Condicional"
        entityLabel="Orçamentos & Malinha VIP"
        itemName={deleteTarget ? `${deleteTarget.quoteCode} · ${deleteTarget.clientName}` : ''}
        description="Esta ação remove permanentemente o orçamento registrado. Peças em estoque não serão alteradas."
        details={
          deleteTarget
            ? [
                { label: 'Valor Líquido', value: formatCurrencyBRL(deleteTarget.totalAmount), highlight: true },
                { label: 'Consultora', value: deleteTarget.sellerName },
              ]
            : []
        }
        isConfirming={deleting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteQuote(deleteTarget.id);
            setDeleteTarget(null);
            setFeedback('Orçamento excluído.');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
};
