import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ShoppingCart,
  Store,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Info,
  CheckCheck,
  Menu,
  Sparkles,
  ShieldCheck,
  Settings,
  LogOut,
  ChevronDown,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useSidebarStore } from '@/store/sidebarStore';
import { Button } from '@/components/ui/Button';
import { useTranslation } from '@/i18n';
import api from '@/lib/axios';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  isRead: boolean;
  createdAt: string;
  link?: string;
  isSystemAlert?: boolean;
}

export const Header: React.FC = () => {
  const { user, logout } = useAuthStore();
  const { openMobile } = useSidebarStore();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const { data: notifData, isLoading: isNotifLoading } = useQuery<{
    items: NotificationItem[];
    unreadCount: number;
  }>({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      return res.data.data || { items: [], unreadCount: 0 };
    },
    enabled: !!user,
    refetchInterval: 60000,
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/notifications/${id}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/notifications/read-all');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNotifOpen(false);
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const notifications = notifData?.items || [];
  const unreadCount = notifData?.unreadCount || 0;
  const hasUnreadDbNotifs = notifications.some((n) => !n.isSystemAlert && !n.isRead);

  const renderIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'error':
        return <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />;
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />;
      default:
        return <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />;
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isSystemAlert && !item.isRead) {
      markReadMutation.mutate(item.id);
    }
    setIsNotifOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  return (
    <header
      className="bg-white border-b border-gray-200/80 px-3 sm:px-6 sticky top-0 z-20"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="h-14 sm:h-16 flex items-center justify-between gap-2">
      {/* Left: Mobile Menu Button + Store Info */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={openMobile}
          aria-label="Menyuni ochish"
          className="lg:hidden p-2 -ml-1 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 min-w-0">
          <Store className="w-4 h-4 text-[#10b981] shrink-0" />
          <span className="truncate max-w-[120px] sm:max-w-[240px]">{user?.businessName || 'DokonPro Do‘kon'}</span>
        </div>
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* AI Assistant trigger (never overlaps POS or table buttons) */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('dokonpro:toggle-ai'))}
          title="DokonPro AI Yordamchi"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#0F2442] to-emerald-600 text-white text-xs font-semibold shadow-xs hover:shadow transition-all cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          <span className="hidden md:inline">AI Yordamchi</span>
          <span className="md:hidden">AI</span>
        </button>

        {/* Quick POS button */}
        <Link to="/pos">
          <Button variant="accent" size="sm" leftIcon={<ShoppingCart className="w-4 h-4" />}>
            <span className="hidden sm:inline">{t('sidebar.pos')}</span>
            <span className="sm:hidden">POS</span>
          </Button>
        </Link>

        {/* Notifications Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            aria-label="Bildirishnomalar"
            aria-expanded={isNotifOpen}
            className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {isNotifOpen && (
            <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 w-auto sm:w-96 bg-white rounded-xl shadow-xl border border-gray-200/90 overflow-hidden z-50">
              <div className="px-4 py-3 bg-gray-50/80 border-b border-gray-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-gray-800">Bildirishnomalar</h3>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                      {unreadCount} ta yangi
                    </span>
                  )}
                </div>

                {hasUnreadDbNotifs && (
                  <button
                    type="button"
                    onClick={() => markAllReadMutation.mutate()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    O‘qildi
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                {isNotifLoading ? (
                  <div className="p-6 text-center text-xs text-gray-400">Yuklanmoqda...</div>
                ) : notifications.length === 0 ? (
                  <div className="p-8 text-center">
                    <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-semibold text-gray-700">Yangi bildirishnomalar yo‘q</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Kam qolgan tovarlar, yaroqlilik muddati va obuna eslatmalari shu yerda ko‘rinadi.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNotificationClick(item)}
                      className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors flex items-start gap-3 cursor-pointer ${
                        !item.isRead ? 'bg-emerald-50/30' : ''
                      }`}
                    >
                      {renderIcon(item.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-gray-900 truncate">{item.title}</p>
                          {!item.isRead && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">{item.message}</p>
                        <p className="text-[10px] text-gray-400 mt-1">
                          {new Date(item.createdAt).toLocaleString('uz-UZ', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar Dropdown */}
        <div className="relative pl-2 border-l border-gray-200" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setIsUserMenuOpen((prev) => !prev)}
            aria-expanded={isUserMenuOpen}
            className="flex items-center gap-2 p-1 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-[#1e3a5f] text-white flex items-center justify-center font-bold text-xs shrink-0">
              {user?.firstName ? user.firstName[0].toUpperCase() : 'U'}
            </div>
            <div className="hidden md:block text-left">
              <p className="text-xs font-semibold text-gray-800 leading-tight">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-[10px] text-gray-500 leading-tight capitalize">
                {user?.role?.replace('_', ' ')}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 hidden md:block" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-xl border border-gray-200/90 overflow-hidden z-50">
              <div className="px-4 py-3 bg-gray-50/80 border-b border-gray-100">
                <p className="text-xs font-bold text-gray-900 truncate">
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="text-[11px] text-gray-500 truncate mt-0.5">{user?.email}</p>
              </div>
              <div className="p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    navigate('/settings?tab=profile');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Profil va Parolni o‘zgartirish
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    navigate('/settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-gray-500" />
                  Tizim sozlamalari
                </button>
                <div className="my-1 border-t border-gray-100" />
                <button
                  type="button"
                  onClick={async () => {
                    setIsUserMenuOpen(false);
                    try {
                      await api.post('/auth/logout');
                    } catch {
                      // ignore
                    }
                    logout();
                    navigate('/login');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Tizimdan chiqish
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </header>
  );
};
