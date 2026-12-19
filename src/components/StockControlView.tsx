import React, { useMemo, useState } from 'react';
import * as XLSX from '@e965/xlsx';
import {
  AlertTriangle,
  ArrowDownUp,
  BookmarkCheck,
  Boxes,
  ClipboardCheck,
  Download,
  FileDown,
  FileSpreadsheet,
  FilterX,
  Layers,
  LoaderCircle,
  Minus,
  PackagePlus,
  Plus,
  Ruler,
  ScanBarcode,
  Search,
  Sparkles,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueInventoryMetrics,
  BoutiqueProduct,
  FinancialTransaction,
  PhysicalCountSession,
  ProductKit,
  PromissoryNote,
  PurchaseOrder,
  PurchaseOrderLine,
  StockControlRow,
  StockMovementEntry,
  StockMovementType,
  StockReservation,
  SupplierRecord,
} from '../types/finance';
import {
  computeBoutiqueRetailKpis,
  computeCategoryInventorySummary,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  todayISO,
} from '../lib/financeEngine';
import {
  computeDynamicMinStock,
  computeProductAvailableStock,
} from '../lib/inventoryEngine';
import { downloadPurchaseOrderPdf } from '../lib/pdfReport';
import { getUserFacingErrorMessage } from '../lib/userErrors';
import { ListPaginationBar } from './ListPaginationBar';

interface StockControlViewProps {
  products: BoutiqueProduct[];
  inventoryMetrics: BoutiqueInventoryMetrics;
  stockRows: StockControlRow[];
  canViewCostData: boolean;
  canManageProducts: boolean;
  canManagePurchases?: boolean;
  notes?: PromissoryNote[];
  transactions?: FinancialTransaction[];
  appointments?: BoutiqueAppointment[];
  clients?: BoutiqueClient[];
  stockMovements?: StockMovementEntry[];
  suppliers?: SupplierRecord[];
  purchaseOrders?: PurchaseOrder[];
  reservations?: StockReservation[];
  productKits?: ProductKit[];
  physicalCounts?: PhysicalCountSession[];
  businessName?: string;
  onAdjustStock: (product: BoutiqueProduct, delta: number, reason: string) => Promise<void>;
  onCreateProduct?: (input: Omit<BoutiqueProduct, 'id' | 'ownerId'>) => Promise<void>;
  onOpenBarcodeLookup: () => void;
  onOpenImportProducts: () => void;
  onCreateSupplier?: (input: Omit<SupplierRecord, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onCreatePurchaseOrder?: (input: {
    supplierId: string;
    expectedDeliveryDate: string;
    freightCostBRL: number;
    extraCostsBRL: number;
    lines: PurchaseOrderLine[];
    notes: string;
  }) => Promise<void>;
  onReceivePurchaseOrder?: (params: {
    poId: string;
    freightAppliedBRL: number;
    receivedByProductId: Record<string, number>;
    notes: string;
  }) => Promise<void>;
  onStartPhysicalCount?: (blindMode: boolean, notes: string) => Promise<void>;
  onUpdatePhysicalCountItem?: (countId: string, productId: string, countedQty: number) => Promise<void>;
  onApplyPhysicalCount?: (countId: string) => Promise<void>;
  onCreateReservation?: (input: {
    productId: string;
    quantity: number;
    clientId: string;
    clientName: string;
    hoursValid: number;
    notes: string;
  }) => Promise<void>;
  onUpdateReservationStatus?: (reservationId: string, status: StockReservation['status']) => Promise<void>;
  onCreateProductKit?: (input: {
    kitSku: string;
    name: string;
    items: { productId: string; quantity: number }[];
    kitSalePrice: number;
  }) => Promise<void>;
  onToggleProductKit?: (kitId: string, active: boolean) => Promise<void>;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  compra: 'Compra',
  venda: 'Venda',
  troca: 'Troca',
  devolucao: 'Devolução',
  avaria: 'Avaria',
  ajuste: 'Ajuste',
  consignacao: 'Consignado',
};

const generateEan13 = (): string => {
  const base = `789${Math.floor(100000000 + Math.random() * 899999999)}`.slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
};

const safeCsvCell = (v: unknown): string => {
  const raw = String(v ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
};

export const StockControlView: React.FC<StockControlViewProps> = ({
  products,
  inventoryMetrics,
  stockRows,
  canViewCostData,
  canManageProducts,
  canManagePurchases = canManageProducts,
  notes = [],
  transactions = [],
  appointments = [],
  clients = [],
  stockMovements = [],
  suppliers = [],
  purchaseOrders = [],
  reservations = [],
  productKits = [],
  physicalCounts = [],
  businessName = 'Toque Final Boutique',
  onAdjustStock,
  onCreateProduct,
  onOpenBarcodeLookup,
  onOpenImportProducts,
  onCreateSupplier,
  onCreatePurchaseOrder,
  onReceivePurchaseOrder,
  onStartPhysicalCount,
  onUpdatePhysicalCountItem,
  onApplyPhysicalCount,
  onCreateReservation,
  onUpdateReservationStatus,
  onCreateProductKit,
  onToggleProductKit,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | StockControlRow['stockStatus']>('todos');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [brandFilter, setBrandFilter] = useState('Todas');
  const [sizeFilter, setSizeFilter] = useState('Todos');
  const [collectionFilter, setCollectionFilter] = useState('Todas');
  const [brandSelectorQuery, setBrandSelectorQuery] = useState('');
  const [categorySelectorQuery, setCategorySelectorQuery] = useState('');
  const [selectorSort, setSelectorSort] = useState<'units' | 'retail' | 'alerts' | 'alpha'>('units');
  const [activeSubView, setActiveSubView] = useState<
    'estoque' | 'grade_abc' | 'movimentacoes' | 'compras' | 'inventario' | 'reservas_kits'
  >('estoque');
  const [page, setPage] = useState(1);

  // Add new product modal state
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [newProdError, setNewProdError] = useState<string | null>(null);
  const [npName, setNpName] = useState('');
  const [npSku, setNpSku] = useState('');
  const [npBarcode, setNpBarcode] = useState('');
  const [npBrand, setNpBrand] = useState('');
  const [npCollection, setNpCollection] = useState('Essencial');
  const [npSeason, setNpSeason] = useState('Atemporal');
  const [npCategory, setNpCategory] = useState('Vestidos');
  const [npSize, setNpSize] = useState('M');
  const [npColor, setNpColor] = useState('');
  const [npSupplier, setNpSupplier] = useState('');
  const [npCostPrice, setNpCostPrice] = useState('');
  const [npSalePrice, setNpSalePrice] = useState('');
  const [npStockQty, setNpStockQty] = useState('1');
  const [npMinStockQty, setNpMinStockQty] = useState('2');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustingProductId, setAdjustingProductId] = useState<string | null>(null);
  const [stockAdjustError, setStockAdjustError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Movement filter state
  const [movFilterType, setMovFilterType] = useState<'todos' | StockMovementType>('todos');
  const [movSearch, setMovSearch] = useState('');

  // Supplier & PO form state
  const [supName, setSupName] = useState('');
  const [supCnpj, setSupCnpj] = useState('');
  const [supWhatsapp, setSupWhatsapp] = useState('');
  const [supLeadDays, setSupLeadDays] = useState('7');
  const [supScore, setSupScore] = useState('5');
  const [supTerms, setSupTerms] = useState('30/60 dias');
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poProductId, setPoProductId] = useState('');
  const [poQty, setPoQty] = useState('6');
  const [poUnitCost, setPoUnitCost] = useState('');
  const [poFreight, setPoFreight] = useState('45');
  const [poDeliveryDate, setPoDeliveryDate] = useState(todayISO());
  const [poDraftLines, setPoDraftLines] = useState<PurchaseOrderLine[]>([]);
  const [receivingPoId, setReceivingPoId] = useState<string | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [receiveFreight, setReceiveFreight] = useState('0');

  // Physical count state
  const [blindCountMode, setBlindCountMode] = useState(true);
  const [countNotes, setCountNotes] = useState('');

  // Reservation & Kit state
  const [resProdId, setResProdId] = useState('');
  const [resClientId, setResClientId] = useState('');
  const [resClientName, setResClientName] = useState('');
  const [resQty, setResQty] = useState('1');
  const [resHours, setResHours] = useState('48');
  const [kitSku, setKitSku] = useState('');
  const [kitName, setKitName] = useState('');
  const [kitProdId, setKitProdId] = useState('');
  const [kitProdQty, setKitProdQty] = useState('1');
  const [kitItemsDraft, setKitItemsDraft] = useState<{ productId: string; quantity: number }[]>([]);
  const [kitPrice, setKitPrice] = useState('');

  const retailKpis = useMemo(
    () =>
      computeBoutiqueRetailKpis({
        products,
        notes,
        transactions,
        appointments,
      }),
    [products, notes, transactions, appointments]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const brands = useMemo(() => {
    const set = new Set<string>(['Todas']);
    products.forEach((p) => {
      const b = (p.brand || p.supplier || 'Toque Final').trim();
      if (b) set.add(b);
    });
    return Array.from(set).sort((a, b) => (a === 'Todas' ? -1 : b === 'Todas' ? 1 : a.localeCompare(b)));
  }, [products]);

  const sizes = useMemo(() => {
    const set = new Set<string>(['Todos']);
    products.forEach((p) => {
      if (p.size?.trim()) set.add(p.size.trim());
    });
    return Array.from(set);
  }, [products]);

  const collections = useMemo(() => {
    const set = new Set<string>(['Todas']);
    products.forEach((p) => {
      const c = (p.collection || 'Essencial').trim();
      if (c) set.add(c);
    });
    return Array.from(set);
  }, [products]);

  const brandSummary = useMemo(() => {
    const map = new Map<string, { brand: string; skuCount: number; units: number; costValue: number; retailValue: number }>();
    products.forEach((p) => {
      const brand = (p.brand || p.supplier || 'Toque Final').trim();
      const prev = map.get(brand) || { brand, skuCount: 0, units: 0, costValue: 0, retailValue: 0 };
      const unitCost = p.avgCostPrice ?? p.costPrice ?? 0;
      prev.skuCount += 1;
      prev.units += p.stockQty || 0;
      prev.costValue += (p.stockQty || 0) * unitCost;
      prev.retailValue += (p.stockQty || 0) * (p.salePrice || 0);
      map.set(brand, prev);
    });
    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        costValue: Number(entry.costValue.toFixed(2)),
        retailValue: Number(entry.retailValue.toFixed(2)),
      }))
      .sort((a, b) => b.retailValue - a.retailValue);
  }, [products]);

  const categorySummary = useMemo(
    () => computeCategoryInventorySummary(products),
    [products]
  );

  const baseMatchesWithoutBrandOrCategory = (
    row: StockControlRow,
    opts: { ignoreBrand?: boolean; ignoreCategory?: boolean }
  ) => {
    if (statusFilter !== 'todos' && row.stockStatus !== statusFilter) return false;
    if (!opts.ignoreCategory && categoryFilter !== 'Todas' && row.product.category !== categoryFilter) return false;
    const rowBrand = (row.product.brand || row.product.supplier || 'Toque Final').trim();
    if (!opts.ignoreBrand && brandFilter !== 'Todas' && rowBrand !== brandFilter) return false;
    if (sizeFilter !== 'Todos' && (row.product.size || '').trim() !== sizeFilter) return false;
    const rowCollection = (row.product.collection || 'Essencial').trim();
    if (collectionFilter !== 'Todas' && rowCollection !== collectionFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      row.product.name.toLowerCase().includes(q) ||
      row.product.sku.toLowerCase().includes(q) ||
      (row.product.barcode || '').toLowerCase().includes(q) ||
      (row.product.brand || '').toLowerCase().includes(q) ||
      (row.product.collection || '').toLowerCase().includes(q) ||
      (row.product.color || '').toLowerCase().includes(q) ||
      row.product.supplier.toLowerCase().includes(q)
    );
  };

  const liveBrandCards = useMemo(() => {
    const map = new Map<
      string,
      { label: string; skuCount: number; units: number; alerts: number; retailValue: number }
    >();
    products.forEach((p) => {
      const label = (p.brand || p.supplier || 'Toque Final').trim();
      if (!map.has(label)) map.set(label, { label, skuCount: 0, units: 0, alerts: 0, retailValue: 0 });
    });
    stockRows.forEach((row) => {
      if (!baseMatchesWithoutBrandOrCategory(row, { ignoreBrand: true })) return;
      const label = (row.product.brand || row.product.supplier || 'Toque Final').trim();
      const entry = map.get(label) || { label, skuCount: 0, units: 0, alerts: 0, retailValue: 0 };
      entry.skuCount += 1;
      entry.units += row.product.stockQty || 0;
      if (row.stockStatus === 'esgotado' || row.stockStatus === 'critico' || row.stockStatus === 'baixo') {
        entry.alerts += 1;
      }
      entry.retailValue += (row.product.stockQty || 0) * (row.product.salePrice || 0);
      map.set(label, entry);
    });
    const q = brandSelectorQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter((item) => !q || item.label.toLowerCase().includes(q))
      .sort((a, b) => {
        if (selectorSort === 'alpha') return a.label.localeCompare(b.label);
        if (selectorSort === 'retail') return b.retailValue - a.retailValue;
        if (selectorSort === 'alerts') return b.alerts - a.alerts || b.units - a.units;
        return b.units - a.units || b.retailValue - a.retailValue;
      });
  }, [products, stockRows, categoryFilter, sizeFilter, collectionFilter, statusFilter, search, brandSelectorQuery, selectorSort]);

  const liveCategoryCards = useMemo(() => {
    const map = new Map<
      string,
      { label: string; skuCount: number; units: number; alerts: number; retailValue: number }
    >();
    products.forEach((p) => {
      const label = (p.category || 'Sem Categoria').trim();
      if (!map.has(label)) map.set(label, { label, skuCount: 0, units: 0, alerts: 0, retailValue: 0 });
    });
    stockRows.forEach((row) => {
      if (!baseMatchesWithoutBrandOrCategory(row, { ignoreCategory: true })) return;
      const label = (row.product.category || 'Sem Categoria').trim();
      const entry = map.get(label) || { label, skuCount: 0, units: 0, alerts: 0, retailValue: 0 };
      entry.skuCount += 1;
      entry.units += row.product.stockQty || 0;
      if (row.stockStatus === 'esgotado' || row.stockStatus === 'critico' || row.stockStatus === 'baixo') {
        entry.alerts += 1;
      }
      entry.retailValue += (row.product.stockQty || 0) * (row.product.salePrice || 0);
      map.set(label, entry);
    });
    const q = categorySelectorQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter((item) => !q || item.label.toLowerCase().includes(q))
      .sort((a, b) => {
        if (selectorSort === 'alpha') return a.label.localeCompare(b.label);
        if (selectorSort === 'retail') return b.retailValue - a.retailValue;
        if (selectorSort === 'alerts') return b.alerts - a.alerts || b.units - a.units;
        return b.units - a.units || b.retailValue - a.retailValue;
      });
  }, [products, stockRows, brandFilter, sizeFilter, collectionFilter, statusFilter, search, categorySelectorQuery, selectorSort]);

  const maxBrandUnits = useMemo(
    () => Math.max(1, ...liveBrandCards.map((b) => b.units)),
    [liveBrandCards]
  );
  const maxCategoryUnits = useMemo(
    () => Math.max(1, ...liveCategoryCards.map((c) => c.units)),
    [liveCategoryCards]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (statusFilter !== 'todos' && row.stockStatus !== statusFilter) return false;
      if (categoryFilter !== 'Todas' && row.product.category !== categoryFilter) return false;
      const rowBrand = (row.product.brand || row.product.supplier || 'Toque Final').trim();
      if (brandFilter !== 'Todas' && rowBrand !== brandFilter) return false;
      if (sizeFilter !== 'Todos' && (row.product.size || '').trim() !== sizeFilter) return false;
      const rowCollection = (row.product.collection || 'Essencial').trim();
      if (collectionFilter !== 'Todas' && rowCollection !== collectionFilter) return false;
      if (!q) return true;
      return (
        row.product.name.toLowerCase().includes(q) ||
        row.product.sku.toLowerCase().includes(q) ||
        (row.product.barcode || '').toLowerCase().includes(q) ||
        (row.product.brand || '').toLowerCase().includes(q) ||
        (row.product.collection || '').toLowerCase().includes(q) ||
        (row.product.color || '').toLowerCase().includes(q) ||
        row.product.supplier.toLowerCase().includes(q)
      );
    });
  }, [stockRows, statusFilter, categoryFilter, brandFilter, sizeFilter, collectionFilter, search]);

  const filteredTotals = useMemo(() => {
    let units = 0;
    let reserved = 0;
    let available = 0;
    let retailValue = 0;
    let costValue = 0;
    filteredRows.forEach((r) => {
      const avail = computeProductAvailableStock(r.product, reservations);
      units += avail.physicalQty;
      reserved += avail.reservedQty;
      available += avail.availableQty;
      retailValue += avail.physicalQty * (r.product.salePrice || 0);
      costValue += avail.physicalQty * (r.product.avgCostPrice ?? r.product.costPrice ?? 0);
    });
    return { units, reserved, available, retailValue, costValue };
  }, [filteredRows, reservations]);

  const hasActiveFilters =
    statusFilter !== 'todos' ||
    categoryFilter !== 'Todas' ||
    brandFilter !== 'Todas' ||
    sizeFilter !== 'Todos' ||
    collectionFilter !== 'Todas' ||
    search.trim().length > 0;

  const clearAllFilters = () => {
    setStatusFilter('todos');
    setCategoryFilter('Todas');
    setBrandFilter('Todas');
    setSizeFilter('Todos');
    setCollectionFilter('Todas');
    setSearch('');
    setPage(1);
  };

  const handleOpenAddProduct = () => {
    setNewProdError(null);
    const nextNum = String(products.length + 1).padStart(3, '0');
    setNpSku(`TF-${nextNum}`);
    setNpBarcode(generateEan13());
    setNpName('');
    setNpBrand(brandFilter !== 'Todas' ? brandFilter : '');
    setNpCollection(collectionFilter !== 'Todas' ? collectionFilter : 'Essencial');
    setNpSeason('Atemporal');
    setNpCategory(categoryFilter !== 'Todas' ? categoryFilter : 'Vestidos');
    setNpSize(sizeFilter !== 'Todos' ? sizeFilter : 'M');
    setNpColor('');
    setNpSupplier(suppliers[0]?.name || '');
    setNpCostPrice('');
    setNpSalePrice('');
    setNpStockQty('1');
    setNpMinStockQty('2');
    setIsAddProductOpen(true);
  };

  const handleSubmitNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateProduct) return;
    const name = npName.trim();
    const sku = npSku.trim().toUpperCase();
    const salePrice = Number(npSalePrice.replace(',', '.'));
    const costPrice = canViewCostData ? Math.max(0, Number(npCostPrice.replace(',', '.')) || 0) : 0;
    const stockQty = Math.max(0, Math.round(Number(npStockQty) || 0));
    const minStockQty = Math.max(0, Math.round(Number(npMinStockQty) || 1));

    if (!name || name.length < 2) {
      setNewProdError('Informe o nome da peça (mínimo 2 caracteres).');
      return;
    }
    if (!sku) {
      setNewProdError('Informe um código SKU único.');
      return;
    }
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      setNewProdError('Informe um preço de venda maior que zero.');
      return;
    }

    setSavingProduct(true);
    setNewProdError(null);
    try {
      await onCreateProduct({
        name,
        sku,
        barcode: npBarcode.trim() || generateEan13(),
        brand: npBrand.trim() || 'Toque Final',
        collection: npCollection.trim() || 'Essencial',
        season: npSeason.trim() || 'Atemporal',
        category: npCategory.trim() || 'Vestidos',
        size: npSize.trim() || 'U',
        color: npColor.trim() || 'Única',
        supplier: npSupplier.trim() || npBrand.trim() || 'Fornecedor Geral',
        costPrice,
        avgCostPrice: costPrice,
        salePrice,
        stockQty,
        minStockQty,
        lastPurchaseDate: todayISO(),
      });
      setIsAddProductOpen(false);
      setFeedback(`Peça "${name}" (${sku}) adicionada ao estoque com sucesso.`);
    } catch (error) {
      setNewProdError(getUserFacingErrorMessage(error, 'Não foi possível cadastrar a peça.'));
    } finally {
      setSavingProduct(false);
    }
  };

  const handleExportStockCsv = () => {
    const headers = [
      'Marca',
      'Coleção',
      'Peça',
      'SKU',
      'EAN-13',
      'Categoria',
      'Tamanho',
      'Cor',
      'Fornecedor',
      'Estoque Físico',
      'Reservado',
      'Disponível',
      'Mínimo',
      'Status',
      ...(canViewCostData ? ['Custo Médio (R$)', 'Valor Custo Total (R$)'] : []),
      'Preço Venda (R$)',
      'Valor Venda Total (R$)',
    ];
    const lines = [headers.map(safeCsvCell).join(';')];
    filteredRows.forEach((row) => {
      const avail = computeProductAvailableStock(row.product, reservations);
      const unitCost = row.product.avgCostPrice ?? row.product.costPrice ?? 0;
      const cols: (string | number)[] = [
        row.product.brand || row.product.supplier || 'Toque Final',
        row.product.collection || 'Essencial',
        row.product.name,
        row.product.sku,
        row.product.barcode || '',
        row.product.category,
        row.product.size,
        row.product.color,
        row.product.supplier,
        avail.physicalQty,
        avail.reservedQty,
        avail.availableQty,
        row.product.minStockQty,
        row.stockStatus,
        ...(canViewCostData
          ? [unitCost.toFixed(2).replace('.', ','), (unitCost * avail.physicalQty).toFixed(2).replace('.', ',')]
          : []),
        (row.product.salePrice || 0).toFixed(2).replace('.', ','),
        ((row.product.salePrice || 0) * avail.physicalQty).toFixed(2).replace('.', ','),
      ];
      lines.push(cols.map(safeCsvCell).join(';'));
    });
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Estoque_Toque_Final_${todayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFeedback(`${filteredRows.length} SKU(s) exportado(s) para CSV.`);
  };

  const handleExportRestockExcel = () => {
    const data = stockRows
      .filter((r) => r.deficitQty > 0)
      .map((r) => {
        const unitCost = r.product.avgCostPrice ?? r.product.costPrice ?? 0;
        const suggestedQty = Math.max(2, r.deficitQty);
        return {
          Marca: r.product.brand || r.product.supplier || 'Toque Final',
          SKU: r.product.sku,
          Peça: r.product.name,
          Categoria: r.product.category,
          Tamanho: r.product.size,
          Cor: r.product.color,
          'Estoque Atual': r.product.stockQty,
          'Estoque Mínimo': r.product.minStockQty,
          'Qtd Sugerida Reposição': suggestedQty,
          'Custo Unit. (R$)': Number(unitCost.toFixed(2)),
          'Subtotal Reposição (R$)': Number((unitCost * suggestedQty).toFixed(2)),
          Fornecedor: r.product.supplier,
        };
      });
    const ws = XLSX.utils.json_to_sheet(data.length > 0 ? data : [{ Status: 'Sem itens em déficit de reposição' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Reposicao');
    XLSX.writeFile(wb, `Pedido_Reposicao_Estoque_${todayISO()}.xlsx`);
    setFeedback(`Planilha de reposição gerada com ${data.length} SKU(s) prioritário(s).`);
  };

  const npCostNum = Number(npCostPrice.replace(',', '.')) || 0;
  const npSaleNum = Number(npSalePrice.replace(',', '.')) || 0;
  const npMarkupPct = npCostNum > 0 ? ((npSaleNum - npCostNum) / npCostNum) * 100 : 0;
  const npMarginPct = npSaleNum > 0 ? ((npSaleNum - npCostNum) / npSaleNum) * 100 : 0;

  const pageSize = 15;
  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page]
  );

  const filteredMovements = useMemo(() => {
    const q = movSearch.trim().toLowerCase();
    return stockMovements
      .filter((m) => {
        if (movFilterType !== 'todos' && m.movementType !== movFilterType) return false;
        if (!q) return true;
        return (
          m.productName.toLowerCase().includes(q) ||
          m.sku.toLowerCase().includes(q) ||
          m.operatorName.toLowerCase().includes(q) ||
          m.reason.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [stockMovements, movFilterType, movSearch]);

  const deficitRows = useMemo(
    () => stockRows.filter((r) => r.deficitQty > 0),
    [stockRows]
  );

  const activeReservationsCount = useMemo(
    () => reservations.filter((r) => r.status === 'ativa').length,
    [reservations]
  );

  const handleAdjustStock = async (p: BoutiqueProduct, delta: number) => {
    const reason = adjustmentReason.trim();
    if (reason.length < 3) {
      setStockAdjustError('Informe o motivo do ajuste antes de alterar o estoque.');
      return;
    }

    setAdjustingProductId(p.id);
    setStockAdjustError(null);
    try {
      await onAdjustStock(p, delta, reason);
    } catch (error) {
      setStockAdjustError(getUserFacingErrorMessage(error, 'Não foi possível ajustar o estoque. Tente novamente.'));
    } finally {
      setAdjustingProductId(null);
    }
  };

  const handleCreateSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateSupplier || !supName.trim()) return;
    await onCreateSupplier({
      name: supName.trim(),
      cnpj: supCnpj.trim(),
      contactName: supName.trim(),
      whatsapp: supWhatsapp.trim(),
      email: '',
      leadTimeDays: Math.max(1, Number(supLeadDays) || 7),
      qualityScore: Math.min(5, Math.max(1, Number(supScore) || 5)),
      paymentTerms: supTerms.trim() || '30 dias',
      brandsSupplied: '',
      notes: '',
    });
    setSupName('');
    setSupCnpj('');
    setSupWhatsapp('');
    setFeedback('Fornecedor cadastrado com sucesso.');
  };

  const handleAddPoLine = () => {
    const prod = products.find((p) => p.id === poProductId);
    if (!prod) return;
    const qty = Math.max(1, Math.round(Number(poQty) || 1));
    const unitCost = Math.max(0, Number(poUnitCost.replace(',', '.')) || prod.costPrice || 0);
    setPoDraftLines((prev) => {
      const exists = prev.find((l) => l.productId === prod.id);
      if (exists) {
        return prev.map((l) =>
          l.productId === prod.id ? { ...l, orderedQty: l.orderedQty + qty, unitCostBRL: unitCost } : l
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          productName: prod.name,
          size: prod.size,
          color: prod.color,
          orderedQty: qty,
          receivedQty: 0,
          unitCostBRL: unitCost,
        },
      ];
    });
    setPoProductId('');
    setPoUnitCost('');
  };

  const handleGenerateDeficitRestockPo = async () => {
    if (!onCreatePurchaseOrder || deficitRows.length === 0) return;
    const supplier = suppliers[0];
    const lines: PurchaseOrderLine[] = deficitRows.slice(0, 20).map((r) => ({
      productId: r.product.id,
      sku: r.product.sku,
      productName: r.product.name,
      size: r.product.size,
      color: r.product.color,
      orderedQty: Math.max(2, r.deficitQty),
      receivedQty: 0,
      unitCostBRL: r.product.avgCostPrice ?? r.product.costPrice,
    }));
    await onCreatePurchaseOrder({
      supplierId: supplier?.id || 'sup_geral',
      expectedDeliveryDate: poDeliveryDate,
      freightCostBRL: Number(poFreight.replace(',', '.')) || 0,
      extraCostsBRL: 0,
      lines,
      notes: 'Pedido automático gerado por ruptura / estoque mínimo.',
    });
    setFeedback(`Pedido de reposição gerado com ${lines.length} SKU(s) em déficit.`);
  };

  const handleSubmitPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePurchaseOrder || poDraftLines.length === 0) return;
    await onCreatePurchaseOrder({
      supplierId: poSupplierId || suppliers[0]?.id || 'sup_geral',
      expectedDeliveryDate: poDeliveryDate,
      freightCostBRL: Math.max(0, Number(poFreight.replace(',', '.')) || 0),
      extraCostsBRL: 0,
      lines: poDraftLines,
      notes: 'Pedido de compra manual via Estoque',
    });
    setPoDraftLines([]);
    setFeedback('Pedido de compra registrado.');
  };

  const handleConfirmPoReceipt = async (po: PurchaseOrder) => {
    if (!onReceivePurchaseOrder) return;
    const receivedByProductId: Record<string, number> = {};
    for (const line of po.lines) {
      const pending = Math.max(0, line.orderedQty - line.receivedQty);
      const rawVal = receiveQtyMap[line.productId];
      const qty = rawVal !== undefined ? Math.min(pending, Math.max(0, Math.round(Number(rawVal) || 0))) : pending;
      if (qty > 0) receivedByProductId[line.productId] = qty;
    }
    if (Object.keys(receivedByProductId).length === 0) return;
    await onReceivePurchaseOrder({
      poId: po.id,
      freightAppliedBRL: Math.max(0, Number(receiveFreight.replace(',', '.')) || 0),
      receivedByProductId,
      notes: `Recebimento conferido em ${todayISO()}`,
    });
    setReceivingPoId(null);
    setReceiveQtyMap({});
    setFeedback(`Recebimento do pedido ${po.poCode} aplicado com recálculo do custo médio ponderado.`);
  };

  const handleCreateReservationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateReservation || !resProdId) return;
    const client = clients.find((c) => c.id === resClientId);
    const cname = client?.name || resClientName.trim();
    if (!cname) return;
    await onCreateReservation({
      productId: resProdId,
      quantity: Math.max(1, Math.round(Number(resQty) || 1)),
      clientId: client?.id || '',
      clientName: cname,
      hoursValid: Math.max(1, Math.round(Number(resHours) || 48)),
      notes: 'Reserva de balcão / atendimento',
    });
    setResProdId('');
    setResClientName('');
    setFeedback('Reserva registrada com bloqueio automático de saldo.');
  };

  const handleAddKitItem = () => {
    if (!kitProdId) return;
    const qty = Math.max(1, Math.round(Number(kitProdQty) || 1));
    setKitItemsDraft((prev) => {
      const exists = prev.find((i) => i.productId === kitProdId);
      if (exists) {
        return prev.map((i) => (i.productId === kitProdId ? { ...i, quantity: i.quantity + qty } : i));
      }
      return [...prev, { productId: kitProdId, quantity: qty }];
    });
    setKitProdId('');
  };

  const handleCreateKitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateProductKit || !kitName.trim() || kitItemsDraft.length === 0) return;
    await onCreateProductKit({
      kitSku: kitSku.trim() || `KIT-${Date.now().toString().slice(-4)}`,
      name: kitName.trim(),
      items: kitItemsDraft,
      kitSalePrice: Math.max(1, Number(kitPrice.replace(',', '.')) || 199),
    });
    setKitSku('');
    setKitName('');
    setKitItemsDraft([]);
    setKitPrice('');
    setFeedback('Combo / Kit criado com sucesso.');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            Gestão de Estoque, Compras &amp; Auditoria Física
          </span>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Grade de Tamanhos, Kardex, Fornecedores &amp; Inventário
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Controle de ruptura, histórico imutável de entradas/saídas, custo médio ponderado e reservas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManageProducts && onCreateProduct && (
            <button
              type="button"
              onClick={handleOpenAddProduct}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap transition-colors"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              Adicionar Nova Peça
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBarcodeLookup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap transition-colors"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Bipar Código
          </button>
          <button
            type="button"
            onClick={handleExportStockCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 hover:bg-emerald-900/50 rounded-lg whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            CSV
          </button>
          {canViewCostData && (
            <button
              type="button"
              onClick={handleExportRestockExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg whitespace-nowrap transition-colors"
            >
              <FileDown className="w-3.5 h-3.5 text-amber-400" />
              Reposição .xlsx
            </button>
          )}
          {canManageProducts && (
            <button
              type="button"
              onClick={onOpenImportProducts}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Importar Planilha
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="bg-emerald-950/35 border border-emerald-700/60 rounded-xl px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-300 hover:text-white font-semibold">
            Fechar
          </button>
        </div>
      )}

      {/* KPIs */}
      <section className={`grid grid-cols-1 sm:grid-cols-2 ${canViewCostData ? 'xl:grid-cols-3' : 'xl:grid-cols-3'} gap-4`}>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Saúde da Grade &amp; Arara</span>
            <Boxes className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {inventoryMetrics.stockHealthPct}%
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {inventoryMetrics.totalPiecesInStock} peças · {inventoryMetrics.totalSkus} SKUs · {brandSummary.length} marca(s)
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Rupturas / Estoque Baixo</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-400 mt-2">
            {inventoryMetrics.lowStockCount} SKUs
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {inventoryMetrics.outOfStockCount} zerado(s) · {activeReservationsCount} reserva(s) ativa(s)
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>P.A. &amp; Ticket Médio Loja</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-2">
            {retailKpis.piecesPerTicketPA.toFixed(2)} pçs/venda
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Ticket Médio: {formatCurrencyBRL(retailKpis.averageTicketBRL)}
          </p>
        </div>

        {canViewCostData && (
          <>
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 tf-card-lift">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Capital em Custo (CMV)</span>
                <Layers className="w-4 h-4 text-zinc-400" />
              </div>
              <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
                {formatCurrencyBRL(inventoryMetrics.inventoryCostValue)}
              </p>
              <p className="text-xs text-emerald-400 mt-1">
                Varejo potencial: {formatCurrencyBRL(inventoryMetrics.inventoryRetailValue)}
              </p>
            </div>

            <div className="bg-[#111114] border border-amber-500/30 rounded-xl p-5 tf-card-lift">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Lucro Bruto Potencial</span>
                <Tag className="w-4 h-4 text-amber-400" />
              </div>
              <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-2">
                {formatCurrencyBRL(inventoryMetrics.potentialGrossProfit)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Markup: <span className="text-amber-300 font-mono">{formatPercent(inventoryMetrics.averageMarkupPct)}</span> · Margem:{' '}
                <span className="text-emerald-300 font-mono">{formatPercent(inventoryMetrics.averageGrossMarginPct)}</span>
              </p>
            </div>

            <div className="bg-[#111114] border border-red-500/30 rounded-xl p-5 tf-card-lift">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Custo de Reposição (Déficit)</span>
                <Truck className="w-4 h-4 text-red-400" />
              </div>
              <p className="font-mono tabular-nums text-2xl font-bold text-red-300 mt-2">
                {formatCurrencyBRL(inventoryMetrics.replenishmentTotalCost)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                {deficitRows.length} SKU(s) abaixo do mínimo
              </p>
            </div>
          </>
        )}
      </section>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'estoque', label: 'Estoque & Saldo Disponível', icon: Boxes },
            { id: 'grade_abc', label: 'Grade & Curva ABC', icon: Ruler },
            { id: 'movimentacoes', label: `Movimentações (${stockMovements.length})`, icon: ArrowDownUp },
            ...(canManagePurchases ? [{ id: 'compras', label: `Compras & Fornecedores (${purchaseOrders.length})`, icon: Truck }] : []),
            ...(canManageProducts ? [{ id: 'inventario', label: `Inventário Físico (${physicalCounts.length})`, icon: ClipboardCheck }] : []),
            { id: 'reservas_kits', label: `Reservas (${activeReservationsCount}) & Kits (${productKits.length})`, icon: BookmarkCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSubView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubView(tab.id as typeof activeSubView)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-red-600 text-white'
                  : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Estoque Geral */}
      {activeSubView === 'estoque' && (
        <>
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
              <div className="mb-4">
                <h3 className="font-display text-base font-semibold text-white">
                  {canViewCostData ? 'Valor por Categoria (Custo vs Venda)' : 'Valor de Estoque por Categoria'}
                </h3>
                <p className="text-xs text-zinc-400">
                  Concentração de peças e valor potencial em cada categoria
                </p>
              </div>
              <div className="h-56 w-full">
                {categorySummary.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categorySummary} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(1)}k`} />
                      <Tooltip formatter={(v: unknown) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {canViewCostData && <Bar dataKey="costValue" name="Custo Investido" fill="#71717A" radius={[4, 4, 0, 0]} maxBarSize={28} />}
                      <Bar dataKey="retailValue" name="Valor de Venda" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                    Cadastre peças para gerar o mapa de valor por categoria.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
              <div className="mb-4">
                <h3 className="font-display text-base font-semibold text-white">
                  {canViewCostData ? 'Desempenho por Marca (Custo vs Venda)' : 'Participação por Marca'}
                </h3>
                <p className="text-xs text-zinc-400">
                  Top marcas em estoque — clique nas etiquetas abaixo para filtrar
                </p>
              </div>
              <div className="h-56 w-full">
                {brandSummary.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={brandSummary.slice(0, 8)} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="brand" tick={{ fontSize: 10, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `R$${(v / 1000).toFixed(1)}k`} />
                      <Tooltip formatter={(v: unknown) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {canViewCostData && <Bar dataKey="costValue" name="Custo" fill="#52525B" radius={[4, 4, 0, 0]} maxBarSize={28} />}
                      <Bar dataKey="retailValue" name="Venda Potencial" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                    Nenhuma marca cadastrada ainda.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Advanced Brand & Category Selector with Real-Time Piece Counts */}
          {(brandSummary.length > 0 || categorySummary.length > 0) && (
            <section className="bg-gradient-to-br from-[#141418] via-[#111114] to-[#14110b] border border-amber-500/25 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                    Seletor Avançado de Marcas &amp; Categorias (Tempo Real)
                  </span>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Exibindo{' '}
                    <strong className="font-mono text-white">{filteredRows.length}</strong> SKU(s) ·{' '}
                    <strong className="font-mono text-amber-300">{filteredTotals.units}</strong> peças físicas ·{' '}
                    <strong className="font-mono text-emerald-400">{filteredTotals.available}</strong> disponíveis ·{' '}
                    <strong className="font-mono text-white">{formatCurrencyBRL(filteredTotals.retailValue)}</strong> em venda
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Ordenar marcas e categorias"
                    value={selectorSort}
                    onChange={(e) => setSelectorSort(e.target.value as typeof selectorSort)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#18181B] border border-zinc-700 rounded-lg text-zinc-200"
                  >
                    <option value="units">Ordenar: Peças ↓</option>
                    <option value="retail">Ordenar: Valor ↓</option>
                    <option value="alerts">Ordenar: Alertas ↓</option>
                    <option value="alpha">Ordenar: A–Z</option>
                  </select>
                  {(hasActiveFilters || brandSelectorQuery || categorySelectorQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        clearAllFilters();
                        setBrandSelectorQuery('');
                        setCategorySelectorQuery('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-red-950/50 border border-red-700/60 text-red-200 hover:bg-red-900/50 rounded-lg transition-colors"
                    >
                      <FilterX className="w-3.5 h-3.5" />
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* Brands Panel */}
                <div className="rounded-xl border border-zinc-800/90 bg-[#0d0d10]/80 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                      Marcas / Grifes ({liveBrandCards.length})
                    </span>
                    <div className="relative w-44">
                      <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={brandSelectorQuery}
                        onChange={(e) => setBrandSelectorQuery(e.target.value)}
                        placeholder="Buscar marca..."
                        className="w-full pl-7 pr-2 py-1 text-[11px] bg-[#18181B] border border-zinc-800 focus:border-amber-400 rounded-md text-white placeholder:text-zinc-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBrandFilter('Todas');
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all duration-200 ${
                        brandFilter === 'Todas'
                          ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-black border-amber-300 shadow-sm'
                          : 'bg-[#18181B] text-zinc-300 border-zinc-800 hover:border-amber-400/60'
                      }`}
                    >
                      Todas <span className="font-mono text-[11px] opacity-80">({liveBrandCards.reduce((s, x) => s + x.units, 0)} pçs)</span>
                    </button>
                    {liveBrandCards.map((b) => {
                      const selected = brandFilter === b.label;
                      const sharePct = Math.round((b.units / maxBrandUnits) * 100);
                      return (
                        <button
                          key={b.label}
                          type="button"
                          onClick={() => {
                            setBrandFilter(selected ? 'Todas' : b.label);
                            setPage(1);
                          }}
                          className={`group relative overflow-hidden px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all duration-200 ${
                            selected
                              ? 'bg-gradient-to-r from-red-600 to-red-700 text-white border-amber-400/70 shadow-sm'
                              : b.units === 0
                                ? 'bg-[#141418] text-zinc-500 border-zinc-800/70 hover:border-zinc-700'
                                : 'bg-[#18181B] text-zinc-200 border-zinc-800 hover:border-amber-400/60 hover:-translate-y-0.5'
                          }`}
                        >
                          <div
                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-all ${
                              selected ? 'bg-amber-300' : 'bg-amber-500/50 group-hover:bg-amber-400'
                            }`}
                            style={{ width: `${sharePct}%` }}
                          />
                          <span>{b.label}</span>{' '}
                          <span className={`font-mono text-[11px] ${selected ? 'text-amber-200' : 'text-zinc-400'}`}>
                            {b.units} pçs
                          </span>
                          {b.alerts > 0 && (
                            <span
                              className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                selected ? 'bg-black/30 text-amber-200' : 'bg-red-950 text-red-300 border border-red-800/60'
                              }`}
                            >
                              !{b.alerts}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {liveBrandCards.length === 0 && (
                      <span className="text-[11px] text-zinc-500 py-2">Nenhuma marca encontrada.</span>
                    )}
                  </div>
                </div>

                {/* Categories Panel */}
                <div className="rounded-xl border border-zinc-800/90 bg-[#0d0d10]/80 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                      Categorias ({liveCategoryCards.length})
                    </span>
                    <div className="relative w-44">
                      <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={categorySelectorQuery}
                        onChange={(e) => setCategorySelectorQuery(e.target.value)}
                        placeholder="Buscar categoria..."
                        className="w-full pl-7 pr-2 py-1 text-[11px] bg-[#18181B] border border-zinc-800 focus:border-amber-400 rounded-md text-white placeholder:text-zinc-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter('Todas');
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all duration-200 ${
                        categoryFilter === 'Todas'
                          ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-black border-amber-300 shadow-sm'
                          : 'bg-[#18181B] text-zinc-300 border-zinc-800 hover:border-amber-400/60'
                      }`}
                    >
                      Todas <span className="font-mono text-[11px] opacity-80">({liveCategoryCards.reduce((s, x) => s + x.units, 0)} pçs)</span>
                    </button>
                    {liveCategoryCards.map((c) => {
                      const selected = categoryFilter === c.label;
                      const sharePct = Math.round((c.units / maxCategoryUnits) * 100);
                      return (
                        <button
                          key={c.label}
                          type="button"
                          onClick={() => {
                            setCategoryFilter(selected ? 'Todas' : c.label);
                            setPage(1);
                          }}
                          className={`group relative overflow-hidden px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all duration-200 ${
                            selected
                              ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-black border-amber-300 shadow-sm'
                              : c.units === 0
                                ? 'bg-[#141418] text-zinc-500 border-zinc-800/70 hover:border-zinc-700'
                                : 'bg-[#18181B] text-zinc-200 border-zinc-800 hover:border-amber-400/60 hover:-translate-y-0.5'
                          }`}
                        >
                          <div
                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-all ${
                              selected ? 'bg-black/40' : 'bg-red-500/50 group-hover:bg-red-400'
                            }`}
                            style={{ width: `${sharePct}%` }}
                          />
                          <span>{c.label}</span>{' '}
                          <span className={`font-mono text-[11px] ${selected ? 'text-black/80' : 'text-zinc-400'}`}>
                            {c.units} pçs
                          </span>
                          {c.alerts > 0 && (
                            <span
                              className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                selected ? 'bg-black/20 text-black' : 'bg-red-950 text-red-300 border border-red-800/60'
                              }`}
                            >
                              !{c.alerts}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {liveCategoryCards.length === 0 && (
                      <span className="text-[11px] text-zinc-500 py-2">Nenhuma categoria encontrada.</span>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'esgotado', label: 'Esgotado' },
                    { id: 'critico', label: 'Crítico' },
                    { id: 'baixo', label: 'No Limite' },
                    { id: 'saudavel', label: 'Saudável' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(f.id);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      statusFilter === f.id
                        ? 'bg-red-600 text-white'
                        : 'bg-[#18181B] border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <select
                  aria-label="Filtrar por marca"
                  value={brandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-amber-500/40 rounded-lg text-amber-300"
                >
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      Marca: {b}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por categoria"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      Cat.: {c}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por tamanho"
                  value={sizeFilter}
                  onChange={(e) => {
                    setSizeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
                >
                  {sizes.map((s) => (
                    <option key={s} value={s}>
                      Tam.: {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por coleção"
                  value={collectionFilter}
                  onChange={(e) => {
                    setCollectionFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
                >
                  {collections.map((c) => (
                    <option key={c} value={c}>
                      Col.: {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canManageProducts && (
                  <label className="text-[11px] text-zinc-400">
                    Motivo obrigatório do ajuste
                    <input
                      type="text"
                      value={adjustmentReason}
                      onChange={(event) => setAdjustmentReason(event.target.value)}
                      maxLength={120}
                      placeholder="Ex.: contagem física, avaria..."
                      className="mt-1 block w-52 rounded-lg border border-zinc-800 bg-[#18181B] px-3 py-2 text-xs text-white"
                    />
                  </label>
                )}
                <div className="relative w-60 self-end">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Buscar peça, marca, cor, SKU..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 py-2 bg-[#141418] border-b border-zinc-800/80 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-zinc-400">
              <span>
                Resultado: <strong className="text-white font-mono">{filteredRows.length}</strong> SKU(s)
              </span>
              <span>
                Físico: <strong className="text-white font-mono">{filteredTotals.units}</strong> un.
              </span>
              <span>
                Reservado: <strong className="text-amber-400 font-mono">{filteredTotals.reserved}</strong> un.
              </span>
              <span>
                Disponível: <strong className="text-emerald-400 font-mono">{filteredTotals.available}</strong> un.
              </span>
              <span>
                Venda potencial: <strong className="text-amber-300 font-mono">{formatCurrencyBRL(filteredTotals.retailValue)}</strong>
              </span>
              {canViewCostData && (
                <span>
                  Custo total: <strong className="text-zinc-200 font-mono">{formatCurrencyBRL(filteredTotals.costValue)}</strong>
                </span>
              )}
            </div>

            {stockAdjustError && (
              <div role="alert" className="mx-4 mt-3 rounded-lg border border-red-800 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                {stockAdjustError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">Marca · Peça · SKU · Barras</th>
                    <th className="py-3 px-4">Coleção / Grade</th>
                    <th className="py-3 px-4 text-center">Físico / Res. / Disp.</th>
                    <th className="py-3 px-4 text-center">Mínimo Dinâmico</th>
                    <th className="py-3 px-4">Status</th>
                    {canViewCostData && <th className="py-3 px-4 text-right">Custo Médio</th>}
                    {canManageProducts && <th className="py-3 px-4 text-right">Ajuste Rápido</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {pagedRows.map((row) => {
                    const avail = computeProductAvailableStock(row.product, reservations);
                    const dyn = computeDynamicMinStock(row.product, stockMovements);
                    return (
                      <tr key={row.product.id} className="hover:bg-zinc-900/50">
                        <td className="py-3 px-4">
                          <div className="text-[11px] font-semibold text-amber-400">
                            {row.product.brand || row.product.supplier || 'Toque Final'}
                          </div>
                          <div className="font-semibold text-white text-sm">{row.product.name}</div>
                          <div className="font-mono text-[11px] text-zinc-400">
                            SKU: {row.product.sku} · EAN: {row.product.barcode || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-zinc-300">
                          <div>{row.product.collection || 'Essencial'}</div>
                          <div className="text-zinc-400">
                            {row.product.category} · Tam {row.product.size}
                            {row.product.color ? ` · ${row.product.color}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-white">
                          <span className="font-semibold">{avail.physicalQty}</span>
                          {avail.reservedQty > 0 && (
                            <span className="text-amber-400"> / -{avail.reservedQty}r</span>
                          )}
                          <span className="text-emerald-400 font-bold"> ({avail.availableQty})</span>
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-zinc-300">
                          <div>{dyn.recommendedMinQty} un.</div>
                          <div className="text-[10px] text-zinc-500">
                            {dyn.daysOfCover !== null ? `${dyn.daysOfCover}d cob.` : `Mín fixo ${row.product.minStockQty}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          {row.stockStatus === 'esgotado' ? (
                            <span className="inline-flex items-center gap-1 text-red-500">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Esgotado
                            </span>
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
                            {formatCurrencyBRL(row.product.avgCostPrice ?? row.product.costPrice)}
                          </td>
                        )}
                        {canManageProducts && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={row.product.stockQty <= 0 || !adjustmentReason.trim() || Boolean(adjustingProductId)}
                                onClick={() => void handleAdjustStock(row.product, -1)}
                                className="p-1.5 bg-[#18181B] border border-zinc-800 hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg text-zinc-300"
                                title="Baixar 1 unidade"
                              >
                                {adjustingProductId === row.product.id ? <LoaderCircle className="w-3 h-3 animate-spin" /> : <Minus className="w-3 h-3" />}
                              </button>
                              <button
                                type="button"
                                disabled={!adjustmentReason.trim() || Boolean(adjustingProductId)}
                                onClick={() => void handleAdjustStock(row.product, 1)}
                                className="p-1.5 bg-[#18181B] border border-zinc-800 hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 rounded-lg text-emerald-400"
                                title="Adicionar 1 unidade"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-zinc-500">
                        Nenhuma peça encontrada com esses filtros.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <ListPaginationBar
              currentPage={page}
              totalItems={filteredRows.length}
              pageSize={pageSize}
              onPageChange={setPage}
              itemLabel="SKUs no estoque"
            />
          </section>
        </>
      )}

      {/* TAB 2: Grade & Curva ABC */}
      {activeSubView === 'grade_abc' && (
        <div className="space-y-6">
          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Ruler className="w-4 h-4 text-amber-400" />
                Detector de Ruptura na Grade de Tamanhos
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {retailKpis.sizeGridBreaks.map((sz) => (
                <div
                  key={sz.size}
                  className={`rounded-xl border p-3.5 ${
                    sz.healthLabel === 'ruptura_critica'
                      ? 'bg-red-950/35 border-red-800/60'
                      : sz.healthLabel === 'alerta_ruptura'
                        ? 'bg-amber-950/25 border-amber-600/50'
                        : 'bg-[#18181B] border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-bold text-white">{sz.size}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        sz.healthLabel === 'ruptura_critica'
                          ? 'text-red-400'
                          : sz.healthLabel === 'alerta_ruptura'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {sz.healthLabel === 'ruptura_critica' ? 'Ruptura' : sz.healthLabel === 'alerta_ruptura' ? 'Baixo' : 'OK'}
                    </span>
                  </div>
                  <p className="font-mono text-sm font-bold text-zinc-100 mt-1">{sz.totalUnits} pçs</p>
                  <p className="text-[11px] text-zinc-400">{sz.skusCount} SKU(s)</p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-red-500" />
                Curva ABC de Peças &amp; Sugestão de Giro
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">Classe</th>
                    <th className="py-3 px-4">Marca · Coleção · Peça</th>
                    <th className="py-3 px-4">Tam</th>
                    <th className="py-3 px-4 text-center">Qtd</th>
                    <th className="py-3 px-4 text-right">Potencial Venda</th>
                    <th className="py-3 px-4 text-right">% Acum.</th>
                    <th className="py-3 px-4">Ação Recomendada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {retailKpis.abcCurve.map((item) => (
                    <tr key={item.productId} className="hover:bg-zinc-900/50">
                      <td className="py-3 px-4 font-mono font-bold">
                        <span className={item.abcClass === 'A' ? 'text-emerald-400' : item.abcClass === 'B' ? 'text-amber-400' : 'text-red-400'}>
                          Curva {item.abcClass}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{item.name}</div>
                        <div className="text-[11px] text-zinc-400">{item.brand} · {item.collection} · {item.sku}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-200">{item.size}</td>
                      <td className="py-3 px-4 text-center font-mono text-white">{item.stockQty}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-amber-400">{formatCurrencyBRL(item.retailTotal)}</td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-300">{formatPercent(item.cumulativePct)}</td>
                      <td className="py-3 px-4 text-zinc-300">{item.markdownSuggestion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Histórico de Movimentações (Kardex) */}
      {activeSubView === 'movimentacoes' && (
        <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Histórico Imutável de Movimentações (Kardex)
              </h3>
              <p className="text-xs text-zinc-400">
                Rastreabilidade completa de compras, vendas, trocas, devoluções, avarias, ajustes e consignações
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={movFilterType}
                onChange={(e) => setMovFilterType(e.target.value as 'todos' | StockMovementType)}
                className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="todos">Todos os Tipos</option>
                {Object.entries(MOVEMENT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar SKU, peça, operador ou motivo..."
                className="px-3 py-1.5 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white w-60"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Peça · SKU</th>
                  <th className="py-3 px-4 text-center">Variação</th>
                  <th className="py-3 px-4 text-center">Saldo Antes → Depois</th>
                  <th className="py-3 px-4">Operadora</th>
                  <th className="py-3 px-4">Motivo / Referência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredMovements.slice(0, 60).map((m) => (
                  <tr key={m.id} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 px-4 font-mono text-zinc-300">
                      {m.occurredAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-amber-300">
                      {MOVEMENT_LABELS[m.movementType] || m.movementType}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-white">{m.productName}</div>
                      <div className="font-mono text-[11px] text-zinc-400">{m.sku} · Tam {m.size}</div>
                    </td>
                    <td className={`py-2.5 px-4 text-center font-mono font-bold ${m.quantityDelta > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono text-zinc-300">
                      {m.balanceBefore} → <strong className="text-white">{m.balanceAfter}</strong>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-300">{m.operatorName}</td>
                    <td className="py-2.5 px-4 text-zinc-300">{m.reason}</td>
                  </tr>
                ))}
                {filteredMovements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-zinc-500">
                      Nenhuma movimentação registrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: Compras & Fornecedores */}
      {canManagePurchases && activeSubView === 'compras' && (
        <div className="space-y-6">
          {/* Quick Restock Alert Banner */}
          {deficitRows.length > 0 && (
            <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-300">
                  {deficitRows.length} SKU(s) abaixo do estoque mínimo ideal
                </p>
                <p className="text-xs text-zinc-300">
                  Gere um Pedido de Compra em rascunho em 1 clique para repor a grade com frete rateado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateDeficitRestockPo()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
              >
                <PackagePlus className="w-4 h-4" />
                Gerar Pedido de Reposição Automático
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Suppliers Directory & Create */}
            <section className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-white">
                Cadastro &amp; Score de Fornecedores ({suppliers.length})
              </h3>
              <form onSubmit={(e) => void handleCreateSupplierSubmit(e)} className="space-y-3 border-b border-zinc-800 pb-4">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="Razão / Marca Fornecedor *"
                    className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <input
                    type="text"
                    value={supCnpj}
                    onChange={(e) => setSupCnpj(e.target.value)}
                    placeholder="CNPJ"
                    className="px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={supWhatsapp}
                    onChange={(e) => setSupWhatsapp(e.target.value)}
                    placeholder="WhatsApp"
                    className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={supLeadDays}
                    onChange={(e) => setSupLeadDays(e.target.value)}
                    placeholder="Prazo (dias)"
                    title="Lead time médio em dias"
                    className="px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <select
                    value={supScore}
                    onChange={(e) => setSupScore(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-amber-300"
                  >
                    <option value="5">Nota 5★</option>
                    <option value="4">Nota 4★</option>
                    <option value="3">Nota 3★</option>
                    <option value="2">Nota 2★</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={supTerms}
                    onChange={(e) => setSupTerms(e.target.value)}
                    placeholder="Condição pagto (ex: 30/60d)"
                    className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap">
                    + Fornecedor
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {suppliers.map((sup) => (
                  <div key={sup.id} className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">{sup.name}</p>
                      <p className="text-zinc-400">
                        Prazo {sup.leadTimeDays}d · {sup.paymentTerms || 'À combinar'}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-amber-400">{sup.qualityScore}/5★</span>
                  </div>
                ))}
                {suppliers.length === 0 && (
                  <p className="text-xs text-zinc-500">Nenhum fornecedor cadastrado.</p>
                )}
              </div>
            </section>

            {/* Create PO Form */}
            <section className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-white">
                Novo Pedido de Compra com Rateio de Frete
              </h3>
              <form onSubmit={(e) => void handleSubmitPo(e)} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={poSupplierId}
                    onChange={(e) => setPoSupplierId(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Selecionar Fornecedor...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={poDeliveryDate}
                    onChange={(e) => setPoDeliveryDate(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={poFreight}
                    onChange={(e) => setPoFreight(e.target.value)}
                    placeholder="Frete previsto (R$)"
                    className="px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#18181B] border border-zinc-800 rounded-lg p-3">
                  <select
                    value={poProductId}
                    onChange={(e) => {
                      setPoProductId(e.target.value);
                      const prod = products.find((p) => p.id === e.target.value);
                      if (prod) setPoUnitCost(String(prod.costPrice));
                    }}
                    className="sm:col-span-6 px-3 py-2 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  >
                    <option value="">Escolha a peça para incluir no pedido...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.sku} — {p.name} ({p.size})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={poQty}
                    onChange={(e) => setPoQty(e.target.value)}
                    placeholder="Qtd"
                    className="sm:col-span-2 px-2.5 py-2 text-xs font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={poUnitCost}
                    onChange={(e) => setPoUnitCost(e.target.value)}
                    placeholder="Custo Un."
                    className="sm:col-span-2 px-2.5 py-2 text-xs font-mono bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddPoLine}
                    className="sm:col-span-2 px-3 py-2 text-xs font-semibold text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                  >
                    Incluir
                  </button>
                </div>

                {poDraftLines.length > 0 && (
                  <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800 text-xs">
                    {poDraftLines.map((l) => (
                      <div key={l.productId} className="px-3 py-2 flex items-center justify-between">
                        <span className="text-white">{l.sku} — {l.productName} ({l.size})</span>
                        <span className="font-mono text-amber-300">
                          {l.orderedQty} un. x {formatCurrencyBRL(l.unitCostBRL)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={poDraftLines.length === 0}
                    className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-lg"
                  >
                    Emitir Pedido de Compra
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* PO History & Partial Receiving */}
          <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">
                Pedidos de Compra &amp; Recebimento Parcial com Custo Médio
              </h3>
            </div>
            <div className="divide-y divide-zinc-800">
              {purchaseOrders.map((po) => {
                const isReceiving = receivingPoId === po.id;
                const hasPending = po.lines.some((l) => l.receivedQty < l.orderedQty);
                return (
                  <div key={po.id} className="p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-bold text-amber-400">{po.poCode}</span>
                        <span className="text-white font-semibold ml-2">{po.supplierName}</span>
                        <span className="text-zinc-400 ml-2">Entrega: {formatDateBR(po.expectedDeliveryDate)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-white font-semibold">
                          Total {formatCurrencyBRL(po.totalCostBRL)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200 uppercase font-semibold">
                          {po.status.replace('_', ' ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadPurchaseOrderPdf({ businessName, po })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                        >
                          <FileDown className="w-3.5 h-3.5 text-amber-400" />
                          PDF
                        </button>
                        {hasPending && po.status !== 'cancelado' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReceivingPoId(isReceiving ? null : po.id);
                              setReceiveFreight(String(po.receipts.length === 0 ? po.freightCostBRL : 0));
                            }}
                            className="px-3 py-1 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                          >
                            {isReceiving ? 'Cancelar Conf.' : 'Receber Mercadoria'}
                          </button>
                        )}
                      </div>
                    </div>

                    {isReceiving && (
                      <div className="bg-[#18181B] border border-emerald-700/50 rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-emerald-300">Conferência de Recebimento Parcial / Total</span>
                          <label className="text-zinc-400">
                            Frete desta remessa (R$):
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={receiveFreight}
                              onChange={(e) => setReceiveFreight(e.target.value)}
                              className="ml-2 w-24 px-2 py-1 font-mono bg-[#111114] border border-zinc-700 rounded text-white"
                            />
                          </label>
                        </div>
                        {po.lines.map((line) => {
                          const pending = Math.max(0, line.orderedQty - line.receivedQty);
                          if (pending === 0) return null;
                          return (
                            <div key={line.productId} className="flex items-center justify-between gap-2 border-t border-zinc-800 pt-2">
                              <span className="text-white">
                                {line.sku} — {line.productName} (Pendente: {pending} de {line.orderedQty})
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={pending}
                                value={receiveQtyMap[line.productId] ?? String(pending)}
                                onChange={(e) =>
                                  setReceiveQtyMap((prev) => ({ ...prev, [line.productId]: e.target.value }))
                                }
                                className="w-20 px-2 py-1 text-center font-mono bg-[#111114] border border-zinc-700 rounded text-white"
                              />
                            </div>
                          );
                        })}
                        <div className="flex justify-end pt-2">
                          <button
                            type="button"
                            onClick={() => void handleConfirmPoReceipt(po)}
                            className="px-4 py-1.5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                          >
                            Confirmar Entrada &amp; Recalcular Custo Médio
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {purchaseOrders.length === 0 && (
                <div className="p-8 text-center text-xs text-zinc-500">
                  Nenhum pedido de compra emitido até o momento.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Inventário Físico */}
      {canManageProducts && activeSubView === 'inventario' && (
        <div className="space-y-6">
          <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <h3 className="font-display text-base font-semibold text-white">
                Nova Sessão de Contagem Física (Inventário Cego ou Guiado)
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-2 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={blindCountMode}
                    onChange={(e) => setBlindCountMode(e.target.checked)}
                    className="rounded border-zinc-700 bg-[#18181B]"
                  />
                  Contagem Cega (oculta saldo do sistema até conciliação)
                </label>
                <input
                  type="text"
                  value={countNotes}
                  onChange={(e) => setCountNotes(e.target.value)}
                  placeholder="Observação da contagem (ex: Arara Principal)"
                  className="px-3 py-1.5 bg-[#18181B] border border-zinc-800 rounded-lg text-white w-64"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onStartPhysicalCount && void onStartPhysicalCount(blindCountMode, countNotes)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              Iniciar Nova Contagem
            </button>
          </section>

          {physicalCounts.map((cnt) => (
            <section key={cnt.id} className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-amber-400">{cnt.countCode}</span>
                  <span className="text-white font-semibold ml-2">Operadora: {cnt.operatorName}</span>
                  <span className="text-zinc-400 ml-2">({cnt.blindMode ? 'Cega' : 'Guiada'})</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-zinc-300">
                    Divergência total: <strong className="text-red-400">{cnt.totalDivergenceUnits} un.</strong>
                  </span>
                  {cnt.status === 'em_andamento' && onApplyPhysicalCount && (
                    <button
                      type="button"
                      onClick={() => void onApplyPhysicalCount(cnt.id)}
                      className="px-3.5 py-1.5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                    >
                      Aplicar Ajustes &amp; Concluir
                    </button>
                  )}
                  {cnt.status === 'concluida' && (
                    <span className="text-emerald-400 font-semibold">Concluída</span>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase text-zinc-400">
                      <th className="py-2.5 px-4">SKU · Peça</th>
                      <th className="py-2.5 px-4 text-center">Sistema</th>
                      <th className="py-2.5 px-4 text-center">Contado Físico</th>
                      <th className="py-2.5 px-4 text-center">Diferença</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {cnt.items.map((item) => (
                      <tr key={item.productId}>
                        <td className="py-2 px-4">
                          <span className="font-mono text-zinc-400 mr-2">{item.sku}</span>
                          <span className="text-white">{item.productName} ({item.size})</span>
                        </td>
                        <td className="py-2 px-4 text-center font-mono text-zinc-400">
                          {cnt.blindMode && cnt.status === 'em_andamento' ? '••' : item.systemQty}
                        </td>
                        <td className="py-2 px-4 text-center">
                          {cnt.status === 'em_andamento' && onUpdatePhysicalCountItem ? (
                            <input
                              type="number"
                              min={0}
                              value={item.countedQty}
                              onChange={(e) =>
                                void onUpdatePhysicalCountItem(cnt.id, item.productId, Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-20 px-2 py-1 text-center font-mono bg-[#18181B] border border-zinc-700 rounded text-white"
                            />
                          ) : (
                            <span className="font-mono text-white">{item.countedQty}</span>
                          )}
                        </td>
                        <td className={`py-2 px-4 text-center font-mono font-bold ${item.delta === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {cnt.blindMode && cnt.status === 'em_andamento' ? '—' : item.delta > 0 ? `+${item.delta}` : item.delta}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* TAB 6: Reservas & Kits/Combos */}
      {activeSubView === 'reservas_kits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Reservations */}
          <section className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              Reservas de Peças com Prazo ({reservations.length})
            </h3>
            <form onSubmit={(e) => void handleCreateReservationSubmit(e)} className="space-y-3 border-b border-zinc-800 pb-4 text-xs">
              <select
                value={resProdId}
                onChange={(e) => setResProdId(e.target.value)}
                required
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="">Selecionar peça para reservar...</option>
                {products.filter((p) => p.stockQty > 0).map((p) => (
                  <option key={p.id} value={p.id}>{p.sku} — {p.name} ({p.size}) · Físico {p.stockQty}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={resClientId}
                  onChange={(e) => setResClientId(e.target.value)}
                  className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  <option value="">Cliente cadastrada...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={resClientName}
                  onChange={(e) => setResClientName(e.target.value)}
                  placeholder="Ou digite o nome da cliente"
                  className="px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  value={resQty}
                  onChange={(e) => setResQty(e.target.value)}
                  placeholder="Qtd"
                  className="w-20 px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={resHours}
                  onChange={(e) => setResHours(e.target.value)}
                  placeholder="Horas validade"
                  className="w-28 px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
                <button type="submit" className="flex-1 px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg">
                  Reservar Peça
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {reservations.map((res) => (
                <div key={res.id} className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{res.productName} ({res.quantity} un.)</p>
                    <p className="text-zinc-400">
                      Cliente: {res.clientName} · Expira em {res.expiresAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold uppercase ${res.status === 'ativa' ? 'text-amber-400' : 'text-zinc-500'}`}>
                      {res.status}
                    </span>
                    {res.status === 'ativa' && onUpdateReservationStatus && (
                      <button
                        type="button"
                        onClick={() => void onUpdateReservationStatus(res.id, 'cancelada')}
                        className="px-2 py-1 text-[11px] bg-zinc-800 text-zinc-200 rounded"
                      >
                        Liberar
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {reservations.length === 0 && (
                <p className="text-xs text-zinc-500">Nenhuma reserva ativa no momento.</p>
              )}
            </div>
          </section>

          {/* Kits / Combos */}
          <section className="lg:col-span-6 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              Kits &amp; Combos Look Completo ({productKits.length})
            </h3>
            {canManageProducts && (
              <form onSubmit={(e) => void handleCreateKitSubmit(e)} className="space-y-3 border-b border-zinc-800 pb-4 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={kitSku}
                    onChange={(e) => setKitSku(e.target.value)}
                    placeholder="SKU Combo"
                    className="px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <input
                    type="text"
                    required
                    value={kitName}
                    onChange={(e) => setKitName(e.target.value)}
                    placeholder="Nome do Kit (ex: Look Festa)"
                    className="col-span-2 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={kitProdId}
                    onChange={(e) => setKitProdId(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="">Adicionar peça ao combo...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={kitProdQty}
                    onChange={(e) => setKitProdQty(e.target.value)}
                    className="w-16 px-2 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <button type="button" onClick={handleAddKitItem} className="px-3 py-2 bg-zinc-800 text-white rounded-lg">
                    + Item
                  </button>
                </div>
                {kitItemsDraft.length > 0 && (
                  <p className="text-[11px] text-amber-300">
                    {kitItemsDraft.length} peça(s) selecionada(s) para este kit.
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={kitPrice}
                    onChange={(e) => setKitPrice(e.target.value)}
                    placeholder="Preço promocional do Kit (R$)"
                    className="flex-1 px-3 py-2 font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                  <button type="submit" className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg">
                    Criar Kit
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {productKits.map((kit) => (
                <div key={kit.id} className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{kit.name} ({kit.kitSku})</p>
                    <p className="text-zinc-400">
                      {kit.items.map((i) => `${i.quantity}x ${i.productName}`).join(' + ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-400">{formatCurrencyBRL(kit.kitSalePrice)}</span>
                    {onToggleProductKit && (
                      <button
                        type="button"
                        onClick={() => void onToggleProductKit(kit.id, !kit.active)}
                        className="px-2 py-1 text-[11px] bg-zinc-800 text-zinc-200 rounded"
                      >
                        {kit.active ? 'Ativo' : 'Pausado'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {productKits.length === 0 && (
                <p className="text-xs text-zinc-500">Nenhum combo cadastrado.</p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Modal: Adicionar Nova Peça */}
      {isAddProductOpen && canManageProducts && onCreateProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[#111114] border border-amber-500/45 rounded-2xl shadow-2xl overflow-hidden tf-tab-enter">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                  Controle de Estoque · Novo Cadastro
                </span>
                <h3 className="font-display text-base font-bold text-white">
                  Adicionar Nova Peça ao Estoque
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddProductOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg bg-[#18181B] border border-zinc-800"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitNewProduct(e)} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {newProdError && (
                <div role="alert" className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  {newProdError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="sm:col-span-2 text-zinc-300 font-medium">
                  Nome da Peça *
                  <input
                    type="text"
                    required
                    value={npName}
                    onChange={(e) => setNpName(e.target.value)}
                    placeholder="Ex.: Vestido Midi Seda Rubi"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                </label>

                <label className="text-zinc-300 font-medium">
                  SKU *
                  <input
                    type="text"
                    required
                    value={npSku}
                    onChange={(e) => setNpSku(e.target.value)}
                    placeholder="TF-001"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono uppercase"
                  />
                </label>

                <label className="text-zinc-300 font-medium">
                  Código de Barras (EAN-13)
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="text"
                      value={npBarcode}
                      onChange={(e) => setNpBarcode(e.target.value)}
                      className="flex-1 rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setNpBarcode(generateEan13())}
                      className="px-2.5 py-2 text-[11px] font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap"
                    >
                      Gerar
                    </button>
                  </div>
                </label>

                <label className="text-zinc-300 font-medium">
                  Marca
                  <input
                    type="text"
                    list="tf-stock-brands-list"
                    value={npBrand}
                    onChange={(e) => setNpBrand(e.target.value)}
                    placeholder="Ex.: Animale, Farm, Toque Final"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                  <datalist id="tf-stock-brands-list">
                    {brands.filter((b) => b !== 'Todas').map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </label>

                <label className="text-zinc-300 font-medium">
                  Fornecedor
                  <input
                    type="text"
                    list="tf-stock-suppliers-list"
                    value={npSupplier}
                    onChange={(e) => setNpSupplier(e.target.value)}
                    placeholder="Ex.: Confecção Paulista"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                  <datalist id="tf-stock-suppliers-list">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </label>

                <label className="text-zinc-300 font-medium">
                  Categoria
                  <input
                    type="text"
                    list="tf-stock-categories-list"
                    value={npCategory}
                    onChange={(e) => setNpCategory(e.target.value)}
                    placeholder="Vestidos, Blazers, Calças..."
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                  <datalist id="tf-stock-categories-list">
                    {categories.filter((c) => c !== 'Todas').map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>

                <label className="text-zinc-300 font-medium">
                  Coleção / Estação
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={npCollection}
                      onChange={(e) => setNpCollection(e.target.value)}
                      placeholder="Coleção"
                      className="rounded-lg border border-zinc-700 bg-[#18181B] px-2.5 py-2 text-white"
                    />
                    <input
                      type="text"
                      value={npSeason}
                      onChange={(e) => setNpSeason(e.target.value)}
                      placeholder="Estação"
                      className="rounded-lg border border-zinc-700 bg-[#18181B] px-2.5 py-2 text-white"
                    />
                  </div>
                </label>

                <label className="text-zinc-300 font-medium">
                  Tamanho
                  <input
                    type="text"
                    list="tf-stock-sizes-list"
                    value={npSize}
                    onChange={(e) => setNpSize(e.target.value)}
                    placeholder="PP, P, M, G, GG, 38..."
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                  <datalist id="tf-stock-sizes-list">
                    {['PP', 'P', 'M', 'G', 'GG', '36', '38', '40', '42', '44', 'U'].map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </label>

                <label className="text-zinc-300 font-medium">
                  Cor
                  <input
                    type="text"
                    value={npColor}
                    onChange={(e) => setNpColor(e.target.value)}
                    placeholder="Ex.: Preto, Rubi, Dourado"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
                  />
                </label>

                {canViewCostData && (
                  <label className="text-zinc-300 font-medium">
                    Preço de Custo (R$)
                    <input
                      type="text"
                      inputMode="decimal"
                      value={npCostPrice}
                      onChange={(e) => setNpCostPrice(e.target.value)}
                      placeholder="0,00"
                      className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono"
                    />
                  </label>
                )}

                <label className="text-zinc-300 font-medium">
                  Preço de Venda (R$) *
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={npSalePrice}
                    onChange={(e) => setNpSalePrice(e.target.value)}
                    placeholder="0,00"
                    className="mt-1 w-full rounded-lg border border-amber-500/40 bg-[#18181B] px-3 py-2 text-amber-300 font-mono font-semibold"
                  />
                </label>

                <label className="text-zinc-300 font-medium">
                  Estoque Inicial (un.)
                  <input
                    type="number"
                    min={0}
                    value={npStockQty}
                    onChange={(e) => setNpStockQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono"
                  />
                </label>

                <label className="text-zinc-300 font-medium">
                  Estoque Mínimo (alerta)
                  <input
                    type="number"
                    min={0}
                    value={npMinStockQty}
                    onChange={(e) => setNpMinStockQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono"
                  />
                </label>
              </div>

              {canViewCostData && npSaleNum > 0 && (
                <div className="rounded-xl bg-[#18181B] border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-400">
                    Lucro bruto unit.:{' '}
                    <strong className="font-mono text-emerald-400">{formatCurrencyBRL(npSaleNum - npCostNum)}</strong>
                  </span>
                  <span className="text-zinc-400">
                    Markup:{' '}
                    <strong className="font-mono text-amber-300">{formatPercent(npMarkupPct)}</strong>
                  </span>
                  <span className="text-zinc-400">
                    Margem bruta:{' '}
                    <strong className={`font-mono ${npMarginPct >= 40 ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {formatPercent(npMarginPct)}
                    </strong>
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsAddProductOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-300 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg"
                >
                  {savingProduct ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <PackagePlus className="w-3.5 h-3.5" />}
                  {savingProduct ? 'Salvando...' : 'Salvar Peça no Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
