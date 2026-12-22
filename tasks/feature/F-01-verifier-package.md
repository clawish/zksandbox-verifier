# F-01 — `@zksandbox/verifier` standalone npm package

**Status:** OPEN 2026-12-22 (zksandbox counterpart: F-29b). **Type:** packaging/distribution; no protocol, receipt or proof change.
**Read first:** `spec/verifier.md`; `clawish/zksandbox` `verifier/README.md`, `verifier/verifier.mjs`,
`verifier/test-cases.mjs`, `verifier/node-test.mjs`, `verifier/browser-test.mjs`,
`spec/zksandbox.md` §3.3–§3.7; `tasks/feature/F-29-tasks.md` (F-01).

## Goal

Ship `@zksandbox/verifier` as a standalone package/repo: the F-08 `verifier.wasm` plus a
zero-dependency JS wrapper for browsers, Node, edge/workers, wallets, and other Wasm
hosts. Verification only — no prover, no execution, no network.

## Slices

- **F-01a — package + vendored wasm.** Create `package.json` (`@zksandbox/verifier@0.1.0`,
  MIT, ESM, `engines.node >= 20`, no runtime deps, `exports` `.`, `./wasm`, `./node`),
  `verifier.wasm` copied from `clawish/zksandbox` at the pinned commit/hash
  (`3e1f19c3…`), `verifier.mjs`, `index.mjs`, `index.d.ts`, `./node` helper,
  `PROVENANCE.md`/`NOTICE`, README. No build/install-time network or wasm rebuild.
- **F-01b — tests + fixtures.** Vendor the F-08 fixtures and shared cases; Node harness
  proving `OK` plus full `VR-B1`…`VR-B9`/malformed matrix, wrapper input validation and
  allocate/free paths; browser harness with the same wasm; clean `npm pack` install test
  (install tarball in a clean dir and verify fixture OK + tampered reject); dependency/
  bundle scan (no prover imports/symbols).
- **F-01c — CI + docs + publish prep.** CI for tests/pack; deterministic wasm hash check;
  README usage for browser + Node/edge; prepare `.github/workflows/publish.yml` OIDC
  trusted-publishing path (owner GO before first publish); add implementation note with
  evidence.

## Acceptance

- Tarball contains only intended files (wasm, wrapper, types, README/LICENSE/NOTICE).
- `OK` fixture verifies in Node and browser; tampered/malformed cases return the expected
  codes; no prover code/strings in the package; no network access.
- `npm pack` clean install works; wasm hash matches the pinned source; CI green.
- No receipt/proof/image changes. Publish only after owner GO on `main`.
