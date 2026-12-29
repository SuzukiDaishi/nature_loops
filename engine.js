// Dedicated render worker. Only the compiled local engine is passed in.
let api;
const encoder = new TextEncoder(), decoder = new TextDecoder();
function reserve(fn, ArrayType, data) {
  const ptr = fn(data.length);
  new ArrayType(api.memory.buffer, ptr, data.length).set(data);
}
self.onmessage = ({data: {id, module, bytes, input, command}}) => {
  try {
    if (module) api = new WebAssembly.Instance(module).exports;
    if (bytes) reserve(api.file_bytes, Uint8Array, new Uint8Array(bytes));
    if (input) reserve(api.samples, Float32Array, input);
    reserve(api.command, Uint8Array, encoder.encode(JSON.stringify(command)));
    const n = api.dispatch();
    const result = JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer, api.response(), n)));
    const transfers = [];
    if (result.frames) {
      result.pcm = new Float32Array(api.memory.buffer, api.pcm(), 2 * result.frames).slice();
      transfers.push(result.pcm.buffer);
    }
    if (result.samples) {
      result.preview = new Float32Array(api.memory.buffer, api.preview(), result.samples).slice();
      transfers.push(result.preview.buffer);
    }
    if (result.bytes) {
      const ptr = api.file_bytes(result.bytes);
      result.wav = new Uint8Array(api.memory.buffer, ptr, result.bytes).slice();
      transfers.push(result.wav.buffer);
    }
    if (bytes || result.bytes) api.file_bytes(0);
    postMessage({id, result}, transfers);
  } catch (error) {
    postMessage({id, result:{error:'処理に失敗しました。音源の形式と長さをご確認ください。 ' + error.message}});
  }
};
