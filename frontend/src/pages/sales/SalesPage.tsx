import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Receipt,
  Search,
  Eye,
  RotateCcw,
  Calendar,
  CheckCircle2,
  XCircle,
  CreditCard,
  Banknote,
  AlertTriangle,
  User,
  Store,
  DollarSign,
  Printer,
  Upload,
  FileSpreadsheet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Skeleton, EmptyState } from '@/components/ui/Feedback';
import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';

export const SalesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  // Filters
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [selectedSaleForView, setSelectedSaleForView] = useState<any>(null);
  const [selectedSaleForReturn, setSelectedSaleForReturn] = useState<any>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const canImportSales = ['business_owner', 'administrator'].includes(user?.role || '');

  // Return Form State
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');

  // 1. Fetch Sales List
  const { data: salesData, isLoading } = useQuery({
    queryKey: ['sales-history', search, selectedBranch, selectedStatus, page],
    queryFn: async () => {
      const params: any = { page, limit: 15 };
      if (search) params.search = search;
      if (selectedBranch) params.branchId = selectedBranch;
      if (selectedStatus) params.status = selectedStatus;
      const res = await api.get('/sales', { params });
      return res.data;
    },
  });

  const sales: any[] = salesData?.data || [];
  const meta = salesData?.meta;

  // 2. Fetch Branches
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => {
      const res = await api.get('/branches');
      return res.data.data;
    },
  });

  // 3. Return Mutation
  const returnMutation = useMutation({
    mutationFn: async ({ saleId, payload }: { saleId: string; payload: any }) => {
      const res = await api.post(`/sales/${saleId}/return`, payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      toast.success('Tovarlar muvaffaqiyatli qaytarildi va omborga tiklandi');
      setSelectedSaleForReturn(null);
      setReturnItems({});
      setReturnReason('');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Qaytarishda xatolik yuz berdi');
    },
  });

  const openReturnModal = (sale: any) => {
    setSelectedSaleForReturn(sale);
    // Initialize return quantities to 0
    const initialQtys: Record<string, number> = {};
    sale.items?.forEach((it: any) => {
      initialQtys[it.id] = 0;
    });
    setReturnItems(initialQtys);
    setReturnReason('');
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const itemsToReturn = Object.entries(returnItems)
      .filter(([_, qty]) => qty > 0)
      .map(([itemId, quantity]) => ({ itemId, quantity }));

    if (itemsToReturn.length === 0) {
      toast.error('Kamida bitta tovar uchun qaytariladigan miqdorni kiriting');
      return;
    }

    returnMutation.mutate({
      saleId: selectedSaleForReturn.id,
      payload: {
        items: itemsToReturn,
        reason: returnReason || 'Mijoz tomonidan qaytarildi',
      },
    });
  };

  const getStatusBadge = (saleOrStatus: any) => {
    const status = typeof saleOrStatus === 'string' ? saleOrStatus : saleOrStatus?.status;
    const returnState = typeof saleOrStatus === 'object' ? saleOrStatus?.returnState : undefined;

    if (returnState === 'full' || status === 'returned') {
      return <Badge variant="danger">To‘liq qaytarilgan</Badge>;
    }
    if (returnState === 'partial') {
      return <Badge variant="warning">Qisman qaytarilgan</Badge>;
    }

    switch (status) {
      case 'completed':
        return <Badge variant="success">Bajarilgan</Badge>;
      case 'cancelled':
        return <Badge variant="danger">Bekor qilingan</Badge>;
      case 'held':
        return <Badge variant="default">Kechiktirilgan</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const handleImportSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      toast.error('Iltimos, Excel faylni tanlang');
      return;
    }
    const formData = new FormData();
    formData.append('file', importFile);

    setIsImporting(true);
    try {
      toast.loading('Sotuvlar tarixi import qilinmoqda...', { id: 'sales-import' });
      const res = await api.post('/sales/import/excel', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      });
      const count = res.data?.data?.importedSales || 0;
      toast.success(
        count > 0
          ? `${count} ta chek muvaffaqiyatli import qilindi!`
          : 'Barcha cheklar avval import qilingan (takroriy qo‘shilmadi)',
        { id: 'sales-import' }
      );
      setIsImportOpen(false);
      setImportFile(null);
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Importda xatolik yuz berdi', {
        id: 'sales-import',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Sotuvlar tarixi</h1>
          <p className="text-sm text-gray-500 mt-1">
            Barcha kassa cheklari, to‘lovlar va tovarlarni qaytarish (vozvrat) boshqaruvi
          </p>
        </div>
        {canImportSales && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsImportOpen(true)}
            leftIcon={<Upload className="w-4 h-4" />}
          >
            Excel Import
          </Button>
        )}
      </div>

      {/* Main Table Card */}
      <Card className="overflow-hidden border border-gray-100 shadow-sm">
        {/* Filter Bar */}
        <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex flex-wrap items-center gap-3">
          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Chek raqami bo‘yicha..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="min-w-[160px]">
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="w-full text-xs font-medium rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-700 outline-none focus:border-blue-500"
            >
              <option value="">Barcha filiallar</option>
              {branches.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[150px]">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full text-xs font-medium rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-700 outline-none focus:border-blue-500"
            >
              <option value="">Barcha holatlar</option>
              <option value="completed">Bajarilgan</option>
              <option value="returned">Qaytarilgan</option>
              <option value="cancelled">Bekor qilingan</option>
            </select>
          </div>
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : sales.length === 0 ? (
          <EmptyState
            title="Sotuvlar topilmadi"
            description="Qidiruv parametrlari bo‘yicha hech qanday chek topilmadi"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/75 text-xs uppercase text-gray-500 border-b border-gray-100 font-semibold tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Chek №</th>
                  <th className="py-3.5 px-4">Filial / Kassir</th>
                  <th className="py-3.5 px-4">Mijoz</th>
                  <th className="py-3.5 px-4">Jami summa</th>
                  <th className="py-3.5 px-4">To‘lov usuli</th>
                  <th className="py-3.5 px-4 text-center">Holat</th>
                  <th className="py-3.5 px-4">Sana va vaqt</th>
                  <th className="py-3.5 px-4 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-gray-900 font-mono text-xs">
                      {sale.saleNumber}
                      <span className="block text-[10px] text-gray-400 font-normal">
                        {sale.items?.length || 0} ta mahsulot
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-semibold text-gray-800">{sale.branch?.name || 'Asosiy'}</div>
                      <div className="text-gray-400 text-[11px]">{sale.cashier?.firstName || 'Kassir'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {sale.customer ? (
                        <div>
                          <div className="font-medium text-gray-900">
                            {sale.customer.firstName} {sale.customer.lastName || ''}
                          </div>
                          <div className="text-gray-400 text-[10px]">{sale.customer.phone}</div>
                        </div>
                      ) : (
                        <span className="text-gray-400">Oddiy xaridor</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-gray-900">
                        {Number(sale.totalAmount).toLocaleString()} UZS
                      </div>
                      {Number(sale.debtAmount) > 0 && (
                        <div className="text-[10px] font-bold text-rose-600">
                          Nasiya: {Number(sale.debtAmount).toLocaleString()} UZS
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {sale.payments?.map((p: any) => (
                          <span
                            key={p.id}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              p.method === 'cash'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {p.method === 'cash' ? 'Naqd' : 'Karta'}
                          </span>
                        ))}
                        {Number(sale.debtAmount) > 0 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700">
                            Nasiya
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(sale)}</td>
                    <td className="py-3.5 px-4 text-xs text-gray-500 font-mono">
                      {new Date(sale.createdAt).toLocaleDateString('uz-UZ', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedSaleForView(sale)}
                          className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="Chekni ko‘rish"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {sale.status === 'completed' && sale.returnState !== 'full' && (
                          <button
                            onClick={() => openReturnModal(sale)}
                            className="p-1.5 text-gray-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition"
                            title="Tovarni qaytarish (Vozvrat)"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal 1: View Sale Receipt Details */}
      <Modal
        isOpen={!!selectedSaleForView}
        onClose={() => setSelectedSaleForView(null)}
        title={`Savdo cheki: ${selectedSaleForView?.saleNumber || ''}`}
        size="lg"
      >
        {selectedSaleForView && (
          <div className="space-y-4">
            <div id="printable-receipt" className="space-y-4">
              <div className="text-center border-b border-gray-200 pb-2">
                <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">
                  {selectedSaleForView.business?.name || user?.businessName || 'DokonPro'}
                </h3>
                <p className="text-xs text-gray-500">
                  {selectedSaleForView.branch?.name || 'Asosiy filial'} • {selectedSaleForView.saleNumber}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-lg text-xs">
                <div>
                  <span className="text-gray-500">Filial:</span>
                  <p className="font-bold text-gray-800">{selectedSaleForView.branch?.name}</p>
                  <span className="text-gray-500 mt-1 block">Kassir:</span>
                  <p className="font-bold text-gray-800">{selectedSaleForView.cashier?.firstName}</p>
                </div>
                <div>
                  <span className="text-gray-500">Mijoz:</span>
                  <p className="font-bold text-gray-800">
                    {selectedSaleForView.customer?.firstName || 'Oddiy xaridor'}
                  </p>
                  <div className="mt-2">{getStatusBadge(selectedSaleForView)}</div>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-gray-100 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-gray-100 text-gray-600 font-semibold">
                    <tr>
                      <th className="p-2.5">Mahsulot</th>
                      <th className="p-2.5 text-right">Miqdor</th>
                      <th className="p-2.5 text-right">Narx</th>
                      <th className="p-2.5 text-right">Jami</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {selectedSaleForView.items?.map((it: any) => (
                      <tr key={it.id}>
                        <td className="p-2.5 font-medium text-gray-900">{it.product?.name}</td>
                        <td className="p-2.5 text-right font-bold">
                          <div>
                            {Number(it.quantity)} {it.product?.unit || it.unit || 'dona'}
                          </div>
                          {Number(it.returnedQuantity) > 0 && (
                            <div className="text-[10px] font-medium text-amber-600">
                              Qaytarilgan: {Number(it.returnedQuantity)} {it.product?.unit || it.unit || 'dona'}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right">{Number(it.unitPrice).toLocaleString()} UZS</td>
                        <td className="p-2.5 text-right font-bold text-gray-900">
                          {Number(it.totalPrice).toLocaleString()} UZS
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary */}
              <div className="bg-gray-50 p-3 rounded-lg space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Oraliq summa:</span>
                  <span className="font-semibold">{Number(selectedSaleForView.subtotal).toLocaleString()} UZS</span>
                </div>
                {Number(selectedSaleForView.discountAmount) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Chegirma:</span>
                    <span>-{Number(selectedSaleForView.discountAmount).toLocaleString()} UZS</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-gray-900 border-t pt-1">
                  <span>Yakuniy summa:</span>
                  <span>{Number(selectedSaleForView.totalAmount).toLocaleString()} UZS</span>
                </div>
              </div>

              {/* Receipt QR Code */}
              {selectedSaleForView.saleNumber && (
                <div className="pt-2 border-t border-dashed border-gray-200 flex flex-col items-center text-center gap-1.5">
                  <div className="p-2 bg-white border border-gray-200 rounded-xl">
                    <QRCodeSVG
                      value={`${window.location.origin}/receipt/${encodeURIComponent(selectedSaleForView.saleNumber)}`}
                      size={104}
                      level="M"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500">Elektron chekni tekshirish uchun QR kodni skanerlang</p>
                  <a
                    href={`/receipt/${encodeURIComponent(selectedSaleForView.saleNumber)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-medium text-emerald-600 hover:underline print:hidden"
                  >
                    Elektron chekni ochish ↗
                  </a>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center gap-2 pt-2 print:hidden">
              <Button variant="outline" size="sm" onClick={() => window.print()} leftIcon={<Printer className="w-4 h-4" />}>
                Chop etish
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSelectedSaleForView(null)}>
                Yopish
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 2: Return / Refund Dialog */}
      <Modal
        isOpen={!!selectedSaleForReturn}
        onClose={() => setSelectedSaleForReturn(null)}
        title="Tovarlarni qaytarish (Vozvrat)"
        size="lg"
      >
        {selectedSaleForReturn && (
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
              Ushbu chekdagi mahsulotlardan qaysi biri va qancha miqdorda qaytarilayotganini belgilang.
              Omborga qaytgan tovarlar zaxirasi avtomatik oshiriladi.
            </div>

            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-100 text-gray-700 font-semibold">
                  <tr>
                    <th className="p-2.5">Mahsulot</th>
                    <th className="p-2.5 text-right">Sotilgan miqdor</th>
                    <th className="p-2.5 text-right">Narxi</th>
                    <th className="p-2.5 text-right w-28">Qaytarish miqdori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {selectedSaleForReturn.items?.map((it: any) => {
                    const soldQty = Number(it.quantity) || 0;
                    const returnedQty = Number(it.returnedQuantity) || 0;
                    const remainingQty =
                      it.remainingQuantity !== undefined
                        ? Number(it.remainingQuantity)
                        : Math.max(0, soldQty - returnedQty);
                    const unit = it.product?.unit || it.unit || 'dona';
                    return (
                      <tr key={it.id} className={remainingQty <= 0 ? 'opacity-60 bg-gray-50/70' : ''}>
                        <td className="p-2.5 font-bold text-gray-900">{it.product?.name}</td>
                        <td className="p-2.5 text-right">
                          <div>
                            {soldQty} {unit}
                          </div>
                          {returnedQty > 0 && (
                            <div className="text-[10px] text-amber-600 font-medium">
                              Qaytarilgan: {returnedQty} • Qolgan: {remainingQty}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right">{Number(it.unitPrice).toLocaleString()} UZS</td>
                        <td className="p-2.5 text-right">
                          <Input
                            type="number"
                            min="0"
                            max={remainingQty}
                            step="any"
                            disabled={remainingQty <= 0}
                            value={returnItems[it.id] || 0}
                            onChange={(e) =>
                              setReturnItems({ ...returnItems, [it.id]: Number(e.target.value) })
                            }
                            className="h-8 text-xs text-right font-bold"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Qaytarish sababi <span className="font-normal text-gray-400">(ixtiyoriy)</span>
              </label>
              <Input
                placeholder="Masalan: Yaroqsiz tovar yoki mijoz rad etdi..."
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedSaleForReturn(null)}
              >
                Bekor qilish
              </Button>
              <Button type="submit" isLoading={returnMutation.isPending} className="bg-amber-600 hover:bg-amber-700">
                Qaytarishni tasdiqlash
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal 3: Historical Sales Excel Import */}
      <Modal
        isOpen={isImportOpen}
        onClose={() => !isImporting && setIsImportOpen(false)}
        title="Sotuvlar tarixini Excel orqali import qilish"
        subtitle="Excel (.xlsx / .xls) fayldan eski sotuvlar tarixini yuklash"
        size="md"
      >
        <form onSubmit={handleImportSales} className="space-y-4">
          <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center hover:border-emerald-400 transition-colors">
            <FileSpreadsheet className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
            <p className="text-xs font-semibold text-gray-700">
              {importFile ? importFile.name : 'Sotuvlar Excel faylini tanlang'}
            </p>
            <p className="text-[11px] text-gray-400 mt-1">.xlsx, .xls fayllar qabul qilinadi</p>
            <input
              type="file"
              accept=".xlsx, .xls"
              className="hidden"
              id="sales-excel-input"
              onChange={(e) => setImportFile(e.target.files?.[0] || null)}
            />
            <label
              htmlFor="sales-excel-input"
              className="mt-3 inline-block px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
            >
              Faylni tanlash
            </label>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[11px] text-emerald-900 space-y-1">
            <p>
              <strong>DokonPro va boshqa POS dasturlari sotuvlar Excel faylini qo‘llab-quvvatlaydi!</strong>
            </p>
            <p className="text-emerald-800/90">
              Cheklar o‘zining eski sanasi va summasi bilan tushadi, <strong>ombor qoldig‘idan qayta ayirilmaydi</strong> va bir xil chek raqami ikki marta qo‘shilmaydi.
            </p>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              variant="outline"
              size="sm"
              type="button"
              disabled={isImporting}
              onClick={() => setIsImportOpen(false)}
            >
              Bekor qilish
            </Button>
            <Button
              variant="accent"
              size="sm"
              type="submit"
              disabled={!importFile || isImporting}
              isLoading={isImporting}
            >
              Import qilish
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
