# FACTS — AI-assisted coding interviews (senior SWE / backend)

Research date: 2026-11-28. These are web research notes, not authored site content. Numbers in [brackets] point to the **Sources** list at the end.

## Evidence labels (each claim carries one)

| Tag | Meaning |
|---|---|
| **[P]** | Primary: the company itself published it (engineering blog, careers page). |
| **[P*]** | Primary page exists, but I could not fetch it (403 or bot wall). The content comes from search excerpts or a third-party mirror. Verify before quoting. |
| **[V]** | Vendor primary: an interview-platform company (HackerRank, CoderPad, Karat) describing its own product or survey. It has a commercial interest. |
| **[R]** | Press reporting, such as a news outlet citing an internal document. Not a company publication. |
| **[S]** | Secondary: a prep site, ex-employee guide, or aggregated candidate reports (Glassdoor, LeetCode, Blind). **Not** a company-published format. |
| **(single)** | Only one source found. Treat as uncertain. |

Rule followed: a company's format is stated as fact only when it carries [P]. Everything else is labelled as reported.

---

## 1. Formats that exist

| # | Format | What happens | Who publicly describes it |
|---|---|---|---|
| F1 | **AI-enabled coding round in a provided IDE** | A browser pad (usually CoderPad) with an AI chat panel and a fixed list of models. The AI reads the files but cannot edit them, so the candidate pastes code in. The work runs in stages on one multi-file codebase: bug fix, then implement, then optimise. | Meta [S][3][4]. LinkedIn [S][16]. Google pilot [R][13]. Meta's own Full Loop guide says allowed tools are "explained in your preparation materials" [S citing Meta]. |
| F2 | **Bring-your-own-environment (BYOE) build, screen shared** | The candidate's own IDE plus AI tools (Cursor, Claude Code, Copilot, ChatGPT). The problem is open-ended and evolving, usually greenfield or from an empty repo or starter code. | Canva [P][1][2]. DoorDash [P*][9]. Assembled [P][5]. Shopify [S][15]. Rippling [S][17]. |
| F3 | **"Build a product with agents" onsite (long box)** | Plan with interviewers, build alone for about 2 h with any AI tooling, then demo and code review. | Sierra [P][6]. Applied Intuition [P][7]. |
| F4 | **Repo-based debugging / code comprehension** | An existing codebase you didn't write. You read, debug, optimise, or fix a failing behaviour, with AI allowed. | Coinbase [P*][8]. Google pilot ("read, debug, and optimize") [R][13]. Meta phase 1 [S][3]. CoderPad's CEO says AI interviews use "large existing codebases (1,000–2,000 lines)" [V via S][12]. |
| F5 | **Review / improve someone's PR or AI output** | You get a colleague's draft PR, or AI-generated code with a subtle bug. You find the problems and improve the code, possibly iterating with agents. | Sierra debugging interview, pilot, AI level "TBD" [P][6]. Coinbase "code review, and rollback scenarios" [P*][8]. HackerRank recommends "debug-and-explain" [V][10]. |
| F6 | **Mid-task requirement change / approach comparison** | Requirements change halfway. Or you generate two approaches and defend the one you would ship. | HackerRank recommendation [V][10] (single). Shopify follow-ups reported as "evolving problem" [S][15]. |
| F7 | **AI-assisted system design** | A design discussion where AI may be used. Tests taste and trade-offs rather than recall of patterns. | Coinbase, "in trial" [P*][8] (single). |
| F8 | **Behavioural questions about real AI use** | Concrete examples of how you used AI at work. | Coinbase [P*][8]. |
| F9 | **No-AI rounds kept alongside** | Classic DSA or phone screen with no AI. | Applied Intuition phone screen, 45 min, no AI [P][7]. Assembled keeps AI-free CS-fundamentals sessions [P][5]. Meta keeps one classic round [S][3]. Anthropic: live interviews "all you – no AI assistance unless we indicate otherwise" [P][18]. LinkedIn: AI only "if your interviewer or interview module explicitly indicates" [P][19]. |

How common is it? A Karat survey of 400 engineering leaders found that >60% (62%) still prohibit AI in interviews [V][11]. An interviewing.io survey (n=67, mostly FAANG, 2025) found 0% of FAANG respondents reporting meaningful AI-driven process changes, versus 67% of startup respondents [S][12]. The Pragmatic Engineer reports that startups, more than Big Tech, are adding "use AI while screen-sharing" rounds [S][20]. All of these are 2025 to early-2026 data and may be stale.

---

## 2. Time boxes (as published or reported)

| Context | Duration | Label |
|---|---|---|
| DoorDash AI-assisted working session | 60 min | [P*][9] |
| Meta AI-enabled round | 60 min (about 5–6 min orientation, about 30–40 min implementation and optimisation) | [S][3][4] |
| Rippling AI round | about 60 min (90 min in one senior report) | [S][17] |
| Shopify pair-programming | about 75 min reported; prep guide suggests practising 45 min | [S][15][21] (conflicting) |
| Sierra onsite build | 2 h build, plus plan and review sessions with no stated box | [P][6] |
| Applied Intuition onsite | 45 min system design, then 2 h prototype build, then demo | [P][7] |
| Canva, Assembled, HackerRank guidance | not specified | [P][1][2][5], [V][10] |

---

## 3. Rules: what's allowed, who provides the tool

- **Provided tool, fixed models.** Meta's CoderPad reportedly offers a model menu (GPT-5, GPT-4o mini, Claude Sonnet/Haiku/Opus 4.x, Gemini 2.5 Pro, Llama 4 Maverick). The AI reportedly can't edit files [S][3][4]. One report says the model "may be weaker / modified system prompt" [S][3] (single, disputed). For Google's pilot, an internal Gemini variant is reported [R/S][13].
- **Own tools.** Canva: "preferred AI tools", for example Copilot, Cursor, Claude [P][1]. Its interviewer guide says to set up your "preferred AI-integrated development environment" and a basic project skeleton in your language beforehand [P][2]. DoorDash: arrive "with a working setup", with starter code "in your preferred language" [P*][9]. Sierra and Applied Intuition: any AI tooling or framework [P][6][7].
- **Visibility.** On HackerRank and CoderPad, interviewers can watch the AI chat live and the transcript is saved in the report [V][10][22]. Assume every prompt is seen.
- **Optional vs expected.** At Canva it is expected ("we insist") [P][1]. Meta's prep materials reportedly say it is optional with no bearing on the outcome, but ex-Meta authors dispute that in practice [S][4]. Rippling reports vary between optional, required, and declined, and one round was no-AI [S][17]. Candidates who "barely used" the AI when it was expected reported being dinged [S][17].
- **Default when unstated is no AI.** Anthropic [P][18] and LinkedIn [P][19] both say AI is allowed only where explicitly permitted. Always confirm with the recruiter.

---

## 4. What interviewers say they evaluate (signals and rubrics)

**Published by companies [P]:**
- **Canva** [1][2]: break down ambiguous requirements; know "when and how to leverage AI effectively"; "identify and fix issues in AI-generated code"; production-standard output. Its three rubric areas [2]:
  - engineering problem-solving: scope, prioritisation, edge cases
  - technical depth and ownership: understand and explain the code, spot production issues
  - AI collaboration effectiveness: delegate appropriately, critically evaluate and refine
  - The bar: code that "could be submitted as a pull request for peer review".
- **Assembled** [5]: "can you guide AI and then recognize whether an implementation is correct and efficient"; maintainable, tested code; product judgement (performance, fault tolerance, usability); understand the problem before building.
- **Sierra** [6]: initiative, ownership, judgement, system understanding, product thinking; agency (pivot when stuck); scoping within the time; how AI was used; code review of data model, abstractions, extensibility; path to production.
- **Applied Intuition** [7]: decision-making, technical excellence. Its interviewers said they were most confident in signals on practical skills, unfamiliar challenges, technical communication, and logical thinking. Code elegance was weak signal in the build, so it stays in the no-AI phone screen.
- **Coinbase "AI Fluency"** [P*][8], with three axes:
  - Usage: appropriate and responsible use
  - Application: knowing when AI fits; designing workflows that work in practice
  - Understanding Limits: privacy and security implications; compensating with human judgement
- **Meta** (four criteria, reported as stated by Meta) [S][3]: problem solving, code quality, verification, communication. These are the same competencies as its classic coding rounds. Internal guidance reportedly says "should use AI, but need to show you understand the code".

**Vendor views [V]:** HackerRank [10] says correctness is "the easy part". It scores noticing gaps between AI output and the actual need, catching AI mistakes before they ship, explaining why the code is correct, and what you delegate versus double-check. CoderPad [22] lists prompting, judgement, debugging, and decision-making, and names "catches and fixes AI mistakes" as the top signal. Karat [11] says process, judgement, and ownership predict performance better than "does it compile". Only 27% of organisations train interviewers for this.

**Cross-source consensus (themes that recur in 4 or more independent sources):**
1. Plan and clarify before prompting.
2. Verification: run often, test edge cases, review every diff.
3. Ownership: you can explain every line, and you, not the AI, make the design decisions.
4. Communication: narrate intent *before* prompting, not after.
5. Production or product judgement: performance, failure modes, what's missing for production.

---

## 5. Red flags and failure modes reported

| Failure mode | Where it's described |
|---|---|
| Treating AI as a "complete solution generator" ("Hands-Off") | Canva [P][2]; Assembled "magic solution generator" [P][5] |
| "Feature Marathon": accepting outputs fast to maximise features | Canva [P][2] |
| "AI Showcase": showing off prompting instead of solving | Canva [P][2] (single) |
| Pasting the raw problem or asking for the full solution, with no plan | [S][3][4][14][15] |
| Unable to explain generated code | [S][16][17]; HackerRank [V][10] |
| Accepting working but messy AI code. "even if the AI gives you code that works, you have to go over it and fix it" (relayed from a Shopify interviewer) | [S][15] |
| Letting AI make architectural decisions, such as an unnecessary base class | [S][14] |
| Not running code after each change, leading to late cascading failures; stacking generated components untested | [S][14][15] |
| Getting stuck on bugs the AI can't fix out of the box | Assembled [P][5] |
| Skipping code-reading in an unfamiliar repo and losing time debugging | [S][3] |
| Running out of time before the optimise or follow-up stage | [S][3][16][17] |
| Going silent while prompting, or narrating only after the fact | [S][14] |
| AI-specific bugs: money precision and rounding, dropped constraints, standard rules applied where the problem had custom rules, import errors | [S][17] |
| Over-reliance feedback ("relied too heavily on AI") | Rippling candidate via [S][14]; Meta [S][3] |
| Under-use when AI was expected | [S][17] |
| Unfamiliar with the tool or environment, or no working setup | DoorDash introduced a candidate guide because pilot candidates arrived without a configured IDE [P*/S][9]; [S][16] |

---

## 6. Advice (most-cited, with source type)

- **Before:** set up and rehearse your IDE, agent, and a fallback browser chat. Practise full timed runs [P][2][9]; [S][3][15]. Ask for the practice pad if one exists (Meta "puzzle") [S][3].
- **Opening minutes:** read the repo or prompt, ask clarifying questions, and sketch your approach *without* AI [P][1][2]; [S][4][14].
- **"Tell us what you think before getting help from AI"** when the interviewer asks a question [P][2].
- **Delegate well-defined subtasks** (scaffolding, API lookup, boilerplate, test drafts). Keep design decisions yourself [P][1][2][5]; [S][4].
- **Small verifiable steps:** run after every generation, test edge cases, review every line as you would a teammate's PR [P][2]; [S][4][14].
- **Narrate:** say what you'll prompt and why, then read the output critically aloud [S][4][14].
- **Cut scope deliberately.** Skip CRUD or auth boilerplate to focus on what's unique [P][6].
- **Close strongly:** state the production gaps, what you'd improve with more time, and how it scales [P][2][6].

---

## 7. Representative task prompts (reported)

The wording below is condensed. Each label says how the task is known.

**Feature or build in an existing or starter repo**
1. "Build a control system for managing aircraft takeoffs and landings at a busy airport." This is ambiguous and iterative. — Canva [P][1]
2. Solve a scoped problem end to end by building the backend *and* frontend, with open-ended design requirements. — Assembled [P][5]
3. Pick an idea from your own domain, plan it with interviewers, build it with AI tools in 2 h, then demo and defend the code and the path to production. — Sierra [P][6]; similar at Applied Intuition [P][7]
4. Add features to an existing 1,000–2,000-line codebase under a time limit. — CoderPad CEO via interviewing.io [V/S][12]
5. Implement a system to track food deliveries and their cost, with historical rates and rounding, in 2–3 building parts. — Rippling [S][17]
6. Practical feature in an existing app, such as an expenses chatbot or scheduled HR changes. — Rippling [S][17] (2 reports)
7. Logger with pluggable handlers and search, or a logging library with rate limiting. — Rippling / LinkedIn [S][16][17]

**Debug or code comprehension**
8. Read, debug, and optimise an existing codebase. — Google pilot [R][13]
9. Multi-file codebase you didn't write. Phase 1: find and fix a bug (type cast, off-by-one, wrong conditional), then explain the tests. — Meta [S][3]
10. Repo-based debugging plus rollback scenarios. — Coinbase [P*][8]
11. Find the subtle bug in this AI-generated code and explain it (AI allowed). — HackerRank recommendation [V][10]

**Review**
12. Review and improve a colleague's draft PR that adds a cross-cutting feature to a medium-sized codebase, iterating with coding agents. — Sierra [P][6] (pilot)
13. Review AI-generated code, such as a registration endpoint whose error message says 3 characters while the check enforces 8, or code that assumes keys exist and throws KeyError. — ex-Meta author [S][4]

**Refactor or extend under changing requirements**
14. LRU cache from scratch, then configurable capacity, pluggable storage backends, and a user-facing naming layer. — Shopify [S][15]. Also at LinkedIn with concurrency and production-readiness follow-ups [S][16].
15. Robot navigation on a grid with obstacles, then multiple robots, configurable maps, and path validity. — Shopify [S][15]
16. Build toward a goal with AI, then handle a changed requirement mid-task. Or generate two approaches and defend the one you'd ship. — HackerRank [V][10]

**Tests**
17. Use AI to draft unit tests including edge cases, then verify them yourself. Shopify interviewers reportedly probe test strategy, such as suggesting parameterised tests. — [S][4][15]

**Performance**
18. Optimisation stage: larger, tiered test inputs expose a slow algorithm, and you may need to switch algorithms (Meta-style problems such as maze solver, friend recommender, card game, maximise unique characters). — Meta [S][3]
19. Implement Unix `tail`, then optimise so the whole file is not loaded into memory. — Shopify [S][15]

**Small app or data processing**
20. Parse, filter, and sort JSON-like entity data, built from scratch. Also task scheduler with filtering and sorting, and expense rule engine. — LinkedIn / Rippling [S][16][17]

---

## 8. Biggest uncertainties

- **Meta, Google, LinkedIn, Shopify, and Rippling have not published their formats.** Everything about them is reported ([S]/[R]). Model lists, phase structures, and durations may change or differ by team or level.
- **The Coinbase and DoorDash posts are primary but couldn't be fetched (403).** Their details come from search excerpts or a Japanese mirror, and the figures conflict (about 80% vs about 100% AI-generated code).
- **The Shopify signal conflicts.** Candidates report AI is encouraged. A CoderPad article on Thawar has a "No AI allowed" heading whose scope is unclear [S][21]. The round length is reported as 75 min, while a prep guide suggests 45.
- **Optional vs expected AI use is inconsistent.** It varies within the same company (Rippling, Meta).
- **No published numeric rubrics.** The only numeric scale found was a "4-point, 3 = pass" reported for LinkedIn [S][16] (single).
- **Data goes stale.** Coinbase reportedly reviews questions quarterly because models make them easy [P*][8]. The survey data is 2025 to early 2026.

---

## Sources

1. Canva Engineering, Simon Newton, "Yes, You Can Use AI in Our Interviews. In fact, we insist" (2025-06-11). https://www.canva.dev/blog/engineering/yes-you-can-use-ai-in-our-interviews/ [P]
2. Canva Engineering, Karl Hörnlund, "AI Interview Success: An Interviewer's Inside Guide" (2025-10-20). https://www.canva.dev/blog/engineering/ai-interview-success/ [P]
3. Hello Interview, Evan King (ex-Meta Staff), "Meta's AI-Enabled Coding Interview: How to Prepare" (undated, 2025–26). https://www.hellointerview.com/blog/meta-ai-enabled-coding [S]
4. interviewing.io, Githire B. Wahome (ex-Meta), "How to use AI in Meta's AI-assisted coding interview (with real prompts and examples)" (undated, 2025–26). https://interviewing.io/blog/how-to-use-ai-in-meta-s-ai-assisted-coding-interview-with-real-prompts-and-examples [S]
5. Assembled, John Wang (CTO), "How we learned to stop worrying and love the AI (in coding interviews)" (2025-04-08). https://www.assembled.com/blog/how-we-learned-to-stop-worrying-and-love-the-ai-in-coding-interviews [P]
6. Sierra, V. Iyengar, A. Asemanfar, A. Wang, "The AI-native interview" (2026-04-22). https://sierra.ai/blog/the-ai-native-interview [P]
7. Applied Intuition Engineering, Kesav Viswanadha, "Hiring engineers for the age of agents" (2026-07-22). https://www.appliedintuition.com/engineering-blog/hiring-engineers-age-of-agents [P]
8. Coinbase, "Interviewing Engineers in the AI Era: Lessons from a Year of Rebuilding" (2026-07, reported). https://www.coinbase.com/blog/interviewing-engineers-in-the-ai-era-lessons-from-a-year-of-rebuilding [P*, 403]. Read via mirror: https://scrapbox.io/ohbarye/Interviewing_Engineers_in_the_AI_Era:_Lessons_from_a_Year_of_Rebuilding
9. DoorDash Careers, I. Rudovol & A. Danilychev, "Why DoorDash is rebuilding its engineering interviews around AI" (2026-03-19). https://careersatdoordash.com/blog/doordash-is-rebuilding-its-engineering-interviews-around-ai/ [P*, bot wall]. Secondary: https://www.aceround.app/blog/doordash-ai-assisted-engineering-interview/
10. HackerRank Blog, Danielle Bechtel, "How to Interview Engineers Who Use AI Coding Assistants" (2026-07-29). https://bloghr.wpengine.com/blog/how-to-interview-engineers-who-use-ai-coding-assistants/ [V]
11. Karat, engineering interview trends / AI Workforce Transformation report. https://karat.com/engineering-interview-trends-2026/ ; https://karat.com/technical-interviews-ai-era/ ; summary: https://www.interviewquery.com/p/technical-interviews-2026-ai-shift [V]
12. interviewing.io, Aline Lerner, "How is AI changing interview processes? Not much and a whole lot." (2025, updated 2025-10-08). https://interviewing.io/blog/how-is-ai-changing-interview-processes-not-much-and-a-whole-lot [S]
13. Google pilot (Business Insider reporting; Google VP Brian Ong quoted). Summaries: https://letsdatascience.com/news/google-pilots-ai-assistants-in-engineering-interviews-1737eba2 ; https://careers.northeastern.edu/blog/2026/05/13/googles-ai-assisted-coding-interview-2026-guide/ [R/S]
14. Hello Interview, "AI coding interviews" guide. https://www.hellointerview.com/learn/ai-coding [S]
15. Hello Interview, Evan King, "Shopify AI-enabled coding". https://www.hellointerview.com/blog/shopify-ai-enabled-coding [S]
16. Hello Interview, Evan King, "LinkedIn AI-enabled coding". https://www.hellointerview.com/blog/linkedin-ai-enabled-coding [S]
17. PracHub, "Rippling AI Coding Interview: How the Round Works" (22 AI-round reports, counted 2026-11-02). https://prachub.com/resources/rippling-ai-coding-interview-how-the-round-works-and-how-to-prepare [S]
18. Anthropic, "How to collaborate with Claude during our hiring process". https://www.anthropic.com/candidate-ai-guidance [P]
19. LinkedIn Careers, "Responsible AI usage guide". https://careers.linkedin.com/Howwehire/ai-usage [P]
20. The Pragmatic Engineer, "How GenAI is reshaping tech hiring" and The Pulse #146. https://newsletter.pragmaticengineer.com/p/how-genai-changes-tech-hiring ; https://newsletter.pragmaticengineer.com/p/the-pulse-146 [S, partly paywalled]
21. CoderPad, "In the AI era, Shopify is investing in junior engineers" (Farhan Thawar). https://coderpad.io/blog/hiring-developers/in-the-ai-era-shopify-is-investing-in-junior-engineers-not-cutting-them/ ; Pragmatic Engineer podcast with Thawar (2025-07): https://newsletter.pragmaticengineer.com/p/how-ai-is-changing-software-engineering [V/S]
22. CoderPad AI-fluency docs and pages. https://coderpad.io/ai-fluency/ ; https://coderpad.io/resources/docs/ai-fluency/ [V]. HackerRank help, "AI-Assisted Interviews": https://hackerrank-knowledge-base.help.usepylon.com/articles/5821380141 [V]
23. CoderPad, "AI in the interview is not cheating, it is the job, according to Meta" (quotes Meta). https://coderpad.io/blog/hiring-developers/ai-in-the-interview-is-not-cheating-it-is-the-job-according-to-meta/ [V]
