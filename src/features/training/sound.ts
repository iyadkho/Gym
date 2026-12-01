// Kurzer Ton am Ende des Pausentimers. iOS spielt Web-Audio nur ab, wenn der
// AudioContext vorher durch einen Tap freigeschaltet wurde (unlockAudio beim Speichern).
// Im Stumm-Modus des iPhones bleibt der Ton aus; der Timer färbt sich trotzdem.

let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

export function unlockAudio(): void {
  const c = getContext();
  if (c && c.state === 'suspended') void c.resume();
}

export function playBeep(): void {
  const c = getContext();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
  const t = c.currentTime;
  for (const [offset, freq] of [[0, 880], [0.22, 1175]] as const) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t + offset);
    gain.gain.exponentialRampToValueAtTime(0.35, t + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.18);
    osc.connect(gain).connect(c.destination);
    osc.start(t + offset);
    osc.stop(t + offset + 0.2);
  }
}
