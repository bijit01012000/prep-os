/** @jsxImportSource preact */
import { useEffect, useRef, useState } from 'preact/hooks';
import './TixolveFlow.css';

/* All names and data/events come from the user's Tixolve Q&A (sections s1-s21). */

type NodeId = 'browser' | 'keycloak' | 'gateway' | 'redis' | 'auth' | 'knowledge' | 'chat' | 'ticket' | 'notification' | 'kafka' | 'pg' | 's3' | 'llm';
interface N { x: number; y: number; w: number; h: number; label: string; sub?: string }
const NODES: Record<NodeId, N> = {
  browser: { x: 4, y: 6, w: 112, h: 34, label: 'Browser', sub: 'React + TS' },
  keycloak: { x: 244, y: 6, w: 112, h: 34, label: 'Keycloak', sub: 'identity (OIDC)' },
  gateway: { x: 124, y: 62, w: 112, h: 34, label: 'api-gateway', sub: 'JWT, rate limit' },
  redis: { x: 244, y: 62, w: 112, h: 34, label: 'Redis', sub: 'rate-limit counter' },
  auth: { x: 4, y: 124, w: 66, h: 36, label: 'auth' },
  knowledge: { x: 74, y: 124, w: 66, h: 36, label: 'knowledge' },
  chat: { x: 144, y: 124, w: 66, h: 36, label: 'chat' },
  ticket: { x: 214, y: 124, w: 66, h: 36, label: 'ticket' },
  notification: { x: 284, y: 124, w: 72, h: 36, label: 'notification' },
  kafka: { x: 4, y: 182, w: 352, h: 26, label: 'Kafka (events via outbox)' },
  pg: { x: 4, y: 230, w: 128, h: 34, label: 'Postgres', sub: 'db per service + pgvector' },
  s3: { x: 138, y: 230, w: 70, h: 34, label: 'S3 / MinIO', sub: 'PDF files' },
  llm: { x: 214, y: 230, w: 142, h: 34, label: 'Spring AI', sub: 'Ollama (embed) / Claude' },
};
interface Step { on: NodeId[]; from?: NodeId; to?: NodeId; title: string; text: string }
interface Scenario { id: string; label: string; steps: Step[] }

const SCENARIOS: Scenario[] = [
  { id: 'ingest', label: 'Ingest a document', steps: [
    { on: ['browser', 'gateway'], from: 'browser', to: 'gateway', title: 'Upload arrives', text: 'The browser sends the PDF with the access token as a Bearer header. The gateway validates the JWT signature against Keycloak\'s cached JWKS and injects X-User-Id, X-Tenant-Id, X-User-Role.' },
    { on: ['gateway', 'knowledge'], from: 'gateway', to: 'knowledge', title: 'Routed to knowledge-service', text: 'The gateway strips the path prefix and routes the request to knowledge-service.' },
    { on: ['knowledge', 's3'], from: 'knowledge', to: 's3', title: 'Store the file, answer at once', text: 'The PDF goes to S3 (MinIO locally). The service returns 201 with status PENDING immediately; the rest runs async on the dedicated ingestionExecutor pool.' },
    { on: ['knowledge'], title: 'Parse and chunk', text: 'Apache Tika AutoDetectParser extracts plain text. Fixed-size chunking: about 2000 chars (about 500 tokens) with 200-char overlap, cutting on a sentence boundary when possible.' },
    { on: ['knowledge', 'llm'], from: 'knowledge', to: 'llm', title: 'Embed each chunk', text: 'Each chunk goes to the Spring AI EmbeddingModel (Ollama nomic-embed-text, 768 dims). This happens outside any DB transaction so a slow inference never pins a connection.' },
    { on: ['knowledge', 'pg'], from: 'knowledge', to: 'pg', title: 'Write chunk + embedding', text: 'In a short per-chunk transaction: the chunk via JPA (saveAndFlush), the embedding via JdbcTemplate with ?::vector into chunk_embeddings (HNSW index).' },
    { on: ['knowledge', 'pg'], from: 'knowledge', to: 'pg', title: 'Atomic "done" boundary', text: 'One @Transactional completeIngestion: status COMPLETED, chunk count recorded, and a document.ingested row in outbox_events. Both commit or neither.' },
    { on: ['knowledge', 'kafka'], from: 'knowledge', to: 'kafka', title: 'Poller publishes the event', text: 'The outbox poller reads the unpublished row, sends document.ingested to Kafka (key = aggregate id) and marks it published. Delivery is at-least-once.' },
    { on: ['kafka', 'chat'], from: 'kafka', to: 'chat', title: 'Consumer reacts', text: 'chat-service consumes document.ingested (its own consumer group). knowledge-service never calls it directly.' },
  ] },
  { id: 'ask', label: 'Ask a question', steps: [
    { on: ['browser', 'gateway'], from: 'browser', to: 'gateway', title: 'Send message', text: 'POST /conversations/{id}/messages with the Bearer token. Gateway validates the JWT, rate-limits (token bucket in Redis) and sets the trusted headers.' },
    { on: ['gateway', 'chat'], from: 'gateway', to: 'chat', title: 'Routed to chat-service', text: 'The controller creates an SseEmitter and returns it in about 1 ms; streamChat runs @Async on the chatExecutor pool, so no servlet thread is held for the 10 to 60 s generation.' },
    { on: ['chat', 'pg'], from: 'chat', to: 'pg', title: 'Validate and save', text: 'Load the conversation, check it is ACTIVE, save the user message, and fetch the last ~10 messages (oldest first, excluding the current turn).' },
    { on: ['chat', 'knowledge'], from: 'chat', to: 'knowledge', title: 'Retrieve over REST', text: 'chat-service calls knowledge-service /search synchronously because it needs the chunks to build the prompt.' },
    { on: ['knowledge', 'llm'], from: 'knowledge', to: 'llm', title: 'Embed the query', text: 'The query is embedded with the same model used at ingestion.' },
    { on: ['knowledge', 'pg'], from: 'knowledge', to: 'pg', title: 'Hybrid search + RRF', text: 'Vector query (ORDER BY embedding <=> ?::vector, top 20) and keyword query (to_tsvector / plainto_tsquery / ts_rank, top 20), both filtered by tenant_id and status COMPLETED. Merged with Reciprocal Rank Fusion, k=60, top 5.' },
    { on: ['knowledge', 'chat'], from: 'knowledge', to: 'chat', title: 'Chunks come back', text: 'ChunkResult entries with chunkId, documentId, filename, chunkIndex.' },
    { on: ['chat'], title: 'Build the 3-layer prompt', text: 'ChatService.buildPrompt: system instruction (answer only from sources), context labelled [Source 1], [Source 2]..., then history and the current question.' },
    { on: ['chat', 'llm'], from: 'chat', to: 'llm', title: 'Generate (streaming)', text: 'chatClient.prompt().stream().content() returns a Flux of tokens (Claude for demo, Ollama locally).' },
    { on: ['chat', 'browser'], from: 'chat', to: 'browser', title: 'Tokens stream over SSE', text: 'Each token is sent with emitter.send; the frontend EventSource appends it as it arrives.' },
    { on: ['chat', 'pg'], from: 'chat', to: 'pg', title: 'Finish with citations', text: 'On complete: save the assistant message with citation refs (source_chunks), bump the conversation, check the escalation marker, then send the done event (messageId, citations, escalated flag).' },
  ] },
  { id: 'escalate', label: 'Escalate to a ticket', steps: [
    { on: ['chat', 'llm'], from: 'llm', to: 'chat', title: 'Model cannot answer', text: 'The prompt told the model to reply with a marker phrase ("I don\'t have enough information...") when the context does not contain the answer.' },
    { on: ['chat'], title: 'Detect', text: 'shouldEscalate() checks the full response for the marker. This is a simple heuristic; structured output / a similarity threshold are the noted upgrades.' },
    { on: ['chat', 'pg'], from: 'chat', to: 'pg', title: 'Mark + outbox, one transaction', text: 'In the stream\'s doOnComplete, handleEscalation sets the conversation to ESCALATED and writes a chat.escalated outbox row (conversationId, userId, summary, suggestedPriority).' },
    { on: ['chat', 'kafka'], from: 'chat', to: 'kafka', title: 'Poller publishes chat.escalated', text: 'At-least-once delivery, so the consumer must be idempotent.' },
    { on: ['kafka', 'ticket'], from: 'kafka', to: 'ticket', title: 'ticket-service consumes', text: 'EscalationEventConsumer calls createFromEscalation. It is idempotent on conversationId: if a ticket already exists, it skips.' },
    { on: ['ticket', 'pg'], from: 'ticket', to: 'pg', title: 'Create the human ticket', text: 'A MEDIUM-priority ticket linked to the conversation is saved, and its own ticket.created outbox event is written.' },
    { on: ['ticket', 'kafka'], from: 'ticket', to: 'kafka', title: 'ticket.created published', text: 'Consumed by notification-service and chat-service.' },
    { on: ['chat', 'browser'], from: 'chat', to: 'browser', title: 'User sees it', text: 'The SSE done event carried escalated = true, so the frontend shows a link to the created ticket.' },
  ] },
  { id: 'notify', label: 'Ticket update to notification', steps: [
    { on: ['browser', 'gateway'], from: 'browser', to: 'gateway', title: 'Status change request', text: 'An agent changes a ticket status. The gateway validates the JWT and forwards X-User-Role; ticket-service rebuilds the Authentication from the headers for @PreAuthorize.' },
    { on: ['gateway', 'ticket'], from: 'gateway', to: 'ticket', title: 'Routed to ticket-service', text: 'TicketService checks the move against VALID_TRANSITIONS. An invalid one throws InvalidStatusTransitionException. CLOSED is terminal.' },
    { on: ['ticket', 'pg'], from: 'ticket', to: 'pg', title: 'One transaction, three writes', text: 'Update the ticket, write a TicketEvent (STATUS_CHANGED, who, old to new) for the audit trail, and write a ticket.status-changed outbox row.' },
    { on: ['ticket', 'kafka'], from: 'ticket', to: 'kafka', title: 'Poller publishes', text: 'ticket.status-changed goes to Kafka, keyed by aggregate id so one ticket\'s events stay ordered on a partition.' },
    { on: ['kafka', 'notification'], from: 'kafka', to: 'notification', title: 'notification-service consumes', text: 'It has no inbound REST. It first checks processed_events for the eventId to drop duplicates.' },
    { on: ['notification', 'pg'], from: 'notification', to: 'pg', title: 'Persist + dedupe', text: 'A Notification row is saved and the eventId recorded in the same transaction in notification_db. The row is the durable source of truth.' },
    { on: ['notification', 'browser'], from: 'notification', to: 'browser', title: 'Push over WebSocket', text: 'STOMP over WebSocket to that user\'s destination (Principal bound at handshake). If the user is offline, they fetch unread notifications on reconnect.' },
  ] },
];

const SPEEDS = [{ l: '0.5x', ms: 4200 }, { l: '1x', ms: 2600 }, { l: '2x', ms: 1300 }];

function ctr(id: NodeId) { const n = NODES[id]; return { x: n.x + n.w / 2, y: n.y + n.h / 2 }; }

export default function TixolveFlow() {
  const [sc, setSc] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useRef(false);
  const scenario = SCENARIOS[sc];
  const cur = scenario.steps[step];
  const last = scenario.steps.length - 1;

  useEffect(() => {
    try { reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (step >= last) { setPlaying(false); return; }
    const t = setTimeout(() => setStep((s) => Math.min(s + 1, last)), SPEEDS[speed].ms);
    return () => clearTimeout(t);
  }, [playing, step, speed, sc, last]);

  const pick = (i: number) => { setSc(i); setStep(0); setPlaying(false); };
  const reset = () => { setStep(0); setPlaying(false); };
  const togglePlay = () => { if (!playing && step >= last) setStep(0); setPlaying(!playing); };
  const edge = cur.from && cur.to ? { a: ctr(cur.from), b: ctr(cur.to) } : null;

  return (
    <div class="tixolve-flow">
      <div class="tixolve-flow-sc" role="group" aria-label="Scenario">
        {SCENARIOS.map((s, i) => (
          <button type="button" key={s.id} class={i === sc ? 'on' : ''} aria-pressed={i === sc} onClick={() => pick(i)}>{s.label}</button>
        ))}
      </div>

      <svg class="tixolve-flow-svg" viewBox="0 0 360 272" role="img" aria-label={`Tixolve architecture diagram. Active: ${cur.on.map((n) => NODES[n].label).join(', ')}`}>
        <defs>
          <marker id="tixolve-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" class="tixolve-flow-arrowhead" />
          </marker>
        </defs>
        {edge && <line class="tixolve-flow-edge" key={`${sc}-${step}`} x1={edge.a.x} y1={edge.a.y} x2={edge.b.x} y2={edge.b.y} marker-end="url(#tixolve-arrow)" />}
        {(Object.keys(NODES) as NodeId[]).map((id) => {
          const n = NODES[id];
          const on = cur.on.includes(id);
          return (
            <g key={id} class={`tixolve-flow-node${on ? ' on' : ''}${id === 'kafka' ? ' bus' : ''}`}>
              <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="6" />
              <text x={n.x + n.w / 2} y={n.sub ? n.y + n.h / 2 - 2 : n.y + n.h / 2 + 3.5} text-anchor="middle" class="lbl">{n.label}</text>
              {n.sub && <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 9} text-anchor="middle" class="sub">{n.sub}</text>}
            </g>
          );
        })}
      </svg>

      <div class="tixolve-flow-narr" aria-live="polite" aria-atomic="true">
        <b>Step {step + 1} of {scenario.steps.length}: {cur.title}</b>
        <p>{cur.text}</p>
      </div>

      <div class="tixolve-flow-ctl" role="group" aria-label="Playback controls">
        <button type="button" onClick={togglePlay}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" onClick={() => { setPlaying(false); setStep(Math.max(0, step - 1)); }} disabled={step === 0}>Back</button>
        <button type="button" onClick={() => { setPlaying(false); setStep(Math.min(last, step + 1)); }} disabled={step === last}>Next</button>
        <button type="button" onClick={reset}>Reset</button>
        <label class="spd">Speed
          <select value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
            {SPEEDS.map((s, i) => <option value={i} key={s.l}>{s.l}</option>)}
          </select>
        </label>
      </div>

      <ol class="tixolve-flow-list" aria-label="Steps">
        {scenario.steps.map((s, i) => (
          <li key={i}>
            <button type="button" class={i === step ? 'cur' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => { setPlaying(false); setStep(i); }}>{s.title}</button>
          </li>
        ))}
      </ol>
    </div>
  );
}
