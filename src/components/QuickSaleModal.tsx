import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  BoutiqueProduct,
  FinancialAccount,
  SalePaymentMethod,
} from '../types/finance';
import { addMonthsISO, formatCurrencyBRL, todayISO } from '../lib/financeEngine';
import { BoutiqueSaleInput } from '../lib/salesEngine';
import { computeVipDiscountAmount, resolveClientVipDiscount, VIP_TIER_MAP } from '../lib/vipLoyalty';
import { BarcodeScannerModal } from './BarcodeScannerModal';

export interface QuickSaleFormProps {
  products: BoutiqueProduct[];
  clients: BoutiqueClient[];
  accounts: FinancialAccount[];
  sellersList: string[];
  activeSellerDefault?: string;
  defaultInterestRate: number;
  defaultCardFeePercent?: number;
  defaultTaxPercent?: number;
  defaultCommissionPercent?: number;
  maxDiscountPercent?: number;
  onRecordSale: (input: BoutiqueSaleInput) => Promise<void>;
  onSuccess?: (summary: { clientName: string; totalBRL: number; paymentMethod: SalePaymentMethod }) => void;
  onCancel?: () => void;
  submitLabel?: string;
}

interface CartRow {
  product: BoutiqueProduct;
  quantity: number;
  unitPrice: number;
}

const PAYMENT_OPTIONS: { value: SalePaymentMethod; label: string }[] = [
  { value: 'pix', label: 'PIX' },
  { value: 'avista', label: 'Dinheiro / À Vista' },
  { value: 'cartao_debito', label: 'Cartão Débito' },
  { value: 'cartao', label: 'Cartão Crédito' },
  { value: 'promissoria', label: 'Crediário / Promissória' },
];

export const QuickSaleForm: React.FC<QuickSaleFormProps> = ({
  products,
  clients,
  accounts,
  sellersList,
  activeSellerDefault,
  defaultInterestRate,
  defaultCardFeePercent = 3.5,
  defaultTaxPercent = 6,
  defaultCommissionPercent = 5,
  maxDiscountPercent = 100,
  onRecordSale,
  onSuccess,
  onCancel,
  submitLabel = 'Concluir Venda & Baixar Estoque',
}) => {
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientDocument, setClientDocument] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [sellerName, setSellerName] = useState(activeSellerDefault || sellersList[0] || '');
  const [productSearch, setProductSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('pix');
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [manualDiscount, setManualDiscount] = useState('');
  const [applyVipAutoDiscount, setApplyVipAutoDiscount] = useState(true);
  const [downPayment, setDownPayment] = useState('');
  const [installmentsCount, setInstallmentsCount] = useState('2');
  const [firstDueDate, setFirstDueDate] = useState(addMonthsISO(todayISO(), 1));
  const [interestRateMonthly, setInterestRateMonthly] = useState(String(defaultInterestRate || 0));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const vipInfo = useMemo(() => resolveClientVipDiscount(selectedClient), [selectedClient]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          p.size.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [productSearch, products]);

  const subtotalBRL = useMemo(
    () => Number(cart.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0).toFixed(2)),
    [cart]
  );

  const vipDiscountBRL = useMemo(
    () =>
      applyVipAutoDiscount && vipInfo.discountPercent > 0
        ? computeVipDiscountAmount(subtotalBRL, vipInfo.discountPercent)
        : 0,
    [applyVipAutoDiscount, subtotalBRL, vipInfo.discountPercent]
  );

  const manualDiscountBRL = Math.max(0, Number(manualDiscount.replace(',', '.')) || 0);
  const totalDiscountBRL = Number((vipDiscountBRL + manualDiscountBRL).toFixed(2));
  const netBeforeEntryBRL = Number(Math.max(0, subtotalBRL - totalDiscountBRL).toFixed(2));
  const entryBRL =
    paymentMethod === 'promissoria'
      ? Math.min(netBeforeEntryBRL, Math.max(0, Number(downPayment.replace(',', '.')) || 0))
      : 0;
  const financedTotalBRL = Number(Math.max(0, netBeforeEntryBRL - entryBRL).toFixed(2));
  const parsedInstallments = Math.max(1, Math.min(120, Math.floor(Number(installmentsCount) || 1)));
  const installmentPreviewBRL = Number((financedTotalBRL / parsedInstallments).toFixed(2));
  const effectiveDiscountPct = subtotalBRL > 0 ? (totalDiscountBRL / subtotalBRL) * 100 : 0;

  const handleSelectClient = (clientId: string) => {
    setSelectedClientId(clientId);
    const found = clients.find((c) => c.id === clientId);
    if (found) {
      setClientName(found.name);
      setClientDocument(found.cpfCnpj || '');
      setClientPhone(found.whatsapp || '');
      setApplyVipAutoDiscount(true);
    } else {
      setClientDocument('');
      setClientPhone('');
    }
  };

  const addProductToCart = (product: BoutiqueProduct) => {
    setError(null);
    setSuccessMsg(null);
    if (product.stockQty <= 0) {
      setError(`A peça "${product.name}" está esgotada no estoque.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((r) => r.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stockQty) {
          setError(`Estoque máximo atingido para "${product.name}" (${product.stockQty} un.).`);
          return prev;
        }
        return prev.map((r) =>
          r.product.id === product.id ? { ...r, quantity: r.quantity + 1 } : r
        );
      }
      return [...prev, { product, quantity: 1, unitPrice: product.salePrice }];
    });
  };

  const handleBarcodeMatch = (code: string) => {
    setScannerOpen(false);
    const clean = code.trim().toLowerCase();
    const match = products.find(
      (p) =>
        (p.barcode || '').trim().toLowerCase() === clean ||
        p.sku.trim().toLowerCase() === clean
    );
    if (match) {
      addProductToCart(match);
    } else {
      setProductSearch(code);
      setError(`Nenhuma peça encontrada com o código "${code}".`);
    }
  };

  const updateCartQty = (productId: string, delta: number) => {
    setError(null);
    setCart((prev) =>
      prev
        .map((r) => {
          if (r.product.id !== productId) return r;
          const next = r.quantity + delta;
          if (next <= 0) return null;
          if (next > r.product.stockQty) {
            setError(`Estoque máximo disponível: ${r.product.stockQty} un.`);
            return r;
          }
          return { ...r, quantity: next };
        })
        .filter((item): item is CartRow => Boolean(item))
    );
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((r) => r.product.id !== productId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const resolvedName = clientName.trim() || selectedClient?.name || 'Cliente Balcão';
    if (cart.length === 0) {
      setError('Adicione ao menos uma peça ao carrinho.');
      return;
    }
    if (totalDiscountBRL >= subtotalBRL) {
      setError('O desconto total deve ser menor que o subtotal da venda.');
      return;
    }
    if (effectiveDiscountPct > maxDiscountPercent + 0.01) {
      setError(
        `Seu perfil permite desconto máximo de ${maxDiscountPercent}%. Solicitado: ${effectiveDiscountPct.toFixed(1)}%.`
      );
      return;
    }
    if (paymentMethod === 'promissoria' && financedTotalBRL <= 0) {
      setError('A entrada cobre todo o valor. Selecione PIX, Dinheiro ou Cartão.');
      return;
    }

    const vipNote =
      vipDiscountBRL > 0
        ? `Desconto VIP ${vipInfo.shortLabel} (-${formatCurrencyBRL(vipDiscountBRL)})`
        : '';
    const entryNote =
      entryBRL > 0 ? `Entrada registrada: ${formatCurrencyBRL(entryBRL)}` : '';
    const fullNotes = [vipNote, entryNote, notes.trim()].filter(Boolean).join(' · ');

    setSaving(true);
    try {
      await onRecordSale({
        clientId: selectedClient?.id,
        clientName: resolvedName,
        clientDocument: clientDocument.trim(),
        clientPhone: clientPhone.trim(),
        paymentMethod,
        accountId: accountId || accounts[0]?.id || '',
        sellerName: sellerName || undefined,
        installmentsCount: paymentMethod === 'promissoria' ? parsedInstallments : 1,
        firstDueDate: paymentMethod === 'promissoria' ? firstDueDate : todayISO(),
        interestRateMonthly: Math.max(0, Number(interestRateMonthly.replace(',', '.')) || 0),
        items: cart,
        discount: totalDiscountBRL,
        cardFeePercent: defaultCardFeePercent,
        taxPercent: defaultTaxPercent,
        commissionPercent: defaultCommissionPercent,
        notes: fullNotes,
      });

      setSuccessMsg(
        `Venda de ${formatCurrencyBRL(netBeforeEntryBRL)} para ${resolvedName} registrada com baixa de estoque e auditoria.`
      );
      setCart([]);
      setManualDiscount('');
      setDownPayment('');
      setNotes('');
      onSuccess?.({
        clientName: resolvedName,
        totalBRL: netBeforeEntryBRL,
        paymentMethod,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir a venda.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Client & Seller */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Cliente Cadastrada
          </label>
          <select
            value={selectedClientId}
            onChange={(e) => handleSelectClient(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            <option value="">Cliente Balcão / Avulsa</option>
            {clients.map((c) => {
              const tier = resolveClientVipDiscount(c);
              return (
                <option key={c.id} value={c.id}>
                  {c.name} {tier.discountPercent > 0 ? `(${tier.shortLabel})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Nome na Venda
          </label>
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Ex: Maria Clara (ou deixe Balcão)"
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Vendedora Responsável
          </label>
          <select
            value={sellerName}
            onChange={(e) => setSellerName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            {sellersList.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Automatic VIP Discount Banner */}
      {selectedClient && vipInfo.discountPercent > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-amber-200 font-semibold">
              Nível de Fidelidade: {VIP_TIER_MAP[vipInfo.tier].label}
            </span>
            <span className="text-zinc-300">
              — desconto automático de{' '}
              <strong className="text-amber-300">{formatCurrencyBRL(vipDiscountBRL)}</strong>
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={applyVipAutoDiscount}
              onChange={(e) => setApplyVipAutoDiscount(e.target.checked)}
              className="accent-amber-500"
            />
            Aplicar desconto VIP
          </label>
        </div>
      )}

      {/* Product Search & Barcode */}
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#0F0F12] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && productSearch.trim()) {
                  e.preventDefault();
                  const q = productSearch.trim().toLowerCase();
                  const exact = products.find(
                    (p) =>
                      (p.barcode || '').trim().toLowerCase() === q ||
                      p.sku.trim().toLowerCase() === q
                  );
                  if (exact) {
                    addProductToCart(exact);
                    setProductSearch('');
                  } else if (filteredProducts.length === 1) {
                    addProductToCart(filteredProducts[0]);
                    setProductSearch('');
                  }
                }
              }}
              placeholder="Buscar peça por nome, SKU, tamanho, cor ou código de barras..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4" />
            Ler Código
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
          {filteredProducts.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={p.stockQty <= 0}
              onClick={() => addProductToCart(p)}
              className="text-left rounded-lg border border-zinc-800 bg-[#18181B] hover:border-amber-400/50 disabled:opacity-40 p-2.5 transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {p.sku} · Tam {p.size} · {p.stockQty} un.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-amber-400 shrink-0">
                {formatCurrencyBRL(p.salePrice)}
              </span>
            </button>
          ))}
          {filteredProducts.length === 0 && (
            <p className="text-xs text-zinc-500 py-3 col-span-full text-center">
              Nenhuma peça encontrada para "{productSearch}".
            </p>
          )}
        </div>
      </div>

      {/* Cart Items */}
      <div className="rounded-xl border border-zinc-800 bg-[#111114] overflow-hidden">
        <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
            Itens Selecionados ({cart.reduce((s, r) => s + r.quantity, 0)})
          </span>
          <span className="font-mono text-white">Subtotal: {formatCurrencyBRL(subtotalBRL)}</span>
        </div>
        {cart.length === 0 ? (
          <p className="text-xs text-zinc-500 py-5 text-center">
            Clique em uma peça acima ou escaneie o código de barras para adicionar ao carrinho.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/80 max-h-48 overflow-y-auto">
            {cart.map((row) => (
              <div key={row.product.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{row.product.name}</p>
                  <p className="text-[11px] text-zinc-400">
                    {row.product.sku} · Tam {row.product.size} · {formatCurrencyBRL(row.unitPrice)} un.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-zinc-700 bg-[#18181B]">
                    <button
                      type="button"
                      onClick={() => updateCartQty(row.product.id, -1)}
                      className="p-1.5 text-zinc-300 hover:text-white"
                      aria-label="Diminuir quantidade"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-2.5 text-xs font-mono font-bold text-white">
                      {row.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(row.product.id, 1)}
                      className="p-1.5 text-zinc-300 hover:text-white"
                      aria-label="Aumentar quantidade"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-xs font-mono font-bold text-amber-300 w-24 text-right">
                    {formatCurrencyBRL(row.quantity * row.unitPrice)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCartItem(row.product.id)}
                    className="p-1.5 text-zinc-500 hover:text-red-400"
                    aria-label="Remover item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payment & Discounts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Forma de Pagamento
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            {PAYMENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Conta / Caixa
          </label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Desconto Extra (R$)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={manualDiscount}
            onChange={(e) => setManualDiscount(e.target.value)}
            placeholder="0,00"
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono focus:border-amber-400/60 focus:outline-none"
          />
        </div>

        <div className="rounded-xl border border-amber-500/40 bg-gradient-to-br from-red-950/50 to-[#18181B] px-3.5 py-2 flex flex-col justify-center">
          <span className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
            Total Líquido
          </span>
          <span className="text-lg font-mono font-bold text-white">
            {formatCurrencyBRL(netBeforeEntryBRL)}
          </span>
          {totalDiscountBRL > 0 && (
            <span className="text-[10px] text-amber-300/90">
              Desc. total: {formatCurrencyBRL(totalDiscountBRL)} ({effectiveDiscountPct.toFixed(1)}%)
            </span>
          )}
        </div>
      </div>

      {/* Promissory Installment Details */}
      {paymentMethod === 'promissoria' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-amber-500/30 bg-amber-950/15 p-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-amber-200">Entrada (R$)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={downPayment}
              onChange={(e) => setDownPayment(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-1.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-amber-200">Parcelas</label>
            <input
              type="number"
              min="1"
              max="120"
              value={installmentsCount}
              onChange={(e) => setInstallmentsCount(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-amber-200">1º Vencimento</label>
            <input
              type="date"
              value={firstDueDate}
              onChange={(e) => setFirstDueDate(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-amber-200">Juros / mês (%)</label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={interestRateMonthly}
              onChange={(e) => setInterestRateMonthly(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
            />
          </div>
          <p className="sm:col-span-4 text-[11px] text-amber-200/90">
            Saldo financiado: <strong>{formatCurrencyBRL(financedTotalBRL)}</strong> em{' '}
            <strong>{parsedInstallments}x de {formatCurrencyBRL(installmentPreviewBRL)}</strong>
            {entryBRL > 0 ? ` (com entrada registrada de ${formatCurrencyBRL(entryBRL)} na observação).` : '.'}
          </p>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Observações / Comprovante
        </label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ex: Embalagem para presente, NSU do cartão, observação de entrega..."
          className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
        />
      </div>

      <div className="flex flex-wrap justify-end gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
          >
            Fechar
          </button>
        )}
        <button
          type="submit"
          disabled={saving || cart.length === 0}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors"
        >
          <CheckCircle2 className="w-4 h-4" />
          {saving ? 'Registrando Venda...' : submitLabel}
        </button>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          open={scannerOpen}
          mode="lookup"
          products={products}
          onClose={() => setScannerOpen(false)}
          onDetectedCode={(code, matched) => {
            if (matched) {
              setScannerOpen(false);
              addProductToCart(matched);
            } else {
              handleBarcodeMatch(code);
            }
          }}
        />
      )}
    </form>
  );
};

interface QuickSaleModalProps extends QuickSaleFormProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QuickSaleModal: React.FC<QuickSaleModalProps> = ({
  isOpen,
  onClose,
  ...formProps
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#111114] border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-800 bg-gradient-to-r from-[#18181B] via-[#111114] to-red-950/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-600 border border-amber-400/50 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">+ Nova Venda Rápida</h2>
              <p className="text-[11px] text-amber-300/90">
                Desconto VIP automático, código de barras, baixa imediata de estoque e auditoria
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Fechar modal de nova venda"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <QuickSaleForm
            {...formProps}
            onCancel={onClose}
            onSuccess={(summary) => {
              formProps.onSuccess?.(summary);
            }}
          />
        </div>
      </div>
    </div>
  );
};
