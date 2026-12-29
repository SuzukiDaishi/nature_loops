// The audio thread uses Sequencer's CycleDeck. Never monitor the raw mic.
class LoopDeck extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.api = new WebAssembly.Instance(options.processorOptions.module).exports;
    this.capture = 0;
    this.running = false;
    this.tick = 0;
    this.port.onmessage = ({data}) => {
      const api = this.api;
      if (data.clear) api.clear_deck();
      if (data.capture !== undefined) {
        if (data.capture === 0 && this.capture) {
          this.port.postMessage({tail:this.chunk.slice(0,this.offset),end:this.capture});
        }
        this.capture = data.capture;
        this.chunk = new Float32Array(4096);
        this.offset = 0;
      }
      if (data.pcm) {
        const ptr = api.stereo(data.pcm.length / 2);
        new Float32Array(api.memory.buffer,ptr,data.pcm.length).set(data.pcm);
        api.queue(data.rev, data.refresh ? 1 : 0, data.cycles);
        if(!this.running)this.port.postMessage({sync:true,pos:api.position(),length:api.length(),rev:api.playing()});
      }
      if (data.running !== undefined) this.running = data.running;
    };
  }
  process(inputs,outputs) {
    const [left,right] = outputs[0];
    const mic = inputs[0];
    if (this.capture && mic.length) {
      for (let i=0;i<mic[0].length;i++) {
        this.chunk[this.offset++] = mic.length > 1 ? (mic[0][i]+mic[1][i])*0.5 : mic[0][i];
        if (this.offset === this.chunk.length) {
          this.port.postMessage({capture:this.capture,input:this.chunk},[this.chunk.buffer]);
          this.chunk = new Float32Array(4096);
          this.offset = 0;
        }
      }
    }
    if (!this.running) return true;
    const a = this.api, n = left.length, ptr = a.play(n);
    if (!this.view || this.view.buffer !== a.memory.buffer || this.view.byteOffset !== ptr || this.view.length !== n*2) {
      this.view = new Float32Array(a.memory.buffer,ptr,n*2);
    }
    for (let i=0;i<n;i++) {
      left[i]=this.view[i*2];
      right[i]=this.view[i*2+1];
    }
    this.tick += n;
    if (this.tick >= 1024) {
      this.tick = 0;
      this.port.postMessage({pos:a.position(), length:a.length(), rev:a.playing()});
    }
    return true;
  }
}
registerProcessor("loop-deck",LoopDeck);
