import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Columns2,
  Eye,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  BoutiqueLookbookItem,
  LookbookStage,
} from '../types/finance';
import {
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  todayISO,
} from '../lib/financeEngine';

interface LookbookMediaViewProps {
  businessName: string;
  lookbooks: BoutiqueLookbookItem[];
  clients: BoutiqueClient[];
  sellersList: string[];
  onCreateLook: (
    input: Omit<BoutiqueLookbookItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateStage: (lookId: string, stage: LookbookStage) => Promise<void>;
  onDeleteLook: (lookId: string) => Promise<void>;
}

const STAGE_LABELS: Record<LookbookStage, string> = {
  sugestao_look: 'Sugestão de Estilo',
  prova_vip: 'Em Prova VIP',
  aprovado_final: 'Look Aprovado',
};

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Falha ao ler arquivo de imagem.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Contexto gráfico indisponível.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let quality = 0.72;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > 320_000 && quality > 0.35) {
          quality -= 0.1;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(out);
      };
      img.onerror = () => reject(new Error('Imagem inválida ou formato não suportado.'));
      img.src = src;
    };
    reader.onerror = () => reject(new Error('Não foi possível abrir o arquivo.'));
    reader.readAsDataURL(file);
  });
}

function generateBoutiqueLookCardSvgDataUrl(params: {
  title: string;
  collection: string;
  size: string;
  valueBRL: string;
}): string {
  const safeTitle = params.title.slice(0, 34).replace(/[<>&"]/g, '');
  const safeCol = params.collection.slice(0, 26).replace(/[<>&"]/g, '');
  const safeSize = params.size.slice(0, 14).replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#111114"/>
        <stop offset="100%" stop-color="#1c0d11"/>
      </linearGradient>
    </defs>
    <rect width="600" height="420" fill="url(#bg)"/>
    <rect x="20" y="20" width="560" height="380" rx="16" fill="none" stroke="#D4AF37" stroke-opacity="0.45" stroke-width="2"/>
    <text x="48" y="72" fill="#D4AF37" font-family="sans-serif" font-size="16" font-weight="700" letter-spacing="3">TOQUE FINAL BOUTIQUE · LOOKBOOK</text>
    <path d="M260 120 L340 120 L375 170 L345 186 L330 164 L330 290 L270 290 L270 164 L255 186 L225 170 Z" fill="#DC2626" fill-opacity="0.22" stroke="#F3D372" stroke-width="2.5"/>
    <text x="300" y="332" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="700">${safeTitle}</text>
    <text x="300" y="365" text-anchor="middle" fill="#A1A1AA" font-family="sans-serif" font-size="15">${safeCol} · Tam ${safeSize} · ${params.valueBRL}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const LookbookMediaView: React.FC<LookbookMediaViewProps> = ({
  businessName,
  lookbooks,
  clients,
  sellersList,
  onCreateLook,
  onUpdateStage,
  onDeleteLook,
}) => {
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'todos' | LookbookStage>('todos');
  const [clientFilter, setClientFilter] = useState('todos');

  const [compareMode, setCompareMode] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState('');
  const [compareRightId, setCompareRightId] = useState('');
  const [previewLook, setPreviewLook] = useState<BoutiqueLookbookItem | null>(null);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [collectionName, setCollectionName] = useState('Colcci');
  const [stage, setStage] = useState<LookbookStage>('sugestao_look');
  const [title, setTitle] = useState('');
  const [size, setSize] = useState('M / 38');
  const [estimatedValue, setEstimatedValue] = useState('780');
  const [sellerName, setSellerName] = useState(sellersList[0] || 'Amanda Ribeiro');
  const [date, setDate] = useState(todayISO());
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredLooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...lookbooks]
      .filter((item) => {
        if (stageFilter !== 'todos' && item.stage !== stageFilter) return false;
        if (clientFilter !== 'todos' && item.clientName !== clientFilter) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.clientName.toLowerCase().includes(q) ||
          item.collectionName.toLowerCase().includes(q) ||
          item.sellerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [lookbooks, search, stageFilter, clientFilter]);

  const compareLeft = lookbooks.find((l) => l.id === compareLeftId) || filteredLooks[0] || null;
  const compareRight = lookbooks.find((l) => l.id === compareRightId) || filteredLooks[1] || filteredLooks[0] || null;

  const uniqueClientNames = useMemo(
    () => Array.from(new Set(lookbooks.map((l) => l.clientName))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [lookbooks]
  );

  const handleSelectClient = (id: string) => {
    setClientId(id);
    const found = clients.find((c) => c.id === id);
    if (found) {
      setClientName(found.name);
      if (found.preferredSize) setSize(found.preferredSize);
    }
  };

  const handleUploadImage = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao processar foto do look.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !clientName.trim()) {
      setFormError('Informe o título do look e a cliente.');
      return;
    }
    const finalImage =
      imageDataUrl ||
      generateBoutiqueLookCardSvgDataUrl({
        title: title.trim(),
        collection: collectionName,
        size: size.trim() || 'M',
        valueBRL: formatCurrencyBRL(Number(estimatedValue) || 0),
      });

    setSaving(true);
    try {
      await onCreateLook({
        clientId,
        clientName: clientName.trim(),
        collectionName: collectionName.trim() || 'Toque Final Exclusivo',
        stage,
        title: title.trim(),
        size: size.trim() || 'M / 38',
        estimatedValue: Math.max(0, Number(estimatedValue) || 0),
        sellerName: sellerName.trim() || 'Consultora Toque Final',
        date,
        imageDataUrl: finalImage,
        notes: notes.trim(),
      });
      setTitle('');
      setNotes('');
      setImageDataUrl('');
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Camera className="w-4 h-4" />
            <span>Lookbook VIP &amp; Mídia de Estilo</span>
          </div>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Galeria de Looks, Curadoria &amp; Comparativo Antes / Depois
          </h2>
          <p className="text-xs text-zinc-400">
            Registre combinações Colcci, Reserva e peças exclusivas provadas por cada cliente e compare estilos lado a lado.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setCompareMode((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              compareMode
                ? 'bg-amber-400 text-black border-amber-400'
                : 'bg-[#18181B] text-zinc-200 border-zinc-700 hover:border-amber-400'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            {compareMode ? 'Fechar Comparador' : 'Comparar Antes / Depois'}
          </button>
          <button
            type="button"
            onClick={() => setShowForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Look VIP
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Looks na Galeria</p>
          <p className="font-mono text-2xl font-bold text-white mt-1">{lookbooks.length}</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Sugestões de Estilo</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1">
            {lookbooks.filter((l) => l.stage === 'sugestao_look').length}
          </p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Em Prova VIP</p>
          <p className="font-mono text-2xl font-bold text-red-400 mt-1">
            {lookbooks.filter((l) => l.stage === 'prova_vip').length}
          </p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Looks Aprovados</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1">
            {lookbooks.filter((l) => l.stage === 'aprovado_final').length}
          </p>
        </div>
      </div>

      {/* Side-by-Side Comparison Panel */}
      {compareMode && lookbooks.length >= 1 && (
        <section className="bg-[#111114] border border-amber-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
              <Columns2 className="w-4 h-4" />
              Comparador Visual Lado a Lado (Antes / Depois)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { label: 'Look A (Referência / Antes)', item: compareLeft, setter: setCompareLeftId },
              { label: 'Look B (Proposta / Depois)', item: compareRight, setter: setCompareRightId },
            ].map((slot, idx) => (
              <div key={idx} className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-300">{slot.label}</span>
                  <select
                    value={slot.item?.id || ''}
                    onChange={(e) => slot.setter(e.target.value)}
                    className="px-2.5 py-1 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white max-w-[220px]"
                  >
                    {lookbooks.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.clientName} — {l.title}
                      </option>
                    ))}
                  </select>
                </div>
                {slot.item && (
                  <>
                    <div className="aspect-[4/3] rounded-lg overflow-hidden bg-black/50 border border-zinc-800">
                      <img
                        src={slot.item.imageDataUrl}
                        alt={slot.item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-white">{slot.item.title}</p>
                        <p className="text-zinc-400">
                          {slot.item.collectionName} · Tam {slot.item.size} · {STAGE_LABELS[slot.item.stage]}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-amber-400">
                        {formatCurrencyBRL(slot.item.estimatedValue)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* New Look Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Registrar Novo Look / Foto de Prova VIP
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-zinc-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-3 bg-red-950/50 border border-red-800 rounded-lg text-xs text-red-200">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-zinc-400 block mb-1">Selecionar Cliente</label>
              <select
                value={clientId}
                onChange={(e) => handleSelectClient(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="">-- Digitar manualmente --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.preferredSize})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Nome da Cliente *</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex: Juliana Lima"
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Título do Look *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Blazer Alfaiataria + Calça Pantalona"
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="text-zinc-400 block mb-1">Marca / Coleção</label>
              <select
                value={collectionName}
                onChange={(e) => setCollectionName(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="Colcci">Colcci</option>
                <option value="Reserva">Reserva</option>
                <option value="Toque Final Exclusivo">Toque Final Exclusivo</option>
                <option value="Festa & Alfaiataria">Festa &amp; Alfaiataria</option>
              </select>
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Etapa</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as LookbookStage)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="sugestao_look">Sugestão de Estilo</option>
                <option value="prova_vip">Em Prova VIP</option>
                <option value="aprovado_final">Look Aprovado</option>
              </select>
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Tamanho</label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Valor Look (R$)</label>
              <input
                type="number"
                min={0}
                step="10"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
            <div>
              <label className="text-zinc-400 block mb-1">Data / Consultora</label>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-32 px-2 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
                <input
                  type="text"
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <label className="flex items-center justify-center gap-2 p-4 border border-dashed border-amber-500/40 rounded-xl bg-[#18181B] hover:border-amber-400 cursor-pointer text-xs text-zinc-300">
              <Upload className="w-4 h-4 text-amber-400" />
              <span>
                {imageDataUrl
                  ? 'Foto carregada e comprimida! Clique para trocar'
                  : 'Enviar foto do look / produção (opcional — gera cartão visual automático se vazio)'}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleUploadImage(e.target.files?.[0])}
              />
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas de caimento, combinações sugeridas, acessórios..."
              className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs bg-zinc-800 text-zinc-300 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Salvando Look...' : 'Salvar no Lookbook'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar look por título, cliente, coleção ou consultora..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          />
        </div>
        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
        >
          <option value="todos">Todas as clientes</option>
          {uniqueClientNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'todos' | LookbookStage)}
          className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
        >
          <option value="todos">Todas as etapas</option>
          <option value="sugestao_look">Sugestão de Estilo</option>
          <option value="prova_vip">Em Prova VIP</option>
          <option value="aprovado_final">Look Aprovado</option>
        </select>
      </div>

      {/* Lookbook Grid */}
      {filteredLooks.length === 0 ? (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-12 text-center space-y-2">
          <Camera className="w-8 h-8 text-amber-400 mx-auto" />
          <p className="text-sm font-semibold text-white">Nenhum look registrado ainda</p>
          <p className="text-xs text-zinc-400">
            Clique em &ldquo;Novo Look VIP&rdquo; para criar curadorias de Colcci, Reserva e looks provados pelas clientes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredLooks.map((item) => {
            const matchedClient = clients.find(
              (c) =>
                c.id === item.clientId ||
                c.name.trim().toLowerCase() === item.clientName.trim().toLowerCase()
            );
            const waMsg = `Olá, ${item.clientName.split(' ')[0]}! Separei este look da ${item.collectionName} (${item.title}, tam ${item.size}) na ${businessName} pensando no seu caimento. Quer agendar uma prova VIP?`;
            return (
              <div
                key={item.id}
                className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-black/60 border-b border-zinc-800 overflow-hidden group">
                    <img
                      src={item.imageDataUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPreviewLook(item)}
                      className="absolute top-2.5 right-2.5 p-2 rounded-lg bg-black/75 text-white hover:bg-red-600 transition-colors"
                      title="Ampliar imagem"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                          {item.collectionName}
                        </span>
                        <h3 className="font-display text-sm font-bold text-white leading-snug">
                          {item.title}
                        </h3>
                      </div>
                      <span className="font-mono text-xs font-bold text-emerald-400 shrink-0">
                        {formatCurrencyBRL(item.estimatedValue)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      Cliente: <strong className="text-zinc-200">{item.clientName}</strong> · Tam{' '}
                      <span className="font-mono text-white">{item.size}</span>
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {formatDateBR(item.date)} · Consultora: {item.sellerName}
                    </p>
                    {item.notes && <p className="text-xs text-zinc-300 line-clamp-2">{item.notes}</p>}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-zinc-800 bg-[#141418] flex items-center justify-between gap-2">
                  <select
                    value={item.stage}
                    onChange={(e) => void onUpdateStage(item.id, e.target.value as LookbookStage)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                  >
                    <option value="sugestao_look">Sugestão de Estilo</option>
                    <option value="prova_vip">Em Prova VIP</option>
                    <option value="aprovado_final">Look Aprovado</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    {matchedClient?.whatsapp && (
                      <a
                        href={buildWhatsappLink(matchedClient.whatsapp, waMsg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                        title="Enviar Look no WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteLook(item.id)}
                      className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-zinc-800 rounded-lg"
                      title="Excluir Look"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal */}
      {previewLook && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#111114] border border-amber-500/40 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <h4 className="font-display text-sm font-bold text-white">{previewLook.title}</h4>
                <p className="text-xs text-zinc-400">
                  {previewLook.clientName} · {previewLook.collectionName} · Tam {previewLook.size}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLook(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-black flex items-center justify-center max-h-[70vh]">
              <img
                src={previewLook.imageDataUrl}
                alt={previewLook.title}
                className="max-h-[64vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
