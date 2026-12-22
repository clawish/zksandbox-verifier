import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const FIXTURES = path.join(ROOT, 'fixtures');

export function loadFixture(name, root = FIXTURES) {
  const dir = path.join(root, name);
  const read = (file) => new Uint8Array(fs.readFileSync(path.join(dir, file)));
  return {
    manifest: read('manifest.json'),
    receipt: read('receipt.json'),
    artifact: read('artifact.bin'),
    output: read('output.bin'),
    region: read('region.bin'),
  };
}
