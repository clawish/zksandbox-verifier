// Optional Node-only convenience entry: read and instantiate the bundled wasm.
import fs from 'node:fs';
import { instantiateVerifier } from './verifier.mjs';
import { VERIFIER_WASM_URL } from './wasm.mjs';

export { VERIFIER_WASM_URL, VERIFIER_WASM_SHA256 } from './wasm.mjs';

export async function loadBundledVerifier() {
  const bytes = fs.readFileSync(VERIFIER_WASM_URL);
  return instantiateVerifier(bytes);
}
