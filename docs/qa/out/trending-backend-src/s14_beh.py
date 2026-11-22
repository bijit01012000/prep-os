META = dict(slug='staff-behavioral', title='Senior & Staff Behavioral: Leadership and Judgment', order=140, subgroup='Leadership',
  summary='Tech debt, influence without authority, RFCs and design reviews, build vs buy, reversing a bad decision, large migrations, pushing back and AI-assisted engineering.',
  tags=['behavioral', 'leadership', 'staff'],
  intro='At senior and staff level the behavioral round can carry as much weight as system design. Interviewers look for scope beyond your own code: influencing other teams, making and reversing technical decisions, managing tech debt with product partners, and raising the bar for the whole team. Answer with one concrete story in STAR form, quantify the outcome and say what you would do differently.')
Q = [
dict(q='How do you prioritise technical debt and get product managers to agree to pay it down?', p=0, d='intermediate', i='list',
 a='''Frame debt in **business terms**, not code aesthetics:
- Quantify its cost: incidents and on-call hours, lead time for features in that area, cloud cost, onboarding time, risk (an unsupported Java or framework version, a security exposure).
- Keep a visible **debt register** with impact and effort, and rank items by cost of delay.
- Tie fixes to the roadmap: "the payments refactor makes the three Q3 features about twice as fast to build" lands better than "the code is messy".
- Agree a standing capacity (for example 15–20% of each sprint) plus larger targeted investments with clear milestones.
- Pay debt down **incrementally** alongside features (strangler approach) rather than proposing a big rewrite.
- Report results afterwards (fewer incidents, faster delivery) to build trust for the next request.

Story tip: describe one debt item, the data you collected, how you persuaded, and the measured outcome.''',
 f=['When would you argue for a rewrite instead of incremental fixes?', 'How do you stop new debt from accumulating?'],
 k=['business terms', 'debt register', 'incrementally'], h='Cost in business terms, ranked register, steady capacity, show results'),
dict(q='Tell me about a time you influenced a technical direction across teams where you had no authority.', p=0, d='intermediate', i='flow',
 a='''What interviewers want: a cross-team problem, how you built **alignment without authority**, and an organisation-level result.

Structure:
- **Situation**: for example, five teams calling a payment provider with different retry and timeout logic, causing duplicate charges and noisy incidents.
- **Task**: get a shared approach without owning those services.
- **Actions**: gathered data (incidents, duplicate rates); talked one-on-one with each tech lead to understand their constraints before proposing anything; wrote a short RFC with options and trade-offs; built a small shared library or reference implementation to lower adoption cost; found an early adopter team and published its results; got sign-off at an architecture forum; offered migration help.
- **Result**: number of teams adopted, duplicate charges dropped by a measurable amount, incidents reduced.
- **Reflection**: what you would do differently (involve one stubborn team earlier).

Key signals: listening first, making it easy to say yes, and **data over opinion**.''',
 f=['What did you do with the team that refused?', 'How did you keep the standard alive after adoption?'],
 k=['alignment without authority', 'RFC', 'data over opinion'], h='Listen, data, RFC, make yes easy, early adopter'),
dict(q='How do you write an RFC or design document and run a design review that leads to a decision?', p=0, d='intermediate', i='list',
 a='''Document:
- **Context and problem** with data; goals and explicit **non-goals**.
- Two or three **options with trade-offs** (cost, risk, complexity, time to deliver, operability) and a recommendation; showing that you considered alternatives builds trust.
- Key flows and diagrams, data model, APIs, failure modes, rollout and rollback plan, security and privacy notes, observability, open questions.
- Keep it as short as possible; put details in appendices.

Review process:
- Share early drafts with the people most affected; resolve big objections one-on-one before the meeting.
- In the review, focus on open questions and risks rather than reading the document aloud; name a decision owner.
- Record the decision and reasons (an architecture decision record), including dissent, so it is not relitigated later.
- Follow up: update the document as the implementation teaches you things.''',
 f=['How do you handle a reviewer who blocks without offering alternatives?', 'When is a design doc overkill?'],
 k=['non-goals', 'options with trade-offs', 'architecture decision record'], h='Problem, non-goals, options, recommendation, recorded decision'),
dict(q='How do you decide whether to build something in-house, buy a product or adopt open source?', p=1, d='intermediate', i='compare',
 a='''Questions that drive the decision:
- Is it **core differentiation** for the business? Build what makes you unique (pricing engine, matching logic); buy or adopt commodity capabilities (auth, observability, feature flags, email delivery).
- **Total cost of ownership** over 3 years: licences or cloud fees versus engineering time to build, operate, secure, upgrade and staff on-call. In-house tools are rarely "free".
- Fit and flexibility: does the product cover 80% of needs, and can the rest be added with extension points?
- Risk: vendor lock-in and exit cost, vendor stability, data residency and compliance (data must stay in India for some workloads), security review.
- Open source: community health, licence (permissive vs copyleft vs source-available changes), and whether you can operate it or should use a managed version.
- Time to market.

Decide with a time-boxed proof of concept against agreed criteria, and document the exit strategy.''',
 f=['Tell me about a build-vs-buy decision you regret.', 'How do you evaluate an open-source project\'s health?'],
 k=['core differentiation', 'Total cost of ownership', 'proof of concept'], h='Build the differentiator, buy the commodity, count TCO'),
dict(q='Tell me about a technical decision you made that turned out to be wrong. How did you handle it?', p=0, d='intermediate', i='flow',
 a='''This tests ownership and learning, not perfection. Choose a real decision with meaningful consequences, not a trivial one.

Structure:
- **Decision and reasoning at the time**: for example, choosing a NoSQL store for a feature whose access patterns later became relational; explain why it seemed right with the information available.
- **Signals it was wrong**: growing query complexity, data inconsistencies, slower delivery — and how quickly you noticed.
- **Actions**: raised it openly with the team and manager, quantified the cost of staying versus changing, proposed a migration path with low risk (dual writes, backfill, cut-over), and led it.
- **Result**: outcome with numbers (query latency, incidents, delivery speed).
- **Learning**: what changed in your process: spikes or prototypes for uncertain access patterns, writing down assumptions and revisiting them, preferring reversible choices.

Avoid blaming others; show that you **owned it** and that the organisation benefited from your learning.''',
 f=['How did you decide it was worth reversing rather than living with it?', 'What would you do differently at the decision point?'],
 k=['reasoning at the time', 'quantified the cost', 'owned it'], h='Why it seemed right, the signal, the fix, the lesson'),
dict(q='How do you estimate and de-risk a large, ambiguous project that will take several quarters?', p=1, d='advanced', i='flow',
 a='''1. **Clarify outcomes** and constraints with stakeholders: what success looks like, fixed dates, must-haves vs nice-to-haves.
2. **Find the biggest unknowns** first (a new technology, a third-party integration, data migration, performance at scale) and run time-boxed **spikes** or prototypes on them before committing to dates.
3. Break the work into **milestones that deliver value** or reduce risk (a thin end-to-end slice first), not into technical layers.
4. Estimate in ranges with stated confidence ("8–12 weeks, 70% confidence"), using reference projects; add explicit buffers for integration and testing.
5. Identify dependencies on other teams early and get them on their roadmaps.
6. Track progress against milestones, re-estimate after each, and communicate changes early; cut scope rather than quality when needed.

Interviewers look for **early risk reduction** and honest communication, not precise estimates.''',
 f=['How do you communicate a slipping date?', 'What does a good thin slice look like?'],
 k=['Clarify outcomes', 'spikes', 'early risk reduction'], h='Outcomes, unknowns first, value milestones, ranges'),
dict(q='How would you lead a migration that requires many teams to change, such as moving every service to Java 21 or Spring Boot 3?', p=1, d='advanced', i='flow',
 a='''1. **Make the case**: security support dates, performance gains, features teams want; get leadership sponsorship and a target date.
2. **Reduce the cost per team**: do the hard part centrally — upgrade shared libraries and parent POMs or BOMs first, write a migration guide, and provide automated recipes (OpenRewrite for `javax` → `jakarta` and Boot 3 changes).
3. **Pilot** with one or two representative services, fix the guide, publish the results.
4. **Track** progress on a dashboard (which services are on which version) and set milestones; offer office hours and pairing.
5. Handle the long tail: help low-capacity teams directly, and agree exceptions explicitly with an expiry date.
6. **Prevent regression**: CI checks or dependency policies so new services start on the new baseline.

The lesson to share: migrations succeed when the central team does most of the work and makes adoption almost free for others.''',
 f=['What do you do when a team says they have no capacity this quarter?', 'How do you keep the next upgrade from becoming another big project?'],
 k=['Make the case', 'OpenRewrite', 'Prevent regression'], h='Make the case, do the hard part centrally, pilot, track, lock in'),
dict(q='How do you raise the engineering bar on a team?', p=1, d='intermediate', i='list',
 a='''- **Lead by example**: well-tested, well-described pull requests; clear design notes; good incident write-ups.
- **Code reviews** that teach: explain the why, separate blocking issues from suggestions, review promptly, and keep pull requests small.
- **Make standards concrete and automated**: formatters, static analysis, test coverage on critical paths, dependency checks, templates for new services, so quality does not depend on reviewers remembering everything.
- **Testing culture**: fast reliable tests, Testcontainers for integration, contract tests between services; fix flaky tests immediately.
- Operational excellence: SLOs, dashboards and runbooks as part of "done".
- **Share knowledge**: design reviews open to everyone, short tech talks, pairing, documented decisions.
- Measure with outcomes (change failure rate, lead time, incident counts), and celebrate improvements.

Give one example of a practice you introduced and the measured improvement it produced.''',
 f=['How do you handle a strong engineer whose reviews are harsh?', 'Which metric would you watch to see if quality improved?'],
 k=['Lead by example', 'Code reviews', 'automated'], h='Model it, teach in reviews, automate standards, measure'),
dict(q='A stakeholder insists on a deadline your team cannot meet with the requested scope. What do you do?', p=0, d='intermediate', i='flow',
 a='''1. **Understand the why**: what drives the date (a sale event, a regulatory deadline, a customer commitment) and which outcome really matters.
2. **Be transparent with data**: show the estimate, its uncertainty and the main risks, rather than just saying no.
3. **Offer options**, which is the key senior behaviour:
   - Reduce scope: an MVP that meets the core need by the date, with the rest after.
   - Phase it: a manual or operational workaround first (feature-flagged, internal tool), automation later.
   - Add capacity only if it truly helps (rarely late in a project).
   - Move the date if the full scope is essential.
4. **Never silently cut quality** (testing, security, observability); make any accepted risk explicit and agreed.
5. Agree on the choice, document it and communicate progress regularly.

Close the story with the outcome and the relationship: the stakeholder trusts you more because you were honest early.''',
 f=['What if your manager has already committed to the date?', 'How do you decide what goes into the MVP?'],
 k=['Understand the why', 'Offer options', 'Never silently cut quality'], h='Understand why, show data, offer options, keep quality'),
dict(q='How do you use AI coding assistants on your team without hurting quality or security?', p=1, d='intermediate', i='list',
 a='''Interviewers in 2026 expect a balanced, experienced view:
- Use them where they are strong: boilerplate, tests, refactors, migration recipes, exploring unfamiliar code, drafting documentation and first-pass reviews.
- **The engineer stays accountable**: every generated change is reviewed like any other code; the author must understand and be able to explain it.
- Guardrails: approved tools only, no secrets or customer data in prompts, company policy on what code may be sent to external models, licence and provenance checks where needed.
- Keep the **same quality gates**: tests, static analysis, security scanning and code review; AI output often looks plausible while missing edge cases, concurrency issues or authorisation checks.
- Watch for side effects: larger pull requests that are harder to review, duplicated code, and junior engineers skipping fundamentals — pair and coach accordingly.
- Measure impact on cycle time, defect rates and review load, not just lines produced.''',
 f=['Give an example where an AI suggestion was subtly wrong.', 'Would you allow AI agents to open pull requests automatically?'],
 k=['The engineer stays accountable', 'same quality gates', 'Measure impact'], h='Useful accelerator; human owns it; same gates; measure'),
dict(q='What distinguishes a staff engineer from a senior engineer?', p=1, d='core', i='compare',
 a='''- **Scope**: a senior engineer delivers complex projects within a team; a staff engineer is responsible for technical outcomes across several teams or a whole domain.
- **Problem finding**: seniors solve well-defined problems well; staff engineers identify which problems matter (reliability gaps, architectural risks, missing platforms) and frame them for the organisation.
- **Influence**: staff work happens largely through others — RFCs, standards, mentoring, aligning tech leads and managers — without formal authority.
- **Time horizon**: from this quarter's deliverables to a one-to-three-year technical direction.
- **Leverage**: building things that make many engineers faster (platforms, paved roads, shared libraries), and growing other senior engineers.
- Still hands-on: writing critical code, prototypes and reviews, but choosing where their code has the most leverage.

In interviews, show this with stories whose impact extends beyond your own team.''',
 f=['Which staff archetype fits you: tech lead, architect, solver or right hand?', 'Show me an example of problem finding in your work.'],
 k=['Scope', 'Problem finding', 'Leverage'], h='Wider scope, finds problems, influences, multiplies others'),
dict(q='How do you measure and communicate the impact of platform or infrastructure work?', p=2, d='intermediate', i='list',
 a='''Platform work is invisible unless you measure it. Pick metrics that matter to the people you serve and to the business:
- **Developer productivity**: lead time for changes, build and CI duration, time to create a new service, deploy frequency (the DORA metrics).
- **Reliability**: incidents, error-budget burn, mean time to restore for services using the platform.
- **Cost**: cloud spend per request or per team, savings from rightsizing.
- **Adoption**: percentage of services on the paved road and satisfaction from developer surveys.

Practices:
- Capture a **baseline before** the work starts.
- Translate engineering numbers into outcomes leadership cares about: "CI time fell from 25 to 8 minutes, saving roughly 1,500 engineer-hours a quarter."
- Share regular, short updates and success stories from teams who benefited.''',
 f=['What if the improvement is hard to attribute to your work?', 'How do you choose between adoption and new features for a platform?'],
 k=['Developer productivity', 'baseline before', 'Adoption'], h='Baseline, DORA, reliability, cost, adoption; tell the story'),
dict(q='You inherit a critical service with frequent incidents, no tests and little documentation. What do you do in your first 90 days?', p=1, d='advanced', i='flow',
 a='''**Days 1–30: understand and stabilise**
- Read incident history, dashboards and alerts; join on-call; talk to previous owners, consumers and support.
- Add basic observability where it is blind (error rates, latency, key business metrics) and fix the top one or two incident causes quickly to buy goodwill.
- Write down how it works as you learn (architecture sketch, runbooks).

**Days 31–60: create safety**
- Add characterisation tests around the riskiest flows before changing them, and make CI and deploys reliable with a rollback path.
- Define SLOs with stakeholders and agree what "good" means.

**Days 61–90: plan improvement**
- Propose a prioritised roadmap (reliability, tech debt, ownership boundaries) with measurable targets, balanced against feature requests.

Avoid an early rewrite: understand first, then improve incrementally. Report progress with numbers (incidents per month, MTTR).''',
 f=['How do you handle feature requests during stabilisation?', 'What would make you recommend a rewrite?'],
 k=['understand and stabilise', 'characterisation tests', 'Avoid an early rewrite'], h='Understand and stabilise, create safety, then plan'),
dict(q='How do you contribute to hiring and make interviews fair and predictive?', p=2, d='intermediate', i='list',
 a='''- **Define the bar** first: what the role needs (for example, distributed systems design, production ownership, mentoring) and what strong, acceptable and weak evidence looks like for each.
- **Structured interviews**: the same questions and rubric for every candidate in a loop, each interviewer covering distinct competencies, so signals do not overlap.
- Prefer realistic exercises (design a service you would actually build, debug a scenario, review a pull request) over trivia.
- Write feedback independently **before** discussing, based on evidence, not gut feeling; this reduces bias and groupthink.
- Calibrate interviewers regularly and shadow new ones.
- Candidate experience: explain the format, leave time for their questions, give timely decisions.
- Track outcomes: are hires succeeding, which interview signals predicted performance?

Mention concrete contributions: a question you designed, interviewers you trained, a rubric you improved.''',
 f=['How do you handle a split decision in a debrief?', 'How do you test for senior judgment rather than knowledge?'],
 k=['Define the bar', 'Structured interviews', 'before'], h='Define the bar, structure, independent evidence, calibrate'),
dict(q='How do you decide when a design is good enough to ship versus needing more work?', p=1, d='intermediate', i='compare',
 a='''Separate decisions by **reversibility**:
- **Two-way doors** (easy to change later): internal APIs behind a flag, a library choice inside one service, UI details. Decide quickly, ship, learn from real usage.
- **One-way doors** (expensive to reverse): public API contracts, data models and storage engines for large datasets, event schemas other teams consume, security and compliance boundaries, vendor lock-in. Invest more time: prototypes, reviews, load tests, explicit trade-off write-ups.

Other checks before shipping:
- Does it meet the actual requirements and SLOs, with headroom for expected growth (not for imagined 100× scale)?
- Is it observable, and is there a rollback path?
- Are known risks documented and accepted by the right people?

Make the decision explicit and time-boxed; perfectionism has a cost too. A good story shows you shipped something deliberately simple and evolved it with data.''',
 f=['Give an example of a one-way door you slowed down on.', 'How do you avoid over-engineering for scale you may never reach?'],
 k=['reversibility', 'Two-way doors', 'One-way doors'], h='Two-way doors fast, one-way doors carefully'),
]
