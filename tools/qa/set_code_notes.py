"""Attach authored ★ notes to code blocks of ONE topic without touching anything else.

Usage: python3 -I tools/qa/set_code_notes.py <topic.json> <notes.json>
notes.json = {"<learn index>": [{"line": 3, "text": "why this line matters"}, ...], ...}
- learn index = position in topic["learn"] (must be a {"type":"code"} block)
- line = 1-based line number of the ORIGINAL code the note explains (note renders just above it)
Rewrites the topic in its existing format (indent=2, ensure_ascii=False, no trailing newline) and
asserts that nothing except the `notes` keys changed.
"""
import json, sys, copy
topic_path, notes_path = sys.argv[1], sys.argv[2]
raw = open(topic_path, encoding='utf-8').read()
topic = json.loads(raw)
before = copy.deepcopy(topic)
notes = json.load(open(notes_path, encoding='utf-8'))
for k, ns in notes.items():
    i = int(k)
    b = topic['learn'][i]
    assert b.get('type') == 'code', f'learn[{i}] is {b.get("type")}, not code'
    n = len(b['code'].split('\n'))
    clean = []
    for x in ns:
        line, text = int(x['line']), str(x['text']).strip()
        assert 1 <= line <= n, f'learn[{i}]: line {line} out of 1..{n}'
        assert text and '\n' not in text, f'learn[{i}]: bad text'
        clean.append({'line': line, 'text': text})
    b['notes'] = sorted(clean, key=lambda x: x['line'])
# safety: only `notes` keys may differ
def strip(o):
    if isinstance(o, dict): return {k: strip(v) for k, v in o.items() if k != 'notes'}
    if isinstance(o, list): return [strip(v) for v in o]
    return o
assert strip(before) == strip(topic), 'something other than notes changed'
out = json.dumps(topic, indent=2, ensure_ascii=False)
open(topic_path, 'w', encoding='utf-8').write(out)
print(f'ok: {len(notes)} block(s) noted in {topic_path}')
