// URL of the vendored verifier.wasm, usable with fetch, bundler asset loaders, or fs.
export const VERIFIER_WASM_SHA256 = '3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3';
export const VERIFIER_WASM_URL = new URL('./verifier.wasm', import.meta.url);
export const verifierWasmUrl = VERIFIER_WASM_URL;
export default VERIFIER_WASM_URL;
