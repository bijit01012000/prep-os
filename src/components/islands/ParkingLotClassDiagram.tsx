import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './ParkingLotClassDiagram.css';

type Kind = 'class' | 'abstract' | 'interface' | 'singleton';
type Cls = {
  id: string;
  kind: Kind;
  group: string;
  x: number;
  y: number;
  w?: number;
  pattern?: string;
  resp: string[];
  fields: string[];
  methods: string[];
};
type RelKind = 'inherit' | 'realize' | 'compose' | 'aggregate' | 'assoc' | 'depend';
type Edge = { from: string; to: string; kind: RelKind; label?: string; via?: [number, number][] };

const H = 50;
const DW = 150;

const CLASSES: Cls[] = [
  { id: 'EntryGate', kind: 'class', group: 'Gates & Ticket', x: 20, y: 40,
    resp: ['Accepts an arriving vehicle', 'Asks the allocation strategy for a spot', 'Issues a Ticket'],
    fields: ['private final String gateId;', 'private final SpotAllocationStrategy allocator;'],
    methods: ['public Ticket processEntry(Vehicle v)'], pattern: 'Strategy (client of SpotAllocationStrategy)' },
  { id: 'Ticket', kind: 'class', group: 'Gates & Ticket', x: 270, y: 40,
    resp: ['Immutable record of one parking session', 'Input to pricing at exit'],
    fields: ['private final String ticketId;', 'private final Vehicle vehicle;', 'private final ParkingSpot spot;', 'private final Instant entryTime;', 'private TicketStatus status; // ACTIVE, PAID'],
    methods: ['public Duration durationUntil(Instant exit)', 'public void markPaid()'], pattern: 'Value object' },
  { id: 'ParkingLot', kind: 'singleton', group: 'Core', x: 535, y: 40,
    resp: ['Single entry point to the whole facility', 'Owns floors and gates', 'Thread-safe global access'],
    fields: ['private static volatile ParkingLot instance;', 'private final List<ParkingFloor> floors;', 'private final List<EntryGate> entryGates;', 'private final List<ExitGate> exitGates;'],
    methods: ['public static ParkingLot getInstance()', 'public List<ParkingFloor> getFloors()', 'public boolean isFull(VehicleType t)'],
    pattern: 'Singleton (double-checked locking or enum holder)' },
  { id: 'DisplayBoard', kind: 'class', group: 'Observer', x: 800, y: 40,
    resp: ['Shows free-spot counts per type', 'Reacts to spot changes — never polls'],
    fields: ['private final Map<SpotType, Integer> free;'],
    methods: ['public void onSpotChanged(SpotType t, int freeCount) // SpotObserver', 'public void render()'],
    pattern: 'Observer (implements SpotObserver; floor is the subject)' },
  { id: 'ExitGate', kind: 'class', group: 'Gates & Ticket', x: 1050, y: 40,
    resp: ['Scans the ticket', 'Computes fee via PricingStrategy', 'Collects payment via PaymentStrategy', 'Frees the spot'],
    fields: ['private final PricingStrategy pricing;', 'private PaymentStrategy payment; // chosen per customer'],
    methods: ['public Receipt processExit(Ticket t, PaymentStrategy p)'], pattern: 'Strategy (pricing + payment)' },

  { id: 'SpotAllocationStrategy', kind: 'interface', group: 'Strategies', x: 0, y: 190, w: 200,
    resp: ['Decides WHICH free spot a vehicle gets', 'Swap policy without touching gates: nearest-first, floor-balanced, EV-priority'],
    fields: [], methods: ['Optional<ParkingSpot> findSpot(Vehicle v, List<ParkingFloor> floors);'],
    pattern: 'Strategy' },
  { id: 'Vehicle', kind: 'abstract', group: 'Vehicles', x: 270, y: 190,
    resp: ['Identity (licence plate) and type of vehicle', 'Lets spots decide fit without instanceof chains'],
    fields: ['protected final String plate;', 'protected final VehicleType type;'],
    methods: ['public abstract VehicleType getType()'], pattern: 'Inheritance hierarchy (could be a Factory for creation)' },
  { id: 'ParkingFloor', kind: 'class', group: 'Core', x: 535, y: 190,
    resp: ['Owns the spots of one level', 'Finds a free spot that fits', 'Notifies observers when occupancy changes'],
    fields: ['private final int level;', 'private final Map<SpotType, Deque<ParkingSpot>> freeSpots;', 'private final List<SpotObserver> observers;'],
    methods: ['public Optional<ParkingSpot> getFreeSpot(VehicleType t)', 'public void addObserver(SpotObserver o)', 'private void notifyObservers(SpotType t)'],
    pattern: 'Observer (subject)' },
  { id: 'PricingStrategy', kind: 'interface', group: 'Strategies', x: 790, y: 190, w: 170,
    resp: ['Turns a Ticket into an amount', 'Hourly, flat, weekend or dynamic pricing — pluggable'],
    fields: [], methods: ['BigDecimal calculate(Ticket t, Instant exitTime);'], pattern: 'Strategy' },
  { id: 'PaymentStrategy', kind: 'interface', group: 'Strategies', x: 1030, y: 190, w: 180,
    resp: ['Abstracts how money is collected', 'New method = new class, ExitGate unchanged (Open/Closed)'],
    fields: [], methods: ['PaymentResult pay(BigDecimal amount);'], pattern: 'Strategy' },

  { id: 'Car', kind: 'class', group: 'Vehicles', x: 20, y: 330, w: 120, resp: ['Fits Compact / Large / Electric (if EV)'], fields: [], methods: ['public VehicleType getType() { return CAR; }'] },
  { id: 'Truck', kind: 'class', group: 'Vehicles', x: 165, y: 330, w: 120, resp: ['Needs a LargeSpot'], fields: [], methods: ['public VehicleType getType() { return TRUCK; }'] },
  { id: 'Motorbike', kind: 'class', group: 'Vehicles', x: 310, y: 330, w: 130, resp: ['Fits a MotorbikeSpot (or any larger spot if policy allows)'], fields: [], methods: ['public VehicleType getType() { return MOTORBIKE; }'] },
  { id: 'ParkingSpot', kind: 'abstract', group: 'Spots', x: 535, y: 330,
    resp: ['One physical spot: id, type, occupant', 'Atomic park/unpark (no double allocation)', 'Decides canFit(vehicle)'],
    fields: ['protected final String spotId;', 'protected final SpotType type;', 'private Vehicle vehicle; // null when free'],
    methods: ['public abstract boolean canFit(Vehicle v)', 'public synchronized boolean park(Vehicle v)', 'public synchronized void unpark()', 'public boolean isFree()'],
    pattern: 'Template / polymorphism (subclasses define canFit)' },
  { id: 'CardPayment', kind: 'class', group: 'Strategies', x: 760, y: 330, w: 130, resp: ['Charges a card via gateway'], fields: [], methods: ['public PaymentResult pay(BigDecimal amount)'] },
  { id: 'CashPayment', kind: 'class', group: 'Strategies', x: 905, y: 330, w: 130, resp: ['Accepts cash, returns change'], fields: [], methods: ['public PaymentResult pay(BigDecimal amount)'] },
  { id: 'UpiPayment', kind: 'class', group: 'Strategies', x: 1050, y: 330, resp: ['Generates UPI intent / QR, awaits callback'], fields: ['private final String vpa;'], methods: ['public PaymentResult pay(BigDecimal amount)'] },

  { id: 'CompactSpot', kind: 'class', group: 'Spots', x: 300, y: 470, w: 130, resp: ['Cars and motorbikes'], fields: [], methods: ['public boolean canFit(Vehicle v)'] },
  { id: 'LargeSpot', kind: 'class', group: 'Spots', x: 445, y: 470, w: 130, resp: ['Trucks, vans, cars'], fields: [], methods: ['public boolean canFit(Vehicle v)'] },
  { id: 'MotorbikeSpot', kind: 'class', group: 'Spots', x: 590, y: 470, w: 145, resp: ['Two-wheelers only'], fields: [], methods: ['public boolean canFit(Vehicle v)'] },
  { id: 'ElectricSpot', kind: 'class', group: 'Spots', x: 750, y: 470, w: 140, resp: ['EVs; has a charger'], fields: ['private final Charger charger;'], methods: ['public boolean canFit(Vehicle v)', 'public void startCharging()'] },
];
const BY_ID: Record<string, Cls> = Object.fromEntries(CLASSES.map((c) => [c.id, c]));
const wOf = (c: Cls) => c.w ?? DW;
const cx = (c: Cls) => c.x + wOf(c) / 2;

const EDGES: Edge[] = [
  { from: 'ParkingLot', to: 'ParkingFloor', kind: 'compose', label: '1..*' },
  { from: 'ParkingLot', to: 'EntryGate', kind: 'compose', label: '1..*', via: [[560, 40], [560, 16], [95, 16]] },
  { from: 'ParkingLot', to: 'ExitGate', kind: 'compose', label: '1..*', via: [[660, 40], [660, 16], [1125, 16]] },
  { from: 'ParkingFloor', to: 'ParkingSpot', kind: 'compose', label: '1..*' },
  { from: 'ParkingFloor', to: 'DisplayBoard', kind: 'aggregate', label: 'observers *' },
  { from: 'ParkingSpot', to: 'Vehicle', kind: 'assoc', label: '0..1' },
  { from: 'Ticket', to: 'Vehicle', kind: 'assoc', label: '1' },
  { from: 'Ticket', to: 'ParkingSpot', kind: 'assoc', label: '1' },
  { from: 'EntryGate', to: 'Ticket', kind: 'depend', label: '«creates»' },
  { from: 'EntryGate', to: 'SpotAllocationStrategy', kind: 'assoc' },
  { from: 'ExitGate', to: 'PricingStrategy', kind: 'assoc' },
  { from: 'ExitGate', to: 'PaymentStrategy', kind: 'assoc' },
  ...['Car', 'Truck', 'Motorbike'].map((c): Edge => ({ from: c, to: 'Vehicle', kind: 'inherit' })),
  ...['CompactSpot', 'LargeSpot', 'MotorbikeSpot', 'ElectricSpot'].map((c): Edge => ({ from: c, to: 'ParkingSpot', kind: 'inherit' })),
  ...['CardPayment', 'CashPayment', 'UpiPayment'].map((c): Edge => ({ from: c, to: 'PaymentStrategy', kind: 'realize' })),
];

const REL_TEXT: Record<RelKind, [string, string]> = {
  inherit: ['extends', 'is extended by'],
  realize: ['implements', 'is implemented by'],
  compose: ['owns (composition, lifecycle bound)', 'is owned by (composition)'],
  aggregate: ['holds (aggregation, independent lifecycle)', 'is held by (aggregation)'],
  assoc: ['references (association)', 'is referenced by (association)'],
  depend: ['uses / creates (dependency)', 'is created / used by (dependency)'],
};

const FLOW: { ids: string[]; text: string }[] = [
  { ids: ['Car', 'Vehicle', 'EntryGate'], text: 'Car KA-01-AB-1234 arrives. EntryGate.processEntry(car) is called.' },
  { ids: ['EntryGate', 'SpotAllocationStrategy'], text: 'The gate does not pick a spot itself — it delegates to SpotAllocationStrategy.findSpot(car, floors) (e.g. NearestFirst).' },
  { ids: ['SpotAllocationStrategy', 'ParkingLot', 'ParkingFloor'], text: 'The strategy walks ParkingLot.getInstance().getFloors() and asks each floor for a free spot of a fitting type.' },
  { ids: ['ParkingFloor', 'ParkingSpot', 'CompactSpot'], text: 'Floor 1 returns CompactSpot F1-C07: canFit(car) = true, then park(car) — synchronized so two gates cannot grab the same spot.' },
  { ids: ['ParkingFloor', 'DisplayBoard'], text: 'Occupancy changed → floor notifies its observers: DisplayBoard.onSpotChanged(COMPACT, 10). No polling.' },
  { ids: ['EntryGate', 'Ticket', 'Vehicle', 'ParkingSpot'], text: 'EntryGate creates Ticket T-1001 {car, F1-C07, 10:00} and hands it to the driver.' },
  { ids: ['ExitGate', 'Ticket'], text: 'At 13:00 the driver scans T-1001 at ExitGate.processExit(ticket, upi).' },
  { ids: ['ExitGate', 'PricingStrategy'], text: 'PricingStrategy.calculate(ticket, 13:00): 3 h × ₹40 (compact rate) = ₹120. Swap to weekend pricing without editing ExitGate.' },
  { ids: ['ExitGate', 'PaymentStrategy', 'UpiPayment'], text: 'Driver chooses UPI → UpiPayment.pay(₹120) via the PaymentStrategy interface. Card/Cash would plug in identically.' },
  { ids: ['ParkingSpot', 'ParkingFloor', 'DisplayBoard', 'Ticket'], text: 'ticket.markPaid(); spot.unpark(); floor notifies DisplayBoard → COMPACT free 11. Flow complete.' },
];

function clip(c: Cls, tx: number, ty: number): [number, number] {
  const w = wOf(c);
  const x0 = c.x + w / 2, y0 = c.y + H / 2;
  const dx = tx - x0, dy = ty - y0;
  if (dx === 0 && dy === 0) return [x0, y0];
  const sx = dx === 0 ? Infinity : (w / 2) / Math.abs(dx);
  const sy = dy === 0 ? Infinity : (H / 2) / Math.abs(dy);
  const s = Math.min(sx, sy);
  return [x0 + dx * s, y0 + dy * s];
}

function edgePoints(e: Edge): [number, number][] {
  const a = BY_ID[e.from], b = BY_ID[e.to];
  if (e.via) {
    const last = e.via[e.via.length - 1];
    return [...e.via, [last[0], b.y]];
  }
  if (e.kind === 'inherit' || e.kind === 'realize') {
    const bus = b.y + H + 45;
    return [[cx(a), a.y], [cx(a), bus], [cx(b), bus], [cx(b), b.y + H]];
  }
  const p1 = clip(a, cx(b), b.y + H / 2);
  const p2 = clip(b, cx(a), a.y + H / 2);
  return [p1, p2];
}

const KIND_LABEL: Record<Kind, string> = { class: '', abstract: '«abstract»', interface: '«interface»', singleton: '«singleton»' };
const T = '︎';

function Markers({ p }: { p: string }) {
  const m = (suffix: string, cls: string) => (
    <>
      <marker id={`${p}-tri${suffix}`} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,1 L11,6 L1,11 Z" class={`plcd-m-hollow ${cls}`} />
      </marker>
      <marker id={`${p}-dia${suffix}`} viewBox="0 0 16 10" refX="1" refY="5" markerWidth="16" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,5 L8,1 L15,5 L8,9 Z" class={`plcd-m-solid ${cls}`} />
      </marker>
      <marker id={`${p}-odia${suffix}`} viewBox="0 0 16 10" refX="1" refY="5" markerWidth="16" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,5 L8,1 L15,5 L8,9 Z" class={`plcd-m-hollow ${cls}`} />
      </marker>
      <marker id={`${p}-arr${suffix}`} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,1 L11,6 L1,11" class={`plcd-m-open ${cls}`} />
      </marker>
    </>
  );
  return <defs>{m('', '')}{m('-hl', 'is-hl')}</defs>;
}

function edgeMarkers(kind: RelKind, p: string, hl: boolean) {
  const s = hl ? '-hl' : '';
  switch (kind) {
    case 'inherit':
    case 'realize':
      return { end: `url(#${p}-tri${s})` };
    case 'compose':
      return { start: `url(#${p}-dia${s})`, end: undefined };
    case 'aggregate':
      return { start: `url(#${p}-odia${s})` };
    default:
      return { end: `url(#${p}-arr${s})` };
  }
}

function Legend() {
  const rows: [RelKind, string][] = [
    ['inherit', 'Inheritance (extends)'],
    ['realize', 'Realization (implements)'],
    ['compose', 'Composition ◆ (part dies with whole)'],
    ['aggregate', 'Aggregation ◇ (part lives on)'],
    ['assoc', 'Association (has a reference)'],
    ['depend', 'Dependency (uses / creates)'],
  ];
  const p = 'plcd-legend';
  return (
    <svg class="parking-lot-class-diagram-legend" viewBox="0 0 300 150" role="img" aria-label="UML relationship legend">
      <Markers p={p} />
      {rows.map(([k, label], i) => {
        const y = 14 + i * 24;
        const mk = edgeMarkers(k, p, false);
        const dashed = k === 'realize' || k === 'depend';
        return (
          <g key={k}>
            <line x1={k === 'compose' || k === 'aggregate' ? 64 : 6} y1={y} x2={k === 'compose' || k === 'aggregate' ? 6 : 64} y2={y}
              class={`plcd-edge ${dashed ? 'is-dashed' : ''}`} marker-end={mk.end} marker-start={mk.start} />
            <text x={78} y={y + 4} class="plcd-legend-text">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Panel({ c }: { c: Cls }) {
  const rels = EDGES.filter((e) => e.from === c.id || e.to === c.id).map((e) => {
    const out = e.from === c.id;
    return `${REL_TEXT[e.kind][out ? 0 : 1]} ${out ? e.to : e.from}${e.label && !e.label.startsWith('«') ? ` [${e.label}]` : ''}`;
  });
  return (
    <div class="parking-lot-class-diagram-panel" aria-live="polite">
      <div class="parking-lot-class-diagram-panel-h">
        {c.kind !== 'class' && <span class="stereo">{KIND_LABEL[c.kind]}</span>}
        <h4>{c.id}</h4>
        {c.pattern && <span class="pattern">Pattern: {c.pattern}</span>}
      </div>
      <h5>Responsibilities</h5>
      <ul>{c.resp.map((r) => <li key={r}>{r}</li>)}</ul>
      {c.fields.length > 0 && (<><h5>Key fields</h5><pre>{c.fields.join('\n')}</pre></>)}
      {c.methods.length > 0 && (<><h5>Key methods</h5><pre>{c.methods.join('\n')}</pre></>)}
      <h5>Relationships</h5>
      <ul>{rels.map((r) => <li key={r}>{r}</li>)}</ul>
    </div>
  );
}

export default function ParkingLotClassDiagram() {
  const [sel, setSel] = useState('ParkingLot');
  const [flowOn, setFlowOn] = useState(false);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const uid = useMemo(() => 'plcd' + Math.random().toString(36).slice(2, 8), []);
  const count = FLOW.length;

  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 2600 / speed);
    return () => clearTimeout(t);
  }, [playing, i, speed, count]);

  const active = flowOn ? new Set(FLOW[i].ids) : null;
  const isOn = (id: string) => (active ? active.has(id) : sel === id);
  const edgeHl = (e: Edge) => (active ? active.has(e.from) && active.has(e.to) : e.from === sel || e.to === sel);

  const startFlow = () => { setFlowOn(true); setI(0); setPlaying(true); };
  const stopFlow = () => { setFlowOn(false); setPlaying(false); };
  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (i >= count - 1) setI(0); setPlaying(true); } };
  const asideRef = useRef<HTMLElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const pick = (id: string, fromStack = false) => {
    setSel(id);
    if (fromStack && stackRef.current?.offsetParent && asideRef.current) {
      const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      asideRef.current.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const groups = Array.from(new Set(CLASSES.map((c) => c.group)));

  return (
    <div class="parking-lot-class-diagram">
      <div class="parking-lot-class-diagram-bar">
        {!flowOn ? (
          <button type="button" class="is-primary" onClick={startFlow}>▶{T} Park a car (flow)</button>
        ) : (
          <div class="parking-lot-class-diagram-controls" role="group" aria-label="Flow controls">
            <button type="button" onClick={prev} disabled={i === 0} aria-label="Previous step">◀{T}</button>
            <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
            <button type="button" onClick={next} disabled={i >= count - 1} aria-label="Next step">▶{T}</button>
            <button type="button" onClick={() => { setI(0); setPlaying(false); }}>↺ Reset</button>
            <label class="speed">Speed
              <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
                <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option>
              </select>
            </label>
            <button type="button" onClick={stopFlow}>✕ Exit flow</button>
          </div>
        )}
        <span class="hint">Click (or Tab + Enter) a class for details.</span>
      </div>
      {flowOn && (
        <div class="parking-lot-class-diagram-narration" aria-live="polite">
          <b>Step {i + 1}/{count}:</b> {FLOW[i].text}
        </div>
      )}

      <div class="parking-lot-class-diagram-main">
        <div class="parking-lot-class-diagram-svgwrap">
          <svg viewBox="0 0 1220 540" class={`parking-lot-class-diagram-svg ${active || sel ? 'has-focus' : ''}`} role="group" aria-label="Parking lot class diagram">
            <Markers p={uid} />
            {EDGES.map((e, k) => {
              const pts = edgePoints(e);
              const hl = edgeHl(e);
              const mk = edgeMarkers(e.kind, uid, hl);
              const dashed = e.kind === 'realize' || e.kind === 'depend';
              const last = pts[pts.length - 1];
              const prevPt = pts[pts.length - 2];
              const lblPt = e.kind === 'compose' || e.kind === 'aggregate' || e.kind === 'assoc'
                ? [last[0] + (prevPt[0] - last[0]) * 0.18, last[1] + (prevPt[1] - last[1]) * 0.18]
                : [(pts[0][0] + last[0]) / 2, (pts[0][1] + last[1]) / 2];
              return (
                <g key={k} class={`plcd-edge-g ${hl ? 'is-hl' : ''}`}>
                  <polyline points={pts.map((p) => p.join(',')).join(' ')} class={`plcd-edge ${dashed ? 'is-dashed' : ''}`}
                    marker-start={mk.start} marker-end={mk.end} />
                  {e.label && <text x={lblPt[0] + (e.kind === 'depend' ? 0 : 6)} y={lblPt[1] - 6} text-anchor={e.kind === 'depend' ? 'middle' : 'start'} class="plcd-edge-label">{e.label}</text>}
                </g>
              );
            })}
            {CLASSES.map((c) => {
              const w = wOf(c);
              const on = isOn(c.id);
              return (
                <g
                  key={c.id}
                  class={`plcd-box kind-${c.kind} ${on ? 'is-on' : ''} ${active && !on ? 'is-dim' : ''} ${sel === c.id ? 'is-sel' : ''}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${c.id}${c.kind !== 'class' ? ' ' + c.kind : ''}`}
                  aria-pressed={sel === c.id}
                  onClick={() => pick(c.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(c.id); } }}
                >
                  <rect x={c.x} y={c.y} width={w} height={H} rx={8} />
                  {c.kind !== 'class' && <text x={c.x + w / 2} y={c.y + 18} class="plcd-stereo">{KIND_LABEL[c.kind]}</text>}
                  <text x={c.x + w / 2} y={c.y + (c.kind !== 'class' ? 36 : 30)} class={`plcd-name ${c.kind === 'abstract' || c.kind === 'interface' ? 'is-italic' : ''}`}>{c.id}</text>
                </g>
              );
            })}
          </svg>
        </div>

        <div class="parking-lot-class-diagram-stack" aria-label="Classes (stacked list)" ref={stackRef}>
          {groups.map((g) => (
            <div key={g} class="parking-lot-class-diagram-group">
              <h5>{g}</h5>
              <div class="items">
                {CLASSES.filter((c) => c.group === g).map((c) => {
                  const parent = EDGES.find((e) => e.from === c.id && (e.kind === 'inherit' || e.kind === 'realize'));
                  const on = isOn(c.id);
                  return (
                    <button type="button" key={c.id}
                      class={`parking-lot-class-diagram-item ${on ? 'is-on' : ''} ${active && !on ? 'is-dim' : ''}`}
                      aria-pressed={sel === c.id} onClick={() => pick(c.id, true)}>
                      <span class="n">{c.id}</span>
                      <span class="s">{KIND_LABEL[c.kind]}{parent ? ` ${parent.kind === 'inherit' ? '▷ extends' : '⇢ implements'} ${parent.to}` : ''}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <aside class="parking-lot-class-diagram-aside" ref={asideRef}>
          <Panel c={BY_ID[sel]} />
          <details class="parking-lot-class-diagram-legendbox" open>
            <summary>UML arrow legend</summary>
            <Legend />
          </details>
        </aside>
      </div>
    </div>
  );
}
