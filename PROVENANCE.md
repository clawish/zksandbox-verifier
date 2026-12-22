# Provenance — `@zksandbox/verifier`

## Vendored verifier wasm

| field | value |
|---|---|
| source repository | `https://github.com/clawish/zksandbox` |
| source commit | `7ae17d6d98a70d0592ca5c74a65f4112c9307054e28fb711484952d70d827235` (F-35) |
| source path | `verifier/verifier.wasm` |
| package path | `verifier.wasm` |
| size | 756,004 bytes |
| sha256 | `3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3` |
| license | MIT (upstream LICENSE) |

The binary is the F-08 verifier wasm built deterministically by the upstream
`verifier/build.sh` / `verifier/check-deterministic.sh` gate (`wasm32-unknown-unknown`,
rustc 1.100.1, pinned checkout-path-independent build). This repository copies the
committed artifact unmodified. It is **not** rebuilt at install time or by consumers.

The wasm imports nothing and exports only:
`memory`, `zks_alloc`, `zks_free`, `zks_verify`, `zks_result_ptr`, `zks_result_len`.
It contains no prover code; `scripts/bundle-scan.mjs` enforces imports=0, the minimal
export surface, and the absence of prover-only symbols/strings. `scripts/verify-wasm-pin.mjs`
enforces the exact size and sha256.

## Vendored fixtures and shared cases

The repository vendors the upstream F-08 fixtures (`ok`, `internal_fault`, and the real
V-01 A=20 `v01` fixture) and `test-cases.mjs` from the same upstream repository/commit:

- `fixtures/ok/receipt.json` sha256 `859f1f53d7ad712c5ee27ebdd587fffeba4495f14521281749a2126abc4f33b2`
- `fixtures/internal_fault/receipt.json` sha256 `96bc372f5d736fc23a333704c2d497fc2882784bab0a93faa4408c82eff42681`
- `fixtures/v01/receipt.json` sha256 `1495251da6d0c3e72c12303cddf4b7c26c6fda5648f7299e7848f5f61ab14200`

Fixtures are checked in so tests need neither a prover nor clang. They are not included
in the npm tarball.

## Pinned contract

The wasm verifies receipt **v2** (nine fields; `v`, `image_id`, `artifact_hash`, `seal`,
`input_hash`, `run_memory_limit`, `output_hash`, `status`, `outbound_requests`) for the
`ligerito` / `provable-120` / `sha384` verifier profile (`backend.id = rv64im`). It returns
`OK`, `VR-B1`…`VR-B9`, `MALFORMED`, or `IO-B8` unchanged from the upstream verifier.

## Upgrade procedure

1. Update the pinned checkout of `clawish/zksandbox` (prefer a clean commit after its
   deterministic verifier gate passes).
2. Copy `verifier/verifier.wasm` and fixtures/cases as needed; do not edit the wasm.
3. Update `scripts/verify-wasm-pin.mjs`, `wasm.mjs`, this file, `NOTICE`, and README pins.
4. Run `npm test` (pin, bundle scan, wrapper, Node matrix, clean install, browser).
5. Commit the wasm + metadata together; publish only from `main` after owner GO.
