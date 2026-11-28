// PrepOS Bot — Server-Sent Events: encoder + incremental parser (pure; used by the Worker to read the bridge stream).

export const sseEncode = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/**
 * Incremental SSE parser. push(textChunk) as bytes arrive (chunks may split anywhere, CRLF or LF), end() at EOF.
 * Calls onEvent(event, data) per complete event; `data` is JSON-parsed when possible. Comment lines (": ping") and
 * events without data are ignored.
 */
export function createSseParser(onEvent) {
  let buf = '';
  let cr = false;                 // chunk ended in '\r': its '\n' may arrive in the next chunk (CRLF split)
  const dispatch = (block) => {
    let event = 'message';
    const data = [];
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const i = line.indexOf(':');
      const field = i < 0 ? line : line.slice(0, i);
      let value = i < 0 ? '' : line.slice(i + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (!data.length) return;
    const raw = data.join('\n');
    let parsed = raw;
    try { parsed = JSON.parse(raw); } catch { /* keep raw string */ }
    onEvent(event, parsed);
  };
  return {
    push(chunk) {
      let s = String(chunk);
      if (cr && s.startsWith('\n')) s = s.slice(1);
      cr = s.endsWith('\r');
      buf += s.replace(/\r\n?/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        dispatch(block);
      }
    },
    end() {
      if (buf.trim()) dispatch(buf);
      buf = '';
    },
  };
}
