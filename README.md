# @zksandbox/verifier

Standalone, lightweight verifier for **zksandbox** ([main repository](https://github.com/clawish/zksandbox)) receipts. It checks a receipt and its
seal (proof) against the image manifest, artifact, attested output, and bound input region
**without re-executing the program**.

- Self-contained WebAssembly verifier + zero-dependency ESM wrapper
- Runs in browsers, Node.js, edge/worker runtimes, wallets, and other Wasm hosts
- No prover code, no network calls, no execution of the original script
- Package: `@zksandbox/verifier`, MIT, ESM, Node.js >= 20, no runtime dependencies

Normative contract: [`spec/verifier.md`](spec/verifier.md). Implementation task:
[`tasks/feature/F-01-verifier-package.md`](tasks/feature/F-01-verifier-package.md).
Release status: **published on npm as `@zksandbox/verifier`**.

## Install

```sh
npm install @zksandbox/verifier
```

The package ships the pinned `verifier.wasm` (`sha256
3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3`, 756,004 bytes;
see [`PROVENANCE.md`](PROVENANCE.md)). It is never rebuilt at install time and makes no
runtime network requests.

## Inputs

`verify({ manifest, receipt, artifact, output, region })` takes exactly these five
byte buffers (each a `Uint8Array`, `ArrayBuffer`, or `ArrayBufferView`/typed array):

| buffer | content |
|---|---|
| `manifest` | canonical zksandbox image manifest JSON bytes (supplies the trusted `verifying_key` and profile pins) |
| `receipt` | canonical receipt v2 JSON bytes, `seal` as lowercase hex `ZKSP` proof |
| `artifact` | artifact bytes (`ZKSBART`) bound by `artifact_hash`/region |
| `output` | minimal attested output envelope (`u64be(outbound_len) || outbound_bytes || result_bytes`) |
| `region` | bound input region (`artifact`, input, seed, limits) |

All five are required. Missing or malformed byte content returns a non-`OK` result and never
throws for malformed bytes; a non-byte argument throws `TypeError`. Verification does not
mutate caller buffers.

## API

### Neutral entry — `@zksandbox/verifier`

```js
import { instantiateVerifier, VERIFY_CODES, REQUIRED_VR_CODES, Verifier } from '@zksandbox/verifier';

const verifier = await instantiateVerifier(wasmBytes); // bytes, WebAssembly.Module, or Response
const result = verifier.verify({ manifest, receipt, artifact, output, region });
// { ok: boolean, code: string, rawCode: number, message: string }
if (!result.ok) console.error(result.code, result.message);
```

- `VERIFY_CODES`: frozen `['OK','VR-B1','VR-B2','VR-B3','VR-B4','VR-B5','VR-B6','VR-B7','VR-B8','MALFORMED','IO-B8']`
- `REQUIRED_VR_CODES`: frozen `['VR-B1',…,'VR-B8']` (the wasm also produces `VR-B9` from its message; the matrix covers it)
- `Verifier(instance)` wraps a `WebAssembly.Instance`; `verify(inputs)` returns
  `{ ok, code, rawCode, message }`, where `ok === (code === 'OK')`, `code` is the first
  NUL-delimited token from the wasm result text (fallback `VERIFY_CODES[rawCode] || 'MALFORMED'`),
  and `message` is the remainder. Each call allocates/frees the five buffers in wasm memory
  (including error paths) and re-reads `memory.buffer` after possible growth.
- `instantiateVerifier(source)` accepts a `WebAssembly.Module`, wasm bytes
  (`ArrayBuffer`/typed array), or a fetch `Response` (streaming instantiation with a safe
  byte fallback). Anything else throws `TypeError`; missing required wasm exports throw.

### Bundled wasm URL — `@zksandbox/verifier/wasm`

```js
import verifierWasmUrl, { VERIFIER_WASM_URL, VERIFIER_WASM_SHA256 } from '@zksandbox/verifier/wasm';
```

Exports the URL of the bundled `verifier.wasm` (bundler- and `fetch`-friendly) and its
pinned sha256. No filesystem module is imported by the neutral entry.

### Node helper — `@zksandbox/verifier/node`

```js
import { loadBundledVerifier } from '@zksandbox/verifier/node';

const verifier = await loadBundledVerifier(); // reads the bundled verifier.wasm
const result = verifier.verify({ manifest, receipt, artifact, output, region });
```

This optional Node-only entry uses `node:fs`; browsers should use the neutral entry or the
wasm URL instead.

## Browser example

```js
import { instantiateVerifier } from '@zksandbox/verifier';
import verifierWasmUrl from '@zksandbox/verifier/wasm';

const verifier = await instantiateVerifier(await fetch(verifierWasmUrl));
const result = verifier.verify({ manifest, receipt, artifact, output, region });
```

## Node example

```js
import fs from 'node:fs';
import { loadBundledVerifier } from '@zksandbox/verifier/node';

const verifier = await loadBundledVerifier();
const read = (p) => new Uint8Array(fs.readFileSync(p));
const result = verifier.verify({
  manifest: read('manifest.json'),
  receipt: read('receipt.json'),
  artifact: read('artifact.bin'),
  output: read('output.bin'),
  region: read('region.bin'),
});
if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
```

## Result codes and semantics

The wrapper returns the shipped wasm verdict unchanged. It verifies receipt v2
(`ligerito` / `provable-120` / `sha384`) and covers:

- `OK` — valid receipt/seal (`ok: true`);
- `VR-B1`…`VR-B9` — malformed/wrong-key/tampered seal; artifact/hash/field mismatch;
  untrusted `image_id`; unsupported receipt version; malformed outbound data; output hash
  mismatch; unknown status or status/outcome disagreement; limit disagreement; malformed
  attested output;
- `MALFORMED` / `IO-B8` — malformed manifest/profile failures reported by the wasm.

A verifier `Verifier` instance is not required to be reentrant across concurrent
`verify()` calls; create one instance per worker if needed. Verification checks integrity,
not confidentiality, and has no private mode. Host-reported cost/count fields are not
trusted; no prover or original script is needed.

## Development and tests

From this repository:

```sh
npm test
```

This runs the pinned-wasm sha256/size check, the wasm bundle scan (imports=0, minimal
exports, no prover markers), wrapper validation/allocation tests, the Node matrix over the
checked-in `ok`, `internal_fault`, and `v01` fixtures plus `VR-B1`…`VR-B9`, `MALFORMED`,
and `IO-B8`, a clean `npm pack` + install smoke (OK accept and tampered reject, tarball
contents check), and the same wasm/wrapper/cases in headless Chrome.

Useful individual commands: `npm run verify-pin`, `npm run scan`, `npm run test:node`,
`npm run test:wrapper`, `npm run test:package`, `npm run test:browser`.

CI runs tests/pack and the deterministic wasm pin check. Publishing is automated only on
`main` by `.github/workflows/publish.yml` using npm **OIDC Trusted Publishing**
(`id-token: write`, `--provenance --access public`) and skips an already-published
version. No publish happens from `develop` or pull requests.

## License

MIT. Upstream zksandbox provenance and attribution are recorded in [`NOTICE`](NOTICE) and
[`PROVENANCE.md`](PROVENANCE.md).
