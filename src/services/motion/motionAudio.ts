export type MotionCueType = 'intro' | 'transition' | 'click' | 'success';

interface AudioCueContext {
  ctx: AudioContext;
  destination: AudioNode;
}

function createTone(
  ac: AudioCueContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
) {
  const now = ac.ctx.currentTime + startOffset;
  const osc = ac.ctx.createOscillator();
  const gain = ac.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playMotionCue(ac: AudioCueContext, cue: MotionCueType): void {
  try {
    if (cue === 'intro') {
      createTone(ac, 392, 0, 0.35, 0.045, 'triangle');
      createTone(ac, 523.25, 0.1, 0.42, 0.045, 'triangle');
      createTone(ac, 659.25, 0.22, 0.55, 0.038, 'sine');
    } else if (cue === 'transition') {
      createTone(ac, 440, 0, 0.22, 0.032, 'sine');
      createTone(ac, 587.33, 0.07, 0.28, 0.028, 'sine');
    } else if (cue === 'click') {
      createTone(ac, 880, 0, 0.06, 0.022, 'triangle');
    } else if (cue === 'success') {
      createTone(ac, 523.25, 0, 0.2, 0.035, 'triangle');
      createTone(ac, 659.25, 0.09, 0.26, 0.035, 'triangle');
      createTone(ac, 783.99, 0.18, 0.4, 0.035, 'sine');
    }
  } catch {
    // Ignore audio context scheduling errors on restricted devices
  }
}

export function createLiveAudioContext(): AudioCueContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return { ctx, destination: ctx.destination };
  } catch {
    return null;
  }
}

export function createExportAudioGraph(): {
  cueCtx: AudioCueContext;
  audioTrack: MediaStreamTrack | null;
  close: () => void;
} | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const dest = ctx.createMediaStreamDestination();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;
    masterGain.connect(dest);
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const audioTrack = dest.stream.getAudioTracks()[0] || null;
    return {
      cueCtx: { ctx, destination: masterGain },
      audioTrack,
      close: () => {
        void ctx.close().catch(() => undefined);
      },
    };
  } catch {
    return null;
  }
}
