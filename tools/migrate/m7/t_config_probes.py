from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('docker-k8s', 'k8s', 'configmaps-secrets-probes', 'ConfigMaps, Secrets & Probes (Spring Boot Actuator)',
  'Externalising Spring Boot config with ConfigMaps, handling Secrets safely (they are only base64), and wiring startup / liveness / readiness probes to Actuator health groups — plus graceful shutdown and config roll-outs.',
  'Kubernetes', 5, ['kubernetes', 'configmap', 'secret', 'probes', 'actuator', 'spring-boot'],
  [src('site:hld/fundamentals/secrets-management.html', 'HLD Fundamentals · Secrets Management (§06 delivery patterns)', HLD + 'secrets-management.html'),
   src('pdf:Step-8-Boot-L1#Q30', 'Step-8 Spring Boot L1, Q30–31 Spring Boot Actuator'),
   src('pdf:Step-11-Boot-L4#Q58', 'Step-11 Spring Boot L4, Q59–62 Actuator endpoints & monitoring'),
   src('pdf:Step-22-Maven-Git-Gradle-Deploy#Q71', 'Step-22 Deploy, Q13 health checks; Q14 config per environment; Q9 securing sensitive info')],
  ['docker-k8s.k8s.core-objects', 'docker-k8s.k8s.statefulsets-ingress-troubleshooting'], 'intermediate', 22)

T['learn'] = [
 H('Overview', 'overview'),
 M('''Twelve-factor rule: **the same image runs in every environment; only configuration changes.** Kubernetes gives two objects for that — **ConfigMap** (non-sensitive settings) and **Secret** (credentials, keys, certificates) — and three **probes** that tell the kubelet whether the container has started, is alive, and is ready for traffic. Spring Boot Actuator exposes exactly the health endpoints those probes need.'''),
 H('ConfigMaps', 'configmaps'),
 C('yaml', '''apiVersion: v1
kind: ConfigMap
metadata:
  name: orders-config
data:
  SPRING_PROFILES_ACTIVE: prod                 # consumed as an env var
  application.yaml: |                          # consumed as a mounted file
    orders:
      max-items-per-order: 50
    spring:
      kafka:
        bootstrap-servers: kafka.messaging.svc:9092''', 'Key/value entries and a whole application.yaml'),
 TB(['Consume as', 'How', 'Updates when the ConfigMap changes?'],
    [['Environment variables', '`env.valueFrom.configMapKeyRef` or `envFrom.configMapRef`', '**No** — env is fixed at container start; restart needed'],
     ['Files in a volume', '`volumes.configMap` + `volumeMounts` (e.g. `/config`)', '**Yes, eventually** (kubelet sync, typically < ~1–2 min) — except `subPath` mounts; the app must re-read'],
     ['Command-line args', '`args: ["--server.port=$(PORT)"]` from env', 'No']]),
 M('''**Spring Boot picks up mounted config automatically** if you mount `application.yaml` into `/config` relative to the working dir (e.g. `/app/config/`) — Boot searches `./config/` — or point at it: `SPRING_CONFIG_ADDITIONAL_LOCATION=/etc/orders/`. A directory of key-per-file entries (typical for Secrets) is read with `spring.config.import=optional:configtree:/etc/secrets/`. **Spring Cloud Kubernetes** can read ConfigMaps via the API and refresh beans at runtime, but most teams simply **roll the Deployment** on config change.'''),
 CO('tip', 'Rolling out a config change', 'Changing a ConfigMap doesn\'t restart Pods. Either `kubectl rollout restart deploy/orders`, or (Helm/Kustomize) put a **hash of the config in a Pod-template annotation** (`checksum/config: <sha256>`) so every config change is a new revision — rolled out and rollback-able like code. Mark stable ConfigMaps/Secrets `immutable: true` to protect them and reduce API-server load.'),
 H('Secrets', 'secrets'),
 C('yaml', '''apiVersion: v1
kind: Secret
metadata:
  name: orders-db
type: Opaque
stringData:                                    # plain text in; stored base64-encoded
  username: orders
  password: change-me                          # never commit real values: use External Secrets / Sealed Secrets
---
# types you will meet: Opaque, kubernetes.io/tls (tls.crt/tls.key for Ingress),
# kubernetes.io/dockerconfigjson (imagePullSecrets for a private registry)''', 'A Secret'),
 CO('warn', 'base64 is not encryption', '''A Secret is **base64-encoded, not encrypted**: anyone who can `get secrets` in the namespace, or read etcd, can read it. Harden it:
- **Encryption at rest** for etcd (`EncryptionConfiguration`, ideally a cloud **KMS** provider; managed clusters offer it).
- **RBAC**: few subjects may `get/list` Secrets; `list` on Secrets reveals all values.
- Keep values out of git: **External Secrets Operator** / **Secrets Store CSI driver** (Vault, AWS Secrets Manager, GCP/Azure) or **Sealed Secrets** (encrypted in git, decrypted in-cluster).
- Prefer **mounted files** over env vars (env leaks into crash dumps, `/proc`, child processes, accidental logging) and rotate credentials.'''),
 H('Probes', 'probes'),
 TB(['Probe', 'Question it answers', 'On failure', 'Typical Spring Boot target'],
    [['**startupProbe**', 'Has the app finished starting?', 'Container restarted after `failureThreshold × periodSeconds`; liveness/readiness are **paused until it succeeds**', '`/actuator/health/liveness` with a generous budget'],
     ['**livenessProbe**', 'Is the process healthy, or stuck beyond self-recovery (deadlock, broken state)?', 'kubelet **restarts the container**', '`/actuator/health/liveness` — internal state only'],
     ['**readinessProbe**', 'Can it serve traffic **right now**?', 'Pod removed from Service endpoints (**no restart**); re-added when it passes', '`/actuator/health/readiness` — may include critical dependencies']]),
 M('''Mechanisms: `httpGet` (2xx/3xx = success), `tcpSocket`, `exec` (exit code 0), `grpc`. Knobs and defaults: `initialDelaySeconds` (0), `periodSeconds` (10), `timeoutSeconds` (1), `failureThreshold` (3), `successThreshold` (1). With a startupProbe you rarely need `initialDelaySeconds`.'''),
 H('Wiring it together for Spring Boot', 'spring-boot-wiring'),
 C('yaml', '''# application.yaml (probes are auto-enabled when Boot detects Kubernetes; this makes it explicit)
management:
  endpoint:
    health:
      probes:
        enabled: true                     # /actuator/health/liveness and /readiness
      group:
        readiness:
          include: readinessState, db     # readiness may check critical deps
  endpoints:
    web:
      exposure:
        include: health, info, prometheus
server:
  shutdown: graceful                      # default since Boot 3.4
spring:
  lifecycle:
    timeout-per-shutdown-phase: 20s''', 'Actuator health groups'),
 C('yaml', '''    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: orders
          image: registry.example.com/orders:1.4.3
          envFrom:
            - configMapRef: { name: orders-config }
          env:
            - name: SPRING_CONFIG_IMPORT
              value: "optional:configtree:/etc/secrets/"
          volumeMounts:
            - { name: db-secret, mountPath: /etc/secrets/spring/datasource, readOnly: true }   # files username, password -> spring.datasource.username/password
          startupProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            periodSeconds: 5
            failureThreshold: 24          # up to 120 s to start
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            periodSeconds: 10
            failureThreshold: 3
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
            periodSeconds: 5
            failureThreshold: 3
          lifecycle:
            preStop:
              sleep: { seconds: 5 }       # let endpoint removal propagate before shutdown (K8s 1.30+; else exec sleep)
      volumes:
        - name: db-secret
          secret: { secretName: orders-db }''', 'Deployment Pod template: config, secret files, three probes, graceful stop'),
 CO('mistake', 'Probe anti-patterns', '''- **Checking the database in liveness**: DB blips → every Pod restarts at once → outage gets worse. Liveness = "is *this process* broken?" only.
- Same aggressive settings for liveness and readiness; liveness should be the more tolerant one.
- No startupProbe for a slow-starting app → liveness kills it during startup → **CrashLoopBackOff**.
- `timeoutSeconds: 1` with a heavy health endpoint during GC pauses → spurious failures.
- Probing a separate management port: it can stay up while the main connector is broken — Boot's docs recommend care; probe the main port or make sure both share fate.'''),
 ST([('SIGTERM arrives', 'Kubernetes removes the Pod from EndpointSlices *in parallel* with sending SIGTERM (after `preStop`).'),
     ('preStop sleep (a few seconds)', 'Gives kube-proxy / Ingress time to stop routing new requests to the Pod.'),
     ('Boot graceful shutdown', 'Readiness flips to `REFUSING_TRAFFIC`, Tomcat stops accepting, in-flight requests finish within `timeout-per-shutdown-phase`.'),
     ('Grace period ends', 'Anything still running gets SIGKILL after `terminationGracePeriodSeconds` (default 30 s) — keep it > preStop + shutdown timeout.')], 'Zero-downtime termination'),
 CO('interview', 'Interview insight', 'The killer line: *"Liveness asks whether restarting would help; readiness asks whether to send traffic. So liveness checks only the JVM\'s own state and never the database; readiness can include the database, and a startup probe protects slow Spring context start-up."* Then mention Secrets are only base64 and how you\'d source them from Vault/External Secrets.'),
 SEE('**HLD Fundamentals — [Secrets Management](' + HLD + 'secrets-management.html)** (delivery patterns); **Step-8 Boot L1 Q30–31** and **Step-11 Boot L4 Q59–62** (Actuator); **Step-22 Deploy Q9, Q13, Q14** (secrets, health checks, per-environment config) in Interview Q&A; probes in context in **Pods, Deployments & Services**.'),
]

T['questions'] = [
 Q('q-cm-vs-secret', 'ConfigMap vs Secret — what is the difference?',
   'Both hold key/value configuration that Pods consume as **env vars or mounted files**. A **ConfigMap** is for non-sensitive settings (profiles, URLs, feature flags, a whole application.yaml). A **Secret** is for sensitive data (passwords, tokens, TLS keys); it has dedicated types (Opaque, tls, dockerconfigjson), can be **encrypted at rest** and restricted separately with RBAC, and is kept in tmpfs on the node — but by default it is only **base64-encoded**.',
   ['env vars or mounted files', 'ConfigMap', 'Secret', 'encrypted at rest', 'base64-encoded'], 'Same shape; Secret = sensitive + extra protection', 'compare',
   ['What is the size limit of a ConfigMap?']),
 Q('q-secret-security', 'Are Kubernetes Secrets secure? How would you harden them?',
   'Not by default: they are **base64, not encrypted**, so anyone with `get/list` on Secrets or access to etcd can read them. Harden with **encryption at rest** using a **KMS** provider, tight **RBAC** (remember `list` reveals values), mounting as **files** rather than env vars, rotation, and keeping them out of git via **External Secrets Operator**, the Secrets Store CSI driver (Vault, AWS Secrets Manager) or **Sealed Secrets**.',
   ['base64, not encrypted', 'encryption at rest', 'KMS', 'RBAC', 'files', 'External Secrets Operator', 'Sealed Secrets'], 'base64 ≠ encryption → KMS, RBAC, external store', 'warn',
   ['How does Vault Agent injection differ from the CSI driver?'], 'intermediate'),
 Q('q-env-vs-file', 'Env vars or mounted files for configuration — what changes when the ConfigMap is updated?',
   '**Env vars** are resolved once at **container start**; updating the ConfigMap has no effect until the Pod restarts. **Mounted volumes** are updated in place by the kubelet after a short delay (not for `subPath` mounts), but the application must re-read the file. Because neither gives a controlled roll-out, teams usually trigger a **rolling restart** (or a config-hash annotation) so the change is versioned and rollback-able.',
   ['Env vars', 'container start', 'Mounted volumes', 'subPath', 'rolling restart'], 'Env frozen at start; files refresh; prefer rollout', 'compare',
   [], 'intermediate'),
 Q('q-boot-configmap', 'How does a Spring Boot app read configuration from ConfigMaps and Secrets?',
   'Options: map keys to **environment variables** (`envFrom`), which Boot binds with **relaxed binding** (`SPRING_DATASOURCE_URL` → `spring.datasource.url`); mount an **application.yaml** into a `config/` directory Boot already searches or set `SPRING_CONFIG_ADDITIONAL_LOCATION`; or mount a Secret as files and import them with **`spring.config.import=optional:configtree:/etc/secrets/`**, where each file name becomes a property. Spring Cloud Kubernetes can also read ConfigMaps from the API and refresh beans.',
   ['environment variables', 'relaxed binding', 'application.yaml', 'spring.config.import=optional:configtree:/etc/secrets/'], 'env · mounted yaml · configtree', 'list',
   ['Which source wins if a property is set in two places?'], 'intermediate'),
 Q('q-probe-types', 'Explain startup, liveness and readiness probes.',
   'A **startup probe** checks whether the app has finished starting; until it succeeds the other probes are disabled, and if it never succeeds within failureThreshold × periodSeconds the container is restarted. A **liveness probe** checks whether the process is still healthy — on failure the kubelet **restarts the container**. A **readiness probe** checks whether the Pod can serve traffic now — on failure the Pod is **removed from Service endpoints** but not restarted.',
   ['startup probe', 'liveness probe', 'restarts the container', 'readiness probe', 'removed from Service endpoints'], 'Started? · Alive (restart)? · Ready (route)?', 'list',
   ['What mechanisms can a probe use?']),
 Q('q-liveness-db', 'Should a liveness probe check the database?',
   'No. If the DB has a hiccup, every Pod\'s liveness fails together and the kubelet **restarts all of them** — a **cascading failure** that turns a dependency blip into a full outage, and restarts don\'t fix the DB anyway. Liveness should reflect only the **process\'s own state** (Spring\'s `LivenessState`). Put critical dependencies in **readiness** (if at all), so Pods just stop receiving traffic until the dependency recovers.',
   ['restarts all of them', 'cascading failure', "process's own state", 'readiness'], 'Liveness: would a restart help?', 'warn',
   ['Should readiness include the DB?'], 'intermediate'),
 Q('q-startup-probe', 'When do you need a startup probe?',
   'When start-up time is long or variable — a big Spring context, Flyway migrations, cache warm-up. Without it you must give liveness a large `initialDelaySeconds` (slowing failure detection forever) or liveness kills the container mid-start → **CrashLoopBackOff**. A startup probe with e.g. `periodSeconds: 5, failureThreshold: 24` allows **up to 120 s** to start, then hands over to a fast liveness probe.',
   ['CrashLoopBackOff', 'up to 120 s'], 'Slow start → startup probe budget', 'number',
   [], 'intermediate'),
 Q('q-actuator-probes', 'How does Spring Boot Actuator support Kubernetes probes?',
   'Actuator exposes **`/actuator/health/liveness`** and **`/actuator/health/readiness`**, backed by the `ApplicationAvailability` states **LivenessState** (CORRECT/BROKEN) and **ReadinessState** (ACCEPTING/REFUSING_TRAFFIC). They are auto-enabled when Boot detects Kubernetes (or `management.endpoint.health.probes.enabled=true`). You can add indicators via **health groups** (`management.endpoint.health.group.readiness.include=readinessState,db`), and on graceful shutdown readiness switches to REFUSING_TRAFFIC.',
   ['/actuator/health/liveness', '/actuator/health/readiness', 'LivenessState', 'ReadinessState', 'health groups'], 'Two endpoints, two availability states, groups', 'list',
   ['How can the app mark itself unready programmatically?'], 'intermediate'),
 Q('q-graceful-k8s', 'How do you avoid dropped requests when a Pod is terminated?',
   'Termination removes the Pod from endpoints **in parallel** with sending SIGTERM, so add a short **preStop sleep** (a few seconds) to let kube-proxy/Ingress stop routing; enable **graceful shutdown** (`server.shutdown=graceful`, default since Boot 3.4) with `spring.lifecycle.timeout-per-shutdown-phase` so in-flight requests finish; and keep `terminationGracePeriodSeconds` larger than preStop + shutdown timeout, otherwise the container is **SIGKILLed**. Use exec-form ENTRYPOINT so the JVM gets SIGTERM.',
   ['in parallel', 'preStop sleep', 'graceful shutdown', 'terminationGracePeriodSeconds', 'SIGKILLed'], 'preStop sleep → graceful drain → within grace period', 'flow',
   [], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'Same image everywhere; config via ConfigMap (non-sensitive) and Secret (sensitive).',
  'Consume as env (fixed at start) or files (refresh eventually, not subPath); roll the Deployment on change (config-hash annotation).',
  'Boot: envFrom + relaxed binding, mounted application.yaml in ./config, spring.config.import=configtree: for secret files.',
  'Secrets are base64, not encrypted: etcd encryption (KMS), RBAC, files over env, External Secrets / Sealed Secrets.',
  'startupProbe: gates the others; budget = failureThreshold × periodSeconds.',
  'livenessProbe fail → restart; readinessProbe fail → out of endpoints, no restart.',
  'Defaults: period 10 s, timeout 1 s, failureThreshold 3.',
  'Actuator: /actuator/health/liveness & /readiness; health groups; readiness REFUSING_TRAFFIC on shutdown.',
  'Never check the DB in liveness.',
  'Termination: preStop sleep → graceful shutdown → finish before terminationGracePeriodSeconds (30 s).',
 ],
 'traps': ['Env vars don\'t update on ConfigMap change.', 'list on Secrets reveals values.', 'No startup probe → liveness kills slow starters → CrashLoopBackOff.'],
 'compare': [{'title': 'Probes', 'headers': ['Probe', 'Fail →', 'Check'],
   'rows': [['startup', 'restart (after budget)', 'started?'], ['liveness', 'restart container', 'own state only'], ['readiness', 'remove from endpoints', 'can serve now (deps OK)']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'yaml', 'caption': 'Actuator probes', 'code': 'livenessProbe:\n  httpGet: { path: /actuator/health/liveness, port: 8080 }\nreadinessProbe:\n  httpGet: { path: /actuator/health/readiness, port: 8080 }'}],
 'topQuestions': [
  {'q': 'Liveness vs readiness?', 'a': 'Liveness fail = restart; readiness fail = stop routing traffic.', 'followUps': ['DB in liveness?']},
  {'q': 'Are Secrets encrypted?', 'a': 'No, base64; enable KMS encryption at rest + RBAC + external store.', 'followUps': []}],
 'memoryCue': 'Restaurant: startup = "is the kitchen set up yet?", liveness = "is the chef conscious?" (if not, replace him), readiness = "can we seat guests right now?" (if not, just stop seating). The recipe book is the ConfigMap; the safe combination is the Secret — and the safe is only taped shut (base64).',
 'sheet': [
  'Liveness → restart; readiness → endpoints; startup → gates both.',
  'Never put the DB in liveness.',
  'Secrets = base64; use KMS encryption, RBAC, External Secrets.',
  'Config change → rollout (env vars don\'t refresh).',
 ],
}

build(T, [
 ('site:hld/fundamentals/secrets-management.html', 'secrets kinds, leaks, managers, delivery patterns', 'see-also note'),
 ('pdf:Step-8-Boot-L1#Q30', 'What is Actuator / enabling it', 'see-also note'),
 ('pdf:Step-11-Boot-L4#Q58', 'Actuator endpoints, customising, monitoring', 'see-also note'),
 ('pdf:Step-22-Maven-Git-Gradle-Deploy#Q67/Q71/Q72', 'secure sensitive info, health checks, per-env config', 'see-also note'),
 ('docker-k8s/pods-deployments-services', 'readiness callout + Actuator probes in Deployment YAML', 'kept deeper probe material here; pods topic linked, no repeated text'),
])
