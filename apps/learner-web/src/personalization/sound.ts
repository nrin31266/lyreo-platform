import type { Sound } from './cosmetics';

export function playCosmeticSound(sound: Sound) {
  if (sound === 'OFF' || !window.AudioContext) return;
  try {
    const context = new AudioContext();
    const now = context.currentTime;
    const notes = sound === 'CHIME' ? [523.25, 659.25, 783.99] : [659.25, 523.25];
    for (const [index, note] of notes.entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + index * .13;
      oscillator.type = 'sine';
      oscillator.frequency.value = note;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(.06, start + .02);
      gain.gain.exponentialRampToValueAtTime(.001, start + .4);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + .4);
    }
    window.setTimeout(() => void context.close().catch(() => {}), 900);
  } catch { /* Browsers may deny optional audio playback. */ }
}

export function playEquippedCompletionSound() {
  const sound = document.documentElement.dataset.cosmeticSound;
  if (sound === 'chime' || sound === 'bell') playCosmeticSound(sound === 'chime' ? 'CHIME' : 'BELL');
}
