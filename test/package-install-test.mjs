#!/usr/bin/env node
// Clean npm pack + install smoke: tarball contents, package metadata, no
// prover/network code, installed neutral/node/wasm exports, OK accept and tamper reject.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ROOT, FIXTURES } from './fixtures.mjs';

const EXPECTED_TAR_FILES = [
  'package/LICENSE',
  'package/NOTICE',
  'package/PROVENANCE.md',
  'package/README.md',
  'package/index.d.ts',
  'package/index.mjs',
  'package/node.d.ts',
  'package/node.mjs',
  'package/package.json',
  'package/verifier.mjs',
  'package/verifier.wasm',
  'package/wasm.d.mts',
  'package/wasm.mjs',
];

const SMOKE_SOURCE = `import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { instantiateVerifier, VERIFY_CODES, REQUIRED_VR_CODES, Verifier } from '@zksandbox/verifier';
import { loadBundledVerifier } from '@zksandbox/verifier/node';
import wasmUrl, { VERIFIER_WASM_URL, verifierWasmUrl, VERIFIER_WASM_SHA256 } from '@zksandbox/verifier/wasm';

const fixturesRoot = process.argv[2];
function loadFixture(name) {
  const dir = path.join(fixturesRoot, name);
  const read = (f) => new Uint8Array(fs.readFileSync(path.join(dir, f)));
  return {
    manifest: read('manifest.json'),
    receipt: read('receipt.json'),
    artifact: read('artifact.bin'),
    output: read('output.bin'),
    region: read('region.bin'),
  };
}
assert.equal(wasmUrl.href, VERIFIER_WASM_URL.href);
assert.equal(verifierWasmUrl.href, VERIFIER_WASM_URL.href);
assert.match(wasmUrl.href, /verifier\\.wasm$/);
const wasmBytes = fs.readFileSync(wasmUrl);
const actualSha = crypto.createHash('sha256').update(wasmBytes).digest('hex');
assert.equal(actualSha, VERIFIER_WASM_SHA256);
assert.equal(Array.isArray(VERIFY_CODES), true);
assert.equal(Array.isArray(REQUIRED_VR_CODES), true);

const ok = loadFixture('ok');
const v1 = await loadBundledVerifier();
assert.ok(v1 instanceof Verifier);
const rOk = v1.verify(ok);
assert.deepEqual(rOk, { ok: true, code: 'OK', rawCode: 0, message: 'seal verified' });
const v2 = await instantiateVerifier(new Uint8Array(wasmBytes));
assert.equal(v2.verify(ok).code, 'OK');
const v01 = loadFixture('v01');
assert.equal(v1.verify(v01).code, 'OK');

const bad = { ...ok, output: new Uint8Array([...ok.output, 33]) };
const rb = v1.verify(bad);
assert.equal(rb.ok, false);
assert.equal(rb.code, 'VR-B6');
console.log(JSON.stringify({ smoke: 'PASS', code: rOk.code, tampered: rb.code, wasm_sha256: actualSha, wasm_bytes: wasmBytes.length }));
`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zksandbox-verifier-pkg-'));
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@zksandbox/verifier');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.engines?.node, '>=20');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.publishConfig?.access, 'public');

  const packDir = path.join(tmp, 'pack');
  fs.mkdirSync(packDir);
  execFileSync('npm', ['pack', '--pack-destination', packDir], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  const tgzs = fs.readdirSync(packDir).filter((f) => f.endsWith('.tgz'));
  assert.equal(tgzs.length, 1, `expected one tarball, got ${tgzs.join(', ')}`);
  const tgz = path.join(packDir, tgzs[0]);

  const listing = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' })
    .split('\n').filter(Boolean).sort();
  assert.deepEqual(listing, EXPECTED_TAR_FILES);

  const clean = path.join(tmp, 'clean');
  fs.mkdirSync(clean);
  fs.writeFileSync(path.join(clean, 'package.json'), JSON.stringify({
    name: 'verifier-package-smoke', private: true, type: 'module',
  }, null, 2));
  execFileSync('npm', ['install', '--offline', '--no-audit', '--no-fund', tgz], {
    cwd: clean,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });

  const installed = path.join(clean, 'node_modules', '@zksandbox', 'verifier');
  for (const rel of ['index.mjs', 'verifier.mjs', 'wasm.mjs', 'index.d.ts', 'node.d.ts', 'node.mjs', 'verifier.wasm']) {
    assert.ok(fs.existsSync(path.join(installed, rel)), `installed missing ${rel}`);
  }
  const neutralFiles = ['index.mjs', 'verifier.mjs', 'wasm.mjs'];
  const forbidden = ['zks-prover', 'zks-sdk', 'prove_instance', 'prove_execution', 'prove_detailed', 'ProverError', 'TraceHook', 'keygen_from_elf'];
  for (const rel of neutralFiles) {
    const text = fs.readFileSync(path.join(installed, rel), 'utf8');
    assert.equal(/from\s+['"]node:/.test(text), false, `${rel} imports a node builtin`);
    assert.equal(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(text), false, `${rel} makes a network call`);
    for (const needle of forbidden) {
      assert.equal(text.includes(needle), false, `${rel} contains forbidden marker ${needle}`);
    }
  }
  const nodeText = fs.readFileSync(path.join(installed, 'node.mjs'), 'utf8');
  for (const needle of forbidden) {
    assert.equal(nodeText.includes(needle), false, `node.mjs contains forbidden marker ${needle}`);
  }

  const smokePath = path.join(clean, 'smoke.mjs');
  fs.writeFileSync(smokePath, SMOKE_SOURCE);
  const out = execFileSync(process.execPath, [smokePath, FIXTURES], {
    cwd: clean,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const result = JSON.parse(out.split('\n').pop());
  assert.equal(result.smoke, 'PASS');
  assert.equal(result.code, 'OK');
  assert.equal(result.tampered, 'VR-B6');
  assert.equal(result.wasm_sha256, '3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3');
  const tgzSha = crypto.createHash('sha256').update(fs.readFileSync(tgz)).digest('hex');
  console.log(`ok   [package] tarball ${tgzs[0]} ${fs.statSync(tgz).size} bytes sha256=${tgzSha} files=${listing.length}`);
  console.log(`ok   [package] clean install: OK accept, tampered reject ${result.tampered}, wasm pin ${result.wasm_sha256.slice(0, 12)}…`);
  console.log('RESULT [package]: PASS');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
