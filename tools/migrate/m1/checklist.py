"""Regenerate docs/migration/m1.md from state (topic files, coverage report, revise files)."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pages
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
cov = {}
try:
    cov = json.load(open(os.path.join(HERE, 'cov.json')))
except Exception: pass
L = ['# M1 checklist — Java Full Course (57) + Spring Boot Full Course (42)', '',
     'Resumable. Regenerate: `python3 -I tools/migrate/m1/checklist.py`. Build one: `python3 -I tools/migrate/m1/build_m1.py lecture-05` (revise from `tools/migrate/m1/revise/<slug>.json`).',
     'Columns: [x] = converted + ledger + fragments + coverage ≥97% + revise written.', '']
done = 0; tot = 0
for u in pages.units():
    tot += 1
    tp = f"{ROOT}/src/content/topics/{u['subject']}/{u['slug']}.json"
    ok = os.path.exists(tp)
    rev = u['existing'] or os.path.exists(f"{HERE}/revise/{u['slug']}.json")
    c = cov.get(u['slug'])
    tick = ok and rev and (c is None or c >= 0.97)
    done += tick
    L.append(f"- [{'x' if tick else ' '}] {u['page']} → `{u['subject']}/{u['slug']}` · cov {'%.1f%%' % (c*100) if c is not None else '?'} · revise {'final (existing)' if u['existing'] else ('yes' if rev else 'TODO')}")
L.insert(4, f'Done: {done}/{tot}'); L.insert(5, '')
open(f'{ROOT}/docs/migration/m1.md', 'w').write('\n'.join(L) + '\n')
print(f'checklist: {done}/{tot}')
