import sys,re,os,posixpath
cache=sys.argv[1]
seen=set()
for root,_,fs in os.walk(cache):
    for f in fs:
        if f.endswith('.html'): seen.add(os.path.relpath(os.path.join(root,f),cache))
out=set()
for p in seen:
    html=open(os.path.join(cache,p),errors='ignore').read()
    for h in re.findall(r'href="([^"#?]+\.html)',html):
        if h.startswith('http') or h.startswith('//'):
            if 'bijit01012000.github.io/java-full-course-notes/' in h: h=h.split('java-full-course-notes/')[1]
            else: continue
        else:
            h=posixpath.normpath(posixpath.join(posixpath.dirname(p),h))
        if h.startswith('..'): continue
        out.add(h)
for h in sorted(out-seen): print(h)
