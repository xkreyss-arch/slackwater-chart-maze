// audio.js — synthesized WebAudio only: harbor bell, water lap,
// sluice creak, beacon chime. No files, no network. One job: feel.

export function createChartAudio() {
  let ctx = null;
  let master = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(freq, seconds, type, gainValue, slideTo) {
    const audio = ensureContext();
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(gainValue || 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  function noiseBurst(seconds, filterFreq, gainValue) {
    const audio = ensureContext();
    if (!audio) return;
    const frames = Math.floor(audio.sampleRate * seconds);
    const buffer = audio.createBuffer(1, frames, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    const gain = audio.createGain();
    gain.gain.value = gainValue;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }

  return {
    unlock() {
      ensureContext();
    },
    sailStep() {
      noiseBurst(0.14, 620, 0.10);
    },
    bumpShore() {
      tone(96, 0.12, "triangle", 0.18, 64);
    },
    sluiceCreak() {
      tone(140, 0.42, "sawtooth", 0.07, 82);
      noiseBurst(0.34, 340, 0.12);
    },
    currentPush() {
      noiseBurst(0.3, 900, 0.16);
      tone(220, 0.25, "sine", 0.08, 330);
    },
    beaconLit() {
      tone(880, 0.35, "sine", 0.2);
      setTimeout(() => tone(1318, 0.45, "sine", 0.16), 110);
    },
    anchorDrop() {
      tone(180, 0.4, "triangle", 0.2, 70);
      noiseBurst(0.35, 480, 0.16);
    },
    wrongTurn() {
      tone(196, 0.3, "triangle", 0.16, 147);
    },
    harborBell() {
      tone(659, 0.9, "sine", 0.24);
      setTimeout(() => tone(659, 0.9, "sine", 0.2), 320);
      setTimeout(() => tone(988, 1.2, "sine", 0.18), 640);
    },
    tideLost() {
      tone(330, 0.8, "triangle", 0.18, 165);
    },
  };
}
