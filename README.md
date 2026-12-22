# @zksandbox/verifier

Standalone, lightweight verifier for **zksandbox** receipts. It verifies a receipt and its
seal (proof) against the image manifest, artifact, attested output and bound input region —
**without re-executing the program**.

- Self-contained WebAssembly verifier + zero-dependency ESM wrapper
- Runs in browsers, Node.js, edge/worker runtimes, wallets, and other Wasm hosts
- No prover code, no network calls, no execution of the original script

Status: **spec-first / implementation open** (F-29b). See the contract in
[`spec/verifier.md`](spec/verifier.md) and the implementation brief in
[`tasks/feature/F-29b-verifier-package.md`](tasks/feature/F-29b-verifier-package.md).
