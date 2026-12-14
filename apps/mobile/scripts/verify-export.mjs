// Inspect a local Expo/Metro production export. This does not build, install or start a native app.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { join, relative, isAbsolute, sep } from 'node:path';

const [platform, directory] = process.argv.slice(2);
assert.ok(['android', 'ios'].includes(platform) && directory,
  'Usage: node scripts/verify-export.mjs <android|ios> <expo-export-directory>');
const root = realpathSync(directory);

function read(name) {
  const file = realpathSync(join(root, name));
  const local = relative(root, file);
  assert.ok(local && !isAbsolute(local) && local.split(sep)[0] !== '..', 'File outside export');
  const data = readFileSync(file);
  assert.ok(data.length, 'Empty file: ' + name);
  return data;
}

const metadata = JSON.parse(read('metadata.json').toString('utf8'));
assert.equal(metadata.bundler, 'metro', 'Expected a Metro export');
const entry = metadata.fileMetadata?.[platform];
assert.ok(entry?.bundle?.endsWith('.hbc'), 'Missing Hermes bundle for ' + platform);
assert.ok(entry.bundle.startsWith('_expo/static/js/' + platform + '/'), 'Bundle platform mismatch');
const hbc = read(entry.bundle);

// Hermes stores a little-endian magic, bytecode version, source hash, and total byte count.
// Compare against its embedded SHA-1 footer. Neither this nor Metro's MD5 asset IDs are signatures.
assert.ok(hbc.length >= 56, 'Truncated Hermes header');
assert.equal(hbc.readBigUInt64LE(0), 0x1f1903c103bc1fc6n, 'Invalid Hermes magic');
assert.equal(hbc.readUInt32LE(32), hbc.length, 'Truncated Hermes bytecode');
assert.ok(createHash('sha1').update(hbc.subarray(0, -20)).digest().equals(hbc.subarray(-20)),
  'Corrupt Hermes bytecode');

assert.ok(Array.isArray(entry.assets) && entry.assets.length, 'No mobile assets listed');
const assets = new Set(entry.assets.map(asset => asset.path));
let assetBytes = 0;
for (const path of assets) {
  assert.match(path, /^assets\/[0-9a-f]{32}$/, 'Expected a Metro content-addressed asset');
  const bytes = read(path);
  assert.equal('assets/' + createHash('md5').update(bytes).digest('hex'), path, 'Corrupt asset: ' + path);
  assetBytes += bytes.length;
}

console.log(JSON.stringify({
  check: 'expo-export-integrity', platform, bytecodeVersion: hbc.readUInt32LE(8),
  bundleBytes: hbc.length, bundleSha256: createHash('sha256').update(hbc).digest('hex'),
  assetReferences: entry.assets.length, uniqueAssets: assets.size, assetBytes,
}, null, 2));
