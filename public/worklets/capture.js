const OUT_RATE = 16000;
class Capture extends AudioWorkletProcessor {
    constructor(options) {
        super();
        this.buf = new Int16Array(320);
        this.n = 0;
        this.sum = 0;
        const from = (options && options.processorOptions && options.processorOptions.inRate) || (typeof sampleRate === "number" ? sampleRate : OUT_RATE);
        this.step = Math.max(1, from / OUT_RATE);
        this.pos = 0;
        this.acc = 0;
        this.cnt = 0;
    }
    push(v) {
        const s = Math.max(-1, Math.min(1, v));
        this.sum += s * s;
        this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.n === this.buf.length) {
            this.port.postMessage({ pcm: this.buf.buffer.slice(0), rms: Math.sqrt(this.sum / this.n) });
            this.n = 0;
            this.sum = 0;
        }
    }
    process(inputs) {
        const ch = inputs[0] && inputs[0][0];
        if (!ch)
            return true;
        for (let i = 0; i < ch.length; i++) {
            if (this.step === 1) {
                this.push(ch[i]);
                continue;
            }
            this.acc += ch[i];
            this.cnt++;
            this.pos += 1;
            if (this.pos >= this.step) {
                this.push(this.acc / this.cnt);
                this.pos -= this.step;
                this.acc = 0;
                this.cnt = 0;
            }
        }
        return true;
    }
}
registerProcessor("capture", Capture);
