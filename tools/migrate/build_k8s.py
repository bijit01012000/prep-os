import json, sys
OUT = sys.argv[1]
A = "authored"
def h(level, text, id_): return {"type": "heading", "level": level, "text": text, "id": id_, "origin": A}
def md(t): return {"type": "markdown", "md": t, "origin": A}

YAML = """apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders
  labels: { app: orders }
spec:
  replicas: 3
  selector:
    matchLabels:            # must match the Pod template labels (immutable after create)
      app: orders
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1           # at most 4 Pods during a rollout
      maxUnavailable: 0     # never drop below 3 Ready Pods
  template:                 # the Pod blueprint
    metadata:
      labels:
        app: orders
    spec:
      containers:
        - name: orders
          image: registry.example.com/orders:1.4.2   # immutable tag, not :latest
          ports:
            - containerPort: 8080
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits:   { memory: 768Mi }
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: orders
  labels: { app: orders }
spec:
  type: ClusterIP
  selector:
    app: orders             # routes to Ready Pods carrying this label
  ports:
    - port: 80              # Service port (orders:80 inside the cluster)
      targetPort: 8080      # containerPort on the Pod"""

KUBECTL = """kubectl apply -f orders.yaml
kubectl get deploy,rs,pods,svc -l app=orders      # see all three layers
kubectl set image deploy/orders orders=registry.example.com/orders:1.4.3
kubectl rollout status deploy/orders              # waits; fails after progressDeadlineSeconds (600s)
kubectl rollout history deploy/orders
kubectl rollout undo deploy/orders                # scale the previous ReplicaSet back up
kubectl get endpointslices -l kubernetes.io/service-name=orders   # which Pod IPs the Service uses"""

learn = [
 h(2, "Overview", "overview"),
 md("Kubernetes runs your app through three stacked objects. A **Pod** runs the containers. A **Deployment** keeps the right number of identical Pods alive and replaces them safely when you ship a new version. A **Service** gives those constantly changing Pods one stable name and virtual IP. Everything else (Ingress, HPA, ConfigMaps) plugs into these three."),
 {"type": "compare", "origin": A, "items": [
   {"label": "Pod", "md": "Smallest deployable unit: **one or more containers** that share a network namespace (one IP, talk over `localhost`) and volumes, scheduled together onto one node. **Ephemeral** — if it dies, it is replaced by a *new* Pod with a new IP, never restarted elsewhere."},
   {"label": "Deployment", "md": "Declares desired state (*image, replicas, Pod template*). It owns a **ReplicaSet** per template version; the ReplicaSet keeps `replicas` Pods running. Changing the template triggers a **rolling update**; `rollout undo` goes back."},
   {"label": "Service", "md": "Stable **virtual IP + DNS name** (`orders.<namespace>.svc.cluster.local`). Selects Pods **by label** and load-balances only to **Ready** ones, tracked in EndpointSlices; kube-proxy (iptables/IPVS) or the CNI does the routing."}]},
 {"type": "interactive", "component": "K8sLayers", "props": {}, "origin": A,
  "caption": "Click through Pod → ReplicaSet → Deployment → Service to see what each layer adds, and what happens when a Pod dies or a new version rolls out."},

 h(2, "How the layers connect: labels and selectors", "labels-selectors"),
 md("Nothing links these objects by name — **labels** do. The Deployment's `selector.matchLabels` must match its Pod template's labels, and the Service's `selector` must match the same labels. The ReplicaSet adds a `pod-template-hash` label so the old and new versions can coexist during a rollout while the Service still selects both."),
 {"type": "code", "lang": "yaml", "origin": A, "code": YAML,
  "caption": "A Spring Boot service: Deployment (3 replicas, surge-first rolling update, Actuator probes) + ClusterIP Service."},
 {"type": "callout", "variant": "tip", "origin": A, "title": "Why readiness matters here",
  "md": "A Pod is added to the Service's endpoints only after its **readiness** probe passes, and removed while it fails — that is what makes a rolling update zero-downtime. A failing **liveness** probe makes the kubelet **restart the container**. On Kubernetes, Spring Boot exposes `/actuator/health/liveness` and `/actuator/health/readiness` automatically. General rollout theory (`maxSurge`/`maxUnavailable` trade-offs, liveness vs readiness) lives in HLD › Rolling Deployments."},

 h(2, "Rolling update and rollback", "rolling-update"),
 {"type": "steps", "origin": A, "items": [
   {"title": "Template changes", "md": "`kubectl set image` (or a new manifest) changes `spec.template` → the Deployment creates a **new ReplicaSet**. Changing only `replicas` does *not* create a new revision."},
   {"title": "Surge and drain", "md": "The new ReplicaSet scales up and the old one scales down within `maxSurge` / `maxUnavailable` (defaults **25% / 25%**), waiting for new Pods to become Ready."},
   {"title": "Done or stuck", "md": "When all replicas are new and Ready the rollout completes. If it makes no progress for `progressDeadlineSeconds` (default 600) the Deployment is marked failed — Kubernetes does **not** roll back automatically."},
   {"title": "Rollback", "md": "`kubectl rollout undo` scales the previous ReplicaSet back up (old ReplicaSets are kept, `revisionHistoryLimit` default 10). It is fast because the old template already exists."}]},
 {"type": "code", "lang": "bash", "origin": A, "code": KUBECTL, "caption": "Day-to-day commands for the three layers."},

 h(2, "Service types", "service-types"),
 {"type": "table", "origin": A, "headers": ["Type", "Reachable from", "Use"], "rows": [
   ["`ClusterIP` (default)", "Inside the cluster only", "Service-to-service calls"],
   ["`NodePort`", "`<nodeIP>:<30000–32767>` + ClusterIP", "Dev / bare-metal; rarely exposed directly"],
   ["`LoadBalancer`", "Cloud load balancer → NodePort → Pods", "One external entry per service (costly at scale — use Ingress/Gateway for HTTP)"],
   ["`ExternalName`", "DNS CNAME to an outside host", "Point in-cluster name at an external DB/API"],
   ["Headless (`clusterIP: None`)", "DNS returns Pod IPs directly", "StatefulSets, client-side load balancing"]]},
 {"type": "callout", "variant": "mistake", "origin": A, "title": "Common mistakes",
  "md": "- **Service selector doesn't match Pod labels** → the Service exists but has zero endpoints; calls time out. Check `kubectl get endpointslices`.\n- **Creating bare Pods** in production — nothing recreates them when a node dies. Always go through a Deployment (or StatefulSet/Job).\n- **Calling Pod IPs** directly — they change on every reschedule; call the Service DNS name.\n- **`image: app:latest`** — rollouts can't tell versions apart and `rollout undo` may pull the same image; use immutable tags or digests.\n- **No readiness probe** → traffic hits Pods that are still starting (Spring context loading), causing errors during every rollout."},
]

Q = [
 {"id": "q-k8s-docker-vs-kubernetes", "q": "What is the difference between Docker and Kubernetes?",
  "a": "Docker is a tool that helps to create, manage, and run containers, which package applications with all their dependencies. Kubernetes is an orchestration tool that manages and scales multiple containers across different servers, It will automate tasks like load balancing, scaling, and restarting containers when needed.",
  "followUps": ["Does Kubernetes need Docker to run containers today? (No — it talks to any CRI runtime such as containerd or CRI-O; dockershim was removed in 1.24, but Docker-built images still run.)", "What is the smallest unit Kubernetes schedules — a container or a Pod?"],
  "difficulty": "core", "sources": ["pdf:Step-19-Microservices-L2#Q20"], "origin": "source"},
 {"id": "q-k8s-docker-k8s-or-both", "q": "If you were tasked with deploying a microservices application, how would you decide whether to use Docker, Kubernetes, or both in your architecture?",
  "a": "When deploying a microservices application, we can use Docker and Kubernetes for different roles. Docker helps by packaging each microservice into its own container, ensuring they all operate consistently across different environments. Kubernetes is used to manage these containers, helping with tasks like scaling, load balancing, and recovery if something goes wrong. Typically, we can use both: Docker for containerization and Kubernetes for orchestration, to effectively manage and scale your microservices.",
  "followUps": ["When is Kubernetes overkill compared with Docker Compose or a managed container service?", "Which Kubernetes object gives each microservice a stable address?"],
  "difficulty": "core", "sources": ["pdf:Step-19-Microservices-L2#Q21"], "origin": "source"},
 {"id": "q-k8s-pod-vs-container", "q": "Why does Kubernetes schedule Pods instead of containers?",
  "a": "A Pod groups containers that must run together: they share one network namespace (one IP, communicate over `localhost`) and can share volumes, and they are always scheduled onto the same node. That enables patterns like a sidecar (log shipper, proxy) or an init container that runs before the app. Most Pods still run one app container.",
  "followUps": ["What is an init container used for?", "If a Pod's node dies, is the same Pod moved to another node?"],
  "difficulty": "core", "origin": A},
 {"id": "q-k8s-deployment-vs-replicaset", "q": "What is the relationship between a Deployment, a ReplicaSet and Pods?",
  "a": "A ReplicaSet keeps N identical Pods running from one Pod template. A Deployment manages ReplicaSets: each change to the Pod template creates a new ReplicaSet, and the Deployment shifts replicas from the old one to the new one (rolling update). Old ReplicaSets are kept at 0 replicas (up to `revisionHistoryLimit`, default 10) so `kubectl rollout undo` can scale one back up. You almost never create ReplicaSets directly.",
  "followUps": ["Does changing `replicas` create a new revision?", "What happens if a rollout never becomes Ready?", "How does the Service route to both old and new Pods mid-rollout?"],
  "difficulty": "intermediate", "origin": A},
 {"id": "q-k8s-service-routing", "q": "How does a Service know which Pods to send traffic to?",
  "a": "By its label selector. The control plane continuously writes the IPs of matching Pods that are **Ready** into EndpointSlices; kube-proxy (iptables/IPVS) or the CNI programs each node so traffic to the Service's virtual IP is load-balanced across those endpoints. Cluster DNS resolves `orders.<ns>.svc.cluster.local` to the ClusterIP. A Pod failing readiness is removed from the endpoints but not restarted.",
  "followUps": ["Your Service has no endpoints — what do you check first?", "What does a headless Service return from DNS?", "ClusterIP vs NodePort vs LoadBalancer?"],
  "difficulty": "intermediate", "origin": A},
 {"id": "q-k8s-zero-downtime-rollout", "q": "How do you make a Deployment rollout zero-downtime for a Spring Boot service?",
  "a": "Use `RollingUpdate` with `maxUnavailable: 0` and `maxSurge: 1` (or more) so capacity never dips; add a readiness probe on `/actuator/health/readiness` so a new Pod gets traffic only after the Spring context is up; enable graceful shutdown (`server.shutdown=graceful`) so terminating Pods finish in-flight requests within `terminationGracePeriodSeconds`; and keep database changes backward compatible across the two running versions.",
  "followUps": ["Why might in-flight requests still fail at Pod termination? (endpoint removal and SIGTERM race — a short preStop sleep helps)", "How do you roll back, and how fast is it?", "When would you pick blue-green or canary instead? (see HLD)"],
  "difficulty": "advanced", "origin": A},
]

doc = {
 "id": "docker-k8s.k8s.core-objects", "subject": "docker-k8s", "slug": "pods-deployments-services",
 "title": "Kubernetes Core: Pod → Deployment → Service",
 "summary": "What each of the three core Kubernetes objects does, how labels tie them together, how a rolling update and rollback really work, and which Service type to use.",
 "difficulty": "intermediate", "estMinutes": {"learn": 20, "revise": 2}, "origin": "mixed",
 "tags": ["kubernetes", "pod", "deployment", "service", "rolling-update", "spring-boot"],
 "sources": [{"id": "pdf:Step-19-Microservices-L2#Q20-Q21", "title": "Step-19 Microservices Level II, Q20–21 (Docker vs Kubernetes)"}],
 "related": ["hld.fundamentals.rolling-deployments", "hld.fundamentals.blue-green-deployments", "hld.fundamentals.canary-releases"],
 "learn": learn, "questions": Q,
 "revise": {
  "mustKnow": [
   "Pod = 1+ containers sharing one IP/network namespace and volumes, scheduled together; ephemeral — replaced, never moved.",
   "Deployment → ReplicaSet → Pods. Each Pod-template change creates a new ReplicaSet; replicas shift old → new.",
   "Rolling update defaults: maxSurge 25%, maxUnavailable 25%; maxUnavailable 0 + maxSurge 1 = surge-first, no capacity dip.",
   "Rollback = `kubectl rollout undo` scales the previous ReplicaSet back up (revisionHistoryLimit default 10). No automatic rollback on failure.",
   "Labels are the glue: Deployment selector = template labels; Service selector = Pod labels.",
   "Service = stable virtual IP + DNS name; routes only to Ready Pods listed in EndpointSlices.",
   "Readiness fail → removed from endpoints; liveness fail → container restarted.",
   "Service types: ClusterIP (internal, default), NodePort (30000–32767), LoadBalancer (cloud LB), ExternalName (CNAME), headless (Pod IPs)."
  ],
  "traps": [
   "Changing only `replicas` does not create a new revision.",
   "Selector mismatch → Service with zero endpoints (timeouts, no error).",
   "Bare Pods aren't recreated when a node dies.",
   "`:latest` tags make rollouts and rollbacks ambiguous.",
   "Kubernetes no longer needs Docker (dockershim removed in 1.24) — it uses containerd/CRI-O; Docker-built images still run."
  ],
  "compare": [
   {"title": "Pod vs Deployment vs Service", "headers": ["", "Pod", "Deployment", "Service"], "rows": [
     ["Job", "Run containers", "Keep N Pods + roll versions", "Stable address + load balancing"],
     ["Identity", "IP changes on replace", "Revisions via ReplicaSets", "Fixed ClusterIP + DNS name"],
     ["Finds others by", "—", "selector.matchLabels", "selector (Ready Pods only)"]]}
  ],
  "complexity": [],
  "codePatterns": [
   {"lang": "yaml", "caption": "Surge-first rolling update", "code": "strategy:\n  type: RollingUpdate\n  rollingUpdate:\n    maxSurge: 1\n    maxUnavailable: 0"},
   {"lang": "bash", "caption": "Ship and roll back", "code": "kubectl set image deploy/orders orders=registry.example.com/orders:1.4.3\nkubectl rollout status deploy/orders\nkubectl rollout undo deploy/orders"}
  ],
  "topQuestions": [
   {"q": "Docker vs Kubernetes?", "a": "Docker creates and runs containers; Kubernetes orchestrates many containers across servers — scaling, load balancing, restarts.", "followUps": ["Does Kubernetes need Docker today?"]},
   {"q": "Deployment vs ReplicaSet?", "a": "ReplicaSet keeps N Pods of one template; Deployment manages ReplicaSets per version for rolling updates and rollback.", "followUps": ["Does scaling create a revision?"]},
   {"q": "How does a Service pick Pods?", "a": "Label selector → Ready Pod IPs in EndpointSlices → kube-proxy load-balances the virtual IP.", "followUps": ["No endpoints — what do you check?"]},
   {"q": "Zero-downtime rollout for Spring Boot?", "a": "maxUnavailable 0 / maxSurge 1, readiness on /actuator/health/readiness, graceful shutdown, backward-compatible DB changes.", "followUps": ["Why add a preStop sleep?"]}
  ],
  "memoryCue": "Pod = the worker, Deployment = the manager who hires replacements, Service = the reception desk number that never changes. Labels are the name badges.",
  "sheet": [
   "Deployment → ReplicaSet (per version) → Pods; rollout undo = scale old ReplicaSet back up.",
   "Service routes by label selector to Ready Pods only; selector mismatch = zero endpoints.",
   "Zero-downtime: maxUnavailable 0, maxSurge 1, readiness probe, graceful shutdown.",
   "Readiness fail → out of rotation; liveness fail → restart."
  ]
 }
}
json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=2)
print("blocks", len(learn), "questions", len(Q))
