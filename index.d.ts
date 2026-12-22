export type ByteInput = Uint8Array | ArrayBuffer | ArrayBufferView;

export interface VerifyInputs {
  /** Canonical zksandbox image manifest JSON bytes. */
  manifest: ByteInput;
  /** Canonical receipt v2 JSON bytes, with the seal as lowercase ZKSP hex. */
  receipt: ByteInput;
  /** Packaged artifact bytes (ZKSBART) bound by artifact_hash/region. */
  artifact: ByteInput;
  /** Minimal attested output envelope (u64be(outbound_len)||outbound||result). */
  output: ByteInput;
  /** Bound input region bytes (artifact, input, seed, limits). */
  region: ByteInput;
}

export interface VerifyResult {
  ok: boolean;
  code: string;
  rawCode: number;
  message: string;
}

export const VERIFY_CODES: readonly [
  'OK', 'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8', 'MALFORMED', 'IO-B8',
];

export const REQUIRED_VR_CODES: readonly [
  'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8',
];

export class Verifier {
  readonly exports: WebAssembly.Exports;
  constructor(instance: WebAssembly.Instance);
  verify(inputs: VerifyInputs): VerifyResult;
}

export function instantiateVerifier(
  wasmSource: WebAssembly.Module | ArrayBuffer | ArrayBufferView | Response,
): Promise<Verifier>;

/** Node-only helper (also available from `@zksandbox/verifier/node`). */
export function loadBundledVerifier(): Promise<Verifier>;
