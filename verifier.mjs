// Browser/Node-neutral wrapper for the zksandbox verifier wasm.
// No bundler, no Node-only APIs, no runtime network access.

export const VERIFY_CODES = Object.freeze([
  'OK', 'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8', 'MALFORMED', 'IO-B8',
]);

export const REQUIRED_VR_CODES = Object.freeze([
  'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8',
]);

const INPUT_KEYS = Object.freeze(['manifest', 'receipt', 'artifact', 'output', 'region']);
const REQUIRED_EXPORTS = Object.freeze([
  'memory', 'zks_alloc', 'zks_free', 'zks_verify', 'zks_result_ptr', 'zks_result_len',
]);

function fallbackCode(rawCode) {
  return VERIFY_CODES[rawCode] || 'MALFORMED';
}

function parseResult(text, rawCode) {
  const zero = text.indexOf('\0');
  const code = zero >= 0 ? text.slice(0, zero) : fallbackCode(rawCode);
  const message = zero >= 0 ? text.slice(zero + 1) : '';
  return { ok: code === 'OK', code, rawCode, message };
}

function malformed(message) {
  return { ok: false, code: 'MALFORMED', rawCode: 10, message };
}

function toBytes(value, key) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError(`expected byte array/ArrayBuffer for input "${key}"`);
}

export class Verifier {
  constructor(instance) {
    if (!instance || typeof instance !== 'object' || !instance.exports || typeof instance.exports !== 'object') {
      throw new TypeError('Verifier expects a WebAssembly.Instance');
    }
    this.exports = instance.exports;
    for (const name of REQUIRED_EXPORTS) {
      if (!(name in this.exports)) throw new Error(`verifier wasm missing export ${name}`);
    }
  }

  verify(inputs) {
    if (inputs === null || typeof inputs !== 'object') {
      return malformed('missing inputs object with manifest, receipt, artifact, output, region');
    }
    const buffers = [];
    for (const key of INPUT_KEYS) {
      const value = inputs[key];
      if (value === undefined || value === null) {
        return malformed(`missing required input "${key}"`);
      }
      buffers.push(toBytes(value, key));
    }
    const e = this.exports;
    const ptrs = [];
    try {
      for (const b of buffers) ptrs.push(e.zks_alloc(b.length));
      // Recreate the view after allocations: memory may have grown.
      let mem = new Uint8Array(e.memory.buffer);
      for (let i = 0; i < buffers.length; i++) {
        if (ptrs[i] !== 0 && buffers[i].length > 0) mem.set(buffers[i], ptrs[i]);
      }
      const rawCode = e.zks_verify(
        ptrs[0], buffers[0].length,
        ptrs[1], buffers[1].length,
        ptrs[2], buffers[2].length,
        ptrs[3], buffers[3].length,
        ptrs[4], buffers[4].length,
      );
      const rptr = e.zks_result_ptr();
      const rlen = e.zks_result_len();
      // Re-read after the call: the result buffer may follow a memory growth.
      mem = new Uint8Array(e.memory.buffer);
      const text = rlen > 0 ? new TextDecoder().decode(mem.slice(rptr, rptr + rlen)) : '';
      return parseResult(text, rawCode);
    } finally {
      for (let i = 0; i < ptrs.length; i++) e.zks_free(ptrs[i], buffers[i].length);
    }
  }
}

function isByteSource(value) {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

export async function instantiateVerifier(wasmSource) {
  let instance;
  if (wasmSource instanceof WebAssembly.Module) {
    instance = await WebAssembly.instantiate(wasmSource, {});
  } else if (isByteSource(wasmSource)) {
    const result = await WebAssembly.instantiate(wasmSource, {});
    instance = result.instance;
  } else if (typeof Response !== 'undefined' && wasmSource instanceof Response) {
    const cloned = typeof wasmSource.clone === 'function' ? wasmSource.clone() : wasmSource;
    if (typeof WebAssembly.instantiateStreaming === 'function') {
      try {
        const result = await WebAssembly.instantiateStreaming(cloned, {});
        instance = result.instance;
      } catch {
        // Fall back for hosts/responses without a streaming wasm MIME type.
        const bytes = await wasmSource.arrayBuffer();
        const result = await WebAssembly.instantiate(bytes, {});
        instance = result.instance;
      }
    } else {
      const bytes = await wasmSource.arrayBuffer();
      const result = await WebAssembly.instantiate(bytes, {});
      instance = result.instance;
    }
  } else {
    throw new TypeError('expected wasm bytes, WebAssembly.Module, or fetch Response');
  }
  return new Verifier(instance);
}
