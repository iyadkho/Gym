import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { workoutRepo } from '../data/workoutRepo';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { TodayScreen } from '../features/today/TodayScreen';
import { TrainingScreen } from '../features/training/TrainingScreen';
import { IconSettings, IconToday, IconTraining } from '../ui/icons';
import { navigate, useTab, type Tab } from './navigation';

export function App() {
  const tab = useTab();
  const active = useLiveQuery(() => workoutRepo.getActive(), []);

  return (
    <div className="min-h-full">
      <main>
        {tab === 'heute' && <TodayScreen />}
        {tab === 'training' && <TrainingScreen />}
        {tab === 'einstellungen' && <SettingsScreen />}
      </main>
      <nav
        className="fixed bottom-0 inset-x-0 z-20 border-t border-line bg-canvas/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
        aria-label="Hauptnavigation"
      >
        <div className="max-w-xl mx-auto grid grid-cols-3">
          <NavButton tab="heute" current={tab} label="Heute" icon={<IconToday />} />
          <NavButton tab="training" current={tab} label="Training" icon={<IconTraining />} badge={!!active} />
          <NavButton tab="einstellungen" current={tab} label="Einstellungen" icon={<IconSettings />} />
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
      className={`relative flex flex-col items-center gap-0.5 pt-2.5 pb-2 min-h-16 text-xs ${isActive ? 'text-accent' : 'text-muted'}`}
    >
      {icon}
      <span>{label}</span>
      {badge && <span className="absolute top-2 left-[calc(50%+10px)] h-2.5 w-2.5 rounded-full bg-accent" aria-label="Einheit läuft" />}
    </button>
  );
}
