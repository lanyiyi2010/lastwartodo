#!/usr/bin/env node
/**
 * Generate the salted SHA-256 hash for VITE_ACCESS_PASSCODE_HASH / GitHub Secret ACCESS_PASSCODE_HASH.
 *
 * Usage:
 *   node scripts/hash-passcode.mjs "your-passcode"
 */

import { createHash } from 'node:crypto';

const SALT = 'workspace-gate-v1:';
const passcode = process.argv[2];

if (!passcode) {
  console.error('Usage: node scripts/hash-passcode.mjs "<your-passcode>"');
  process.exit(1);
}

const hash = createHash('sha256')
  .update(`${SALT}${passcode}`, 'utf8')
  .digest('hex');

console.log(hash);
