#!/usr/bin/env node
// PrepOS Bot bridge — runs on YOUR Mac, uses YOUR Claude Code login (`claude -p`). No dependencies. docs/BOT.md.
//
//  site (Worker) ──HTTPS──► cloudflared quick tunnel (*.trycloudflare.com) ──► 127.0.0.1:BRIDGE_PORT (this server)
//                                                                              └─► `claude -p` (no tools, empty cwd)
//  • Listens on 127.0.0.1 only. Every request must carry `x-bot-secret` (BOT_SHARED_SECRET from ./.env).
//  • POST /chat {system, messages, model, threadId} → SSE: `delta {text}` … `done {stopReason}` | `error {message}`.
//  • GET /health → {ok, version, busy}.
//  • Starts cloudflared and heartbeats the tunnel URL to <PREPOS_SITE_URL>/api/bot/heartbeat every 20 s.
// Privacy: the prompt (your page text, notes, messages) goes only to `claude` on this machine (→ Anthropic). This
// process never logs prompt or reply content — only sizes, durations and status codes.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VERSION, LIMITS, parseEnv, checkSecret, validateChat, buildPrompt, claudeArgs, childEnv, createStreamJsonParser, sse, extractTunnelUrl, stderrHint } from './lib.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const fileEnv = fs.existsSync(path.join(DIR, '.env')) ? parseEnv(fs.readFileSync(path.join(DIR, '.env'), 'utf8')) : {};
const cfg = (k, d = '') => process.env[k] ?? fileEnv[k] ?? d;

const SECRET = cfg('BOT_SHARED_SECRET');
const PORT = Number(cfg('BRIDGE_PORT', '8799'));
const SITE = cfg('PREPOS_SITE_URL').replace(/\/+$/, '');
const CLAUDE = cfg('CLAUDE_BIN', 'claude');
const NO_TUNNEL = cfg('NO_TUNNEL') === '1';                  // local tests: heartbeat BRIDGE_PUBLIC_URL instead
const PUBLIC_URL = cfg('BRIDGE_PUBLIC_URL');
const TIMEOUT_MS = Number(cfg('CHAT_TIMEOUT_MS', '120000'));
const MAX_OUT = Number(cfg('MAX_REPLY_CHARS', '40000'));
const MAX_CONCURRENT = Number(cfg('MAX_CONCURRENT', '2'));
const HEARTBEAT_MS = 20_000;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
if (!SECRET || SECRET.length < 32 || /CHANGE_ME/.test(SECRET)) { console.error('BOT_SHARED_SECRET missing/too short in tools/prepos-bot-bridge/.env'); process.exit(1); }
if (!SITE) { console.error('PREPOS_SITE_URL missing in tools/prepos-bot-bridge/.env'); process.exit(1); }

// ------------------------------------------------------------------------------------------------ chat
const active = new Map();                                    // threadId|random → { kill }

function runChat(req, res, body) {
  const v = validateChat(body);
  if (!v.ok) return reply(res, 422, { error: v.error });
  const { system, messages, model, threadId } = v.value;
  const key = threadId || `anon-${Math.random().toString(36).slice(2)}`;
  if (active.has(key)) return reply(res, 409, { error: 'busy' });
  if (active.size >= MAX_CONCURRENT) return reply(res, 429, { error: 'too-many' });
  const prompt = buildPrompt(messages);
  if (prompt.length > LIMITS.prompt) return reply(res, 413, { error: 'too-large' });

  // Empty, private working directory (nothing to read even if a tool slipped through) + system prompt file elsewhere.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'prepos-bot-cwd-'));
  const sysDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepos-bot-sys-'));
  const sysFile = path.join(sysDir, 'system.txt');
  fs.writeFileSync(sysFile, system || 'You are a helpful interview coach.', { mode: 0o600 });

  const t0 = Date.now();
  const child = spawn(CLAUDE, claudeArgs(model, sysFile), { cwd, env: childEnv(process.env, fileEnv), stdio: ['pipe', 'pipe', 'pipe'] });
  let ended = false;
  let chars = 0;
  let streamed = false;
  let stderr = '';
  let killTimer = null;
  const kill = () => {
    if (child.exitCode !== null || child.killed) return;
    child.kill('SIGTERM');
    killTimer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 3000);
  };
  active.set(key, { kill });

  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
  res.write(': ok\n\n');
  const ping = setInterval(() => { if (!ended) res.write(': ping\n\n'); }, 15_000);   // keeps the tunnel from idling out
  const finish = (event, data) => {
    if (ended) return;
    ended = true;
    clearInterval(ping);
    clearTimeout(timeout);
    res.write(sse(event, data));
    res.end();
    kill();
    log(`chat ${event} model=${model} turns=${messages.length} in=${prompt.length + system.length}ch out=${chars}ch ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  };
  const timeout = setTimeout(() => finish('error', { message: `The reply timed out after ${Math.round(TIMEOUT_MS / 1000)} s.` }), TIMEOUT_MS);

  const parser = createStreamJsonParser((e) => {
    if (ended) return;
    if (e.type === 'delta' || (e.type === 'text' && !streamed)) {
      streamed = true;
      let text = e.text;
      if (chars + text.length > MAX_OUT) text = text.slice(0, Math.max(0, MAX_OUT - chars));
      chars += text.length;
      if (text) res.write(sse('delta', { text }));
      if (chars >= MAX_OUT) finish('done', { stopReason: 'max_chars', truncated: true });
    } else if (e.type === 'result') {
      if (e.isError) finish('error', { message: `Claude: ${e.message}` });
      else finish('done', { stopReason: e.stopReason });
    }
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => parser.push(d));
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { if (stderr.length < 4000) stderr += d; });
  child.on('error', (err) => finish('error', { message: err.code === 'ENOENT' ? `\`${CLAUDE}\` not found on the bridge Mac (set CLAUDE_BIN).` : 'Could not start claude.' }));
  child.on('close', (code) => {
    parser.end();
    clearTimeout(killTimer);
    active.delete(key);
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(sysDir, { recursive: true, force: true });
    if (!ended) {
      if (code === 0 && streamed) finish('done', { stopReason: 'end_turn' });
      else finish('error', { message: `claude exited with code ${code}${stderrHint(stderr) ? `: ${stderrHint(stderr)}` : ''}` });
    }
  });
  // Client (Worker) went away → stop the model.
  res.on('close', () => { if (!ended) { ended = true; clearInterval(ping); clearTimeout(timeout); kill(); log(`chat aborted by client after ${((Date.now() - t0) / 1000).toFixed(1)}s`); } });
  child.stdin.on('error', () => { /* child died early; handled on close */ });
  child.stdin.end(prompt);
}

function reply(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (!checkSecret(req.headers['x-bot-secret'], SECRET)) { req.resume(); return reply(res, 401, { error: 'unauthorized' }); }
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && u.pathname === '/health') return reply(res, 200, { ok: true, version: VERSION, busy: active.size });
  if (req.method === 'POST' && u.pathname === '/chat') {
    if (!(req.headers['content-type'] || '').includes('application/json')) { req.resume(); return reply(res, 415, { error: 'json-required' }); }
    let size = 0;
    const chunks = [];
    let aborted = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > LIMITS.body) { aborted = true; reply(res, 413, { error: 'too-large' }); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(res, 400, { error: 'invalid-json' }); }
      runChat(req, res, body);
    });
    return;
  }
  req.resume();
  reply(res, 404, { error: 'not-found' });
});
server.requestTimeout = 0;           // long SSE replies; our own per-chat timeout applies
server.headersTimeout = 15_000;

// ------------------------------------------------------------------------------------------------ tunnel + heartbeat
let tunnelUrl = NO_TUNNEL ? PUBLIC_URL : null;
let tunnel = null;
let stopping = false;
let lastBeat = '';

async function heartbeat(extra = {}) {
  if (!tunnelUrl && !extra.stopping) return;
  try {
    const r = await fetch(`${SITE}/api/bot/heartbeat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-bot-secret': SECRET },
      body: JSON.stringify({ url: tunnelUrl, version: VERSION, ...extra }),
      signal: AbortSignal.timeout(10_000),
    });
    const state = r.ok ? 'ok' : `HTTP ${r.status}${r.status === 401 ? ' (secret mismatch: compare .env with wrangler.jsonc BOT_SHARED_SECRET, then redeploy)' : r.status === 501 ? ' (Worker not configured: BOT_SHARED_SECRET var / JOBS_DB missing — deploy first)' : r.status === 503 ? ' (D1 tables missing: apply migrations/jobs/0002_bot.sql)' : ''}`;
    if (state !== lastBeat) log(`heartbeat → ${SITE}: ${state}${r.ok ? ` (online as ${tunnelUrl})` : ''}`);
    lastBeat = state;
  } catch (e) {
    const state = `failed (${e.name === 'TimeoutError' ? 'timeout' : e.cause?.code || e.message})`;
    if (state !== lastBeat) log(`heartbeat → ${SITE}: ${state}`);
    lastBeat = state;
  }
}

function findCloudflared() {
  const cands = [cfg('CLOUDFLARED_BIN'), path.join(DIR, 'bin', 'cloudflared'), '/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared'].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  try { return execFileSync('/usr/bin/which', ['cloudflared'], { encoding: 'utf8' }).trim() || null; } catch { return null; }
}

function startTunnel() {
  const bin = findCloudflared();
  if (!bin) {
    console.error('cloudflared not found. Install it:  brew install cloudflared   (or run ./start.sh, which installs it)');
    process.exit(1);
  }
  tunnel = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  const onOut = (d) => {
    const u = extractTunnelUrl(String(d));
    if (u && u !== tunnelUrl) { tunnelUrl = u; log(`tunnel up: ${u}`); setTimeout(() => heartbeat(), 3000); }  // give the edge a moment to register
  };
  tunnel.stdout.on('data', onOut);
  tunnel.stderr.on('data', onOut);
  tunnel.on('close', (code) => {
    if (stopping) return;
    log(`cloudflared exited (${code}); restarting in 5 s`);
    tunnelUrl = null;
    setTimeout(startTunnel, 5000);
  });
}

async function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  log(`${sig}: going offline`);
  for (const { kill } of active.values()) kill();
  await heartbeat({ stopping: true });
  try { tunnel?.kill('SIGTERM'); } catch { /* ignore */ }
  server.close();
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, '127.0.0.1', () => {
  log(`PrepOS Bot bridge ${VERSION} on http://127.0.0.1:${PORT} → site ${SITE}`);
  if (NO_TUNNEL) { if (!PUBLIC_URL) { console.error('NO_TUNNEL=1 needs BRIDGE_PUBLIC_URL'); process.exit(1); } heartbeat(); }
  else startTunnel();
  setInterval(() => heartbeat(), HEARTBEAT_MS);
});
server.on('error', (e) => { console.error(`bridge: cannot listen on 127.0.0.1:${PORT}: ${e.code}`); process.exit(1); });
