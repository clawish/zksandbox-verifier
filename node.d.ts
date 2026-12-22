import type { Verifier } from './index.mjs';

/** SHA-256 of the bundled verifier.wasm. */
export const VERIFIER_WASM_SHA256: string;
/** file: URL of the bundled verifier.wasm (usable with node:fs). */
export const VERIFIER_WASM_URL: URL;
/** Read the bundled wasm with node:fs and instantiate a Verifier. */
export function loadBundledVerifier(): Promise<Verifier>;
