import json,re,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from parse import parse
from cues import S1,S6,TOP,SHEET
R='/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os'
M='/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila'
CFG=[dict(k='s1',short='Step-1-Core-Java-L1',file='Step-1-Core-Java-Level-I-2_copy_260909_013539.pdf',slug='step-01-core-java-level-1',
  title='Step 1 — Core Java Level I',cues=S1,tags=['java','core-java','step-1']),
 dict(k='s6',short='Step-6-Spring-L1',file='Step-6-Spring-Framework-Level-I_copy_250823_134226.pdf',slug='step-06-spring-framework-level-1',
  title='Step 6 — Spring Framework Level I',cues=S6,tags=['spring','spring-framework','step-6'])]
def first_sentence(a):
    p=a.split('\n\n')[0]; m=re.match(r'(.+?[.!?])(\s|$)',p); return m.group(1) if m else p
for c in CFG:
    ptitle,items=parse(c['k']+'.lines.json')
    inv=json.load(open(f"{R}/content/_audit/inventory/pdf/{c['short']}.json"))
    assert len(items)==len(inv['items']),(len(items),len(inv['items']))
    qs=[];bad=[]
    for i,it in enumerate(items,1):
        q=re.sub(r'^Q\d+\.\s*','',it['q'])
        Q={'id':f'q{i:02d}','q':q,'a':it['a']}
        if it['code']: Q['code']=[{'lang':'java','code':it['code']}]
        Q.update(difficulty='core',sources=[f"pdf:{c['short']}#Q{i}"],origin='source')
        if i in c['cues']:
            kw,hook,icon=c['cues'][i]
            for k in kw:
                if k.lower() not in it['a'].lower(): bad.append((i,k))
            assert 2<=len(kw)<=5 and len(hook.split())<=12,(i,hook)
            Q['cue']={'keywords':kw,'hook':hook,'icon':icon,'origin':'authored'}
        qs.append(Q)
    assert not bad,bad
    cards=[{'front':Q['q'],'back':Q['a']+(''.join('\n\n```java\n'+x['code']+'\n```' for x in Q.get('code',[])))} for Q in qs]
    pid=f"pdf:{c['short']}#Q1-Q{len(qs)}"
    topic={'id':f"interview-qa.{c['slug']}",'subject':'interview-qa','slug':c['slug'],'title':c['title'],
      'summary':f"All {len(qs)} questions of the {c['short']} PDF (\"{ptitle}\") with their original answers, verbatim and in PDF order.",
      'difficulty':'core','estMinutes':{'learn':max(10,len(qs)//2),'revise':2},'origin':'source','tags':c['tags'],
      'sources':[{'id':pid,'title':f"{c['file']} — {ptitle}, {len(qs)} Qs"}],'related':[],
      'learn':[{'type':'heading','level':2,'text':ptitle,'id':re.sub(r'[^a-z0-9]+','-',ptitle.lower()).strip('-'),'sources':[pid]},
               {'type':'interactive','component':'Flashcards','props':{'cards':cards},'caption':'Recall practice — every card is a verbatim question/answer from the PDF.','sources':[pid]}],
      'questions':qs}
    def bullet(Q):
        cu=Q.get('cue'); return f"{Q['q']} → {cu['hook']}" if cu else f"{Q['q']} → {first_sentence(Q['a'])}"
    topic['revise']={'mustKnow':[bullet(Q) for Q in qs],'traps':[],'compare':[],'complexity':[],'codePatterns':[],
      'topQuestions':[{'q':qs[n-1]['q'],'a':first_sentence(qs[n-1]['a'])} for n in TOP[c['k']]],
      'memoryCue':'Read the question → recall the hook → say the highlighted keywords → expand to the full answer.',
      'sheet':[bullet(qs[n-1]) for n in SHEET[c['k']]],'origin':'authored'}
    os.makedirs(f"{R}/src/content/topics/interview-qa",exist_ok=True)
    json.dump(topic,open(f"{R}/src/content/topics/interview-qa/{c['slug']}.json",'w'),indent=1,ensure_ascii=False)
    fd=f"{R}/content/_audit/fragments/{c['slug']}"; os.makedirs(fd,exist_ok=True)
    raw=open(c['k']+'.raw.txt').read()
    open(f"{fd}/{c['file'][:-4]}.txt",'w').write(raw)
    ncue=sum('cue' in Q for Q in qs)
    srcw=len(re.sub(r'GenZ Career on YouTube|Subscribe for Interview Preparation',' ',raw).split())
    outw=len(ptitle.split())+sum(len(Q['q'].split())+len(Q['a'].replace('- ','• ').split())+sum(len(x['code'].split()) for x in Q.get('code',[])) for Q in qs)+sum(1 for Q in qs if re.match(r'Q\d+\.',items[int(Q['id'][1:])-1]['q']))
    led={'topic':topic['id'],'sourcesRead':[{'id':pid,'file':c['file'],'pages':inv['pages'],'words':srcw}],
      'questionCount':{'pdf':len(inv['items']),'topic':len(qs),'equal':len(inv['items'])==len(qs)},
      'decisions':[{'action':'kept-verbatim','items':[Q['id'] for Q in qs],'reason':'USER RULES v2 §0.4: every question + answer 1:1 in PDF order'},
                   {'action':'authored-cues','count':ncue,'reason':'§0.3(b) memory cues; keywords are exact substrings of the answer'}],
      'extractionFixes':['footer "GenZ Career on YouTube / Subscribe for Interview Preparation" removed (incl. where glued to line ends)',
                         'wrapped lines rejoined; questions split across lines rejoined',"'Qn.' prefix moved to id/sources",
                         'pdftotext default vs -raw compared: no hyphenation loss found',
                         'paragraph breaks taken from PDF vertical gaps; bullets (SymbolMT •) → markdown list; code from italic lines with PDF indentation & blank lines'],
      'verbatimCheck':f"words in PDF (minus footers) {srcw} vs topic question+answer+code words {outw}; tools/coverage.mjs sentence coverage"}
    if c['k']=='s1': led['notes']=['Inventory hasCode for Q9 (Employee class) → question code[]']
    else: led['notes']=['PDF questions are unnumbered; ids q01…q23 / #Q1…#Q23 are sequential','inventory Q1 title glued the PDF title to "What is Spring?" — topic uses the question only','source typo "cretierias" kept verbatim']
    json.dump(led,open(f"{R}/content/_audit/ledger/{c['slug']}.json",'w'),indent=1,ensure_ascii=False)
    print(c['slug'],'qs',len(qs),'cues',ncue,'srcWords',srcw,'outWords',outw)
