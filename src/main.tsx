import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ensureSeeded } from './data/seed';
import './index.css';

async function bootstrap() {
  // Spec: Datensicherheit – den Browser bitten, die Daten nie automatisch zu löschen.
  try {
    await navigator.storage?.persist?.();
  } catch {
    // nicht unterstützt: die App funktioniert trotzdem
  }
  // Startdaten (seed/plan.json) beim ersten Start importieren.
  await ensureSeeded();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

bootstrap().catch((err) => {
  console.error(err);
  const root = document.getElementById('root');
  if (root) {
    root.innerHTML =
      '<div style="padding:24px;font-family:sans-serif;color:#f2fdff"><h1>VisionGym konnte nicht starten</h1><p>Die Datenbank liess sich nicht öffnen. Bitte die App schliessen und neu öffnen.</p></div>';
  }
});
