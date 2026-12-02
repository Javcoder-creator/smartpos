import React from 'react';
import { Outlet } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { useTranslation, Locale } from '@/i18n';
import { PwaInstallButton } from '@/components/ui/PwaInstallButton';

export const AuthLayout: React.FC = () => {
  const { locale, setLocale } = useTranslation();

  const toggleLanguage = () => {
    const nextLocale: Locale = locale === 'uz' ? 'ru' : 'uz';
    setLocale(nextLocale);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#152a45] via-[#1e3a5f] to-[#0d1b2a] flex flex-col justify-center items-center p-4 relative">
      {/* Top language switch */}
      <div className="absolute top-4 right-4">
        <button
          onClick={toggleLanguage}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold backdrop-blur-xs transition-colors"
        >
          <Globe className="w-3.5 h-3.5" />
          <span className="uppercase">{locale}</span>
        </button>
      </div>

      <div className="w-full max-w-md">
        {/* Brand header */}
        <div className="text-center mb-8">
          <img
            src="/icon-192.png"
            alt="DokonPro"
            className="w-16 h-16 rounded-2xl bg-white object-contain p-1 shadow-lg mx-auto mb-3"
          />
          <h1 className="text-2xl font-black text-white tracking-wide">DOKONPRO</h1>
          <p className="text-xs text-emerald-400 font-medium tracking-wider uppercase mt-0.5">
            Savdo va Ombor Boshqaruvi
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-6 sm:p-8 border border-white/10">
          <Outlet />
        </div>

        <PwaInstallButton variant="auth" />

        {/* Footer */}
        <div className="text-center mt-6 text-xs text-gray-400">
          &copy; {new Date().getFullYear()} DokonPro Uzbekistan. Barcha huquqlar himoyalangan.
        </div>
      </div>
    </div>
  );
};
