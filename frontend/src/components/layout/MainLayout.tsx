import React from 'react';
import { Outlet } from 'react-router-dom';
import clsx from 'clsx';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { SubscriptionBanner } from './SubscriptionBanner';
import { AiAssistantWidget } from '@/components/ui/AiAssistantWidget';
import { useSidebarStore } from '@/store/sidebarStore';

export const MainLayout: React.FC = () => {
  const { isCollapsed } = useSidebarStore();

  return (
    <div className="min-h-screen bg-gray-50 flex overflow-x-hidden">
      <Sidebar />
      <div
        className={clsx(
          'flex-1 min-w-0 flex flex-col transition-all duration-300 ml-0',
          isCollapsed ? 'lg:ml-[72px]' : 'lg:ml-64'
        )}
      >
        <Header />
        <SubscriptionBanner />
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6">
          <Outlet />
        </main>
      </div>
      <AiAssistantWidget />
    </div>
  );
};
