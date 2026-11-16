/** @jsxImportSource preact */
import { useEffect, useMemo, useState } from 'preact/hooks';
import './OutboxAnimation.css';

/* Labels follow the Tixolve project: ticket-service writes tickets + outbox_events,
   OutboxEventPoller publishes ticket.created, notification-service dedupes via processed_events (eventId). */

type Lane = 'svc' | 'db' | 'relay' | 'kafka' | 'consumer' | 'none';
interface OutRow { id: string; published: boolean }
interface Snap {
  lane: Lane;
  code: string;
  narr: string;
  tx: 'none' | 'open' | 'committed' | 'rolledback';
  tickets: string[];
  outbox: OutRow[];
  kafka: string[];
  processed: string[]; // processed_events table
  effects: string[]; // notifications sent
  verdict?: { kind: 'ok' | 'bad' | 'warn'; text: string };
}
const EMPTY: Snap = { lane: 'none', code: '', narr: '', tx: 'none', tickets: [], outbox: [], kafka: [], processed: [], effects: [] };

function recorder() {
  let s: Snap = { ...EMPTY };
  const frames: Snap[] = [];
  const step = (patch: Partial<Snap>) => {
    s = { ...s, verdict: undefined, ...patch };
    frames.push({ ...s, tickets: [...s.tickets], outbox: s.outbox.map((r) => ({ ...r })), kafka: [...s.kafka], processed: [...s.processed], effects: [...s.effects] });
  };
  return { step, get: () => s, frames };
}

type NaiveSc = 'happy' | 'crash' | 'kafka' | 'rollback';
const NAIVE_SC: { id: NaiveSc; label: string }[] = [
  { id: 'happy', label: 'Happy path' },
  { id: 'crash', label: '💥 Crash after DB commit' },
  { id: 'kafka', label: '🔌 Kafka down' },
  { id: 'rollback', label: '↩ Publish, then rollback' },
];

function naiveFrames(sc: NaiveSc): Snap[] {
  const r = recorder();
  const ev = 'ticket.created #T-42';
  r.step({ lane: 'svc', code: 'createTicket(req)', narr: 'POST /tickets arrives at ticket-service. It must (1) save the ticket and (2) tell other services via Kafka — two independent systems.' });
  r.step({ lane: 'db', tx: 'open', code: 'BEGIN', narr: 'Open a DB transaction.' });
  r.step({ lane: 'db', code: 'ticketRepository.save(ticket)', tickets: ['T-42'], narr: 'INSERT the ticket row (not yet committed).' });
  if (sc === 'rollback') {
    r.step({ lane: 'kafka', code: 'kafkaTemplate.send("ticket.created", …)', kafka: [ev], narr: 'Publish to Kafka *inside* the transaction, before commit.' });
    r.step({ lane: 'consumer', code: 'notification-service consumes', effects: ['📧 "Ticket T-42 created"'], narr: 'notification-service already consumed the event and emailed the user.' });
    r.step({ lane: 'db', tx: 'rolledback', tickets: [], code: 'ROLLBACK (constraint violation)', narr: 'Then the commit fails and the transaction rolls back. The ticket never existed…' });
    r.step({ lane: 'none', code: '', narr: 'You announced a change that doesn\'t exist — a phantom event. Consumers acted on data the source of truth never committed.', verdict: { kind: 'bad', text: 'INCONSISTENT: event published, DB rolled back (phantom event)' } });
    return r.frames;
  }
  r.step({ lane: 'db', tx: 'committed', code: 'COMMIT', narr: 'Commit. The ticket is now durable in Postgres.' });
  if (sc === 'crash') {
    r.step({ lane: 'svc', code: '💥 JVM crash / pod killed', narr: 'The process dies between the DB commit and the Kafka publish.' });
    r.step({ lane: 'none', code: '', narr: 'The ticket exists but the event is lost forever. Downstream never finds out — no notification, no chat link.', verdict: { kind: 'bad', text: 'INCONSISTENT: DB has T-42, Kafka has nothing (lost event)' } });
    return r.frames;
  }
  if (sc === 'kafka') {
    r.step({ lane: 'kafka', code: 'kafkaTemplate.send(…) → TimeoutException', narr: 'Kafka is down. send() throws — but the DB has already committed. A try/catch can\'t un-commit it.' });
    r.step({ lane: 'none', code: '', narr: 'Retry in memory? If the pod restarts, the retry is gone too. There is no way to make two separate systems atomic with a plain try/catch.', verdict: { kind: 'bad', text: 'INCONSISTENT: DB committed, event lost' } });
    return r.frames;
  }
  r.step({ lane: 'kafka', code: 'kafkaTemplate.send("ticket.created", …)', kafka: [ev], narr: 'Publish ticket.created to Kafka.' });
  r.step({ lane: 'consumer', code: 'notification-service consumes', effects: ['📧 "Ticket T-42 created"'], narr: 'notification-service consumes and sends the notification.' });
  r.step({ lane: 'none', code: '', narr: 'Works — when nothing fails. Try the failure buttons: any failure between the two writes causes divergence.', verdict: { kind: 'warn', text: 'Consistent only by luck (no failure happened)' } });
  return r.frames;
}

type OutSc = 'happy' | 'crashTx' | 'kafka' | 'dup';
const OUT_SC: { id: OutSc; label: string }[] = [
  { id: 'happy', label: 'Happy path' },
  { id: 'crashTx', label: '💥 Crash before commit' },
  { id: 'kafka', label: '🔌 Kafka down' },
  { id: 'dup', label: '💥 Relay crash after publish' },
];

function outboxFrames(sc: OutSc, idem: boolean, cdc: boolean): Snap[] {
  const r = recorder();
  const id = 'evt-7f3a';
  const ev = `ticket.created #T-42 (eventId ${id})`;
  const relay = cdc ? 'Debezium (CDC)' : 'OutboxEventPoller';
  const read = cdc ? 'tails the Postgres WAL and sees the new outbox_events row' : 'runs on a schedule: SELECT … FROM outbox_events WHERE published = false';
  r.step({ lane: 'svc', code: '@Transactional createTicket(req)', narr: 'POST /tickets arrives. One @Transactional method — only ONE system (the DB) is written synchronously.' });
  r.step({ lane: 'db', tx: 'open', code: 'BEGIN', narr: 'Open a local DB transaction.' });
  r.step({ lane: 'db', code: 'ticketRepository.save(ticket)', tickets: ['T-42'], narr: 'INSERT the business row.' });
  r.step({ lane: 'db', code: 'outboxEventRepository.save(new OutboxEvent(…))', outbox: [{ id, published: false }], narr: 'INSERT an outbox_events row in the SAME transaction: the event to publish, with a unique eventId.' });
  if (sc === 'crashTx') {
    r.step({ lane: 'svc', code: '💥 crash before COMMIT', narr: 'The process dies before commit.' });
    r.step({ lane: 'db', tx: 'rolledback', tickets: [], outbox: [], code: 'ROLLBACK (automatic)', narr: 'Postgres rolls back both rows together.' });
    r.step({ lane: 'none', code: '', narr: 'Both commit or both roll back — you can never have a committed business change without its pending event.', verdict: { kind: 'ok', text: 'CONSISTENT: neither the ticket nor the event exists' } });
    return r.frames;
  }
  r.step({ lane: 'db', tx: 'committed', code: 'COMMIT', narr: 'COMMIT — ticket and pending event are durable together. The HTTP request can return now.' });
  r.step({ lane: 'relay', code: cdc ? 'Debezium connector' : '@Scheduled OutboxEventPoller', narr: `${relay} ${read}.` });
  if (sc === 'kafka') {
    r.step({ lane: 'kafka', code: 'kafkaTemplate.send(…) → TimeoutException', narr: 'Kafka is down. Publish fails — the outbox row simply stays published = false.' });
    r.step({ lane: 'relay', code: cdc ? 'connector retries from its offset' : 'next poll (5 s later)', narr: 'Events survive broker downtime: the relay retries on the next cycle.' });
  }
  r.step({ lane: 'kafka', code: 'kafkaTemplate.send(eventType, aggregateId, payload)', kafka: [ev], narr: 'Publish to Kafka (key = aggregateId keeps per-ticket order).' });
  if (sc === 'dup') {
    r.step({ lane: 'relay', code: '💥 relay crashes before mark-published', narr: 'The relay dies after publishing but before marking the row published.' });
    r.step({ lane: 'relay', code: 'restart → row still unpublished → publish again', kafka: [ev, ev], narr: 'On restart it republishes — a duplicate. So the guarantee is at-least-once, not exactly-once.' });
  }
  r.step({ lane: 'db', code: cdc ? 'connector commits WAL offset' : 'UPDATE outbox_events SET published = true', outbox: [{ id, published: true }], narr: 'Mark the outbox row published. Its lifecycle ends at Kafka.' });
  const deliveries = sc === 'dup' ? 2 : 1;
  for (let k = 0; k < deliveries; k++) {
    const s = r.get();
    if (idem && s.processed.includes(id)) {
      r.step({ lane: 'consumer', code: `processed_events contains ${id} → skip`, narr: `Duplicate delivery #${k + 1}: eventId ${id} is already in processed_events, so the consumer skips it.` });
    } else {
      r.step({
        lane: 'consumer',
        code: idem ? `check processed_events(${id}) → absent → send + INSERT (same tx)` : 'send notification (no dedupe)',
        processed: idem ? [...s.processed, id] : s.processed,
        effects: [...s.effects, '📧 "Ticket T-42 created"'],
        narr: idem ? `Delivery #${k + 1}: notification-service checks processed_events by eventId, sends the notification and records the id in the same transaction as the effect.` : `Delivery #${k + 1}: consumer sends the notification without checking.`,
      });
    }
  }
  const n = r.get().effects.length;
  r.step({
    lane: 'none', code: '',
    narr: n > 1 ? 'Without idempotency, at-least-once delivery means the user got two emails. Turn idempotency on.' : sc === 'dup' ? 'At-least-once delivery + idempotent consumer = effectively-once.' : 'The Kafka publish became a consequence of a committed row, not a competing write.',
    verdict: n > 1 ? { kind: 'bad', text: `DUPLICATE EFFECT: ${n} notifications for one ticket` } : { kind: 'ok', text: 'CONSISTENT: 1 ticket, 1 event, 1 notification' },
  });
  return r.frames;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (m) setR(m.matches);
  }, []);
  return r;
}

function usePlayer(frames: Snap[]) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= frames.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, frames.length - 1)), (reduced ? 800 : 1500) / speed);
    return () => clearTimeout(t);
  }, [playing, i, frames, speed, reduced]);
  return { i, setI, playing, setPlaying, speed, setSpeed };
}

function Controls({ p, n }: { p: ReturnType<typeof usePlayer>; n: number }) {
  return (
    <div class="outbox-animation-ctrl">
      <button type="button" aria-label="Step back" disabled={p.i === 0} onClick={() => { p.setPlaying(false); p.setI(Math.max(0, p.i - 1)); }}>◀</button>
      <button type="button" class="primary" onClick={() => { if (p.i >= n - 1) p.setI(0); p.setPlaying(!p.playing); }}>{p.playing ? '❚❚ Pause' : '▶ Play'}</button>
      <button type="button" aria-label="Step forward" disabled={p.i >= n - 1} onClick={() => { p.setPlaying(false); p.setI(Math.min(n - 1, p.i + 1)); }}>▶</button>
      <button type="button" onClick={() => { p.setPlaying(false); p.setI(0); }}>↺ Reset</button>
      <select aria-label="Speed" value={p.speed} onChange={(e) => p.setSpeed(Number((e.target as HTMLSelectElement).value))}>
        <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
      </select>
      <span class="count">{p.i + 1}/{n}</span>
    </div>
  );
}

function Stage({ s, outbox, relayName }: { s: Snap; outbox: boolean; relayName: string }) {
  const on = (l: Lane) => (s.lane === l ? ' on' : '');
  return (
    <div class="outbox-animation-stage">
      <div class={`lane${on('svc')}`}><b>ticket-service</b><code>{s.lane === 'svc' || s.lane === 'db' ? s.code : ' '}</code></div>
      <div class={`lane db${on('db')}`}>
        <b>Postgres <span class={`tx tx-${s.tx}`}>{s.tx === 'none' ? '' : s.tx === 'open' ? 'tx open' : s.tx}</span></b>
        <div class="tbl"><small>tickets</small>{s.tickets.length ? s.tickets.map((t) => <span class="row">{t}</span>) : <span class="empty">—</span>}</div>
        {outbox && (
          <div class="tbl"><small>outbox_events</small>{s.outbox.length ? s.outbox.map((o) => <span class={`row ${o.published ? 'pub' : 'unpub'}`}>{o.id} · {o.published ? 'published ✓' : 'published=false'}</span>) : <span class="empty">—</span>}</div>
        )}
      </div>
      {outbox && <div class={`lane${on('relay')}`}><b>{relayName}</b><code>{s.lane === 'relay' ? s.code : ' '}</code></div>}
      <div class={`lane${on('kafka')}`}>
        <b>Kafka · ticket.created</b>
        {s.lane === 'kafka' && <code>{s.code}</code>}
        <div class="msgs">{s.kafka.length ? s.kafka.map((m, k) => <span class="msg" key={k}>{m}</span>) : <span class="empty">no messages</span>}</div>
      </div>
      <div class={`lane${on('consumer')}`}>
        <b>notification-service</b>
        {s.lane === 'consumer' && <code>{s.code}</code>}
        {outbox && <div class="tbl"><small>processed_events</small>{s.processed.length ? s.processed.map((p) => <span class="row">{p}</span>) : <span class="empty">—</span>}</div>}
        <div class="msgs">{s.effects.map((e, k) => <span class="fx" key={k}>{e}</span>)}</div>
      </div>
    </div>
  );
}

export default function OutboxAnimation() {
  const [nsc, setNsc] = useState<NaiveSc>('happy');
  const [osc, setOsc] = useState<OutSc>('happy');
  const [idem, setIdem] = useState(true);
  const [cdc, setCdc] = useState(false);
  const nf = useMemo(() => naiveFrames(nsc), [nsc]);
  const of = useMemo(() => outboxFrames(osc, idem, cdc), [osc, idem, cdc]);
  const np = usePlayer(nf);
  const op = usePlayer(of);
  const ns = nf[Math.min(np.i, nf.length - 1)];
  const os = of[Math.min(op.i, of.length - 1)];

  return (
    <section class="outbox-animation" aria-label="Dual-write versus transactional outbox">
      <div class="outbox-animation-grid">
        <article class="outbox-animation-panel naive">
          <h4>(a) Naive dual-write <small>DB commit, then Kafka publish</small></h4>
          <div class="outbox-animation-sc" role="group" aria-label="Failure injection (dual-write)">
            {NAIVE_SC.map((x) => (
              <button type="button" key={x.id} aria-pressed={nsc === x.id} class={nsc === x.id ? 'on' : ''} onClick={() => setNsc(x.id)}>{x.label}</button>
            ))}
          </div>
          <Stage s={ns} outbox={false} relayName="" />
          {ns.verdict && <div class={`outbox-animation-verdict ${ns.verdict.kind}`}>{ns.verdict.text}</div>}
          <Controls p={np} n={nf.length} />
          <p class="outbox-animation-narr" aria-live="polite">{ns.narr}</p>
        </article>

        <article class="outbox-animation-panel good">
          <h4>(b) Transactional Outbox <small>one local tx + relay</small></h4>
          <div class="outbox-animation-sc" role="group" aria-label="Failure injection (outbox)">
            {OUT_SC.map((x) => (
              <button type="button" key={x.id} aria-pressed={osc === x.id} class={osc === x.id ? 'on' : ''} onClick={() => setOsc(x.id)}>{x.label}</button>
            ))}
          </div>
          <div class="outbox-animation-toggles">
            <label><input type="checkbox" checked={idem} onChange={(e) => setIdem((e.target as HTMLInputElement).checked)} /> Consumer idempotency (dedupe by eventId)</label>
            <label>Relay{' '}
              <select value={cdc ? 'cdc' : 'poll'} onChange={(e) => setCdc((e.target as HTMLSelectElement).value === 'cdc')}>
                <option value="poll">Poller (scheduled)</option>
                <option value="cdc">CDC (Debezium)</option>
              </select>
            </label>
          </div>
          <Stage s={os} outbox relayName={cdc ? 'Debezium (CDC)' : 'OutboxEventPoller'} />
          {os.verdict && <div class={`outbox-animation-verdict ${os.verdict.kind}`}>{os.verdict.text}</div>}
          <Controls p={op} n={of.length} />
          <p class="outbox-animation-narr" aria-live="polite">{os.narr}</p>
        </article>
      </div>
      <p class="outbox-animation-key">
        <b>Takeaway:</b> outbox gives atomicity between state and event (no lost or phantom events); delivery is <b>at-least-once</b>, so consumers must be idempotent — a <code>processed_events</code> table keyed by eventId, or a business key (e.g. one ticket per conversationId) — to get effectively-once.
      </p>
    </section>
  );
}
