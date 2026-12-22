#!/usr/bin/env node
// Wrapper contract tests: constants, source forms, input validation, byte types,
// immutability, result parsing, and allocate/free paths.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  VERIFY_CODES, REQUIRED_VR_CODES, Verifier, instantiateVerifier,
} from '../index.mjs';
import { loadFixture, ROOT } from './fixtures.mjs';

const WASM_BYTES = new Uint8Array(fs.readFileSync(path.join(ROOT, 'verifier.wasm')));
const OK = loadFixture('ok');

function cloneOk(overrides = {}) {
  const out = {};
  for (const [k, v] of Object.entries({ ...OK, ...overrides })) out[k] = v;
  return out;
}

function fakeVerifier({ verifyImpl, resultPtr = 0, resultLen = 0, memoryGetter } = {}) {
  const frees = [];
  let next = 32;
  let buffer = new ArrayBuffer(4096);
  const mem = memoryGetter || { get buffer() { return buffer; } };
  const text = new TextEncoder();
  let fixedPtr = resultPtr;
  let fixedLen = resultLen;
  const exp = {
    memory: mem,
    zks_alloc(len) {
      if (len > 512) throw new Error('fake alloc too large');
      const p = next;
      next += Math.max(8, len + 1);
      return p;
    },
    zks_free(ptr, len) { frees.push([ptr, len]); },
    zks_verify(...args) {
      if (verifyImpl) return verifyImpl(args, (msg) => {
        buffer = new ArrayBuffer(8192);
        const bytes = text.encode(msg);
        fixedPtr = 700;
        fixedLen = bytes.length;
        new Uint8Array(buffer).set(bytes, fixedPtr);
        return buffer;
      });
      return 0;
    },
    zks_result_ptr() { return fixedPtr; },
    zks_result_len() { return fixedLen; },
  };
  return { instance: { exports: exp }, frees };
}

async function main() {
  assert.equal(Object.isFrozen(VERIFY_CODES), true);
  assert.equal(Object.isFrozen(REQUIRED_VR_CODES), true);
  assert.deepEqual([...VERIFY_CODES], [
    'OK', 'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8', 'MALFORMED', 'IO-B8',
  ]);
  assert.deepEqual([...REQUIRED_VR_CODES], [
    'VR-B1', 'VR-B2', 'VR-B3', 'VR-B4', 'VR-B5', 'VR-B6', 'VR-B7', 'VR-B8',
  ]);

  // instantiateVerifier accepted source forms.
  const module = await WebAssembly.compile(WASM_BYTES);
  for (const [name, source] of [
    ['Uint8Array', WASM_BYTES],
    ['ArrayBuffer', WASM_BYTES.buffer.slice(WASM_BYTES.byteOffset, WASM_BYTES.byteOffset + WASM_BYTES.byteLength)],
    ['WebAssembly.Module', module],
    ['Response', new Response(WASM_BYTES, { headers: { 'content-type': 'application/wasm' } })],
  ]) {
    const v = await instantiateVerifier(source);
    assert.ok(v instanceof Verifier, `${name} must return a Verifier`);
    const r = v.verify(OK);
    assert.equal(r.code, 'OK', `${name}: ${r.code} ${r.message}`);
    assert.equal(r.ok, true);
  }

  // Rejected source forms are TypeError.
  const { instance: realInstance } = await WebAssembly.instantiate(WASM_BYTES, {});
  for (const bad of [null, undefined, 'wasm', 42, {}, [], realInstance]) {
    await assert.rejects(() => instantiateVerifier(bad), TypeError);
  }

  // Constructor validates required exports.
  assert.throws(() => new Verifier({}), /WebAssembly\.Instance|exports/);
  for (const missing of ['memory', 'zks_alloc', 'zks_free', 'zks_verify', 'zks_result_ptr', 'zks_result_len']) {
    const fake = fakeVerifier();
    delete fake.instance.exports[missing];
    assert.throws(() => new Verifier(fake.instance), new RegExp(`missing export ${missing}`));
  }

  const verifier = await instantiateVerifier(WASM_BYTES);
  const okResult = verifier.verify(OK);
  assert.deepEqual(okResult, { ok: true, code: 'OK', rawCode: 0, message: 'seal verified' });

  // Tampered output is VR-B6 with ok=false and nonempty message.
  const badOutput = cloneOk({ output: new Uint8Array([...OK.output, 33]) });
  const badResult = verifier.verify(badOutput);
  assert.equal(badResult.ok, false);
  assert.equal(badResult.code, 'VR-B6');
  assert.equal(badResult.rawCode, 6);
  assert.ok(badResult.message.length > 0);

  // Missing/invalid inputs never throw for absent fields; wrong types throw TypeError.
  for (const badInputs of [null, undefined, 42, 'x']) {
    const r = verifier.verify(badInputs);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'MALFORMED');
  }
  for (const key of ['manifest', 'receipt', 'artifact', 'output', 'region']) {
    const missing = cloneOk();
    delete missing[key];
    const r = verifier.verify(missing);
    assert.equal(r.ok, false, `missing ${key}`);
    assert.equal(r.code, 'MALFORMED', `missing ${key}`);
    const wrong = cloneOk({ [key]: 'not-bytes' });
    assert.throws(() => verifier.verify(wrong), TypeError, `wrong type ${key}`);
    const wrongObj = cloneOk({ [key]: { length: 1 } });
    assert.throws(() => verifier.verify(wrongObj), TypeError, `wrong object ${key}`);
  }
  // Malformed byte content returns non-OK and never throws.
  for (const [name, inputs] of [
    ['empty manifest', { ...OK, manifest: new Uint8Array() }],
    ['empty receipt', { ...OK, receipt: new Uint8Array() }],
    ['empty artifact', { ...OK, artifact: new Uint8Array() }],
    ['empty output', { ...OK, output: new Uint8Array() }],
    ['empty region', { ...OK, region: new Uint8Array() }],
    ['garbage receipt', { ...OK, receipt: new TextEncoder().encode('not json') }],
  ]) {
    const r = verifier.verify(inputs);
    assert.equal(r.ok, false, name);
    assert.equal(typeof r.code, 'string', name);
    assert.equal(typeof r.rawCode, 'number', name);
    assert.equal(typeof r.message, 'string', name);
  }

  // Accepted byte container variants + no mutation + DataView byteOffset honored.
  const snapshots = {};
  for (const key of ['manifest', 'receipt', 'artifact', 'output', 'region']) {
    snapshots[key] = Buffer.from(OK[key]).toString('hex');
  }
  const bytes = (b) => new Uint8Array(b);
  const toArrayBuffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const toDataView = (b) => {
    const padded = new Uint8Array(b.length + 11);
    padded.set(b, 5);
    return new DataView(padded.buffer, 5, b.length);
  };
  const toClamped = (b) => new Uint8ClampedArray(b);
  const toNodeBuffer = (b) => Buffer.from(b);
  for (const [name, convert] of [
    ['Uint8Array', bytes],
    ['ArrayBuffer', toArrayBuffer],
    ['DataView', toDataView],
    ['Uint8ClampedArray', toClamped],
    ['Buffer', toNodeBuffer],
  ]) {
    const inputs = {};
    for (const key of Object.keys(OK)) inputs[key] = convert(OK[key]);
    const r = verifier.verify(inputs);
    assert.equal(r.code, 'OK', `${name}: ${r.code} ${r.message}`);
  }
  for (const key of Object.keys(snapshots)) {
    assert.equal(Buffer.from(OK[key]).toString('hex'), snapshots[key], `input ${key} mutated`);
  }

  // Fake wasm: re-read result memory after growth, and free all five allocations.
  const growth = fakeVerifier({
    verifyImpl(_args, publish) { publish('OK\0grown result'); return 0; },
  });
  const gv = new Verifier(growth.instance);
  const gr = gv.verify({
    manifest: new Uint8Array(2), receipt: new Uint8Array(3), artifact: new Uint8Array(4),
    output: new Uint8Array(5), region: new Uint8Array(6),
  });
  assert.deepEqual(gr, { ok: true, code: 'OK', rawCode: 0, message: 'grown result' });
  assert.equal(growth.frees.length, 5);
  assert.deepEqual(growth.frees.map(([, len]) => len), [2, 3, 4, 5, 6]);

  // Error path still frees every allocated input buffer.
  const thrown = fakeVerifier({ verifyImpl() { throw new Error('boom'); } });
  const tv = new Verifier(thrown.instance);
  assert.throws(() => tv.verify({
    manifest: new Uint8Array(1), receipt: new Uint8Array(2), artifact: new Uint8Array(3),
    output: new Uint8Array(4), region: new Uint8Array(5),
  }), /boom/);
  assert.equal(thrown.frees.length, 5);

  // Fallback rawCode mapping when result text has no NUL token.
  const expectFallback = (rawCode, expected) => {
    const f = fakeVerifier({ verifyImpl() { return rawCode; } });
    const r = new Verifier(f.instance).verify({
      manifest: new Uint8Array(1), receipt: new Uint8Array(1), artifact: new Uint8Array(1),
      output: new Uint8Array(1), region: new Uint8Array(1),
    });
    assert.equal(r.code, expected, `rawCode ${rawCode}`);
    assert.equal(r.ok, false);
  };
  expectFallback(2, 'VR-B2');
  expectFallback(9, 'MALFORMED'); // VERIFY_CODES[9] || 'MALFORMED'
  expectFallback(10, 'IO-B8');
  expectFallback(11, 'MALFORMED');

  // NUL-delimited message parsing preserves VR-B9 token even though VERIFY_CODES[9] fallback differs.
  const msg = fakeVerifier({
    resultPtr: 900,
    resultLen: 0,
    verifyImpl(_args, publish) { publish('VR-B9\0bad envelope'); return 9; },
  });
  const m = new Verifier(msg.instance).verify({
    manifest: new Uint8Array(1), receipt: new Uint8Array(1), artifact: new Uint8Array(1),
    output: new Uint8Array(1), region: new Uint8Array(1),
  });
  assert.deepEqual(m, { ok: false, code: 'VR-B9', rawCode: 9, message: 'bad envelope' });

  console.log('RESULT [wrapper]: PASS');
}

let m;
main().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
