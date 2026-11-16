import json, sys
OUT = sys.argv[1]
A = "authored"
def h(level, text, id_): return {"type": "heading", "level": level, "text": text, "id": id_, "origin": A}
def md(t): return {"type": "markdown", "md": t, "origin": A}

learn = [
 h(2, "Overview", "overview"),
 md("Two moments in every loop decide how the end of an interview lands: **\"Do you have any questions for us?\"** and **\"What's your notice period?\"**. The first shows judgement and genuine interest; the second decides whether the company can plan around you. Both are cheap to prepare and easy to fumble.\n\nThis page adds what the other prep material does not already cover: questions **tailored to each round**, and the notice-period situations beyond the core script."),
 {"type": "callout", "variant": "note", "origin": A, "title": "Already covered elsewhere — linked, not repeated",
  "md": "- **Seven general questions to ask** (typical week, biggest team challenge, how technical decisions are made, first-year success, on-call, what strong engineers share, roadmap): Behavioral › Part VIII Reference › *Questions to ask them*.\n- **Core notice-period script** (\"My notice period is [X] days… Would the company support a buyout?\") and its drill-downs (join in 30 days, extend the date, waive notice, who pays the buyout): Salary Negotiation › Q8.\n- **When to resign** (only on a signed offer, with a BGV plan) and the backward plan from your exit date: Salary Negotiation › §8."},

 h(2, "Questions to ask, by round", "questions-by-round"),
 md("Rule of thumb: **two or three per round**, each one something you actually want answered, each one matched to what that interviewer can answer. A question the careers page answers wastes your slot."),
 {"type": "table", "origin": A, "headers": ["Round", "Ask (pick 2–3)", "What you learn"], "rows": [
   ["**HR / recruiter**", "\"What are the remaining stages, and when is the decision expected?\"<br>\"How is the level for this role decided, and at which stage is it confirmed?\"<br>\"What is the hybrid / WFH policy, and is it written into the offer?\"", "Timeline to align parallel processes; whether level is negotiable; policy you can hold them to"],
   ["**Hiring manager**", "\"Is this a new headcount or a backfill? If a backfill, what did the previous person move on to?\"<br>\"What is the first problem you would hand to the person in this role?\"<br>\"How often do you do 1:1s, and how do you give feedback?\"", "Why the role exists; real scope vs JD; management style"],
   ["**Technical / peer**", "\"What happens between merging a PR and it running in production?\"<br>\"Which piece of tech debt hurts most, and is time budgeted for it?\"<br>\"How are incidents reviewed — is there a blameless postmortem?\"", "Engineering maturity (CI/CD, tests, ownership culture)"],
   ["**Skip-level / director**", "\"How does this team's work show up in the company's goals this year?\"<br>\"How has the org changed in the last year, and what changes next?\"<br>\"What separates engineers you promote to senior from those you don't?\"", "Strategic importance (= job security, headcount); reorg risk; promotion bar"]]},
 {"type": "callout", "variant": "mistake", "origin": A, "title": "Questions that hurt you",
  "md": "- Compensation, leave or perks in a **technical** round — that belongs to HR (see Salary › §8: avoid discussing money with interviewers).\n- \"What does your company do?\" — shows no homework.\n- \"How did I do?\" / \"Did I get it?\" — puts the interviewer on the spot; ask about next steps instead.\n- Saying \"No, I think you covered everything\" — always have at least one ready."},
 {"type": "callout", "variant": "interview", "origin": A, "title": "Make the question earn a follow-up",
  "md": "Connect it to what you heard: *\"You mentioned the migration to Kafka — how is the team splitting time between that and feature work?\"* A question built on their own words shows you listened, and it usually opens a two-way conversation, which is what interviewers remember."},

 h(2, "Notice period: situations beyond the core script", "notice-period"),
 md("India norms: product companies commonly have **30–90 day** notice periods written into the appointment letter. **Buyout** means paying (or having the new employer reimburse) the notice pay for the unserved days — whether it is allowed, and whether it is computed on basic or gross, depends on your current employer's policy. **Early release** is at your manager's / HR's discretion and is easier after a clean handover plan. Some employers let you **adjust unused earned leave** against notice; check the policy rather than assuming."),
 {"type": "table", "origin": A, "headers": ["Situation", "Honest-but-safe answer"], "rows": [
   ["Long notice (60–90 days) and they want 30", "\"My contractual notice is 90 days. I'll request early release with a handover plan, and buyout is an option if your policy reimburses it. Realistically I can confirm a date within a week of signing.\""],
   ["\"Can you join in 15 days?\"", "Only say yes if it is true. Otherwise: \"Fifteen days isn't possible without breaching my notice terms. The earliest realistic date is [date]; I'll try to bring it forward once I have a signed offer.\""],
   ["\"Are you already serving notice?\"", "State the exact fact: not resigned / resigned on [date], last working day [date]. If serving notice: \"My last day is fixed, so I can join on [date] with certainty.\""],
   ["\"Will you keep interviewing during notice?\"", "\"Once I accept an offer in writing I stop other processes and tell those recruiters.\" Then actually do it."],
   ["\"Why should we wait 90 days?\"", "\"Because a clean exit is how I'd leave you too. I'll use the time to prepare — read your public docs, set up the stack — so the ramp-up is shorter.\""]]},
 {"type": "callout", "variant": "warn", "origin": A, "title": "Never",
  "md": "- Promise a joining date you cannot keep — a missed date can cost the offer.\n- Claim you are \"serving notice\" when you have not resigned: BGV and the relieving letter will show the real dates.\n- Abscond to join early: you lose the relieving/experience letter and full-and-final settlement, which the next BGV will ask for."},

 {"type": "interactive", "component": "Flashcards", "origin": A, "caption": "Say your answer aloud, then flip.", "props": {"cards": [
   {"front": "Recruiter: \"Do you have any questions?\" (pick one)", "back": "\"What are the remaining stages, and when is the decision expected?\" — or — \"How is the level for this role decided, and when is it confirmed?\""},
   {"front": "Hiring manager: your best question", "back": "\"Is this a new headcount or a backfill?\" / \"What is the first problem you would hand to the person in this role?\" / \"How often do you do 1:1s, and how do you give feedback?\""},
   {"front": "Technical interviewer: your best question", "back": "\"What happens between merging a PR and it running in production?\" / \"Which tech debt hurts most, and is time budgeted for it?\" / \"How are incidents reviewed?\""},
   {"front": "Skip-level: your best question", "back": "\"How does this team's work show up in the company's goals this year?\" / \"What separates engineers you promote to senior from those you don't?\""},
   {"front": "\"Can you join in 15 days?\" (you have 60 days' notice)", "back": "\"Not without breaching my notice terms. The earliest realistic date is [date]; I'll try to bring it forward — early release or buyout — once I have a signed offer.\""},
   {"front": "\"Why should we wait 90 days for you?\"", "back": "\"Because a clean exit is how I'd leave you too. I'll use the time to prepare so the ramp-up is shorter.\""},
   {"front": "\"Will you keep interviewing during your notice?\"", "back": "\"Once I accept an offer in writing I stop other processes and tell those recruiters.\""},
   {"front": "\"Are you already serving notice?\"", "back": "State the exact fact: not resigned yet / resigned on [date], last working day [date]. Never claim notice you haven't started."}]}},
]

Q = [
 {"id": "q-hr-questions-for-us", "q": "\"Do you have any questions for us?\" — how do you choose what to ask?",
  "a": "Ask two or three questions you genuinely want answered, matched to the interviewer's role: timeline and level with HR; why the role exists, first problem and feedback style with the hiring manager; path to production, tech debt and incident reviews with engineers; strategic importance and promotion bar with a skip-level. Build at least one on something they said in the interview. Avoid comp in technical rounds and anything the careers page answers.",
  "followUps": ["Which question would you ask a skip-level that you wouldn't ask a peer?", "What if they already answered your prepared questions during the interview?", "What do you learn from \"new headcount or backfill\"?"],
  "difficulty": "core", "origin": A},
 {"id": "q-hr-backfill", "q": "Why ask whether a role is a new headcount or a backfill?",
  "a": "It tells you why the role exists. New headcount usually means the team is growing and the work is new — more ambiguity, more ownership. A backfill means existing systems and expectations; asking what the previous person moved on to (internal promotion vs leaving) is a soft signal about growth paths and attrition.",
  "followUps": ["How would you react if the answer is \"three people left this year\"?", "What follow-up would you ask about a new team?"],
  "difficulty": "intermediate", "origin": A},
 {"id": "q-hr-join-15-days", "q": "\"Can you join in 15 days?\" — your notice period is 60 days.",
  "a": "Do not say yes unless it is true. \"Fifteen days isn't possible without breaching my notice terms. The earliest realistic date is [date]; I'll request early release with a handover plan, and buyout is possible if your policy supports it — I can confirm within a week of signing.\" (Core buyout script and drill-downs: Salary › Q8.)",
  "followUps": ["What if they say the offer depends on a 30-day join?", "Who pays the buyout, and how is it computed?", "Can earned leave be adjusted against notice?"],
  "difficulty": "core", "origin": A},
 {"id": "q-hr-wait-90-days", "q": "\"Why should we wait 90 days for you?\"",
  "a": "\"Because a clean exit is how I'd leave you too.\" Then reduce their risk: offer to try for early release, give a firm latest date, and use the notice time to prepare (read public docs, set up the stack) so ramp-up is faster. Don't badmouth the long notice or your employer.",
  "followUps": ["Would you be willing to accept a lower offer to justify the wait?", "What would you do in the notice period to be productive sooner?"],
  "difficulty": "intermediate", "origin": A},
 {"id": "q-hr-serving-notice", "q": "\"Are you already serving notice?\"",
  "a": "Give the exact fact — not resigned, or resigned on [date] with last working day [date]. Never claim to be serving notice when you have not resigned: background verification and the relieving letter show real dates. If you are serving notice, your joining date is certain, which is a strength — say so.",
  "followUps": ["Why did you resign before having an offer?", "What is your last working day, and is it fixed?"],
  "difficulty": "core", "origin": A},
 {"id": "q-hr-interview-during-notice", "q": "\"Will you keep interviewing during your notice period?\"",
  "a": "\"Once I accept an offer in writing I stop other processes and tell those recruiters.\" Mean it — accepting and continuing to shop (or reneging) damages your reputation with recruiters who move between companies.",
  "followUps": ["What if a better offer comes during notice?", "How would you decline an offer you already accepted?"],
  "difficulty": "intermediate", "origin": A},
]

doc = {
 "id": "hr.round.essentials", "subject": "hr", "slug": "hr-round-essentials",
 "title": "HR Round: Questions to Ask & Notice-Period Answers",
 "summary": "Round-by-round questions to ask (HR, hiring manager, tech, skip-level) and honest-but-safe answers for notice-period situations — 15-day joins, 90-day waits, serving notice.",
 "difficulty": "core", "estMinutes": {"learn": 12, "revise": 2}, "origin": "authored",
 "tags": ["hr-round", "questions-to-ask", "notice-period", "buyout", "joining"],
 "sources": [],
 "related": ["salary.negotiation.playbook"],
 "learn": learn, "questions": Q,
 "revise": {
  "mustKnow": [
   "Ask 2–3 questions per round that you genuinely want answered, matched to that interviewer's role.",
   "HR: remaining stages + decision date; how level is decided and when it is confirmed; WFH policy in writing.",
   "Hiring manager: new headcount or backfill; first problem you'd own; 1:1 and feedback cadence.",
   "Tech: merge-to-production path; worst tech debt and whether time is budgeted; incident reviews.",
   "Skip-level: how the team ties to company goals; recent/next org changes; senior promotion bar.",
   "Build one question on something they said — it shows listening.",
   "Notice: 30–90 days is common; buyout and early release depend on your employer's policy.",
   "Never promise a joining date you can't keep; never claim to be serving notice if you haven't resigned."
  ],
  "traps": [
   "Asking comp/perks in a technical round.",
   "\"No questions, you covered everything\" — always keep one in reserve.",
   "Saying yes to a 15-day join to please HR, then missing it.",
   "Absconding to join early — you lose the relieving letter and F&F that the next BGV asks for."
  ],
  "compare": [
   {"title": "What to ask whom", "headers": ["Round", "Best question", "Signal"], "rows": [
     ["HR", "When is the decision, and when is level confirmed?", "Timeline, level flexibility"],
     ["Hiring manager", "New headcount or backfill?", "Why the role exists"],
     ["Tech", "Merge → production: what happens?", "Engineering maturity"],
     ["Skip-level", "How does this team map to company goals?", "Strategic importance"]]}
  ],
  "complexity": [],
  "codePatterns": [],
  "topQuestions": [
   {"q": "Do you have any questions for us?", "a": "2–3 genuine, role-matched questions; one built on what they said.", "followUps": ["What if they've already answered them?"]},
   {"q": "Can you join in 15 days? (60-day notice)", "a": "Not without breaching terms; give the earliest realistic date; early release / buyout after a signed offer.", "followUps": ["Who pays the buyout?"]},
   {"q": "Why should we wait 90 days?", "a": "A clean exit is how I'd leave you too; firm latest date; prepare during notice.", "followUps": ["What would you do in the notice period?"]},
   {"q": "Are you serving notice?", "a": "Exact facts only — dates are verified in BGV.", "followUps": ["Why resign before an offer?"]}
  ],
  "memoryCue": "Four doors, four keys: HR = When? · Manager = Why this role? · Engineer = How does code ship? · Skip = Why does this team matter? — and for notice: True date, Clean exit.",
  "sheet": [
   "Questions to ask: HR → timeline & level; HM → backfill? first problem?; Tech → merge-to-prod; Skip → team ↔ company goals.",
   "Notice: give the true earliest date; early release/buyout only after a signed offer.",
   "Never claim to be serving notice if you haven't resigned — BGV checks dates."
  ]
 }
}
json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=2)
w = sum(len(json.dumps(b).split()) for b in learn)
print("blocks", len(learn), "questions", len(Q), "learn words ~", w)
