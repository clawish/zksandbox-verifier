# `@zksandbox/verifier` — package and API contract

**Status:** 0.1 implemented 2026-12-22; `0.1.0` published 2026-12-22, `0.1.1` (README link/docs) 2026-12-23. **License:** MIT.

## 1. Purpose and scope

`@zksandbox/verifier` is a standalone JavaScript package that verifies a **zksandbox**
receipt using the shipped `verifier.wasm` (originally F-08 in `clawish/zksandbox`).
It checks a proof/seal and the receipt rules **without re-executing the program**, and
it contains **no prover code**.

In scope: receipt verification (seal + receipt fields), portable Wasm wrapper,
browser/Node/edge usage, reproducible packaging and tests.
Out of scope: compiling, running or proving programs; generating receipts; private
mode; network I/O; chain-specific adapters (hosts can build those on this API).

The normative verification rules are `zksandbox` spec §3.3–§3.5, §3.7 and the F-08
verifier contract; this package exposes them unchanged. It must not change receipt v2,
proof format, image IDs or verify rules.

## 2. Package layout and metadata

- npm name: **`@zksandbox/verifier`** (public, scope `@zksandbox`), initial version
  **0.1.0** (published 2026-12-22), license MIT, `type: module`, no runtime dependencies,
  `engines.node >= 20`.
- `verifier.wasm` — the immutable verifier binary, vendored from
  `clawish/zksandbox` (`verifier/verifier.wasm`), initial pin:
  sha256 `3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3` (739 KB).
  It must not be rebuilt at install or by consumers; provenance is recorded in `NOTICE`
  / `PROVENANCE.md` with the source repo and commit/hash.
- `verifier.mjs` — zero-dependency ESM wrapper (no Node-only imports; follows the
  zksandbox `verifier/verifier.mjs` contract).
- `index.mjs` (or package main export) — re-exports the browser/Node-neutral API.
- Optional Node convenience entry (`./node` export) may read the bundled wasm with
  `node:fs`; the main entry must not import Node built-ins.
- `package.json` `exports` must expose:
  - `"."` — main neutral API
  - `"./wasm"` — path/URL to the bundled `verifier.wasm` (bundler/`fetch` friendly)
  - `"./node"` — optional Node-only helper `loadBundledVerifier()`
- Types: `index.d.ts` for the neutral API (`Verifier`, `VerifyInputs`, `VerifyResult`,
  `instantiateVerifier`) and `node.d.ts` for the optional `./node` helper (`loadBundledVerifier`).
- README documents install, browser/Node examples, inputs, result codes, and limitations.

## 3. Verification inputs

`verify({ manifest, receipt, artifact, output, region })` takes exactly these five byte
buffers (each `Uint8Array`, `ArrayBuffer`, or `ArrayBufferView`):

| buffer | content |
|---|---|
| `manifest` | canonical zksandbox image manifest JSON bytes (supplies the trusted `verifying_key` and profile pins) |
| `receipt` | canonical receipt v2 JSON bytes, `seal` as lowercase hex proof (`ZKSP`) |
| `artifact` | artifact bytes (`ZKSBART`) bound by `artifact_hash`/region |
| `output` | §3.3.1 minimal attested output envelope (`u64be(outbound_len) || outbound_bytes || result_bytes`) |
| `region` | §3.5 bound input region (`artifact`, input, seed, limits) |

All five are required. A missing/invalid input returns a non-`OK` result and never
throws for malformed byte content (programming errors such as a non-byte argument may
throw `TypeError`). Verification must not mutate caller buffers.

## 4. API and result contract

The neutral entry exports:

- `VERIFY_CODES`: frozen list `['OK','VR-B1','VR-B2','VR-B3','VR-B4','VR-B5','VR-B6','VR-B7','VR-B8','MALFORMED','IO-B8']`.
- `REQUIRED_VR_CODES`: frozen list `['VR-B1','VR-B2','VR-B3','VR-B4','VR-B5','VR-B6','VR-B7','VR-B8']` (the negative matrix must cover them; `VR-B9` is produced from the wasm message).
- `class Verifier` — constructed from a `WebAssembly.Instance`; exposes
  `verify(inputs) -> { ok: boolean, code: string, rawCode: number, message: string }`.
  `ok === true` iff `code === 'OK'`. `code` is the first NUL-delimited token of the wasm
  result text (fallback `VERIFY_CODES[rawCode] || 'MALFORMED'`); `message` is the remainder.
- `async instantiateVerifier(wasmSource) -> Verifier` — accepts `WebAssembly.Module`,
  `ArrayBuffer`/typed-array bytes, or a `Response` (`instantiateStreaming`); throws
  `TypeError` for other inputs; throws if required exports (`memory`, `zks_alloc`,
  `zks_free`, `zks_verify`, `zks_result_ptr`, `zks_result_len`) are missing.
- Optional Node-only `loadBundledVerifier()` (from `./node`) reads the package's
  `verifier.wasm`, instantiates it, and returns a `Verifier`; it must not be imported by
  browsers.

A `Verifier` instance allocates/frees the five input buffers in the wasm per `verify()`
call (including on error paths) and re-reads `memory.buffer` after possible growth.
Concurrent `verify()` calls on one instance are not required to be reentrant; callers
may instantiate one verifier per worker.

## 5. Verification semantics

The package returns the wasm's verdict unchanged. It must cover:

- valid receipt (`OK`, `ok: true`, exit 0) for the real F-08 fixture;
- tampered receipt/artifact/output/region and malformed bytes producing `VR-B1`…`VR-B9`
  /`MALFORMED`/`IO-B8` as defined by the zksandbox verifier contract;
- unknown/unsupported image, receipt version, limits mismatch, malformed outbound, etc.

The verifier must **not** trust host-reported cost/count fields or require the original
script; it verifies the seal against the manifest's pinned verifying key and the five
inputs. It does not hide inputs (integrity, not confidentiality) and has no private mode.

## 6. Constraints

- No runtime network calls, telemetry, or filesystem access in the neutral API.
- No prover crates/code and no `zks-prover`/`zks-sdk` dependency in the wasm; the wrapper
  must not bundle the prover.
- Same `verifier.wasm` bytes in Node and browser; deterministic, pinned hash.
- No change to receipt format, proof format, image manifests, or the upstream verifier.
- Package version is independent of `@zksandbox/cli`; the wasm pin states the receipt
  format/profile it supports (currently receipt **v2**, `ligerito`/`provable-120`/`sha384`).

## 7. Publishing

- Published to npm as `@zksandbox/verifier`, latest from `main`; development integrates
  on `develop`.
- Publish workflow uses GitHub Actions **OIDC Trusted Publishing** (no long-lived
  `NPM_TOKEN`), `--provenance --access public`, and skips an already-published version.
- Owner GO/merge to `main` is the first publish; registry entry, tarball hash and clean
  install evidence go in the implementation note.
