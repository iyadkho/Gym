/**
 * Datei teilen (iPhone: Teilen-Menü, z. B. "In Dateien sichern" oder Kalender) oder herunterladen.
 * Rückgabe 'aborted', wenn das Teilen abgebrochen wurde.
 */
export async function shareOrDownload(content: string, name: string, type: string, title: string): Promise<'shared' | 'downloaded' | 'aborted'> {
  const blob = new Blob([content], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if ((err as DOMException).name === 'AbortError') return 'aborted';
      throw err;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
