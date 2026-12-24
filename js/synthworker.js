// Renders every sound off the main thread and hands the samples over one at a time.
import { SOUNDS, render } from './synth.js';
onmessage = (e) => { for (const name of e.data) for (let v = 0; v < SOUNDS[name][0]; v++) { const b = render(name, v); postMessage({ name, v, b }, [b.buffer]); } };
