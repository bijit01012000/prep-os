from lib import *
T = base('docker-k8s', 'docker', 'images-dockerfile', 'Docker Images, Layers & Caching, Dockerfile Best Practices, Multi-stage Builds for Spring Boot',
  'Image vs container, how layers and the build cache work, a cache-friendly multi-stage Dockerfile for a Spring Boot (Maven, Java 21) app with layered jars, ENTRYPOINT/PID 1, image size and security practices.',
  'Docker', 1, ['docker', 'dockerfile', 'layers', 'multi-stage', 'spring-boot', 'buildkit'],
  [src('pdf:Step-11-Boot-L4#Q29', 'Step-11 Spring Boot L4, Q29 How does Spring Boot simplify creating Docker images?'),
   src('pdf:Step-11-Boot-L4#Q30', 'Step-11 Spring Boot L4, Q30 Moving a Spring Boot app to a Docker-based environment'),
   src('pdf:Step-19-Microservices-L2#Q24', 'Step-19 Microservices L2, Q24 How you dockerized a Spring Boot application'),
   src('pdf:Step-22-Maven-Git-Gradle-Deploy#Q74', 'Step-22 Maven/Git/Gradle/Deploy, Q16 How containerization (Docker) improves deployment'),
   src('pdf:Tixolve-QA', 'Tixolve Interview Prep — §16 Docker, Infra & Deployment')],
  ['docker-k8s.docker.docker-compose', 'docker-k8s.k8s.core-objects', 'docker-k8s.k8s.configmaps-secrets-probes'], 'intermediate', 22)

T['learn'] = [
 H('Overview', 'overview'),
 M('''An **image** is a read-only, layered filesystem plus metadata (entrypoint, env, exposed ports, user), identified by a content **digest** (`sha256:…`) and referenced by **tags** (`orders:1.4.3`). A **container** is a running instance of an image: the image layers plus a thin **writable layer**, isolated by Linux **namespaces** (PID, network, mount, user…) and resource-limited by **cgroups**. It is a process on the host kernel, not a VM.'''),
 CMP([('Image', 'Immutable template. Built once (`docker build`), pushed to a registry, pulled anywhere. Same digest = same bits.'),
      ('Container', 'Image + writable layer + runtime config (ports, env, limits). Ephemeral: delete it and its writable layer is gone — persist data in **volumes**.'),
      ('Virtual machine', 'Own guest kernel on a hypervisor: stronger isolation, GBs, boots in tens of seconds. Containers share the host kernel: MBs, start in milliseconds.')]),
 H('Layers and the build cache', 'layers-cache'),
 M('''Each filesystem-changing instruction (`FROM`, `COPY`, `ADD`, `RUN`) produces a **layer** — a diff stacked by a union filesystem (**overlayfs**). Layers are shared between images and pulled once. During a build, Docker (BuildKit) reuses a cached layer if the instruction **and its inputs** (the checksums of copied files, the parent layer) are unchanged. **The first changed layer invalidates every layer after it.** So order instructions from *least* to *most* frequently changing: base image → OS packages → dependency descriptor (`pom.xml`) → dependencies → source code.'''),
 I('K8sLayers', 'Open the "Docker layers" tab: change the source, the pom.xml or the base image and watch which layers are rebuilt from cache and which are invalidated.'),
 CO('tip', 'Deleting in a later layer doesn\'t shrink the image', 'Layers are additive: `RUN rm big.tar` in a later layer only hides the file — it is still in the earlier layer. Clean up **in the same `RUN`** that created the files, or use a multi-stage build so build tools never reach the final image.'),
 H('A production Dockerfile for Spring Boot', 'spring-boot-dockerfile'),
 C('dockerfile', '''# syntax=docker/dockerfile:1
# ---------- stage 1: build ----------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn -q dependency:go-offline   # cached until pom.xml changes
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -q package -DskipTests
# split the fat jar into layers: dependencies, spring-boot-loader, snapshot-dependencies, application
RUN java -Djarmode=tools -jar target/*.jar extract --layers --destination /extracted

# ---------- stage 2: runtime ----------
FROM eclipse-temurin:21-jre
RUN groupadd --system app && useradd --system --gid app app
WORKDIR /app
COPY --from=build /extracted/dependencies/ ./
COPY --from=build /extracted/spring-boot-loader/ ./
COPY --from=build /extracted/snapshot-dependencies/ ./
COPY --from=build /extracted/application/ ./            # only this layer changes on a code edit
USER app
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "application.jar"]''', 'Multi-stage + BuildKit cache mount + layered jar (Spring Boot 3.3+ `jarmode=tools`; older Boot: `-Djarmode=layertools -jar app.jar extract`)'),
 ST([('Stage 1 has the JDK and Maven; stage 2 only a JRE', 'Build tools, sources and the `~/.m2` cache never ship → smaller image, smaller attack surface.'),
     ('`pom.xml` is copied before `src`', 'A code change reuses the dependency layer; only `mvn package` re-runs.'),
     ('`--mount=type=cache`', 'Keeps the Maven repository between builds without baking it into a layer.'),
     ('Layered jar', 'Dependencies (~tens of MB, rarely change) and your classes (KBs, change every commit) become separate image layers → pushes and pulls move only the small application layer.'),
     ('Non-root `USER`, exec-form `ENTRYPOINT`', 'Least privilege; `java` is PID 1 and receives `SIGTERM` directly → graceful shutdown.')], 'Why each line is there'),
 CO('note', 'No Dockerfile at all', '`./mvnw spring-boot:build-image` builds an OCI image with **Cloud Native Buildpacks** (Paketo): layered, non-root, JVM memory calculator included. **Jib** (`jib-maven-plugin`) builds and pushes without a Docker daemon. Both are good defaults; a Dockerfile gives you full control.'),
 H('Dockerfile best practices', 'best-practices'),
 TB(['Practice', 'Why'],
    [['Small, pinned base image (`eclipse-temurin:21-jre`, distroless `java21`, or pin by `@sha256:` digest)', 'Fewer CVEs, reproducible builds. Alpine (musl) is small but test it with your JVM/native libs.'],
     ['`.dockerignore` (`target/`, `.git`, `*.log`, `.env`)', 'Smaller build context, no secrets or stale jars sent to the builder, better cache hits.'],
     ['Order layers by change frequency; combine `apt-get update && apt-get install -y --no-install-recommends … && rm -rf /var/lib/apt/lists/*`', 'Cache reuse; no stale package index; no leftover layer bloat.'],
     ['**`COPY` over `ADD`**', '`ADD` also fetches URLs and auto-extracts archives — surprising. Use `COPY` unless you need that.'],
     ['**Exec form** `ENTRYPOINT ["java","-jar","app.jar"]`', 'Shell form wraps in `/bin/sh -c` → the shell is PID 1 and may not forward `SIGTERM`.'],
     ['Run as **non-root**; consider read-only root filesystem', 'Container escape with root is far worse.'],
     ['**Never put secrets in the image** (`ENV`, `COPY .env`, `ARG TOKEN`)', 'Anyone who pulls the image can read layers/history. Use `RUN --mount=type=secret` at build time; inject at runtime (K8s Secrets, vault).'],
     ['One main process per container; log to stdout/stderr', 'Lets the orchestrator restart, scale and collect logs.'],
     ['Immutable tags (`1.4.3`, git SHA), never deploy `:latest`', 'Rollbacks and audits need to know exactly what ran.'],
     ['Scan images (Trivy, Docker Scout, Grype) in CI', 'Catch vulnerable OS/JAR packages before deploy.']]),
 CMP([('CMD', 'Default **arguments** (or command); overridden by anything after the image name in `docker run image …`.'),
      ('ENTRYPOINT', 'The **executable**; `docker run` args are appended to it. Override only with `--entrypoint`. Common pattern: `ENTRYPOINT ["java","-jar","app.jar"]` + `CMD ["--spring.profiles.active=prod"]`.')], 'CMD vs ENTRYPOINT'),
 C('bash', '''DOCKER_BUILDKIT=1 docker build -t orders:1.4.3 .      # BuildKit is the default builder in current Docker
docker history orders:1.4.3                             # layers and their sizes
docker image inspect orders:1.4.3 --format '{{.RepoDigests}}'
docker run -d --name orders -p 8080:8080 --memory=768m --cpus=1 orders:1.4.3
docker logs -f orders ; docker exec -it orders sh       # debug (distroless has no shell: use docker debug / ephemeral containers)
docker buildx build --platform linux/amd64,linux/arm64 -t registry.example.com/orders:1.4.3 --push .
docker system df ; docker image prune''', 'Everyday commands'),
 CO('realworld', 'JVM inside a container', '- Modern JVMs (JDK 10+, 8u191+) read **cgroup** limits; JDK 21 understands cgroup v2.\n- Default max heap = 25% of the container limit — usually too small; set `-XX:MaxRAMPercentage=70–75` and leave the rest for Metaspace, thread stacks, direct buffers, code cache.\n- `-XX:+ExitOnOutOfMemoryError` lets the orchestrator restart a broken JVM instead of limping.\n- Exceeding the memory limit → kernel OOM kill → exit code **137**.'),
 CO('mistake', 'Common mistakes', '''- `COPY . .` before `mvn dependency:go-offline` → every code change re-downloads all dependencies.
- Shipping the JDK + Maven + sources in the runtime image (no multi-stage).
- Shell-form ENTRYPOINT → `SIGTERM` lost → container killed after the grace period, in-flight requests dropped.
- Secrets passed as `ARG`/`ENV` — visible in `docker history`.
- Running as root; using `:latest`.'''),
 CO('interview', 'Interview insight', 'Walk through your Dockerfile top to bottom and justify each line by **cache, size, security, signals**: *"Multi-stage so only a JRE ships; pom first for dependency caching; Boot layered jar so a code change pushes a few hundred KB; non-root user; exec-form entrypoint so SIGTERM reaches the JVM and graceful shutdown works; MaxRAMPercentage so the heap fits the container limit."*'),
 SEE('**Step-11 Spring Boot L4 Q29–30**, **Step-19 Microservices L2 Q24**, **Step-22 Deploy Q16** in Interview Q&A, and **Tixolve Interview Prep §16 Docker, Infra & Deployment**.'),
]

T['questions'] = [
 Q('q-image-vs-container', 'What is the difference between a Docker image and a container (and a VM)?',
   'An **image** is an immutable, layered filesystem plus metadata, identified by a digest and built once. A **container** is a running instance of an image: the image layers plus a **writable layer**, isolated with **namespaces** and limited with **cgroups** — just a process on the host kernel. A VM runs its own guest kernel on a hypervisor: stronger isolation but heavier and slower to start.',
   ['image', 'container', 'writable layer', 'namespaces', 'cgroups'], 'Image = class, container = object', 'compare',
   ['Where does data written inside a container go?']),
 Q('q-layer-cache', 'How do image layers and the build cache work?',
   'Each `FROM`/`COPY`/`ADD`/`RUN` creates a **layer** — a filesystem diff stacked with overlayfs and shared between images. On rebuild a layer is reused if its instruction and inputs (file checksums, parent layer) are unchanged; **the first changed layer invalidates all later layers**. So put rarely changing steps first (base, OS packages, `pom.xml` + dependency download) and the frequently changing source last.',
   ['layer', 'the first changed layer invalidates all later layers', 'rarely changing steps first'], 'Change one layer → rebuild everything below', 'flow',
   ['Why doesn\'t `RUN rm` in a later layer shrink the image?']),
 Q('q-maven-cache-order', 'How would you structure a Dockerfile so Maven dependencies aren\'t downloaded on every build?',
   'Copy **only `pom.xml` first**, run `mvn dependency:go-offline` (that layer stays cached until the pom changes), **then copy `src`** and run `mvn package`. With BuildKit add `RUN --mount=type=cache,target=/root/.m2` so even a pom change reuses already downloaded artifacts without storing them in a layer. Add a `.dockerignore` excluding `target/` and `.git` so the context doesn\'t bust the cache.',
   ['only `pom.xml` first', 'then copy `src`', '--mount=type=cache', '.dockerignore'], 'pom → go-offline → src → package', 'flow',
   [], 'intermediate'),
 Q('q-multistage', 'What is a multi-stage build and why use it for Spring Boot?',
   'A Dockerfile with several `FROM` stages where later stages `COPY --from=<stage>` only the artifacts they need. For Spring Boot: stage 1 uses a **Maven + JDK** image to compile and package; the final stage starts from a **JRE-only** (or distroless) image and copies just the jar/extracted layers. Result: a much **smaller image**, no build tools or source in production, a smaller attack surface, and one reproducible build without a local JDK.',
   ['COPY --from=<stage>', 'Maven + JDK', 'JRE-only', 'smaller image'], 'Build fat, ship thin', 'compare',
   ['How would you run tests in a multi-stage build?']),
 Q('q-layered-jar', 'What are Spring Boot layered jars and why do they matter in Docker?',
   'A Boot fat jar can be **extracted into layers** — `dependencies`, `spring-boot-loader`, `snapshot-dependencies`, `application` — with `java -Djarmode=tools -jar app.jar extract --layers` (Boot 3.3+; older `jarmode=layertools`). Copying each into its own image layer means a code change only rebuilds and pushes the small **application** layer, while the large dependency layer stays cached on the registry and nodes. `spring-boot:build-image` (Buildpacks) and Jib do this automatically.',
   ['extracted into layers', 'dependencies', 'application', 'spring-boot:build-image'], 'Big stable deps below, tiny app on top', 'list',
   ['Buildpacks vs Jib vs Dockerfile?'], 'intermediate'),
 Q('q-entrypoint-cmd', 'CMD vs ENTRYPOINT, and why use the exec form?',
   '**ENTRYPOINT** defines the executable; **CMD** supplies default arguments (or a default command) that `docker run image args…` replaces. Use the **exec form** (`["java","-jar","app.jar"]`): the process runs as **PID 1** and receives `SIGTERM` directly. The shell form runs under `/bin/sh -c`, the shell becomes PID 1 and may not forward signals, so `docker stop` / Kubernetes waits out the grace period and **SIGKILL**s the app mid-request.',
   ['ENTRYPOINT', 'CMD', 'exec form', 'PID 1', 'SIGKILL'], 'ENTRYPOINT = what, CMD = default args; exec form gets signals', 'compare',
   ['What does `docker run --init` add?']),
 Q('q-copy-vs-add', 'COPY vs ADD?',
   '**COPY** copies files from the build context into the image — predictable, preferred. **ADD** also **downloads remote URLs** and **auto-extracts local tar archives**, which is surprising and bypasses checksum control. Use COPY unless you explicitly need tar extraction; for downloads use `RUN curl` with checksum verification (or `ADD --checksum=`).',
   ['COPY', 'downloads remote URLs', 'auto-extracts local tar archives'], 'COPY copies; ADD also fetches and unpacks', 'compare',
   []),
 Q('q-image-size', 'How do you reduce image size and attack surface?',
   'Multi-stage builds (JRE-only runtime); a slim or **distroless** base (or Alpine after testing musl); a `.dockerignore`; combine install and cleanup in **one `RUN`** (`--no-install-recommends`, delete apt lists); don\'t ship build tools or sources; optionally `jlink` a custom runtime with only the needed modules. For security: **non-root user**, pinned base digests, regular rebuilds for patches, and **image scanning** (Trivy/Scout) in CI.',
   ['distroless', 'one `RUN`', 'jlink', 'non-root user', 'image scanning'], 'Multi-stage, slim base, one RUN, non-root, scan', 'list',
   ['Trade-offs of distroless when debugging?'], 'intermediate'),
 Q('q-secrets-image', 'How do you handle secrets when building and running images?',
   'Never bake them in: `ENV`, `ARG` and copied `.env` files end up in **image layers/history** readable by anyone who pulls the image. At build time use **BuildKit secrets** (`RUN --mount=type=secret,id=npmrc …`), which are mounted only for that step. At runtime inject secrets from the platform — **Kubernetes Secrets**, Vault/AWS Secrets Manager, or env vars from the orchestrator — and keep `.env` in `.dockerignore`.',
   ['image layers/history', 'BuildKit secrets', 'Kubernetes Secrets'], 'Secrets at runtime, never in layers', 'warn',
   ['How would you remove a secret already pushed in an image?'], 'intermediate'),
 Q('q-jvm-container-memory', 'How do you size JVM memory inside a container?',
   'Modern JVMs are **container-aware** (read cgroup limits), but the default max heap is only **25%** of the limit. Set `-XX:MaxRAMPercentage` to about **70–75%**, leaving headroom for **non-heap** memory (Metaspace, thread stacks, direct buffers, code cache, GC structures). If total RSS exceeds the limit the kernel kills the process (**exit code 137**, OOMKilled). Add `-XX:+ExitOnOutOfMemoryError` so a heap OOM restarts the container cleanly.',
   ['container-aware', '25%', 'MaxRAMPercentage', 'non-heap', 'exit code 137'], 'Heap ≈ 75% of limit; rest is non-heap', 'number',
   ['Why not set -Xmx equal to the container limit?'], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'Image = immutable layers + metadata (digest, tags); container = image + writable layer, namespaces + cgroups.',
  'Each FROM/COPY/ADD/RUN = layer; first changed layer invalidates all later ones.',
  'Order: base → OS packages → pom.xml + go-offline → src → package. BuildKit cache mount for ~/.m2.',
  'Multi-stage: JDK+Maven build stage, JRE/distroless runtime stage; COPY --from.',
  'Layered jar: dependencies / spring-boot-loader / snapshot-dependencies / application (jarmode=tools extract --layers, Boot 3.3+).',
  'Exec-form ENTRYPOINT → java is PID 1 → gets SIGTERM; CMD = default args.',
  'COPY over ADD; .dockerignore; clean up in the same RUN.',
  'Non-root USER, pinned base, immutable tags, scan images, no secrets in layers (use --mount=type=secret).',
  'JVM: MaxRAMPercentage ~75, ExitOnOutOfMemoryError; over limit → 137.',
  'Alternatives: spring-boot:build-image (Buildpacks), Jib.',
 ],
 'traps': ['RUN rm in a later layer doesn\'t shrink the image.', 'Shell-form ENTRYPOINT swallows SIGTERM.', 'ARG/ENV secrets are visible in docker history.', ':latest breaks rollbacks.'],
 'compare': [{'title': 'CMD vs ENTRYPOINT', 'headers': ['', 'CMD', 'ENTRYPOINT'],
   'rows': [['Role', 'Default args/command', 'Executable'], ['docker run args', 'Replace it', 'Appended'], ['Override', 'Just pass args', '--entrypoint']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'dockerfile', 'caption': 'Cache-friendly core', 'code': 'COPY pom.xml .\nRUN --mount=type=cache,target=/root/.m2 mvn -q dependency:go-offline\nCOPY src ./src\nRUN --mount=type=cache,target=/root/.m2 mvn -q package -DskipTests'}],
 'topQuestions': [
  {'q': 'Why multi-stage?', 'a': 'Build with JDK+Maven, ship only a JRE + jar: smaller, safer.', 'followUps': []},
  {'q': 'Why exec form?', 'a': 'java becomes PID 1 and receives SIGTERM → graceful shutdown.', 'followUps': []}],
 'memoryCue': 'Layer cake: bake the stable layers first (base, dependencies) and put the icing (your code) on top — change the icing and you don\'t re-bake the cake.',
 'sheet': [
  'First changed layer busts the cache below it — pom before src.',
  'Multi-stage: build fat (JDK+Maven), ship thin (JRE + layered jar).',
  'Exec-form ENTRYPOINT, non-root, no secrets in layers, immutable tags.',
  'MaxRAMPercentage ~75; OOM over limit = exit 137.',
 ],
}

build(T, [
 ('pdf:Step-11-Boot-L4#Q29', 'Spring Boot Docker images', 'see-also note'),
 ('pdf:Step-11-Boot-L4#Q30', 'moving Boot app to Docker', 'see-also note'),
 ('pdf:Step-19-Microservices-L2#Q24', 'dockerizing a Boot app', 'see-also note'),
 ('pdf:Step-22-Maven-Git-Gradle-Deploy#Q74', 'containerization improves deployment', 'see-also note'),
 ('pdf:Tixolve-QA §16', 'Docker, Infra & Deployment (project-specific)', 'see-also note'),
 ('site:hld/fundamentals/ci-cd-pipelines.html', 'CI/CD incl. secrets in pipeline', 'not linked — pipeline focus'),
])
