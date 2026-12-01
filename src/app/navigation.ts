import { useEffect, useState } from 'react';

export type Tab = 'heute' | 'training' | 'einstellungen';

const TABS: Tab[] = ['heute', 'training', 'einstellungen'];

function readHash(): Tab {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (TABS as string[]).includes(h) ? (h as Tab) : 'heute';
}

export function navigate(tab: Tab): void {
  if (readHash() !== tab) window.location.hash = `/${tab}`;
  window.scrollTo({ top: 0 });
}

export function useTab(): Tab {
  const [tab, setTab] = useState<Tab>(readHash);
  useEffect(() => {
    const onChange = () => setTab(readHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return tab;
}
