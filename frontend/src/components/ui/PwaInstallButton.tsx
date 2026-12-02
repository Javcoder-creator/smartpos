import React, { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, Smartphone } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredInstallEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallEvent = e as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallEvent = null;
    listeners.forEach((fn) => fn());
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOSDevice = /iphone|ipad|ipod/.test(ua);
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isIOSDevice || isIPadOS;
}

interface PwaInstallButtonProps {
  variant?: 'sidebar' | 'auth';
  collapsed?: boolean;
}

export const PwaInstallButton: React.FC<PwaInstallButtonProps> = ({
  variant = 'sidebar',
  collapsed = false,
}) => {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(
    deferredInstallEvent
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isIOS = detectIOS();

  useEffect(() => {
    const sync = () => {
      setPromptEvent(deferredInstallEvent);
      setIsStandalone(detectStandalone());
    };
    listeners.add(sync);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', sync);
    return () => {
      listeners.delete(sync);
      mq.removeEventListener?.('change', sync);
    };
  }, []);

  if (isStandalone || (!promptEvent && !isIOS)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        deferredInstallEvent = null;
        setPromptEvent(null);
      }
    } else if (isIOS) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      {variant === 'auth' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 backdrop-blur-xs transition-colors cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-emerald-400" />
          <span>DokonPro ilovasini telefonga o‘rnatish</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          title="Ilovani o‘rnatish"
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">Ilovani o‘rnatish</span>}
        </button>
      )}

      {/* iOS Safari Add to Home Screen Instructions */}
      <Modal
        isOpen={showIosGuide}
        onClose={() => setShowIosGuide(false)}
        title="iPhone / iPad’ga o‘rnatish"
        subtitle="DokonPro ilovasini asosiy ekranga 3 qadamda qo‘shing"
        size="sm"
      >
        <div className="space-y-3 text-xs text-gray-700">
          <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 font-bold">
              1
            </div>
            <div>
              <p className="font-semibold text-gray-900 flex items-center gap-1.5">
                Safari’da «Ulashish» tugmasini bosing
                <Share className="w-4 h-4 text-blue-600 inline" />
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Brauzerning pastki (yoki yuqori) panelidagi kvadrat va yuqoriga strelka belgisi.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold">
              2
            </div>
            <div>
              <p className="font-semibold text-gray-900 flex items-center gap-1.5">
                «Bosh ekranga qo‘shish» ni tanlang
                <PlusSquare className="w-4 h-4 text-emerald-600 inline" />
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Menyuda pastroqqa tushib <strong>Add to Home Screen</strong> («На экран Домой») bandini bosing.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 font-bold">
              3
            </div>
            <div>
              <p className="font-semibold text-gray-900">Yuqori o‘ngdagi «Add» (Qo‘shish) ni bosing</p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Tayyor! Telefoningiz ekranida <strong>DP DokonPro</strong> ilovasi paydo bo‘ladi.
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button variant="accent" size="sm" onClick={() => setShowIosGuide(false)}>
              Tushunarli
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
};
