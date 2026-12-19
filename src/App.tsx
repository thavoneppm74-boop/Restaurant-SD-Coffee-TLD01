import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AuthGate } from './components/AuthGate';
import { BankTransfersDisplayView } from './components/BankTransfersDisplayView';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomerDisplayView } from './components/CustomerDisplayView';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { KdsView } from './components/KdsView';
import { LauncherScreen } from './components/LauncherScreen';
import { LayoutShell } from './components/LayoutShell';
import { LiveTableBoardView } from './components/LiveTableBoardView';
import { MembersView } from './components/MembersView';
import { MenuBoardDisplayView } from './components/MenuBoardDisplayView';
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
import { ShareQrModal } from './components/ShareQrModal';
import { TablesView } from './components/TablesView';
import { VoiceCounterAssistant } from './components/VoiceCounterAssistant';
import { NAV_ITEMS } from './constants/i18n';
import { CafeProvider, useCafe } from './context/CafeContext';

function AppContent() {
  const {
    accessStatus,
    activeView,
    isLauncherOpen,
    appSurface,
    displayMode,
    displayStation,
    detachedScreens,
    screenModalState,
    closeScreenModal,
    isLocalBridgeDisplay,
    can,
    setActiveView,
    exitDisplayScreen,
    lang,
    settings,
  } = useCafe();

  useEffect(() => {
    const title = (lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName) || 'Restaurant and SD Coffee TLD';
    document.title = title;
  }, [lang, settings.businessName, settings.businessNameLo]);

  useEffect(() => {
    if (displayMode === 'none' && accessStatus === 'ready' && !can(activeView, 'view')) {
      const firstPermitted = NAV_ITEMS.find((item) => can(item.key, 'view'));
      if (firstPermitted) {
        setActiveView(firstPermitted.key);
      }
    }
  }, [accessStatus, activeView, can, displayMode, setActiveView]);

  const detachedPortal =
    detachedScreens.length > 0 ? (
      <>
        {detachedScreens.map((entry) =>
          entry.containerEl
            ? createPortal(
                entry.mode === 'customer' ? (
                  <CustomerDisplayView inDetachedWindow detachedKey={entry.key} />
                ) : entry.mode === 'bank_transfers' ? (
                  <BankTransfersDisplayView inDetachedWindow detachedKey={entry.key} />
                ) : entry.mode === 'menu_board' ? (
                  <MenuBoardDisplayView inDetachedWindow detachedKey={entry.key} />
                ) : entry.mode === 'tables' ? (
                  <LiveTableBoardView inDetachedWindow detachedKey={entry.key} />
                ) : entry.mode === 'online_store' ? (
                  <PublicOrderingView inDetachedWindow detachedKey={entry.key} />
                ) : (
                  <KdsView initialStation={entry.station} standalone inDetachedWindow detachedKey={entry.key} />
                ),
                entry.containerEl,
                entry.key,
              )
            : null,
        )}
      </>
    ) : null;

  if (displayMode === 'customer') {
    return (
      <>
        <CustomerDisplayView />
        {detachedPortal}
      </>
    );
  }

  if (displayMode === 'bank_transfers') {
    return (
      <>
        <BankTransfersDisplayView />
        {detachedPortal}
      </>
    );
  }

  if (displayMode === 'menu_board') {
    return (
      <>
        <MenuBoardDisplayView />
        {detachedPortal}
      </>
    );
  }

  if (displayMode === 'tables') {
    return (
      <>
        <LiveTableBoardView />
        {detachedPortal}
      </>
    );
  }

  if (displayMode === 'kds') {
    if (accessStatus !== 'ready' && !isLocalBridgeDisplay) {
      return <AuthGate />;
    }
    if (accessStatus === 'ready' && !can('kds', 'view')) {
      return (
        <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
          <div className="surface-card rounded-2xl p-8 text-center text-sm text-[#526056] max-w-md space-y-4">
            <div>
              {lang === 'lo'
                ? 'ບັນຊີຂອງທ່ານຍັງບໍ່ມີສິດເຂົ້າເຖິງໜ້າຈໍຄົວ/ບາ (KDS). ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ.'
                : 'Your account does not have view access to the Kitchen/Bar Display (KDS).'}
            </div>
            <button
              type="button"
              onClick={exitDisplayScreen}
              className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold cursor-pointer"
            >
              {lang === 'lo' ? 'ກັບຄືນໜ້າຫຼັກ' : 'Back to App'}
            </button>
          </div>
        </div>
      );
    }
    return (
      <>
        <KdsView
          initialStation={displayStation}
          standalone
          isLocalBridgeMode={accessStatus !== 'ready' && isLocalBridgeDisplay}
        />
        <ConfirmModal />
        <PrintModal />
        {detachedPortal}
      </>
    );
  }

  if (appSurface === 'online_store') {
    return (
      <>
        <PublicOrderingView />
        <ShareQrModal
          open={screenModalState.open}
          initialMode={screenModalState.mode}
          onClose={closeScreenModal}
        />
        {detachedPortal}
      </>
    );
  }

  if (accessStatus !== 'ready') {
    return <AuthGate />;
  }

  const canViewActive = can(activeView, 'view');

  return (
    <>
      {isLauncherOpen && <LauncherScreen />}
      <div className={isLauncherOpen ? 'hidden' : 'contents'}>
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
      </div>
      <ShareQrModal
        open={screenModalState.open}
        initialMode={screenModalState.mode}
        onClose={closeScreenModal}
      />
      <VoiceCounterAssistant />
      {detachedPortal}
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
