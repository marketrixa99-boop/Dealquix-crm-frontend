// Generated tones, so no audio files need to load before a call can ring.
// Browsers may keep these silent until the person has clicked somewhere on the page.
type Beep = { at: number; seconds: number; frequencies: number[] };

function playPattern(beeps: Beep[], repeatEverySeconds?: number) {
  if (typeof AudioContext === "undefined") return () => {};
  const context = new AudioContext();
  void context.resume().catch(() => {});
  const play = () => {
    for (const { at, seconds, frequencies } of beeps) {
      const start = context.currentTime + at, gain = context.createGain();
      gain.connect(context.destination);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
      gain.gain.setValueAtTime(0.12, start + seconds - 0.03);
      gain.gain.linearRampToValueAtTime(0, start + seconds);
      for (const frequency of frequencies) {
        const tone = context.createOscillator();
        tone.frequency.value = frequency;
        tone.connect(gain);
        tone.start(start);
        tone.stop(start + seconds);
      }
    }
  };
  play();
  const repeat = repeatEverySeconds ? window.setInterval(() => {
    // While sound is blocked, skip rounds instead of queueing them on top of each other.
    if (context.state === "running") play();
  }, repeatEverySeconds * 1000) : undefined;
  return () => {
    window.clearInterval(repeat);
    if (context.state !== "closed") void context.close().catch(() => {});
  };
}

/** Rings until the returned function is called. */
export const startRingtone = () => playPattern([
  { at: 0, seconds: 0.4, frequencies: [400, 450] },
  { at: 0.6, seconds: 0.4, frequencies: [400, 450] },
], 3);

export function playBusyTone() {
  const stop = playPattern([0, 0.75, 1.5].map((at) => ({ at, seconds: 0.375, frequencies: [400] })));
  window.setTimeout(stop, 2500);
}
