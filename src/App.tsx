import { useEffect } from 'react';
import { AuthGate } from './components/AuthGate';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { LayoutShell } from './components/LayoutShell';
import { MembersView } from './components/MembersView';
import { MenuView } from './components/MenuView';
import { OnlineOrdersView } from './components/OnlineOrdersView';
import { PosView } from './components/PosView';
import { PrintModal } from './components/PrintModal';
import { PublicOrderingView } from './components/PublicOrderingView';
import { PurchasingView } from './components/PurchasingView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RecipesView } from './components/RecipesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TablesView } from './components/TablesView';
import { NAV_ITEMS } from './constants/i18n';
import { CafeProvider, useCafe } from './context/CafeContext';

function AppContent() {
  const { accessStatus, activeView, appSurface, can, setActiveView, lang, settings } = useCafe();

  useEffect(() => {
    const title = (lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName) || 'Restaurant and SD Coffee TLD';
    document.title = title;
  }, [lang, settings.businessName, settings.businessNameLo]);

  useEffect(() => {
    if (accessStatus === 'ready' && !can(activeView, 'view')) {
      const firstPermitted = NAV_ITEMS.find((item) => can(item.key, 'view'));
      if (firstPermitted) {
        setActiveView(firstPermitted.key);
      }
    }
  }, [accessStatus, activeView, can, setActiveView]);

  if (appSurface === 'online_store') {
    return <PublicOrderingView />;
  }

  if (accessStatus !== 'ready') {
    return <AuthGate />;
  }

  const canViewActive = can(activeView, 'view');

  return (
    <>
      <LayoutShell>
        {!canViewActive ? (
          <div className="surface-card rounded-2xl p-8 text-center text-sm text-[#526056]">
            {lang === 'lo'
              ? 'ບັນຊີຂອງທ່ານຍັງບໍ່ມີສິດເຂົ້າເຖິງໜ້ານີ້. ກະລຸນາຕິດຕໍ່ຜູ້ຈັດການ ຫຼື ເຈົ້າຂອງຮ້ານ.'
              : 'Your account does not have view access to this module.'}
          </div>
        ) : (
          <>
            {activeView === 'dashboard' && <DashboardView />}
            {activeView === 'pos' && <PosView />}
            {activeView === 'tables' && <TablesView />}
            {activeView === 'kds' && <KdsView />}
            {activeView === 'menu' && <MenuView />}
            {activeView === 'recipes' && <RecipesView />}
            {activeView === 'inventory' && <InventoryView />}
            {activeView === 'purchasing' && <PurchasingView />}
            {activeView === 'finance' && <FinanceView />}
            {activeView === 'employees' && <EmployeesView />}
            {activeView === 'members' && <MembersView />}
            {activeView === 'online_orders' && <OnlineOrdersView />}
            {activeView === 'reports' && <ReportsView />}
            {activeView === 'settings' && <SettingsView />}
          </>
        )}
      </LayoutShell>
      <ConfirmModal />
      <PrintModal />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CafeProvider>
        <AppContent />
        <OfflineIndicator />
      </CafeProvider>
    </ErrorBoundary>
  );
}
