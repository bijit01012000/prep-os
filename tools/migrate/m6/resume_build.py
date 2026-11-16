import sys, subprocess, re
sys.path.insert(0, '.')
from common6 import *
PDF = '/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/Bijit_Sahu_Backend_AI_Resume_Final_261105_174741.pdf'
S = 'pdf:Resume'
def md(t, loc): return {'type': 'markdown', 'md': t, 'sources': [f'{S}#{loc}']}
def h(t, loc): return {'type': 'heading', 'level': 2, 'text': t, 'id': kebab(t), 'sources': [f'{S}#{loc}']}
def h3(t, loc): return {'type': 'heading', 'level': 3, 'text': t, 'id': kebab(t), 'sources': [f'{S}#{loc}']}
learn = [
 md('**Bijit Sahu**\n\n**Backend & AI Engineer | Distributed Systems | LLM / RAG | Observability**\n\nLinkedIn · GitHub · Portfolio', 'p1-header'),
 h('Summary', 'p1-summary'),
 md('AI-focused Backend Software Engineer with **3+ years** of experience building scalable **distributed systems**, intelligent backend platforms and high-throughput microservices for large-scale consumer applications. Experienced in implementing **LLM-powered workflows**, evidence pipelines, and **anomaly detection systems with multiple stages**. Strong foundation in **Java, Spring Boot, Kafka, microservices, and RAG applications**. Seeking a **backend AI engineering or forward deployed role** owning AI systems end to end.', 'p1-summary'),
 h('Education', 'p1-education'),
 {'type': 'table', 'headers': ['Year', 'Degree/Certificate', 'Institute', 'CGPA'], 'rows': [['2023', 'B.Tech + M.Tech (Dual Degree)', 'NIT, Rourkela', '8.05']], 'sources': [f'{S}#p1-education']},
 h('Technical Skills', 'p1-technical-skills'),
 md('- **Languages:** Java, JavaScript, TypeScript, C++, SQL\n- **Backend:** Spring Boot, Microservices, REST APIs, Event Driven Architecture, Distributed Systems, System Design\n- **AI / LLM:** LLM Integration, RAG, Semantic and Hybrid Search, Prompt Engineering, Agentic AI, MCP Servers, Spring AI\n- **Data and Messaging:** Kafka, MySQL, PostgreSQL, Prometheus, Redis, Elasticsearch\n- **Cloud and DevOps:** Docker, Kubernetes, AWS, Keycloak, Git\n- **Frontend:** React, Next.js, HTML, CSS\n- **Core Concepts:** System Design, Data Structures & Algorithms, OOP, Design Patterns, DBMS, Operating Systems, Concurrency', 'p1-technical-skills'),
 h('Experience', 'p1-experience'),
 h3('Senior Software Engineer – Rakuten Symphony | Oct 2025 – Present', 'p1-experience'),
 md('**AutoRCA – LLM-powered root cause analysis**\n\n- Built an RCA pipeline that gathers alarms, logs, metrics, pod state and service topology, and posts a cited first diagnosis to the incident ticket, cutting time to first diagnosis from **90–120 minutes to 15–30 minutes**.\n- Handled tickets with **1,000+ alarms** by grouping near duplicates into up to **20 investigated clusters**; under load, 10 concurrent workers processed **50 tickets in ~23 minutes**, **~36% faster** than sequential.\n- Improved answer reliability with structured outputs, a NO_DATA refusal path, per answer scope lines and stored prompts for auditability; in a review of 9 tickets, **7 of 9 initial diagnoses were usable (5 exact, 2 partial)**, with the 2 misses driving the next prompt and guardrail iteration.', 'p1-experience'),
 md('**Anomaly Detection**\n\n- Replaced static thresholds with a staged detection pipeline combining STL/MAD baselines that account for seasonality, correlation across signals, statistical filtering and Mahalanobis verification. Reduced **~900 raw flags to 2–3 verified alarms** every 15 minutes (**~300x noise reduction**).\n- Achieved **100% recall** on the multivariate detection stage, identifying all **60 injected faults** with **zero false positives**.', 'p1-experience'),
 md('**Distributed Tracing**\n\n- Built trace exploration APIs and integrated OpenTelemetry instrumented trace data that turns a single trace ID into a waterfall across services, covering **10–15 microservices**, replacing log correlation across teams with **one lookup**.\n- Developed trace visualizations with attributes at the span level, execution timelines, error details and stack traces, along with filtering and search by service in the Service Monitoring dashboard.', 'p1-experience'),
 h3('Software Engineer 1 – Candescent (formerly NCR Corporation) | Jul 2023 – Oct 2025', 'p1-software-engineer-1'),
 md('**iSAT – Intelligent Solution and Automation Testing**\n\n- Automated bank transaction testing and feature certification workflows for **500+ banks**, managing **10,000+ test parameters**.\n- Delivered three modules: Archives (centralized parameter management replacing Excel), Orchestrator (VM parameter injection and automation with shell scripts) and Analytics (job status, execution progress, reporting).\n- Cut testing time by **~90%**, shortened CAB certification from **1 month to 3–4 days** and reduced manual reporting effort by **~70%**.', 'p1-software-engineer-1'),
 h('Projects', 'p1-projects'),
 md('**Tixolve – AI Knowledge and Support Platform** | GitHub | Aug 2025 – Present\n\n- Built an AI support platform for document search, Q&A, and automated query resolution using **Java 21, Spring Boot, and Spring AI**.\n- Implemented **hybrid retrieval** with PostgreSQL/pgvector and **RAG responses with citations**, enabling users to verify answers against source documents.\n- Integrated conversational support with **ticket creation through Kafka**, status tracking, and live notifications using WebSockets.', 'p1-projects'),
 h('Achievements', 'p1-achievements'),
 md('- Solved **800+** algorithm and data structure problems on LeetCode, CodeChef and HackerRank.\n- LeetCode rating **1710+** (**top 14% globally**); CodeChef **4 star**.\n- Google Kickstart 2020: **rank 575**.', 'p1-achievements'),
]
t = {'id': 'projects.resume.resume', 'subject': 'projects', 'slug': 'resume', 'title': 'Resume — Backend & AI Engineer', 'group': 'Resume', 'order': 1,
     'summary': 'The résumé exactly as submitted: summary, skills, Rakuten Symphony (AutoRCA, Anomaly Detection, Tracing), Candescent (iSAT), Tixolve and achievements — every number you will be asked to defend.',
     'difficulty': 'core', 'estMinutes': {'learn': 5, 'revise': 2}, 'origin': 'source', 'tags': ['projects', 'resume'],
     'sources': [{'id': f'{S}#p1', 'title': 'Bijit Sahu — Backend & AI Resume (final)'}],
     'related': ['projects.work.autorca', 'projects.deep-dive.part-2-anomaly-detection-v2', 'projects.deep-dive.part-3-distributed-tracing', 'behavioral.motivation.q01-about-me'],
     'learn': learn, 'questions': [],
     'revise': {'mustKnow': ['AutoRCA: time to first diagnosis 90–120 min → 15–30 min; cited first diagnosis posted to the ticket.',
                             'AutoRCA scale: 1,000+ alarms → up to 20 investigated clusters; 10 workers, 50 tickets in ~23 min (~36% faster than sequential).',
                             'AutoRCA reliability: structured outputs, NO_DATA refusal path, scope lines, stored prompts; 9-ticket review → 7 of 9 usable (5 exact, 2 partial).',
                             'Anomaly Detection: STL/MAD baselines, correlation, statistical filtering, Mahalanobis; ~900 raw flags → 2–3 verified alarms per 15 min (~300x).',
                             'Multivariate stage: 100% recall, all 60 injected faults, zero false positives.',
                             'Tracing: OpenTelemetry, one trace ID → waterfall across 10–15 microservices; one lookup instead of log correlation.',
                             'iSAT (Candescent, Jul 2023 – Oct 2025): 500+ banks, 10,000+ parameters; Archives · Orchestrator · Analytics.',
                             'iSAT results: testing time ~90% down, CAB certification 1 month → 3–4 days, manual reporting ~70% down.',
                             'Tixolve (Aug 2025 –): Java 21, Spring Boot, Spring AI; hybrid retrieval on PostgreSQL/pgvector, RAG with citations, tickets through Kafka, WebSockets.',
                             'Achievements: 800+ problems; LeetCode 1710+ (top 14%); CodeChef 4 star; Kickstart 2020 rank 575.'],
                'traps': ['Résumé says 90–120 min baseline; the Project Deep Dive §1.1 says 30 to 90 minutes — know which document you are quoting (both kept verbatim).'],
                'compare': [], 'complexity': [], 'codePatterns': [], 'topQuestions': [],
                'memoryCue': 'AutoRCA 90–120 → 15–30 · 900 → 2–3 · 10–15 services · 500+ banks · month → 3–4 days.',
                'sheet': ['AutoRCA: 90–120 min → 15–30 min to first diagnosis; 7 of 9 usable (5 exact, 2 partial).', 'Anomaly: ~900 flags → 2–3 verified alarms (~300x); 60/60 injected faults, zero false positives.', 'iSAT: 500+ banks, 10,000+ parameters, ~90% less testing time, 1 month → 3–4 days.']}}
write_topic('projects', t)
frag = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout
frag = '\n'.join(l for l in frag.split('\n') if not re.search(r'@|\+91', l))
write_frag('resume', 'Resume.txt', frag, clear=True)
write_ledger('resume', {'topic': t['id'], 'sourcesRead': [{'id': f'{S}#p1', 'fragments': 1, 'words': words(frag)}],
  'decisions': [{'action': 'dropped', 'items': ['email address', 'phone number'], 'reason': 'contact details are not study material; kept out of the site and the fragment'},
                {'action': 'kept-verbatim', 'items': ['90–120 minutes baseline'], 'reason': 'Deep Dive says 30–90; each source verbatim, not reconciled (noted as a trap in revise)'},
                {'action': 'formatted', 'items': ['job date ranges joined to the job-title heading'], 'reason': 'right-aligned date column in the PDF'}],
  'verbatimCheck': 'hand-transcribed from PyMuPDF styled dump (bold kept); plain-mode fragment; coverage.mjs'})
