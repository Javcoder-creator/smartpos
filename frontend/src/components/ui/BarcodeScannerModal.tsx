import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, RefreshCw, Volume2, VolumeX, AlertCircle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';

export interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
  subtitle?: string;
  /** Keep scanner open after scanning so cashiers can scan multiple items in a row */
  allowContinuous?: boolean;
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1150, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => {
      ctx.close().catch(() => undefined);
    };
  } catch {
    // Audio feedback is optional
  }
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected,
  title = 'Kamera orqali skanerlash',
  subtitle = 'Shtrix-kod yoki QR kodni ramka ichiga tuting',
  allowContinuous = false,
}) => {
  const reactId = useId().replace(/:/g, '');
  const containerId = `dokonpro-scanner-${reactId}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const continuousRef = useRef(allowContinuous);
  const soundEnabledRef = useRef(true);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);

  const [continuous, setContinuous] = useState(allowContinuous);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  continuousRef.current = continuous;
  soundEnabledRef.current = soundEnabled;
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      setLastCode(null);
      setCameraError(null);
      return;
    }

    let cancelled = false;
    setIsStarting(true);
    setCameraError(null);

    const startTimer = window.setTimeout(async () => {
      try {
        const el = document.getElementById(containerId);
        if (!el || cancelled) return;

        const scanner = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode },
          {
            fps: 12,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const w = Math.min(280, Math.floor(viewfinderWidth * 0.82));
              const h = Math.min(160, Math.floor(viewfinderHeight * 0.55));
              return { width: Math.max(180, w), height: Math.max(110, h) };
            },
          },
          (decodedText) => {
            if (cancelled) return;
            const trimmed = decodedText.trim();
            if (!trimmed) return;

            const now = Date.now();
            // Prevent duplicate rapid-fire scans of the same barcode within 1.6s
            if (
              lastScanRef.current.code === trimmed &&
              now - lastScanRef.current.time < 1600
            ) {
              return;
            }
            lastScanRef.current = { code: trimmed, time: now };
            setLastCode(trimmed);

            if (soundEnabledRef.current) {
              playScanBeep();
            }
            if (navigator.vibrate) {
              navigator.vibrate(50);
            }

            onDetectedRef.current(trimmed);

            if (!continuousRef.current) {
              onCloseRef.current();
            }
          },
          () => {
            // Frame without barcode — ignore
          }
        );
      } catch (err: any) {
        if (!cancelled) {
          const msg = String(err?.message || err || '');
          if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
            setCameraError('Kameraga ruxsat berilmadi. Brauzer sozlamalaridan kameraga ruxsat bering.');
          } else {
            setCameraError('Kamerani ishga tushirib bo‘lmadi. Qurilmangizda kamera borligini tekshiring.');
          }
        }
      } finally {
        if (!cancelled) setIsStarting(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      const active = scannerRef.current;
      scannerRef.current = null;
      if (active) {
        Promise.resolve()
          .then(() => (active.isScanning ? active.stop() : undefined))
          .catch(() => undefined)
          .finally(() => {
            try {
              active.clear();
            } catch {
              // ignore
            }
          });
      }
    };
  }, [isOpen, facingMode, containerId]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle} size="md">
      <div className="space-y-3">
        {/* Camera Viewport */}
        <div className="relative rounded-xl overflow-hidden bg-gray-950 min-h-[240px] flex items-center justify-center border border-gray-800">
          <div id={containerId} className="w-full" />

          {isStarting && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-950/80 text-white gap-2 text-xs">
              <Camera className="w-7 h-7 text-emerald-400 animate-pulse" />
              <span>Kamera yoqilmoqda...</span>
            </div>
          )}

          {cameraError && (
            <div className="p-6 text-center text-white space-y-2 max-w-xs">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-xs text-gray-200">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Last Scanned Pill */}
        {lastCode && (
          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
            <span className="text-emerald-700 font-medium">Oxirgi o‘qilgan kod:</span>
            <span className="font-mono font-bold text-emerald-900">{lastCode}</span>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
              title="Old / Orqa kamerani almashtirish"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Kamera</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
              title="Ovozli signal"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-gray-400" />
              )}
              <span>Ovoz</span>
            </button>
          </div>

          {allowContinuous && (
            <label className="inline-flex items-center gap-1.5 text-xs text-gray-700 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => setContinuous(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Ketma-ket skanerlash</span>
            </label>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100">
          <Button variant="secondary" size="sm" type="button" onClick={onClose}>
            Yopish
          </Button>
        </div>
      </div>
    </Modal>
  );
};
