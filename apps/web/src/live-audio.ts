// Browser audio for the Gemini Live API: mic capture to 16 kHz PCM16 and a
// playback queue for the 24 kHz PCM16 the model returns. Barge in clears it.

const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor(){super();this.buf=[];this.n=0}
  process(inputs){
    const ch=inputs[0][0]; if(!ch) return true;
    this.buf.push(new Float32Array(ch)); this.n+=ch.length;
    if(this.n>=1600*(sampleRate/16000)){
      const all=new Float32Array(this.n); let o=0; for(const b of this.buf){all.set(b,o);o+=b.length}
      this.buf=[]; this.n=0; this.port.postMessage(all);
    }
    return true;
  }
}
registerProcessor('cap',Cap);`;

export async function startMic(onChunk: (pcm16k: Uint8Array) => void, onLevel?: (rms: number) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" })));
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "cap");
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const f = e.data;
    const ratio = ctx.sampleRate / 16000;
    const n = Math.floor(f.length / ratio);
    const out = new Int16Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.max(-1, Math.min(1, f[Math.floor(i * ratio)]));
      sum += v * v;
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    onLevel?.(Math.sqrt(sum / Math.max(1, n)));
    onChunk(new Uint8Array(out.buffer));
  };
  src.connect(node);
  return () => { node.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
}

export class Player {
  private ctx = new AudioContext({ sampleRate: 24000 });
  private next = 0;
  private live = new Set<AudioBufferSourceNode>();
  async resume(): Promise<void> { if (this.ctx.state !== "running") await this.ctx.resume(); }
  enqueue(bytes: Uint8Array): void {
    const i16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const buf = this.ctx.createBuffer(1, i16.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < i16.length; i++) ch[i] = i16[i] / 32768;
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.connect(this.ctx.destination);
    const t = Math.max(this.ctx.currentTime + 0.02, this.next);
    s.start(t); this.next = t + buf.duration;
    this.live.add(s); s.onended = () => this.live.delete(s);
  }
  remainingMs(): number { return Math.max(0, (this.next - this.ctx.currentTime) * 1000); }
  flush(): void { for (const s of this.live) { try { s.stop(); } catch { /* already ended */ } } this.live.clear(); this.next = 0; }
}
