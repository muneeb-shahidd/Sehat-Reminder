import React, { useEffect, useState } from 'react';
import {
  CalendarCheck,
  FileText,
  Globe,
  Loader2,
  Pill,
  Settings,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { DoseAlertModal } from './components/DoseAlertModal';
import { FamilyTab } from './components/FamilyTab';
import { MedicinesTab } from './components/MedicinesTab';
import { PrivacyOnboarding } from './components/PrivacyOnboarding';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { ReportsTab } from './components/ReportsTab';
import { SettingsModal } from './components/SettingsModal';
import { TodayTab } from './components/TodayTab';
import { AppProvider, useApp } from './context/AppContext';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import type { TabId } from './types';

function isAdminHashRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hash.toLowerCase().startsWith('#admin');
}

const MainShell: React.FC = () => {
  const {
    data,
    lang,
    t,
    activeTab,
    setActiveTab,
    showSettings,
    openSettings,
    closeSettings,
    showPrivacyModal,
    closePrivacyModal,
    setLanguage,
    storageError,
    dismissStorageError,
    authStatus,
  } = useApp();

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminHashRoute());

  useEffect(() => {
    const onHashChange = () => {
      setIsAdminRoute(isAdminHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (isAdminRoute) {
    return (
      <AdminPanel
        onExitAdmin={() => {
          window.location.hash = '';
          setIsAdminRoute(false);
        }}
      />
    );
  }

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-lg font-bold text-[#136F48]">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span>{t.common.loading}</span>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authenticated') {
    return <AuthScreen />;
  }

  if (!data.settings.privacyAccepted) {
    return <PrivacyOnboarding />;
  }

  const tabs: Array<{ id: TabId; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'today', label: t.tabs.today, icon: CalendarCheck },
    { id: 'medicines', label: t.tabs.medicines, icon: Pill },
    { id: 'reports', label: t.tabs.reports, icon: FileText },
    { id: 'family', label: t.tabs.family, icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#102A1D] flex flex-col overflow-x-hidden">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 pt-safe bg-white/95 backdrop-blur-md border-b border-[#DCE6DF]">
        <div className="max-w-6xl mx-auto h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <span
            className={`text-lg sm:text-xl font-bold text-[#136F48] whitespace-nowrap shrink-0 ${
              lang === 'ur' ? 'font-urdu-heading' : 'font-en-heading'
            }`}
          >
            {t.appName}
          </span>

          {/* Desktop Tab Navigation */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Main navigation">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[48px] px-2 text-base font-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#136F48] text-[#136F48]'
                      : 'border-transparent text-[#476453] hover:text-[#102A1D]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Language Toggle & Settings */}
          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="hidden sm:inline-flex min-h-[48px] px-3 py-1.5 rounded-xl bg-[#EBF5EF] text-[#136F48] text-sm font-bold items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {t.settingsModal.installApp}
              </button>
            )}

            <button
              type="button"
              onClick={() => setLanguage(lang === 'ur' ? 'en' : 'ur')}
              className="min-h-[48px] px-3 py-1.5 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] hover:bg-[#EBF5EF] text-[#102A1D] text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[#136F48]" />
              <span>{t.switchLang}</span>
            </button>

            <button
              type="button"
              onClick={openSettings}
              aria-label={t.settings}
              className="min-h-[48px] min-w-[48px] px-3 py-1.5 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] hover:bg-[#EBF5EF] text-[#102A1D] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-5 h-5 text-[#136F48]" />
              <span className="hidden sm:inline text-sm font-bold whitespace-nowrap">{t.settings}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-4">
        {!isOnline && (
          <div className="p-3.5 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 flex items-center gap-3 text-sm sm:text-base font-semibold text-[#78350F]">
            <WifiOff className="w-5 h-5 shrink-0" />
            <span>{t.common.offlineNotice}</span>
          </div>
        )}

        {storageError && (
          <div className="p-4 rounded-2xl bg-[#FEE2E2] text-[#991B1B] flex items-center justify-between gap-3 text-base font-semibold">
            <span>{storageError}</span>
            <button
              type="button"
              onClick={dismissStorageError}
              className="min-h-[48px] min-w-[48px] rounded-xl bg-white/60 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {activeTab === 'today' && <TodayTab />}
        {activeTab === 'medicines' && <MedicinesTab />}
        {activeTab === 'reports' && <ReportsTab />}
        {activeTab === 'family' && <FamilyTab />}
      </main>

      {/* Mobile Bottom Tab Navigation (4 Tabs: Today, Medicines, Reports, Family) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DCE6DF] pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors cursor-pointer ${
                  active ? 'text-[#136F48] font-bold bg-[#EBF5EF]/60' : 'text-[#476453] font-medium'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-xs whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <DoseAlertModal />
      {showSettings && <SettingsModal onClose={closeSettings} />}
      {showPrivacyModal && <PrivacyPolicyModal onClose={closePrivacyModal} />}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}
