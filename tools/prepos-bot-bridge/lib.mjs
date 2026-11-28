// PrepOS Bot bridge — pure helpers (no I/O; unit-tested by tools/qa/test_bot.mjs).
import crypto from 'node:crypto';

export const VERSION = '1.0.0';
export const MODELS = { haiku: 'haiku', sonnet: 'sonnet', opus: 'opus' };
export const LIMITS = { body: 512 * 1024, system: 120_000, messages: 40, message: 40_000, prompt: 160_000 };

/** Minimal .env parser: KEY=VALUE lines, # comments, optional surrounding quotes. */
export function parseEnv(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

/** Constant-time secret check (hash both sides to equal-length digests, then timingSafeEqual). */
export function checkSecret(provided, expected) {
  if (typeof expected !== 'string' || expected.length < 32) return false;
  const a = crypto.createHash('sha256').update(String(provided ?? '')).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b) && String(provided ?? '').length === expected.length;
}

/** Validate POST /chat {system, messages:[{role,content}], model, threadId?}. */
export function validateChat(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid-body' };
  const system = typeof body.system === 'string' ? body.system : '';
  if (system.length > LIMITS.system) return { ok: false, error: 'system-too-long' };
  const model = MODELS[String(body.model || 'sonnet').toLowerCase()];
  if (!model) return { ok: false, error: 'bad-model' };
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > LIMITS.messages) return { ok: false, error: 'bad-messages' };
  const messages = [];
  for (const m of body.messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return { ok: false, error: 'bad-message' };
    if (m.content.length > LIMITS.message) return { ok: false, error: 'message-too-long' };
    messages.push({ role: m.role, content: m.content.replace(/\u0000/g, '') });
  }
  if (messages[messages.length - 1].role !== 'user') return { ok: false, error: 'last-must-be-user' };
  const threadId = typeof body.threadId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.threadId) ? body.threadId : '';
  return { ok: true, value: { system, messages, model, threadId } };
}

/**
 * The single prompt piped to `claude -p` on stdin. One turn → the message itself; several → the earlier turns as a
 * transcript followed by the new message (no session persistence, so history travels in the prompt).
 */
export function buildPrompt(messages) {
  const last = messages[messages.length - 1];
  if (messages.length === 1) return last.content;
  const hist = messages.slice(0, -1).map((m) => `<turn role="${m.role}">\n${m.content.replace(/<\/turn>/gi, '</ turn>')}\n</turn>`).join('\n');
  return `Earlier turns of this conversation (oldest first):\n<conversation>\n${hist}\n</conversation>\n\nThe user's new message — reply to this, continuing the conversation:\n\n${last.content}`;
}

/**
 * `claude` arguments. Isolation: no tools (`--tools ""`), no saved session, no settings files (user/project/local),
 * safe mode (no CLAUDE.md, memory, skills, plugins, hooks, MCP servers, custom agents/commands), only MCP servers from
 * --mcp-config (none given), no slash commands, our own system prompt replacing Claude Code's default one.
 */
export function claudeArgs(model, systemFile) {
  return [
    '-p',
    '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--model', model,
    '--tools', '',
    '--no-session-persistence',
    '--setting-sources', '',
    '--safe-mode',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--system-prompt-file', systemFile,
  ];
}

/** Environment for the child: only what `claude` needs to find its login — none of the caller's other variables. */
export function childEnv(parent, extra = {}) {
  const keep = ['HOME', 'USER', 'LOGNAME', 'PATH', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'TERM'];
  const env = {};
  for (const k of keep) if (parent[k]) env[k] = parent[k];
  if (!env.LANG) env.LANG = 'en_US.UTF-8';
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';   // no telemetry / error reporting / auto-update checks
  env.DISABLE_AUTOUPDATER = '1';
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
  if (extra.CLAUDE_CODE_OAUTH_TOKEN) env.CLAUDE_CODE_OAUTH_TOKEN = extra.CLAUDE_CODE_OAUTH_TOKEN; // optional: `claude setup-token`
  return env;
}

/**
 * Line parser for `claude -p --output-format stream-json --include-partial-messages`.
 * Emits: { type:'delta', text } for each text_delta; { type:'result', isError, message, stopReason } at the end;
 * { type:'text', text } for a complete assistant message (used only if no deltas were streamed).
 */
export function createStreamJsonParser(emit) {
  let buf = '';
  const line = (l) => {
    if (!l.trim()) return;
    let o;
    try { o = JSON.parse(l); } catch { return; }
    if (o.type === 'stream_event') {
      const e = o.event;
      if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) emit({ type: 'delta', text: e.delta.text });
    } else if (o.type === 'assistant' && Array.isArray(o.message?.content)) {
      const text = o.message.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
      if (text) emit({ type: 'text', text });
    } else if (o.type === 'result') {
      emit({ type: 'result', isError: !!o.is_error, message: o.is_error ? String(o.result || o.subtype || 'error').slice(0, 300) : '', stopReason: o.stop_reason || o.subtype || '' });
    }
  };
  return {
    push(chunk) {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); }
    },
    end() { if (buf) line(buf); buf = ''; },
  };
}

export const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** The public URL printed by `cloudflared tunnel --url …` (quick tunnel). */
export function extractTunnelUrl(text) {
  for (const m of String(text || '').matchAll(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com/g)) if (m[1] !== 'api') return m[0];
  return null;
}

/** First stderr line of a failed `claude` run, trimmed (it is CLI diagnostics, never the user's message). */
export function stderrHint(text) {
  const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !/^Warning: this sign-in ends/.test(s));
  return (lines[0] || '').slice(0, 200);
}
