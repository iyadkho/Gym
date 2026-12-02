import { useEffect, useState } from 'react';

export type Tab = 'heute' | 'training' | 'habits' | 'dashboard' | 'einstellungen';
export type Sub = 'plan' | null;

const TABS: Tab[] = ['heute', 'training', 'habits', 'dashboard', 'einstellungen'];

export interface Route {
  tab: Tab;
  sub: Sub;
}

function readHash(): Route {
  const [tab, sub] = window.location.hash.replace(/^#\/?/, '').split('/');
  return {
    tab: (TABS as string[]).includes(tab) ? (tab as Tab) : 'heute',
    sub: sub === 'plan' ? 'plan' : null,
  };
}

export function navigate(tab: Tab, sub: Sub = null): void {
  const target = `/${tab}${sub ? `/${sub}` : ''}`;
  if (window.location.hash.replace(/^#/, '') !== target) window.location.hash = target;
  window.scrollTo({ top: 0 });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readHash);
  useEffect(() => {
    const onChange = () => setRoute(readHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
