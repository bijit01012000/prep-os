/** @jsxImportSource preact */
// Revise page (behavioural): shows the first lines of the user's own version of the answer, if one exists.
import { useEffect, useState } from 'preact/hooks';
import { editKey, getEntry, subscribe } from '../lib/progress';
import { firstLines } from '../lib/md-client';

interface Props { topicId: string; parts: string[]; learnUrl: string }

export default function MyVersionPeek({ topicId, parts, learnUrl }: Props) {
  const [, bump] = useState(0);
  useEffect(() => { bump(1); return subscribe(() => bump((n) => n + 1)); }, []);
  const mine = parts.map((p) => ({ p, e: getEntry(editKey(topicId, p)) })).filter((x) => x.e?.md && x.e.use);
  if (!mine.length) return null;
  // whole-answer edit → first lines; STAR → first line of each edited part
  const lines = mine.length === 1 && !mine[0].p.includes(':')
    ? firstLines(mine[0].e!.md, 3)
    : mine.flatMap((x) => firstLines(x.e!.md, 1).map((l) => `${x.p.split(':')[1] ? x.p.split(':')[1][0].toUpperCase() + ': ' : ''}${l}`)).slice(0, 4);
  return (
    <section class="peek" aria-label="My version">
      <div class="peek__k">My version</div>
      <ul>{lines.map((l) => <li>{l}</li>)}</ul>
      <a class="peek__a" href={learnUrl}>Open full answer</a>
    </section>
  );
}
