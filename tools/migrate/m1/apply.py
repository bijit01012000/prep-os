"""apply.py <batch...>: rev/<batch>.py defines R = {page_stem: dict(m=[mustKnow], t=[traps], c='memoryCue', s=[sheet])}.
Writes revise/<slug>.json, rebuilds those topics, runs coverage for them, regenerates the checklist."""
import sys, os, json, subprocess, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pages
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
U = {u['page'][:-5]: u for u in pages.units()}
stems = []
for b in sys.argv[1:]:
    spec = importlib.util.spec_from_file_location(b, f'{HERE}/rev/{b}.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    for stem, r in m.R.items():
        u = U[stem]
        assert 5 <= len(r['m']) <= 12 and 3 <= len(r['s']) <= 6 and r['c'], stem
        rev = {'mustKnow': r['m'], 'traps': r.get('t', []), 'compare': r.get('cmp', []), 'complexity': [], 'codePatterns': [],
               'topQuestions': [], 'memoryCue': r['c'], 'sheet': r['s']}
        json.dump(rev, open(f"{HERE}/revise/{u['slug']}.json", 'w'), indent=2, ensure_ascii=False)
        stems.append(stem)
subprocess.run([sys.executable, '-I', '-B', f'{HERE}/build_m1.py'] + stems, check=True)
slugs = [U[s]['slug'] for s in stems]
out = subprocess.run(['node', 'tools/coverage.mjs'] + slugs, cwd=ROOT, capture_output=True, text=True).stdout
# merge into persistent coverage cache
cp = f'{HERE}/cov.json'; cache = json.load(open(cp)) if os.path.exists(cp) else {}
for r in json.load(open(f'{ROOT}/content/_audit/coverage-report.json')): cache[r['slug']] = r['coverage']
json.dump(cache, open(cp, 'w'), indent=1)
print('\n'.join(l for l in out.splitlines() if l.startswith(('PASS', 'FAIL'))))
subprocess.run([sys.executable, '-I', f'{HERE}/checklist.py'], check=True)
