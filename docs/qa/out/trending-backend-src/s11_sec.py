META = dict(slug='security', title='Backend Security: OAuth2, OIDC, JWT & OWASP', order=110, subgroup='Security',
  summary='OAuth2 vs OIDC, PKCE, JWT validation and revocation, token storage, service-to-service auth, BOLA, injection, SSRF, secrets, passwords and encryption.',
  tags=['security', 'oauth2', 'jwt', 'owasp'],
  intro='Security questions for backend seniors are about getting the details right: what an ID token is for, why PKCE exists, how to log a user out when JWTs are stateless, and why a valid token can still read another tenant\'s data. Expect OWASP API risks (especially broken object-level authorization), secrets handling and service-to-service trust (mTLS, workload identity).')
Q = [
dict(q='What is the difference between OAuth 2.0 and OpenID Connect, and between an ID token and an access token?', p=0, d='core', i='compare',
 a='''- **OAuth 2.0** is an **authorization** framework: it lets a client obtain an access token to call an API on a user's behalf (or its own), with limited scopes. It does not define who the user is.
- **OpenID Connect** is an **authentication** layer on top of OAuth 2.0: the client also gets an **ID token** (a signed JWT) stating who logged in, when and how, plus a standard `userinfo` endpoint and discovery metadata.

Tokens:
- **ID token**: for the client application, to establish the user's identity and session. Its audience is the client; never send it to APIs as a bearer token.
- **Access token**: for the resource server (API); carries scopes and audience; may be a JWT or opaque (validated by introspection).
- **Refresh token**: long-lived, sent only to the authorization server to get new access tokens.

"Login with Google" is OIDC; "let this app read my calendar" is OAuth.''',
 f=['Why must an API reject ID tokens?', 'What is the discovery document in OIDC?'],
 k=['authorization', 'authentication', 'ID token'], h='OAuth grants access; OIDC proves identity'),
dict(q='Walk through the authorization code flow with PKCE, and explain why PKCE is now recommended for every client.', p=0, d='intermediate', i='flow',
 a='''1. The client creates a random **code verifier** and its SHA-256 hash, the **code challenge**.
2. It redirects the user to the authorization server with `response_type=code`, `client_id`, `redirect_uri`, scopes, `state` and the code challenge.
3. The user logs in and consents; the server redirects back with a one-time **authorization code**.
4. The client exchanges the code plus the original verifier at the token endpoint (confidential clients also authenticate).
5. The server hashes the verifier, checks it matches the challenge and returns tokens.

PKCE stops **authorization code interception**: an attacker who steals the code (malicious app, leaked logs or redirects) cannot redeem it without the verifier. The current OAuth security best practice (RFC 9700) and OAuth 2.1 require PKCE for all clients and drop the implicit and password grants. Also validate `state` (CSRF) and use exact redirect URI matching.''',
 f=['Why was the implicit flow deprecated?', 'Which grant do you use for service-to-service calls?'],
 k=['code verifier', 'code challenge', 'authorization code interception'], h='Hash a secret up front; prove it when redeeming the code'),
dict(q='JWTs are stateless. How do you log a user out or revoke access before the token expires?', p=0, d='advanced', i='list',
 a='''A signed JWT stays valid until `exp`, so you design around that:
- **Short-lived access tokens** (5–15 minutes) limit the damage window.
- **Refresh tokens** stored server-side with **rotation**: each use returns a new refresh token and invalidates the old one; reuse of an old one signals theft, so revoke the whole family. Logout revokes the refresh token, so no new access tokens are issued.
- For immediate revocation, keep a **denylist** of revoked `jti` values (or a per-user "tokens issued before T are invalid" timestamp) in Redis, checked at the gateway; its entries only need to live until the token's `exp`.
- Use **opaque tokens with introspection** for high-risk APIs, accepting a lookup per request (cache briefly).
- Revoke on password change, role change or suspected compromise.

Trade-off: the more immediate the revocation, the less stateless the system.''',
 f=['How long should access tokens live for a banking app?', 'How do you detect refresh-token theft?'],
 k=['Short-lived access tokens', 'rotation', 'denylist'], h='Short access, rotating refresh, denylist for now'),
dict(q='What must a resource server check when validating a JWT access token?', p=0, d='intermediate', i='list',
 a='''- **Signature** with the expected algorithm only. Pin allowed algorithms (for example RS256 or ES256); reject `alg: none` and prevent HMAC/RSA confusion, where an attacker signs with the public key as an HMAC secret.
- Fetch keys from the issuer's **JWKS** endpoint, select by `kid`, cache them and handle key rotation (refetch on an unknown `kid`, with rate limiting).
- **`iss`** equals the trusted issuer exactly.
- **`aud`** includes this API, so a token minted for another service cannot be replayed here.
- **`exp`** and `nbf` with a small clock-skew allowance (about 30–60 s).
- Token type and required **scopes** or roles for the endpoint.
- Then **authorise the specific resource** (does this user own order 123?) — a valid token is not permission.

Libraries (Spring Security resource server, Nimbus) do most of this; the mistakes come from custom parsing or skipping `aud`.''',
 f=['What is the alg confusion attack?', 'Why is the audience check so often forgotten?'],
 k=['Signature', 'JWKS', 'aud'], h='Signature, keys, issuer, audience, expiry, scopes, then resource'),
dict(q='Where should a browser application keep its tokens: localStorage, cookies, or nowhere?', p=1, d='intermediate', i='compare',
 a='''- **localStorage / sessionStorage**: readable by any JavaScript, so a single **XSS** bug lets an attacker steal tokens and use them from anywhere.
- **In memory** in the SPA: safer against persistent theft but lost on refresh, and XSS can still use it while the page is open.
- **HttpOnly, Secure, SameSite cookies**: JavaScript cannot read them, which protects against token theft via XSS. Cookies are sent automatically, so you need CSRF protection (SameSite=Lax or Strict plus CSRF tokens for state-changing requests).

The current recommendation for sensitive apps is the **BFF pattern**: a backend-for-frontend performs the OAuth flow as a confidential client, keeps access and refresh tokens server-side, and gives the browser only an HttpOnly session cookie. The BFF attaches tokens when proxying API calls.

Whatever you choose, XSS prevention (output encoding, Content Security Policy) remains essential.''',
 f=['Does SameSite=Lax fully remove the need for CSRF tokens?', 'How does a BFF handle token refresh?'],
 k=['XSS', 'HttpOnly, Secure, SameSite cookies', 'BFF pattern'], h='Keep tokens off JavaScript; BFF plus HttpOnly cookie'),
dict(q='How do services authenticate to each other in a zero-trust setup?', p=1, d='advanced', i='compare',
 a='''Zero trust: being inside the network grants nothing; every call is authenticated and authorised.

Options:
- **mTLS**: both sides present certificates, proving workload identity and encrypting traffic. A service mesh (Istio, Linkerd) or SPIFFE/SPIRE issues short-lived certificates automatically and rotates them, with identities like `spiffe://prod/ns/payments/sa/api`. Authorisation policies then say "only checkout may call payments".
- **OAuth 2.0 client credentials**: a service gets an access token for itself with scopes, useful across organisations or when there is no mesh.
- **Token exchange** (RFC 8693) or forwarding the user's token to keep the end-user identity for downstream authorisation, often down-scoped.
- Cloud **workload identity** (IAM roles for service accounts) to call cloud services without static keys.

Avoid shared API keys that never rotate; they are hard to trace and to revoke.''',
 f=['How do you propagate the end user\'s identity through three services?', 'What does SPIFFE standardise?'],
 k=['mTLS', 'client credentials', 'Token exchange'], h='Every hop proves identity: mTLS, client tokens, exchange'),
dict(q='What is Broken Object Level Authorization (BOLA/IDOR), and how do you prevent it systematically?', p=0, d='intermediate', i='warn',
 a='''BOLA is the top risk in the OWASP API Security list: the API checks that the caller is **authenticated** but not that they may access **this particular object**. Changing `/orders/1001` to `/orders/1002` returns someone else's order; in multi-tenant SaaS it leaks another company's data.

Prevention:
- Enforce ownership or tenancy in the **data access layer**, not in each controller: queries always include the owner or tenant (`WHERE id = ? AND tenant_id = ?`), or use PostgreSQL row-level security.
- Central authorisation checks (`@PreAuthorize("@orderAuth.canRead(#id)")` or a policy engine) applied consistently to every endpoint.
- Return 404 for objects the caller cannot see, so existence is not revealed.
- Opaque, non-sequential ids reduce guessing but are **not** a fix.
- Automated tests that call each endpoint with another user's token, plus security review of new endpoints.

Related risks: broken function-level authorization (admin endpoints reachable by users) and mass assignment.''',
 f=['How do you test for BOLA in CI?', 'What is mass assignment, and how do DTOs prevent it?'],
 k=['authenticated', 'data access layer', 'row-level security'], h='Logged in is not allowed; check every object'),
dict(q='Are ORMs immune to SQL injection? How do you prevent injection in a Java backend?', p=1, d='core', i='warn',
 a='''No. JPA and Hibernate are safe when you use parameters, but injection still happens with:
- String-concatenated JPQL/HQL or native queries: `"SELECT u FROM User u WHERE name = '" + name + "'"`.
- Dynamic `ORDER BY` or column names taken from user input (they cannot be bound as parameters).
- `JdbcTemplate` queries built with string formatting.

Prevention:
- Always use **bind parameters** (`:name`, `?`) or the Criteria API / Querydsl for dynamic queries.
- **Allow-list** identifiers such as sort columns and directions (`Map.of("date", "created_at")`).
- Run the application with a least-privilege database user (no DDL, no access to other schemas).
- Validate input types early (ids are numbers or UUIDs).
- Static analysis (Semgrep, SpotBugs Find Security Bugs) to flag concatenated queries in review.

The same idea applies to other interpreters: LDAP, shell commands, NoSQL queries and template engines.''',
 f=['How would you build a safe dynamic search with optional filters?', 'What is second-order SQL injection?'],
 k=['bind parameters', 'Allow-list', 'least-privilege'], h='Bind values, allow-list identifiers, least privilege'),
dict(q='How do you manage and rotate secrets across a fleet of microservices?', p=1, d='intermediate', i='flow',
 a='''- Keep secrets in a dedicated manager (HashiCorp Vault, AWS Secrets Manager, GCP Secret Manager), never in Git, images or plain config files.
- Deliver them at runtime: the External Secrets Operator or CSI driver mounts them as files or Kubernetes Secrets, or Spring Cloud Vault fetches them at startup; give each service access only to its own secrets.
- Prefer **dynamic, short-lived credentials**: Vault generates a database user per service instance with a lease, revoked automatically when it expires.
- Use **workload identity** for cloud APIs instead of static access keys.
- **Rotate** regularly and automatically; support two valid versions during rotation so services can reload without downtime.
- Encrypt Kubernetes Secrets at rest (they are only base64-encoded by default) and restrict RBAC.
- Keep secrets out of logs, error messages, actuator `env` and heap dumps; run secret scanning in CI.''',
 f=['How does a Spring Boot app pick up a rotated database password without a restart?', 'What do you do when a secret is committed to Git?'],
 k=['dynamic, short-lived credentials', 'workload identity', 'Rotate'], h='Vault it, inject at runtime, short-lived, rotate'),
dict(q='How should a backend store user passwords?', p=1, d='core', i='warn',
 a='''Use a slow, salted, memory-hard **password hashing** function, never a fast hash like SHA-256 or MD5 and never reversible encryption.
- Preferred: **Argon2id** (memory-hard), or bcrypt (cost 10–12 or more) or scrypt; PBKDF2 with a high iteration count when compliance requires it.
- A unique random **salt** per password (built into these algorithms) defeats rainbow tables and makes identical passwords hash differently.
- Optionally a **pepper**: a secret kept outside the database (in a KMS or HSM) mixed in, so a leaked database alone is not enough.
- Tune the cost so one hash takes roughly 100–300 ms on your servers, and re-hash on login when parameters are upgraded (Spring's `DelegatingPasswordEncoder` stores the algorithm id, for example `{bcrypt}`).
- Compare in constant time, rate-limit login attempts and check new passwords against known breached lists.

Better still for many products: offer passkeys or delegate to an identity provider.''',
 f=['Why are fast hashes bad for passwords specifically?', 'How do you migrate millions of SHA-1 hashes to Argon2?'],
 k=['password hashing', 'Argon2id', 'salt'], h='Slow salted hash: Argon2id or bcrypt; never SHA-256'),
dict(q='What is SSRF, and how do you defend a backend that fetches user-supplied URLs?', p=1, d='advanced', i='warn',
 a='''**Server-side request forgery**: an attacker makes your server send requests to destinations of their choice — internal admin services, databases, or the cloud **metadata endpoint** (`169.254.169.254`) to steal instance credentials. Features at risk: webhooks, URL previews, image import by URL, PDF rendering, integrations.

Defences:
- **Allow-list** destinations where possible (known partner domains).
- Otherwise resolve the hostname and **block private, loopback and link-local ranges** (IPv4 and IPv6), then connect to the resolved IP so DNS rebinding cannot swap the address after the check. Re-check on every redirect, or disable redirects.
- Allow only `http`/`https`, standard ports, timeouts and response-size limits.
- Run URL fetchers in an isolated network segment or egress proxy with no route to internal systems.
- Require IMDSv2 on AWS (session tokens) to protect instance metadata.''',
 f=['How does DNS rebinding bypass a naive SSRF check?', 'Why do redirects need re-validation?'],
 k=['metadata endpoint', 'Allow-list', 'block private, loopback and link-local ranges'], h='Server fetches for attacker; allow-list, block private IPs, isolate'),
dict(q='How do you protect login and OTP endpoints from brute force and credential stuffing?', p=2, d='intermediate', i='list',
 a='''- **Rate limits** at several levels: per account, per IP or device fingerprint, and globally, with exponential back-off delays instead of hard permanent lockouts (which let attackers lock out real users).
- Detect **credential stuffing** (many accounts, few attempts each, from rotating IPs): bot detection, CAPTCHA or proof-of-work challenges when risk is high, and checking passwords against breached-password lists.
- **MFA**, ideally phishing-resistant (passkeys/WebAuthn); for OTP flows common in India, limit OTP attempts and resends, expire OTPs within a few minutes, bind them to the session and transaction, and never reveal whether a phone number is registered.
- Generic error messages ("invalid credentials") to avoid account enumeration, and constant-time comparison.
- Notify users of new-device logins and allow them to revoke sessions.
- Monitor login failure rates and alert on spikes.''',
 f=['Why are hard lockouts after five failures a problem?', 'How do you stop SMS OTP pumping fraud?'],
 k=['Rate limits', 'credential stuffing', 'MFA'], h='Limit per account and IP, detect stuffing, MFA, no enumeration'),
dict(q='How do you protect sensitive data at rest and in transit, including personal data under India\'s DPDP Act?', p=1, d='intermediate', i='list',
 a='''- **In transit**: TLS 1.2+ (prefer 1.3) everywhere, including internal traffic (mTLS via a mesh), HSTS at the edge.
- **At rest**: disk and database encryption with keys in a KMS. For the most sensitive fields (PAN, Aadhaar-related identifiers, bank details) use **envelope encryption** at the application level: a data key encrypts the field, the KMS master key encrypts the data key, so a database dump alone is useless.
- Tokenise card data (or avoid storing it) to reduce PCI DSS scope; mask data in logs and non-production environments.
- **Minimise** collection and retention, record the purpose and consent, support access and deletion requests, and report breaches promptly — core obligations of the Digital Personal Data Protection Act, 2023 and its rules.
- Access control and audit logs for who read personal data; key rotation and separation of duties.''',
 f=['Why does envelope encryption make key rotation cheaper?', 'How do you search on an encrypted field such as a phone number?'],
 k=['In transit', 'envelope encryption', 'Minimise'], h='TLS everywhere, envelope-encrypt sensitive fields, minimise'),
dict(q='RBAC, ABAC or relationship-based access control: how do you model authorization for a growing product?', p=2, d='advanced', i='compare',
 a='''- **RBAC**: permissions attach to roles (admin, editor, viewer) and users get roles. Simple and auditable; breaks down when access depends on context, leading to "role explosion" (`editor_of_project_42`).
- **ABAC**: rules over attributes of user, resource and context ("managers in the same region may approve invoices under Rs 1 lakh during business hours"). Very flexible, harder to audit and test.
- **ReBAC**: access follows relationships in a graph ("user is member of team, team owns folder, folder contains document"), as in Google Zanzibar and open-source systems like OpenFGA and SpiceDB. Fits sharing models such as documents, workspaces and organisations.

Practice: start with RBAC plus ownership checks; move decisions into a dedicated **policy engine** (OPA/Rego, AWS Cedar, OpenFGA) when rules spread across services, so policy is centralised, versioned and testable, while each service enforces it at the point of access.''',
 f=['How do you answer "list all documents this user can see" efficiently with ReBAC?', 'Where should authorization decisions be cached?'],
 k=['RBAC', 'ABAC', 'policy engine'], h='Roles, attributes or relationships; centralise policy'),
dict(q='How do you reduce software supply-chain risk in a Java backend?', p=2, d='intermediate', i='list',
 a='''Lessons from incidents like Log4Shell: most code you ship is third-party.
- **Inventory**: generate an **SBOM** (CycloneDX or SPDX) for every build so you can answer "are we affected?" within minutes.
- Scan dependencies and images continuously (OWASP Dependency-Check, Snyk, Trivy, Dependabot or Renovate) and patch on an agreed SLA by severity; keep dependencies current so upgrades stay small.
- Pin versions and use lock files or Gradle dependency verification; pull through an internal repository proxy (Nexus, Artifactory) to control what enters.
- **Sign and verify** artifacts and images (Sigstore cosign) and enforce verification at deploy time with an admission policy.
- Harden CI: least-privilege tokens, protected branches, reviewed pipeline changes, ephemeral runners, secrets never printed.
- Prefer well-maintained libraries with few transitive dependencies.''',
 f=['How would you find every service using a vulnerable library within an hour?', 'What is dependency confusion?'],
 k=['SBOM', 'Sign and verify', 'least-privilege'], h='Know what you ship, scan, pin, sign, harden CI'),
dict(q='What does CORS actually protect, and what are common misconfigurations?', p=1, d='core', i='warn',
 a='''CORS is a **browser** mechanism that relaxes the same-origin policy: it lets a page on `app.example.com` read responses from `api.example.com` if the API returns `Access-Control-Allow-Origin` for that origin. Non-simple requests trigger a **preflight** `OPTIONS` request first.

What it is not: server-side access control. Curl, scripts and other servers ignore CORS completely, so APIs still need authentication and authorisation.

Common misconfigurations:
- Reflecting any `Origin` header back with `Access-Control-Allow-Credentials: true`, which lets any website make authenticated requests with the user's cookies and read the results.
- Using `*` together with credentials (browsers reject it, so developers "fix" it by reflecting origins).
- Trusting `null` origins or loose regexes (`.*example.com` also matches `evilexample.com`).

Configure an explicit allow-list of origins in Spring (`CorsConfigurationSource`) and keep credentials off unless needed.''',
 f=['Why does a preflight request happen for JSON POSTs?', 'Does CORS protect against CSRF?'],
 k=['browser', 'preflight', 'Access-Control-Allow-Credentials'], h='A browser read permission, not server security'),
]
