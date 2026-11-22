import json, runpy, subprocess, sys
R = runpy.run_path('revise_data.py')['R']
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
for slug, d in R.items():
    t = json.load(open(f'{ROOT}/src/content/topics/trending/backend-{slug}.json'))
    p0 = [q['q'] for q in t['questions'] if q['tag'].startswith('P0')]
    assert len(p0) == 5 and len(d['top']) == 5, slug
    rev = {'origin': 'authored', 'mustKnow': d['mustKnow'], 'traps': d['traps'],
           'topQuestions': [{'q': q, 'a': a} for q, a in zip(p0, d['top'])],
           'memoryCue': d['memoryCue'], 'sheet': d['sheet']}
    out = f'{ROOT}/docs/qa/out/trending-backend-{slug}.json'
    json.dump(rev, open(out, 'w'), ensure_ascii=False, indent=2)
    r = subprocess.run(['python3', '-I', 'tools/qa/apply_revise.py', f'trending/backend-{slug}', out], cwd=ROOT, capture_output=True, text=True)
    print(slug, r.stdout.strip(), r.stderr.strip())
