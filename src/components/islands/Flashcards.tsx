/** @jsxImportSource preact */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './Flashcards.css';

export interface FlashCard {
  front: string;
  back: string;
}
export interface FlashcardsProps {
  cards?: FlashCard[];
  title?: string;
}

const DEMO: FlashCard[] = [
  {
    front: 'What does **HashMap** do when two keys land in the same bucket?',
    back: 'It chains them in a linked list.\n\nWhen a bucket holds more than **8** entries (and capacity ≥ 64) the list is turned into a red-black tree, so lookup becomes `O(log n)` instead of `O(n)`.',
  },
  {
    front: 'Transactional **Outbox** in one sentence?',
    back: 'Write the business row *and* an `outbox_events` row in the **same** local transaction; a separate relay publishes the outbox row to Kafka and marks it published.\n\n- Delivery is at-least-once\n- Consumers must be idempotent',
  },
  {
    front: '`mock()` vs `spy()` in Mockito?',
    back: '- `mock()` — every method returns a default (`0`, `null`, `false`, empty) until stubbed\n- `spy()` — wraps a real object; real methods run unless stubbed\n\nStub a spy with `doReturn(x).when(spy).method()` to avoid calling the real method.',
  },
  {
    front: 'The four **Coffman** conditions for deadlock?',
    back: '1. Mutual exclusion\n2. Hold and wait\n3. No preemption\n4. Circular wait\n\nBreak *any one* and deadlock is impossible — lock ordering breaks circular wait.',
  },
  {
    front: 'Why can\'t `WHERE b = ?` use a composite index on `(a, b)`?',
    back: 'The index is sorted by `a` first, then `b` within each `a`. Values of `b` are scattered across the whole index, so there is no contiguous range to seek to — the **leftmost-prefix** rule.',
  },
  {
    front: 'Kafka: what happens when a consumer group has more consumers than partitions?',
    back: 'Each partition is owned by exactly **one** consumer in the group, so the extra consumers sit **idle**. Max useful parallelism = number of partitions.',
  },
];

/* ---------- minimal safe markdown renderer ---------- */
function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function inline(raw: string): string {
  const codes: string[] = [];
  let s = raw.replace(/`([^`]+)`/g, (_m, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code>${esc(codes[Number(i)])}</code>`);
  return s;
}
export function renderMarkdown(md: string): string {
  const lines = (md || '').replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;
  let fence: string[] | null = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.type}>`);
    list = null;
  };
  for (const line of lines) {
    if (fence) {
      if (/^\s*```/.test(line)) {
        out.push(`<pre><code>${esc(fence.join('\n'))}</code></pre>`);
        fence = null;
      } else fence.push(line);
      continue;
    }
    if (/^\s*```/.test(line)) {
      flushPara();
      flushList();
      fence = [];
      continue;
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push((ul || ol)![1]);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  if (fence) out.push(`<pre><code>${esc(fence.join('\n'))}</code></pre>`);
  flushPara();
  flushList();
  return out.join('');
}

function shuffled(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Mark = 'got' | 'again';

export default function Flashcards(props: FlashcardsProps) {
  const cards = props.cards && props.cards.length ? props.cards : DEMO;
  const [order, setOrder] = useState<number[]>(() => cards.map((_, i) => i));
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [marks, setMarks] = useState<Record<number, Mark>>({});
  const [announce, setAnnounce] = useState('');
  const touch = useRef<{ x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOrder(cards.map((_, i) => i));
    setPos(0);
    setFlipped(false);
    setMarks({});
  }, [cards]);

  const done = pos >= order.length;
  const idx = order[Math.min(pos, order.length - 1)];
  const card = cards[idx];
  const got = Object.values(marks).filter((m) => m === 'got').length;
  const again = Object.values(marks).filter((m) => m === 'again').length;
  const frontHtml = useMemo(() => renderMarkdown(card?.front ?? ''), [card]);
  const backHtml = useMemo(() => renderMarkdown(card?.back ?? ''), [card]);

  const go = (d: number) => {
    const n = Math.max(0, Math.min(order.length - 1, pos + d));
    if (n === pos && !done) return;
    setPos(done && d < 0 ? order.length - 1 : n);
    setFlipped(false);
    setAnnounce(`Card ${Math.min(n, order.length - 1) + 1} of ${order.length}, front side`);
  };
  const flip = () => {
    if (done) return;
    setFlipped((f) => {
      setAnnounce(!f ? 'Showing answer' : 'Showing question');
      return !f;
    });
  };
  const mark = (m: Mark) => {
    if (done) return;
    setMarks((prev) => ({ ...prev, [idx]: m }));
    if (m === 'again' && !order.slice(pos + 1).includes(idx)) {
      setOrder((o) => [...o, idx]);
    }
    setFlipped(false);
    setPos((p) => p + 1);
    setAnnounce(m === 'got' ? 'Marked as got it. Next card.' : 'Marked again; it will come back later. Next card.');
  };
  const doShuffle = () => {
    setOrder(shuffled(cards.length));
    setPos(0);
    setFlipped(false);
    setMarks({});
    setAnnounce('Deck shuffled. Score reset.');
  };
  const restart = (onlyMissed: boolean) => {
    const missed = cards.map((_, i) => i).filter((i) => marks[i] !== 'got');
    setOrder(onlyMissed && missed.length ? missed : cards.map((_, i) => i));
    setPos(0);
    setFlipped(false);
    if (!onlyMissed) setMarks({});
    setAnnounce('Restarted.');
    setTimeout(() => cardRef.current?.focus(), 0);
  };

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if ((e.key === ' ' || e.key === 'Enter') && t === cardRef.current) {
      e.preventDefault();
      flip();
    }
  };
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = { x: p.clientX, y: p.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - s.x;
    const dy = p.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(dx < 0 ? 1 : -1);
    }
  };

  const total = cards.length;
  const pct = Math.round((got / total) * 100);

  return (
    <section class="flashcards" aria-label={props.title || 'Flashcards'} onKeyDown={onKey}>
      <div class="flashcards-top">
        <div class="flashcards-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={got} aria-label="Cards known">
          <span style={{ width: `${pct}%` }} />
        </div>
        <div class="flashcards-meta">
          <span>{done ? 'Session complete' : `Card ${pos + 1} / ${order.length}`}</span>
          <span class="flashcards-score">
            <b class="ok">✓ {got}</b> <b class="again">↺ {again}</b> <span class="muted">of {total}</span>
          </span>
        </div>
      </div>

      {!done ? (
        <div
          ref={cardRef}
          class={`flashcards-card${flipped ? ' is-flipped' : ''}`}
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label={flipped ? 'Answer side. Press Space or Enter to show the question.' : 'Question side. Press Space or Enter to reveal the answer.'}
          onClick={flip}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div class="flashcards-inner">
            <div class="flashcards-face flashcards-front" aria-hidden={flipped}>
              <span class="flashcards-tag">Question</span>
              <div class="flashcards-md" dangerouslySetInnerHTML={{ __html: frontHtml }} />
              <span class="flashcards-hint">Tap / Space to flip</span>
            </div>
            <div class="flashcards-face flashcards-back" aria-hidden={!flipped}>
              <span class="flashcards-tag">Answer</span>
              <div class="flashcards-md" dangerouslySetInnerHTML={{ __html: backHtml }} />
            </div>
          </div>
        </div>
      ) : (
        <div class="flashcards-done">
          <p class="flashcards-big">
            {got} / {total} known
          </p>
          <p class="muted">{again ? `${total - got} card(s) still need review.` : 'Every card marked “Got it”.'}</p>
          <div class="flashcards-row">
            {total - got > 0 && (
              <button type="button" class="flashcards-btn primary" onClick={() => restart(true)}>
                Review missed
              </button>
            )}
            <button type="button" class="flashcards-btn" onClick={() => restart(false)}>
              Restart all
            </button>
          </div>
        </div>
      )}

      {!done && (
        <div class="flashcards-row flashcards-mark">
          <button type="button" class="flashcards-btn again" onClick={() => mark('again')} disabled={!flipped} title="Show this card again later">
            ↺ Again
          </button>
          <button type="button" class="flashcards-btn ok" onClick={() => mark('got')} disabled={!flipped}>
            ✓ Got it
          </button>
        </div>
      )}
      <div class="flashcards-row flashcards-nav">
        <button type="button" class="flashcards-btn" onClick={() => go(-1)} disabled={pos === 0} aria-label="Previous card">
          ◀ Prev
        </button>
        <button type="button" class="flashcards-btn" onClick={doShuffle} aria-label="Shuffle deck and reset score">
          ⤮ Shuffle
        </button>
        <button type="button" class="flashcards-btn" onClick={() => go(1)} disabled={done || pos >= order.length - 1} aria-label="Next card">
          Next ▶
        </button>
      </div>
      <p class="flashcards-live" aria-live="polite">
        {announce}
      </p>
    </section>
  );
}
