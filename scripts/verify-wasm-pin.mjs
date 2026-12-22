#!/usr/bin/env node
// Deterministic pin check for the vendored F-08 verifier.wasm.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
export const EXPECTED_SHA256 = '3e1f19c39e9ac46a062717cf55c58edb242bca53670e86077a32f18b0ebb54a3';
export const EXPECTED_SIZE = 756004;
export const SOURCE_COMMIT = '7ae17d6d98a70d0592ca5c74a65f4112c9307054e28fb711484952d70d827235';

const wasmPath = path.join(ROOT, 'verifier.wasm');
const bytes = fs.readFileSync(wasmPath);
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
const problems = [];
if (sha256 !== EXPECTED_SHA256) problems.push(`sha256 ${sha256} != pinned ${EXPECTED_SHA256}`);
if (bytes.length !== EXPECTED_SIZE) problems.push(`size ${bytes.length} != pinned ${EXPECTED_SIZE}`);
const wasmModule = fs.readFileSync(path.join(ROOT, 'wasm.mjs'), 'utf8');
if (!wasmModule.includes(EXPECTED_SHA256)) problems.push('wasm.mjs does not record the pinned sha256');
const provenance = fs.readFileSync(path.join(ROOT, 'PROVENANCE.md'), 'utf8');
if (!provenance.includes(EXPECTED_SHA256)) problems.push('PROVENANCE.md does not record the pinned sha256');
if (!provenance.includes(SOURCE_COMMIT)) problems.push('PROVENANCE.md does not record the upstream source commit');

if (problems.length) {
  for (const p of problems) console.error(`FAIL [pin] ${p}`);
  console.error('RESULT [pin]: FAIL');
  process.exit(1);
}
console.log(`ok   [pin] verifier.wasm ${bytes.length} bytes sha256=${sha256}`);
console.log('RESULT [pin]: PASS');
