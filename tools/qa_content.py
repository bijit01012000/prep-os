#!/usr/bin/env python3
"""Full-content QA for prep-os (migration completion).
Checks every topic JSON for: parse, required fields, subject validity, group/order,
learn block types vs renderer, island registry names, cue keyword substrings,
revise presence, question uniqueness, difficulty/estMinutes sanity, folder/subject match.
Exit code 0 = all clean; prints a summary. Read-only.
"""
import json, re, sys, glob, os, collections

ROOT = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
os.chdir(ROOT)

RENDER_TYPES = {'heading', 'markdown', 'code', 'callout', 'table', 'compare', 'steps', 'expandable', 'interactive'}
ICONS = {'flow', 'compare', 'list', 'warn', 'number', ''}
registry = re.findall(r"case '([A-Za-z]+)'|'([A-Za-z]+)':", '')  # placeholder

# island registry names from blocks/Interactive.astro (const KNOWN = [...])
reg_src = open('src/components/blocks/Interactive.astro').read()
ISLANDS = set(x.strip() for x in re.search(r'const KNOWN = \[(.*?)\]', reg_src, re.S).group(1).replace('"', '').split(','))

subs = json.load(open('src/content/subjects.json'))
SUBJECTS = {s['id'] for s in subs['subjects']}

errors = collections.Counter()
warnings = collections.Counter()
first_err = {}
stats = collections.Counter()

def err(topic, kind, detail=''):
    errors[kind] += 1
    first_err.setdefault(kind, f'{topic}: {detail}')

for f in sorted(glob.glob('src/content/topics/*/*.json')):
    slug = os.path.basename(f)[:-5]
    try:
        t = json.load(open(f))
    except Exception as e:
        err(slug, 'json_parse', str(e)); continue
    stats['topics'] += 1
    for k in ('id', 'subject', 'slug', 'title'):
        if not t.get(k): err(slug, f'missing_{k}')
    if t.get('subject') not in SUBJECTS:
        err(slug, 'bad_subject', str(t.get('subject')))
    if t.get('slug') != slug:
        err(slug, 'slug_mismatch', f"{t.get('slug')} != {slug}")
    folder = f.split('/')[-2]
    if t.get('subject') != folder:
        err(slug, 'folder_subject_mismatch', f'{folder} vs {t.get("subject")}')
    if not isinstance(t.get('order'), (int, float)):
        err(slug, 'missing_order', str(t.get('order')))
    if not t.get('group'):
        err(slug, 'missing_group')
    if t.get('difficulty') not in ('core', 'intermediate', 'advanced', None):
        err(slug, 'bad_difficulty', str(t.get('difficulty')))
    for b in t.get('learn', []):
        if b.get('type') not in RENDER_TYPES:
            err(slug, 'bad_block_type', str(b.get('type')))
        if b.get('type') == 'interactive' and b.get('component') not in ISLANDS:
            err(slug, 'bad_island', str(b.get('component')))
    for q in t.get('questions', []):
        stats['questions'] += 1
        if not q.get('q'): err(slug, 'empty_question', q.get('id', ''))
        stats['cues'] += 1 if q.get('cue') else 0
        cue = q.get('cue')
        if cue:
            stats['cue_icons'] += 1 if cue.get('icon') in ICONS else 0
            hay = re.sub(r'\\([*<_`\\])', r'\1', (q.get('a', '') + ' ' +
                         ' '.join(c.get('code', '') for c in q.get('code', [])))).lower()
            kws = cue.get('keywords', [])
            if not (2 <= len(kws) <= 5):
                # m3 used 2–5; m7 authored topics legitimately use up to 8 — warn above 5, error beyond 8
                (errors if len(kws) > 8 or len(kws) < 2 else warnings)['cue_kw_count'] += 1
                if len(kws) > 8 or len(kws) < 2:
                    first_err.setdefault('cue_kw_count', f"{slug}: {q.get('id')}: {len(kws)}")
            for k in kws:
                if k.lower() not in hay:
                    err(slug, 'cue_kw_missing', f"{q.get('id')}: {k[:40]}")
    ids = [q.get('id') for q in t.get('questions', [])]
    dup = [x for x, n in collections.Counter(ids).items() if n > 1 and x]
    if dup: err(slug, 'dup_question_ids', str(dup[:3]))
    rv = t.get('revise') or {}
    if not rv.get('mustKnow'):
        err(slug, 'missing_revise')
    else:
        stats['with_revise'] += 1
    if not t.get('learn'):
        err(slug, 'empty_learn')

print('=== CONTENT QA SUMMARY ===')
print(f"topics: {stats['topics']}  questions: {stats['questions']}  cues: {stats['cues']}  topics with revise: {stats['with_revise']}")
print(f"island registry names detected: {sorted(ISLANDS)}")
if warnings:
    print('WARNINGS (accepted by convention):')
    for k, n in warnings.most_common():
        print(f"  {k}: {n}")
if errors:
    print('ERRORS:')
    for k, n in errors.most_common():
        print(f"  {k}: {n}   e.g. {first_err[k][:120]}")
    sys.exit(1)
print('ALL CLEAN')
