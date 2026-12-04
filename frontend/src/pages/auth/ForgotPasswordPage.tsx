import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useTranslation } from '@/i18n';
import api from '@/lib/axios';

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      await api.post('/auth/forgot-password', { email });
      setIsSent(true);
      toast.success('Parolni tiklash bo‘yicha ko‘rsatma yuborildi');
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Xatolik yuz berdi');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <div className="text-center mb-6">
        <h2 className="text-xl font-bold text-gray-900">{t('auth.forgotPasswordTitle')}</h2>
        <p className="text-xs text-gray-500 mt-1">{t('auth.forgotPasswordSubtitle')}</p>
      </div>

      {isSent ? (
        <div className="text-center space-y-4 py-4">
          <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
            <Send className="w-6 h-6" />
          </div>
          <p className="text-xs text-gray-600">
            Agar <strong>{email}</strong> tizimda mavjud bo‘lsa, unga parolni tiklash bo‘yicha havola yuborildi.
          </p>
          <Link to="/login">
            <Button variant="outline" size="md" className="w-full mt-4">
              {t('auth.backToLogin')}
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label={t('auth.email')}
            type="email"
            required
            placeholder="admin@dokonpro.uz"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            leftIcon={<Mail className="w-4 h-4" />}
          />

          <Button
            type="submit"
            variant="accent"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            leftIcon={<Send className="w-4 h-4" />}
          >
            {t('auth.sendResetLink')}
          </Button>

          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/80 text-[11px] text-blue-900 leading-relaxed space-y-1.5">
            <p>
              <strong>Email kiritmasdan telefon raqam bilan kirganmisiz?</strong>
              <br />
              Agar kassir/xodim bo‘lsangiz — do‘kon egasiga murojaat qiling (<em>Xodimlar</em> bo‘limidan 10 soniyada yangi parol o‘rnatib beradi).
            </p>
            <p>
              Do‘kon egasi bo‘lsangiz — qo‘llab-quvvatlash xizmatiga yozing:{' '}
              <a
                href="https://t.me/Jvhr_005"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-blue-700 underline"
              >
                Telegram (@Jvhr_005)
              </a>{' '}
              yoki{' '}
              <a href="tel:+998871055905" className="font-bold text-blue-700 underline">
                +998 87 105 59 05
              </a>
              .
            </p>
          </div>

          <div className="text-center pt-1">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-[#1e3a5f] font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('auth.backToLogin')}
            </Link>
          </div>
        </form>
      )}
    </div>
  );
};
