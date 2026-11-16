from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('docker-k8s', 'k8s', 'k8s-architecture', 'Kubernetes Architecture: Control Plane & Nodes',
  'What each control-plane and node component does, the declarative reconcile loop, the exact path from `kubectl apply` to a running Pod, etcd quorum and HA, the networking model, and what breaks when the control plane is down.',
  'Kubernetes', 3, ['kubernetes', 'architecture', 'control-plane', 'etcd', 'scheduler', 'kubelet'],
  [src('site:hld/fundamentals/service-discovery.html#10-service-discovery-in-kubernetes', 'HLD Fundamentals · Service Discovery — §10 Service discovery in Kubernetes', HLD + 'service-discovery.html'),
   src('pdf:Step-19-Microservices-L2#Q20', 'Step-19 Microservices L2, Q20 Docker vs Kubernetes'),
   src('pdf:Step-19-Microservices-L2#Q32', 'Step-19 Microservices L2, Q32 Load balancer with Kubernetes or cloud')],
  ['docker-k8s.k8s.core-objects', 'docker-k8s.k8s.scaling-resources-hpa'], 'intermediate', 20)

T['learn'] = [
 H('Overview', 'overview'),
 M('''A Kubernetes cluster = a **control plane** (the brain: stores desired state and makes decisions) + **worker nodes** (the muscle: run your Pods). Everything is **declarative**: you submit desired state (a Deployment with 3 replicas) to the API server; independent **controllers** continuously compare *desired* with *actual* state and act to close the gap — the **reconciliation loop**. Components never call each other directly; they **watch** the API server.'''),
 I('K8sLayers', 'Open the "Cluster anatomy" tab and click each component — API server, etcd, scheduler, controller manager, kubelet, kube-proxy, container runtime — to see its job and what it talks to.'),
 H('Control-plane components', 'control-plane'),
 TB(['Component', 'Job', 'Remember'],
    [['**kube-apiserver**', 'The front door: REST API for everything (kubectl, controllers, kubelets). Authenticates, authorises (RBAC), runs **admission** (mutating/validating webhooks), validates, persists to etcd, serves **watches**.', 'The **only** component that talks to etcd. Stateless → scale horizontally.'],
     ['**etcd**', 'Consistent, distributed key-value store holding all cluster state (objects, Secrets).', 'Raft consensus; needs a **quorum** (⌊n/2⌋+1) → run 3 or 5. **Back it up.**'],
     ['**kube-scheduler**', 'Watches Pods with no `nodeName`; **filters** feasible nodes (resources requested, taints/tolerations, node selectors/affinity, ports, volumes) then **scores** them (spreading, affinity, image locality) and **binds** the Pod.', 'Decides *where*; does not start anything.'],
     ['**kube-controller-manager**', 'Runs the built-in controllers: Deployment, ReplicaSet, StatefulSet, DaemonSet, Job/CronJob, Node (detects dead nodes), EndpointSlice, ServiceAccount, namespace, garbage collector…', 'Each is a reconcile loop: observe → diff → act.'],
     ['cloud-controller-manager', 'Cloud-specific loops: provision LoadBalancers for `type: LoadBalancer` Services, node lifecycle, routes.', 'Only on cloud / managed clusters.']]),
 H('Node components', 'node'),
 TB(['Component', 'Job'],
    [['**kubelet**', 'Agent on every node. Watches for Pods bound to its node, asks the runtime to start containers, mounts volumes, runs **liveness/readiness/startup probes**, restarts failed containers, reports Pod and node status back to the API server.'],
     ['**Container runtime**', 'Pulls images and runs containers via the **CRI** — **containerd** or **CRI-O**. Docker Engine is no longer used directly (dockershim removed in 1.24); Docker-built images run unchanged (OCI).'],
     ['**kube-proxy**', 'Programs each node (iptables / IPVS / nftables) so traffic to a Service\'s ClusterIP is load-balanced to ready Pod IPs from EndpointSlices. Some CNIs (Cilium eBPF) replace it.'],
     ['**CNI plugin**', 'Gives each Pod an IP and connects Pods across nodes (Calico, Cilium, Flannel, AWS VPC CNI).'],
     ['Add-ons', '**CoreDNS** (Service DNS names), metrics-server (for `kubectl top` and HPA), Ingress controller, CSI storage drivers.']]),
 H('From kubectl apply to a running Pod', 'apply-flow'),
 ST([('kubectl → API server', '`kubectl apply -f deploy.yaml` sends the object; the API server authenticates, authorises (RBAC), runs admission (defaults, policies), validates and **writes it to etcd**.'),
     ('Deployment controller', 'Watches Deployments, sees a new one → creates a **ReplicaSet**.'),
     ('ReplicaSet controller', 'Sees 0 of 3 Pods → creates **3 Pod objects** (no node yet).'),
     ('Scheduler', 'Sees unscheduled Pods → filter + score → **binds** each Pod to a node (sets `spec.nodeName`).'),
     ('kubelet on that node', 'Sees a Pod bound to it → CNI sets up the Pod network, CRI pulls the image and starts containers, volumes are mounted.'),
     ('Probes and status', 'kubelet runs startup/readiness probes and reports status; when **Ready**, the EndpointSlice controller adds the Pod IP to the Service, kube-proxy updates node rules → traffic flows.')]),
 C('bash', '''kubectl get nodes -o wide                       # nodes, versions, runtime, IPs
kubectl get pods -n kube-system                 # coredns, kube-proxy, CNI, (control plane on self-managed clusters)
kubectl get --raw='/readyz?verbose'             # API server health checks
kubectl describe node <node>                    # capacity, allocatable, conditions, taints, pods + requests
kubectl get events -A --sort-by=.lastTimestamp  # what the controllers and scheduler just did
kubectl api-resources                           # every object type the API server serves''', 'Inspecting the cluster'),
 H('Networking model in four rules', 'networking-model'),
 M('''1. Every Pod gets its **own IP**; containers in a Pod share it (`localhost`).
2. Pods can reach all other Pods **without NAT**, across nodes (the CNI's job).
3. A **Service** gives a stable virtual IP + DNS name (`orders.shop.svc.cluster.local`) in front of changing Pod IPs (kube-proxy's job).
4. Traffic from outside enters via **NodePort / LoadBalancer Services** or an **Ingress / Gateway** controller. **NetworkPolicies** restrict who may talk to whom (default: everything allowed).'''),
 H('High availability and failure modes', 'ha'),
 CMP([('Control plane HA', '3 (or 5) control-plane nodes behind a load balancer; API servers are active-active; scheduler and controller-manager run **leader election** (one active); etcd 3 members tolerate 1 failure, 5 tolerate 2. Managed services (EKS, GKE, AKS) run all this for you.'),
      ('Control plane down', 'Running Pods **keep running** and Services keep routing (kubelet and kube-proxy work from their last state). But **no changes**: no deploys, no scheduling, no scaling, no replacement of Pods lost with a dead node.'),
      ('Worker node dies', 'Node controller marks it `NotReady`; after the eviction timeout (~5 min by default via `not-ready` tolerations) its Pods are deleted and the ReplicaSet creates replacements elsewhere. StatefulSet Pods wait until the old Pod is confirmed gone.')]),
 CO('mistake', 'Common mistakes', '''- Saying the scheduler *starts* Pods — it only picks the node; the kubelet starts them.
- Thinking components call each other — they all watch the API server; only the API server talks to etcd.
- Running 2 or 4 etcd members — no extra fault tolerance over 1 or 3, because quorum = majority.
- "Kubernetes needs Docker" — it needs a CRI runtime (containerd / CRI-O).
- No etcd backup on self-managed clusters — losing etcd = losing the cluster's state.'''),
 CO('interview', 'Interview insight', 'Tell the **apply → etcd → controllers → scheduler → kubelet → Ready → endpoints** story in 30 seconds and you\'ve answered most architecture questions. Add one operational detail: *"All components are level-triggered reconcile loops watching the API server, so the system self-heals — delete a Pod and the ReplicaSet controller just notices 2 ≠ 3 and creates another."*'),
 SEE('**HLD Fundamentals — [Service Discovery §10 in Kubernetes](' + HLD + 'service-discovery.html)**; **Step-19 Microservices L2 Q20 (Docker vs Kubernetes) and Q32 (load balancer with Kubernetes)** in Interview Q&A; the next topic **Pods, Deployments & Services**.'),
]

T['questions'] = [
 Q('q-cp-components', 'What are the components of the Kubernetes control plane?',
   '**kube-apiserver** — the REST front door; authn/authz/admission, validation, and the only component that reads/writes **etcd**. **etcd** — the consistent key-value store of all cluster state. **kube-scheduler** — assigns unscheduled Pods to nodes. **kube-controller-manager** — runs the reconcile loops (Deployment, ReplicaSet, Node, Job, EndpointSlice…). Optionally **cloud-controller-manager** for cloud load balancers and nodes.',
   ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager', 'cloud-controller-manager'], 'API · etcd · scheduler · controllers (+ cloud)', 'list',
   ['Which of these are stateless?']),
 Q('q-node-components', 'What runs on a worker node?',
   'The **kubelet** (node agent: starts Pods via the runtime, runs probes, restarts containers, reports status), a **container runtime** through the CRI (**containerd** or CRI-O), **kube-proxy** (programs iptables/IPVS so Service IPs reach ready Pods) and the **CNI plugin** that wires Pod networking. Add-ons such as CoreDNS run as Pods.',
   ['kubelet', 'container runtime', 'containerd', 'kube-proxy', 'CNI plugin'], 'kubelet · runtime · kube-proxy · CNI', 'list',
   []),
 Q('q-apply-flow', 'What happens, step by step, when you run kubectl apply for a Deployment?',
   'The **API server** authenticates, authorises, runs admission and validation and **stores the object in etcd**. The **Deployment controller** creates a ReplicaSet; the **ReplicaSet controller** creates Pod objects; the **scheduler** filters and scores nodes and **binds** each Pod; the **kubelet** on the chosen node sets up networking (CNI), pulls the image and starts containers (CRI); when the readiness probe passes, the Pod is added to the Service\'s **EndpointSlice** and kube-proxy routes traffic to it.',
   ['API server', 'stores the object in etcd', 'Deployment controller', 'ReplicaSet controller', 'scheduler', 'binds', 'kubelet', 'EndpointSlice'], 'API→etcd→Deploy→RS→sched→kubelet→Ready', 'flow',
   ['Where would a failed image pull show up?'], 'intermediate'),
 Q('q-etcd', 'What is etcd, and why do you run 3 or 5 members?',
   'etcd is a distributed, strongly consistent **key-value store** that holds all Kubernetes objects; it replicates with the **Raft** consensus algorithm. Writes need a **quorum** — a majority, ⌊n/2⌋ + 1 — so 3 members tolerate 1 failure and 5 tolerate 2; an even count adds no fault tolerance (4 still tolerates only 1). Losing quorum makes the cluster read-only for changes, so take regular **snapshots/backups**.',
   ['key-value store', 'Raft', 'quorum', '3 members tolerate 1 failure and 5 tolerate 2', 'snapshots/backups'], 'Majority quorum → odd sizes 3 / 5', 'number',
   ['What happens if etcd loses quorum?'], 'intermediate'),
 Q('q-scheduler', 'How does the scheduler decide where a Pod runs?',
   'Two phases. **Filtering** removes nodes that can\'t run the Pod: not enough allocatable CPU/memory for its **requests**, **taints** it doesn\'t tolerate, unmatched **nodeSelector/affinity**, port or volume conflicts. **Scoring** ranks the remaining nodes (spread replicas, preferred affinity, balanced resource use, image already present) and the scheduler **binds** the Pod to the best one. It uses **requests, not actual usage** — a node can be busy yet still accept Pods.',
   ['Filtering', 'requests', 'taints', 'Scoring', 'binds', 'requests, not actual usage'], 'Filter → score → bind (by requests)', 'flow',
   ['Taints/tolerations vs node affinity?', 'What does Pending with "Insufficient cpu" mean?'], 'intermediate'),
 Q('q-reconcile', 'What does "declarative" and the reconciliation loop mean in Kubernetes?',
   'You declare the **desired state** (e.g. replicas: 3, image v2) instead of issuing commands. Each **controller** watches its objects, compares **desired vs actual** state and takes actions to converge — create a Pod, delete one, update an endpoint — then repeats. Because it is **level-triggered** (based on current state, not on missed events), the system **self-heals**: delete a Pod and the ReplicaSet controller simply creates another.',
   ['desired state', 'controller', 'desired vs actual', 'level-triggered', 'self-heals'], 'Observe → diff → act → repeat', 'flow',
   ['What is an Operator?']),
 Q('q-cp-down', 'What happens to running applications if the control plane goes down?',
   'Existing Pods **keep running** and Services keep routing, because kubelets and kube-proxy act on the state they already have. What stops is everything that needs the API: **no deployments or config changes, no scheduling, no autoscaling**, and Pods lost on a failed node are **not replaced**. That is why production control planes run 3+ replicas (or are managed by the cloud provider).',
   ['keep running', 'no deployments or config changes, no scheduling, no autoscaling', 'not replaced'], 'Data plane runs on; nothing can change', 'warn',
   [], 'intermediate'),
 Q('q-runtime', 'Does Kubernetes use Docker? What is the CRI?',
   'Not directly any more. The kubelet talks to a runtime through the **Container Runtime Interface (CRI)** — typically **containerd** or **CRI-O**. The Docker-specific shim (**dockershim**) was removed in **Kubernetes 1.24**. Images built with Docker are standard **OCI images**, so they run unchanged; Docker remains a build and local-dev tool.',
   ['Container Runtime Interface (CRI)', 'containerd', 'dockershim', 'Kubernetes 1.24', 'OCI images'], 'kubelet → CRI → containerd; Docker images still run', 'compare',
   []),
 Q('q-k8s-networking', 'Explain the Kubernetes networking model.',
   'Every **Pod gets its own IP**, shared by its containers; **all Pods can reach each other without NAT**, across nodes — implemented by the **CNI plugin**. **Services** add a stable virtual IP and DNS name in front of changing Pods, implemented by **kube-proxy** (or eBPF) on every node, with **CoreDNS** resolving names. External traffic enters via NodePort/LoadBalancer Services or an Ingress/Gateway controller; **NetworkPolicies** restrict traffic (default allow-all).',
   ['Pod gets its own IP', 'all Pods can reach each other without NAT', 'CNI plugin', 'kube-proxy', 'CoreDNS', 'NetworkPolicies'], 'Pod IP · flat network · Service VIP · DNS', 'list',
   ['How would you isolate the payments namespace?'], 'intermediate'),
]

T['revise'] = {
 'mustKnow': [
  'Control plane: kube-apiserver (only one touching etcd), etcd, kube-scheduler, kube-controller-manager (+ cloud-controller-manager).',
  'Node: kubelet (start Pods, probes, status), runtime via CRI (containerd/CRI-O), kube-proxy (Service rules), CNI (Pod network).',
  'Declarative: controllers watch the API server and reconcile desired vs actual (level-triggered → self-healing).',
  'apply → API server → etcd → Deployment ctrl → ReplicaSet ctrl → scheduler binds → kubelet runs → Ready → EndpointSlice.',
  'Scheduler: filter (requests, taints, affinity) → score → bind; uses requests, not usage.',
  'etcd: Raft, quorum = majority; 3 tolerate 1, 5 tolerate 2; back it up.',
  'Networking: Pod IP each, no NAT between Pods, Service VIP + CoreDNS, Ingress/LB for external, NetworkPolicy to restrict.',
  'Control plane down: workloads keep running; no changes, scheduling or self-healing.',
  'dockershim removed in 1.24; Docker-built OCI images still run.',
 ],
 'traps': ['Scheduler doesn\'t start containers.', 'Even etcd sizes add no tolerance.', 'Default NetworkPolicy = allow all.'],
 'compare': [{'title': 'Who does what', 'headers': ['Component', 'Decides / does'],
   'rows': [['API server', 'Front door, validation, etcd'], ['Scheduler', 'Which node'], ['Controllers', 'How many / which objects'], ['kubelet', 'Runs containers on its node'], ['kube-proxy', 'Service IP → Pod IPs']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'bash', 'caption': 'Cluster health', 'code': "kubectl get nodes -o wide\nkubectl get --raw='/readyz?verbose'\nkubectl get events -A --sort-by=.lastTimestamp"}],
 'topQuestions': [
  {'q': 'kubectl apply → running Pod?', 'a': 'API server/etcd → Deployment → ReplicaSet → scheduler binds → kubelet starts → Ready → endpoints.', 'followUps': []},
  {'q': 'Why 3 etcd members?', 'a': 'Majority quorum: 3 tolerate 1 failure; even sizes add nothing.', 'followUps': []}],
 'memoryCue': 'An airport: the API server is the control tower (all radio goes through it), etcd the flight log, the scheduler assigns gates, controllers are ground staff fixing anything that differs from the plan, kubelets are the gate crews, kube-proxy the signposts to the gates.',
 'sheet': [
  'Only the API server talks to etcd; everyone else watches the API server.',
  'Scheduler picks the node (filter → score), kubelet runs the Pod.',
  'etcd quorum = majority → 3 or 5 members.',
  'Control plane down: apps run, nothing changes.',
 ],
}

build(T, [
 ('site:hld/fundamentals/service-discovery.html', '§10 service discovery in Kubernetes', 'see-also note'),
 ('site:hld/fundamentals/sidecar-pattern.html', '§03 same pod, same network namespace', 'not linked — covered in pods topic'),
 ('pdf:Step-19-Microservices-L2#Q20', 'Docker vs Kubernetes', 'see-also note (also linked from pods topic)'),
 ('pdf:Step-19-Microservices-L2#Q32', 'load balancer with Kubernetes', 'see-also note'),
 ('docker-k8s/pods-deployments-services', 'Pod/Deployment/Service, rolling update', 'linked as next topic; no duplication'),
])
