import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer, Tag } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Input } from './Input';

export interface LabelProduct {
  id: string;
  name: string;
  sku?: string;
  sellingPrice: number | string;
  unit?: string;
  barcodes?: Array<{ barcode: string }>;
  barcode?: string;
}

interface LabelPrintModalProps {
  product: LabelProduct | null;
  storeName?: string;
  onClose: () => void;
}

type LabelPreset = '58x40' | '40x30' | 'a4';

const SingleBarcodeSvg: React.FC<{ value: string; height: number; fontSize: number }> = ({
  value,
  height,
  fontSize,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      const clean = value.trim();
      const isEan13 = /^\d{13}$/.test(clean);
      JsBarcode(svgRef.current, clean, {
        format: isEan13 ? 'EAN13' : 'CODE128',
        width: 1.4,
        height,
        displayValue: true,
        fontSize,
        margin: 2,
        background: '#ffffff',
        lineColor: '#111827',
      });
    } catch {
      // Fallback to CODE128 if EAN13 checksum is custom
      try {
        JsBarcode(svgRef.current, value.trim(), {
          format: 'CODE128',
          width: 1.4,
          height,
          displayValue: true,
          fontSize,
          margin: 2,
          background: '#ffffff',
          lineColor: '#111827',
        });
      } catch {
        // ignore invalid barcode characters
      }
    }
  }, [value, height, fontSize]);

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto" />;
};

export const LabelPrintModal: React.FC<LabelPrintModalProps> = ({
  product,
  storeName,
  onClose,
}) => {
  const [preset, setPreset] = useState<LabelPreset>('58x40');
  const [copies, setCopies] = useState<number>(4);
  const [showStore, setShowStore] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showSku, setShowSku] = useState(false);

  if (!product) return null;

  const barcodeValue =
    product.barcodes?.[0]?.barcode || product.barcode || product.sku || '2000000000001';
  const priceFormatted = `${Number(product.sellingPrice || 0).toLocaleString('uz-UZ')} UZS`;
  const count = Math.max(1, Math.min(60, Number(copies) || 1));

  const cardSizeClass =
    preset === '40x30'
      ? 'w-[152px] p-2'
      : preset === '58x40'
        ? 'w-[220px] p-2.5'
        : 'w-full p-3';

  const barcodeHeight = preset === '40x30' ? 28 : preset === '58x40' ? 38 : 42;
  const barcodeFont = preset === '40x30' ? 9 : 11;

  return (
    <Modal
      isOpen={!!product}
      onClose={onClose}
      title="Shtrix-kod va narx yorlig‘i (Etiketka)"
      subtitle={`${product.name} — ${priceFormatted}`}
      size="lg"
    >
      <div className="space-y-4">
        {/* Settings Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200/80 print:hidden">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Yorliq o‘lchami (Printer turi)
            </label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as LabelPreset)}
              className="w-full bg-white border border-gray-300 rounded-lg py-2 px-3 text-xs text-gray-700 outline-none focus:border-[#1e3a5f]"
            >
              <option value="58x40">58 × 40 mm (Standart etiketka)</option>
              <option value="40x30">40 × 30 mm (Kichik etiketka)</option>
              <option value="a4">A4 varaq (3 ustunli cennik)</option>
            </select>
          </div>

          <Input
            label="Nusxa soni (1 – 60 ta)"
            type="number"
            min={1}
            max={60}
            value={copies}
            onChange={(e) => setCopies(Number(e.target.value))}
          />

          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1 text-xs text-gray-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showStore}
                onChange={(e) => setShowStore(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Do‘kon nomi</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Sotish narxi</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSku}
                onChange={(e) => setShowSku(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>SKU (Artikul)</span>
            </label>
          </div>
        </div>

        {/* Printable Labels Preview */}
        <div className="border border-dashed border-gray-300 rounded-xl p-4 bg-gray-100/70 max-h-[360px] overflow-y-auto">
          <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-3 print:hidden">
            <Tag className="w-3.5 h-3.5 text-emerald-600" />
            <span>Oldindan ko‘rish ({count} ta yorliq):</span>
          </div>

          <div
            id="printable-labels"
            className={
              preset === 'a4'
                ? 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'
                : 'flex flex-wrap gap-2.5 justify-center'
            }
          >
            {Array.from({ length: count }).map((_, idx) => (
              <div
                key={idx}
                className={`bg-white border border-gray-300 rounded-lg text-center flex flex-col justify-between break-inside-avoid ${cardSizeClass}`}
              >
                {showStore && (
                  <p className="text-[9px] font-bold uppercase tracking-wider text-gray-500 truncate">
                    {storeName || 'DokonPro'}
                  </p>
                )}

                <p className="text-[11px] font-bold text-gray-900 leading-tight line-clamp-2 my-0.5">
                  {product.name}
                </p>

                {showPrice && (
                  <p className="text-xs font-black text-gray-900 mb-0.5">{priceFormatted}</p>
                )}

                <SingleBarcodeSvg
                  value={barcodeValue}
                  height={barcodeHeight}
                  fontSize={barcodeFont}
                />

                {showSku && product.sku && (
                  <p className="text-[8px] font-mono text-gray-400 mt-0.5">{product.sku}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100 print:hidden">
          <Button variant="secondary" size="md" type="button" onClick={onClose}>
            Yopish
          </Button>
          <Button
            variant="accent"
            size="md"
            type="button"
            onClick={() => window.print()}
            leftIcon={<Printer className="w-4 h-4" />}
          >
            Chop etish ({count} ta)
          </Button>
        </div>
      </div>
    </Modal>
  );
};
