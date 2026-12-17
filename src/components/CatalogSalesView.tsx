import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Calculator,
  PackageCheck,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  FinancialAccount,
  StockControlRow,
} from '../types/finance';
import {
  addMonthsISO,
  calculateBoutiquePiecePricing,
  formatCurrencyBRL,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import { BoutiqueSaleInput } from '../lib/salesEngine';
import { getUserFacingErrorMessage } from '../lib/userErrors';
import { BarcodeScannerModal, useGlobalBarcodeWedge } from './BarcodeScannerModal';
import { BarcodeLabelModal } from './BarcodeLabelModal';
import { ListPaginationBar } from './ListPaginationBar';

interface CatalogSalesViewProps {
  products: BoutiqueProduct[];
  inventoryMetrics: BoutiqueInventoryMetrics;
  stockRows: StockControlRow[];
  clients: BoutiqueClient[];
  accounts: FinancialAccount[];
  sellersList?: string[];
  roomsList?: string[];
  activeSellerDefault?: string;
  activeRoomDefault?: string;
  defaultInterestRate: number;
  defaultCardFeePercent?: number;
  defaultTaxPercent?: number;
  defaultCommissionPercent?: number;
  defaultDesiredMarginPercent?: number;
  fixedMonthlyCosts?: number;
  canManageProducts: boolean;
  canViewCostData: boolean;
  onCreateProduct: (input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateProduct: (productId: string, input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onAdjustStock: (product: BoutiqueProduct, delta: number, reason: string) => Promise<void>;
  onRecordSale: (input: BoutiqueSaleInput) => Promise<void>;
}

const CATEGORIES = [
  'Todas',
  'Vestidos',
  'Alfaiataria',
  'Blusas & Camisas',
  'Calças & Jeans',
  'Conjuntos',
  'Acessórios',
  'Calçados',
];

export const CatalogSalesView: React.FC<CatalogSalesViewProps> = ({
  products,
  inventoryMetrics,
  stockRows,
  clients,
  accounts,
  sellersList = ['Amanda Ribeiro', 'Beatriz Nogueira'],
  activeSellerDefault = '',
  defaultInterestRate,
  defaultCardFeePercent = 3.5,
  defaultTaxPercent = 6.0,
  defaultCommissionPercent = 5.0,
  defaultDesiredMarginPercent = 35.0,
  fixedMonthlyCosts = 0,
  canManageProducts,
  canViewCostData,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAdjustStock,
  onRecordSale,
}) => {
  const [subTab, setSubTab] = useState<'catalogo' | 'estoque' | 'precificacao'>('catalogo');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  // Barcode scanner & label modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'lookup' | 'assign'>('lookup');
  const [labelProduct, setLabelProduct] = useState<BoutiqueProduct | null>(null);

  // Product modal
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<BoutiqueProduct | null>(null);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('Colcci');
  const [collection, setCollection] = useState('');
  const [category, setCategory] = useState('Vestidos');
  const [size, setSize] = useState('M');
  const [color, setColor] = useState('');
  const [supplier, setSupplier] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [desiredMarginPct, setDesiredMarginPct] = useState(String(defaultDesiredMarginPercent));
  const [cardFeePct, setCardFeePct] = useState(String(defaultCardFeePercent));
  const [salePrice, setSalePrice] = useState('');
  const [stockQty, setStockQty] = useState('5');
  const [minStockQty, setMinStockQty] = useState('2');

  // Sale PDV modal
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [cart, setCart] = useState<{ productId: string; quantity: number }[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [saleClientName, setSaleClientName] = useState('');
  const [saleClientDoc, setSaleClientDoc] = useState('');
  const [saleClientPhone, setSaleClientPhone] = useState('');
  const [saleSellerName, setSaleSellerName] = useState(activeSellerDefault || sellersList[0] || 'Amanda Ribeiro');
  const [saleRoomLabel] = useState('Balcão Principal');
  const [paymentMethod, setPaymentMethod] = useState<'avista' | 'cartao' | 'promissoria'>('promissoria');
  const [saleAccountId, setSaleAccountId] = useState(accounts[0]?.id ?? '');
  const [installmentsCount, setInstallmentsCount] = useState('3');
  const [firstDueDate, setFirstDueDate] = useState(addMonthsISO(todayISO(), 1));
  const [discount, setDiscount] = useState('0');
  const [saleNotes, setSaleNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [inventoryAdjustmentReason, setInventoryAdjustmentReason] = useState('');
  const [inventoryAdjustmentError, setInventoryAdjustmentError] = useState<string | null>(null);

  // Pricing Simulator sub-tab state
  const [simCost, setSimCost] = useState('180');
  const [simPack, setSimPack] = useState('12');
  const [simOverhead, setSimOverhead] = useState(() =>
    String(Math.round((fixedMonthlyCosts > 0 ? fixedMonthlyCosts : 6500) / Math.max(80, inventoryMetrics.totalPiecesInStock || 120)))
  );
  const [simTax, setSimTax] = useState(String(defaultTaxPercent));
  const [simCard, setSimCard] = useState(String(defaultCardFeePercent));
  const [simComm, setSimComm] = useState(String(defaultCommissionPercent));
  const [simMargin, setSimMargin] = useState(String(defaultDesiredMarginPercent));
  const [simCustomPrice, setSimCustomPrice] = useState('');

  useEffect(() => {
    if (!canViewCostData && subTab === 'precificacao') setSubTab('catalogo');
  }, [canViewCostData, subTab]);

  const handleInventoryAdjustment = async (product: BoutiqueProduct, delta: number) => {
    const reason = inventoryAdjustmentReason.trim();
    if (reason.length < 3) {
      setInventoryAdjustmentError('Informe o motivo do ajuste antes de alterar o estoque.');
      return;
    }
    setInventoryAdjustmentError(null);
    try {
      await onAdjustStock(product, delta, reason);
    } catch (error) {
      setInventoryAdjustmentError(
        getUserFacingErrorMessage(error, 'Não foi possível ajustar o estoque. Tente novamente.')
      );
    }
  };

  const simResult = useMemo(
    () =>
      calculateBoutiquePiecePricing({
        costPrice: Number(simCost.replace(',', '.')) || 0,
        packagingAndTags: Number(simPack.replace(',', '.')) || 0,
        allocatedStoreOverhead: Number(simOverhead.replace(',', '.')) || 0,
        taxPercent: Number(simTax.replace(',', '.')) || 0,
        cardFeePercent: Number(simCard.replace(',', '.')) || 0,
        commissionPercent: Number(simComm.replace(',', '.')) || 0,
        desiredMarginPercent: Number(simMargin.replace(',', '.')) || 0,
        customSalePrice: Number(simCustomPrice.replace(',', '.')) || undefined,
      }),
    [simCost, simPack, simOverhead, simTax, simCard, simComm, simMargin, simCustomPrice]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Todas' && p.category !== categoryFilter) return false;
      if (onlyLowStock && p.stockQty > p.minStockQty) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          (p.collection && p.collection.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          p.supplier.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, search, categoryFilter, onlyLowStock]);

  const pageSize = 10;
  const pagedProducts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, page]);

  const modalSuggestedPrice = useMemo(() => {
    const c = Number(costPrice.replace(',', '.')) || 0;
    const m = Math.min(85, Math.max(0, Number(desiredMarginPct) || 0));
    const fee = Math.min(30, Math.max(0, Number(cardFeePct) || 0));
    const divisor = 1 - (m + fee) / 100;
    if (c <= 0 || divisor <= 0.1) return 0;
    return Number((c / divisor).toFixed(2));
  }, [costPrice, desiredMarginPct, cardFeePct]);

  const handleAddToCart = (prod: BoutiqueProduct) => {
    if (prod.stockQty <= 0) return;
    setSaleError(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod.id
            ? { ...i, quantity: Math.min(prod.stockQty, i.quantity + 1) }
            : i
        );
      }
      return [...prev, { productId: prod.id, quantity: 1 }];
    });
    if (activeSellerDefault) setSaleSellerName(activeSellerDefault);
    setShowSaleModal(true);
  };

  // Rapid USB/Bluetooth Barcode Gun listener when viewing Catalog
  useGlobalBarcodeWedge(subTab === 'catalogo' && !showProdModal && !scannerOpen, (code) => {
    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        p.sku.toLowerCase() === code.toLowerCase()
    );
    if (found) {
      if (found.stockQty > 0) {
        handleAddToCart(found);
        setScanNotice(`Código ${code} bipado: "${found.name}" adicionado ao carrinho PDV.`);
      } else {
        setScanNotice(`Peça "${found.name}" (${code}) encontrada, porém com estoque zerado.`);
      }
    } else {
      setScanNotice(`Nenhum produto encontrado para o código de barras "${code}".`);
    }
    setTimeout(() => setScanNotice(null), 5000);
  });

  const openCreateModal = (prefillCost?: number, prefillSale?: number, prefillBarcode?: string) => {
    setEditingProduct(null);
    const nextIdx = products.length + 1;
    setSku(`TF-${String(nextIdx).padStart(3, '0')}`);
    setBarcode(prefillBarcode || `7898600${String(100000 + nextIdx).slice(-6)}`);
    setName('');
    setBrand('Colcci');
    setCollection('Outono / Inverno');
    setCategory('Vestidos');
    setSize('M');
    setColor('');
    setSupplier('');
    setCostPrice(prefillCost ? String(prefillCost) : '');
    setSalePrice(prefillSale ? String(prefillSale) : '');
    setStockQty('5');
    setMinStockQty('2');
    setShowProdModal(true);
  };

  const openEditModal = (p: BoutiqueProduct) => {
    setEditingProduct(p);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setName(p.name);
    setBrand(p.brand || p.supplier || 'Toque Final Exclusivo');
    setCollection(p.collection || 'Essencial');
    setCategory(p.category);
    setSize(p.size);
    setColor(p.color);
    setSupplier(p.supplier);
    setCostPrice(String(p.costPrice));
    setSalePrice(String(p.salePrice));
    setStockQty(String(p.stockQty));
    setMinStockQty(String(p.minStockQty));
    setShowProdModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = Math.max(0, Number(costPrice.replace(',', '.')) || 0);
    const s = Math.max(0.01, Number(salePrice.replace(',', '.')) || modalSuggestedPrice || 1);
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const payload = {
        sku: sku.trim(),
        barcode: barcode.trim(),
        name: name.trim(),
        brand: brand.trim() || supplier.trim() || 'Toque Final',
        collection: collection.trim() || 'Essencial',
        category,
        size: size.trim() || 'Único',
        color: color.trim(),
        supplier: supplier.trim(),
        costPrice: c,
        salePrice: s,
        stockQty: Math.max(0, Math.round(Number(stockQty) || 0)),
        minStockQty: Math.max(0, Math.round(Number(minStockQty) || 0)),
      };
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, payload);
      } else {
        await onCreateProduct(payload);
      }
      setShowProdModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const cartItems = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return cart
      .map((c) => {
        const prod = map.get(c.productId);
        if (!prod) return null;
        return { product: prod, quantity: c.quantity, unitPrice: prod.salePrice };
      })
      .filter((x): x is { product: BoutiqueProduct; quantity: number; unitPrice: number } => Boolean(x));
  }, [cart, products]);

  const cartSubtotal = useMemo(
    () => cartItems.reduce((s, item) => s + item.unitPrice * item.quantity, 0),
    [cartItems]
  );

  const cartTotal = Math.max(0, cartSubtotal - (Number(discount.replace(',', '.')) || 0));

  const handlePickClientForSale = (cid: string) => {
    setSelectedClientId(cid);
    const c = clients.find((item) => item.id === cid);
    if (c) {
      setSaleClientName(c.name);
      setSaleClientDoc(c.cpfCnpj);
      setSaleClientPhone(c.whatsapp);
    }
  };

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError(null);
    if (!saleClientName.trim()) {
      setSaleError('Informe o nome do cliente para concluir a venda.');
      return;
    }
    if (cartItems.length === 0) {
      setSaleError('O carrinho está vazio ou os produtos foram removidos do catálogo.');
      return;
    }
    setSubmitting(true);
    try {
      await onRecordSale({
        clientName: saleClientName.trim(),
        clientDocument: saleClientDoc.trim(),
        clientPhone: saleClientPhone.trim(),
        paymentMethod,
        accountId: saleAccountId || accounts[0]?.id || '',
        sellerName: saleSellerName,
        roomLabel: saleRoomLabel,
        installmentsCount: Math.max(1, Math.round(Number(installmentsCount) || 1)),
        firstDueDate,
        interestRateMonthly: defaultInterestRate,
        items: cartItems,
        discount: Math.max(0, Number(discount.replace(',', '.')) || 0),
        notes: saleNotes.trim(),
      });
      setCart([]);
      setSelectedClientId('');
      setSaleClientName('');
      setSaleClientDoc('');
      setSaleClientPhone('');
      setDiscount('0');
      setSaleNotes('');
      setShowSaleModal(false);
    } catch (error) {
      setSaleError(getUserFacingErrorMessage(error, 'Não foi possível concluir a venda. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('catalogo')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'catalogo'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Catálogo &amp; PDV ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('estoque')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'estoque'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            Reposição ({inventoryMetrics.lowStockCount} alertas)
          </button>
          {canViewCostData && (
            <button
              type="button"
              onClick={() => setSubTab('precificacao')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'precificacao'
                  ? 'bg-red-600 text-white'
                  : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              Calculadora de Precificação
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setScannerMode('lookup');
              setScannerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 rounded-lg whitespace-nowrap"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Bipar Código de Barras
          </button>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSaleModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Finalizar Venda ({cart.reduce((s, i) => s + i.quantity, 0)})
            </button>
          )}
          {canManageProducts && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Cadastrar Peça
            </button>
          )}
        </div>
      </div>

      {scanNotice && (
        <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-medium">
            <ScanBarcode className="w-4 h-4 text-amber-400 shrink-0" />
            {scanNotice}
          </span>
          <button type="button" onClick={() => setScanNotice(null)} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Boutique Inventory & Margin KPIs */}
      <section className={`grid grid-cols-1 sm:grid-cols-2 ${canViewCostData ? 'xl:grid-cols-4' : 'xl:grid-cols-2'} gap-4`}>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Estoque em Peças</span>
            <span className="font-mono tabular-nums text-amber-400">{inventoryMetrics.totalSkus} modelos</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {inventoryMetrics.totalPiecesInStock} un.
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Saúde do estoque:{' '}
            <span className={`font-mono font-semibold ${inventoryMetrics.stockHealthPct < 70 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {inventoryMetrics.stockHealthPct}%
            </span>{' '}
            · Repor: {inventoryMetrics.lowStockCount}
          </p>
        </div>

        <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Valor de Estoque (Venda)</span>
            <span className="font-mono tabular-nums text-amber-400">Potencial</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)}
          </p>
          {canViewCostData && (
            <p className="text-xs text-zinc-500 mt-2">
              Custo investido: <span className="font-mono tabular-nums text-zinc-300">{formatCurrencyBRL(inventoryMetrics.inventoryCostValue)}</span>
            </p>
          )}
        </div>

        {canViewCostData && <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Lucro Bruto Projetado</span>
            <span className="font-mono tabular-nums text-emerald-400 font-semibold">Estoque</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-2">
            {formatCurrencyBRL(inventoryMetrics.potentialGrossProfit)}
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Margem bruta média: <span className="font-mono tabular-nums font-medium text-zinc-200">{formatPercent(inventoryMetrics.averageGrossMarginPct)}</span>
          </p>
        </div>}

        {canViewCostData && <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Markup Médio &amp; Reposição</span>
            <span className="font-mono tabular-nums text-red-400">Precificação</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-500 mt-2">
            {formatPercent(inventoryMetrics.averageMarkupPct)}
          </p>
          <p className="text-xs text-zinc-500 mt-2">
            Custo reposição: <span className="font-mono text-zinc-300">{formatCurrencyBRL(inventoryMetrics.replenishmentTotalCost)}</span>
          </p>
        </div>}
      </section>

      {subTab === 'catalogo' && (
        <>
          {/* Toolbar */}
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs font-medium bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setOnlyLowStock((v) => !v);
                  setPage(1);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  onlyLowStock
                    ? 'bg-red-950/60 border-red-700 text-red-300'
                    : 'bg-[#18181B] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                Estoque Baixo ({inventoryMetrics.lowStockCount})
              </button>

              <div className="relative w-72">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar peça, SKU ou Código de Barras..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
            <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
              <ScanBarcode className="w-3.5 h-3.5 text-amber-400" />
              <span>Leitor USB ativo nesta tela: basta bipar a etiqueta para abrir a venda</span>
            </div>
          </div>

          {/* Catalog Table */}
          <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">SKU / Código de Barras / Peça</th>
                    <th className="py-3 px-4">Categoria · Tam · Cor</th>
                    {canViewCostData && <th className="py-3 px-4 text-right">Custo (CMV)</th>}
                    <th className="py-3 px-4 text-right">Preço Venda</th>
                    {canViewCostData && <th className="py-3 px-4 text-right">Markup / Margem</th>}
                    <th className="py-3 px-4 text-center">Estoque</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {pagedProducts.map((p) => {
                    const markup = p.costPrice > 0 ? ((p.salePrice - p.costPrice) / p.costPrice) * 100 : 0;
                    const margin = p.salePrice > 0 ? ((p.salePrice - p.costPrice) / p.salePrice) * 100 : 0;
                    const isLow = p.stockQty <= p.minStockQty;

                    return (
                      <tr key={p.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="text-[11px] font-semibold text-amber-400">
                            {p.brand || p.supplier || 'Toque Final'}
                            {p.collection ? ` · ${p.collection}` : ''}
                          </div>
                          <div className="font-semibold text-white">{p.name}</div>
                          <div className="text-xs text-zinc-500 font-mono">
                            {p.sku || 'S/SKU'}
                            {p.barcode ? ` · EAN ${p.barcode}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-300">
                          {[p.category, `Tam ${p.size}`, p.color].filter(Boolean).join(' · ')}
                        </td>
                        {canViewCostData && (
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-zinc-400">
                            {formatCurrencyBRL(p.costPrice)}
                          </td>
                        )}
                        <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-amber-400">
                          {formatCurrencyBRL(p.salePrice)}
                        </td>
                        {canViewCostData && (
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-xs text-zinc-300">
                            <div>{formatPercent(markup)} mkp</div>
                            <div className="text-emerald-400">{formatPercent(margin)} mg</div>
                          </td>
                        )}
                        <td className="py-3 px-4 text-center font-mono tabular-nums text-xs">
                          {p.stockQty <= 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Esgotado
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {p.stockQty} un.
                            </span>
                          ) : (
                            <span className="text-zinc-200 font-medium">{p.stockQty} un.</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={p.stockQty <= 0}
                              onClick={() => handleAddToCart(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3 h-3" />
                              Vender
                            </button>
                            <button
                              type="button"
                              onClick={() => setLabelProduct(p)}
                              className="p-1 text-amber-400 hover:text-amber-300 rounded"
                              title="Etiqueta de cabide com código de barras"
                            >
                              <Tag className="w-3.5 h-3.5" />
                            </button>
                            {canManageProducts && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  className="p-1 text-zinc-400 hover:text-white rounded"
                                  title="Editar peça"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {confirmDeleteId === p.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeleteProduct(p.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                                  >
                                    Confirmar
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(p.id)}
                                    className="p-1 text-zinc-500 hover:text-red-400 rounded"
                                    title="Excluir peça"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pagedProducts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-zinc-500">
                        Nenhuma peça encontrada no catálogo da Toque Final Boutique.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ListPaginationBar
              currentPage={page}
              totalItems={filteredProducts.length}
              pageSize={pageSize}
              onPageChange={setPage}
              itemLabel="peças no catálogo"
            />
          </div>
        </>
      )}

      {subTab === 'estoque' && (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Controle de Estoque &amp; Reposição Automática
              </h3>
              <p className="text-xs text-zinc-400">
                Cobertura sobre o estoque ideal (2x mínimo) e orçamento estimado para reposição
              </p>
            </div>
            {canViewCostData && (
              <div className="text-xs font-mono text-red-400 font-semibold">
                Custo total de reposição: {formatCurrencyBRL(inventoryMetrics.replenishmentTotalCost)}
              </div>
            )}
          </div>
          {canManageProducts && (
            <div className="flex flex-wrap items-end gap-3 border-b border-zinc-800 px-5 py-3">
              <label className="text-[11px] text-zinc-400">
                Motivo obrigatório do ajuste
                <input
                  type="text"
                  value={inventoryAdjustmentReason}
                  onChange={(event) => setInventoryAdjustmentReason(event.target.value)}
                  maxLength={120}
                  placeholder="Ex.: recebimento de compra, contagem física..."
                  className="mt-1 block w-72 rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-xs text-white"
                />
              </label>
              {inventoryAdjustmentError && (
                <span role="alert" className="text-xs text-red-300">{inventoryAdjustmentError}</span>
              )}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-3 px-4">Peça / Fornecedor</th>
                  <th className="py-3 px-4 text-center">Atual / Mínimo</th>
                  <th className="py-3 px-4">Cobertura</th>
                  <th className="py-3 px-4">Situação</th>
                  {canViewCostData && <th className="py-3 px-4 text-right">Custo Reposição</th>}
                  {canManageProducts && <th className="py-3 px-4 text-right">Ajuste Rápido</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {stockRows.map((row) => (
                  <tr key={row.product.id} className="hover:bg-zinc-900/50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white text-sm">{row.product.name}</div>
                      <div className="text-zinc-500">
                        {row.product.sku} · EAN {row.product.barcode || '—'} · Tam {row.product.size}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-white">
                      {row.product.stockQty} / {row.product.minStockQty} un.
                    </td>
                    <td className="py-3 px-4">
                      <div className="w-28 space-y-1">
                        <div className="flex justify-between font-mono text-[11px] text-zinc-400">
                          <span>{row.coveragePct}%</span>
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.stockStatus === 'saudavel'
                                ? 'bg-emerald-500'
                                : row.stockStatus === 'baixo'
                                  ? 'bg-amber-400'
                                  : 'bg-red-600'
                            }`}
                            style={{ width: `${row.coveragePct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      {row.stockStatus === 'esgotado' ? (
                        <span className="text-red-500">Esgotado</span>
                      ) : row.stockStatus === 'critico' ? (
                        <span className="text-red-400">Crítico (-{row.deficitQty})</span>
                      ) : row.stockStatus === 'baixo' ? (
                        <span className="text-amber-400">No limite</span>
                      ) : (
                        <span className="text-emerald-400">Saudável</span>
                      )}
                    </td>
                    {canViewCostData && (
                      <td className="py-3 px-4 text-right font-mono text-zinc-200">
                        {row.replenishmentCost > 0 ? formatCurrencyBRL(row.replenishmentCost) : '—'}
                      </td>
                    )}
                    {canManageProducts && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={inventoryAdjustmentReason.trim().length < 3}
                          onClick={() => void handleInventoryAdjustment(row.product, 2)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#18181B] border border-zinc-700 hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg"
                        >
                          <PackageCheck className="w-3.5 h-3.5 text-emerald-400" />
                          +2 un.
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {stockRows.length === 0 && (
                  <tr>
                    <td colSpan={canManageProducts && canViewCostData ? 6 : canManageProducts || canViewCostData ? 5 : 4} className="py-8 text-center text-zinc-500">
                      Cadastre peças para acompanhar os níveis de estoque.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canViewCostData && subTab === 'precificacao' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="border-b border-zinc-800 pb-3">
              <h3 className="font-display text-base font-bold text-white">
                Simulador Avançado de Precificação &amp; Markup Boutique
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Calcule o preço ideal cobrindo custo da peça, embalagem, rateio da loja, taxas de cartão, comissão e margem líquida.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Custo Fornecedor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={simCost}
                  onChange={(e) => setSimCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Sacola / Etiqueta (R$)</label>
                <input
                  type="number"
                  step="0.5"
                  value={simPack}
                  onChange={(e) => setSimPack(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Rateio Fixo Loja (R$)</label>
                <input
                  type="number"
                  step="1"
                  value={simOverhead}
                  onChange={(e) => setSimOverhead(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Impostos (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={simTax}
                  onChange={(e) => setSimTax(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Taxa Cartão (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={simCard}
                  onChange={(e) => setSimCard(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Comissão (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={simComm}
                  onChange={(e) => setSimComm(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Margem Alvo (%)</label>
                <input
                  type="number"
                  step="1"
                  value={simMargin}
                  onChange={(e) => setSimMargin(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>

            <div className="space-y-1 pt-1">
              <label className="text-xs text-zinc-400">
                Testar Preço de Etiqueta Manual (Opcional)
              </label>
              <input
                type="number"
                step="1"
                value={simCustomPrice}
                onChange={(e) => setSimCustomPrice(e.target.value)}
                placeholder={`Sugerido: ${formatCurrencyBRL(simResult.suggestedSalePrice)}`}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#111114] border border-amber-500/40 rounded-xl p-6 flex flex-col justify-between space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                Preço de Venda Ideal Sugerido
              </p>
              <p className="font-mono text-3xl font-bold text-white mt-1 tabular-nums">
                {formatCurrencyBRL(simResult.suggestedSalePrice)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Markup {simResult.markupFactor}x ({formatPercent(simResult.markupPercent)}) sobre o custo de compra
              </p>
            </div>

            <div className="space-y-2 text-xs border-t border-zinc-800 pt-4">
              <div className="flex justify-between">
                <span className="text-zinc-400">Custo Base Total (Peça + Emb. + Loja)</span>
                <span className="font-mono text-white">{formatCurrencyBRL(simResult.baseCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Impostos + Cartão + Comissão</span>
                <span className="font-mono text-red-400">
                  -{formatCurrencyBRL(simResult.taxValue + simResult.cardFeeValue + simResult.commissionValue)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-zinc-800 font-semibold">
                <span className="text-zinc-200">Lucro Líquido Real por Peça</span>
                <span className={`font-mono ${simResult.netProfitPerPiece >= 0 ? 'text-emerald-400' : 'text-red-500'}`}>
                  {formatCurrencyBRL(simResult.netProfitPerPiece)} ({formatPercent(simResult.netMarginPercent)})
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openCreateModal(simResult.costPrice, simResult.suggestedSalePrice)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Peça com Este Preço
            </button>
          </div>
        </div>
      )}

      {/* Modal: Cadastrar / Editar Peça */}
      {canManageProducts && showProdModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/35 rounded-2xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">
                {editingProduct ? 'Editar Peça do Catálogo' : 'Cadastrar Peça & Código de Barras'}
              </h3>
              <button type="button" onClick={() => setShowProdModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Código / SKU</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Código de Barras (EAN-13 / Code128)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={64}
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="7898600100011"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setScannerMode('assign');
                        setScannerOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-lg whitespace-nowrap"
                    >
                      <ScanBarcode className="w-3.5 h-3.5" />
                      Bipar
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Nome da Peça *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Vestido Midi Linho Francês"
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Marca / Grife</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Ex.: Colcci, Reserva, Toque Final"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Coleção</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={collection}
                    onChange={(e) => setCollection(e.target.value)}
                    placeholder="Ex.: L’Arte di Vivere, Pica-Pau Urbano"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Categoria</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    {CATEGORIES.filter((c) => c !== 'Todas').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Tamanho</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Cor</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Fornecedor</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <p className="text-xs font-semibold text-amber-400">Calculadora Rápida de Preço Ideal</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">Custo (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">Margem (%)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="85"
                      value={desiredMarginPct}
                      onChange={(e) => setDesiredMarginPct(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">Taxas (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="30"
                      value={cardFeePct}
                      onChange={(e) => setCardFeePct(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">Preço Sugerido</label>
                    <button
                      type="button"
                      onClick={() => modalSuggestedPrice > 0 && setSalePrice(String(modalSuggestedPrice))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-red-400 bg-red-950/40 border border-red-800 hover:bg-red-950 rounded-lg text-left"
                    >
                      {formatCurrencyBRL(modalSuggestedPrice)} (Aplicar)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Preço de Venda (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Estoque *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Estoque Mínimo</label>
                  <input
                    type="number"
                    min={0}
                    value={minStockQty}
                    onChange={(e) => setMinStockQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowProdModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  {submitting ? 'Salvando...' : editingProduct ? 'Atualizar Peça' : 'Salvar Peça'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Venda PDV */}
      {showSaleModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/40 rounded-2xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Registrar Venda PDV — Toque Final Boutique
                </h3>
                <p className="text-xs text-zinc-400">
                  Dá baixa automática no estoque e gera Nota Promissória ou Lançamento no Caixa.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setScannerMode('lookup');
                    setScannerOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-lg"
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  + Bipar Peça
                </button>
                <button type="button" onClick={() => setShowSaleModal(false)} className="text-zinc-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmSale} className="mt-4 space-y-4">
              {clients.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Vincular Cliente Cadastrado (Opcional)
                  </label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => handlePickClientForSale(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Selecionar cliente para preencher automaticamente...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.recordCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800 bg-[#18181B]">
                {cartItems.map(({ product, quantity, unitPrice }) => (
                  <div key={product.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-white">{product.name}</p>
                      <p className="text-zinc-400">
                        Tam {product.size} · Disp: {product.stockQty} · Unit: {formatCurrencyBRL(unitPrice)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={product.stockQty}
                        value={quantity}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(product.stockQty, Number(e.target.value) || 1));
                          setCart((prev) =>
                            prev.map((i) => (i.productId === product.id ? { ...i, quantity: val } : i))
                          );
                        }}
                        className="w-14 px-2 py-1 text-center font-mono bg-[#111114] border border-zinc-700 rounded text-white"
                      />
                      <span className="font-mono tabular-nums font-semibold text-white w-24 text-right">
                        {formatCurrencyBRL(unitPrice * quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((i) => i.productId !== product.id))}
                        className="text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Nome do Cliente *</label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={saleClientName}
                    onChange={(e) => setSaleClientName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">CPF</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={saleClientDoc}
                    onChange={(e) => setSaleClientDoc(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={saleClientPhone}
                    onChange={(e) => setSaleClientPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Vendedora Responsável</label>
                <select
                  value={saleSellerName}
                  onChange={(e) => setSaleSellerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  {sellersList.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Forma de Pagamento</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as 'avista' | 'cartao' | 'promissoria')}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="promissoria">Nota Promissória (Crediário)</option>
                    <option value="avista">À Vista (PIX / Dinheiro)</option>
                    <option value="cartao">Cartão Crédito / Débito</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Desconto (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Conta Destino</label>
                  <select
                    value={saleAccountId}
                    onChange={(e) => setSaleAccountId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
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

              {paymentMethod === 'promissoria' && (
                <div className="grid grid-cols-2 gap-3 bg-red-950/30 border border-red-900/50 rounded-lg p-3.5">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Qtd de Parcelas</label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={installmentsCount}
                      onChange={(e) => setInstallmentsCount(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Vencimento 1ª Parcela</label>
                    <input
                      type="date"
                      value={firstDueDate}
                      onChange={(e) => setFirstDueDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between bg-[#18181B] border border-zinc-800 rounded-lg px-4 py-3 text-sm">
                <span className="font-medium text-zinc-300">Total Líquido da Venda</span>
                <span className="font-mono tabular-nums text-lg font-bold text-emerald-400">
                  {formatCurrencyBRL(cartTotal)}
                </span>
              </div>

              {saleError && (
                <div role="alert" className="rounded-lg border border-red-800 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                  {saleError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowSaleModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || cartItems.length === 0}
                  className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg"
                >
                  {submitting ? 'Processando...' : 'Concluir Venda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        mode={scannerMode}
        products={products}
        onClose={() => setScannerOpen(false)}
        onDetectedCode={(code, matched) => {
          if (scannerMode === 'assign') {
            setBarcode(code);
            setScannerOpen(false);
          } else if (matched) {
            if (matched.stockQty > 0) {
              handleAddToCart(matched);
              setScanNotice(`Código ${code}: "${matched.name}" adicionado ao carrinho.`);
            } else {
              setScanNotice(`"${matched.name}" (${code}) está com estoque zerado.`);
            }
            setScannerOpen(false);
          } else {
            setScannerOpen(false);
            if (canManageProducts) {
              openCreateModal(undefined, undefined, code);
              setScanNotice(`Código ${code} não cadastrado — aberto modal para cadastro rápido.`);
            } else {
              setScanNotice(`Código ${code} não cadastrado. Solicite o cadastro à pessoa responsável pelo catálogo.`);
            }
          }
        }}
      />

      {/* Hanger Barcode Tag Generator Modal */}
      <BarcodeLabelModal
        product={labelProduct}
        businessName="Toque Final Boutique"
        onClose={() => setLabelProduct(null)}
      />
    </div>
  );
};
