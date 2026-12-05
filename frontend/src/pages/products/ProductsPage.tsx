import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Download,
  Upload,
  Barcode as BarcodeIcon,
  Tag,
  Package,
  Trash2,
  Edit,
  FileSpreadsheet,
  Layers,
  Camera,
  Printer,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { BarcodeScannerModal } from '@/components/ui/BarcodeScannerModal';
import { LabelPrintModal } from '@/components/ui/LabelPrintModal';
import { Card } from '@/components/ui/Card';
import { Skeleton, EmptyState } from '@/components/ui/Feedback';
import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';

const QUICK_MARKUPS = [20, 30, 50, 100];

const calcMarkupString = (purchaseStr: string, sellingStr: string): string => {
  const p = parseFloat(purchaseStr);
  const s = parseFloat(sellingStr);
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(s) || sellingStr === '') return '';
  const pct = Math.round(((s - p) / p) * 1000) / 10;
  return String(pct);
};

interface ProductPricingSectionProps {
  purchasePrice: string;
  sellingPrice: string;
  wholesalePrice: string;
  onChange: (updates: {
    purchasePrice?: string;
    sellingPrice?: string;
    wholesalePrice?: string;
  }) => void;
}

const ProductPricingSection: React.FC<ProductPricingSectionProps> = ({
  purchasePrice,
  sellingPrice,
  wholesalePrice,
  onChange,
}) => {
  const [markup, setMarkup] = useState<string>(() =>
    calcMarkupString(purchasePrice, sellingPrice)
  );

  // Sync markup when modal resets to empty (e.g. after creating a product)
  useEffect(() => {
    if (purchasePrice === '' && sellingPrice === '') {
      setMarkup('');
    }
  }, [purchasePrice, sellingPrice]);

  const handlePurchaseChange = (val: string) => {
    const p = parseFloat(val);
    const m = parseFloat(markup);
    if (Number.isFinite(p) && p > 0 && markup !== '' && Number.isFinite(m)) {
      const nextSell = Math.max(0, Math.round(p * (1 + m / 100)));
      onChange({ purchasePrice: val, sellingPrice: String(nextSell) });
    } else {
      onChange({ purchasePrice: val });
      setMarkup(calcMarkupString(val, sellingPrice));
    }
  };

  const handleMarkupChange = (val: string) => {
    setMarkup(val);
    const p = parseFloat(purchasePrice);
    const m = parseFloat(val);
    if (Number.isFinite(p) && p > 0 && val !== '' && Number.isFinite(m)) {
      const nextSell = Math.max(0, Math.round(p * (1 + m / 100)));
      onChange({ sellingPrice: String(nextSell) });
    }
  };

  const handleSellingChange = (val: string) => {
    onChange({ sellingPrice: val });
    setMarkup(calcMarkupString(purchasePrice, val));
  };

  const applyQuickMarkup = (pct: number) => {
    const pctStr = String(pct);
    setMarkup(pctStr);
    const p = parseFloat(purchasePrice);
    if (Number.isFinite(p) && p > 0) {
      const nextSell = Math.round(p * (1 + pct / 100));
      onChange({ sellingPrice: String(nextSell) });
    }
  };

  const pNum = parseFloat(purchasePrice);
  const sNum = parseFloat(sellingPrice);
  const wNum = parseFloat(wholesalePrice);
  const hasProfitCalc =
    Number.isFinite(pNum) && pNum > 0 && Number.isFinite(sNum) && sellingPrice !== '';
  const profitPerUnit = hasProfitCalc ? sNum - pNum : 0;
  const profitPct = hasProfitCalc ? Math.round(((sNum - pNum) / pNum) * 1000) / 10 : 0;
  const wholesalePct =
    Number.isFinite(pNum) && pNum > 0 && Number.isFinite(wNum) && wNum > 0
      ? Math.round(((wNum - pNum) / pNum) * 1000) / 10
      : null;

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-3">
      {/* Row 1: BILLZ-style 3 linked fields */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          label="Xarid narxi (UZS) *"
          type="number"
          min="0"
          step="any"
          required
          placeholder="20000"
          value={purchasePrice}
          onChange={(e) => handlePurchaseChange(e.target.value)}
        />
        <div>
          <Input
            label="Ustama (%)"
            type="number"
            step="any"
            placeholder="Masalan: 50"
            value={markup}
            onChange={(e) => handleMarkupChange(e.target.value)}
            rightIcon={<span className="text-xs font-bold text-emerald-600">%</span>}
          />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {QUICK_MARKUPS.map((pct) => {
              const active = markup === String(pct);
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyQuickMarkup(pct)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-gray-200 text-gray-600 hover:border-emerald-400 hover:text-emerald-700'
                  }`}
                >
                  +{pct}%
                </button>
              );
            })}
          </div>
        </div>
        <Input
          label="Sotish narxi (UZS) *"
          type="number"
          min="0"
          step="any"
          required
          placeholder="30000"
          value={sellingPrice}
          onChange={(e) => handleSellingChange(e.target.value)}
        />
      </div>

      {/* Live profit / loss badge + Wholesale price */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div>
          <Input
            label={
              wholesalePct !== null
                ? `Ulgurji narxi (UZS) (${wholesalePct >= 0 ? '+' : ''}${wholesalePct}%)`
                : 'Ulgurji narxi (UZS)'
            }
            type="number"
            min="0"
            step="any"
            placeholder="Ixtiyoriy"
            value={wholesalePrice}
            onChange={(e) => onChange({ wholesalePrice: e.target.value })}
          />
        </div>
        <div className="flex items-center h-[38px]">
          {hasProfitCalc ? (
            <div
              className={`w-full rounded-lg px-3 py-2 text-xs font-semibold flex items-center justify-between border ${
                profitPerUnit > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : profitPerUnit === 0
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>
                {profitPerUnit < 0 ? '⚠️ Zararga sotilyapti:' : '1 donadan foyda:'}
              </span>
              <span>
                {profitPerUnit >= 0 ? '+' : ''}
                {Math.round(profitPerUnit).toLocaleString('uz-UZ')} UZS ({profitPct >= 0 ? '+' : ''}
                {profitPct}%)
              </span>
            </div>
          ) : (
            <p className="text-[11px] text-gray-500 leading-snug">
              Xarid narxi va <strong>Ustama (%)</strong> kiritsangiz, sotish narxi avtomatik hisoblanadi.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export const ProductsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isCashier = user?.role === 'cashier';

  // Filters & State
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [catalogTab, setCatalogTab] = useState<'categories' | 'brands'>('categories');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newBrandName, setNewBrandName] = useState('');
  const [showInlineCat, setShowInlineCat] = useState(false);
  const [showInlineBrand, setShowInlineBrand] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<'search' | 'create' | null>(null);
  const [labelProduct, setLabelProduct] = useState<any>(null);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [adjustingProduct, setAdjustingProduct] = useState<any>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustWarehouseId, setAdjustWarehouseId] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [excelPreview, setExcelPreview] = useState<{
    headers: string[];
    totalRows: number;
    sampleRow: Record<string, any>;
  } | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});

  // Form state
  const initialForm = {
    name: '',
    categoryId: '',
    brandId: '',
    sku: '',
    barcode: '',
    purchasePrice: '',
    sellingPrice: '',
    wholesalePrice: '',
    initialStock: '',
    warehouseId: '',
    minStockQty: '5',
    unit: 'dona',
  };
  const [formData, setFormData] = useState(initialForm);

  // 1. Fetch Products
  const { data: productData, isLoading } = useQuery({
    queryKey: ['products', page, search, selectedCategory, selectedBrand],
    queryFn: async () => {
      const params: any = { page, limit: 12 };
      if (search) params.search = search;
      if (selectedCategory) params.categoryId = selectedCategory;
      if (selectedBrand) params.brandId = selectedBrand;
      const res = await api.get('/products', { params });
      return res.data;
    },
  });

  // 2. Fetch Categories & Brands
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await api.get('/categories');
      return res.data.data;
    },
  });

  const { data: brands = [] } = useQuery({
    queryKey: ['brands'],
    queryFn: async () => {
      const res = await api.get('/brands');
      return res.data.data;
    },
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ['warehouses'],
    enabled: !isCashier,
    queryFn: async () => {
      const res = await api.get('/warehouses');
      return res.data.data || [];
    },
  });

  // 3. Create Mutation
  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post('/products', payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Yangi mahsulot yaratildi');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setIsCreateOpen(false);
      setFormData(initialForm);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Mahsulot yaratishda xatolik');
    },
  });

  // 3b. Quick Stock Adjust Mutation
  const adjustStockMutation = useMutation({
    mutationFn: async (payload: { productId: string; warehouseId: string; newQuantity: number; reason: string }) => {
      const res = await api.post('/inventory/adjust', payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Mahsulot qoldig‘i yangilandi');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setAdjustingProduct(null);
      setAdjustQty('');
      setAdjustReason('');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Qoldiqni yangilashda xatolik');
    },
  });

  // 4. Update Mutation
  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: any }) => {
      const res = await api.put(`/products/${id}`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Mahsulot yangilandi');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditingProduct(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Yangilashda xatolik');
    },
  });

  // 5. Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/products/${id}`);
    },
    onSuccess: () => {
      toast.success('Mahsulot arxivlandi');
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'O‘chirishda xatolik');
    },
  });

  // 5b. Category & Brand CRUD Mutations
  const createCategoryMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await api.post('/categories', { name });
      return res.data.data;
    },
    onSuccess: (created) => {
      toast.success(`"${created.name}" kategoriyasi qo‘shildi`);
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      setShowInlineCat(false);
      if (isCreateOpen) {
        setFormData((prev) => ({ ...prev, categoryId: created.id }));
      }
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Kategoriya qo‘shishda xatolik');
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/categories/${id}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Kategoriya o‘chirildi');
      queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Kategoriyani o‘chirishda xatolik');
    },
  });

  const createBrandMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await api.post('/brands', { name });
      return res.data.data;
    },
    onSuccess: (created) => {
      toast.success(`"${created.name}" brendi qo‘shildi`);
      queryClient.invalidateQueries({ queryKey: ['brands'] });
      setNewBrandName('');
      setShowInlineBrand(false);
      if (isCreateOpen) {
        setFormData((prev) => ({ ...prev, brandId: created.id }));
      }
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Brend qo‘shishda xatolik');
    },
  });

  const deleteBrandMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/brands/${id}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Brend o‘chirildi');
      queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error?.message || 'Brendni o‘chirishda xatolik');
    },
  });

  // 6. Excel Export
  const handleExport = async () => {
    try {
      toast.loading('Excel fayl shakllantirilmoqda...', { id: 'export' });
      const response = await api.get('/products/export/excel', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `dokonpro-products-${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Excel fayl yuklab olindi', { id: 'export' });
    } catch {
      toast.error('Excel eksportida xatolik', { id: 'export' });
    }
  };

  // 7. Excel Import (with automatic column preview & custom mapping for ANY Excel structure)
  const handleSelectImportFile = async (file: File | null) => {
    setImportFile(file);
    setExcelPreview(null);
    setColumnMapping({});
    if (!file) return;

    const fd = new FormData();
    fd.append('file', file);
    setIsPreviewing(true);
    try {
      const res = await api.post('/products/import/preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const previewData = res.data?.data;
      if (previewData) {
        setExcelPreview({
          headers: previewData.headers || [],
          totalRows: previewData.totalRows || 0,
          sampleRow: previewData.sampleRow || {},
        });
        setColumnMapping(previewData.suggestedMapping || {});
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Excel faylni o‘qishda xatolik');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      toast.error('Iltimos, Excel faylni tanlang');
      return;
    }
    if (excelPreview && !columnMapping.name) {
      toast.error('Iltimos, «Mahsulot nomi» ustunini tanlang');
      return;
    }
    const data = new FormData();
    data.append('file', importFile);
    if (Object.keys(columnMapping).length > 0) {
      data.append('mapping', JSON.stringify(columnMapping));
    }

    setIsImporting(true);
    try {
      toast.loading('Fayl import qilinmoqda...', { id: 'import' });
      const res = await api.post('/products/import/excel', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      });
      toast.success(`${res.data.data.importedCount} ta mahsulot muvaffaqiyatli import qilindi!`, { id: 'import' });
      setIsImportOpen(false);
      setImportFile(null);
      setExcelPreview(null);
      setColumnMapping({});
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['brands'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.response?.data?.error?.message || 'Importda xatolik', { id: 'import' });
    } finally {
      setIsImporting(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      name: formData.name,
      categoryId: formData.categoryId || undefined,
      brandId: formData.brandId || undefined,
      sku: formData.sku || undefined,
      barcode: formData.barcode || undefined,
      purchasePrice: Number(formData.purchasePrice),
      sellingPrice: Number(formData.sellingPrice),
      wholesalePrice: formData.wholesalePrice ? Number(formData.wholesalePrice) : undefined,
      initialStock: formData.initialStock !== '' ? Number(formData.initialStock) : 0,
      warehouseId: formData.warehouseId || undefined,
      minStockQty: Number(formData.minStockQty),
      unit: formData.unit,
    });
  };

  const openAdjustModal = (product: any) => {
    const defaultWh = warehouses.find((w: any) => w.isDefault) || warehouses[0];
    setAdjustingProduct(product);
    setAdjustQty(String(Number(product.currentStock ?? 0)));
    setAdjustWarehouseId(defaultWh?.id || '');
    setAdjustReason('Boshlang‘ich qoldiq / tuzatish');
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingProduct) return;
    if (!adjustWarehouseId) {
      toast.error('Iltimos, omborni tanlang');
      return;
    }
    adjustStockMutation.mutate({
      productId: adjustingProduct.id,
      warehouseId: adjustWarehouseId,
      newQuantity: Number(adjustQty),
      reason: adjustReason.trim() || 'Qoldiqni to‘g‘rilash',
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      id: editingProduct.id,
      payload: {
        name: editingProduct.name,
        categoryId: editingProduct.categoryId || undefined,
        brandId: editingProduct.brandId || undefined,
        sellingPrice: Number(editingProduct.sellingPrice),
        purchasePrice: Number(editingProduct.purchasePrice),
        wholesalePrice: editingProduct.wholesalePrice ? Number(editingProduct.wholesalePrice) : undefined,
        minStockQty: Number(editingProduct.minStockQty),
        unit: editingProduct.unit,
      },
    });
  };

  const formatUZS = (val: number) => new Intl.NumberFormat('uz-UZ').format(val) + ' UZS';

  const products = productData?.data || [];
  const meta = productData?.meta;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Mahsulotlar katalogi</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Do‘kon tovarlari, narxlar, shtrix-kodlar va toifalar boshqaruvi
          </p>
        </div>

        {!isCashier && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCatalogModalOpen(true)}
              leftIcon={<Layers className="w-4 h-4 text-indigo-600" />}
            >
              Toifa va brendlar
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              leftIcon={<Download className="w-4 h-4 text-emerald-600" />}
            >
              Excel Eksport
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsImportOpen(true)}
              leftIcon={<Upload className="w-4 h-4 text-blue-600" />}
            >
              Excel Import
            </Button>

            <Button
              variant="accent"
              size="sm"
              onClick={() => setIsCreateOpen(true)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              Yangi tovar
            </Button>
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <Card noPadding className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <Input
              placeholder="Tovar nomi, SKU yoki shtrix-kod bo‘yicha qidirish..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              leftIcon={<Search className="w-4 h-4" />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setScannerTarget('search')}
                  title="Kamera orqali qidirish"
                  className="text-gray-400 hover:text-emerald-600 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                </button>
              }
            />
          </div>

          <div>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
            >
              <option value="">Barcha toifalar</option>
              {categories.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setPage(1);
              }}
              className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
            >
              <option value="">Barcha brendlar</option>
              {brands.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Products Table */}
      <Card noPadding className="overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={<Package className="w-10 h-10" />}
            title="Tovarlar topilmadi"
            description="Qidiruv parametrlari bo‘yicha mahsulot topilmadi yoki hali mahsulotlar kiritilmagan."
            action={
              !isCashier ? (
                <Button variant="accent" size="sm" onClick={() => setIsCreateOpen(true)} leftIcon={<Plus className="w-4 h-4" />}>
                  Birinchi tovarni qo‘shish
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3.5 px-4">Mahsulot</th>
                  <th className="py-3.5 px-4">Shtrix-kod & SKU</th>
                  <th className="py-3.5 px-4">Kategoriya / Brend</th>
                  {!isCashier && <th className="py-3.5 px-4 text-right">Xarid narxi</th>}
                  <th className="py-3.5 px-4 text-right">Sotish narxi</th>
                  <th className="py-3.5 px-4 text-center">Qoldiq</th>
                  <th className="py-3.5 px-4 text-center">Holat</th>
                  {!isCashier && <th className="py-3.5 px-4 text-right">Amallar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {products.map((p: any) => {
                  const barcode = p.barcodes?.[0]?.barcode;
                  return (
                    <tr key={p.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs shrink-0 border border-emerald-100">
                            <Tag className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-gray-900 leading-tight">{p.name}</p>
                            <p className="text-[11px] text-gray-400 mt-0.5">Min: {p.minStockQty} {p.unit}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          {barcode && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-gray-100 px-2 py-0.5 rounded-md text-gray-700">
                              <BarcodeIcon className="w-3 h-3 text-gray-500" />
                              {barcode}
                            </span>
                          )}
                          <p className="font-mono text-[10px] text-gray-400">{p.sku}</p>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-gray-800">{p.category?.name || '—'}</p>
                        <p className="text-[11px] text-gray-400">{p.brand?.name || ''}</p>
                      </td>
                      {!isCashier && (
                        <td className="py-3.5 px-4 text-right text-gray-600 font-medium">
                          {formatUZS(Number(p.purchasePrice ?? 0))}
                        </td>
                      )}
                      <td className="py-3.5 px-4 text-right">
                        <span className="font-bold text-emerald-600">
                          {formatUZS(Number(p.sellingPrice))}
                        </span>
                        {p.wholesalePrice && (
                          <p className="text-[10px] text-gray-400">
                            Ulgurji: {formatUZS(Number(p.wholesalePrice))}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {(() => {
                          const stock = Number(p.currentStock ?? 0);
                          const minStock = Number(p.minStockQty ?? 0);
                          const stockStyle =
                            stock <= 0
                              ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                              : stock <= minStock
                                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100';
                          return !isCashier ? (
                            <button
                              type="button"
                              onClick={() => openAdjustModal(p)}
                              title="Qoldiqni kiritish yoki o‘zgartirish"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${stockStyle}`}
                            >
                              <span>
                                {stock} {p.unit}
                              </span>
                            </button>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${stockStyle}`}
                            >
                              {stock} {p.unit}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <Badge variant={p.isActive ? 'success' : 'danger'} size="sm">
                          {p.isActive ? 'Faol' : 'Nofaol'}
                        </Badge>
                      </td>
                      {!isCashier && (
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setLabelProduct(p)}
                              title="Shtrix-kod / Narx yorlig‘ini chop etish"
                              className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingProduct(p)}
                              title="Tahrirlash"
                              className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (window.confirm('Haqiqatan ham ushbu mahsulotni arxivlamoqchimisiz?')) {
                                  deleteMutation.mutate(p.id);
                                }
                              }}
                              title="Arxivlash"
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {meta && meta.totalPages > 1 && (
          <div className="px-6 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 bg-gray-50/50">
            <span>
              Jami <strong>{meta.total}</strong> ta tovardan {(meta.page - 1) * meta.limit + 1}-
              {Math.min(meta.page * meta.limit, meta.total)} ko‘rsatilmoqda
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Oldingi
              </Button>
              <span className="px-2 font-medium">
                {meta.page} / {meta.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Keyingi
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* CREATE PRODUCT MODAL */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Yangi mahsulot qo‘shish"
        subtitle="Mahsulot ma’lumotlari, narxlari va shtrix-kodini kiriting"
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <Input
            label="Mahsulot nomi *"
            required
            placeholder="Masalan: Coca-Cola Classic 1.5L"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-gray-700">Kategoriya</label>
                <button
                  type="button"
                  onClick={() => setShowInlineCat((v) => !v)}
                  className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  {showInlineCat ? 'Bekor' : '+ Yangi toifa'}
                </button>
              </div>
              {showInlineCat ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Masalan: Ichimliklar"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
                      }
                    }}
                    className="flex-1 min-w-0 bg-white border border-emerald-400 rounded-lg py-1.5 px-2.5 text-xs text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <Button
                    type="button"
                    variant="accent"
                    size="sm"
                    isLoading={createCategoryMutation.isPending}
                    onClick={() => {
                      if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
                    }}
                  >
                    +
                  </Button>
                </div>
              ) : (
                <select
                  value={formData.categoryId}
                  onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  <option value="">Toifani tanlang</option>
                  {categories.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-gray-700">Brend</label>
                <button
                  type="button"
                  onClick={() => setShowInlineBrand((v) => !v)}
                  className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  {showInlineBrand ? 'Bekor' : '+ Yangi brend'}
                </button>
              </div>
              {showInlineBrand ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Masalan: Coca-Cola"
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (newBrandName.trim()) createBrandMutation.mutate(newBrandName.trim());
                      }
                    }}
                    className="flex-1 min-w-0 bg-white border border-emerald-400 rounded-lg py-1.5 px-2.5 text-xs text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <Button
                    type="button"
                    variant="accent"
                    size="sm"
                    isLoading={createBrandMutation.isPending}
                    onClick={() => {
                      if (newBrandName.trim()) createBrandMutation.mutate(newBrandName.trim());
                    }}
                  >
                    +
                  </Button>
                </div>
              ) : (
                <select
                  value={formData.brandId}
                  onChange={(e) => setFormData({ ...formData, brandId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  <option value="">Brendni tanlang</option>
                  {brands.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Shtrix-kod (bo‘sh qolsa avtomatik yaratiladi)"
              placeholder="Masalan: 4780001234567"
              value={formData.barcode}
              onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
              leftIcon={<BarcodeIcon className="w-4 h-4" />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setScannerTarget('create')}
                  title="Kamera bilan shtrix-kod o‘qish"
                  className="text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                </button>
              }
            />
            <Input
              label="SKU (Artikul)"
              placeholder="Avtomatik generatsiya"
              value={formData.sku}
              onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
            />
          </div>

          <ProductPricingSection
            purchasePrice={formData.purchasePrice}
            sellingPrice={formData.sellingPrice}
            wholesalePrice={formData.wholesalePrice}
            onChange={(updates) => setFormData((prev) => ({ ...prev, ...updates }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Boshlang‘ich qoldiq (Miqdori)"
              type="number"
              min="0"
              step="any"
              placeholder="Masalan: 50"
              value={formData.initialStock}
              onChange={(e) => setFormData({ ...formData, initialStock: e.target.value })}
            />
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">O‘lchov birligi</label>
              <select
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
              >
                <option value="dona">dona (shtuk)</option>
                <option value="kg">kg (kilogramm)</option>
                <option value="litr">litr</option>
                <option value="metr">metr</option>
                <option value="quti">quti (blok)</option>
              </select>
            </div>
            <Input
              label="Minimal ogohlantirish qoldig‘i"
              type="number"
              min="0"
              value={formData.minStockQty}
              onChange={(e) => setFormData({ ...formData, minStockQty: e.target.value })}
            />
          </div>

          {warehouses.length > 1 && Number(formData.initialStock) > 0 && (
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Boshlang‘ich qoldiq kiritiladigan ombor
              </label>
              <select
                value={formData.warehouseId}
                onChange={(e) => setFormData({ ...formData, warehouseId: e.target.value })}
                className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
              >
                <option value="">Asosiy ombor (avtomatik)</option>
                {warehouses.map((w: any) => (
                  <option key={w.id} value={w.id}>
                    {w.name} {w.isDefault ? '(Asosiy)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-gray-100">
            <Button variant="secondary" size="md" type="button" onClick={() => setIsCreateOpen(false)}>
              Bekor qilish
            </Button>
            <Button variant="accent" size="md" type="submit" isLoading={createMutation.isPending}>
              Saqlash
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT PRODUCT MODAL */}
      {editingProduct && (
        <Modal
          isOpen={!!editingProduct}
          onClose={() => setEditingProduct(null)}
          title="Mahsulotni tahrirlash"
          subtitle={editingProduct.sku}
          size="lg"
        >
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <Input
              label="Mahsulot nomi *"
              required
              value={editingProduct.name}
              onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Kategoriya</label>
                <select
                  value={editingProduct.categoryId || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, categoryId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  <option value="">Kategoriyasiz</option>
                  {categories.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Brend</label>
                <select
                  value={editingProduct.brandId || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, brandId: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  <option value="">Brendsiz</option>
                  {brands.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <ProductPricingSection
              key={editingProduct.id}
              purchasePrice={String(editingProduct.purchasePrice ?? '')}
              sellingPrice={String(editingProduct.sellingPrice ?? '')}
              wholesalePrice={String(editingProduct.wholesalePrice ?? '')}
              onChange={(updates) =>
                setEditingProduct((prev: any) => (prev ? { ...prev, ...updates } : prev))
              }
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">O‘lchov birligi</label>
                <select
                  value={editingProduct.unit}
                  onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  <option value="dona">dona</option>
                  <option value="kg">kg</option>
                  <option value="litr">litr</option>
                  <option value="metr">metr</option>
                  <option value="quti">quti</option>
                </select>
              </div>
              <Input
                label="Minimal qoldiq"
                type="number"
                value={editingProduct.minStockQty}
                onChange={(e) => setEditingProduct({ ...editingProduct, minStockQty: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-gray-100">
              <Button variant="secondary" size="md" type="button" onClick={() => setEditingProduct(null)}>
                Bekor qilish
              </Button>
              <Button variant="accent" size="md" type="submit" isLoading={updateMutation.isPending}>
                Yangilash
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* EXCEL IMPORT MODAL */}
      <Modal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        title="Excel orqali tovarlarni import qilish"
        subtitle="XLSX yoki XLS formatdagi tovarlar ro‘yxatini yuklang"
        size="md"
      >
        <form onSubmit={handleImport} className="space-y-4">
          <div className="border-2 border-dashed border-gray-300 hover:border-emerald-500 rounded-xl p-8 text-center transition-colors">
            <FileSpreadsheet className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
            <p className="text-xs font-semibold text-gray-700">
              {importFile ? importFile.name : 'Excel faylni tanlang yoki shu yerga tashlang'}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">.xlsx, .xls fayllar qabul qilinadi</p>
            <input
              type="file"
              accept=".xlsx, .xls"
              className="hidden"
              id="excel-file-input"
              onChange={(e) => handleSelectImportFile(e.target.files?.[0] || null)}
            />
            <label
              htmlFor="excel-file-input"
              className="mt-4 inline-block px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
            >
              {isPreviewing ? 'Fayl o‘qilmoqda...' : 'Faylni tanlash'}
            </label>
          </div>

          {excelPreview ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-900">
                  Ustunlarni moslashtirish (Jami {excelPreview.totalRows} ta qator)
                </span>
                <span className="text-[10px] text-emerald-700">Avtomatik aniqlandi</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {[
                  { key: 'name', label: 'Mahsulot nomi *' },
                  { key: 'sellingPrice', label: 'Sotish narxi' },
                  { key: 'purchasePrice', label: 'Xarid narxi' },
                  { key: 'initialStock', label: 'Qoldiq (Miqdori)' },
                  { key: 'barcode', label: 'Shtrix-kod' },
                  { key: 'sku', label: 'SKU (Artikul)' },
                  { key: 'category', label: 'Kategoriya' },
                  { key: 'brand', label: 'Brend' },
                  { key: 'wholesalePrice', label: 'Ulgurji narx' },
                  { key: 'unit', label: 'O‘lchov birligi' },
                ].map((f) => {
                  const selectedCol = columnMapping[f.key] || '';
                  const sampleVal = selectedCol ? excelPreview.sampleRow?.[selectedCol] : '';
                  return (
                    <div key={f.key} className="bg-white rounded-lg p-2 border border-gray-200/80">
                      <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                        {f.label}
                      </label>
                      <select
                        value={selectedCol}
                        onChange={(e) =>
                          setColumnMapping((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                        className="w-full text-[11px] bg-gray-50 border border-gray-200 rounded-md px-2 py-1.5 outline-none focus:border-emerald-500"
                      >
                        <option value="">— Tanlanmagan —</option>
                        {excelPreview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                      {sampleVal !== '' && sampleVal !== undefined && (
                        <p className="text-[10px] text-gray-400 truncate mt-1">
                          Namuna: <span className="text-gray-600">{String(sampleVal)}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[11px] text-emerald-900 space-y-1">
              <p>
                <strong>Har qanday Excel jadval tuzilishini qo‘llab-quvvatlaydi!</strong>
              </p>
              <p className="text-emerald-800/90">
                Faylni tanlashingiz bilan ustun nomlari avtomatik o‘qiladi — agar boshqacha nomlangan bo‘lsa, shu yerning o‘zida moslab qo‘yasiz.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" size="md" type="button" onClick={() => setIsImportOpen(false)}>
              Bekor qilish
            </Button>
            <Button variant="accent" size="md" type="submit" disabled={!importFile || isImporting} isLoading={isImporting}>
              Import qilish
            </Button>
          </div>
        </form>
      </Modal>

      {/* CATEGORIES & BRANDS MANAGEMENT MODAL */}
      <Modal
        isOpen={isCatalogModalOpen}
        onClose={() => setIsCatalogModalOpen(false)}
        title="Toifa va brendlar boshqaruvi"
        subtitle="Do‘koningiz uchun mahsulot kategoriyalari va brendlarini qo‘shing"
        size="md"
      >
        <div className="space-y-4">
          <div className="flex gap-2 border-b border-gray-200 pb-2">
            <button
              type="button"
              onClick={() => setCatalogTab('categories')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                catalogTab === 'categories'
                  ? 'bg-[#1e3a5f] text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              Kategoriyalar ({categories.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogTab('brands')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                catalogTab === 'brands'
                  ? 'bg-[#1e3a5f] text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              Brendlar ({brands.length})
            </button>
          </div>

          {catalogTab === 'categories' ? (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
                }}
                className="flex gap-2"
              >
                <Input
                  placeholder="Yangi kategoriya nomi (masalan: Ichimliklar)"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                />
                <Button type="submit" variant="accent" size="sm" isLoading={createCategoryMutation.isPending}>
                  Qo‘shish
                </Button>
              </form>

              <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-xl">
                {categories.length === 0 ? (
                  <p className="p-4 text-center text-xs text-gray-400">Hali kategoriyalar qo‘shilmagan</p>
                ) : (
                  categories.map((c: any) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="font-medium text-gray-800">{c.name}</span>
                      <button
                        type="button"
                        onClick={() => deleteCategoryMutation.mutate(c.id)}
                        className="p-1 text-gray-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newBrandName.trim()) createBrandMutation.mutate(newBrandName.trim());
                }}
                className="flex gap-2"
              >
                <Input
                  placeholder="Yangi brend nomi (masalan: Coca-Cola)"
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                />
                <Button type="submit" variant="accent" size="sm" isLoading={createBrandMutation.isPending}>
                  Qo‘shish
                </Button>
              </form>

              <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-xl">
                {brands.length === 0 ? (
                  <p className="p-4 text-center text-xs text-gray-400">Hali brendlar qo‘shilmagan</p>
                ) : (
                  brands.map((b: any) => (
                    <div key={b.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="font-medium text-gray-800">{b.name}</span>
                      <button
                        type="button"
                        onClick={() => deleteBrandMutation.mutate(b.id)}
                        className="p-1 text-gray-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* QUICK STOCK ADJUST MODAL */}
      {adjustingProduct && (
        <Modal
          isOpen={!!adjustingProduct}
          onClose={() => setAdjustingProduct(null)}
          title="Mahsulot qoldig‘ini kiritish"
          subtitle={`${adjustingProduct.name} — joriy qoldiq: ${Number(adjustingProduct.currentStock ?? 0)} ${adjustingProduct.unit}`}
          size="sm"
        >
          <form onSubmit={handleAdjustSubmit} className="space-y-4">
            {warehouses.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Ombor *</label>
                <select
                  required
                  value={adjustWarehouseId}
                  onChange={(e) => setAdjustWarehouseId(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
                >
                  {warehouses.map((w: any) => (
                    <option key={w.id} value={w.id}>
                      {w.name} {w.isDefault ? '(Asosiy)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Input
              label={`Yangi qoldiq miqdori (${adjustingProduct.unit}) *`}
              type="number"
              min="0"
              step="any"
              required
              placeholder="Masalan: 40"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
            />

            <Input
              label="Izoh"
              placeholder="Masalan: Boshlang‘ich qoldiq"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
            />

            <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-100">
              <Button variant="secondary" size="md" type="button" onClick={() => setAdjustingProduct(null)}>
                Bekor qilish
              </Button>
              <Button variant="accent" size="md" type="submit" isLoading={adjustStockMutation.isPending}>
                Saqlash
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* CAMERA BARCODE SCANNER MODAL */}
      <BarcodeScannerModal
        isOpen={scannerTarget !== null}
        onClose={() => setScannerTarget(null)}
        onDetected={(code) => {
          if (scannerTarget === 'create') {
            setFormData((prev) => ({ ...prev, barcode: code }));
            toast.success(`Shtrix-kod o‘qildi: ${code}`);
          } else if (scannerTarget === 'search') {
            setSearch(code);
            setPage(1);
          }
          setScannerTarget(null);
        }}
        title="Shtrix-kod skaneri"
        subtitle="Mahsulot shtrix-kodini kamera ramkasiga tuting"
      />

      {/* BARCODE & PRICE LABEL PRINT MODAL */}
      <LabelPrintModal
        product={labelProduct}
        storeName={user?.businessName}
        onClose={() => setLabelProduct(null)}
      />
    </div>
  );
};
