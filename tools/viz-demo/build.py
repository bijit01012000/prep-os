# Assemble the standalone Visualize demo (v2: overview-first) → public/viz-demo/index.html
import json, re, sys
root = 'tools/viz-demo/'
v1 = open(root + 'template.html').read().split('\n')
parts = {}
for blk in open(root + 'v2-parts.txt').read().split('@@')[1:]:
    name, body = blk.split('\n', 1); parts[name.strip()] = body
L = lambda a, b: '\n'.join(v1[a - 1:b])          # 1-based inclusive line ranges of template.html (v1)
find = lambda s: next(i + 1 for i, l in enumerate(v1) if l.startswith(s))
style_end = find('</style></head>')
header = L(1, style_end - 1) + '\n' + parts['CSS'] + '</style></head>\n<body>\n' + L(find('<header class="top">'), find('</header>'))
js_head = L(find('const HLD = '), find('/* ---------------- isometric drawing'))
js_head = js_head.replace("if (which === 'hld') setTimeout(() => camera(visibleUpTo(step)), 0);", "if (which === 'hld' && scene) setTimeout(() => render(false), 0);")
draw = L(find('/* ---------------- isometric drawing') + 1, find('/* ---------------- flow scene') - 1)
icons = L(find('const ICON = {'), find('const icon = '))
icons = icons.replace("  fire: '<path", "  people: '<circle cx=\"9\" cy=\"8\" r=\"3.2\"/><circle cx=\"17\" cy=\"9.5\" r=\"2.6\"/><path d=\"M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M14.5 14.6c3.2-.6 6.5 1.4 6.5 5.4\"/>',\n  puzzle: '<path d=\"M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4v-4a2 2 0 1 0 0-4z\"/>',\n  db: '<ellipse cx=\"12\" cy=\"5.5\" rx=\"7\" ry=\"2.8\"/><path d=\"M5 5.5v13c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-13M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8\"/>',\n  fire: '<path", 1)
artfn = L(find('function art(p)'), find('function srender') - 1)
html = header + '\n' + parts['HTML'] + '<script>\n' + js_head + '\n' + draw + '\n' + parts['JSFLOW'] + '\n' + icons + '\n' + artfn + '\n' + parts['JSSTORY'] + '</script>\n</body></html>\n'
h = json.load(open('src/content/visuals/hld/book-21-design-a-url-shortener-tinyurl-bit-ly.json'))
b = json.load(open('src/content/visuals/behavioral/q23-production-incident.json'))
d = lambda o: json.dumps(o, ensure_ascii=False).replace('</', '<\\/')
open(sys.argv[1] if len(sys.argv)>1 else '/private/tmp/claude-501/viz-demo.html', 'w').write(html.replace('__HLD__', d(h)).replace('__BEH__', d(b)))
print('built', len(html))
