import { useEffect, useState } from 'react';
import { toZurichDate } from '../domain/dates';

/** Heutiges Datum in Europe/Zurich; aktualisiert sich, wenn die App über Mitternacht offen ist oder zurückkehrt. */
export function useToday(): string {
  const [today, setToday] = useState(() => toZurichDate(new Date()));
  useEffect(() => {
    const update = () => setToday(toZurichDate(new Date()));
    const id = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}
