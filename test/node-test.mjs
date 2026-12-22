#!/usr/bin/env node
// Node harness: real OK + synthetic INTERNAL_FAULT + V-01 fixture, the shared
// VR-B1..B9 matrix, plus malformed/MALFORMED and IO-B8 wasm results.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { instantiateVerifier } from '../verifier.mjs';
import { buildCases, REQUIRED_VR } from '../test-cases.mjs';
import { ROOT, loadFixture } from './fixtures.mjs';

const enc = new TextEncoder();

function imageId(manifestBytes) {
  return crypto.createHash('sha384')
    .update(Buffer.from('zksandbox/image/v1\0'))
    .update(Buffer.from(manifestBytes))
    .digest('hex');
}

function withReceiptForManifest(fixture, manifestBytes) {
  const receiptObj = JSON.parse(Buffer.from(fixture.receipt).toString('utf8'));
  receiptObj.image_id = imageId(manifestBytes);
  return {
    ...fixture,
    manifest: manifestBytes,
    receipt: enc.encode(JSON.stringify(receiptObj)),
  };
}

function extraCases(ok) {
  const out = [];
  const v01 = loadFixture('v01');
  out.push({ name: 'accept real V-01 A=20 receipt/seal', expected: 'OK', inputs: v01 });

  const malformed = withReceiptForManifest(ok, enc.encode('{'));
  out.push({
    name: 'MALFORMED non-canonical manifest',
    expected: 'MALFORMED',
    inputs: malformed,
  });

  const manifestObj = JSON.parse(Buffer.from(ok.manifest).toString('utf8'));
  const vk = Buffer.from(manifestObj.backend.verifying_key, 'hex');
  // Last 7 bytes of a ZKSV blob: pcs mode, pcs profile, pcs_r, pcs_t(u32le).
  // Flip pcs mode Ligerito(0) -> Transparent(1), keeping the key structurally valid.
  vk[vk.length - 7] = 1;
  manifestObj.backend.verifying_key = vk.toString('hex');
  const ioManifest = enc.encode(JSON.stringify(manifestObj));
  out.push({
    name: 'IO-B8 unsupported verifying-key profile',
    expected: 'IO-B8',
    inputs: withReceiptForManifest(ok, ioManifest),
  });
  return out;
}

async function main() {
  const wasm = fs.readFileSync(path.join(ROOT, 'verifier.wasm'));
  const verifier = await instantiateVerifier(new Uint8Array(wasm));
  const ok = loadFixture('ok');
  const fault = loadFixture('internal_fault');
  const cases = [...buildCases(ok, fault), ...extraCases(ok)];
  let failed = 0;
  const seen = new Set();
  for (const c of cases) {
    let r;
    try {
      r = verifier.verify(c.inputs);
    } catch (e) {
      failed++;
      console.log(`FAIL [node] ${c.name}: threw ${e && e.stack || e}`);
      continue;
    }
    seen.add(r.code);
    if (r.code !== c.expected || r.ok !== (c.expected === 'OK')) {
      failed++;
      console.log(`FAIL [node] ${c.name}: expected=${c.expected} got=${r.code} ok=${r.ok} message=${r.message}`);
    } else {
      console.log(`ok   [node] ${c.name} -> ${r.code}`);
    }
  }
  for (const code of REQUIRED_VR) {
    if (!seen.has(code)) {
      failed++;
      console.log(`FAIL [node] VR matrix missing ${code}`);
    }
  }
  for (const code of ['MALFORMED', 'IO-B8']) {
    if (!seen.has(code)) {
      failed++;
      console.log(`FAIL [node] verifier code matrix missing ${code}`);
    }
  }
  const total = cases.length;
  if (failed) {
    console.log(`RESULT [node]: FAIL (${total - failed}/${total})`);
    process.exitCode = 1;
  } else {
    console.log(`RESULT [node]: PASS (${total}/${total}, all VR-B1..B9 + MALFORMED/IO-B8 covered)`);
  }
}

main().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
