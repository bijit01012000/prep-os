# preview.py <subject> <slug> : compact text view of a topic
import sys, json
t = json.load(open(f'/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/src/content/topics/{sys.argv[1]}/{sys.argv[2]}.json'))
W = int(sys.argv[3]) if len(sys.argv) > 3 else 160
def show(b, ind=''):
    k = b['type']
    if k == 'heading': print(ind + '#' * b['level'], b['text'])
    elif k == 'markdown': print(ind + 'MD:', b['md'].replace('\n', ' ⏎ ')[:W])
    elif k == 'table': print(ind + 'TABLE', b['headers'], len(b['rows']), '|', ' | '.join(b['rows'][0])[:W] if b['rows'] else '')
    elif k == 'code': print(ind + 'CODE', b['lang'], b.get('caption'), len(b['code'].splitlines()), 'lines')
    elif k == 'callout': print(ind + 'CALLOUT', b['variant'], b.get('title'), '|', b['md'].replace('\n', ' ⏎ ')[:W])
    elif k == 'interactive': print(ind + 'INTERACTIVE', b['component'])
    else: print(ind + k)
for b in t['learn']: show(b)
for q in t['questions']: print('Q', q.get('number'), q['q'][:80], '|', q['a'].replace('\n', ' ⏎ ')[:W])
print('REVISE', json.dumps(t.get('revise', {}), ensure_ascii=False)[:3000])
