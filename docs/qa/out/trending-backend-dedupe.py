#!/usr/bin/env python3
"""build.py <spec.py>  -> dedupes and writes src/content/topics/trending/backend-<slug>.json"""
import json, re, sys, glob, os, runpy
ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
TOP = ROOT + '/src/content/topics'
LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dedupe-log.jsonl')
def toks(s): return set(re.findall(r'[a-z0-9]+', s.lower()))
def jac(a, b): return len(a & b) / len(a | b) if a | b else 0
existing = []
for f in glob.glob(TOP + '/**/*.json', recursive=True):
    if '/trending/' in f: continue
    try: t = json.load(open(f))
    except Exception: continue
    for q in t.get('questions') or []:
        if isinstance(q, dict) and q.get('q'): existing.append((t.get('id', f), q['q'], toks(q['q'])))
spec = runpy.run_path(sys.argv[1]); M = spec['META']; Q = spec['Q']
slug = 'backend-' + M['slug']; out = f'{TOP}/trending/{slug}.json'
own = []
for f in glob.glob(TOP + '/trending/backend-*.json'):
    if f == out: continue
    for q in json.load(open(f))['questions']: own.append((f, q['q'], toks(q['q'])))
qs, skipped, errs = [], [], []
TAG = {0: 'P0 · Very common', 1: 'P1 · Common', 2: 'P2 · Senior deep-dive'}
for x in Q:
    tk = toks(x['q'])
    hit = max(((jac(tk, e[2]), e) for e in existing + own), key=lambda z: z[0], default=(0, None))
    mine = [jac(tk, toks(y['q'])) for y in qs]
    if hit[0] >= 0.75 or (mine and max(mine) >= 0.75):
        skipped.append({'topic': slug, 'q': x['q'], 'match': hit[1][1] if hit[1] else 'own-set', 'in': hit[1][0] if hit[1] else slug, 'j': round(hit[0], 2)}); continue
    STOP = set('a an the and or of to in on for with is are what how why when do does you your it its this that be by vs which would can should we i at as from into about'.split())
    ck = tk - STOP
    near = max(((len(ck & (e[2]-STOP)) / len(ck | (e[2]-STOP)) if ck else 0, e[1]) for e in existing), default=(0, ''))
    if near[0] >= 0.5: print(f'  NEAR {near[0]:.2f} {x["q"][:60]} ~~ {near[1][:60]}')
    for k in x['k']:
        if k not in x['a']: errs.append(f'cue keyword not in answer: {k!r} :: {x["q"][:50]}')
    if not 2 <= len(x['k']) <= 4: errs.append(f'need 2-4 keywords: {x["q"][:50]}')
    if len(x['h'].split()) > 12: errs.append(f'hook >12 words: {x["h"]}')
    w = len(x['a'].split())
    if not 50 <= w <= 200: errs.append(f'answer words {w}: {x["q"][:50]}')
    qs.append({'id': f'q{len(qs)+1:02d}', 'q': x['q'], 'a': x['a'].strip(), 'followUps': x['f'],
               'difficulty': x['d'], 'tag': TAG[x['p']],
               'cue': {'keywords': x['k'], 'hook': x['h'], 'icon': x['i']}, 'origin': 'authored'})
if errs: print('ERRORS', *errs, sep='\n  '); sys.exit(1)
old = {}
if os.path.exists(out): old = json.load(open(out)).get('revise', {})
topic = {'id': 'trending.' + slug, 'subject': 'trending', 'slug': slug, 'title': M['title'], 'summary': M['summary'],
         'difficulty': 'intermediate', 'estMinutes': {'learn': len(qs), 'revise': 3}, 'origin': 'authored',
         'tags': ['backend'] + M['tags'], 'group': 'Senior Backend', 'subgroup': M['subgroup'], 'order': M['order'],
         'sources': [], 'related': [], 'learn': [{'type': 'markdown', 'origin': 'authored', 'md': M['intro']}],
         'questions': qs, 'revise': old}
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump(topic, open(out, 'w'), ensure_ascii=False, indent=2)
lines = [l for l in (open(LOG).read().splitlines() if os.path.exists(LOG) else []) if json.loads(l)['topic'] != slug]
open(LOG, 'w').write(''.join(l + '\n' for l in lines + [json.dumps(s, ensure_ascii=False) for s in skipped]))
p0 = sum(q['tag'].startswith('P0') for q in qs)
print(f'wrote {slug}: {len(qs)} q ({p0} P0), skipped {len(skipped)}')
for s in skipped: print('  SKIP', s['j'], s['q'], '==', s['match'], '@', s['in'])
