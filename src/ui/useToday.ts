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

const hourFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: 'numeric', hourCycle: 'h23' });

/** Tageszeit in Europe/Zurich: Morgen bis 12 Uhr, Tag bis 17 Uhr, danach Abend. */
export function dayPartAt(at: Date): 'morning' | 'day' | 'evening' {
  const h = Number(hourFormatter.format(at));
  return h < 12 ? 'morning' : h < 17 ? 'day' : 'evening';
}

export function useDayPart(): 'morning' | 'day' | 'evening' {
  const [part, setPart] = useState(() => dayPartAt(new Date()));
  useEffect(() => {
    const id = window.setInterval(() => setPart(dayPartAt(new Date())), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return part;
}
