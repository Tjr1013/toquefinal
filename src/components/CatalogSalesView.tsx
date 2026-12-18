import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Boxes,
  Calculator,
  FileDown,
  Grid2x2Plus,
  PackageCheck,
  Pencil,
  Percent,
  Plus,
  Printer,
  RefreshCcw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApprovalRequest,
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  FinancialAccount,
  GiftCardRecord,
  ProductKit,
  PromoCampaign,
  ReturnedSaleItem,
  SalePaymentMethod,
  SaleReturnExchange,
  SaleTransactionRecord,
  StockControlRow,
  StockReservation,
  StoreCreditEntry,
  UserRoleMode,
} from '../types/finance';
import {
  addMonthsISO,
  calculateBoutiquePiecePricing,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import {
  computeProductAvailableStock,
  generateVariantGridProducts,
} from '../lib/inventoryEngine';
import {
  BoutiqueSaleInput,
  calculateReturnExchangeTotals,
  computePromoCampaignDiscount,
} from '../lib/salesEngine';
import {
  downloadReturnExchangePdf,
  downloadSaleReceiptPdf,
} from '../lib/pdfReport';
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
  canProcessReturns?: boolean;
  maxDiscountPercent?: number;
  operatorRole?: UserRoleMode;
  operatorName?: string;
  salesRecords?: SaleTransactionRecord[];
  returnExchanges?: SaleReturnExchange[];
  reservations?: StockReservation[];
  productKits?: ProductKit[];
  promoCampaigns?: PromoCampaign[];
  storeCredits?: StoreCreditEntry[];
  giftCards?: GiftCardRecord[];
  businessName?: string;
  onCreateProduct: (input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateProduct: (productId: string, input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onAdjustStock: (product: BoutiqueProduct, delta: number, reason: string) => Promise<void>;
  onRecordSale: (input: BoutiqueSaleInput) => Promise<void>;
  onRecordReturnExchange?: (input: {
    originalSale: SaleTransactionRecord;
    type: 'troca' | 'devolucao';
    resolution: 'credito_loja' | 'reembolso' | 'troca_peca';
    returnedItems: ReturnedSaleItem[];
    reason: string;
  }) => Promise<void>;
  onCreateReservation?: (input: {
    productId: string;
    quantity: number;
    clientId: string;
    clientName: string;
    hoursValid: number;
    notes: string;
  }) => Promise<void>;
  onRequestApproval?: (input: Omit<ApprovalRequest, 'id' | 'ownerId' | 'status' | 'createdAt'>) => Promise<void>;
  onCreatePromoCampaign?: (input: Omit<PromoCampaign, 'id' | 'ownerId'>) => Promise<void>;
  onTogglePromoCampaign?: (campaignId: string, active: boolean) => Promise<void>;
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
  canProcessReturns = true,
  maxDiscountPercent = 100,
  operatorRole = 'dono_gestor',
  operatorName = 'Operadora',
  salesRecords = [],
  returnExchanges = [],
  reservations = [],
  productKits = [],
  promoCampaigns = [],
  storeCredits = [],
  giftCards = [],
  businessName = 'Toque Final Boutique',
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAdjustStock,
  onRecordSale,
  onRecordReturnExchange,
  onCreateReservation,
  onRequestApproval,
  onCreatePromoCampaign,
  onTogglePromoCampaign,
}) => {
  const [subTab, setSubTab] = useState<'catalogo' | 'vendas_trocas' | 'estoque' | 'precificacao'>('catalogo');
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
  const [batchLabels, setBatchLabels] = useState<BoutiqueProduct[]>([]);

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

  // Variant Grid Modal state
  const [showVariantModal, setShowVariantModal] = useState(false);
  const [varPrefix, setVarPrefix] = useState('COL-V26');
  const [varName, setVarName] = useState('');
  const [varBrand, setVarBrand] = useState('Colcci');
  const [varCollection, setVarCollection] = useState('Verão');
  const [varCategory, setVarCategory] = useState('Vestidos');
  const [varColors, setVarColors] = useState('Preto, Off-White, Rubi');
  const [varSizes, setVarSizes] = useState('P, M, G');
  const [varCost, setVarCost] = useState('160');
  const [varSale, setVarSale] = useState('389');
  const [varStockEach, setVarStockEach] = useState('3');

  // Quick Reservation modal state
  const [reserveTarget, setReserveTarget] = useState<BoutiqueProduct | null>(null);
  const [reserveClientName, setReserveClientName] = useState('');
  const [reserveHours, setReserveHours] = useState('24');

  // Sale PDV modal
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [cart, setCart] = useState<{ productId: string; quantity: number }[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [saleClientName, setSaleClientName] = useState('');
  const [saleClientDoc, setSaleClientDoc] = useState('');
  const [saleClientPhone, setSaleClientPhone] = useState('');
  const [saleSellerName, setSaleSellerName] = useState(activeSellerDefault || sellersList[0] || 'Amanda Ribeiro');
  const [saleRoomLabel] = useState('Balcão Principal');
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('promissoria');
  const [saleAccountId, setSaleAccountId] = useState(accounts[0]?.id ?? '');
  const [installmentsCount, setInstallmentsCount] = useState('3');
  const [firstDueDate, setFirstDueDate] = useState(addMonthsISO(todayISO(), 1));
  const [discount, setDiscount] = useState('0');
  const [useStoreCredit, setUseStoreCredit] = useState(false);
  const [giftCardCodeInput, setGiftCardCodeInput] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [approvalSentNotice, setApprovalSentNotice] = useState<string | null>(null);
  const [inventoryAdjustmentReason, setInventoryAdjustmentReason] = useState('');
  const [inventoryAdjustmentError, setInventoryAdjustmentError] = useState<string | null>(null);

  // Return / Exchange modal state
  const [returnSaleTarget, setReturnSaleTarget] = useState<SaleTransactionRecord | null>(null);
  const [returnType, setReturnType] = useState<'troca' | 'devolucao'>('troca');
  const [returnResolution, setReturnResolution] = useState<'credito_loja' | 'reembolso' | 'troca_peca'>('credito_loja');
  const [returnReason, setReturnReason] = useState('');
  const [returnLinesState, setReturnLinesState] = useState<Record<string, { qty: number; condition: 'revenda' | 'avaria' }>>({});
  const [salesSearch, setSalesSearch] = useState('');

  // Promo campaign form
  const [campName, setCampName] = useState('');
  const [campBrand, setCampBrand] = useState('');
  const [campDiscPct, setCampDiscPct] = useState('10');
  const [campMinPieces, setCampMinPieces] = useState('2');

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
    setApprovalSentNotice(null);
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

  const handleAddKitToCart = (kit: ProductKit) => {
    const map = new Map(products.map((p) => [p.id, p]));
    const nextAdditions: { productId: string; quantity: number }[] = [];
    for (const item of kit.items) {
      const prod = map.get(item.productId);
      if (!prod || prod.stockQty < item.quantity) {
        setScanNotice(`Kit "${kit.name}" sem saldo suficiente para "${item.productName}".`);
        return;
      }
      nextAdditions.push({ productId: prod.id, quantity: item.quantity });
    }
    setCart((prev) => {
      const merged = [...prev];
      for (const add of nextAdditions) {
        const idx = merged.findIndex((i) => i.productId === add.productId);
        if (idx >= 0) {
          merged[idx] = { ...merged[idx], quantity: merged[idx].quantity + add.quantity };
        } else {
          merged.push(add);
        }
      }
      return merged;
    });
    const discountSuggested = Math.max(0, kit.regularPriceTotal - kit.kitSalePrice);
    if (discountSuggested > 0) {
      setDiscount(discountSuggested.toFixed(2));
    }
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
        avgCostPrice: c,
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

  const handleGenerateVariantsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!varName.trim()) return;
    const colors = varColors.split(',').map((c) => c.trim()).filter(Boolean);
    const sizes = varSizes.split(',').map((s) => s.trim()).filter(Boolean);
    if (colors.length === 0 || sizes.length === 0) return;
    setSubmitting(true);
    try {
      const variants = generateVariantGridProducts({
        ownerId: 'owner',
        baseSkuPrefix: varPrefix,
        modelName: varName,
        brand: varBrand,
        collection: varCollection,
        season: 'Atemporal',
        category: varCategory,
        supplier: varBrand,
        costPrice: Math.max(0, Number(varCost.replace(',', '.')) || 0),
        salePrice: Math.max(1, Number(varSale.replace(',', '.')) || 99),
        minStockQty: 2,
        colors,
        sizes,
        stockPerVariant: Math.max(0, Math.round(Number(varStockEach) || 2)),
      });
      for (const variant of variants) {
        await onCreateProduct(variant);
      }
      setShowVariantModal(false);
      setScanNotice(`Grade gerada com ${variants.length} variação(ões) (EAN-13 individual por cor e tamanho).`);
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

  const promoMatch = useMemo(
    () => computePromoCampaignDiscount(cartItems, promoCampaigns, todayISO()),
    [cartItems, promoCampaigns]
  );

  const clientStoreCreditBalance = useMemo(() => {
    if (!selectedClientId) return 0;
    return storeCredits
      .filter((sc) => sc.clientId === selectedClientId)
      .reduce((sum, sc) => sum + (sc.type === 'credito' ? sc.amountBRL : -sc.amountBRL), 0);
  }, [storeCredits, selectedClientId]);

  const matchedGiftCard = useMemo(() => {
    const code = giftCardCodeInput.trim().toUpperCase();
    if (!code) return null;
    return giftCards.find((g) => g.code.toUpperCase() === code && g.status === 'ativo' && g.balanceBRL > 0) || null;
  }, [giftCards, giftCardCodeInput]);

  const discountBRL = Math.max(0, Number(discount.replace(',', '.')) || 0);
  const discountPct = cartSubtotal > 0 ? (discountBRL / cartSubtotal) * 100 : 0;
  const exceedsDiscountCap = discountPct > maxDiscountPercent + 0.01;

  const afterDiscount = Math.max(0, cartSubtotal - discountBRL);
  const appliedStoreCredit = useStoreCredit ? Math.min(afterDiscount, Math.max(0, clientStoreCreditBalance)) : 0;
  const appliedGiftCard = matchedGiftCard ? Math.min(afterDiscount - appliedStoreCredit, matchedGiftCard.balanceBRL) : 0;
  const cartTotal = Math.max(0, afterDiscount - appliedStoreCredit - appliedGiftCard);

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
    if (exceedsDiscountCap) {
      setSaleError(
        `Desconto de ${discountPct.toFixed(1)}% excede sua alçada (${maxDiscountPercent}%). Reduza o desconto ou solicite aprovação da gerência.`
      );
      return;
    }
    setSubmitting(true);
    try {
      await onRecordSale({
        clientId: selectedClientId || undefined,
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
        discount: discountBRL,
        storeCreditUsedBRL: appliedStoreCredit,
        giftCardUsedBRL: appliedGiftCard,
        cardFeePercent: defaultCardFeePercent,
        taxPercent: defaultTaxPercent,
        commissionPercent: defaultCommissionPercent,
        notes: saleNotes.trim(),
      });
      setCart([]);
      setSelectedClientId('');
      setSaleClientName('');
      setSaleClientDoc('');
      setSaleClientPhone('');
      setDiscount('0');
      setUseStoreCredit(false);
      setGiftCardCodeInput('');
      setSaleNotes('');
      setShowSaleModal(false);
    } catch (error) {
      setSaleError(getUserFacingErrorMessage(error, 'Não foi possível concluir a venda. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEscalateDiscount = async () => {
    if (!onRequestApproval) return;
    await onRequestApproval({
      requestType: 'desconto_acima_alcada',
      requestedByName: operatorName,
      requestedByRole: operatorRole,
      summary: `Desconto de ${discountPct.toFixed(1)}% (${formatCurrencyBRL(discountBRL)}) para ${saleClientName || 'cliente balcão'}`,
      details: `Subtotal ${formatCurrencyBRL(cartSubtotal)} · Limite do cargo: ${maxDiscountPercent}%`,
      requestedValueBRL: discountBRL,
      requestedPercent: Number(discountPct.toFixed(2)),
    });
    setApprovalSentNotice('Solicitação enviada à fila de aprovações da Gerência / Proprietária.');
  };

  const openReturnModalForSale = (sale: SaleTransactionRecord) => {
    const initial: Record<string, { qty: number; condition: 'revenda' | 'avaria' }> = {};
    sale.items.forEach((i) => {
      initial[i.productId] = { qty: 0, condition: 'revenda' };
    });
    setReturnLinesState(initial);
    setReturnReason('');
    setReturnType('troca');
    setReturnResolution('credito_loja');
    setReturnSaleTarget(sale);
  };

  const returnItemsDraft = useMemo((): ReturnedSaleItem[] => {
    if (!returnSaleTarget) return [];
    return returnSaleTarget.items
      .map((item) => {
        const cfg = returnLinesState[item.productId];
        if (!cfg || cfg.qty <= 0) return null;
        return {
          productId: item.productId,
          sku: item.sku,
          productName: item.name,
          quantity: Math.min(item.quantity, cfg.qty),
          unitPrice: item.unitPrice,
          condition: cfg.condition,
        };
      })
      .filter((x): x is ReturnedSaleItem => Boolean(x));
  }, [returnSaleTarget, returnLinesState]);

  const returnTotalsPreview = useMemo(() => {
    if (!returnSaleTarget) return { totalReturnedBRL: 0, commissionDeductedBRL: 0 };
    return calculateReturnExchangeTotals({
      originalSale: returnSaleTarget,
      returnedItems: returnItemsDraft,
      sellerCommissionPercent: defaultCommissionPercent,
    });
  }, [returnSaleTarget, returnItemsDraft, defaultCommissionPercent]);

  const handleConfirmReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnSaleTarget || !onRecordReturnExchange || returnItemsDraft.length === 0) return;
    await onRecordReturnExchange({
      originalSale: returnSaleTarget,
      type: returnType,
      resolution: returnResolution,
      returnedItems: returnItemsDraft,
      reason: returnReason.trim() || 'Troca / devolução balcão',
    });
    setReturnSaleTarget(null);
    setScanNotice(`Operação de ${returnType} concluída com atualização automática de estoque e comissão.`);
  };

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return salesRecords
      .filter((s) => {
        if (!q) return true;
        return (
          s.saleCode.toLowerCase().includes(q) ||
          s.clientName.toLowerCase().includes(q) ||
          s.sellerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [salesRecords, salesSearch]);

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
            onClick={() => setSubTab('vendas_trocas')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'vendas_trocas'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            Vendas ({salesRecords.length}) &amp; Trocas ({returnExchanges.length})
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
              Precificação
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBatchLabels(filteredProducts.slice(0, 18))}
            disabled={filteredProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-amber-400 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-amber-400" />
            Etiquetas em Lote
          </button>
          <button
            type="button"
            onClick={() => {
              setScannerMode('lookup');
              setScannerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 rounded-lg whitespace-nowrap"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Bipar Código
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
            <>
              <button
                type="button"
                onClick={() => setShowVariantModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#111114] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap"
              >
                <Grid2x2Plus className="w-3.5 h-3.5" />
                Grade Cor×Tam
              </button>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Cadastrar Peça
              </button>
            </>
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
            Saúde: <span className="font-mono font-semibold text-emerald-400">{inventoryMetrics.stockHealthPct}%</span> · Repor: {inventoryMetrics.lowStockCount}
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

        {canViewCostData && (
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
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
          </div>
        )}

        {canViewCostData && (
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Markup Médio &amp; Alçada Desconto</span>
              <span className="font-mono tabular-nums text-red-400">Máx. {maxDiscountPercent}%</span>
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-red-500 mt-2">
              {formatPercent(inventoryMetrics.averageMarkupPct)}
            </p>
            <p className="text-xs text-zinc-500 mt-2">
              Custo reposição: <span className="font-mono text-zinc-300">{formatCurrencyBRL(inventoryMetrics.replenishmentTotalCost)}</span>
            </p>
          </div>
        )}
      </section>

      {subTab === 'catalogo' && (
        <>
          {/* Active Kits Quick Strip */}
          {productKits.filter((k) => k.active).length > 0 && (
            <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-semibold text-amber-300">Kits &amp; Combos Promocionais Disponíveis no PDV</p>
                <p className="text-zinc-400">Clique para adicionar o combo completo ao carrinho com o desconto automático.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {productKits.filter((k) => k.active).map((kit) => (
                  <button
                    key={kit.id}
                    type="button"
                    onClick={() => handleAddKitToCart(kit)}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#18181B] border border-amber-500/40 hover:border-amber-400 text-white rounded-lg"
                  >
                    + {kit.name} ({formatCurrencyBRL(kit.kitSalePrice)})
                  </button>
                ))}
              </div>
            </div>
          )}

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
                  <option key={c} value={c}>{c}</option>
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
              <span>Leitor USB ativo: bipe a etiqueta para lançar direto no PDV</span>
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
                    <th className="py-3 px-4 text-center">Disp.</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {pagedProducts.map((p) => {
                    const markup = p.costPrice > 0 ? ((p.salePrice - p.costPrice) / p.costPrice) * 100 : 0;
                    const margin = p.salePrice > 0 ? ((p.salePrice - p.costPrice) / p.salePrice) * 100 : 0;
                    const avail = computeProductAvailableStock(p, reservations);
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
                            {formatCurrencyBRL(p.avgCostPrice ?? p.costPrice)}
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
                          {avail.availableQty <= 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Esgotado
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {avail.availableQty} un.
                            </span>
                          ) : (
                            <span className="text-zinc-200 font-medium">
                              {avail.availableQty} un.
                              {avail.reservedQty > 0 && <span className="text-amber-400"> ({avail.reservedQty}r)</span>}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={avail.availableQty <= 0}
                              onClick={() => handleAddToCart(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3 h-3" />
                              Vender
                            </button>
                            {onCreateReservation && (
                              <button
                                type="button"
                                disabled={avail.availableQty <= 0}
                                onClick={() => setReserveTarget(p)}
                                className="p-1 text-zinc-300 hover:text-amber-300 disabled:opacity-40 rounded"
                                title="Reservar peça"
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                            )}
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

      {/* SUBTAB: Vendas, Trocas & Campanhas Promocionais */}
      {subTab === 'vendas_trocas' && (
        <div className="space-y-6">
          {/* Promo Campaigns Card */}
          {canManageProducts && onCreatePromoCampaign && (
            <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <Percent className="w-4 h-4 text-amber-400" />
                Campanhas Promocionais Automáticas no PDV ({promoCampaigns.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!campName.trim()) return;
                  void onCreatePromoCampaign({
                    name: campName.trim(),
                    brandFilter: campBrand.trim(),
                    categoryFilter: '',
                    discountPercent: Math.min(80, Math.max(1, Number(campDiscPct) || 10)),
                    minPieces: Math.max(1, Number(campMinPieces) || 1),
                    validFrom: todayISO(),
                    validUntil: addMonthsISO(todayISO(), 1),
                    active: true,
                  });
                  setCampName('');
                  setCampBrand('');
                }}
                className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  placeholder="Nome da Campanha *"
                  className="sm:col-span-2 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
                <input
                  type="text"
                  value={campBrand}
                  onChange={(e) => setCampBrand(e.target.value)}
                  placeholder="Marca (vazio = todas)"
                  className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={80}
                    value={campDiscPct}
                    onChange={(e) => setCampDiscPct(e.target.value)}
                    placeholder="% Desc."
                    className="w-20 px-2 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={campMinPieces}
                    onChange={(e) => setCampMinPieces(e.target.value)}
                    placeholder="Mín pçs"
                    className="w-20 px-2 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  + Campanha
                </button>
              </form>
              {promoCampaigns.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {promoCampaigns.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onTogglePromoCampaign && void onTogglePromoCampaign(c.id, !c.active)}
                      className={`px-3 py-1.5 text-xs rounded-lg border ${
                        c.active
                          ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                          : 'bg-[#18181B] border-zinc-800 text-zinc-500'
                      }`}
                    >
                      {c.name} ({c.discountPercent}% · mín {c.minPieces} pçs) — {c.active ? 'Ativa' : 'Pausada'}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Recorded Sales + Return Trigger */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Histórico de Vendas PDV &amp; Fluxo de Trocas / Devoluções
                </h3>
                <p className="text-xs text-zinc-400">
                  Localize a venda original para emitir comprovante PDF, retornar peça ao estoque ou registrar avaria
                </p>
              </div>
              <input
                type="text"
                value={salesSearch}
                onChange={(e) => setSalesSearch(e.target.value)}
                placeholder="Buscar código, cliente ou vendedora..."
                className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase text-zinc-400">
                    <th className="py-3 px-4">Código · Data</th>
                    <th className="py-3 px-4">Cliente · Vendedora</th>
                    <th className="py-3 px-4">Peças</th>
                    <th className="py-3 px-4">Pagamento</th>
                    <th className="py-3 px-4 text-right">Valor Líquido</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filteredSales.slice(0, 40).map((sale) => (
                    <tr key={sale.id} className="hover:bg-zinc-900/50">
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-bold text-amber-400">{sale.saleCode}</div>
                        <div className="text-zinc-400">{formatDateBR(sale.saleDate)}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-white">{sale.clientName}</div>
                        <div className="text-zinc-400">{sale.sellerName}</div>
                      </td>
                      <td className="py-2.5 px-4 text-zinc-300">
                        {sale.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                      </td>
                      <td className="py-2.5 px-4 uppercase text-zinc-300">{sale.paymentMethod}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-400">
                        {formatCurrencyBRL(sale.finalTotalBRL)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => downloadSaleReceiptPdf({ businessName, sale })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#18181B] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded"
                          >
                            <FileDown className="w-3 h-3 text-amber-400" />
                            PDF
                          </button>
                          {canProcessReturns && onRecordReturnExchange && sale.status !== 'devolvida' && (
                            <button
                              type="button"
                              onClick={() => openReturnModalForSale(sale)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-semibold rounded whitespace-nowrap"
                            >
                              <RefreshCcw className="w-3 h-3" />
                              Troca / Devol.
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredSales.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-zinc-500">
                        Nenhuma venda PDV registrada neste filtro ainda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Return / Exchange Ledger */}
          {returnExchanges.length > 0 && (
            <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-zinc-800">
                <h3 className="font-display text-sm font-semibold text-white">
                  Trocas &amp; Devoluções Concluídas ({returnExchanges.length})
                </h3>
              </div>
              <div className="divide-y divide-zinc-800 text-xs">
                {returnExchanges.map((ret) => (
                  <div key={ret.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-bold text-red-400">{ret.returnCode}</span>
                      <span className="text-white font-semibold ml-2">{ret.clientName}</span>
                      <span className="text-zinc-400 ml-2">
                        Ref. {ret.originalSaleCode} · {ret.type.toUpperCase()} ({ret.resolution.replace('_', ' ')})
                      </span>
                      <p className="text-zinc-400 mt-0.5">
                        {ret.returnedItems.map((i) => `${i.quantity}x ${i.productName} [${i.condition}]`).join(', ')} · Comissão estornada: {formatCurrencyBRL(ret.commissionDeductedBRL)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-amber-400">
                        {formatCurrencyBRL(ret.totalReturnedBRL)}
                      </span>
                      <button
                        type="button"
                        onClick={() => downloadReturnExchangePdf({ businessName, record: ret })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#18181B] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded"
                      >
                        <FileDown className="w-3 h-3 text-amber-400" />
                        Comprovante PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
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
                        <span className="font-mono text-[11px] text-zinc-400">{row.coveragePct}%</span>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.stockStatus === 'saudavel' ? 'bg-emerald-500' : row.stockStatus === 'baixo' ? 'bg-amber-400' : 'bg-red-600'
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
                <input type="number" step="0.01" value={simCost} onChange={(e) => setSimCost(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Sacola / Etiqueta (R$)</label>
                <input type="number" step="0.5" value={simPack} onChange={(e) => setSimPack(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Rateio Fixo Loja (R$)</label>
                <input type="number" step="1" value={simOverhead} onChange={(e) => setSimOverhead(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Impostos (%)</label>
                <input type="number" step="0.5" value={simTax} onChange={(e) => setSimTax(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Taxa Cartão (%)</label>
                <input type="number" step="0.5" value={simCard} onChange={(e) => setSimCard(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Comissão (%)</label>
                <input type="number" step="0.5" value={simComm} onChange={(e) => setSimComm(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Margem Alvo (%)</label>
                <input type="number" step="1" value={simMargin} onChange={(e) => setSimMargin(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
            </div>
            <div className="space-y-1 pt-1">
              <label className="text-xs text-zinc-400">Testar Preço Manual (Opcional)</label>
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
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">Preço de Venda Ideal Sugerido</p>
              <p className="font-mono text-3xl font-bold text-white mt-1 tabular-nums">{formatCurrencyBRL(simResult.suggestedSalePrice)}</p>
              <p className="text-xs text-zinc-400 mt-1">
                Markup {simResult.markupFactor}x ({formatPercent(simResult.markupPercent)}) sobre o custo de compra
              </p>
            </div>
            <div className="space-y-2 text-xs border-t border-zinc-800 pt-4">
              <div className="flex justify-between">
                <span className="text-zinc-400">Custo Base Total</span>
                <span className="font-mono text-white">{formatCurrencyBRL(simResult.baseCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Impostos + Cartão + Comissão</span>
                <span className="font-mono text-red-400">-{formatCurrencyBRL(simResult.taxValue + simResult.cardFeeValue + simResult.commissionValue)}</span>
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
                  <input type="text" maxLength={40} value={sku} onChange={(e) => setSku(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Código de Barras (EAN-13)</label>
                  <div className="flex gap-2">
                    <input type="text" maxLength={64} value={barcode} onChange={(e) => setBarcode(e.target.value)} className="flex-1 px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                    <button type="button" onClick={() => { setScannerMode('assign'); setScannerOpen(true); }} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-lg">
                      <ScanBarcode className="w-3.5 h-3.5" /> Bipar
                    </button>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Nome da Peça *</label>
                <input type="text" required maxLength={140} value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Marca (Colcci, Reserva...)" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={collection} onChange={(e) => setCollection(e.target.value)} placeholder="Coleção" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  {CATEGORIES.filter((c) => c !== 'Todas').map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="text" value={size} onChange={(e) => setSize(e.target.value)} placeholder="Tamanho" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Cor" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Fornecedor" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input type="number" step="0.01" min="0" required value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="Custo (R$)" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" step="0.01" min="0.01" required value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="Preço Venda" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" min={0} required value={stockQty} onChange={(e) => setStockQty(e.target.value)} placeholder="Estoque" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" min={0} value={minStockQty} onChange={(e) => setMinStockQty(e.target.value)} placeholder="Mínimo" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowProdModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">Cancelar</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  {submitting ? 'Salvando...' : editingProduct ? 'Atualizar Peça' : 'Salvar Peça'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Gerar Grade Cor x Tamanho */}
      {canManageProducts && showVariantModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-amber-500/40 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-bold text-white">Gerar Grade de Variações (Cor × Tamanho)</h3>
              <button type="button" onClick={() => setShowVariantModal(false)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => void handleGenerateVariantsSubmit(e)} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <input type="text" required value={varPrefix} onChange={(e) => setVarPrefix(e.target.value)} placeholder="Prefixo SKU" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" required value={varName} onChange={(e) => setVarName(e.target.value)} placeholder="Nome do Modelo *" className="col-span-2 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="text" value={varBrand} onChange={(e) => setVarBrand(e.target.value)} placeholder="Marca" className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={varCollection} onChange={(e) => setVarCollection(e.target.value)} placeholder="Coleção" className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <select value={varCategory} onChange={(e) => setVarCategory(e.target.value)} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  {CATEGORIES.filter((c) => c !== 'Todas').map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <input type="text" value={varColors} onChange={(e) => setVarColors(e.target.value)} placeholder="Cores separadas por vírgula (Preto, Bege)" className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              <input type="text" value={varSizes} onChange={(e) => setVarSizes(e.target.value)} placeholder="Tamanhos separados por vírgula (P, M, G)" className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              <div className="grid grid-cols-3 gap-2">
                <input type="number" step="0.01" value={varCost} onChange={(e) => setVarCost(e.target.value)} placeholder="Custo (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" step="0.01" value={varSale} onChange={(e) => setVarSale(e.target.value)} placeholder="Venda (R$)" className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="number" min={0} value={varStockEach} onChange={(e) => setVarStockEach(e.target.value)} placeholder="Qtd / var." className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowVariantModal(false)} className="px-4 py-2 bg-zinc-800 text-zinc-300 rounded-lg">Cancelar</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 bg-amber-400 text-black font-semibold rounded-lg">Gerar SKUs com EAN-13</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Quick Reservation */}
      {reserveTarget && onCreateReservation && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!reserveClientName.trim()) return;
              await onCreateReservation({
                productId: reserveTarget.id,
                quantity: 1,
                clientId: '',
                clientName: reserveClientName.trim(),
                hoursValid: Math.max(1, Number(reserveHours) || 24),
                notes: 'Reserva rápida pelo Catálogo',
              });
              setReserveTarget(null);
              setReserveClientName('');
              setScanNotice(`Peça "${reserveTarget.name}" reservada por ${reserveHours}h.`);
            }}
            className="bg-[#111114] border border-amber-500/40 rounded-2xl w-full max-w-md p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">Reservar {reserveTarget.name}</h3>
              <button type="button" onClick={() => setReserveTarget(null)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" required value={reserveClientName} onChange={(e) => setReserveClientName(e.target.value)} placeholder="Nome da cliente *" className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
            <input type="number" min={1} max={168} value={reserveHours} onChange={(e) => setReserveHours(e.target.value)} placeholder="Validade (horas)" className="w-full px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReserveTarget(null)} className="px-4 py-2 bg-zinc-800 text-zinc-300 rounded-lg">Cancelar</button>
              <button type="submit" className="px-4 py-2 bg-amber-400 text-black font-semibold rounded-lg">Confirmar Reserva</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Registrar Venda PDV */}
      {showSaleModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-amber-500/40 rounded-2xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="font-display text-base font-semibold text-white">Registrar Venda PDV — Toque Final Boutique</h3>
                <p className="text-xs text-zinc-400">Baixa automática no estoque, cálculo de margem real e registro financeiro</p>
              </div>
              <button type="button" onClick={() => setShowSaleModal(false)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleConfirmSale} className="mt-4 space-y-4">
              {clients.length > 0 && (
                <select value={selectedClientId} onChange={(e) => handlePickClientForSale(e.target.value)} className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="">Selecionar cliente para preencher automaticamente...</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.recordCode})</option>)}
                </select>
              )}

              {promoMatch && (
                <div className="bg-emerald-950/35 border border-emerald-700/50 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                  <span className="text-emerald-200">
                    Campanha ativa elegível: <strong>{promoMatch.campaignName}</strong> (-{formatCurrencyBRL(promoMatch.discountBRL)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiscount(promoMatch.discountBRL.toFixed(2))}
                    className="px-2.5 py-1 bg-emerald-600 text-white font-semibold rounded"
                  >
                    Aplicar Promoção
                  </button>
                </div>
              )}

              <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800 bg-[#18181B]">
                {cartItems.map(({ product, quantity, unitPrice }) => (
                  <div key={product.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-white">{product.name}</p>
                      <p className="text-zinc-400">Tam {product.size} · Disp: {product.stockQty} · Unit: {formatCurrencyBRL(unitPrice)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={product.stockQty}
                        value={quantity}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(product.stockQty, Number(e.target.value) || 1));
                          setCart((prev) => prev.map((i) => (i.productId === product.id ? { ...i, quantity: val } : i)));
                        }}
                        className="w-14 px-2 py-1 text-center font-mono bg-[#111114] border border-zinc-700 rounded text-white"
                      />
                      <span className="font-mono tabular-nums font-semibold text-white w-24 text-right">{formatCurrencyBRL(unitPrice * quantity)}</span>
                      <button type="button" onClick={() => setCart((prev) => prev.filter((i) => i.productId !== product.id))} className="text-zinc-500 hover:text-red-400">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input type="text" required value={saleClientName} onChange={(e) => setSaleClientName(e.target.value)} placeholder="Nome do Cliente *" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={saleClientDoc} onChange={(e) => setSaleClientDoc(e.target.value)} placeholder="CPF" className="px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                <input type="text" value={saleClientPhone} onChange={(e) => setSaleClientPhone(e.target.value)} placeholder="WhatsApp" className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select value={saleSellerName} onChange={(e) => setSaleSellerName(e.target.value)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  {sellersList.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="promissoria">Nota Promissória (Crediário)</option>
                  <option value="pix">Pix Loja</option>
                  <option value="avista">Dinheiro à Vista</option>
                  <option value="cartao_debito">Cartão Débito</option>
                  <option value="cartao">Cartão Crédito</option>
                  <option value="credito_loja">Crédito em Loja</option>
                  <option value="gift_card">Vale-Presente</option>
                </select>
                <select value={saleAccountId} onChange={(e) => setSaleAccountId(e.target.value)} className="px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                  <option value="">Sem conta vinculada</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Desconto (R$) — Alçada {maxDiscountPercent}%</label>
                  <input type="number" step="0.01" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Vale-Presente (Código)</label>
                  <input type="text" value={giftCardCodeInput} onChange={(e) => setGiftCardCodeInput(e.target.value)} placeholder={matchedGiftCard ? `Saldo ${formatCurrencyBRL(matchedGiftCard.balanceBRL)}` : 'Ex: VALE-100'} className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white" />
                </div>
                <div className="flex items-end">
                  {clientStoreCreditBalance > 0 && (
                    <label className="flex items-center gap-2 bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 w-full text-amber-300">
                      <input type="checkbox" checked={useStoreCredit} onChange={(e) => setUseStoreCredit(e.target.checked)} />
                      Usar Crédito Loja ({formatCurrencyBRL(clientStoreCreditBalance)})
                    </label>
                  )}
                </div>
              </div>

              {exceedsDiscountCap && onRequestApproval && (
                <div className="bg-red-950/35 border border-red-700/60 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-red-200">Desconto ({discountPct.toFixed(1)}%) acima da alçada do seu cargo ({maxDiscountPercent}%).</span>
                  <button type="button" onClick={() => void handleEscalateDiscount()} className="px-3 py-1 bg-amber-400 text-black font-semibold rounded">
                    Solicitar Aprovação
                  </button>
                </div>
              )}

              {approvalSentNotice && (
                <div className="bg-emerald-950/35 border border-emerald-700 rounded-lg p-2.5 text-xs text-emerald-200">
                  {approvalSentNotice}
                </div>
              )}

              {paymentMethod === 'promissoria' && (
                <div className="grid grid-cols-2 gap-3 bg-red-950/30 border border-red-900/50 rounded-lg p-3.5">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Qtd de Parcelas</label>
                    <input type="number" min={1} max={120} value={installmentsCount} onChange={(e) => setInstallmentsCount(e.target.value)} className="w-full px-3 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Vencimento 1ª Parcela</label>
                    <input type="date" value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} className="w-full px-3 py-1.5 text-sm font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white" />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between bg-[#18181B] border border-zinc-800 rounded-lg px-4 py-3 text-sm">
                <span className="font-medium text-zinc-300">Total Líquido a Receber</span>
                <span className="font-mono tabular-nums text-lg font-bold text-emerald-400">{formatCurrencyBRL(cartTotal)}</span>
              </div>

              {saleError && (
                <div role="alert" className="rounded-lg border border-red-800 bg-red-950/30 px-3 py-2 text-xs text-red-200">{saleError}</div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowSaleModal(false)} className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg">Cancelar</button>
                <button type="submit" disabled={submitting || cartItems.length === 0 || exceedsDiscountCap} className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg">
                  {submitting ? 'Processando...' : 'Concluir Venda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Troca / Devolução */}
      {returnSaleTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleConfirmReturnSubmit(e)} className="bg-[#111114] border border-red-500/40 rounded-2xl w-full max-w-xl p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Troca / Devolução da Venda {returnSaleTarget.saleCode}
                </h3>
                <p className="text-zinc-400">Cliente: {returnSaleTarget.clientName} · Vendedora: {returnSaleTarget.sellerName}</p>
              </div>
              <button type="button" onClick={() => setReturnSaleTarget(null)} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <select value={returnType} onChange={(e) => setReturnType(e.target.value as 'troca' | 'devolucao')} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                <option value="troca">Troca de Peça</option>
                <option value="devolucao">Devolução</option>
              </select>
              <select value={returnResolution} onChange={(e) => setReturnResolution(e.target.value as 'credito_loja' | 'reembolso' | 'troca_peca')} className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white">
                <option value="credito_loja">Gerar Crédito em Loja</option>
                <option value="reembolso">Reembolso Financeiro</option>
                <option value="troca_peca">Troca Direta por Outra Peça</option>
              </select>
            </div>

            <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800">
              {returnSaleTarget.items.map((item) => {
                const cfg = returnLinesState[item.productId] || { qty: 0, condition: 'revenda' as const };
                return (
                  <div key={item.productId} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">{item.name} ({item.sku})</p>
                      <p className="text-zinc-400">Comprado: {item.quantity}x {formatCurrencyBRL(item.unitPrice)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={item.quantity}
                        value={cfg.qty}
                        onChange={(e) =>
                          setReturnLinesState((prev) => ({
                            ...prev,
                            [item.productId]: { ...cfg, qty: Math.min(item.quantity, Math.max(0, Number(e.target.value) || 0)) },
                          }))
                        }
                        className="w-16 px-2 py-1 text-center font-mono bg-[#18181B] border border-zinc-700 rounded text-white"
                      />
                      <select
                        value={cfg.condition}
                        onChange={(e) =>
                          setReturnLinesState((prev) => ({
                            ...prev,
                            [item.productId]: { ...cfg, condition: e.target.value as 'revenda' | 'avaria' },
                          }))
                        }
                        className="px-2 py-1 bg-[#18181B] border border-zinc-700 rounded text-white"
                      >
                        <option value="revenda">Devolver ao Estoque</option>
                        <option value="avaria">Marcar Avaria (Perda)</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            <input
              type="text"
              required
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Motivo da troca / devolução (obrigatório) *"
              className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />

            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 flex items-center justify-between">
              <div>
                <p className="text-zinc-300">Total Devolvido: <strong className="font-mono text-amber-400">{formatCurrencyBRL(returnTotalsPreview.totalReturnedBRL)}</strong></p>
                <p className="text-zinc-400">Estorno Comissão ({returnSaleTarget.sellerName}): <strong className="font-mono text-red-400">{formatCurrencyBRL(returnTotalsPreview.commissionDeductedBRL)}</strong></p>
              </div>
              <button type="submit" disabled={returnItemsDraft.length === 0} className="px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg">
                Confirmar Operação
              </button>
            </div>
          </form>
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
              setScanNotice(`Código ${code} não cadastrado.`);
            }
          }
        }}
      />

      {/* Hanger Barcode Tag Generator Modal */}
      <BarcodeLabelModal
        product={labelProduct}
        batchProducts={batchLabels}
        businessName={businessName}
        onClose={() => {
          setLabelProduct(null);
          setBatchLabels([]);
        }}
      />
    </div>
  );
};
