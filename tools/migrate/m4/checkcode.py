# checkcode.py: every code line (whitespace removed) must occur in the chapter's mono glyph stream; every code block non-empty
import sys, os, re, json, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pymupdf
from build import chapters, slug_of, ROOT
from convert import BOOKS
bad = tot = 0
for book in ('hld', 'lld'):
    doc = pymupdf.open(BOOKS[book])
    for c in chapters(book):
        slug = slug_of(c)
        if slug == 'parking-lot': continue
        t = json.load(open(f'{ROOT}/src/content/topics/{book}/{slug}.json'))
        mono = ''
        for p in range(c['p0'] - 1, c['p1']):
            for b in doc[p].get_text('dict')['blocks']:
                for l in b.get('lines', []):
                    for s in l['spans']:
                        if 'Mono' in s['font']: mono += s['text']
        mono = re.sub(r'\s', '', mono)
        codes = [b['code'] for b in t['learn'] if b['type'] == 'code'] + [m for q in t['questions'] for m in re.findall(r'```\w*\n(.*?)\n```', q['a'], re.S)]
        codes += [m for b in t['learn'] if b['type'] in ('markdown', 'callout') for m in re.findall(r'```\w*\n(.*?)\n```', b['md'], re.S)]
        for code in codes:
            if not code.strip(): print('EMPTY', slug); bad += 1
            for ln in code.split('\n'):
                k = re.sub(r'\s', '', ln)
                if not k: continue
                tot += 1
                if k not in mono: bad += 1; print('MISS', slug, ln[:100])
print('code lines', tot, 'bad', bad)
