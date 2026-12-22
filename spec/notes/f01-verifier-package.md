# F-01 — `@zksandbox/verifier` standalone package

**Status:** DONE 2026-12-22 (package prepared and tested; **not published** — first npm
publish awaits owner GO and merge/push to `main`). **Type:** packaging/distribution; no
protocol, receipt, or proof change.

## Delivered

- **F-01a — package + vendored wasm**
  - `package.json`: `@zksandbox/verifier@0.1.0`, MIT, `type: module`, `engines.node >=20`,
    zero runtime dependencies, public `publishConfig`, exports `.`, `./wasm`, and `./node`.
  - `verifier.wasm` copied unmodified from `clawish/zksandbox` commit
    `7ae17d6d98a70d0592ca5c74a65f4112c9307054e28fb711484952d70d827235`
    (`verifier/verifier.wasm`): 756,004 bytes, sha256
    `3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3`.
  - `verifier.mjs` neutral zero-dependency wrapper (no Node built-ins/network):
    `VERIFY_CODES`, `REQUIRED_VR_CODES`, `Verifier`, `instantiateVerifier`.
    Accepts wasm bytes/ArrayBuffer/typed-array views, `WebAssembly.Module`, or a fetch
    `Response` (streaming with safe byte fallback). Rejects other sources with `TypeError`.
    Missing inputs return non-`OK` `MALFORMED`; non-byte arguments throw `TypeError`;
    malformed byte content returns the wasm verdict without throwing. Each `verify()` call
    allocates and frees the five buffers (including error paths) and re-reads
    `memory.buffer` after possible growth.
  - `index.mjs` re-exports the neutral API; `wasm.mjs` exports the bundled wasm URL and
    pinned sha256; `node.mjs` implements `loadBundledVerifier()` using `node:fs` only from
    the optional `./node` entry; `index.d.ts`/`wasm.d.mts` declare the public API and types.
  - `README.md`, `NOTICE`, `PROVENANCE.md` document install, browser/Node/edge usage,
    inputs, result codes, limitations, upstream source provenance, and upgrade procedure.
- **F-01b — tests + fixtures**
  - Vendored upstream F-08 fixtures (`ok`, `internal_fault`, real V-01 A=20 `v01`) and
    shared `test-cases.mjs`; fixtures stay out of the npm tarball.
  - `test/node-test.mjs`: 23/23 PASS covering OK fixtures (real OK, synthetic
    INTERNAL_FAULT, V-01 A=20), all `VR-B1`…`VR-B9`, `MALFORMED`, and `IO-B8` (the latter
    two constructed through real manifest/profile mutations with matching image_id).
  - `test/wrapper-test.mjs`: constants frozen/exact, all accepted wasm sources (bytes,
    ArrayBuffer, Module, Response), rejected source types, missing-export checks, missing
    and wrong-type inputs, malformed bytes, accepted byte containers (Uint8Array,
    ArrayBuffer, DataView offset, Uint8ClampedArray, Buffer), caller immutability, memory
    growth re-read, fallback code mapping, and allocate/free on success and throw paths.
  - `test/browser-test.mjs` + `test/browser/index.html`: same `verifier.wasm`,
    `index.mjs`, shared cases and 23/23 matrix in headless Chrome via localhost HTTP +
    `instantiateVerifier(fetch Response)`.
  - `test/package-install-test.mjs`: `npm pack` tarball exact 12-file whitelist
    (`LICENSE`, `NOTICE`, `PROVENANCE.md`, `README.md`, `index.d.ts`, `index.mjs`,
    `node.mjs`, `package.json`, `verifier.mjs`, `verifier.wasm`, `wasm.d.mts`,
    `wasm.mjs`); clean-directory `npm install --offline` smoke verifying OK fixture and
    rejecting a tampered output as `VR-B6`, checking `./node` and `./wasm` exports, wasm
    sha256 pin, neutral files free of Node built-ins/network calls/prover markers.
  - `scripts/bundle-scan.mjs`: wasm imports=0, only `memory`/`zks_alloc`/`zks_free`/
    `zks_verify`/`zks_result_ptr`/`zks_result_len` exports, no prover-only markers.
- **F-01c — CI + docs + publish prep**
  - `scripts/verify-wasm-pin.mjs`: deterministic sha256/size check and provenance pin
    consistency; wired into `prepack` and CI.
  - `.github/workflows/ci.yml`: Node 20.x/24.x matrix runs pin check, bundle scan,
    wrapper tests, Node matrix, clean pack/install test, headless Chrome harness, and
    package dry-run.
  - `.github/workflows/publish.yml`: main-only OIDC Trusted Publishing
    (`id-token: write`, no `NPM_TOKEN` secret), version-skip if already on npm,
    `npm publish --provenance --access public`; no publish from `develop`/PRs.
  - README documents the package and all workflows.

## Verification evidence (2026-12-22, local Node v26.5.0, google-chrome)

`npm test` PASS:

- `RESULT [pin]: PASS` — 756,004 bytes, sha256 `3e1f19c3…b54a3`.
- `RESULT [scan]: PASS` — imports=0, exports minimal, no prover markers.
- `RESULT [wrapper]: PASS`.
- `RESULT [node]: PASS (23/23, all VR-B1..B9 + MALFORMED/IO-B8 covered)`.
- Clean `npm pack` + offline install `RESULT [package]: PASS` — tarball
  `zksandbox-verifier-0.1.0.tgz`, 250,641 bytes, 12 files, sha256
  `527a1b082b91eb401e5c531ad670945b732b4e5dbe3ef8623d2c96a354f17eb1`; clean install
  accepted OK fixture and rejected tampered output as `VR-B6`.
- `RESULT [browser]: PASS (23/23, all VR-B1..B9 + MALFORMED/IO-B8 covered)`.

No npm publish, registry write, `main` merge, or release tag was performed. The first
publication remains gated on owner GO via merge/push to `main`; registry entry evidence
will be recorded then.
