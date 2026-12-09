import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { EntryPage } from './pages/EntryPage';
import { InventoryPage } from './pages/InventoryPage';
import { CreditPage } from './pages/CreditPage';
import { HistoryPage } from './pages/HistoryPage';
import { SummariesPage } from './pages/SummariesPage';
import { SettingsPage } from './pages/SettingsPage';

function ActiveScreen() {
  const { activeTab } = useApp();

  switch (activeTab) {
    case 'dashboard':
      return <DashboardPage />;
    case 'entry':
      return <EntryPage />;
    case 'inventory':
      return <InventoryPage />;
    case 'credit':
      return <CreditPage />;
    case 'history':
      return <HistoryPage />;
    case 'summaries':
      return <SummariesPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

export function App() {
  return (
    <AppProvider>
      <AppShell>
        <ActiveScreen />
      </AppShell>
    </AppProvider>
  );
}

export default App;
