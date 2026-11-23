// UG Made — Backup voice recorder (plain WAV via Web Audio).
// Runs alongside the normal recorder. Some phones (notably iPhones) sometimes return an empty
// recording from MediaRecorder; this backup captures the same microphone directly, so a voice
// note still gets sent. WAV plays on every phone. Audio is reduced to 16 kHz mono to keep it small.

const TARGET_RATE = 16000;

export interface WavBackup {
  /** Connect the microphone once it is available */
  attach: (stream: MediaStream) => void;
  /** Stop and return the WAV file (null if nothing was captured) */
  finish: () => Blob | null;
  /** Stop without keeping anything */
  cancel: () => void;
}

/**
 * Create the backup recorder. Call this directly inside the tap handler (before any `await`),
 * because iPhones only let audio start from a tap.
 */
export function createWavBackup(): WavBackup | null {
  const Ctx =
    typeof window !== "undefined"
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!Ctx) return null;

  let ctx: AudioContext;
  try {
    ctx = new Ctx();
    ctx.resume().catch(() => {});
  } catch {
    return null;
  }

  const buffers: Float32Array[] = [];
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let mute: GainNode | null = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      processor?.disconnect();
      source?.disconnect();
      mute?.disconnect();
    } catch {
      // ignore
    }
    ctx.close().catch(() => {});
  };

  return {
    attach(stream) {
      if (closed) return;
      try {
        source = ctx.createMediaStreamSource(stream);
        processor = ctx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (e) => buffers.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        // Route through a silent node so the browser keeps processing without playing anything back
        mute = ctx.createGain();
        mute.gain.value = 0;
        source.connect(processor);
        processor.connect(mute);
        mute.connect(ctx.destination);
        ctx.resume().catch(() => {});
      } catch {
        close();
      }
    },
    finish() {
      const rate = ctx.sampleRate;
      close();
      const total = buffers.reduce((n, b) => n + b.length, 0);
      if (total < rate * 0.4) return null; // less than ~0.4 s captured

      // Merge, downsample to 16 kHz, convert to 16-bit PCM
      const ratio = rate / TARGET_RATE;
      const outLength = Math.floor(total / ratio);
      const merged = new Float32Array(total);
      let offset = 0;
      for (const b of buffers) {
        merged.set(b, offset);
        offset += b.length;
      }
      const pcm = new Int16Array(outLength);
      let peak = 0;
      for (let i = 0; i < outLength; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(total, Math.floor((i + 1) * ratio));
        let sum = 0;
        for (let j = start; j < end; j++) sum += merged[j];
        const v = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
        peak = Math.max(peak, Math.abs(v));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      if (peak < 0.003) return null; // complete silence — microphone gave nothing

      // WAV header (44 bytes)
      const header = new DataView(new ArrayBuffer(44));
      const writeStr = (pos: number, str: string) => {
        for (let i = 0; i < str.length; i++) header.setUint8(pos + i, str.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      header.setUint32(4, 36 + pcm.byteLength, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      header.setUint32(16, 16, true);
      header.setUint16(20, 1, true); // PCM
      header.setUint16(22, 1, true); // mono
      header.setUint32(24, TARGET_RATE, true);
      header.setUint32(28, TARGET_RATE * 2, true);
      header.setUint16(32, 2, true);
      header.setUint16(34, 16, true);
      writeStr(36, "data");
      header.setUint32(40, pcm.byteLength, true);
      return new Blob([header.buffer, pcm.buffer], { type: "audio/wav" });
    },
    cancel() {
      buffers.length = 0;
      close();
    },
  };
}
