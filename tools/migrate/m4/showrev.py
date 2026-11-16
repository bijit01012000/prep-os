import json, glob, sys
R = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os/src/content/topics/'
fs = sorted(glob.glob(R + 'lld/[0-9]*.json')) + sorted(glob.glob(R + 'hld/book-*.json'))
for f in fs:
    t = json.load(open(f)); r = t['revise']
    if sys.argv[1:] and not any(t['slug'].startswith(a) for a in sys.argv[1:]): continue
    print('==', t['slug'], len(r['mustKnow']), len(r['sheet']))
    for m in r['mustKnow']: print('  M', m[:150])
    for m in r['sheet']: print('  S', m[:150])
    print('  C', r['memoryCue'][:150])
