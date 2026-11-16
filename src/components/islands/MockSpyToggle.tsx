/** @jsxImportSource preact */
import { useEffect, useMemo, useState } from 'preact/hooks';
import './MockSpyToggle.css';

type Kind = 'mock' | 'spy';
const STUBS = [
  { id: 'none', code: '// no stubbing' },
  { id: 'whenSize', code: 'when(list.size()).thenReturn(100);' },
  { id: 'doSize', code: 'doReturn(100).when(list).size();' },
  { id: 'whenGet', code: 'when(list.get(0)).thenReturn("x");' },
  { id: 'doGet', code: 'doReturn("x").when(list).get(0);' },
] as const;
type StubId = (typeof STUBS)[number]['id'];
const VERIFIES = [
  { id: 'once', code: 'verify(list).add("a");' },
  { id: 'twice', code: 'verify(list, times(2)).add("a");' },
  { id: 'never', code: 'verify(list, never()).clear();' },
  { id: 'atLeast', code: 'verify(list, atLeastOnce()).size();' },
  { id: 'noMore', code: 'verify(list).add("a");\nverifyNoMoreInteractions(list);' },
] as const;
type VerId = (typeof VERIFIES)[number]['id'];

interface Line { code: string; result?: string; kind?: 'ok' | 'err' | 'info' | 'warn'; note: string }
interface Frame { upto: number; backing: string[] | null; calls: string[]; stub: string | null; narr: string }

function build(kind: Kind, stub: StubId, ver: VerId): { lines: Line[]; frames: Frame[] } {
  const lines: Line[] = [];
  const frames: Frame[] = [];
  let backing: string[] | null = kind === 'spy' ? [] : null;
  const calls: string[] = [];
  let stubbed: { m: 'size' | 'get'; v: string } | null = null;
  const snap = (narr: string) => frames.push({ upto: lines.length - 1, backing: backing ? [...backing] : null, calls: [...calls], stub: stubbed ? `${stubbed.m}() → ${stubbed.v}` : null, narr });
  const add = (l: Line) => { lines.push(l); snap(l.note); };

  add({
    code: kind === 'mock' ? 'List<String> list = mock(List.class);' : 'List<String> list = spy(new ArrayList<>());',
    kind: 'info', result: kind === 'mock' ? 'proxy, no real object' : 'wraps a real ArrayList',
    note: kind === 'mock' ? 'mock(): a generated proxy. No real behaviour — every un-stubbed method returns a default (0, null, false, empty).' : 'spy(): wraps a REAL ArrayList. Un-stubbed calls run the real method; Mockito still records every call.',
  });

  // stubbing
  const s = STUBS.find((x) => x.id === stub)!;
  if (stub !== 'none') {
    const isWhen = stub.startsWith('when');
    const m = stub.endsWith('Size') ? 'size' : 'get';
    const v = m === 'size' ? '100' : '"x"';
    if (isWhen && kind === 'spy' && m === 'get') {
      add({ code: s.code, kind: 'err', result: 'IndexOutOfBoundsException', note: 'when(spy.get(0)) evaluates spy.get(0) FIRST — that is the real ArrayList.get(0) on an empty list → IndexOutOfBoundsException: Index 0 out of bounds for length 0. The test dies before stubbing. Use doReturn("x").when(spy).get(0).' });
      return { lines, frames };
    }
    if (isWhen && kind === 'spy') {
      add({ code: s.code, kind: 'warn', result: 'stubbed (real size() ran once)', note: 'when(spy.size()) calls the REAL size() first (returns 0, harmless here — but a real method with side effects would run). Then the return value is replaced by 100.' });
    } else if (isWhen) {
      add({ code: s.code, kind: 'ok', result: 'stubbed', note: `On a mock, list.${m}${m === 'get' ? '(0)' : '()'} inside when() just returns a default and is recorded as the call to stub. Fine for mocks.` });
    } else {
      add({ code: s.code, kind: 'ok', result: 'stubbed (no real call)', note: 'doReturn(..).when(x).method() never invokes the real method — the safe way to stub spies (and void methods use doThrow/doNothing the same way).' });
    }
    stubbed = { m, v };
  } else {
    add({ code: s.code, kind: 'info', note: 'No stubbing: we will see the raw default/real behaviour.' });
  }

  // calls
  calls.push('add("a")');
  if (backing) {
    backing.push('a');
    add({ code: 'list.add("a");', kind: 'ok', result: 'true', note: 'Spy: real ArrayList.add runs → returns true, the list now holds ["a"].' });
  } else add({ code: 'list.add("a");', kind: 'info', result: 'false', note: 'Mock: add() does nothing and returns the boolean default false. Nothing is stored anywhere.' });

  calls.push('size()');
  if (stubbed?.m === 'size') add({ code: 'list.size();', kind: 'ok', result: '100', note: `Stubbed: returns 100${backing ? ` even though the real list has ${backing.length} element(s)` : ''}.` });
  else if (backing) add({ code: 'list.size();', kind: 'ok', result: String(backing.length), note: 'Spy: real size() → 1.' });
  else add({ code: 'list.size();', kind: 'info', result: '0', note: 'Mock: int default → 0 (even though we "added" an element).' });

  calls.push('get(0)');
  if (stubbed?.m === 'get') add({ code: 'list.get(0);', kind: 'ok', result: '"x"', note: 'Stubbed: returns "x".' });
  else if (backing) add({ code: 'list.get(0);', kind: 'ok', result: '"a"', note: 'Spy: real get(0) → "a".' });
  else add({ code: 'list.get(0);', kind: 'info', result: 'null', note: 'Mock: object default → null (no exception — there is no real list to be out of bounds).' });

  // verify (stubbing calls inside when() are not counted by verify)
  const addCount = calls.filter((c) => c === 'add("a")').length;
  const v = VERIFIES.find((x) => x.id === ver)!;
  if (ver === 'once') add({ code: v.code, kind: addCount === 1 ? 'ok' : 'err', result: addCount === 1 ? 'PASS' : 'FAIL', note: 'verify(x) = times(1): add("a") was called exactly once → passes.' });
  else if (ver === 'twice') add({ code: v.code, kind: 'err', result: 'FAIL', note: `TooFewActualInvocations: list.add("a") — Wanted 2 times, but was ${addCount} time.` });
  else if (ver === 'never') add({ code: v.code, kind: 'ok', result: 'PASS', note: 'clear() was never called → passes.' });
  else if (ver === 'atLeast') add({ code: v.code, kind: 'ok', result: 'PASS', note: 'size() was called once by the test (the call inside when(...) is consumed by stubbing, not counted).' });
  else add({ code: v.code, kind: 'err', result: 'FAIL', note: 'NoInteractionsWanted: add("a") was verified, but size() and get(0) were not. verifyNoMoreInteractions fails on any unverified call — use sparingly, it makes tests brittle.' });
  return { lines, frames };
}

const CARDS: [string, string, string][] = [
  ['@Mock', 'Pure Mockito', 'Creates a mock (all defaults). Needs MockitoExtension / openMocks. Use for collaborators you want fully faked.'],
  ['@Spy', 'Pure Mockito', 'Wraps a real instance (field initialiser or no-arg constructor). Real methods run unless stubbed — stub with doReturn().'],
  ['@InjectMocks', 'Pure Mockito', 'Creates the class under test and injects the @Mock/@Spy fields into it (constructor → setter → field). No Spring context.'],
  ['@MockBean', 'Spring Boot test', 'Adds/replaces a bean in the Spring ApplicationContext with a Mockito mock (@SpringBootTest, @WebMvcTest). Slower; changes the context cache key. Deprecated in Boot 3.4 for @MockitoBean.'],
];

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (m) setR(m.matches); }, []);
  return r;
}

export default function MockSpyToggle() {
  const [kind, setKind] = useState<Kind>('mock');
  const [stub, setStub] = useState<StubId>('none');
  const [ver, setVer] = useState<VerId>('once');
  const { lines, frames } = useMemo(() => build(kind, stub, ver), [kind, stub, ver]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= frames.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, frames.length - 1)), (reduced ? 900 : 1400) / speed);
    return () => clearTimeout(t);
  }, [playing, i, frames, speed, reduced]);
  const f = frames[Math.min(i, frames.length - 1)];

  return (
    <section class="mock-spy-toggle" aria-label="Mockito mock versus spy">
      <div class="mock-spy-toggle-seg" role="group" aria-label="Test double type">
        <button type="button" aria-pressed={kind === 'mock'} class={kind === 'mock' ? 'on' : ''} onClick={() => setKind('mock')}>mock(List.class)</button>
        <button type="button" aria-pressed={kind === 'spy'} class={kind === 'spy' ? 'on' : ''} onClick={() => setKind('spy')}>spy(new ArrayList&lt;&gt;())</button>
      </div>
      <div class="mock-spy-toggle-pick">
        <label>Stubbing
          <select value={stub} onChange={(e) => setStub((e.target as HTMLSelectElement).value as StubId)}>
            {STUBS.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
          </select>
        </label>
        <label>Verify
          <select value={ver} onChange={(e) => setVer((e.target as HTMLSelectElement).value as VerId)}>
            {VERIFIES.map((s) => <option key={s.id} value={s.id}>{s.code.replace('\n', ' ')}</option>)}
          </select>
        </label>
      </div>

      <div class="mock-spy-toggle-main">
        <ol class="mock-spy-toggle-code" aria-label="Test code">
          {lines.map((l, k) => (
            <li key={k} class={`${k <= f.upto ? 'run' : ''}${k === f.upto ? ' cur' : ''}`}>
              <code>{l.code}</code>
              {k <= f.upto && l.result && <span class={`res ${l.kind}`}>→ {l.result}</span>}
            </li>
          ))}
        </ol>
        <div class="mock-spy-toggle-side">
          <div class="box">
            <small>Real object behind <code>list</code></small>
            {f.backing ? <code class="arr">ArrayList {JSON.stringify(f.backing)}</code> : <span class="muted">none — a mock is just a recorder</span>}
          </div>
          <div class="box">
            <small>Stubs</small>
            {f.stub ? <code>{f.stub}</code> : <span class="muted">—</span>}
          </div>
          <div class="box">
            <small>Recorded invocations (for verify)</small>
            {f.calls.length ? f.calls.map((c, k) => <code key={k} class="call">{c}</code>) : <span class="muted">—</span>}
          </div>
        </div>
      </div>

      <div class="mock-spy-toggle-ctrl">
        <button type="button" aria-label="Step back" disabled={i === 0} onClick={() => { setPlaying(false); setI(Math.max(0, i - 1)); }}>◀</button>
        <button type="button" class="primary" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying(!playing); }}>{playing ? '❚❚ Pause' : '▶ Run'}</button>
        <button type="button" aria-label="Step forward" disabled={i >= frames.length - 1} onClick={() => { setPlaying(false); setI(Math.min(frames.length - 1, i + 1)); }}>▶</button>
        <button type="button" onClick={() => { setPlaying(false); setI(0); }}>↺ Reset</button>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
          <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select>
        <span class="count">line {f.upto + 1}/{lines.length}</span>
      </div>
      <p class="mock-spy-toggle-narr" aria-live="polite">{f.narr}</p>

      <div class="mock-spy-toggle-cards">
        {CARDS.map(([t, scope, d]) => (
          <div key={t} class="card">
            <b>{t}</b>
            <small>{scope}</small>
            <span>{d}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
