#!/usr/bin/env node

// Validate the machine-readable companion to QA.md. This checks evidence shape only.
// It does not infer a device result from Jest, an Expo export, or an HTTP test.

import { readFile } from 'node:fs/promises';

const usage = 'Usage: node scripts/verify-qa-report.mjs <report.json> [--allow-blocked]';
const args = process.argv.slice(2);
const reportPath = args.find(arg => !arg.startsWith('--'));
const allowBlocked = args.includes('--allow-blocked');

if (!reportPath) {
  console.error(usage);
  process.exit(2);
}

const deviceIds = ['android-emulator', 'android-real', 'iphone'];
const flowIds = [
  'auth-home',
  'lesson-content-types',
  'vocabulary-review',
  'grammar-practice',
  'toeic-practice',
  'submission-recovery',
  'lexicon-vocabulary',
  'rewards-notifications',
  'weakness-tutor',
  'profile-entitlements',
  'auth-errors',
  'conflict-replay',
  'rate-limits',
  'localization-layout',
  'network-lifecycle',
];
const statuses = new Set(['PASS', 'FAIL', 'BLOCKED']);

function fail(message) {
  console.error(`QA REPORT INVALID: ${message}`);
  process.exit(1);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireString(value, field) {
  if (typeof value !== 'string' || !value.trim()) fail(`${field} must be a non-empty string`);
}

function requireUniqueIds(items, field) {
  const ids = items.map(item => item?.id);
  if (ids.some(id => typeof id !== 'string' || !id.trim())) fail(`${field} entries require an id`);
  if (new Set(ids).size !== ids.length) fail(`${field} contains duplicate ids`);
}

let report;
try {
  report = JSON.parse(await readFile(reportPath, 'utf8'));
} catch (error) {
  fail(`cannot read JSON report ${reportPath}: ${error.message}`);
}

if (!isRecord(report)) fail('top-level value must be an object');
if (report.schemaVersion !== 1) fail('schemaVersion must be 1');
requireString(report.recordedAt, 'recordedAt');
if (Number.isNaN(Date.parse(report.recordedAt))) fail('recordedAt must be an ISO date');
for (const field of ['appSha', 'coreSha']) {
  requireString(report[field], field);
  if (!/^[0-9a-f]{7,64}$/i.test(report[field])) fail(`${field} must be a git SHA`);
}

if (!Array.isArray(report.devices) || report.devices.length !== deviceIds.length) {
  fail(`devices must contain exactly ${deviceIds.length} entries`);
}
requireUniqueIds(report.devices, 'devices');
if (JSON.stringify(report.devices.map(device => device.id).sort()) !== JSON.stringify([...deviceIds].sort())) {
  fail(`devices must be exactly ${deviceIds.join(', ')}`);
}
for (const device of report.devices) {
  for (const field of ['platform', 'kind', 'os', 'appVersion']) requireString(device[field], `devices.${device.id}.${field}`);
  if (!['android', 'ios'].includes(device.platform)) fail(`devices.${device.id}.platform must be android or ios`);
}

if (!Array.isArray(report.flows) || report.flows.length !== flowIds.length) {
  fail(`flows must contain exactly ${flowIds.length} entries`);
}
requireUniqueIds(report.flows, 'flows');
if (JSON.stringify(report.flows.map(flow => flow.id).sort()) !== JSON.stringify([...flowIds].sort())) {
  fail(`flows must be exactly ${flowIds.join(', ')}`);
}

let blocked = 0;
let failed = 0;
for (const flow of report.flows) {
  if (!isRecord(flow.results)) fail(`flows.${flow.id}.results must be an object`);
  for (const deviceId of deviceIds) {
    const result = flow.results[deviceId];
    if (!isRecord(result) || !statuses.has(result.status)) {
      fail(`flows.${flow.id}.${deviceId} requires status PASS, FAIL, or BLOCKED`);
    }
    requireString(result.evidence, `flows.${flow.id}.${deviceId}.evidence`);
    if (result.status === 'BLOCKED') blocked += 1;
    if (result.status === 'FAIL') failed += 1;
  }
}

if ((blocked || failed) && !allowBlocked) {
  console.error(`QA REPORT INCOMPLETE: ${failed} FAIL, ${blocked} BLOCKED. ` +
    'Resolve every cell or rerun with --allow-blocked for a draft report.');
  process.exit(2);
}

console.log(JSON.stringify({
  check: 'mobile-qa-report',
  schemaVersion: report.schemaVersion,
  appSha: report.appSha,
  coreSha: report.coreSha,
  devices: report.devices.length,
  flows: report.flows.length,
  failed,
  blocked,
  complete: failed === 0 && blocked === 0,
}, null, 2));
