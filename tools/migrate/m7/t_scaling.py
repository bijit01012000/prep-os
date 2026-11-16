from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('docker-k8s', 'k8s', 'scaling-resources-hpa', 'Scaling: Requests & Limits, QoS, HPA, Rolling Updates & Rollback',
  'How requests and limits drive scheduling, CPU throttling and OOMKills, QoS classes, sizing a Spring Boot JVM, how the HPA computes replicas (with behaviour tuning), HPA vs VPA vs Cluster Autoscaler, and controlling roll-outs, rollbacks and disruptions.',
  'Kubernetes', 6, ['kubernetes', 'resources', 'hpa', 'autoscaling', 'rolling-update', 'rollback', 'qos'],
  [src('site:hld/fundamentals/rolling-deployments.html', 'HLD Fundamentals · Rolling Deployments (§07 rollback, §09 autoscaling interaction)', HLD + 'rolling-deployments.html'),
   src('site:hld/interview-course/patterns/absorbing-traffic-spikes.html', 'HLD Interview Course · Absorbing Traffic Spikes (headroom vs autoscaling)', SITE + 'hld/interview-course/patterns/absorbing-traffic-spikes.html'),
   src('pdf:Step-22-Maven-Git-Gradle-Deploy#Q70', 'Step-22 Deploy, Q12 Zero-downtime deployment strategies'),
   src('pdf:AI-Prod-QBank', 'AI in Production Q-Bank, Q4 Autoscaling GPU-backed LLM inference'),
   src('pdf:Tixolve-QA', 'Tixolve Interview Prep — §18 Scaling & Production-Readiness')],
  ['docker-k8s.k8s.core-objects', 'cs-fundamentals.os.cpu-scheduling', 'cs-fundamentals.os.memory-management'], 'advanced', 22)

T['learn'] = [
 H('Overview', 'overview'),
 M('''Scaling in Kubernetes has three layers: **size each Pod correctly** (requests/limits), **run the right number of Pods** (HorizontalPodAutoscaler), and **have enough nodes** (Cluster Autoscaler / Karpenter). Shipping new versions safely (rolling update, rollback, disruption budgets) is the same machinery, so it lives here too.'''),
 H('Requests vs limits', 'requests-limits'),
 CMP([('requests', 'What the container is **guaranteed**. The **scheduler** places Pods so the sum of requests fits a node\'s allocatable capacity. CPU request also sets the container\'s **share** under contention. HPA utilisation is measured **against requests**.'),
      ('limits', 'The **hard cap** enforced by the kernel (cgroups). **CPU** is compressible → exceeding it means **throttling** (slower, not killed). **Memory** is not → exceeding it means **OOMKilled** (exit code 137) and a restart.')]),
 C('yaml', '''resources:
  requests:
    cpu: "500m"        # 0.5 core guaranteed / used for scheduling and HPA %
    memory: "1Gi"
  limits:
    memory: "1Gi"      # memory limit = request: predictable, no surprise evictions
    # cpu limit often omitted (or set generously) for latency-sensitive JVMs -> no CFS throttling
# JVM: -XX:MaxRAMPercentage=75 so heap (~768Mi) + non-heap fit inside 1Gi''', 'A typical Spring Boot container'),
 TB(['QoS class', 'When', 'Evicted under node memory pressure'],
    [['**Guaranteed**', 'Every container has CPU and memory requests **=** limits', 'Last'],
     ['**Burstable**', 'At least one request or limit set, not Guaranteed', 'After BestEffort, by usage above request'],
     ['**BestEffort**', 'No requests or limits at all', 'First']]),
 CO('realworld', 'Sizing a JVM Pod', '''- Measure first (`kubectl top pod`, Prometheus `container_memory_working_set_bytes`, JVM metrics via Actuator/Micrometer).
- **Memory: request = limit**, heap ≈ 70–75% of it; non-heap (Metaspace, threads, direct buffers, code cache) needs the rest.
- **CPU:** request = steady-state need; a tight CPU limit slows start-up (JIT, class loading) and causes throttling → latency spikes. Many teams drop CPU limits or set them ≥ 2× request; JVM sees `availableProcessors` from the limit — override with `-XX:ActiveProcessorCount` if needed.
- Namespace guard-rails: **LimitRange** (defaults/min/max per container) and **ResourceQuota** (total per namespace).'''),
 H('HorizontalPodAutoscaler', 'hpa'),
 M('''The HPA controller (every ~15 s) reads metrics (CPU/memory from **metrics-server**, or custom/external metrics via Prometheus Adapter / KEDA) and sets the Deployment\'s `replicas`:

`desiredReplicas = ceil( currentReplicas × currentMetric / targetMetric )`

*Example:* 4 Pods at 90% average CPU, target 60% → ceil(4 × 90 / 60) = **6**. A 10% tolerance band avoids tiny changes; Pods that are not yet Ready are treated conservatively.'''),
 C('yaml', '''apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: orders }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: orders }
  minReplicas: 3                  # keep HA even at night
  maxReplicas: 20                 # protect the DB / budget
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 60 }   # % of the CPU *request*
  behavior:
    scaleUp:
      policies: [ { type: Percent, value: 100, periodSeconds: 60 } ]   # at most double per minute
    scaleDown:
      stabilizationWindowSeconds: 300      # default: use the highest recommendation of the last 5 min -> no flapping
      policies: [ { type: Pods, value: 2, periodSeconds: 60 } ]''', 'autoscaling/v2 HPA with behaviour tuning'),
 CO('warn', 'HPA gotchas', '''- **No CPU request → no CPU-utilisation scaling** (utilisation is relative to requests).
- JVM start-up burns CPU (JIT) → new Pods look "busy" → over-scaling. Use readiness/startup probes, scale-up policies, or a request-rate metric.
- CPU is a poor signal for I/O-bound or queue consumers — scale on **RPS, latency or Kafka consumer lag** (KEDA).
- Don\'t hard-code `replicas` in a Deployment managed by an HPA — every `kubectl apply` would reset it.
- More Pods ⇒ more DB connections: `maxReplicas × pool size` must fit the database\'s `max_connections`.'''),
 TB(['Autoscaler', 'Scales', 'Signal', 'Note'],
    [['**HPA**', 'Number of Pods', 'CPU/memory, custom, external metrics', 'Stateless services; the default'],
     ['**VPA**', 'Requests/limits of Pods', 'Historic usage', 'Recommender mode is safe; auto mode recreates Pods; don\'t combine with HPA on the same CPU/memory metric'],
     ['**Cluster Autoscaler / Karpenter**', 'Number of nodes', 'Pending Pods that can\'t be scheduled; under-used nodes', 'Without it, HPA just creates Pending Pods'],
     ['**KEDA**', 'Pods (incl. to zero)', 'Event sources: Kafka lag, SQS depth, cron, Prometheus', 'Builds an HPA under the hood']]),
 H('Rolling updates and rollback', 'rollouts'),
 M('''A Deployment rolls out by creating a new ReplicaSet and shifting replicas old → new within `maxSurge` (extra Pods above desired, rounded **up**) and `maxUnavailable` (Pods below desired, rounded **down**). With 10 replicas and the 25%/25% defaults: up to **13** Pods may exist and at least **8** must be available. The mechanics, Service routing and the zero-downtime recipe are in the **Pods, Deployments & Services** topic; the controls you add on top:'''),
 C('bash', '''kubectl set image deploy/orders orders=registry.example.com/orders:1.5.0
kubectl annotate deploy/orders kubernetes.io/change-cause="1.5.0: new pricing"   # shows in history
kubectl rollout status deploy/orders --timeout=5m     # non-zero exit if it doesn't finish -> fail the pipeline
kubectl rollout history deploy/orders
kubectl rollout undo deploy/orders                     # previous revision
kubectl rollout undo deploy/orders --to-revision=7
kubectl rollout pause deploy/orders                    # batch several changes / poor-man's canary
kubectl rollout resume deploy/orders
kubectl rollout restart deploy/orders                  # re-create Pods (e.g. after a Secret change)''', 'Roll-out controls'),
 CO('note', 'Kubernetes does not roll back by itself', 'If new Pods never become Ready, the rollout just stalls (old Pods keep serving, thanks to maxUnavailable). After `progressDeadlineSeconds` (default **600 s**) the Deployment\'s `Progressing` condition becomes `False` with reason `ProgressDeadlineExceeded` — your CI/CD (`rollout status` exit code) or a progressive-delivery tool (**Argo Rollouts**, Flagger) must decide to `undo`. Canary and blue-green need those tools or a service mesh.'),
 C('yaml', '''apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: orders }
spec:
  minAvailable: 2                 # or maxUnavailable: 1
  selector: { matchLabels: { app: orders } }''', 'PodDisruptionBudget: limits voluntary disruptions (node drains, cluster upgrades) — not crashes'),
 CO('mistake', 'Common mistakes', '''- No requests → scheduler over-packs nodes, HPA can\'t compute CPU %, Pods are BestEffort and evicted first.
- Memory limit far above request → node over-commit → evictions under pressure.
- Tight CPU limits on Spring Boot → slow start-up, probe failures, throttled p99.
- HPA `minReplicas: 1` for a production service → no HA during a node drain.
- PDB `minAvailable` equal to replicas → node drains block forever.'''),
 CO('interview', 'Interview insight', 'Show the chain: *"requests drive scheduling and HPA percentages, limits drive throttling and OOMKills; I set memory request = limit with MaxRAMPercentage 75, CPU request from measurements and usually no CPU limit; HPA min 3 for HA, max bounded by DB connections, scale-down stabilisation to avoid flapping; Cluster Autoscaler for nodes; PDBs so drains keep two Pods up; rollouts gated by `rollout status` in CI with `rollout undo` on failure."*'),
 SEE('**HLD Fundamentals — [Rolling Deployments](' + HLD + 'rolling-deployments.html)**; **HLD Interview Course — [Absorbing Traffic Spikes](' + SITE + 'hld/interview-course/patterns/absorbing-traffic-spikes.html)**; **Step-22 Deploy Q12** (zero downtime); **AI in Production Q-Bank Q4** (GPU autoscaling); **Tixolve Interview Prep §18 Scaling & Production-Readiness**.'),
]

T['questions'] = [
 Q('q-req-vs-limit', 'What is the difference between resource requests and limits?',
   '**Requests** are what a container is guaranteed: the **scheduler** only places a Pod on a node whose allocatable capacity covers the sum of requests, CPU requests set the share under contention, and HPA utilisation is computed against them. **Limits** are a hard cap enforced by cgroups: above the CPU limit the container is **throttled**; above the memory limit it is **OOMKilled**.',
   ['Requests', 'scheduler', 'Limits', 'throttled', 'OOMKilled'], 'Requests schedule, limits cap', 'compare',
   ['What happens if you set only limits?']),
 Q('q-cpu-vs-mem-limit', 'What happens when a container exceeds its CPU limit vs its memory limit?',
   'CPU is **compressible**: the CFS bandwidth controller **throttles** the container for the rest of each 100 ms period, so it runs slower (latency spikes) but keeps running. Memory is **incompressible**: when usage exceeds the limit the kernel OOM killer terminates the process — status **OOMKilled**, exit code **137** — and the kubelet restarts it (eventually CrashLoopBackOff if it repeats).',
   ['compressible', 'throttles', 'incompressible', 'OOMKilled', '137'], 'CPU → slow down; memory → killed (137)', 'compare',
   ['How do you see CPU throttling?']),
 Q('q-qos', 'What are the Kubernetes QoS classes?',
   '**Guaranteed**: every container has CPU and memory requests equal to limits — evicted last. **Burstable**: some requests/limits set but not all equal — evicted next, those furthest above their requests first. **BestEffort**: no requests or limits — evicted **first** under node memory pressure. Critical services should be Guaranteed (at least for memory) or high Burstable.',
   ['Guaranteed', 'Burstable', 'BestEffort', 'first'], 'Guaranteed > Burstable > BestEffort', 'list',
   [], 'intermediate'),
 Q('q-hpa-formula', 'How does the HPA decide how many replicas to run?',
   'Every ~15 s it computes **desiredReplicas = ceil(currentReplicas × currentMetric / targetMetric)**, clamped to min/max — e.g. 4 Pods at 90% CPU with a 60% target → ceil(4 × 90 / 60) = **6**. CPU utilisation is measured **relative to the Pods\' requests** via metrics-server; custom or external metrics (RPS, Kafka lag) come through an adapter or KEDA. A tolerance band and the **scale-down stabilisation window** (default 300 s) prevent flapping.',
   ['desiredReplicas = ceil(currentReplicas × currentMetric / targetMetric)', '6', "relative to the Pods' requests", 'scale-down stabilisation window'], 'ceil(N × current / target)', 'number',
   ['Why does the HPA ignore Pods that aren\'t Ready?'], 'intermediate'),
 Q('q-hpa-jvm', 'Why can CPU-based HPA misbehave for a Spring Boot service, and what would you scale on instead?',
   'A JVM burns CPU at **start-up** (JIT, class loading), so new Pods look busy and trigger **more scale-up**; GC also adds noise. For I/O-bound services CPU may stay low while latency explodes. Mitigate with startup/readiness probes, conservative **scaleUp policies**, realistic requests — or scale on **request rate, latency or queue/Kafka consumer lag** via Prometheus Adapter or **KEDA**. Also cap maxReplicas by the **database connection** budget.',
   ['start-up', 'more scale-up', 'scaleUp policies', 'request rate, latency or queue/Kafka consumer lag', 'KEDA', 'database connection'], 'JIT spike fools CPU → scale on RPS / lag', 'warn',
   [], 'advanced'),
 Q('q-hpa-vpa-ca', 'HPA vs VPA vs Cluster Autoscaler?',
   '**HPA** changes the **number of Pods** based on metrics — the default for stateless services. **VPA** changes **requests/limits** of Pods from observed usage (recommender mode is safe; auto mode restarts Pods) and shouldn\'t fight an HPA on the same CPU/memory metric. **Cluster Autoscaler** (or Karpenter) changes the **number of nodes**: it adds nodes when Pods are Pending for lack of capacity and removes under-used ones. You typically combine HPA + Cluster Autoscaler.',
   ['HPA', 'number of Pods', 'VPA', 'requests/limits', 'Cluster Autoscaler', 'number of nodes'], 'Pods out · Pods up · nodes out', 'compare',
   [], 'intermediate'),
 Q('q-surge-math', 'With 10 replicas and maxSurge 25% / maxUnavailable 25%, how many Pods can exist during a rollout? How do you roll back?',
   'maxSurge rounds **up**: ceil(2.5) = 3 → at most **13** Pods. maxUnavailable rounds **down**: floor(2.5) = 2 → at least **8** available. Roll back with **`kubectl rollout undo deploy/orders`** (or `--to-revision=N` after `rollout history`), which scales the previous ReplicaSet back up. Kubernetes never rolls back automatically — after `progressDeadlineSeconds` (600 s) it only marks the rollout as failed.',
   ['13', '8', 'kubectl rollout undo deploy/orders', 'progressDeadlineSeconds'], 'Surge rounds up, unavailable rounds down', 'number',
   ['How would you automate rollback on bad metrics?'], 'intermediate'),
 Q('q-pdb', 'What is a PodDisruptionBudget and when does it apply?',
   'A PDB limits how many Pods of an app may be down at once due to **voluntary disruptions** — node drains, cluster upgrades, autoscaler scale-down — via `minAvailable` or `maxUnavailable`. The eviction API refuses evictions that would violate it. It does not protect against involuntary failures (node crash, OOMKill) and doesn\'t govern Deployment rollouts (maxUnavailable does). Setting `minAvailable` equal to the replica count **blocks drains** forever.',
   ['voluntary disruptions', 'minAvailable', 'maxUnavailable', 'does not protect against involuntary failures', 'blocks drains'], 'PDB guards drains, not crashes', 'warn',
   [], 'intermediate'),
 Q('q-failed-rollout', 'A new version\'s Pods never become Ready. What happens and how do you handle it?',
   'The rollout **stalls**: maxUnavailable keeps enough old Pods serving, new Pods sit not-Ready (or in CrashLoopBackOff). After **progressDeadlineSeconds** the Deployment reports `Progressing=False` / `ProgressDeadlineExceeded`, but **nothing is rolled back automatically**. Gate the pipeline on `kubectl rollout status --timeout` and run `rollout undo` on failure, or use **Argo Rollouts/Flagger** for automated canary analysis and rollback. Then debug with `describe pod`, events and `logs --previous`.',
   ['stalls', 'progressDeadlineSeconds', 'nothing is rolled back automatically', 'kubectl rollout status --timeout', 'Argo Rollouts/Flagger'], 'Stall → deadline → CI decides undo', 'flow',
   [], 'advanced'),
 Q('q-size-jvm-pod', 'How would you set requests and limits for a Spring Boot service?',
   'Measure real usage under load first. **Memory: request = limit** (e.g. 1Gi) with `-XX:MaxRAMPercentage=75`, leaving room for non-heap, so the Pod is predictable and not evicted. **CPU: request** = measured steady state (e.g. 500m) and either **no CPU limit** or a generous one, because tight limits throttle JIT/GC and slow start-up. Use LimitRange defaults and ResourceQuota per namespace, and revisit with VPA recommendations.',
   ['request = limit', 'MaxRAMPercentage=75', 'no CPU limit', 'LimitRange', 'ResourceQuota'], 'Mem req = limit; CPU req measured, loose limit', 'list',
   [], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'Requests → scheduling, CPU share, HPA %; limits → cgroup cap.',
  'CPU over limit → throttled; memory over limit → OOMKilled (137).',
  'QoS: Guaranteed (req = lim) > Burstable > BestEffort (evicted first).',
  'JVM Pod: memory request = limit, MaxRAMPercentage ~75; CPU request measured, loose/no CPU limit.',
  'HPA: desired = ceil(N × current / target); needs requests; min/max; scaleDown stabilisation 300 s.',
  'Scale on RPS / latency / Kafka lag (Prometheus Adapter, KEDA) when CPU is a poor signal; cap by DB connections.',
  'HPA = Pods, VPA = Pod size, Cluster Autoscaler/Karpenter = nodes.',
  'Rolling update: surge rounds up, unavailable rounds down (10 → max 13, min 8).',
  'rollout status / history / undo [--to-revision] / pause / resume / restart.',
  'No automatic rollback: progressDeadlineSeconds 600 → Progressing=False; CI or Argo Rollouts decides.',
  'PDB limits voluntary disruptions (drains), not crashes or rollouts.',
 ],
 'traps': ['No CPU request → HPA can\'t scale on CPU %.', 'replicas in a manifest fights the HPA.', 'PDB minAvailable = replicas blocks drains.', 'VPA auto + HPA on CPU fight each other.'],
 'compare': [{'title': 'Autoscalers', 'headers': ['', 'HPA', 'VPA', 'Cluster Autoscaler'],
   'rows': [['Changes', '# Pods', 'Pod requests/limits', '# nodes'], ['Signal', 'Metrics', 'Usage history', 'Pending Pods / idle nodes']]}],
 'complexity': [{'op': 'HPA replicas', 'value': 'ceil(N × cur / target)', 'note': '4 × 90 / 60 → 6'}],
 'codePatterns': [{'lang': 'yaml', 'caption': 'HPA core', 'code': 'minReplicas: 3\nmaxReplicas: 20\nmetrics:\n- type: Resource\n  resource: { name: cpu, target: { type: Utilization, averageUtilization: 60 } }'}],
 'topQuestions': [
  {'q': 'Requests vs limits?', 'a': 'Requests = guaranteed, used for scheduling/HPA; limits = cap (CPU throttle, memory OOMKill).', 'followUps': []},
  {'q': 'HPA formula?', 'a': 'ceil(current replicas × current metric / target).', 'followUps': ['Why stabilisation window?']}],
 'memoryCue': 'Hotel: the request is your room booking (guaranteed, decides which hotel you go to), the limit is the minibar lock (CPU: slowed down; memory: thrown out). HPA opens more rooms, Cluster Autoscaler builds more hotels, PDB says "never close more than one wing for cleaning".',
 'sheet': [
  'Requests schedule, limits cap: CPU throttles, memory kills (137).',
  'HPA = ceil(N × current / target), relative to requests.',
  'Memory request = limit for JVMs; avoid tight CPU limits.',
  'No auto rollback — rollout status in CI + rollout undo.',
  'PDB protects drains, not crashes.',
 ],
}

build(T, [
 ('docker-k8s/pods-deployments-services', 'rolling update mechanics, maxSurge/maxUnavailable defaults, rollout undo, revisionHistoryLimit', 'linked in text; only added surge math, pause/resume, progressDeadline, PDB here'),
 ('site:hld/fundamentals/rolling-deployments.html', 'rolling deployments, rollback, autoscaling interaction', 'see-also note'),
 ('site:hld/interview-course/patterns/absorbing-traffic-spikes.html', 'headroom vs autoscaling', 'see-also note'),
 ('site:hld/fundamentals/message-queues.html', '§07 queue depth & autoscaling', 'not linked — KEDA mentioned conceptually'),
 ('pdf:Step-22-Maven-Git-Gradle-Deploy#Q70', 'zero downtime deployment', 'see-also note'),
 ('pdf:AI-Prod-QBank Q4', 'GPU autoscaling', 'see-also note'),
 ('pdf:Tixolve-QA §18', 'Scaling & production readiness (project)', 'see-also note'),
])
