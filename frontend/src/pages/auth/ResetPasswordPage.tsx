import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, Eye, EyeOff, CheckCircle2, AlertTriangle, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import api from '@/lib/axios';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isDone, setIsDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token) {
      toast.error('Tiklash havolasi noto‘g‘ri yoki token mavjud emas');
      return;
    }

    if (password.length < 6) {
      toast.error('Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Parollar bir-biriga mos kelmadi');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.post('/auth/reset-password', { token, password });
      setIsDone(true);
      toast.success(res.data?.message || 'Parol muvaffaqiyatli yangilandi');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Parolni yangilashda xatolik yuz berdi');
    } finally {
      setIsLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="text-center space-y-4 py-4">
        <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Havola yaroqsiz</h2>
          <p className="text-xs text-gray-500 mt-1">
            Parolni tiklash tokeni topilmadi. Iltimos, parolni tiklash so‘rovini qayta yuboring.
          </p>
        </div>
        <Link to="/forgot-password">
          <Button variant="accent" size="md" className="w-full mt-2">
            Qayta so‘rov yuborish
          </Button>
        </Link>
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="text-center space-y-4 py-4">
        <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Parol yangilandi!</h2>
          <p className="text-xs text-gray-600 mt-1">
            Endi yangi parolingiz bilan DokonPro tizimiga kirishingiz mumkin.
          </p>
        </div>
        <Link to="/login">
          <Button variant="accent" size="md" className="w-full mt-2">
            Kirish sahifasiga o‘tish
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="text-center mb-6">
        <h2 className="text-xl font-bold text-gray-900">Yangi parol o‘rnatish</h2>
        <p className="text-xs text-gray-500 mt-1">
          Hisobingiz uchun kamida 6 ta belgidan iborat yangi parol kiriting
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Yangi parol *"
          type={showPassword ? 'text' : 'password'}
          required
          minLength={6}
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          leftIcon={<Lock className="w-4 h-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="text-gray-400 hover:text-gray-600 cursor-pointer"
              aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          }
        />

        <Input
          label="Yangi parolni tasdiqlang *"
          type={showConfirm ? 'text' : 'password'}
          required
          minLength={6}
          placeholder="••••••••"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          leftIcon={<Lock className="w-4 h-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="text-gray-400 hover:text-gray-600 cursor-pointer"
              aria-label={showConfirm ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          }
        />

        <Button type="submit" variant="accent" size="lg" className="w-full" isLoading={isLoading}>
          Parolni saqlash
        </Button>

        <div className="text-center pt-2">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-[#1e3a5f] font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kirish sahifasiga qaytish
          </Link>
        </div>
      </form>
    </div>
  );
};
