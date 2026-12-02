import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, Suspense, type ReactNode } from 'react';
import { workoutRepo } from '../data/workoutRepo';
import { HabitsScreen } from '../features/habits/HabitsScreen';
import { AdhkarScreen } from '../features/routines/AdhkarScreen';
import { JournalScreen } from '../features/routines/JournalScreen';
import { RoutinesScreen } from '../features/routines/RoutinesScreen';
import { PlanEditorScreen } from '../features/settings/PlanEditorScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { TodayScreen } from '../features/today/TodayScreen';
import { TrainingScreen } from '../features/training/TrainingScreen';
import { IconChart, IconHabits, IconToday, IconTraining } from '../ui/icons';
import { navigate, useRoute, type Tab } from './navigation';

// Das Dashboard (mit Recharts) wird erst beim Öffnen geladen; der Service Worker hält es offline bereit.
const DashboardScreen = lazy(() => import('../features/dashboard/DashboardScreen').then((m) => ({ default: m.DashboardScreen })));

export function App() {
  const { tab, sub } = useRoute();
  const active = useLiveQuery(() => workoutRepo.getActive(), []);

  return (
    <div className="min-h-full">
      <main>
        {tab === 'heute' && <TodayScreen />}
        {tab === 'training' && <TrainingScreen />}
        {tab === 'habits' &&
          (sub === 'routinen' ? <RoutinesScreen /> : sub === 'journal' ? <JournalScreen /> : sub === 'adhkar' ? <AdhkarScreen /> : <HabitsScreen />)}
        {tab === 'dashboard' && (
          <Suspense fallback={<p className="p-6 text-muted">Dashboard wird geladen …</p>}>
            <DashboardScreen />
          </Suspense>
        )}
        {tab === 'einstellungen' && (sub === 'plan' ? <PlanEditorScreen /> : <SettingsScreen />)}
      </main>
      <nav
        className="fixed bottom-0 inset-x-0 z-20 border-t border-line bg-canvas/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
        aria-label="Hauptnavigation"
      >
        {/* Einstellungen sind über das Zahnrad auf 'Heute' erreichbar (Platz für Ziele in Phase 4). */}
        <div className="max-w-xl mx-auto grid grid-cols-4">
          <NavButton tab="heute" current={tab === 'einstellungen' ? 'heute' : tab} label="Heute" icon={<IconToday />} />
          <NavButton tab="training" current={tab} label="Training" icon={<IconTraining />} badge={!!active} />
          <NavButton tab="habits" current={tab} label="Habits" icon={<IconHabits />} />
          <NavButton tab="dashboard" current={tab} label="Dashboard" icon={<IconChart />} />
        </div>
      </nav>
    </div>
  );
}

function NavButton({ tab, current, label, icon, badge }: { tab: Tab; current: Tab; label: string; icon: ReactNode; badge?: boolean }) {
  const isActive = tab === current;
  return (
    <button
      type="button"
      onClick={() => navigate(tab)}
      aria-current={isActive ? 'page' : undefined}
      className={`relative flex flex-col items-center gap-0.5 pt-2.5 pb-2 min-h-16 text-[11px] ${isActive ? 'text-accent' : 'text-muted'}`}
    >
      {icon}
      <span>{label}</span>
      {badge && <span className="absolute top-2 left-[calc(50%+10px)] h-2.5 w-2.5 rounded-full bg-accent" aria-label="Einheit läuft" />}
    </button>
  );
}
