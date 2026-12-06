export interface AudioEngine {
  init: () => void;
  update: (speedRatio: number, operatingState: string, enabled: boolean) => void;
  clickValve: (open: boolean) => void;
}

export function createAudioEngine(isAudioEnabled: () => boolean): AudioEngine {
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  let osc1: OscillatorNode | null = null;
  let osc2: OscillatorNode | null = null;
  let filter: BiquadFilterNode | null = null;

  function init(): void {
    if (ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;

    gain = ctx.createGain();
    gain.gain.value = 0;

    osc1 = ctx.createOscillator();
    osc1.type = "sawtooth";
    osc1.frequency.value = 58;

    osc2 = ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = 116;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc1.start();
    osc2.start();
  }

  function update(speedRatio: number, operatingState: string, enabled: boolean): void {
    if (!ctx || !gain || !osc1 || !osc2) return;
    if (ctx.state === "suspended" && enabled) {
      void ctx.resume();
    }
    const active = enabled && speedRatio > 0.005 && operatingState !== "OFF";
    const norm = Math.max(0, Math.min(1.3, speedRatio));
    const startBoost = operatingState === "STARTING" ? 1.18 : 1.0;
    const targetGain = active ? 0.038 * norm * startBoost : 0;
    gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.07);
    osc1.frequency.setTargetAtTime(24 + 42 * norm, ctx.currentTime, 0.07);
    osc2.frequency.setTargetAtTime(48 + 84 * norm, ctx.currentTime, 0.07);
  }

  function clickValve(open: boolean): void {
    if (!ctx || !isAudioEnabled()) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(open ? 520 : 340, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(
      open ? 780 : 210,
      ctx.currentTime + 0.07,
    );
    g.gain.setValueAtTime(0.05, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.09);
  }

  return { init, update, clickValve };
}
