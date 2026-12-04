import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Clock, ArrowRight } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import api from '@/lib/axios';

export const SubscriptionBanner: React.FC = () => {
  const { user } = useAuthStore();
  const canManageStore = ['business_owner', 'administrator'].includes(user?.role || '');

  const { data: subData } = useQuery({
    queryKey: ['my-subscription'],
    enabled: canManageStore,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await api.get('/subscriptions/current');
      return res.data.data;
    },
  });

  if (!canManageStore || !subData?.subscription) return null;

  const status = subData.subscription.status as string;
  const daysLeft = Number(subData.daysLeft ?? 99);
  const isExpired = status === 'expired' || status === 'cancelled' || status === 'suspended' || daysLeft <= 0;
  const isExpiringSoon = !isExpired && daysLeft <= 3;

  if (!isExpired && !isExpiringSoon) return null;

  return (
    <div
      className={`print:hidden px-3 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b ${
        isExpired
          ? 'bg-rose-600 text-white border-rose-700'
          : 'bg-amber-50 text-amber-900 border-amber-200'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        {isExpired ? (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        ) : (
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
        )}
        <span>
          {isExpired
            ? 'Obuna muddatingiz tugagan. Yangi mahsulot va xodim qo‘shish cheklangan.'
            : `Obuna muddatingiz tugashiga ${daysLeft} kun qoldi (${subData.plan?.name || 'START'} tarifi).`}
        </span>
      </div>
      <Link
        to="/settings"
        className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold transition-colors shrink-0 ${
          isExpired
            ? 'bg-white text-rose-700 hover:bg-rose-50'
            : 'bg-amber-600 text-white hover:bg-amber-700'
        }`}
      >
        <span>Tarifni uzaytirish</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
};
