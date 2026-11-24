# Visualize — third topic mode (Learn · Revise · **Visualize**)

Status: **DEMO — one topic** (`hld/book-21-design-a-url-shortener-tinyurl-bit-ly`). Roll-out to other topics only after user feedback.

Reference for the *feel* (not content): designedtoscale.app — a diagram canvas you step through with Back/Next,
the active connection highlighted with moving "packets", a live metrics strip, and a narration panel with a
PROBLEM / SOLUTION tag, a "Key idea" box, and "What changed" bullets; a numbered step timeline below the canvas.

## Content rules (CONTRACT §0 still applies)
- A visual is an *addition* (like interactivity + memory cues). It must not add facts that are not in the topic's lesson.
- Step `text` = **verbatim** sentence(s) from the same topic's `learn` content (validator checks; markdown/whitespace normalised).
- Short authored labels are allowed: step `title` (≤ 6 words), node/edge labels (≤ 4 words), `keyIdea` (≤ 25 words,
  must restate the source, no new facts), `changed` bullets (≤ 8 words each). Every **number** in any label/keyIdea/changed
  must appear in the lesson (validator checks numbers).
- `mentalModel.analogy` is a memory cue (authored, allowed) — keep it to one sentence.
- Every scene and step carries `source` = a heading anchor id of the lesson (validator checks it exists) so "Read in lesson →" works.

## File location
`src/content/visuals/<subject>/<slug>.json` — separate from topic JSON (coverage/QA tools untouched).
A topic shows the **Visualize** mode link only if this file exists.

## Schema v1
```jsonc
{
  "topicId": "hld/book-21-design-a-url-shortener-tinyurl-bit-ly",
  "hook": "one-line hook (verbatim or near-verbatim question from the lesson)",
  "mentalModel": {
    "analogy": "one-sentence memory picture (authored cue)",
    "chunks": ["3–6 short chunks: the shape of the whole topic, each ≤ 8 words"]   // shown as a strip at the top
  },
  "scenes": [                       // 2–5 scenes per topic, each one diagram you step through
    {
      "id": "kebab-id",
      "title": "Write path",
      "kind": "flow",               // flow = boxes+arrows canvas (v1). Reserved: sequence | state | layers | compare | timeline
      "source": "6-request-flows",  // lesson heading anchor (without #)
      "metrics": [ { "id": "lat", "label": "Latency", "unit": "ms" } ],          // optional strip above canvas
      "legend":  [ "request", "response", "async" ],                              // which packet kinds appear
      "nodes": [
        { "id": "client", "label": "Client", "icon": "user", "shape": "actor", "x": 0, "y": 1, "tier": "edge" }
        // icon: user | browser | phone | server | lb | gateway | cache | db | queue | worker | cdn | dns | globe | key |
        //       counter | clock | chart | lock | file | code | cloud | shield | gear | bolt
        // shape: box (default) | cylinder (stores) | hex (infra) | actor (people/clients) | stack (replicated group) | note
        // x,y: grid cells (0–6 × 0–4). tier: edge | app | data | async | ext  (colour family)
      ],
      "edges": [ { "id": "c-lb", "from": "client", "to": "lb", "label": "POST /urls", "style": "solid|dashed" } ],
      "steps": [
        {
          "title": "Client asks for a short link",
          "tag": "problem",          // problem | solution | key | trap | tradeoff | recap
          "text": "verbatim sentence(s) from the lesson",
          "keyIdea": "optional one-line restatement",
          "show":  ["client", "lb"],                     // nodes visible from this step on (cumulative: later steps add)
          "focus": ["lb"],                               // nodes highlighted in this step
          "flow":  [ { "edge": "c-lb", "dir": "fwd", "kind": "request", "label": "POST /urls" } ],  // animated packets, played in order
          "metrics": { "lat": "20" },                    // values shown in the strip after this step
          "changed": ["+ load balancer in front"],       // + added · ~ changed · − removed
          "source": "6-request-flows"
        }
      ]
    }
  ]
}
```

## Renderer (engine) requirements
- Route `/visualize/<subject>/<slug>/` (Base layout; `modeLinks` gains `visualize`; top-bar switch shows Learn · Revise · Visualize
  when a visual exists). Lesson page gets a "Visualize" button next to "Quick Revision".
- Layout ≥ 1024px: scene tabs + canvas (metrics strip on top, step timeline below) | narration panel on the right
  (STEP n / N, tag pill, title, text, Key idea box, What changed, Back / Next: <next title>, "Read in lesson →").
  < 1024px: canvas on top (≈ 55vh), narration below, sticky Back/Next bar at the bottom; swipe left/right on canvas = next/back.
- Canvas = responsive SVG; nodes as soft 2.5-D tiles (top face + shadow), shape per `shape`, icon glyph, label pill;
  edges with arrowheads; active edge glows and animated packets (dots + label chip) travel along it, sequentially per `flow`.
  Hidden nodes fade/scale in when first shown; focused nodes pulse once. Dotted grid background.
- Controls: Back / Next / Replay / Play-all (autoplay ~3.5 s per step, pause) · keys ←/→, R replay, Space pause ·
  step timeline dots clickable · scene tabs · progress remembered per topic in `localStorage` (`prepos:viz:<topicId>` →
  {scene, step}) wrapped in try/catch.
- Theme tokens only (5 themes), 320px no horizontal scroll, keyboard focus visible, `prefers-reduced-motion` → no packet
  motion (edge just highlights), accessible: SVG has role=img + aria-label from step title; narration is real text.
- Validator `tools/qa/test_visuals.mjs`: schema shape, ids unique, edges reference nodes, step `text` verbatim in lesson,
  numbers in labels present in lesson, `source` anchors exist, every node shown at some step.

## v1.1 — user feedback (2026-11-24): make it beautiful + add behavioral
**Visual quality bar (all kinds):** must look like the reference (designedtoscale.app screenshots `.playwright-mcp/dts-1.png`, `dts-3.png`),
NOT plain boxes and arrows. Concretely:
- Nodes are **illustrated isometric objects** drawn in SVG: laptop/phone for clients, stacked server blade for servers,
  hexagon "chip" for infra (DNS, LB, gateway), glossy cylinder for databases, stacked discs for caches, a tray of
  envelopes for queues, a globe for CDN, gear-box for workers, people as round avatar badges. Each has a top face,
  side faces with gradient shading, a soft drop shadow on an isometric grid floor, a thick dark outline (sticker look),
  an icon on the top face, and a pill label with icon underneath.
- Edges: rounded orthogonal/curved paths with arrowheads; active edge glows; **packets** = coloured dots with a small
  label chip (e.g. "POST /urls", "301 · Location") riding the path; colour per kind (request / response / async / error)
  with a legend. Floating annotation chips (e.g. "cached · 5 min", "hit ratio 90%") pinned near nodes.
- Metrics strip cards with icon + label + value that tick up when changed; a green "done" chip on the final value.
- Entry animations: nodes drop in with a little bounce; focused node lifts + glows. Reduced-motion → no motion.
- Warm "paper" canvas with a faint isometric grid in light themes; deep slate canvas with a subtle grid in dark themes.
- Typography for narration: clear hierarchy, tag pill (PROBLEM red · SOLUTION green · KEY purple · TRAP amber · TRADEOFF blue · RECAP grey).

## kind: "story" — behavioral STAR answers as a visual memory comic
Goal: remember a behavioral story **as pictures**, not text. Rendered as an illustrated **story path** (a winding road /
storyboard of 4–7 "panels" left→right), each panel an illustrated scene card:
```jsonc
{
  "id": "story", "kind": "story", "title": "Production incident", "source": "<anchor>",
  "hookIcon": "fire",                       // big memorable symbol for the whole story (icon set below)
  "hook": "≤ 8 words memory hook (authored cue)",
  "panels": [
    {
      "id": "s", "beat": "situation",          // situation | task | action | result | lesson
      "title": "≤ 6 words",
      "scene": ["server", "fire", "pager"],    // 1–3 icons composed into the panel illustration
      "mood": "alarm",                         // calm | alarm | focus | win | reflect  → colour + face emoji-free mood meter
      "stat": { "value": "40%", "label": "errors" },   // optional big number badge (must exist in the lesson)
      "text": "verbatim sentence(s) from the answer",
      "keywords": ["exact substrings to highlight"],
      "source": "<anchor>"
    }
  ],
  "arc": true                               // draws a tension curve (mood) across the panels
}
```
Interaction: step through panels (Back/Next/keys/swipe) — the current panel zooms in, the path draws up to it, the
mood curve moves; "Recall mode" toggle hides `text` and shows only the pictures + stat so the user tells the story aloud,
then taps to reveal. Story icon set (SVG, isometric-sticker style): fire, pager, server, db, chart-up, chart-down, clock,
calendar, people, handshake, chat, megaphone, lightbulb, wrench, magnifier, shield, rocket, trophy, flag, book,
target, warning, check, gear, code, cloud, money, map, puzzle, heart, star.
Text rules unchanged: `text` verbatim; numbers must exist in the lesson; hook/titles are authored cues.

## v1.2 — user feedback on the demo (2026-11-24) — OVERRIDES step-by-step guidance above
User: "reduce the steps and try to add as much information in a single page so the user doesn't have to click a lot.
Add trap steps. The visualize page should be concise — it should not try to teach everything. Diagram quality is good."

**One glance = whole picture.** Visual style (isometric illustrated nodes, packets, chips, camera, portrait layout on
phones) is approved — keep it (see `public/viz-demo/index.html` + `tools/viz-demo/template.html` for the approved look).
- **Fewer, denser scenes:** 2–3 scenes per topic (HLD demo: *Big picture*, *Create a link*, *Follow a link*).
  Max **4–6 points per scene** (was 5–9 steps). Each point may show several nodes and several packets at once.
- **Overview first:** a scene opens with the COMPLETE diagram drawn — all nodes, all edges with their label chips,
  annotation chips — no clicking needed to see everything. Metrics strip shows final values.
- **All points visible at once:** the side panel (below the canvas on phones) lists every point as a compact card:
  tag pill + title + `keyIdea` (one line). Verbatim `text` is behind a small "from lesson" disclosure on each card.
  Tapping a card highlights its nodes/edges (others dim to ~35%) and plays its packets; tap again → back to overview.
  "▶ Play all" walks the points automatically (≈3 s each) and returns to overview. Keys ↑/↓ or ←/→ move between points.
- **Traps are first-class:** each scene should include at least one `trap` (or `tradeoff`) point, drawn in the diagram
  (red/amber error packet or a crossed-out "✗" node/edge chip), e.g. the rejected key-generation options.
- Schema unchanged except: `steps` are now "points" (4–6); new optional node flag `"x": true`-style rejected marker →
  use node field `"rejected": true` (drawn greyed with a red ✗ badge) and packet kind `"error"`.
- **Story kind (behavioral):** all panels visible at once as a comic grid (2 columns on phone, one row/2 rows on desktop)
  with the tension road above it; each panel shows art + beat pill + title + stat badge + keyIdea-length gist; tap a
  panel to expand its verbatim text. Recall mode blurs text/gists, keeps pictures + stats. Max 6 panels.
