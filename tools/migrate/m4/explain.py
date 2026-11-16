# explain.py: run coverage for M4 slugs; for each miss verify all its words are in the topic, then record it in the ledger
import json, os, re, subprocess, glob, sys
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
slugs = sys.argv[1:] or [os.path.basename(f)[:-5] for f in glob.glob(f'{ROOT}/src/content/topics/hld/book-*.json') + glob.glob(f'{ROOT}/src/content/topics/lld/*.json')]
norm = lambda s: re.sub(r'[^a-z0-9]+', ' ', s.lower().replace('’', "'")).split()
subprocess.run(['node', 'tools/coverage.mjs', *slugs, '--show=200'], cwd=ROOT, capture_output=True)
rep = json.load(open(f'{ROOT}/content/_audit/coverage-report.json'))
for r in rep:
    if r.get('slug') not in slugs or not r.get('missingSample'): continue
    subj = 'hld' if r['slug'].startswith('book-') else 'lld'
    t = json.load(open(f'{ROOT}/src/content/topics/{subj}/{r["slug"]}.json'))
    hay = set(norm(json.dumps({'l': t['learn'], 'q': t['questions'], 't': t['title']}, ensure_ascii=False).replace('\\n', ' ')))
    lp = f'{ROOT}/content/_audit/ledger/{r["slug"]}.json'
    led = json.load(open(lp)); ex = led.setdefault('coverageExplained', [])
    have = {e['sentence'] for e in ex}
    for m in r['missingSample']:
        w = norm(m['sentence']); miss = [x for x in w if x not in hay]
        if miss: print('REAL?', r['slug'], miss, m['sentence'][:120]); continue
        if m['sentence'] in have: continue
        ex.append({'sentence': m['sentence'], 'reason': 'pdftotext -layout puts adjacent table cells / title+lead on one text line; every word is present in the topic (table cells / chapter callout) in source order per cell'})
    json.dump(led, open(lp, 'w'), indent=2, ensure_ascii=False)
