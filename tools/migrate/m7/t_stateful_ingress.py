from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('docker-k8s', 'k8s', 'statefulsets-ingress-troubleshooting', 'StatefulSets, Ingress & Troubleshooting (CrashLoopBackOff, OOMKilled, ImagePullBackOff)',
  'Stable identity and storage with StatefulSets, headless Services and PVCs; HTTP routing and TLS with Ingress (and Gateway API); and a repeatable debugging flow for Pending, ImagePullBackOff, CrashLoopBackOff, OOMKilled and unreachable Services.',
  'Kubernetes', 7, ['kubernetes', 'statefulset', 'ingress', 'gateway-api', 'troubleshooting', 'crashloopbackoff', 'oomkilled'],
  [src('site:hld/fundamentals/load-balancers.html', 'HLD Fundamentals · Load Balancers', HLD + 'load-balancers.html'),
   src('site:hld/fundamentals/ssl-tls.html', 'HLD Fundamentals · SSL/TLS', HLD + 'ssl-tls.html'),
   src('pdf:Step-19-Microservices-L2#Q32', 'Step-19 Microservices L2, Q32 Load balancer with Kubernetes or cloud'),
   src('pdf:Tixolve-QA', 'Tixolve Interview Prep — §16 Docker, Infra & Deployment')],
  ['docker-k8s.k8s.core-objects', 'docker-k8s.k8s.configmaps-secrets-probes', 'docker-k8s.k8s.scaling-resources-hpa'], 'advanced', 25)

T['learn'] = [
 H('Overview', 'overview'),
 M('''Deployments assume Pods are **interchangeable cattle**. Some workloads need **pets**: a stable name, a stable DNS address and their *own* disk that follows them — that is a **StatefulSet**. Getting HTTP traffic from the internet to many Services needs an L7 router — **Ingress** (or its successor, **Gateway API**). And when something breaks, a fixed **debugging flow** turns `CrashLoopBackOff` from panic into a two-minute diagnosis.'''),
 H('StatefulSets', 'statefulsets'),
 CMP([('Deployment', 'Pods are identical and get random names (`orders-7d9f…-x2k4`). Shared or no storage. Created/replaced in any order, in parallel. For **stateless** services.'),
      ('StatefulSet', '**Stable ordinal names** (`kafka-0`, `kafka-1`), **stable DNS** per Pod via a **headless Service** (`kafka-0.kafka.messaging.svc.cluster.local`), **its own PVC per Pod** from `volumeClaimTemplates` that is re-attached when the Pod is rescheduled, **ordered** start/scale/update (0 → N−1 up, reverse down). For Kafka, ZooKeeper, Elasticsearch, database replicas.')]),
 C('yaml', '''apiVersion: v1
kind: Service
metadata: { name: pg }
spec:
  clusterIP: None                 # headless: DNS returns Pod IPs, one record per Pod
  selector: { app: pg }
  ports: [ { port: 5432 } ]
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: pg }
spec:
  serviceName: pg                 # gives pg-0.pg.<ns>.svc.cluster.local
  replicas: 3
  selector: { matchLabels: { app: pg } }
  template:
    metadata: { labels: { app: pg } }
    spec:
      containers:
        - name: postgres
          image: postgres:16
          volumeMounts: [ { name: data, mountPath: /var/lib/postgresql/data } ]
  volumeClaimTemplates:           # one PVC per Pod: data-pg-0, data-pg-1, data-pg-2
    - metadata: { name: data }
      spec:
        accessModes: [ ReadWriteOnce ]
        storageClassName: gp3
        resources: { requests: { storage: 50Gi } }''', 'Headless Service + StatefulSet with per-Pod storage'),
 TB(['Storage object', 'What it is'],
    [['**PersistentVolume (PV)**', 'A piece of real storage (EBS volume, disk, NFS share) in the cluster.'],
     ['**PersistentVolumeClaim (PVC)**', 'A Pod\'s request for storage (size, access mode). Bound 1:1 to a PV.'],
     ['**StorageClass**', 'How to **dynamically provision** PVs (CSI driver, disk type, `reclaimPolicy`, `volumeBindingMode: WaitForFirstConsumer` to create the disk in the Pod\'s zone).'],
     ['Access modes', '`ReadWriteOnce` (one node), `ReadWriteOncePod`, `ReadOnlyMany`, `ReadWriteMany` (shared FS like EFS/NFS).']]),
 CO('warn', 'StatefulSet behaviours that surprise people', '''- **Scaling down or deleting a StatefulSet does not delete its PVCs** — data is kept on purpose (configurable via `persistentVolumeClaimRetentionPolicy`).
- Ordered rolling updates go **highest ordinal first**; `partition: N` updates only ordinals ≥ N (a built-in canary).
- If a node dies, the StatefulSet **won\'t start a replacement** until the old Pod is confirmed gone (to avoid two writers on one disk) — sometimes a manual `kubectl delete pod --force` after verifying the node is dead.
- A StatefulSet gives identity and storage, **not** replication, failover or backups — the database (or an **Operator** such as CloudNativePG, Strimzi) must do that. Many teams keep primary databases on managed services (RDS, Cloud SQL).'''),
 TB(['Other workload', 'Use'],
    [['**DaemonSet**', 'One Pod per node: log shippers, node exporters, CNI agents.'],
     ['**Job**', 'Run to completion with retries (`backoffLimit`): migrations, batch.'],
     ['**CronJob**', 'Jobs on a schedule; set `concurrencyPolicy: Forbid` to avoid overlaps.']]),
 H('Ingress and Gateway API', 'ingress'),
 M('''A Service of type `LoadBalancer` gives **one cloud load balancer per Service** (L4). An **Ingress** is an **L7 HTTP(S) routing rule** — host and path → Service — so **one load balancer** fronts many Services, with **TLS termination** in one place. The Ingress object does nothing by itself: an **Ingress controller** (Traefik, HAProxy, NGINX-based, cloud controllers such as AWS Load Balancer Controller / GKE) implements it. The community **ingress-nginx** controller has been retired (announced Nov 2025), and **Gateway API** (`Gateway` + `HTTPRoute`, GA since 2023) is the successor: role-oriented, portable, with header matching, traffic splitting (canary) and multiple protocols built in.'''),
 C('yaml', '''apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod   # cert-manager issues/renews the TLS cert
spec:
  ingressClassName: traefik                            # which controller implements this
  tls:
    - hosts: [ api.shop.example.com ]
      secretName: shop-tls                             # kubernetes.io/tls Secret
  rules:
    - host: api.shop.example.com
      http:
        paths:
          - path: /orders
            pathType: Prefix
            backend: { service: { name: orders, port: { number: 8080 } } }
          - path: /payments
            pathType: Prefix
            backend: { service: { name: payments, port: { number: 8080 } } }''', 'Host/path routing with TLS'),
 C('yaml', '''apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: { name: orders }
spec:
  parentRefs: [ { name: public-gateway } ]       # Gateway owned by the platform team
  hostnames: [ api.shop.example.com ]
  rules:
    - matches: [ { path: { type: PathPrefix, value: /orders } } ]
      backendRefs:
        - { name: orders,    port: 8080, weight: 90 }
        - { name: orders-v2, port: 8080, weight: 10 }   # canary split, no annotations''', 'The same route in Gateway API, with a 90/10 canary'),
 CO('tip', 'Spring Boot behind an Ingress', 'TLS ends at the controller, so the app sees plain HTTP. Set `server.forward-headers-strategy=framework` (or `native`) so redirects, `HttpServletRequest.getScheme()` and OAuth2 callback URLs use the original `https://` host from `X-Forwarded-*` headers.'),
 H('Troubleshooting flow', 'troubleshooting'),
 ST([('What state is it in?', '`kubectl get pods -o wide` — STATUS, RESTARTS, READY, node.'),
     ('Why? Read the events', '`kubectl describe pod <pod>` — the **Events** at the bottom (scheduling, pulls, probe failures, OOM) and `Last State` / exit code.'),
     ('What did the app say?', '`kubectl logs <pod> --previous` — logs of the **crashed** container (plain `logs` shows the new, maybe still-starting one).'),
     ('Look inside', '`kubectl exec -it <pod> -- sh`, or for distroless images `kubectl debug -it <pod> --image=busybox --target=<container>` (ephemeral container).'),
     ('Check the wiring', 'Service selector ↔ Pod labels, `kubectl get endpointslices -l kubernetes.io/service-name=<svc>`, targetPort, NetworkPolicies, DNS.')]),
 TB(['Symptom', 'Typical causes', 'Fix'],
    [['**Pending**', 'Insufficient CPU/memory for **requests**, unmatched nodeSelector/affinity, untolerated taints, PVC not bound (wrong StorageClass / zone)', 'Read scheduler event; lower requests, add nodes (Cluster Autoscaler), fix selectors/PVC'],
     ['**ErrImagePull / ImagePullBackOff**', 'Wrong image name or tag, private registry without `imagePullSecrets` / IAM, registry rate limit, wrong CPU architecture (arm64 vs amd64)', 'Check event message; `docker pull` the exact ref; add pull secret; build multi-arch'],
     ['**CreateContainerConfigError**', 'Referenced ConfigMap/Secret or key missing', 'Create it or fix the key name'],
     ['**CrashLoopBackOff**', 'The container keeps exiting: bad config/profile, missing env or Secret, DB unreachable on start-up, port conflict, **liveness probe killing a slow start**, OOM. kubelet backs off 10 s → 20 s → … → 5 min', '`logs --previous` + exit code; add startup probe; fix config'],
     ['**OOMKilled** (exit 137)', 'Memory usage over the **limit**: heap too large for the limit, off-heap/native growth, real leak', 'MaxRAMPercentage ~75, raise limit, heap dump (`-XX:+HeapDumpOnOutOfMemoryError`)'],
     ['**Running, not Ready**', 'Readiness probe failing (dependency down, wrong path/port, too-short timeout)', '`describe` probe events; curl the endpoint from inside'],
     ['**Evicted**', 'Node pressure (memory, disk/ephemeral storage); BestEffort/Burstable first', 'Set requests (QoS), limit log/temp files'],
     ['**Stuck Terminating**', 'Finalizers, unreachable node, app ignoring SIGTERM until grace period', 'Check finalizers / node; fix signal handling']]),
 TB(['Exit code', 'Meaning'],
    [['0', 'Exited normally (for a server = it shouldn\'t have stopped — check the command)'],
     ['1', 'Application error (uncaught exception, failed Spring context)'],
     ['137', '128 + 9 = **SIGKILL** — OOMKilled or killed after the grace period'],
     ['139', '128 + 11 = SIGSEGV (native crash)'],
     ['143', '128 + 15 = **SIGTERM** — normal graceful stop']]),
 C('bash', '''kubectl get pods -o wide
kubectl describe pod orders-7d9f-x2k4                     # Events + Last State + exit code
kubectl logs orders-7d9f-x2k4 --previous                   # crashed container's logs
kubectl get events --sort-by=.lastTimestamp -n shop
kubectl get pod orders-7d9f-x2k4 -o jsonpath='{.status.containerStatuses[0].lastState}'
kubectl top pod -n shop                                    # needs metrics-server
kubectl get endpointslices -l kubernetes.io/service-name=orders
kubectl run tmp --rm -it --image=busybox:1.36 --restart=Never -- wget -qO- http://orders.shop:8080/actuator/health
kubectl port-forward svc/orders 8080:8080                  # bypass Ingress to isolate the problem
kubectl debug -it orders-7d9f-x2k4 --image=busybox:1.36 --target=orders''', 'The debugging toolkit'),
 CO('mistake', 'Common mistakes', '''- Reading `kubectl logs` without `--previous` on a crash-looping Pod and seeing only start-up noise.
- Raising the memory limit without lowering the heap percentage mismatch — or vice versa.
- Debugging the Ingress when the Service has **zero endpoints** (selector typo or no Ready Pods).
- Using `:latest` with `imagePullPolicy: IfNotPresent` → nodes run different versions.
- Treating a StatefulSet as a backup or failover solution.'''),
 CO('interview', 'Interview insight', 'For any "the Pod is broken" question, recite the flow — **get → describe (events, exit code) → logs --previous → exec/debug → endpoints** — then map the status to its usual cause: *"Pending is scheduling, ImagePullBackOff is registry/tag/credentials, CrashLoopBackOff is the app exiting — look at the previous logs and exit code; 137 means OOMKilled, so compare heap settings with the memory limit."*'),
 SEE('**HLD Fundamentals — [Load Balancers](' + HLD + 'load-balancers.html)** and **[SSL/TLS](' + HLD + 'ssl-tls.html)**; **Step-19 Microservices L2 Q32** (load balancer with Kubernetes) in Interview Q&A; **Tixolve Interview Prep §16**.'),
]

T['questions'] = [
 Q('q-sts-vs-deploy', 'StatefulSet vs Deployment — when do you need a StatefulSet?',
   'A Deployment treats Pods as interchangeable: random names, shared or no storage, any order. A StatefulSet gives each Pod a **stable ordinal name** (`pg-0`), a **stable DNS name** through a headless Service, its **own PersistentVolumeClaim** that follows it across rescheduling, and **ordered** creation, scaling and updates. Use it for clustered stateful systems — Kafka, ZooKeeper, Elasticsearch, database replicas — where members must be addressable individually and keep their data.',
   ['stable ordinal name', 'stable DNS name', 'own PersistentVolumeClaim', 'ordered'], 'Name, DNS, disk, order', 'compare',
   ['Would you run your primary Postgres on Kubernetes?']),
 Q('q-headless', 'What is a headless Service and why does a StatefulSet need one?',
   'A Service with **`clusterIP: None`**: no virtual IP or load balancing; DNS returns the **individual Pod IPs**, and for StatefulSet Pods it creates per-Pod records like **`pg-0.pg.<ns>.svc.cluster.local`**. Clustered systems need that so clients and peers can address a specific member (the primary, a particular Kafka broker) rather than a random one.',
   ['clusterIP: None', 'individual Pod IPs', 'pg-0.pg.<ns>.svc.cluster.local'], 'No VIP → per-Pod DNS', 'list',
   []),
 Q('q-pvc', 'Explain PV, PVC and StorageClass. What happens to the data when a StatefulSet scales down?',
   'A **PersistentVolume** is actual storage; a **PersistentVolumeClaim** is a Pod\'s request for storage, bound 1:1 to a PV; a **StorageClass** dynamically provisions PVs through a CSI driver (disk type, reclaim policy, `WaitForFirstConsumer` for zone-correct disks). With `volumeClaimTemplates` each StatefulSet Pod gets its own PVC. Scaling down or deleting the StatefulSet **does not delete the PVCs** by default, so scaling back up re-attaches the same data.',
   ['PersistentVolume', 'PersistentVolumeClaim', 'StorageClass', 'does not delete the PVCs'], 'PV = disk, PVC = request, SC = factory', 'list',
   ['ReadWriteOnce vs ReadWriteMany?'], 'intermediate'),
 Q('q-ingress', 'What is an Ingress, how does it differ from a LoadBalancer Service, and what is Gateway API?',
   'A `LoadBalancer` Service provisions **one L4 cloud load balancer per Service**. An **Ingress** defines **L7 HTTP(S) rules** — host and path → Service — so one entry point serves many Services, with centralised **TLS termination**. It needs an **Ingress controller** (Traefik, cloud controllers, NGINX-based ones) to do anything. **Gateway API** (Gateway + HTTPRoute) is the newer standard: role-separated, portable, with header matching and weighted traffic splitting built in, and is recommended for new setups now that community ingress-nginx is retired.',
   ['one L4 cloud load balancer per Service', 'L7 HTTP(S) rules', 'TLS termination', 'Ingress controller', 'Gateway API'], 'LB per service (L4) vs one L7 router', 'compare',
   ['How would you do a 10% canary with Gateway API?'], 'intermediate'),
 Q('q-tls-ingress', 'How do you set up HTTPS for a Spring Boot service on Kubernetes?',
   'Terminate TLS at the **Ingress/Gateway**: reference a `kubernetes.io/tls` Secret in the `tls:` section and let **cert-manager** issue and renew it (e.g. Let\'s Encrypt via a ClusterIssuer annotation). The app then receives HTTP, so set **`server.forward-headers-strategy`** so Spring uses `X-Forwarded-Proto/Host` for redirects and OAuth2 callbacks. If you need encryption inside the cluster, use a service mesh (mTLS) or re-encrypt to the backend.',
   ['Ingress/Gateway', 'cert-manager', 'server.forward-headers-strategy'], 'TLS at the edge + cert-manager + forwarded headers', 'flow',
   [], 'intermediate'),
 Q('q-crashloop', 'A Pod is in CrashLoopBackOff. How do you debug it?',
   'CrashLoopBackOff means the container **keeps exiting** and the kubelet restarts it with exponential back-off (10 s up to 5 min). Run **`kubectl describe pod`** for events and the **last state / exit code**, then **`kubectl logs --previous`** for the crashed container\'s output. Common causes: wrong config or profile, missing env var or Secret, database unreachable at start-up, a **liveness probe killing a slow start** (add a startup probe), or **OOMKilled** (exit 137). Fix the cause; restarting won\'t help.',
   ['keeps exiting', 'kubectl describe pod', 'last state / exit code', 'kubectl logs --previous', 'liveness probe killing a slow start', 'OOMKilled'], 'describe → logs --previous → exit code', 'flow',
   ['What does exit code 1 vs 137 vs 143 tell you?']),
 Q('q-oomkilled', 'A Spring Boot Pod is OOMKilled. What do you check?',
   'OOMKilled (exit **137**) means the container\'s total memory exceeded its **limit** and the kernel killed it — not necessarily a Java heap OOM. Compare the heap setting with the limit: the heap must leave room for **non-heap** (Metaspace, thread stacks, direct buffers, code cache); use **`-XX:MaxRAMPercentage=75`** instead of a fixed `-Xmx` near the limit. Check memory over time (`kubectl top`, `container_memory_working_set_bytes`, Micrometer JVM metrics) for a leak, and enable **`-XX:+HeapDumpOnOutOfMemoryError`** to a volume if the heap itself is exhausted.',
   ['137', 'limit', 'non-heap', '-XX:MaxRAMPercentage=75', '-XX:+HeapDumpOnOutOfMemoryError'], 'Total RSS > limit → 137; leave non-heap room', 'warn',
   ['Java OutOfMemoryError vs OOMKilled?'], 'intermediate'),
 Q('q-imagepull', 'What causes ImagePullBackOff and how do you fix it?',
   'The kubelet couldn\'t pull the image and is backing off. Causes: a **wrong image name or tag**, a **private registry** without `imagePullSecrets` (or node IAM permissions), registry **rate limits** (Docker Hub), network/DNS problems from the node, or an image built for the **wrong CPU architecture**. `kubectl describe pod` shows the exact error; try pulling the exact reference yourself, add a `kubernetes.io/dockerconfigjson` pull secret, or build multi-arch with buildx.',
   ['wrong image name or tag', 'private registry', 'imagePullSecrets', 'rate limits', 'wrong CPU architecture'], 'Name/tag · credentials · rate limit · arch', 'list',
   []),
 Q('q-pending', 'Why would a Pod stay Pending?',
   'The scheduler can\'t place it. `kubectl describe pod` shows why: **insufficient CPU or memory** for its **requests** on every node, **taints** it doesn\'t tolerate, a **nodeSelector/affinity** no node matches, or an **unbound PVC** (no matching StorageClass, or the volume is in another zone). Fix by adjusting requests or selectors, adding tolerations, letting the Cluster Autoscaler add nodes, or fixing the storage.',
   ['insufficient CPU or memory', 'requests', 'taints', 'nodeSelector/affinity', 'unbound PVC'], 'Requests · taints · selectors · PVC', 'list',
   ['Why can a node at 20% CPU usage still reject the Pod?'], 'intermediate'),
 Q('q-svc-unreachable', 'The Ingress returns 503 for your service. How do you narrow it down?',
   'Work from the inside out. Are the Pods **Running and Ready**? Does the Service have endpoints — **`kubectl get endpointslices`**; zero endpoints means a **selector/label mismatch** or no Ready Pods. Is `targetPort` the container\'s real port? Test from inside the cluster (`kubectl run … wget http://orders.shop:8080/actuator/health`) and with **`kubectl port-forward`** to bypass the Ingress. Then check the Ingress rule (host, path, `pathType`, `ingressClassName`), TLS secret and any **NetworkPolicy** blocking the controller.',
   ['Running and Ready', 'kubectl get endpointslices', 'selector/label mismatch', 'targetPort', 'kubectl port-forward', 'NetworkPolicy'], 'Pods → endpoints → port → in-cluster curl → Ingress', 'flow',
   [], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'StatefulSet: stable ordinal names, per-Pod DNS via headless Service, own PVC per Pod, ordered rollout (highest ordinal first; partition for canary).',
  'Headless Service = clusterIP: None → DNS returns Pod IPs (pg-0.pg.ns.svc.cluster.local).',
  'PV = storage, PVC = request, StorageClass = dynamic provisioning; PVCs survive scale-down/delete.',
  'StatefulSet ≠ replication/backup — use operators or managed DBs.',
  'Ingress = L7 host/path → Service, TLS termination, needs a controller; Gateway API (Gateway + HTTPRoute) is the successor.',
  'TLS: cert-manager + tls Secret at the edge; Spring forward-headers-strategy.',
  'Debug flow: get → describe (events, exit code) → logs --previous → exec/debug → endpointslices.',
  'Pending = scheduling (requests, taints, affinity, PVC). ImagePullBackOff = tag/credentials/rate limit/arch.',
  'CrashLoopBackOff = container keeps exiting (config, secrets, DB, liveness, OOM); back-off up to 5 min.',
  'Exit codes: 1 app error, 137 SIGKILL/OOMKilled, 143 SIGTERM, 139 segfault.',
 ],
 'traps': ['kubectl logs without --previous hides the crash.', 'OOMKilled ≠ Java OutOfMemoryError.', 'Zero endpoints looks like an Ingress problem.', 'Ingress object without a controller does nothing.'],
 'compare': [{'title': 'Deployment vs StatefulSet', 'headers': ['', 'Deployment', 'StatefulSet'],
   'rows': [['Names', 'Random', 'Ordinal (pg-0)'], ['Storage', 'Shared/none', 'PVC per Pod'], ['Order', 'Parallel', 'Ordered'], ['DNS', 'Service VIP', 'Per-Pod via headless']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'bash', 'caption': 'Crash triage', 'code': 'kubectl describe pod <p>\nkubectl logs <p> --previous\nkubectl get endpointslices -l kubernetes.io/service-name=<svc>'}],
 'topQuestions': [
  {'q': 'CrashLoopBackOff?', 'a': 'App keeps exiting: describe (exit code) + logs --previous.', 'followUps': ['Exit 137?']},
  {'q': 'Ingress vs LoadBalancer?', 'a': 'One L7 router for many Services + TLS vs one L4 LB per Service.', 'followUps': ['Gateway API?']}],
 'memoryCue': 'Hotel guests with permanent rooms (StatefulSet: room 0, 1, 2 with their own safe = PVC) vs hostel beds (Deployment). The receptionist (Ingress) sends visitors to the right room by name and path. When a guest keeps collapsing (CrashLoopBackOff), read yesterday\'s diary (logs --previous) and the doctor\'s note (describe, exit code).',
 'sheet': [
  'StatefulSet = stable name + DNS + own PVC + order; PVCs survive.',
  'Ingress = L7 routing + TLS via a controller; Gateway API is next.',
  'Flow: get → describe → logs --previous → exec → endpoints.',
  '137 = OOMKilled/SIGKILL; 143 = SIGTERM.',
 ],
}

build(T, [
 ('docker-k8s/pods-deployments-services', 'Service types incl. headless (one-line)', 'linked via related; StatefulSet use of headless explained here'),
 ('site:hld/fundamentals/load-balancers.html', 'L4/L7 load balancing', 'see-also note'),
 ('site:hld/fundamentals/ssl-tls.html', 'TLS', 'see-also note'),
 ('site:hld/fundamentals/service-discovery.html', '§10 service discovery in k8s', 'linked from k8s-architecture topic'),
 ('pdf:Step-19-Microservices-L2#Q32', 'load balancer with Kubernetes', 'see-also note'),
 ('pdf:Tixolve-QA §16', 'Docker, infra & deployment (project)', 'see-also note'),
])
