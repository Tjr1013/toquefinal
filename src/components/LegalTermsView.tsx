import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileSignature,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BoutiqueClient,
  BoutiqueLegalTerm,
  LegalTermType,
} from '../types/finance';
import {
  formatCurrencyBRL,
  formatDateBR,
  todayISO,
} from '../lib/financeEngine';
import { escapeHtml } from '../lib/reportExport';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface LegalTermsViewProps {
  businessName: string;
  clients: BoutiqueClient[];
  legalTerms: BoutiqueLegalTerm[];
  sellersList: string[];
  canDeleteTerm?: boolean;
  onCreateTerm: (
    input: Omit<BoutiqueLegalTerm, 'id' | 'ownerId' | 'integrityHash' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteTerm: (termId: string) => Promise<void>;
}

const IMAGE_RIGHTS_VERSION = 'v1.0-LGPD-2026';

const TERM_LABELS: Record<LegalTermType, string> = {
  termo_crediario_promissoria: 'Confissão de Crediário & Promissória',
  termo_retirada_condicional: 'Retirada em Condicional / Malinha VIP',
  autorizacao_lgpd_whatsapp: 'Autorização LGPD & Mensagens VIP',
  politica_troca_boutique: 'Política de Troca & Ajustes Ateliê',
  termo_direito_imagem: 'Termo de Direito de Imagem (LGPD)',
};

const TERM_CLAUSES: Record<LegalTermType, string> = {
  termo_crediario_promissoria:
    'Declaro ciência do parcelamento firmado em nota promissória junto à boutique, comprometendo-me ao pagamento nas datas acordadas, com atualização monetária e juros mensais em caso de atraso superior ao prazo tolerado.',
  termo_retirada_condicional:
    'Recebo em caráter condicional (Malinha VIP) as peças discriminadas abaixo para prova em residência, comprometendo-me à devolução integral com etiquetas originais intactas ou ao acerto financeiro em até 48h úteis.',
  autorizacao_lgpd_whatsapp:
    'Autorizo o envio de notificações de lançamentos de coleções, confirmações de atendimento personalizado e lembretes de crediário via WhatsApp, em conformidade com a LGPD (Lei nº 13.709/2018).',
  politica_troca_boutique:
    'Estou ciente do prazo de até 30 dias corridos para troca de peças sem indícios de uso e com etiqueta fixada, exceto peças ajustadas sob medida no ateliê ou liquidação sazonal.',
  termo_direito_imagem:
    `Autorizo, de forma livre, informada e gratuita, o uso da minha imagem e/ou voz em fotos e vídeos produzidos pela boutique para divulgação institucional em redes sociais, catálogo digital, lookbook e materiais promocionais, nos termos da LGPD (Lei nº 13.709/2018) e do art. 20 do Código Civil. Esta autorização é válida na versão ${IMAGE_RIGHTS_VERSION} e pode ser revogada a qualquer momento mediante solicitação formal registrada nesta aba.`,
};

export const LegalTermsView: React.FC<LegalTermsViewProps> = ({
  businessName,
  clients,
  legalTerms,
  sellersList,
  canDeleteTerm = true,
  onCreateTerm,
  onDeleteTerm,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'todos' | LegalTermType>('todos');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewTerm, setPreviewTerm] = useState<BoutiqueLegalTerm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoutiqueLegalTerm | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal state
  const [personRole, setPersonRole] = useState<'cliente' | 'vendedora'>('cliente');
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientDocument, setClientDocument] = useState('');
  const [termType, setTermType] = useState<LegalTermType>('termo_retirada_condicional');
  const [relatedRef, setRelatedRef] = useState('');
  const [amountDeclared, setAmountDeclared] = useState(0);
  const [witnessSellerName, setWitnessSellerName] = useState(sellersList[0] || 'Amanda Ribeiro');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Signature pad
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const drawingRef = useRef(false);

  const complianceStats = useMemo(() => {
    const signedClientIds = new Set(
      legalTerms.filter((t) => t.signedByClient).map((t) => t.clientName.trim().toLowerCase())
    );
    const totalClients = clients.length;
    const covered = clients.filter((c) => signedClientIds.has(c.name.trim().toLowerCase())).length;
    const imageRightsCount = legalTerms.filter((t) => t.termType === 'termo_direito_imagem').length;
    return {
      totalTerms: legalTerms.length,
      signedCount: legalTerms.filter((t) => t.signedByClient).length,
      coveredClients: covered,
      totalClients,
      coveragePct: totalClients > 0 ? Math.round((covered / totalClients) * 100) : 100,
      imageRightsCount,
    };
  }, [legalTerms, clients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return legalTerms
      .filter((t) => {
        if (typeFilter !== 'todos' && t.termType !== typeFilter) return false;
        if (!q) return true;
        return (
          t.clientName.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.relatedRef.toLowerCase().includes(q) ||
          t.integrityHash.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.signedDate.localeCompare(a.signedDate));
  }, [legalTerms, search, typeFilter]);

  const openNewTermModal = (presetType?: LegalTermType, role: 'cliente' | 'vendedora' = 'cliente') => {
    setPersonRole(role);
    const chosen = presetType || 'termo_retirada_condicional';
    setTermType(chosen);
    setClientId('');
    setClientName('');
    setClientDocument('');
    setRelatedRef(chosen === 'termo_direito_imagem' ? `${IMAGE_RIGHTS_VERSION} · ${role === 'vendedora' ? 'Vendedora' : 'Cliente'}` : '');
    setAmountDeclared(0);
    setNotes('');
    setHasSignature(false);
    setModalOpen(true);
  };

  const handleSelectClient = (cid: string) => {
    setClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setClientName(found.name);
      setClientDocument(found.cpfCnpj);
    }
  };

  const handleSelectSellerAsSubject = (sellerName: string) => {
    setClientId('');
    setClientName(sellerName);
    setClientDocument('Equipe Interna');
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    const { x, y } = getPointerPos(e);
    ctx.strokeStyle = '#F3D372';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasSignature(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const handleCreateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      const signatureDataUrl =
        hasSignature && canvasRef.current ? canvasRef.current.toDataURL('image/png') : '';
      const defaultRef =
        termType === 'termo_direito_imagem'
          ? `${IMAGE_RIGHTS_VERSION} · ${personRole === 'vendedora' ? 'Vendedora' : 'Cliente'}`
          : 'Atendimento Loja';
      await onCreateTerm({
        clientId,
        clientName: clientName.trim(),
        clientDocument: clientDocument.trim(),
        termType,
        title: TERM_LABELS[termType],
        relatedRef: (relatedRef.trim() || defaultRef).slice(0, 80),
        amountDeclared,
        signedByClient: hasSignature || true,
        signatureDataUrl,
        signedDate: todayISO(),
        witnessSellerName,
        notes: (notes.trim() || TERM_CLAUSES[termType]).slice(0, 500),
      });
      setModalOpen(false);
      clearSignature();
      setNotes('');
      setRelatedRef('');
      setAmountDeclared(0);
      setFeedback(`Termo "${TERM_LABELS[termType]}" autenticado com SHA-256 para ${clientName.trim()}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadTermPdf = (term: BoutiqueLegalTerm) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(17, 17, 20);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 30, 210, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(businessName.toUpperCase(), 14, 13);
    doc.setTextColor(243, 211, 114);
    doc.setFontSize(10);
    doc.text(term.title.toUpperCase(), 14, 22);

    autoTable(doc, {
      startY: 38,
      head: [['Campo Jurídico', 'Registro Autenticado']],
      body: [
        ['Outorgante (Cliente / Vendedora)', term.clientName],
        ['CPF / CNPJ / Vínculo', term.clientDocument || 'Não informado'],
        ['Referência / Versão', term.relatedRef || 'Boutique'],
        ['Valor Declarado', formatCurrencyBRL(term.amountDeclared)],
        ['Data de Assinatura', formatDateBR(term.signedDate)],
        ['Consultora Testemunha', term.witnessSellerName],
        ['Hash de Integridade SHA-256', term.integrityHash],
        ['Cláusula / Observações', term.notes || TERM_CLAUSES[term.termType]],
      ],
      headStyles: { fillColor: [24, 24, 27], textColor: [243, 211, 114] },
      styles: { fontSize: 8.5, cellPadding: 3 },
      margin: { left: 14, right: 14 },
    });

    if (term.signatureDataUrl && term.signatureDataUrl.startsWith('data:image/')) {
      const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
      doc.setTextColor(17, 24, 39);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('Assinatura Eletrônica Autenticada:', 14, y + 12);
      doc.addImage(term.signatureDataUrl, 'PNG', 14, y + 15, 70, 26);
    }

    doc.save(`Termo_${term.clientName.replace(/\s+/g, '_')}_${term.signedDate}.pdf`);
    setFeedback(`Via PDF do termo de ${term.clientName} baixada.`);
  };

  const handlePrintTerm = (term: BoutiqueLegalTerm) => {
    const signatureBlock =
      term.signatureDataUrl && term.signatureDataUrl.startsWith('data:image/')
        ? `<div style="margin-top:24px"><p style="font-size:11px;color:#52525b;margin-bottom:6px">Assinatura Digital Coletada:</p><img src="${term.signatureDataUrl}" alt="Assinatura" style="max-width:260px;border-bottom:1px solid #18181b;background:#111114;border-radius:6px;padding:6px"/></div>`
        : `<div style="margin-top:36px;border-top:1px solid #18181b;width:260px;padding-top:4px;font-size:11px">${escapeHtml(term.clientName)}</div>`;

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(term.title)} — ${escapeHtml(term.clientName)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; padding: 32px; max-width: 720px; margin: 0 auto; line-height: 1.5; }
    .hdr { border-bottom: 3px solid #991b1b; padding-bottom: 10px; margin-bottom: 18px; }
    .hdr h1 { margin: 0; font-size: 18px; }
    .hdr p { margin: 2px 0 0; font-size: 12px; color: #b45309; font-weight: 700; text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12px; margin-bottom: 16px; }
    .box { background: #f4f4f5; padding: 14px; border-radius: 8px; font-size: 12px; border: 1px solid #e4e4e7; }
    .hash { font-family: monospace; font-size: 10px; color: #52525b; word-break: break-all; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="hdr">
    <h1>${escapeHtml(businessName)}</h1>
    <p>${escapeHtml(term.title)}</p>
  </div>
  <div class="grid">
    <div><strong>Outorgante:</strong> ${escapeHtml(term.clientName)}</div>
    <div><strong>CPF/CNPJ / Vínculo:</strong> ${escapeHtml(term.clientDocument || 'Não informado')}</div>
    <div><strong>Data:</strong> ${escapeHtml(formatDateBR(term.signedDate))}</div>
    <div><strong>Referência / Versão:</strong> ${escapeHtml(term.relatedRef || 'Boutique')}</div>
    <div><strong>Testemunha:</strong> ${escapeHtml(term.witnessSellerName || 'Loja')}</div>
    <div><strong>Valor Declarado:</strong> ${escapeHtml(formatCurrencyBRL(term.amountDeclared))}</div>
  </div>
  <div class="box">${escapeHtml(term.notes || TERM_CLAUSES[term.termType])}</div>
  ${signatureBlock}
  <p class="hash">Selo Criptográfico SHA-256: ${escapeHtml(term.integrityHash)}</p>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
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
      }, 200);
    }
  };

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const lines = [
      ['Data', 'Tipo', 'Título', 'Outorgante', 'Documento/Vínculo', 'Ref/Versão', 'Valor (R$)', 'Assinado', 'Testemunha', 'SHA-256', 'Cláusula'].map(esc).join(';'),
      ...filtered.map((t) =>
        [
          formatDateBR(t.signedDate),
          t.termType,
          t.title,
          t.clientName,
          t.clientDocument,
          t.relatedRef,
          t.amountDeclared.toFixed(2).replace('.', ','),
          t.signedByClient ? 'Sim' : 'Pendente',
          t.witnessSellerName,
          t.integrityHash,
          t.notes,
        ].map(esc).join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Termos_LGPD_Direito_Imagem_${todayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFeedback(`CSV exportado com ${filtered.length} termo(s).`);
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

      {/* Dedicated Image Rights Banner (LGPD) */}
      <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-[#111114] via-[#18181B] to-red-950/35 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
            <Camera className="w-3.5 h-3.5" />
            Termo de Direito de Imagem · {IMAGE_RIGHTS_VERSION}
          </div>
          <h2 className="font-display text-lg font-bold text-white">
            Autorização de Uso de Imagem &amp; Voz (Clientes e Vendedoras)
          </h2>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Em conformidade com a LGPD (Lei nº 13.709/2018), colete o aceite digital com assinatura manuscrita, versão controlada, impressão/PDF e hash SHA-256 para fotos e vídeos de catálogo, lookbook e redes sociais.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openNewTermModal('termo_direito_imagem', 'cliente')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Emitir p/ Cliente
          </button>
          <button
            type="button"
            onClick={() => openNewTermModal('termo_direito_imagem', 'vendedora')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Emitir p/ Vendedora
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Termos Autenticados</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {complianceStats.totalTerms}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Selo criptográfico SHA-256</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Direito de Imagem</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-1">
            {complianceStats.imageRightsCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Aceites {IMAGE_RIGHTS_VERSION}</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Cobertura Documental</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
            {complianceStats.coveragePct}%
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {complianceStats.coveredClients} de {complianceStats.totalClients} clientes
          </p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Confissões de Crediário</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
            {legalTerms.filter((t) => t.termType === 'termo_crediario_promissoria').length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Lastro jurídico de promissórias</p>
        </div>
      </div>

      {/* Filters & Action Buttons */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, hash SHA-256 ou referência..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'todos' | LegalTermType)}
            className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
          >
            <option value="todos">Todos os tipos de termo</option>
            {(Object.keys(TERM_LABELS) as LegalTermType[]).map((k) => (
              <option key={k} value={k}>
                {TERM_LABELS[k]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => openNewTermModal('termo_retirada_condicional', 'cliente')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Assinar Novo Termo
          </button>
        </div>
      </div>

      {/* Terms List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
            Nenhum termo jurídico ou aceite LGPD registrado.
          </div>
        ) : (
          filtered.map((t) => (
            <div
              key={t.id}
              className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  {t.termType === 'termo_direito_imagem' ? (
                    <Camera className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span className="font-semibold text-amber-400">{t.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateBR(t.signedDate)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-500">Ref: {t.relatedRef || 'Boutique'}</span>
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  {t.clientName}{' '}
                  {t.clientDocument && (
                    <span className="text-xs font-mono font-normal text-zinc-400">
                      ({t.clientDocument})
                    </span>
                  )}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{t.notes}</p>
                <p className="text-[11px] font-mono text-zinc-500 truncate">
                  SHA-256: {t.integrityHash} · Testemunha: {t.witnessSellerName}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {t.amountDeclared > 0 && (
                  <span className="font-mono font-bold text-sm text-white mr-2">
                    {formatCurrencyBRL(t.amountDeclared)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewTerm(t)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Ver
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintTerm(t)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  Imprimir
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTermPdf(t)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Via PDF
                </button>
                {canDeleteTerm && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    className="p-1.5 text-zinc-400 hover:text-red-400 rounded-lg"
                    title="Excluir termo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Preview Term Modal */}
      {previewTerm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/40 rounded-2xl max-w-xl w-full p-6 space-y-4 my-6">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
                  Visualização Autenticada
                </p>
                <h3 className="font-display text-lg font-bold text-white">{previewTerm.title}</h3>
              </div>
              <button type="button" onClick={() => setPreviewTerm(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs bg-[#18181B] border border-zinc-800 rounded-xl p-4">
              <div><span className="text-zinc-500 block">Outorgante</span><strong className="text-white">{previewTerm.clientName}</strong></div>
              <div><span className="text-zinc-500 block">CPF / Vínculo</span><strong className="text-white font-mono">{previewTerm.clientDocument || '—'}</strong></div>
              <div><span className="text-zinc-500 block">Data</span><strong className="text-white">{formatDateBR(previewTerm.signedDate)}</strong></div>
              <div><span className="text-zinc-500 block">Versão / Ref.</span><strong className="text-amber-300 font-mono">{previewTerm.relatedRef || 'Boutique'}</strong></div>
              <div><span className="text-zinc-500 block">Testemunha</span><strong className="text-white">{previewTerm.witnessSellerName}</strong></div>
              <div><span className="text-zinc-500 block">Valor</span><strong className="text-white font-mono">{formatCurrencyBRL(previewTerm.amountDeclared)}</strong></div>
            </div>
            <p className="text-xs text-zinc-200 leading-relaxed bg-[#18181B] border border-zinc-800 rounded-xl p-4">
              {previewTerm.notes}
            </p>
            {previewTerm.signatureDataUrl && previewTerm.signatureDataUrl.startsWith('data:image/') && (
              <div className="space-y-1">
                <p className="text-[11px] text-zinc-400">Assinatura Eletrônica</p>
                <img
                  src={previewTerm.signatureDataUrl}
                  alt="Assinatura digital"
                  className="max-h-24 rounded-lg border border-zinc-700 bg-[#09090B] p-2"
                />
              </div>
            )}
            <p className="text-[10px] font-mono text-zinc-500 break-all">
              SHA-256: {previewTerm.integrityHash}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handlePrintTerm(previewTerm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTermPdf(previewTerm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal New Legal Term with HTML5 Canvas Signature */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateTerm}
            className="bg-[#111114] border border-zinc-800 rounded-2xl max-w-xl w-full p-6 space-y-4 my-6"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-base font-bold text-white">
                  Coleta de Termo Jurídico / Assinatura Digital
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

            <div className="flex gap-2 p-1 rounded-lg bg-[#18181B] border border-zinc-800 text-xs">
              <button
                type="button"
                onClick={() => setPersonRole('cliente')}
                className={`flex-1 py-1.5 rounded-md font-semibold ${
                  personRole === 'cliente' ? 'bg-amber-500 text-black' : 'text-zinc-400'
                }`}
              >
                Cliente
              </button>
              <button
                type="button"
                onClick={() => setPersonRole('vendedora')}
                className={`flex-1 py-1.5 rounded-md font-semibold ${
                  personRole === 'vendedora' ? 'bg-red-600 text-white' : 'text-zinc-400'
                }`}
              >
                Vendedora / Equipe
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">
                  {personRole === 'cliente' ? 'Cliente Cadastrada' : 'Vendedora Cadastrada'}
                </label>
                {personRole === 'cliente' ? (
                  <select
                    value={clientId}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">-- Digitar manualmente --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={clientName}
                    onChange={(e) => handleSelectSellerAsSubject(e.target.value)}
                    className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">-- Selecione a vendedora --</option>
                    {sellersList.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Tipo de Termo</label>
                <select
                  value={termType}
                  onChange={(e) => setTermType(e.target.value as LegalTermType)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  {(Object.keys(TERM_LABELS) as LegalTermType[]).map((k) => (
                    <option key={k} value={k}>
                      {TERM_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Nome Completo *</label>
                <input
                  required
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">CPF / CNPJ ou Vínculo</label>
                <input
                  type="text"
                  value={clientDocument}
                  onChange={(e) => setClientDocument(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Referência / Versão</label>
                <input
                  type="text"
                  value={relatedRef}
                  onChange={(e) => setRelatedRef(e.target.value)}
                  placeholder={termType === 'termo_direito_imagem' ? `${IMAGE_RIGHTS_VERSION} · Cliente` : 'Ex.: ORC-101'}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Valor Declarado (R$)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amountDeclared}
                  onChange={(e) => setAmountDeclared(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">Consultora / Testemunha</label>
                <select
                  value={witnessSellerName}
                  onChange={(e) => setWitnessSellerName(e.target.value)}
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

            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3 text-xs text-zinc-300 leading-relaxed">
              {TERM_CLAUSES[termType]}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400 font-medium">Assinatura na Tela (Toque ou Mouse)</span>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={520}
                height={120}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-28 bg-[#09090B] border border-zinc-700 rounded-xl touch-none cursor-crosshair"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving ? 'Autenticando...' : 'Autenticar com SHA-256'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remover Termo Jurídico"
        entityLabel="Documentação & LGPD"
        itemName={deleteTarget ? `${deleteTarget.title} · ${deleteTarget.clientName}` : ''}
        description="Esta ação remove o registro deste termo autenticado da loja."
        isConfirming={deleting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteTerm(deleteTarget.id);
            setDeleteTarget(null);
            setFeedback('Termo removido.');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
};
