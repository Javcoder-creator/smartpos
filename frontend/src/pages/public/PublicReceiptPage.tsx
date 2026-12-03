import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, AlertCircle, Printer, Store, Phone, MapPin, Calendar, Receipt } from 'lucide-react';

interface PublicReceipt {
  saleNumber: string;
  status: string;
  createdAt: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  debtAmount: number;
  business: {
    name: string;
    phone: string | null;
    address: string | null;
  };
  branch: {
    name: string | null;
    phone: string | null;
    address: string | null;
  };
  items: Array<{
    name: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    totalPrice: number;
  }>;
  payments: Array<{
    method: string;
    amount: number;
  }>;
}

const rawApiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').trim();
const resolvedBaseUrl = rawApiUrl.endsWith('/api')
  ? rawApiUrl
  : `${rawApiUrl.replace(/\/$/, '')}/api`;

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Naqd pul',
  card: 'Plastik karta',
  transfer: 'O‘tkazma',
  split: 'Aralash',
};

export const PublicReceiptPage: React.FC = () => {
  const { saleNumber } = useParams<{ saleNumber: string }>();
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!saleNumber) {
      setError('Chek raqami ko‘rsatilmagan');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    axios
      .get(`${resolvedBaseUrl}/sales/public/receipt/${encodeURIComponent(saleNumber)}`)
      .then((res) => {
        if (!cancelled) {
          setReceipt(res.data.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err.response?.data?.error?.message ||
              err.response?.data?.message ||
              'Elektron chek topilmadi yoki hali sinxronlanmagan'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [saleNumber]);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString('uz-UZ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-sm text-center space-y-3">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-gray-600">Elektron chek yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Chek topilmadi</h1>
            <p className="text-xs text-gray-500 mt-1">{error}</p>
          </div>
          <Link
            to="/login"
            className="inline-block text-xs font-semibold text-emerald-600 hover:text-emerald-700"
          >
            DokonPro tizimiga o‘tish →
          </Link>
        </div>
      </div>
    );
  }

  const displayPhone = receipt.branch.phone || receipt.business.phone;
  const displayAddress = receipt.branch.address || receipt.business.address;
  const isReturned = receipt.status === 'returned' || receipt.status === 'partially_returned';

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      <div
        id="printable-receipt"
        className="bg-white w-full max-w-sm rounded-2xl shadow-xl border border-gray-200 overflow-hidden"
      >
        {/* Top Verified Banner */}
        <div
          className={`px-5 py-3 flex items-center justify-center gap-2 text-xs font-semibold ${
            isReturned ? 'bg-amber-50 text-amber-800 border-b border-amber-200' : 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {receipt.status === 'returned'
              ? 'Qaytarilgan elektron chek'
              : receipt.status === 'partially_returned'
                ? 'Qisman qaytarilgan elektron chek'
                : 'Tasdiqlangan elektron chek'}
          </span>
        </div>

        <div className="p-5 font-mono text-xs text-gray-800 space-y-3">
          {/* Store Header */}
          <div className="text-center border-b border-dashed border-gray-300 pb-3 space-y-1">
            <div className="inline-flex items-center justify-center gap-1.5 text-gray-900">
              <Store className="w-4 h-4 text-emerald-600" />
              <h1 className="text-base font-black tracking-wide uppercase">{receipt.business.name}</h1>
            </div>
            {receipt.branch.name && <p className="text-[11px] text-gray-600">{receipt.branch.name}</p>}
            {displayAddress && (
              <p className="text-[10px] text-gray-500 inline-flex items-center justify-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>{displayAddress}</span>
              </p>
            )}
            {displayPhone && (
              <p className="text-[10px] text-gray-500 flex items-center justify-center gap-1">
                <Phone className="w-3 h-3 shrink-0" />
                <span>{displayPhone}</span>
              </p>
            )}
          </div>

          {/* Receipt Meta */}
          <div className="flex items-center justify-between text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 font-semibold text-gray-800">
              <Receipt className="w-3.5 h-3.5 text-gray-400" />
              {receipt.saleNumber}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 text-gray-400" />
              {formatDate(receipt.createdAt)}
            </span>
          </div>

          {/* Items */}
          <div className="border-t border-b border-dashed border-gray-300 py-2.5 space-y-2">
            {receipt.items.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 break-words">{item.name}</p>
                  <p className="text-[10px] text-gray-500">
                    {Number(item.quantity)} {item.unit} × {item.unitPrice.toLocaleString('uz-UZ')} UZS
                  </p>
                </div>
                <span className="font-bold text-gray-900 whitespace-nowrap">
                  {item.totalPrice.toLocaleString('uz-UZ')}
                </span>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between text-gray-600">
              <span>Oraliq summa:</span>
              <span>{receipt.subtotal.toLocaleString('uz-UZ')} UZS</span>
            </div>
            {receipt.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Chegirma:</span>
                <span>-{receipt.discountAmount.toLocaleString('uz-UZ')} UZS</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black text-gray-900 pt-1.5 border-t border-gray-200">
              <span>JAMI:</span>
              <span>{receipt.totalAmount.toLocaleString('uz-UZ')} UZS</span>
            </div>

            {receipt.payments.length > 0 && (
              <div className="pt-1 space-y-0.5 text-[10px] text-gray-500">
                {receipt.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>To‘lov ({PAYMENT_METHOD_LABELS[p.method] || p.method}):</span>
                    <span>{p.amount.toLocaleString('uz-UZ')} UZS</span>
                  </div>
                ))}
              </div>
            )}

            {receipt.changeAmount > 0 && (
              <div className="flex justify-between text-[11px] font-semibold text-blue-600">
                <span>Qaytim:</span>
                <span>{receipt.changeAmount.toLocaleString('uz-UZ')} UZS</span>
              </div>
            )}
            {receipt.debtAmount > 0 && (
              <div className="flex justify-between text-[11px] font-semibold text-rose-600">
                <span>Qarz (Nasiya):</span>
                <span>{receipt.debtAmount.toLocaleString('uz-UZ')} UZS</span>
              </div>
            )}
          </div>

          {/* QR Code */}
          <div className="pt-3 border-t border-dashed border-gray-300 flex flex-col items-center text-center gap-1.5">
            <div className="p-2 bg-white border border-gray-200 rounded-xl">
              <QRCodeSVG value={currentUrl} size={120} level="M" />
            </div>
            <p className="text-[10px] text-gray-500">Xaridingiz uchun rahmat!</p>
            <p className="text-[9px] text-gray-400">DokonPro Elektron chek tizimi • dokonpro.uz</p>
          </div>
        </div>
      </div>

      {/* Action Button (hidden when printing) */}
      <div className="mt-4 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1e3a5f] hover:bg-[#152a45] text-white text-xs font-semibold rounded-xl shadow-sm transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Chop etish / PDF saqlash
        </button>
      </div>
    </div>
  );
};
