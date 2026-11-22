META = dict(slug='cloud-k8s-reliability', title='Cloud, CI/CD & Reliability Engineering', order=100, subgroup='Operations',
  summary='SLOs and error budgets, incident command, postmortems, burn-rate alerts, progressive delivery, CI/CD and GitOps, DR, capacity planning and cost.',
  tags=['sre', 'kubernetes', 'ci-cd', 'cloud'],
  intro='Senior backend engineers are expected to own services in production, not just write them. Interviewers ask how you define SLOs, what you do in the first 30 minutes of an outage, how a deploy is rolled out and rolled back automatically, and how you prepare for a traffic event like a festive sale. Concrete numbers (targets, budgets, timings) make these answers convincing.')
Q = [
dict(q='How do you define SLIs and SLOs for a service, and how does an error budget change team behaviour?', p=0, d='intermediate', i='number',
 a='''- **SLI**: a measured ratio of good events to all events from the user's point of view, for example "share of checkout requests that succeed in under 500 ms", measured at the load balancer or gateway.
- **SLO**: the target for that SLI over a window, for example 99.9% over 28 days. Pick it from what users need and what the system achieved historically, not from 100%.
- **Error budget**: 1 − SLO. At 99.9% over 28 days that is about **40 minutes** of full outage, or 0.1% of requests.

Policy: while budget remains, the team ships features at normal speed and takes measured risks. When the budget is burning fast or is exhausted, releases slow or freeze and engineering time moves to reliability (fixing the top incident causes, adding canaries, timeouts). This turns "reliability vs features" from an argument into a data-driven agreement with product. SLAs (contracts) should be looser than internal SLOs.''',
 f=['Why not set the SLO to 99.99% for everything?', 'Which SLIs would you pick for an async pipeline?'],
 k=['SLI', 'SLO', 'Error budget'], h='Good over total, a target, and a budget to spend'),
dict(q='You are paged for a Sev-1 outage. Walk me through the first 30 minutes.', p=0, d='intermediate', i='flow',
 a='''1. **Acknowledge and assess** (minutes 0–5): confirm impact from user-facing dashboards (error rate, latency, orders per minute), not just the alert. Declare the incident and severity.
2. **Organise**: open an incident channel or bridge; assign an **incident commander**, a communications lead and investigators. The commander coordinates and decides, rather than debugging alone.
3. **Mitigate before root-causing**: ask "what changed?" (deploys, config, feature flags, traffic, dependencies). The fastest fixes are rolling back the last deploy, disabling a flag, failing over, scaling out or shedding load.
4. **Communicate** on a fixed cadence (every 15–30 minutes) to stakeholders and the status page: impact, actions, next update time.
5. **Keep a timeline** of observations and actions as you go.
6. Once stable, confirm recovery with metrics, keep watching, and schedule a blameless postmortem.

Senior signal: restoring service quickly matters more than finding the root cause during the incident.''',
 f=['When do you roll back versus fix forward?', 'How do you handle an executive who joins the bridge and starts asking for details?'],
 k=['incident commander', 'Mitigate before root-causing', 'Communicate'], h='Assess, organise, mitigate, communicate, record'),
dict(q='What makes a good blameless postmortem, and how do you make sure action items actually get done?', p=0, d='intermediate', i='list',
 a='''Contents:
- Summary, user and business impact (duration, affected users, revenue or orders lost), detection time and time to mitigate.
- A precise **timeline** from logs, alerts and chat.
- **Contributing factors**, usually several (a risky change, missing test, alert that fired late, unclear runbook), found with "how did the system allow this?" rather than "who did it".
- What went well and where we got lucky.
- Action items that are specific, owned, prioritised and dated.

**Blameless** means assuming people made reasonable decisions with the information they had; blame makes people hide information, and the next incident is then harder to learn from.

Follow-through: track action items in the normal backlog with owners, review open items weekly in an operations review, prefer systemic fixes (automation, guardrails, tests) over "be more careful", and look for patterns across postmortems each quarter.''',
 f=['How do you run a postmortem when the cause was a human mistake?', 'Which metrics show your incident process is improving?'],
 k=['timeline', 'Contributing factors', 'Blameless'], h='Timeline, factors not blame, owned dated actions'),
dict(q='How do you design alerting that catches real problems without causing alert fatigue?', p=1, d='advanced', i='warn',
 a='''- **Page on symptoms users feel** (SLO violations: error rate, latency, failed checkouts), not on causes like CPU at 80% or one pod restarting. Causes go to dashboards or low-priority tickets.
- Use **burn-rate alerts** on the error budget: for example page if the budget is burning 14× faster than sustainable over both 1 hour and 5 minutes (a fast, real outage), and open a ticket for a 6× burn over 6 hours (a slow leak). The two windows reduce flapping and false pages.
- Every page must be **actionable** and link to a runbook and dashboard; if no human action is needed, it should not page.
- Group and deduplicate related alerts; route by service ownership.
- Review pages regularly: delete or fix noisy alerts, track pages per on-call shift.

Also alert on the absence of data (a silent pipeline or dead metric exporter), which otherwise looks like "all green".''',
 f=['How do you calculate a burn rate?', 'What alert would you add for a nightly batch job?'],
 k=['Page on symptoms users feel', 'burn-rate alerts', 'actionable'], h='Page on user pain, burn-rate windows, runbook per page'),
dict(q='How do you roll out changes safely with automated canary analysis and rollback?', p=0, d='intermediate', i='flow',
 a='''1. Deploy the new version alongside the old one and send it a small share of traffic (1–5%) through the mesh, ingress or a tool such as **Argo Rollouts** or Flagger.
2. **Automatically compare** canary and baseline on key metrics: error rate, p99 latency, saturation, and business signals (orders per minute, payment success). Compare against the baseline running at the same time, not against yesterday.
3. Promote in steps (5% → 25% → 50% → 100%) with a pause and analysis at each step.
4. If any metric breaches its threshold, **roll back automatically** within minutes, before most users are affected.
5. Bake time: keep watching after 100%, because some issues (memory leaks, cache expiry, daily jobs) appear later.

Requirements: backward-compatible database migrations, versioned APIs and events, and feature flags for large behaviour changes, so rollback is always possible. Low-traffic services need longer canaries for statistically useful signals.''',
 f=['Why compare against a concurrent baseline instead of historical data?', 'How do you canary a Kafka consumer change?'],
 k=['Argo Rollouts', 'Automatically compare', 'roll back automatically'], h='Small slice, compare to baseline, step up, auto rollback'),
dict(q='Design a CI/CD pipeline for a team owning a dozen Spring Boot microservices.', p=0, d='intermediate', i='flow',
 a='''**CI (every pull request)**: compile, unit tests, static analysis, dependency and secret scanning, slice tests and Testcontainers integration tests, contract tests, and an OpenAPI breaking-change check. Keep it under about 10–15 minutes with caching and parallel jobs; require it to pass before merge.

**Build once**: on merge, build a single **immutable artifact** (container image tagged with the commit SHA), generate an SBOM, scan and sign it. The same image is promoted through every environment; only configuration changes.

**CD**: deploy automatically to dev/staging, run smoke and end-to-end tests, then to production with a canary and automated rollback. Use **GitOps** (Argo CD) so the desired state lives in Git and every change is reviewed and auditable.

Database migrations run as a separate, backward-compatible step. Track DORA metrics: deployment frequency, lead time, change failure rate and time to restore.''',
 f=['How do you keep pipelines fast as the test suite grows?', 'Monorepo or one repo per service for CI?'],
 k=['immutable artifact', 'GitOps', 'DORA metrics'], h='Test on PR, build once, promote the same image, GitOps'),
dict(q='What is GitOps, and why do teams adopt tools like Argo CD or Flux?', p=1, d='core', i='list',
 a='''**GitOps** means the desired state of environments (Kubernetes manifests, Helm values, Kustomize overlays) is declared in Git, and an agent running in the cluster continuously **reconciles** the live state to match it.

Benefits:
- Every change is a reviewed commit: an audit trail and easy rollback with `git revert`.
- **Drift detection**: manual `kubectl edit` changes are shown and reverted automatically.
- **Pull model**: CI does not need cluster admin credentials; the in-cluster agent pulls changes, which is more secure.
- Consistent multi-cluster and multi-environment deployments.

Typical flow: CI builds the image and opens a pull request bumping the image tag in the config repository; merging it deploys.

Watch-outs: secrets need a pattern such as Sealed Secrets or the External Secrets Operator; and the many small config commits need tooling (image updater bots) to stay manageable.''',
 f=['How do you handle secrets in a GitOps repository?', 'App code and deployment config in the same repo or separate?'],
 k=['GitOps', 'reconciles', 'Drift detection'], h='Git is desired state; agent reconciles and reverts drift'),
dict(q='Explain RPO and RTO, and compare the main disaster recovery strategies.', p=1, d='intermediate', i='compare',
 a='''- **RPO** (recovery point objective): how much data you can afford to lose, measured in time (for example 5 minutes of writes).
- **RTO** (recovery time objective): how long until service is restored (for example 1 hour).

Strategies, from cheapest and slowest to most expensive and fastest:
- **Backup and restore**: periodic backups to another region; RPO hours, RTO hours to a day.
- **Pilot light**: data continuously replicated, minimal core infrastructure running; scale up on disaster. RPO minutes, RTO tens of minutes.
- **Warm standby**: a scaled-down but fully working copy in another region; RTO minutes.
- **Active-active**: both regions serve traffic; RPO and RTO near zero, with the highest cost and complexity.

The critical part is **testing**: regularly restore backups and run failover drills. Untested backups and runbooks fail when needed. Also protect backups from deletion (immutable, separate account) against ransomware or a bad script.''',
 f=['What RPO and RTO would you set for a payments ledger vs a recommendations service?', 'How do you test a restore without affecting production?'],
 k=['RPO', 'RTO', 'Pilot light'], h='RPO is data lost, RTO is time down; test the restore'),
dict(q='Your company expects 10× traffic during a festive sale. How do you prepare the backend?', p=1, d='advanced', i='flow',
 a='''1. **Forecast** peak requests per second per critical flow (browse, cart, checkout, payment) from previous events and marketing plans, plus a safety margin.
2. **Load test** the production-like stack at and above that peak, find the first bottleneck (database connections, a hot cache key, a third-party API limit), fix it and repeat.
3. **Pre-scale** ahead of time: autoscaling reacts in minutes, too slow for a sale that starts at midnight. Raise minimum replicas, warm caches and JVMs, increase database capacity, and request cloud quota increases early.
4. Protect critical paths: rate limits, load shedding of non-critical features (recommendations, reviews), kill-switch feature flags, queue-based order intake, and virtual waiting rooms for flash deals.
5. **Freeze** risky changes in the days before; prepare runbooks; staff a war room with dashboards for business metrics.
6. Coordinate limits with payment gateways and other partners.''',
 f=['Which component usually breaks first at 10× load?', 'How do you load test without hurting real users?'],
 k=['Forecast', 'Load test', 'Pre-scale'], h='Forecast, load test, pre-scale, protect, freeze'),
dict(q='What is chaos engineering, and how would you introduce it safely?', p=2, d='intermediate', i='flow',
 a='''Chaos engineering is running **controlled experiments** that inject failures to verify that the system behaves as you believe it does: kill pods, add latency to a dependency, drop a zone, fill a disk, expire certificates.

Introduce it gradually:
1. Define **steady state** using business and SLO metrics (orders per minute, p99 latency).
2. Form a hypothesis: "If one Redis replica dies, checkout p99 stays under 800 ms."
3. Start in staging, then in production with a small **blast radius** (one pod, a small percentage of traffic) and an abort switch.
4. Inject the fault (Chaos Mesh, Litmus, AWS Fault Injection Service, or a simple game day), observe and stop if steady state breaks.
5. Fix the weaknesses found (missing timeouts, fallbacks that never worked, alerts that did not fire) and automate the experiment so it keeps running.

Game days that also exercise people and runbooks are equally valuable.''',
 f=['Which experiment would you run first on a new service?', 'How do you get leadership buy-in for breaking production on purpose?'],
 k=['controlled experiments', 'steady state', 'blast radius'], h='Steady state, hypothesis, small blast radius, fix, automate'),
dict(q='How do you manage infrastructure as code with Terraform in a team?', p=1, d='intermediate', i='list',
 a='''- Store **state remotely** (S3 + DynamoDB locking, GCS, or Terraform Cloud) with locking, encryption and versioning; never commit state, which may contain secrets.
- Split state by environment and component (network, database, each service) so a mistake has a small blast radius and plans stay fast.
- Reusable **modules** with versioned releases for common patterns (a service's database, queue and IAM roles).
- Every change through a pull request: CI runs `fmt`, `validate`, linting and policy checks (OPA, Checkov), posts the **plan** for review, and applies only after approval from the pipeline, not from laptops.
- Detect **drift** with scheduled plans; avoid console changes.
- Secrets come from a secret manager at runtime, not Terraform variables in plain text.
- Use `prevent_destroy` on critical resources such as production databases.''',
 f=['How do you import existing manually created resources?', 'Terraform vs Pulumi vs Crossplane?'],
 k=['state remotely', 'modules', 'plan'], h='Remote locked state, small stacks, modules, plan in PR'),
dict(q='What are best practices for building container images for Java services?', p=1, d='intermediate', i='list',
 a='''- **Multi-stage build**: compile with a JDK image, run on a slim JRE or **distroless** image; fewer packages mean fewer vulnerabilities and smaller pulls.
- **Layering**: put dependencies in a separate layer from application classes (Spring Boot layered jars or buildpacks) so a code change only rebuilds a few megabytes.
- Run as a **non-root** user with a read-only root filesystem where possible.
- JVM settings for containers: `-XX:MaxRAMPercentage`, `-XX:+ExitOnOutOfMemoryError`, and consider the AOT cache or CDS for faster startup.
- Pin base images by digest, rebuild regularly for security patches, and scan images in CI (Trivy, Grype); generate an SBOM and sign images (cosign).
- Never bake secrets or environment-specific configuration into images; one image for all environments.
- Handle SIGTERM properly (exec form `ENTRYPOINT`) so graceful shutdown works.''',
 f=['Buildpacks vs Dockerfile: which do you prefer and why?', 'Why does shell-form ENTRYPOINT break graceful shutdown?'],
 k=['Multi-stage build', 'distroless', 'non-root'], h='Multi-stage, layered, distroless, non-root, scanned'),
dict(q='How do you reduce cloud costs for backend services without hurting reliability?', p=2, d='intermediate', i='list',
 a='''- **Visibility first**: tag resources by team and service and show cost per service or per transaction; teams cannot optimise what they cannot see.
- **Rightsize**: compare requested CPU and memory with real usage; most pods are heavily over-requested. Use VPA recommendations.
- **Autoscale** with demand and scale non-production environments down at night and weekends.
- Use **spot / preemptible** instances for stateless, interruption-tolerant workloads (batch, CI runners, some stateless services) with graceful handling of interruptions; reserved instances or savings plans for the steady baseline.
- Storage lifecycle: move old objects and logs to cheaper tiers, reduce log volume and retention, delete orphaned volumes and snapshots.
- Watch **data transfer**: cross-zone and cross-region traffic and NAT gateway charges are often surprisingly large.
- Efficiency in code: caching, fewer chatty calls, better queries.

Review costs regularly, like reliability: a FinOps practice with budgets and alerts per team.''',
 f=['Which workloads should never run on spot instances?', 'How would you allocate shared cluster costs to teams?'],
 k=['Visibility first', 'Rightsize', 'spot / preemptible'], h='See cost, rightsize, autoscale, spot, storage, egress'),
dict(q='Which signals do you put on a service dashboard? Explain the RED and USE methods.', p=1, d='core', i='compare',
 a='''- **RED** for request-driven services: **Rate** (requests per second), **Errors** (failed requests per second or ratio), **Duration** (latency distribution: p50, p95, p99). This shows what users experience.
- **USE** for resources (CPU, memory, disks, thread pools, connection pools, queues): **Utilisation**, **Saturation** (queued work, waiting threads, pool pending count) and **Errors**. This explains why RED looks bad.

A good service dashboard, top to bottom:
1. SLO status and error-budget burn.
2. RED per endpoint and per important dependency (outgoing calls).
3. USE for JVM (heap, GC pauses, threads), connection pools, Kafka consumer lag, cache hit ratio.
4. Deploy and feature-flag markers on every graph, so you can see what changed.

Use percentiles from histograms, not averages, and keep label cardinality bounded.''',
 f=['Why are averages misleading for latency?', 'Which saturation signal warns first for a JDBC-heavy service?'],
 k=['RED', 'USE', 'Saturation'], h='RED for requests, USE for resources, markers for change'),
dict(q='How do you design a service on AWS (or any cloud) to survive the loss of an availability zone?', p=2, d='advanced', i='list',
 a='''- Run stateless services across at least **three zones** with enough spare capacity that two zones can carry full peak load (each zone at most about 50% busy in a three-zone setup), and spread pods with topology spread constraints.
- Use multi-AZ managed data stores: a database with a synchronous standby in another zone and automatic failover, Kafka with rack-aware replica placement, Redis replicas in other zones.
- Load balancers distribute across zones and health checks remove a failed zone quickly.
- **Static stability**: the system should keep working during a zone loss without needing to create new resources, because the control plane (scaling, provisioning) may itself be degraded. Pre-provision the capacity rather than relying on autoscaling.
- Avoid hidden single-zone dependencies: one NAT gateway, a single-zone cache, a self-managed component on one node.
- Test it with zone-failure drills.''',
 f=['What is the cost of cross-AZ traffic in such a design?', 'Why can autoscaling fail exactly when a zone goes down?'],
 k=['three zones', 'Static stability', 'single-zone dependencies'], h='Three zones, spare capacity, statically stable'),
dict(q='How do you keep on-call sustainable for a team?', p=2, d='core', i='list',
 a='''- **Measure** load: pages per shift, out-of-hours pages, time spent on interrupts. Many teams aim for no more than a couple of actionable pages per shift.
- **Fix the sources**: every page gets a follow-up — tune or delete noisy alerts, automate the manual fix, or file and prioritise the bug. Reserve capacity each sprint for this.
- Clear **runbooks** and dashboards linked from alerts, so any team member can handle common issues.
- Rotation of reasonable length (one week) with a secondary, smooth handovers that summarise ongoing issues, and enough people in the rotation (often 6–8).
- Compensation or time off after heavy nights; respect time zones for distributed teams.
- Shadowing for new members before they go primary.
- Ownership: the team that builds the service runs it, which creates the incentive to make it reliable.''',
 f=['How do you convince product to prioritise toil reduction?', 'What goes into a good on-call handover?'],
 k=['Measure', 'Fix the sources', 'runbooks'], h='Measure pages, fix sources, runbooks, fair rotation'),
]
