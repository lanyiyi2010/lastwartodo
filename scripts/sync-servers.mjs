#!/usr/bin/env node
/**
 * Local Last War: Survival Server Intelligence Sync Script
 *
 * Reads requested server IDs from:
 *   - Secret GitHub Gist (`lastwar-server-exchange.json`) via GitHub REST API (default), OR
 *   - A local JSON file (`--input <path>`)
 *
 * Fetches upstream server creation/season metadata from `https://cpt-hedge.com/servers`
 * (without browser CORS limits), filters strictly to requested server IDs, and writes the
 * populated exchange document back to the Secret Gist (or `--output <path>`).
 *
 * Zero external dependencies (requires Node.js 18+).
 */

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXCHANGE_FILENAME = 'lastwar-server-exchange.json';
export const EXCHANGE_SCHEMA_VERSION = 1;
export const CPT_HEDGE_SERVERS_URL = 'https://cpt-hedge.com/servers';
const CPT_HEDGE_ORIGIN = 'https://cpt-hedge.com';
const GIST_API_BASE = 'https://api.github.com/gists';
const MAX_CHUNKS_TO_SCAN = 16;

function isPlainRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseServerId(raw) {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > 99999) return undefined;
    return raw;
  }
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^state\s*#?/i, '').replace(/^#/, '');
  if (!/^\d{1,5}$/.test(cleaned)) return undefined;
  const num = Number.parseInt(cleaned, 10);
  return num >= 1 && num <= 99999 ? num : undefined;
}

export function expandServerExpression(expr) {
  const ids = new Set();
  const tokens = String(expr)
    .split(/[,，、;；\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const rangeMatch = /^(.+?)\s*(?:-+|–|—|~|\.\.)\s*(.+)$/.exec(token);
    if (rangeMatch) {
      const a = parseServerId(rangeMatch[1]);
      const b = parseServerId(rangeMatch[2]);
      if (a !== undefined && b !== undefined) {
        const start = Math.min(a, b);
        const end = Math.min(Math.max(a, b), start + 199);
        for (let id = start; id <= end; id += 1) ids.add(id);
      }
      continue;
    }
    const single = parseServerId(token);
    if (single !== undefined) ids.add(single);
  }
  return [...ids].sort((a, b) => a - b);
}

export function normalizeTimestamp(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = Math.abs(raw) < 100_000_000_000 ? raw * 1000 : raw;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2020 || d.getUTCFullYear() > 2100) {
      return null;
    }
    return d.toISOString();
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    // Interpret YYYY-MM-DD as 00:00 Server Time (UTC-2) = 02:00 UTC
    const [y, m, day] = trimmed.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, day, 2, 0, 0)).toISOString();
  }
  if (/^\d{10,13}$/.test(trimmed)) {
    return normalizeTimestamp(Number(trimmed));
  }
  const parsed = new Date(trimmed);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() < 2020 ||
    parsed.getUTCFullYear() > 2100
  ) {
    return null;
  }
  return parsed.toISOString();
}

function extractSeasonStarts(obj) {
  const bySeason = new Map();
  const register = (key, val) => {
    let seasonNum = null;
    if (typeof key === 'number' && Number.isInteger(key) && key >= 1 && key <= 20) {
      seasonNum = key;
    } else if (typeof key === 'string') {
      const m = /^(?:s|season)?[_\s-]?(\d{1,2})(?:[_\s-]?(?:start|at|date|timestamp))?$/i.exec(
        key.trim(),
      );
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n >= 1 && n <= 20) seasonNum = n;
      }
    }
    if (seasonNum === null) return;
    const iso = normalizeTimestamp(val);
    if (iso) bySeason.set(seasonNum, iso);
  };

  const list = obj.seasonStarts ?? obj.seasons;
  if (Array.isArray(list)) {
    for (const item of list) {
      if (isPlainRecord(item)) {
        register(
          item.season ?? item.number ?? item.id ?? item.name,
          item.startAt ?? item.start ?? item.startDate ?? item.date ?? item.timestamp,
        );
      }
    }
  } else if (isPlainRecord(list)) {
    for (const [k, v] of Object.entries(list)) register(k, v);
  }

  for (const [k, v] of Object.entries(obj)) {
    if (/^(?:s|season)\d{1,2}(?:Start|StartAt|Date|At)?$/i.test(k)) {
      register(k, v);
    }
  }

  if (bySeason.size === 0) return undefined;
  return [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, startAt]) => ({ season, startAt }));
}

function tryParseServerObject(raw, fallbackId) {
  if (!isPlainRecord(raw)) return null;
  const rawId =
    raw.serverId ??
    raw.server ??
    raw.server_id ??
    raw.state ??
    raw.number ??
    raw.id ??
    fallbackId;
  const serverId = parseServerId(rawId);
  if (serverId === undefined) return null;

  const rawCreated =
    raw.createdAt ??
    raw.created_at ??
    raw.creationDate ??
    raw.creation_date ??
    raw.createdGameDay ??
    raw.created ??
    raw.startDate ??
    raw.start_date ??
    raw.openDate ??
    raw.launchDate ??
    raw.ageStart;
  const createdAt = normalizeTimestamp(rawCreated);
  if (!createdAt) return null;

  const seasonStarts = extractSeasonStarts(raw);
  return {
    serverId,
    createdAt,
    ...(seasonStarts ? { seasonStarts } : {}),
  };
}

function collectServersFromUnknown(node, out, depth = 0) {
  if (depth > 10 || node === null || node === undefined) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      const parsed = tryParseServerObject(item);
      if (parsed) {
        out.set(parsed.serverId, parsed);
      } else if (typeof item === 'object' && item !== null) {
        collectServersFromUnknown(item, out, depth + 1);
      }
    }
    return;
  }
  if (isPlainRecord(node)) {
    const parsed = tryParseServerObject(node);
    if (parsed) {
      out.set(parsed.serverId, parsed);
      return;
    }
    for (const [key, val] of Object.entries(node)) {
      const keyId = parseServerId(key);
      if (keyId !== undefined && isPlainRecord(val)) {
        const keyed = tryParseServerObject(val, keyId);
        if (keyed) {
          out.set(keyed.serverId, keyed);
          continue;
        }
      }
      if (typeof val === 'object' && val !== null) {
        collectServersFromUnknown(val, out, depth + 1);
      }
    }
  }
}

function extractBalancedSlice(source, startIndex) {
  const openChar = source[startIndex];
  const closeChar = openChar === '[' ? ']' : openChar === '{' ? '}' : null;
  if (!closeChar) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return source.slice(startIndex, i + 1);
    }
  }
  return null;
}

function scanRscChunk(chunk, out) {
  const markerRegex = /"servers"\s*:\s*\[|\{"(?:server|serverId|id)"\s*:/g;
  let match;
  while ((match = markerRegex.exec(chunk)) !== null) {
    const start = chunk[match.index] === '{' ? match.index : chunk.indexOf('[', match.index);
    if (start === -1) continue;
    const slice = extractBalancedSlice(chunk, start);
    if (!slice) continue;
    try {
      collectServersFromUnknown(JSON.parse(slice), out);
    } catch {
      // Ignore non-JSON fragments
    }
  }
}

export function parseUpstreamServerPayload(text) {
  const out = new Map();
  const trimmed = text.trim();

  // 1. Pure JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      collectServersFromUnknown(JSON.parse(trimmed), out);
      if (out.size > 0) return out;
    } catch {
      // Continue
    }
  }

  // 2. __NEXT_DATA__
  const nextDataMatch = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(text);
  if (nextDataMatch) {
    try {
      collectServersFromUnknown(JSON.parse(nextDataMatch[1]), out);
    } catch {
      // Ignore
    }
  }

  // 3. Next.js App Router RSC push chunks
  const rscRegex = /self\.__next_f\.push\(\[\s*\d+\s*,\s*("(?:[^"\\]|\\.)*")\s*\]\)/g;
  let rscMatch;
  while ((rscMatch = rscRegex.exec(text)) !== null) {
    try {
      const decoded = JSON.parse(rscMatch[1]);
      if (typeof decoded === 'string') {
        scanRscChunk(decoded, out);
      }
    } catch {
      // Ignore
    }
  }

  // 4. Embedded JSON.parse(...)
  const jsonParseRegex = /JSON\.parse\((['"])((?:\\.|(?!\1)[^\\])*)\1\)/g;
  let jpMatch;
  while ((jpMatch = jsonParseRegex.exec(text)) !== null) {
    const quote = jpMatch[1];
    const body = jpMatch[2];
    try {
      const unescaped =
        quote === '"'
          ? JSON.parse(`"${body}"`)
          : body.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      collectServersFromUnknown(JSON.parse(unescaped), out);
    } catch {
      // Ignore
    }
  }

  // 5. Inline JS/JSON object heuristic fallback
  if (out.size === 0) {
    const objRegex =
      /\{[^{}]{0,260}?(?:"?(?:server|serverId|server_id|id|state|number)"?\s*:\s*"?(?:State#)?(\d{1,5})"?)[^{}]{0,260}?(?:"?(?:createdAt|created_at|creationDate|created|startDate|start_date|openDate|launchDate)"?\s*:\s*(?:"([^"]+)"|(\d{10,13})))[^{}]{0,260}?\}/g;
    let objMatch;
    while ((objMatch = objRegex.exec(text)) !== null) {
      const serverId = parseServerId(objMatch[1]);
      const createdAt = normalizeTimestamp(objMatch[2] ?? objMatch[3]);
      if (serverId !== undefined && createdAt) {
        out.set(serverId, { serverId, createdAt });
      }
    }
  }

  return out;
}

export function extractNextChunkUrls(html) {
  const urls = new Set();
  const scriptSrcRegex =
    /<script[^>]+src=["']([^"']*\/_next\/static\/chunks\/[^"']+\.js(?:\?[^"']*)?)["']/gi;
  let match;
  while ((match = scriptSrcRegex.exec(html)) !== null) {
    try {
      urls.add(new URL(match[1], CPT_HEDGE_ORIGIN).toString());
    } catch {
      // Ignore malformed URL
    }
  }
  return [...urls].sort((a, b) => {
    const score = (u) => {
      let s = 0;
      if (/server/i.test(u)) s -= 10;
      if (/page/i.test(u)) s -= 5;
      if (/webpack|framework|polyfills|main-app/i.test(u)) s += 10;
      return s;
    };
    return score(a) - score(b);
  });
}

async function fetchUpstreamServers(fetchFn = fetch) {
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  };

  const res = await fetchFn(CPT_HEDGE_SERVERS_URL, { headers });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${CPT_HEDGE_SERVERS_URL}: HTTP ${res.status}`);
  }
  const html = await res.text();
  let parsed = parseUpstreamServerPayload(html);

  if (parsed.size === 0) {
    const chunkUrls = extractNextChunkUrls(html).slice(0, MAX_CHUNKS_TO_SCAN);
    for (const chunkUrl of chunkUrls) {
      try {
        const chunkRes = await fetchFn(chunkUrl, { headers });
        if (!chunkRes.ok) continue;
        const chunkText = await chunkRes.text();
        const chunkParsed = parseUpstreamServerPayload(chunkText);
        if (chunkParsed.size > 0) {
          parsed = chunkParsed;
          break;
        }
      } catch {
        // Try remaining chunks
      }
    }
  }

  return parsed;
}

async function loadDotEnvLocal(repoRoot) {
  const envPath = path.join(repoRoot, '.env.local');
  if (!existsSync(envPath)) return;
  const content = await readFile(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseCliArgs(argv) {
  const opts = {
    gistId: undefined,
    token: undefined,
    input: undefined,
    output: undefined,
    servers: undefined,
    patchFile: undefined,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--gist-id' && argv[i + 1]) opts.gistId = argv[++i];
    else if (arg === '--token' && argv[i + 1]) opts.token = argv[++i];
    else if (arg === '--input' && argv[i + 1]) opts.input = argv[++i];
    else if (arg === '--output' && argv[i + 1]) opts.output = argv[++i];
    else if (arg === '--servers' && argv[i + 1]) opts.servers = argv[++i];
    else if (arg === '--patch-file' && argv[i + 1]) opts.patchFile = argv[++i];
  }
  return opts;
}

function buildGistHeaders(token, withJsonBody = false) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...(withJsonBody ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function readExchangeFromGist(gistId, token) {
  const res = await fetch(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
    method: 'GET',
    headers: buildGistHeaders(token, false),
  });
  if (!res.ok) {
    throw new Error(`GitHub Gist GET failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  const file = data.files?.[EXCHANGE_FILENAME];
  if (!file) {
    return null;
  }
  let content = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url);
    if (!rawRes.ok) {
      throw new Error(`GitHub Gist raw file GET failed (HTTP ${rawRes.status})`);
    }
    content = await rawRes.text();
  }
  return content.trim() ? JSON.parse(content) : null;
}

async function writeExchangeToGist(gistId, token, payload) {
  const res = await fetch(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: buildGistHeaders(token, true),
    body: JSON.stringify({
      files: {
        [EXCHANGE_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`GitHub Gist PATCH failed (HTTP ${res.status})`);
  }
  return res.json();
}

export function buildFulfilledExchangePayload({
  existingDoc,
  requestedServerIds,
  upstreamMap,
  now = new Date(),
  source = 'cpt-hedge',
}) {
  const nowIso = now.toISOString();
  const uniqueTargets = [...new Set(requestedServerIds)].sort((a, b) => a - b);
  const existingServers = isPlainRecord(existingDoc?.servers) ? existingDoc.servers : {};
  const servers = {};
  const missingServerIds = [];

  for (const id of uniqueTargets) {
    const upstream = upstreamMap.get(id);
    if (upstream) {
      servers[String(id)] = {
        serverId: id,
        createdAt: upstream.createdAt,
        ...(upstream.seasonStarts ? { seasonStarts: upstream.seasonStarts } : {}),
        source,
        fetchedAt: nowIso,
      };
    } else if (existingServers[String(id)]) {
      // Keep any previously populated entry if upstream missed it
      servers[String(id)] = existingServers[String(id)];
      missingServerIds.push(id);
    } else {
      missingServerIds.push(id);
    }
  }

  return {
    schemaVersion: EXCHANGE_SCHEMA_VERSION,
    requestedServerIds: uniqueTargets,
    ...(typeof existingDoc?.requestedAt === 'string'
      ? { requestedAt: existingDoc.requestedAt }
      : { requestedAt: nowIso }),
    fulfilledAt: nowIso,
    source,
    servers,
    missingServerIds,
    notes: 'Populated by scripts/sync-servers.mjs. Pull in Last War Todo web app to apply.',
  };
}

async function main() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, '..');
  await loadDotEnvLocal(repoRoot);

  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node scripts/sync-servers.mjs [options]

Options:
  --gist-id <id>         Secret Gist ID (defaults to LASTWAR_GIST_ID in .env.local / env)
  --token <token>        GitHub PAT with gist scope (defaults to LASTWAR_GIST_TOKEN)
  --input <path>         Read request JSON from local file instead of GitHub Gist
  --output <path>        Write result JSON to local file (defaults to --input when --input is set)
  --servers <expr>       Override requested server IDs (e.g. "105,112-118")
  --patch-file <path>    Use a pre-collected JSON file of server data instead of scraping cpt-hedge.com
  --dry-run              Print result without writing to GitHub Gist or disk
`);
    return;
  }

  const useLocalFile = Boolean(opts.input);
  const gistId = opts.gistId ?? process.env.LASTWAR_GIST_ID ?? '';
  const token = opts.token ?? process.env.LASTWAR_GIST_TOKEN ?? '';

  let existingDoc = null;
  if (useLocalFile) {
    const raw = await readFile(opts.input, 'utf8');
    existingDoc = JSON.parse(raw);
    console.log(`[sync-servers] Loaded local request file: ${opts.input}`);
  } else {
    if (!gistId || !token) {
      console.error(
        '[sync-servers] Missing LASTWAR_GIST_ID or LASTWAR_GIST_TOKEN.\n' +
          'Copy .env.example to .env.local and fill in your Secret Gist credentials, or use --input <file>.',
      );
      process.exitCode = 1;
      return;
    }
    existingDoc = await readExchangeFromGist(gistId, token);
    if (!existingDoc && !opts.servers) {
      console.error(
        `[sync-servers] ${EXCHANGE_FILENAME} not found in Gist ${gistId}.\n` +
          'First click "写入待查清单到 GitHub" in the web app (or pass --servers 105,112-118).',
      );
      process.exitCode = 1;
      return;
    }
    console.log(`[sync-servers] Read ${EXCHANGE_FILENAME} from Secret Gist ${gistId}`);
  }

  const requestedServerIds = opts.servers
    ? expandServerExpression(opts.servers)
    : Array.isArray(existingDoc?.requestedServerIds)
      ? existingDoc.requestedServerIds
          .map(parseServerId)
          .filter((id) => id !== undefined)
      : [];

  if (requestedServerIds.length === 0) {
    console.error('[sync-servers] No requestedServerIds found to sync.');
    process.exitCode = 1;
    return;
  }

  console.log(
    `[sync-servers] Target servers (${requestedServerIds.length}): ${requestedServerIds.join(', ')}`,
  );

  let upstreamMap;
  let source = 'cpt-hedge';
  if (opts.patchFile) {
    const patchText = await readFile(opts.patchFile, 'utf8');
    upstreamMap = parseUpstreamServerPayload(patchText);
    source = 'exchange';
    console.log(
      `[sync-servers] Loaded ${upstreamMap.size} server records from patch file ${opts.patchFile}`,
    );
  } else {
    console.log(`[sync-servers] Fetching upstream metadata from ${CPT_HEDGE_SERVERS_URL}...`);
    upstreamMap = await fetchUpstreamServers();
    console.log(`[sync-servers] Parsed ${upstreamMap.size} upstream server records.`);
    if (upstreamMap.size === 0) {
      console.error(
        '[sync-servers] Upstream page returned 0 parseable server records (format may have changed).\n' +
          'Inspect https://cpt-hedge.com/servers or supply data via --patch-file <json>.',
      );
      process.exitCode = 2;
      return;
    }
  }

  const payload = buildFulfilledExchangePayload({
    existingDoc,
    requestedServerIds,
    upstreamMap,
    now: new Date(),
    source,
  });

  const matchedCount = Object.keys(payload.servers).length;
  console.log(
    `[sync-servers] Matched ${matchedCount}/${requestedServerIds.length} requested servers.` +
      (payload.missingServerIds.length > 0
        ? ` Missing: ${payload.missingServerIds.join(', ')}`
        : ''),
  );

  if (opts.dryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  if (useLocalFile || opts.output) {
    const outPath = opts.output ?? opts.input;
    await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`[sync-servers] Wrote exchange result to ${outPath}`);
  } else {
    await writeExchangeToGist(gistId, token, payload);
    console.log(
      `[sync-servers] Updated ${EXCHANGE_FILENAME} in Secret Gist ${gistId}. You can now click "从 GitHub 读取同步结果" in the web app.`,
    );
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`[sync-servers] Error: ${err?.message ?? err}`);
    process.exitCode = 1;
  });
}
