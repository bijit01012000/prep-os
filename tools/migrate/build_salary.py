import json, sys, re

OUT = sys.argv[1]
S = "pdf:Salary-Guide"

def h(level, text, id_, src=None):
    b = {"type": "heading", "level": level, "text": text, "id": id_}
    if src: b["sources"] = [src]
    return b
def md(t, src): return {"type": "markdown", "md": t, "sources": [src]}
def table(headers, rows, src): return {"type": "table", "headers": headers, "rows": rows, "sources": [src]}
def callout(variant, t, src=None, title=None, origin=None):
    b = {"type": "callout", "variant": variant, "md": t}
    if title: b["title"] = title
    if src: b["sources"] = [src]
    if origin: b["origin"] = origin
    return b

learn = []
# ---------- intro ----------
learn += [
 h(2, "Overview", "overview"),
 md("**Salary Negotiation Guide** — Condensed edition: numbers, evidence, scripts and every HR follow-up. Market figures are public and self-reported; verify per company. Not financial advice.", f"{S}#intro"),
 callout("note", "Your recurring pay is about 18.7 LPA, so any strong offer looks like a big jump. That is normal and nothing to apologise for. In every conversation, move HR's attention from your old number to the role's level, band and scope, back your ask with one real proof point, and stay collaborative. You win through preparation, interview performance (level drives pay more than haggling) and holding a second written offer.", f"{S}#intro", title="The idea."),
 table(["OPEN", "CLOSE", "FLOOR (never say aloud)"], [["30 LPA fixed", "28-30 LPA fixed", "27 LPA fixed"]], f"{S}#intro"),
]
# ---------- s1 ----------
learn += [
 h(2, "1. Your current pay and the maths HR will do", "s1-current-pay"),
 md("""- Say exactly: "17 LPA fixed plus a 10% target variable (about 18.7 recurring). The 1 LPA joining bonus was one-time." Never inflate: payslips, Form 16 and bank statements are commonly verified, and a mismatch can cost the offer.
- HR's quick maths: 27 = +59% on fixed, +44% on recurring; 28 = +65% / +50%; 30 = +76% / +60%. Big hikes are common when moving into product companies. Answer with the level and band, never a percentage debate.
- Check before any call: your actual last-cycle variable payout, any stock you hold, your notice period and buyout rules, and the clawback terms of your Rakuten joining bonus (joined Nov 2025).""", f"{S}#s1"),
]
# ---------- s2 ----------
learn += [
 h(2, "2. The formula for every answer: R - C - A", "s2-rca"),
 table(["", "Step"], [
   ["**R**", "Range: state your number first and clearly: \"around 30 LPA fixed\". Always say \"fixed\"."],
   ["**C**", "Case: one reason plus one proof point. Never a list of technologies."],
   ["**A**", "Ask: end with a question (\"What is the band for this level?\"), then stop talking."]], f"{S}#s2"),
]
# ---------- s3 ----------
learn += [
 h(2, "3. Your three proof points (use one per answer) and 15-second pitch", "s3-proof-points"),
 table(["Proof", "Detail"], [
   ["**Impact**", "Candescent: cut CAB certification testing from about a month to 3-4 days (a clone feature took data prep from ~20 days to 3; running multiple ATM server instances in one VM took execution from ~10 days to 1-2), speeding certification of banking software used by 500+ banks. Say \"I built the clone feature and proposed the execution change\"; explain how it was measured."],
   ["**Depth**", "Rakuten Symphony: observability for distributed microservices: Jaeger-based tracing views (bubble, line, heat map), anomaly-detection views with upper bounds, Auto RCA correlating logs, alarms and metrics, and cross-team log standardisation. Collect 1-2 real metrics (services covered, teams, users, time saved). Do not reuse the placeholder % on your resume."],
   ["**AI**", "Tixolve: 6-microservice platform (Spring Cloud Gateway, Keycloak, PostgreSQL + pgvector, Kafka, Redis) with RAG search and an LLM chat assistant. Always say it is a personal project, not production."]], f"{S}#s3"),
 callout("interview", "\"I've spent over three years on real systems in banking and telecom: an automation platform that cut certification testing from about a month to 3-4 days, and now observability and root-cause analysis for distributed microservices. On my own I built an AI platform with RAG. That's the profile behind around 30 LPA fixed.\"", f"{S}#s3", title="15-second pitch"),
]
# ---------- s4 ----------
learn += [
 h(2, "4. How HR works, and your leverage", "s4-how-hr-works"),
 md("""- **Bands by level:** every role maps to a level with a min-mid-max band; recruiters rarely go outside it without approval. Approvals take time, so they only start when they believe you will accept. Internal parity worries them. Recruiters are measured on closing, so a clear reason plus a clear number makes their internal case easy.
- **Two company types:** many Indian companies anchor on current pay with a hike rule; big product companies price by level and band. Ask: "What is the band for this level?"
- **Vocabulary:** anchor (first number), BATNA (your best alternative: staying at ~18.7 or another offer), floor (27), exploding offer (short deadline; ask for an extension).
- **Strengths:** scarce distributed-systems/observability experience, Java/Spring Boot, self-built RAG platform, referrals in place, strong DSA. **Weaknesses:** low current pay (anchoring risk), AI work mostly personal, Candescent was frontend/full-stack heavy, ~16 months at Rakuten by March 2027. Handle with honest framing (Q6, Q10).
- **Biggest lever:** a second written offer. Stack interviews so offers land within 1-2 weeks of each other.""", f"{S}#s4"),
]
# ---------- s5 ----------
learn += [
 h(2, "5. Comparing offers, vesting and take-home", "s5-comparing-offers"),
 md("""- **Framework:** Year-1 cash = fixed + expected variable + sign-on; steady state (yr 3+) = fixed + variable + annual stock vest; 4-year total = sum of years; guaranteed cash = fixed + sign-on.
- **Vesting:** Amazon RSUs are reported at 5/15/40/40 over four years with sign-ons in years 1-2 to offset (year 2 can feel like a pay cut). Some companies front-load. Unlisted ESOPs are lottery tickets: ask strike price, valuation, dilution, exit path. Always read your own offer letter.
- **Labour codes:** in force since 21 Nov 2025; "wages" (basic + DA) must be at least ~50% of total pay, raising PF and gratuity and often lowering monthly take-home at the same CTC. Ask for basic share, monthly in-hand and what "fixed" includes (HRA, employer PF, insurance). Confirm specifics with HR and a CA.
- **Clawbacks:** joining/sign-on bonuses usually repay if you leave within ~12 months or more. Ask period, pro-rating, and whether it applies on resignation.""", f"{S}#s5"),
 table(["Hypothetical, LPA", "A: 30 fixed + 10% var", "B: 32 base + 10% var + 40 stock (25%/yr) + 3 sign-on", "C: 34 base + sign-on 12/8 + 60 stock (5/15/40/40)"], [
   ["Years 1 / 2 / 3 / 4 total", "33 / 33 / 33 / 33", "48.2 / 45.2 / 45.2 / 45.2", "49 / 51 / 58 / 58"],
   ["4-year total", "132.0", "183.8", "216.0"],
   ["Cash only: year 1 / year 4", "33 / 33", "38.2 / 35.2", "46 / 34"]], f"{S}#s5-table"),
 md("C wins on total but its guaranteed cash falls after year 2 and depends on staying 3+ years and the stock price; A is the most predictable. Compare offers with one method, not headlines. Stock assumed flat.", f"{S}#s5-table"),
 {"type": "interactive", "component": "OfferCalculator", "props": {}, "origin": "authored",
  "caption": "Enter fixed, variable %, sign-on per year, stock grant and vesting schedule for up to three offers — see Year 1–4 totals, cash-only and 4-year total, using the same framework as the table above (stock assumed flat)."},
 callout("tip", "Check your inputs against the table: A (30 fixed, 10% var) must give 33 every year; B (32 + 10% + 40 stock at 25%/yr + 3 sign-on) gives 48.2 then 45.2; C (34 + sign-on 12/8 + 60 stock at 5/15/40/40) gives 49 / 51 / 58 / 58. If your calculator agrees, you are applying one method to every offer.", origin="authored", title="Sanity-check the method"),
]
# ---------- s6 ----------
learn += [
 h(2, "6. Build your target", "s6-build-target"),
 md("""- **Level beats haggling:** at ~3.3 years expect SDE-2 / L4 (senior usually needs more years and scope). Level is set mainly by interview performance (system design, project depth), then scope, sometimes a competing offer. If down-levelled, ask what evidence justifies the higher level and how the band and promotion timeline differ.
- **Data sources:** Levels.fyi (filter company/level; self-reported, check dates), referrals (best: ask for the band, not colleagues' pay), LeetCode/Blind threads (discount 2021-22), Glassdoor/AmbitionBox (floor reference). Use 3+ points, medians, last 12 months.""", f"{S}#s6"),
 table(["Company type", "Reported figure", "Caveat"], [
   ["Big tech SDE-2 / L4", "Base ~28-42 LPA; total ~50-90 with 40-60% RSUs over 4 years", "Instahyre guide; wide range"],
   ["Amazon SDE II India", "Median total ~63 LPA", "Levels.fyi; back-loaded vesting"],
   ["Google L4 Bengaluru", "Median total ~75 LPA", "Levels.fyi; RSU-heavy"],
   ["Flipkart SDE 2", "Base ~30-35 LPA; total ~36-43", "Levels.fyi, candidate posts; Feb 2025 offer: 28 base + stock"],
   ["Mid-size product / GCC", "Fixed high 20s to low 30s (3-4 yrs)", "My estimate; verify via referrals"]], f"{S}#s6-market"),
 table(["Tier", "Opening (fixed)", "Target (fixed)", "Also negotiate"], [
   ["Mid-size product / GCC", "30", "28-30", "Variable %, sign-on, level"],
   ["Flipkart-tier / strong product", "33-35", "30-34", "Stock, sign-on, variable"],
   ["Big tech (if leveled SDE-2/L4)", "Top of the band the recruiter confirms (often mid-30s to 40)", "Upper half of band", "RSU size/vesting, sign-on yrs 1-2"]], f"{S}#s6-tiers"),
 callout("warn", "27 is ~44% above recurring pay; a floor should include a premium for the risk and effort of changing jobs. Medians include RSUs: negotiate on base and sign-on. Re-set your floor per company.", f"{S}#s6-tiers", title="Floor logic"),
]
# ---------- s7 ----------
learn += [
 h(2, "7. Your value story: pitching backend and AI honestly", "s7-value-story"),
 md("""- **What companies pay for:** impact (CAB result), scope/ownership (cross-team log standards), depth (tracing, Auto RCA), scarcity (observability + Java/Spring + RAG), speed to productivity (already in microservices; built a six-service platform).
- **Rehearse each proof at 3 depths:** 15 seconds, 60 seconds, and a drill-down. Be ready for: how you measured it, who approved it, trade-offs, what broke, what Jaeger did vs what you built, how correlation worked and how you validated it. Never claim to have built the whole platform or led the team unless true.
- **AI script:** "I'm primarily a backend engineer with growing applied-AI skills. At work I've worked on anomaly-detection views for performance metrics and on root-cause correlation across logs, alarms and metrics. On my own I built a RAG platform end to end, so I understand retrieval quality, latency and cost trade-offs. My LLM work is project experience, not years in production, and I want a role that takes it there."
- **Backend credibility:** write down two or three backend pieces you personally built (Spring Boot services, Auto RCA correlation, log standardisation, Tixolve gateway/Kafka/caching) and prepare to explain them in depth. This matters more than any salary script.""", f"{S}#s7"),
]
# ---------- s8 ----------
learn += [
 h(2, "8. Timeline, sequencing and leaving Rakuten", "s8-timeline"),
 table(["Stage", "Do", "Avoid"], [
   ["Application form / recruiter screen", "Enter current pay accurately. Ask for level and band once; if pressed say \"around 30 fixed\".", "Inflating pay; refusing a number twice; a very low expected figure"],
   ["Technical rounds", "Perform: level drives pay.", "Discussing money with interviewers"],
   ["HR round", "Use Part 10 answers; confirm fixed vs CTC.", "Revealing the floor; verbal acceptance"],
   ["Verbal offer", "Thank, ask for a written breakdown, take 1-2 days.", "Reacting with a number"],
   ["Written offer", "Review against checklist; counter once, with reasons.", "Many small asks over days"],
   ["Accept / resign", "Accept only when all changes are in writing; resign only after a signed offer and a BGV plan.", "Resigning on a verbal offer; burning bridges"]], f"{S}#s8"),
 md("""- **Parallel processes:** align final rounds within 2-3 weeks; truthfully tell recruiters your timing; ask for 3-5 working days on written offers; use a real offer honestly (level and fixed range, not invented figures).
- **Backward plan for 1 March 2027 exit (today: mid-Nov 2026):** 30-day notice: resign by ~30 Jan, offer signed mid-Jan; 60-day: resign by ~31 Dec, offer signed mid-Dec; 90-day: resign by ~1 Dec, offer by late Nov (very tight). Add 1-2 weeks for background verification; ask about buyout or early release. A mid-March/April joining beats a weak offer.
- **Resigning:** only with a signed offer; expect a counter-offer, decide beforehand whether anything would change your mind (counters fix pay, rarely the reasons you left); stay professional; check buyout terms, joining-bonus clawback, relieving/experience letters, full-and-final settlement, non-compete clauses.""", f"{S}#s8"),
]
# ---------- s9 ----------
learn += [
 h(2, "9. Scripts and emails", "s9-scripts"),
 table(["Moment", "Say"], [
   ["Recruiter: current and expected CTC?", "\"My fixed is 17 LPA with a 10% target variable. I'd like to understand the level and band first so my number is realistic.\" If pushed: \"For a backend role at this level, around 30 LPA fixed, depending on scope.\""],
   ["HR round opening", "\"I'm excited about [specific thing]. I'm looking at around 30 LPA fixed, reflecting the scope and what I've delivered: certification testing cut from a month to 3-4 days, and root-cause work across distributed services. I'm flexible on structure. What's the band for this level?\""],
   ["Verbal offer", "\"Thank you, great news. Could you send the full breakdown in writing: fixed, variable and payout conditions, sign-on or stock with vesting, level and title? I'll respond within two working days.\" (No number, no reaction.)"],
   ["Counter, then stop talking", "\"I've reviewed it and I'm keen to join. To say yes I'd need fixed pay at 29 LPA, based on the level and scope and [proof point]. Is there a way to get there?\" Count to ten."],
   ["Involve the manager", "\"I'm excited about working with [manager]. Could we set up a short call so I can share what I'd bring and align on level and scope?\" (Ask through the recruiter.)"]], f"{S}#s9-say"),
 table(["Email", "Template"], [
   ["Counter", "\"Thank you for the offer; I'm excited about the role. I'd like to move forward if we can adjust fixed pay to 29 LPA, reflecting the scope of the role and my work on [proof]. If fixed is constrained, I'd welcome a sign-on or a review of the level.\""],
   ["More time", "\"I'm grateful for the offer and want to decide carefully. Could I have until [date]? I'll reply sooner if possible.\""],
   ["Competing offer (only if true)", "\"I hold another written offer with fixed pay of about [X] LPA at a comparable level, and I'd prefer to join you because of [reason]. If we can reach [Y], I'm ready to accept this week.\""],
   ["Accept / decline", "Accept: \"Delighted to accept on the terms in your email of [date] (fixed [X], [items]); please share the formal letter and BGV steps.\" Decline: \"Thank you for your time; the package doesn't match what I was looking for at this stage. I'd welcome staying in touch.\""]], f"{S}#s9-email"),
]

# ---------- s10 questions ----------
Q = []
def q(n, title, tests, say, drills, traps, extra_note=None, followups_extra=None):
    rows = [[d, a] for d, a in drills]
    a = f"**Tests:** {tests}\n\n**SAY:** {say}\n\n| Drill-down | Answer |\n|---|---|\n" + "\n".join(f"| {d} | {x.replace('|','\\|')} |" for d, x in drills) + f"\n\n**Traps:** {traps}"
    if extra_note: a += "\n\n" + extra_note
    item = {"id": f"q-salary-q{n}", "q": f"Q{n}. {title}", "a": a,
            "followUps": [d for d, _ in drills] + (followups_extra or []),
            "difficulty": "core", "sources": [f"{S}#Q{n}"], "origin": "source"}
    Q.append(item)
    return item

q(1, "What are your salary expectations?", "budget fit, homework, flexibility",
  "\"Around 30 LPA fixed for a backend role at this level. I've spent over three years on real systems: at Candescent I cut certification testing for banking software from about a month to 3-4 days; at Rakuten Symphony I work on tracing and root-cause analysis across distributed microservices; and I built a six-service RAG platform on my own. That's what 30 fixed reflects. I'm flexible on structure. What's the band for this role?\"",
  [("Give a range?", "\"29 to 32 fixed, depending on level and scope.\" HR anchors on the low end: only give a range whose low end you would sign."),
   ("Above our budget.", "\"What is the budget tied to, the level or the band? If level, what would scope it higher? If fixed is capped, I'm open to a sign-on or written review, but want fixed near my range.\""),
   ("What's your minimum?", "\"I don't think in minimums; I look at the whole package. Could you share the band?\" Never say 27."),
   ("Is it negotiable?", "\"Happy to talk, especially if scope is bigger than I understood. Fixed pay matters most.\""),
   ("Fixed or CTC?", "\"Fixed. Variable and stock on top.\""),
   ("25 now, review in 6 months?", "\"A future promise is hard to compare with pay today. Let's close more of the gap now, perhaps a sign-on reflecting the review, plus a written review.\"")],
  "giving a hike % instead of a figure; \"whatever is standard\"; saying \"negotiable\" first; forgetting \"fixed\".")
q(2, "What is your current compensation?", "your anchor, honesty, consistency with documents",
  "\"17 LPA fixed plus a 10% target variable, about 18.7 recurring. The 1 LPA joining bonus last November was one-time, so I don't count it. My expectation is based on this role's scope and level, not just my current pay.\"",
  [("Why only 17 after 3 years?", "\"My pay was set when I joined Rakuten in Nov 2025, late in the cycle, so I haven't had a revision. It isn't a good reference for this role.\""),
   ("Was variable paid in full?", "\"[State your real last-cycle payout %.]\""),
   ("Any stock or ESOPs?", "\"[Exact: yes with details, or no.]\""),
   ("What's in your CTC?", "\"17 fixed, 1.7 target variable, [employer PF/insurance inside it]. Breakdown at offer stage.\""),
   ("Share payslips?", "\"Yes, at the offer stage.\"")],
  "rounding up; counting the joining bonus as recurring; sounding embarrassed.")
q(3, "That's a big jump from 17. Why 30?", "justification under mild pressure (they compute ~76%)",
  "\"I understand it looks big on paper. My pay was set at joining and doesn't reflect what this level pays; data for backend engineers with ~3 years at product companies supports 30 fixed. More important is what I bring: I cut certification testing for banking software used by 500+ banks from a month to 3-4 days, and I work on tracing and root-cause analysis across distributed services. Please evaluate me against the level and band rather than a percentage on my old number. Where does this role sit?\"",
  [("Peers are at 22-24.", "\"May be true for other roles. This one is distributed-systems ownership. If the band is lower, how was the level set, and can it be scoped higher?\""),
   ("Paying for potential?", "\"Not potential: things I've shipped and measured.\""),
   ("Skills not at that level.", "\"Fair, that's what the technical rounds test. If I clear the bar, comp should reflect the level.\""),
   ("Is 30 from another offer?", "[Only if true] \"I have another process at a similar stage.\" Otherwise: \"Market data for the level and what I'd bring.\""),
   ("We can do 26.", "\"Where is the gap, fixed or something like a sign-on? At 28 fixed I can decide quickly.\"")],
  "apologising; rent/EMI reasons; friends' pay; arguing percentages.")
q(4, "We can only offer 24-25 LPA.", "whether you accept the first offer",
  "\"Thank you, I'm excited about the role and want to make it work. 24-25 is below my target. At 28 fixed I can decide quickly. Is there room in fixed, and if not, in sign-on or level?\"",
  [("Best offer, budget capped.", "\"Is the cap tied to level or band? If level, what makes it a higher-level role? If fixed is capped, a year-one sign-on covering the gap helps me say yes.\""),
   ("Revisit in 6 months.", "\"Happy to, in writing with criteria and a target range, and bridge the first six months with a sign-on.\""),
   ("Answer by Friday.", "\"Could I have until Tuesday after the written offer? I'll reply sooner if there's flexibility.\""),
   ("Others would accept 24.", "\"I respect that. If the budget is firm I'd rather say so now than accept something I'd be unhappy with.\""),
   ("Take it or leave it.", "\"Thanks for being direct; I'll revert by [date].\" Below your floor: decline politely.")],
  "yes in the first minute; threats; lowering your number before they respond.")
q(5, "Our policy is only a 30-40% hike.", "current number versus the role",
  "\"I understand the policy. Could we price this by the level and band instead of a percentage on current pay? My pay sits below market because it was set at joining. If the band supports 28 or more, that's where I'd like to be. Which level is this mapped to?\"",
  [("Policy can't bend.", "\"Then other levers: a sign-on, a higher level, or a written review with a defined revision.\""),
   ("Parity with the team.", "\"Fair. Parity is set by level, so where does this role map? Scope and skills should count too. Could you share the band?\""),
   ("Only 3 years' experience.", "\"In those years: banking certification automation and distributed observability with measurable results. Please look at scope, not years.\"")],
  "arguing the policy is wrong; accepting hike maths without asking for the band; complaining about your employer.")
q(6, "Why leave Rakuten after about a year?", "stability, motives, badmouthing",
  "\"I've enjoyed Rakuten and learned a lot about observability and distributed systems. Next I want deeper backend and AI engineering with more design ownership, which this role offers. It's about the work, not a reaction to anything, and I want somewhere to grow long-term.\"",
  [("Job-hopping?", "\"About two years at Candescent; I moved when the business context changed and I wanted deeper backend work. I'm choosing for long-term fit.\""),
   ("Will you leave in a year?", "\"My intention is to stay and grow. If the work is meaningful I have no reason to leave.\""),
   ("Did you get an appraisal?", "\"I joined in November, so I haven't been through a cycle.\" (Factual, not a complaint.)"),
   ("Why before appraisal season?", "\"Driven by the opportunity, not the calendar.\""),
   ("What would make you stay?", "\"What I want is backend and AI scope, and I see it more clearly here.\" (About the role.)")],
  "complaining; \"for more money\"; sounding like you leave when grass looks greener.",
  extra_note="> **See also (linked, not repeated):** the full 60–90 second spoken answers to \"Why are you looking to change jobs?\" and \"You joined Rakuten only ~11 months ago. How do we know you won't leave us quickly too?\" live in Behavioral › Motivation and Fit (Q2, Q3). Use this short HR version in the salary round; use the Behavioral version when a hiring manager asks.")
Q[-1]["related"] = ["behavioral.motivation.why-changing-jobs", "behavioral.motivation.wont-leave-quickly"]
q(7, "Do you have other offers?", "market value, urgency, honesty",
  "[Adjust to the truth] \"I'm interviewing at a few companies; this role is high on my list because of [real reason]. Nothing in writing yet, but a couple of processes are at final stages with decisions expected around [month]. If your timeline fits I'd love to complete this process.\"",
  [("Which companies?", "\"I'd rather not name them while processes are open; comparable product companies. Happy to share timelines.\""),
   ("What amount?", "\"I'd prefer not to share specifics; fixed around 30 LPA is what I'm seeing for this level.\" (Only if true.)"),
   ("If we match, will you join?", "\"If package and role are right, yes; you're my preference because of [reason].\""),
   ("You're bluffing.", "\"Not at all; I'll share the written offer when I have it.\""),
   ("Written offer?", "\"[Exact truth.]\"")],
  "inventing an offer; using it as a threat instead of information.")
q(8, "Notice period and joining date?", "how soon you can start, flexibility",
  "\"My notice period is [X] days. I want a proper handover, so I'd plan to join around [date], and I'm checking buyout or earlier release. Would the company support a buyout?\"",
  [("Join in 30 days?", "\"[If true: yes, with a buyout. Else: I'll try and confirm once I hold a signed offer.]\""),
   ("Extend the date?", "\"For a sensible reason, within [period].\""),
   ("Waive notice?", "\"I'd ask after a signed offer, handling the exit professionally.\""),
   ("Will the company pay the buyout?", "[Ask it yourself] \"Some companies reimburse it; that would help me join sooner.\"")],
  "promising a date before knowing buyout options; resigning before a signed offer.")
q(9, "If your employer counters, will you stay?", "loyalty risk",
  "\"My reasons are scope and growth, deeper backend and AI work, not just pay. A counter wouldn't change that unless it changed the work. I don't take offers lightly, and once I accept I'll stand by it.\"",
  [("What if they double your pay?", "\"Pay matters, but it wouldn't replace the scope I'm looking for.\""),
   ("Told your manager?", "\"Not yet; I'll speak with them after a signed offer.\""),
   ("Tempted?", "\"I've decided what I'm looking for, and this role fits it.\"")],
  "\"I might stay if they pay more\"; promising what you're unsure of.")
q(10, "Does your experience justify this level (backend and AI)?", "whether resume claims survive a direct question",
  "\"Yes, specifically. Backend: Spring Boot services at Candescent and Rakuten; root-cause correlation of logs, alarms and metrics; and a six-service platform with gateway, auth, Kafka events and pgvector search. AI: anomaly detection for performance metrics at work and a RAG assistant built end to end on my own. My LLM work is hands-on project experience, not years in production, and I want a role that takes it there.\"",
  [("Shipped an LLM feature to production?", "\"Not in a production product yet. End to end in a personal project (chunking, embeddings, retrieval, LLM layer, caching), so I know the trade-offs. At work: anomaly detection on production metrics, not LLM features.\""),
   ("Looks frontend-heavy.", "\"Some work is visualisation, but the harder problems were backend: signal correlation, dependency reasoning, getting teams to produce consistent data. [Name two backend pieces you built.]\""),
   ("What did you build in Auto RCA?", "\"[Exact contribution: 'the team built it; my part was...'.]\" Prepare verbatim."),
   ("How does RAG work, limits?", "\"[Chunk and embed, store, retrieve top matches, pass as context. Limits: retrieval quality, chunking, hallucination on weak context, cost and latency.]\""),
   ("Why an AI premium?", "\"I'm asking to be paid for backend scope; AI is an extra I bring.\"")],
  "claiming production LLM experience; tech lists without a story; calling a personal project \"work\".")
q(11, "\"We see you as SDE-2, not senior.\"", "whether you accept a lower level without asking why",
  "\"Thanks for the clarity. What does the senior level expect, so I can see the gap? If SDE-2 is right for now, I'd like the top of its band and to understand the path to senior here.\"",
  [("What would senior need?", "\"I've owned ambiguous cross-team work (log standardisation) and designed a platform end to end. Where is the gap?\""),
   ("Senior needs more years.", "\"Scope matters too. If the level is firm, the top of the band plus a time-bound written promotion review.\""),
   ("Band tops out at X.", "\"Then the top of the band given the evidence, with a written 6-12 month review.\"")],
  "claiming senior without evidence; accepting a lower level with no band or path.")
q(12, "\"Would you take lower fixed for more stock?\"", "risk appetite, comp literacy",
  "\"Depends on the stock: if it's liquid, vests sensibly and I can value it with confidence, I'd balance. But fixed is my foundation, so I'd want it close to my range and value stock on top. What's the vesting schedule and how is it valued?\"",
  [("How do you value stock?", "\"Listed: current price, discounted for vesting and risk. Unlisted ESOPs: strike, last valuation, dilution, exit path, cautiously.\""),
   ("24 fixed + big grant.", "\"Because value depends on the market, I'd keep fixed near 28 and treat stock as upside.\""),
   ("More variable instead?", "\"I prefer fixed locked in. What are the variable payout conditions?\""),
   ("Refreshers?", "\"Is there a refresher policy? How does total comp evolve after the first grant?\"")],
  "illiquid or long-dated stock replacing fixed pay; hopeful valuations.")
q(13, "Joining bonus, sign-on and clawback.", "do you understand one-time pay and its risks",
  "\"A sign-on would bridge the gap and cover what I'm leaving behind. Could you share the amount, payment timing and clawback terms: how long, pro-rated, and resignation or only termination for cause?\"",
  [("Sign-ons are rare.", "\"Then let's revisit fixed, the level, or a written review.\""),
   ("Paid after 6 months.", "\"First instalment at joining, the rest by the first anniversary.\""),
   ("2-year clawback.", "\"Twelve months, pro-rated monthly; two years is long for the amount.\""),
   ("What are you forfeiting?", "\"Payouts due after my exit, such as current-cycle variable.\" [Know your figure.]")],
  "asking for a sign-on without knowing your forfeits; skipping clawback details.")
q(14, "\"If we match, will you accept today?\"", "is your number real",
  "\"If you can do 29 fixed with the other terms in writing, I'm ready to accept. Please send the written offer and give me [1-2 days] to confirm.\" Say it only if you mean it; if they say yes, accept.",
  [("Would you sign now?", "\"As soon as I see the terms in writing.\""),
   ("What makes you say yes?", "\"29 fixed, the level and title discussed, and the sign-on in writing.\""),
   ("Anything holding you back?", "\"Only the details in the written offer.\"")],
  "\"I'll sign today\" without reading; raising your number after they said yes.")
q(15, "Pressure tactics and low offers.", "whether urgency, authority or silence makes you concede",
  "\"Thanks for being direct. I'd like to be fair to both sides, so let me consider the full package and come back by [date]. If anything changes on your side, I'm happy to talk.\"",
  [("Expires today.", "\"Any flexibility until tomorrow? If not, I'll tell you by end of day.\" Real constraints exist; fake ones often give."),
   ("Others are waiting.", "\"I understand; it's a big decision for both of us.\""),
   ("Can't talk to the manager.", "\"How is the decision made, so I can share what helps?\""),
   ("We don't negotiate.", "\"Could the level or sign-on have flexibility?\""),
   ("(Silence)", "Stay quiet for ten seconds, then: \"How do you see the next step?\""),
   ("Offer far below band.", "\"That's below what I expected for this level. Could you share the band so I understand how it was set?\"")],
  "reacting emotionally; filling silence with concessions; treating a deadline as fact.")
q(16, "What are you looking for beyond salary?", "motivation and fit",
  "\"Three things: ownership of design, not just tickets; harder distributed-systems and applied-AI problems with strong engineers; and a team that gives feedback and room to grow. Salary matters and should be fair, but those are why I'm excited.\"",
  [("What does ownership mean?", "\"Making design decisions, handling trade-offs, following work to production and support.\""),
   ("Best manager style?", "\"Clear context and goals, expects ownership, gives candid feedback.\""),
   ("Where in three years?", "\"A senior engineer owning a significant platform part, mentoring, growing in backend and AI.\"")],
  "money as the only reason; a generic list that fits any company.",
  extra_note="> **See also (linked):** the longer spoken answer \"What's the most important thing you're looking for in your next role?\" is Behavioral Q5 — same theme (ownership, team), different wording; both kept.")
Q[-1]["related"] = ["behavioral.motivation.what-i-want-next"]
q(17, "Verification: payslips, documents, background check.", "will your numbers survive checks",
  "\"Happy to share offer letters, recent payslips and relieving paperwork at the offer stage. What I've told you is accurate: 17 fixed, a 10% target variable and a one-time joining bonus.\"",
  [("Portal CTC differed.", "\"I may have entered the first-year total including the joining bonus; the recurring figure is what I gave. I'll clarify in writing.\" Correct any mismatch proactively."),
   ("Bank statements?", "\"Payslips and offer letters first; send the process if more is needed.\""),
   ("Previous HR contacts?", "\"Yes, once I've signed.\""),
   ("Anything we should know?", "\"Nothing that isn't on my resume.\"")],
  "any exaggeration; leaving inconsistent figures uncorrected.")

cards = []
for item in Q:
    say = item["a"].split("**SAY:** ", 1)[1].split("\n\n| Drill-down")[0]
    cards.append({"front": item["q"], "back": say})

learn += [
 h(2, "10. Seventeen HR questions with every drill-down", "s10-hr-questions"),
 md("Learn the shape: agree with the concern, give one proof, redirect to level and band, end with a question. Practise the drill-downs aloud. [Brackets] need your real facts.", f"{S}#s10"),
 {"type": "interactive", "component": "Flashcards", "props": {"cards": cards}, "origin": "authored",
  "caption": "HR's likely question on the front, the guide's SAY script on the back. Say it aloud before flipping. All 17 questions with every drill-down and trap are in the Questions section."},
 callout("note", "The full Q1–Q17 (Tests, SAY, every drill-down and the traps) are listed once, in the **Questions** section of this topic, so they are not repeated here.", origin="authored"),
]
# ---------- s11 ----------
learn += [
 h(2, "11. Tactics, offer evaluation and practice", "s11-tactics"),
 table(["Tactic", "In your situation"], [
   ["Anchoring", "\"Around 30 fixed\" is your anchor; if HR opens at 24, counter 29-30 with evidence, not 26."],
   ["Never negotiate against yourself", "After \"I'd need 29 fixed\", stop talking; count to ten."],
   ["Bracketing", "Public range 29-32, private target 28-30, floor 27."],
   ["Reason + request", "\"Based on the level and my distributed-systems work, I'd need 29 fixed.\" Not rent or EMIs."],
   ["Calibrated questions", "\"What would it take to get fixed to 28?\" \"How is the band set?\""],
   ["Package thinking / give-and-get", "If fixed is capped, trade sign-on, level, review, stock, joining date; concede only for something (\"I can join in 45 days if fixed is 29\")."],
   ["Enthusiasm, time, one counter", "Warmth makes asks easier to approve; take 24-72 hours; counter once with everything together; no nibbling after yes."]], f"{S}#s11"),
 md("""- **Written-offer checklist (all on paper):** level and title; fixed breakdown (basic, HRA, allowances, employer PF, gratuity, insurance) and monthly in-hand; variable % and payout conditions; sign-on amount, schedule and clawback; stock grant, vesting, cliff, refreshers; benefits and WFH policy; joining date, probation, first revision date; notice and exit terms (buyout, non-compete); verification steps.
- **Red flags:** pressure to sign instantly; vague variable conditions; refusal to write level or band; long clawback or bond; verbal promises missing from the letter; vague answers on attrition or roadmap.
- **Decision matrix:** score each offer 1-5 on guaranteed cash, total comp, level and promotion path, scope and learning, team and manager, stability and brand, work-life balance; weight and add. Then ask which you would regret in a year if the stock fell or the team changed.
- **7-day practice plan:** D1 numbers and referral check; D2 write evidence stories and your exact Auto RCA and backend contributions; D3 say Q1-Q3 aloud 3x and record; D4 Q4, Q5, Q15 with a friend as HR, practise the silence; D5 Q6, Q9, Q10, Q11; D6 full mock calls; D7 review the checklist and rest.
- **Self-score (0-2 each):** stated a number with "fixed"; one real proof; moved to level or band; ended with a question; positive about current employer; did not reveal floor; under ~30 seconds; every claim defensible. Aim for 12+ of 16.""", f"{S}#s11"),
]
# ---------- recap ----------
learn += [
 h(2, "Recap card (read before every call)", "recap-card"),
 table(["", "Recap"], [
   ["**Numbers**", "Open ~30 fixed. Target 28-30. Floor 27 (private)."],
   ["**Current pay**", "17 fixed + 10% target variable = ~18.7 recurring; 1 LPA joining bonus one-time."],
   ["**Formula**", "Range, Case (one proof), Ask (a question). Then stop talking."],
   ["**Always**", "Say \"fixed\"; \"for this level and scope\"; ask \"What is the band?\", \"Fixed or CTC?\", \"Can I get that in writing?\"; \"I'd like a day to review.\""],
   ["**Never**", "Reveal 27; rent/EMI reasons; \"I missed my hike\"; hike percentages; any figure you cannot prove."]], f"{S}#recap"),
 callout("mistake", "- Quoting a **hike %** instead of a fixed figure invites a percentage debate (§1, Q5).\n- Saying **CTC** when you mean fixed — variable, PF and insurance inflate CTC; always say \"fixed\" (§2, Q1).\n- Comparing offers by **headline total**: C's 216 looks best, but its guaranteed cash drops to 34 in year 4 (§5).\n- **Resigning on a verbal offer** or before BGV is planned (§8).\n- **Nibbling** after a yes — counter once, everything together (§11).", origin="authored", title="Common mistakes (drawn from the guide)"),
]

# ---- DEMO SLICE: intro + s2 + s5 (+ calculator) + mistakes ----
def section(hid):
    i=[k for k,b in enumerate(learn) if b.get("type")=="heading" and b.get("id")==hid][0]
    j=i+1
    while j<len(learn) and not (learn[j].get("type")=="heading" and learn[j].get("level")==2): j+=1
    return learn[i:j]
mist = [b for b in learn if b.get("type")=="callout" and b.get("variant")=="mistake"][0]
mist = dict(mist); mist["md"] = "- Saying **CTC** when you mean fixed — variable, PF and insurance inflate CTC; always say \"fixed\" (§2).\n- Listing technologies instead of **one reason plus one proof point** (§2).\n- Talking after the Ask — the question ends the answer; then stop talking (§2).\n- Comparing offers by **headline total**: C's 216 looks best, but its guaranteed cash drops to 34 in year 4 (§5).\n- Ignoring **clawback** terms and the labour-code effect on monthly in-hand (§5)."
learn = section("overview") + section("s2-rca") + section("s5-comparing-offers") + [mist]
Q = [x for x in Q if x["id"] in ("q-salary-q1","q-salary-q3","q-salary-q12","q-salary-q13")]
doc = {
 "id": "salary.negotiation.playbook", "subject": "salary", "slug": "negotiation-playbook",
 "title": "Salary Negotiation Playbook",
 "summary": "Your numbers (open 30 / close 28-30 / floor 27 fixed), the R-C-A answer formula, proof points, how HR prices by band, comparing offers A/B/C over four years, scripts, emails and all 17 HR questions with drill-downs.",
 "difficulty": "core", "estMinutes": {"learn": 55, "revise": 2}, "origin": "source",
 "tags": ["salary", "negotiation", "offer", "hr-round", "compensation", "vesting"],
 "sources": [{"id": "pdf:Salary-Guide", "title": "Salary Negotiation Guide (condensed), 8 pp — all sections §1–§11, Q1–Q17, recap card"}],
 "related": ["hr.round.essentials", "behavioral.motivation.why-changing-jobs", "behavioral.motivation.wont-leave-quickly", "behavioral.motivation.what-i-want-next"],
 "learn": learn, "questions": Q,
 "revise": {
  "mustKnow": [
   "Numbers: open ~30 fixed, target 28-30, floor 27 (never said aloud).",
   "Current pay said exactly: 17 fixed + 10% target variable ≈ 18.7 recurring; 1 LPA joining bonus was one-time.",
   "Every answer = R-C-A: Range (\"around 30 LPA fixed\"), Case (one reason + one proof), Ask (\"What is the band for this level?\") — then stop talking.",
   "Three proof points: Impact (CAB testing month → 3-4 days), Depth (tracing, anomaly views, Auto RCA, log standards), AI (Tixolve — personal project).",
   "HR prices by level and band; move the talk from your old number to level/band/scope. Level is set mainly by interview performance.",
   "Biggest lever: a second written offer — stack interviews so offers land within 1-2 weeks.",
   "Compare offers with one method: Year-1 cash, steady state, 4-year total, guaranteed cash (fixed + sign-on). Stock assumed flat.",
   "Labour codes (since 21 Nov 2025): wages ≥ ~50% of pay → higher PF/gratuity, lower in-hand at same CTC — ask basic share and monthly in-hand.",
   "Verbal offer: thank, ask for written breakdown, take 1-2 days. Counter once, with reasons. Resign only after a signed offer and a BGV plan.",
   "Never: reveal 27, rent/EMI reasons, \"I missed my hike\", hike percentages, any figure you cannot prove."
  ],
  "traps": [
   "Giving a range: HR anchors on the low end — only give a range whose low end you would sign (29-32).",
   "Counting the joining bonus as recurring pay, or rounding current pay up — documents are verified.",
   "Offer C has the best 4-year total (216) but cash falls to 34 in year 4 and needs 3+ years and a stable stock price.",
   "\"25 now, review in 6 months\" — a future promise is not pay today; ask for sign-on + written review.",
   "Lower fixed for more stock: keep fixed near 28; illiquid/unlisted ESOPs are lottery tickets.",
   "Treating a deadline as fact; filling silence with concessions."
  ],
  "compare": [
   {"title": "Offers A / B / C (hypothetical, LPA)", "headers": ["", "A", "B", "C"], "rows": [
     ["Structure", "30 fixed + 10% var", "32 base + 10% var + 40 stock (25%/yr) + 3 sign-on", "34 base + sign-on 12/8 + 60 stock (5/15/40/40)"],
     ["Years 1/2/3/4", "33 / 33 / 33 / 33", "48.2 / 45.2 / 45.2 / 45.2", "49 / 51 / 58 / 58"],
     ["4-year total", "132.0", "183.8", "216.0"],
     ["Cash yr 1 / yr 4", "33 / 33", "38.2 / 35.2", "46 / 34"]]},
   {"title": "Open / target by tier (fixed, LPA)", "headers": ["Tier", "Open", "Target"], "rows": [
     ["Mid-size product / GCC", "30", "28-30"], ["Flipkart-tier / strong product", "33-35", "30-34"],
     ["Big tech (SDE-2/L4)", "Top of confirmed band", "Upper half of band"]]}
  ],
  "complexity": [],
  "codePatterns": [
   {"lang": "text", "caption": "Offer maths framework (§5)", "code": "Year-1 cash     = fixed + expected variable + sign-on\nSteady state    = fixed + variable + annual stock vest   (yr 3+)\n4-year total    = sum of years\nGuaranteed cash = fixed + sign-on"},
   {"lang": "text", "caption": "Counter script (§9)", "code": "\"I've reviewed it and I'm keen to join. To say yes I'd need fixed pay at 29 LPA,\nbased on the level and scope and [proof point]. Is there a way to get there?\"  → count to ten."}
  ],
  "topQuestions": [
   {"q": "What are your salary expectations?", "a": "\"Around 30 LPA fixed for a backend role at this level\" + one proof + \"What's the band for this role?\"", "followUps": ["Give a range?", "What's your minimum?", "Fixed or CTC?"]},
   {"q": "What is your current compensation?", "a": "17 fixed + 10% target variable ≈ 18.7 recurring; joining bonus one-time; expectation based on this role's level.", "followUps": ["Why only 17 after 3 years?", "Share payslips?"]},
   {"q": "That's a big jump from 17. Why 30?", "a": "Pay set at joining; evaluate against level and band, not a % on the old number; one proof; \"Where does this role sit?\"", "followUps": ["Peers are at 22-24.", "We can do 26."]},
   {"q": "We can only offer 24-25 LPA.", "a": "Below target; at 28 fixed I can decide quickly; room in fixed, else sign-on or level?", "followUps": ["Best offer, budget capped.", "Take it or leave it."]},
   {"q": "Our policy is only a 30-40% hike.", "a": "Price by level and band, not % on current pay; \"Which level is this mapped to?\"", "followUps": ["Policy can't bend.", "Parity with the team."]},
   {"q": "If we match, will you accept today?", "a": "Yes at 29 fixed with terms in writing; give me 1-2 days to confirm — say it only if you mean it.", "followUps": ["What makes you say yes?"]}
  ],
  "memoryCue": "30 / 28 / 27 — Open, Close, Floor. Then R-C-A: Range, Case, Ask… and silence (count to ten).",
  "sheet": [
   "Salary: open ~30 fixed, target 28-30, floor 27 (private); always say \"fixed\".",
   "Current pay: 17 fixed + 10% var ≈ 18.7 recurring; joining bonus one-time — never inflate.",
   "R-C-A: Range → one proof → \"What is the band for this level?\" → stop talking.",
   "Compare offers by one method (Yr-1 cash, steady state, 4-yr total, guaranteed cash); C=216 but cash drops to 34 by yr 4.",
   "Verbal offer → ask for written breakdown, 1-2 days; counter once; resign only on a signed offer."
  ]
 }
}
doc["title"] = "Salary Negotiation: R-C-A Answers & Comparing Offers"
doc["summary"] = "The R-C-A formula for every money answer (Range, Case, Ask) and how to compare offers by one method — Year-1 cash, steady state, 4-year total and guaranteed cash — with the exact A/B/C worked table and a calculator."
doc["estMinutes"] = {"learn": 15, "revise": 2}
doc["sources"] = [{"id": "pdf:Salary-Guide#intro", "title": "Salary Negotiation Guide (condensed) — The idea; Open/Close/Floor"},
                  {"id": "pdf:Salary-Guide#s2", "title": "§2 The formula for every answer: R - C - A"},
                  {"id": "pdf:Salary-Guide#s5", "title": "§5 Comparing offers, vesting and take-home (incl. A/B/C table)"},
                  {"id": "pdf:Salary-Guide#Q1-Q3-Q12-Q13", "title": "§10 HR questions Q1, Q3, Q12, Q13"}]
doc["related"] = ["hr.round.essentials"]
doc["revise"] = {
  "mustKnow": [
   "Numbers: open 30 LPA fixed, close 28-30 fixed, floor 27 fixed (never said aloud).",
   "Every answer = R-C-A: Range first (\"around 30 LPA fixed\" — always say \"fixed\"), Case (one reason + one proof point, never a tech list), Ask (\"What is the band for this level?\") — then stop talking.",
   "Move HR's attention from your old number to the role's level, band and scope.",
   "Year-1 cash = fixed + expected variable + sign-on.",
   "Steady state (yr 3+) = fixed + variable + annual stock vest; 4-year total = sum of years; guaranteed cash = fixed + sign-on.",
   "Amazon RSUs reported at 5/15/40/40 with sign-ons in years 1-2 to offset — year 2 can feel like a pay cut.",
   "Unlisted ESOPs are lottery tickets: ask strike price, valuation, dilution, exit path.",
   "Labour codes (since 21 Nov 2025): wages (basic + DA) ≥ ~50% of pay → higher PF/gratuity, often lower monthly in-hand at the same CTC.",
   "Sign-on clawbacks usually repay if you leave within ~12 months or more — ask period, pro-rating, resignation."
  ],
  "traps": [
   "Offer C has the best 4-year total (216.0) but guaranteed cash falls after year 2 (46 → 34) and depends on staying 3+ years and the stock price.",
   "Offer A (132.0) is the most predictable — 33 every year.",
   "Compare offers with one method, not headlines; the table assumes stock flat.",
   "Giving a range: HR anchors on the low end — only give a range whose low end you would sign.",
   "Lower fixed for more stock: keep fixed near 28 and treat stock as upside."
  ],
  "compare": [
   {"title": "Offers A / B / C (hypothetical, LPA)", "headers": ["", "A", "B", "C"], "rows": [
     ["Structure", "30 fixed + 10% var", "32 base + 10% var + 40 stock (25%/yr) + 3 sign-on", "34 base + sign-on 12/8 + 60 stock (5/15/40/40)"],
     ["Years 1/2/3/4", "33 / 33 / 33 / 33", "48.2 / 45.2 / 45.2 / 45.2", "49 / 51 / 58 / 58"],
     ["4-year total", "132.0", "183.8", "216.0"],
     ["Cash yr 1 / yr 4", "33 / 33", "38.2 / 35.2", "46 / 34"]]}
  ],
  "complexity": [],
  "codePatterns": [
   {"lang": "text", "caption": "Offer maths framework (§5)", "code": "Year-1 cash     = fixed + expected variable + sign-on\nSteady state    = fixed + variable + annual stock vest   (yr 3+)\n4-year total    = sum of years\nGuaranteed cash = fixed + sign-on"},
   {"lang": "text", "caption": "R-C-A skeleton (§2)", "code": "R  \"Around 30 LPA fixed\"            (number first, say 'fixed')\nC  one reason + one proof point     (never a tech list)\nA  \"What is the band for this level?\"  → stop talking"}
  ],
  "topQuestions": [
   {"q": "What are your salary expectations?", "a": "\"Around 30 LPA fixed for a backend role at this level\" + one proof + \"What's the band for this role?\"", "followUps": ["Give a range?", "What's your minimum?", "Fixed or CTC?"]},
   {"q": "That's a big jump from 17. Why 30?", "a": "Pay was set at joining; evaluate against level and band, not a % on the old number; one proof; \"Where does this role sit?\"", "followUps": ["Peers are at 22-24.", "We can do 26."]},
   {"q": "Would you take lower fixed for more stock?", "a": "Only if liquid and valued with confidence; fixed is the foundation — keep it near range, stock on top; ask vesting and valuation.", "followUps": ["How do you value stock?", "Refreshers?"]},
   {"q": "Joining bonus, sign-on and clawback?", "a": "Ask amount, payment timing and clawback: how long, pro-rated, resignation or only termination for cause.", "followUps": ["2-year clawback.", "What are you forfeiting?"]}
  ],
  "memoryCue": "30 / 28 / 27 — Open, Close, Floor. R-C-A, then silence. Offers: A steady 33, B 48→45, C climbs 49→58 but cash sinks to 34.",
  "sheet": [
   "R-C-A: Range (\"around 30 LPA fixed\") → one proof → \"What is the band for this level?\" → stop talking.",
   "Compare offers by one method: Year-1 cash, steady state, 4-year total, guaranteed cash (fixed + sign-on).",
   "A/B/C 4-yr totals 132.0 / 183.8 / 216.0 — but C's cash drops to 34 by year 4; A is the most predictable.",
   "Ask basic share & monthly in-hand (labour codes) and clawback terms before comparing."
  ]
}
for k,b in enumerate(doc["learn"]):
    if b["type"]=="heading" and "sources" not in b and "origin" not in b:
        b["sources"] = doc["learn"][k+1].get("sources", ["pdf:Salary-Guide"])
json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=2)
print("blocks", len(learn), "questions", len(Q))
