from lib import *
T = base('docker-k8s', 'docker', 'docker-compose', 'Docker Compose, Networking & Volumes',
  'Running a Spring Boot service with Postgres and Redis locally via Compose: service-name DNS, network drivers, port publishing, named volumes vs bind mounts, health-gated startup, and Boot\'s Compose/Testcontainers support.',
  'Docker', 2, ['docker', 'docker-compose', 'networking', 'volumes', 'spring-boot', 'testcontainers'],
  [src('pdf:Tixolve-QA#p10-q-what-runs-in-your-docker-compose', 'Tixolve Interview Prep — Q: What runs in your docker-compose? (p10)')],
  ['docker-k8s.docker.images-dockerfile', 'docker-k8s.k8s.k8s-architecture'], 'core', 18)

T['learn'] = [
 H('Overview', 'overview'),
 M('''**Docker Compose** describes a multi-container application — services, networks, volumes — in one `compose.yaml` and runs it with `docker compose up`. It is the standard tool for **local development, integration tests and small single-host deployments**. It is *not* an orchestrator: no multi-node scheduling, self-healing across hosts or rolling updates — that is Kubernetes' job. (Compose v2 is the `docker compose` plugin; the top-level `version:` key is obsolete.)'''),
 C('yaml', '''services:
  orders:
    build: .                                   # or image: registry.example.com/orders:1.4.3
    ports:
      - "8080:8080"                            # host:container — only for access from your laptop
    environment:
      SPRING_PROFILES_ACTIVE: docker
      SPRING_DATASOURCE_URL: jdbc:postgresql://db:5432/orders     # service name, container port
      SPRING_DATASOURCE_USERNAME: orders
      SPRING_DATASOURCE_PASSWORD: ${DB_PASSWORD}                  # from .env (git-ignored)
      SPRING_DATA_REDIS_HOST: cache
    depends_on:
      db:    { condition: service_healthy }    # wait until Postgres is READY, not just started
      cache: { condition: service_started }
    restart: unless-stopped

  db:
    image: postgres:16
    environment:
      POSTGRES_DB: orders
      POSTGRES_USER: orders
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data        # named volume: survives container re-creation
      - ./db/init:/docker-entrypoint-initdb.d:ro   # bind mount: seed scripts from the repo
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U orders -d orders"]
      interval: 5s
      timeout: 3s
      retries: 10

  cache:
    image: redis:7
    # no "ports": reachable only inside the Compose network as cache:6379

volumes:
  pgdata:''', 'compose.yaml — Spring Boot + Postgres + Redis'),
 C('bash', '''docker compose up -d --build        # build images and start everything in the background
docker compose ps                   # status + health
docker compose logs -f orders       # follow one service
docker compose exec db psql -U orders orders
docker compose config               # fully resolved file (variables substituted) — great for debugging
docker compose down                 # stop and remove containers + network (named volumes kept)
docker compose down -v              # ... and delete named volumes (wipes the DB!)''', 'Compose life-cycle'),
 H('Networking', 'networking'),
 M('''Compose creates one **user-defined bridge network** per project (`<project>_default`) and attaches every service to it. Docker's embedded DNS resolves **service names** (`db`, `cache`) to container IPs, so containers talk to each other by name on the **container port** — published `ports:` are irrelevant inside the network.'''),
 TB(['Driver', 'What it does', 'Use'],
    [['**bridge** (user-defined)', 'Private virtual network on one host, NAT to the outside; **built-in DNS by container/service name**', 'Default for Compose; multi-container apps on one host'],
     ['bridge (default `docker0`)', 'Same, but **no name resolution** — containers only by IP (legacy `--link`)', 'Avoid for multi-container apps'],
     ['**host**', 'Container shares the host\'s network stack; no isolation, no port mapping', 'Max network performance, Linux only'],
     ['**none**', 'Only loopback', 'Fully isolated batch jobs'],
     ['**overlay**', 'Spans multiple Docker hosts (Swarm) via VXLAN', 'Multi-host; in K8s the CNI plugin plays this role'],
     ['macvlan', 'Container gets its own MAC/IP on the physical LAN', 'Legacy apps needing to look like a physical host']]),
 CMP([('`ports: "8080:8080"`', '**Publishes** a container port on the host (host:container). Needed only for traffic from outside Docker — your browser, Postman, IntelliJ. Bind to localhost with `"127.0.0.1:5432:5432"` to avoid exposing a DB on your LAN.'),
      ('`expose` / nothing', 'Container-to-container traffic needs **no** publishing: `orders` reaches `db:5432` on the shared network. `expose` is just documentation.')]),
 CO('mistake', 'The localhost trap', 'Inside a container, `localhost` is **the container itself**. `jdbc:postgresql://localhost:5432` from the `orders` container fails — use the service name `db`. To reach a service running on your laptop from a container, use `host.docker.internal` (Docker Desktop; on Linux add `extra_hosts: ["host.docker.internal:host-gateway"]`).'),
 H('Volumes and storage', 'volumes'),
 TB(['Type', 'Syntax', 'Lives', 'Use'],
    [['**Named volume**', '`pgdata:/var/lib/postgresql/data`', 'Managed by Docker (`/var/lib/docker/volumes`)', 'Databases and any data that must survive re-creation; portable'],
     ['**Bind mount**', '`./db/init:/docker-entrypoint-initdb.d:ro`', 'Exact host path', 'Source code / config in dev, seed scripts; host-dependent, permissions can bite'],
     ['**tmpfs**', '`tmpfs: /tmp`', 'Host memory only', 'Scratch or sensitive data that must never hit disk'],
     ['Container writable layer', '(default)', 'Deleted with the container', 'Nothing you care about']]),
 CO('warn', 'Data loss gotchas', '- Without a volume, `docker compose down` + `up` gives you an **empty database**.\n- `docker compose down -v` deletes named volumes.\n- A bind mount over a directory **hides** what the image had there.\n- Postgres init scripts run only when the data directory is **empty** — on an existing volume they are skipped.'),
 H('Startup order and health', 'startup-order'),
 M('''`depends_on: [db]` only waits for the db **container to start**, not for Postgres to accept connections. Use `condition: service_healthy` with a `healthcheck`, and still make the app resilient (Hikari retries connecting; Spring Boot fails fast otherwise). In Kubernetes there is no `depends_on` at all — readiness probes and retries replace it.'''),
 H('Spring Boot integration', 'spring-boot'),
 CMP([('spring-boot-docker-compose (Boot 3.1+)', 'Add the dependency; on `bootRun`/IDE start, Boot runs `docker compose up` for the `compose.yaml` in the project, waits for health, and **auto-configures connection details** (`ServiceConnection`) for Postgres, Redis, Kafka… — no URLs in `application.yml` for dev.'),
      ('Testcontainers', 'For integration tests: `@Testcontainers` + `@Container @ServiceConnection static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:16");` starts a throw-away DB per test run, so tests use a real database instead of H2.')]),
 CO('interview', 'Interview insight', 'Show you know where Compose stops: *"Compose gives every developer the same Postgres/Redis/Kafka with one command and backs our Testcontainers-style integration tests. In production we run on Kubernetes: Compose services become Deployments + Services, `depends_on` becomes readiness probes, named volumes become PersistentVolumeClaims, `.env` becomes ConfigMaps and Secrets."*'),
 SEE('**Tixolve Interview Prep — "What runs in your docker-compose?"** for the project-specific answer.'),
]

T['questions'] = [
 Q('q-compose-what', 'What is Docker Compose and when would you use it instead of Kubernetes?',
   'Compose defines a **multi-container application** (services, networks, volumes, env) in one YAML file and runs it with a single command on **one host**. Use it for **local development**, integration tests, demos and small single-server deployments. It has no multi-node scheduling, self-healing across hosts, autoscaling or rolling updates — for production clusters use **Kubernetes**.',
   ['multi-container application', 'one host', 'local development', 'Kubernetes'], 'One YAML, one host, dev & tests', 'compare',
   ['How would you translate a Compose file to Kubernetes objects?']),
 Q('q-depends-on', 'Does depends_on guarantee the database is ready before the app starts?',
   'No. Plain `depends_on` only orders **container start**; Postgres may still be initialising when the Spring app tries to connect. Add a `healthcheck` to the db (`pg_isready`) and use `depends_on: { db: { condition: service_healthy } }`. The app should still **retry** connections — in Kubernetes there is no depends_on, readiness probes and retries do this job.',
   ['container start', 'healthcheck', 'condition: service_healthy', 'retry'], 'Started ≠ ready → healthcheck + service_healthy', 'warn',
   []),
 Q('q-localhost', 'Your app container can\'t connect to jdbc:postgresql://localhost:5432. Why?',
   'Inside a container **localhost is the container itself**, not the host or other containers. On the Compose network, use the **service name** and the container port: `jdbc:postgresql://db:5432/orders` — Docker\'s embedded DNS resolves `db`. To reach something running on the host machine, use `host.docker.internal` (on Linux via `extra_hosts: host-gateway`).',
   ['localhost is the container itself', 'service name', 'embedded DNS', 'host.docker.internal'], 'localhost = me; use the service name', 'warn',
   ['Why does it work from IntelliJ but not from the container?']),
 Q('q-network-drivers', 'Explain Docker network drivers. Why prefer a user-defined bridge?',
   '**bridge**: private network on one host with NAT; **host**: share the host\'s network stack (no isolation, no port mapping); **none**: loopback only; **overlay**: spans multiple hosts (Swarm; in Kubernetes the CNI does this); **macvlan**: own MAC/IP on the LAN. A **user-defined bridge** (what Compose creates) provides **DNS resolution by container/service name** and isolation per project; the default `docker0` bridge only allows communication by IP.',
   ['bridge', 'host', 'none', 'overlay', 'user-defined bridge', 'DNS resolution by container/service name'], 'bridge · host · none · overlay; user bridge has DNS', 'list',
   ['How do containers on two hosts talk?'], 'intermediate'),
 Q('q-volumes', 'Named volumes vs bind mounts vs tmpfs?',
   'A **named volume** is storage managed by Docker, independent of the host directory layout — use it for databases and persistent data. A **bind mount** maps an exact **host path** into the container — good for source code, config and seed scripts in development, but host-specific and prone to permission issues. **tmpfs** lives only in **memory** and disappears when the container stops — for scratch or sensitive data. Without any of them, data lives in the container\'s writable layer and is lost when the container is removed.',
   ['named volume', 'bind mount', 'host path', 'tmpfs', 'memory'], 'Docker-managed · host path · RAM', 'compare',
   ['What does `docker compose down -v` do?']),
 Q('q-ports', 'What is the difference between publishing a port and container-to-container communication?',
   '`ports: "8080:8080"` **publishes** a container port on the **host** (host:container) so things outside Docker can reach it. Containers on the same network don\'t need published ports at all — they connect directly to `service:containerPort`. Publish only what you must, and bind databases to `127.0.0.1` so they aren\'t exposed to the network.',
   ['publishes', 'host', 'service:containerPort', '127.0.0.1'], 'ports = for the outside; inside use name:port', 'compare',
   []),
 Q('q-compose-config', 'How do you handle configuration and secrets in Compose?',
   'Use `environment:` with **variable substitution** from a git-ignored **`.env`** file (`${DB_PASSWORD}`), or `env_file:` per service; Spring Boot maps env vars like `SPRING_DATASOURCE_URL` to properties via **relaxed binding**. For sensitive values Compose `secrets:` mounts files under `/run/secrets/`. Check the resolved result with `docker compose config`. Never commit real credentials; production secrets come from the platform (Kubernetes Secrets, Vault).',
   ['variable substitution', '.env', 'relaxed binding', 'secrets:', 'docker compose config'], '.env → ${VAR} → SPRING_* env vars', 'list',
   [], 'intermediate'),
 Q('q-boot-compose', 'How does Spring Boot integrate with Docker Compose and containers for testing?',
   'Since Boot 3.1 the **`spring-boot-docker-compose`** module starts the project\'s `compose.yaml` on application start, waits for the services and creates **ServiceConnection** beans so DataSource/Redis/Kafka connection details are configured automatically. For tests, **Testcontainers** with `@ServiceConnection` starts throw-away containers (e.g. `PostgreSQLContainer`) so integration tests run against the real database engine instead of H2.',
   ['spring-boot-docker-compose', 'ServiceConnection', 'Testcontainers'], 'Dev: compose module; tests: Testcontainers', 'list',
   ['Why is H2 a poor substitute for Postgres in tests?'], 'intermediate'),
]

T['revise'] = {
 'mustKnow': [
  'Compose = multi-container app in one YAML on one host; dev, tests, small deployments — not an orchestrator.',
  'Each project gets a user-defined bridge; containers reach each other by service name on the container port.',
  'localhost inside a container = the container; host machine = host.docker.internal.',
  'Drivers: bridge (default, NAT), host, none, overlay (multi-host), macvlan.',
  'ports: host:container only for outside access; bind DBs to 127.0.0.1.',
  'Named volume (Docker-managed, persistent) vs bind mount (host path, dev) vs tmpfs (RAM).',
  'depends_on waits for start only → healthcheck + condition: service_healthy, plus app retries.',
  'Config via .env substitution / env_file; Spring relaxed binding (SPRING_DATASOURCE_URL).',
  'Boot 3.1+ spring-boot-docker-compose + ServiceConnection; Testcontainers for integration tests.',
 ],
 'traps': ['docker compose down -v wipes the DB volume.', 'Postgres init scripts run only on an empty data dir.', 'Default docker0 bridge has no DNS by name.'],
 'compare': [{'title': 'Compose → Kubernetes', 'headers': ['Compose', 'Kubernetes'],
   'rows': [['service', 'Deployment + Service'], ['depends_on / healthcheck', 'readiness probe + retries'], ['named volume', 'PersistentVolumeClaim'], ['.env / environment', 'ConfigMap / Secret'], ['ports', 'Service type / Ingress']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'yaml', 'caption': 'Health-gated dependency', 'code': 'depends_on:\n  db: { condition: service_healthy }\n# db:\nhealthcheck:\n  test: ["CMD-SHELL", "pg_isready -U orders"]'}],
 'topQuestions': [
  {'q': 'Why does localhost fail in a container?', 'a': 'localhost is the container; use the service name (db:5432).', 'followUps': []},
  {'q': 'Volume vs bind mount?', 'a': 'Docker-managed persistent storage vs an exact host path (dev).', 'followUps': []}],
 'memoryCue': 'An apartment block (Compose project): every flat (container) is on the same internal intercom (network) and you call neighbours by name (service DNS); the front door buzzer (ports) is only for visitors from outside; the storage cellar (named volume) survives when a tenant moves out.',
 'sheet': [
  'Containers talk by service name on the container port; localhost = itself.',
  'depends_on ≠ ready → healthcheck + service_healthy.',
  'Named volume for DB data; down -v deletes it.',
  'Compose for dev/tests; Kubernetes for production.',
 ],
}

build(T, [
 ('pdf:Tixolve-QA#p10-q-what-runs-in-your-docker-compose', 'project-specific compose answer', 'see-also note'),
 ('site / other pdfs', 'no Docker Compose / Docker networking / volume content found', 'none'),
])
