META = dict(slug='kafka-events', title='Kafka & Event-Driven Systems (Kafka 4 era)', order=90, subgroup='Messaging',
  summary='KRaft and Kafka 4, where messages get lost or duplicated, rebalancing protocols, offsets, retries and DLQs, idempotent consumers, compaction and event design.',
  tags=['kafka', 'event-driven', 'messaging'],
  intro='Kafka is asked in almost every senior backend loop in India. Basic definitions are assumed; interviewers push on where data can be lost or duplicated, what a rebalance does to your consumers, how you retry without blocking a partition, and how you design events other teams can depend on. Kafka 4.0 (2025) removed ZooKeeper entirely, so answers that still describe ZooKeeper sound dated.')
Q = [
dict(q='What is KRaft, why did Kafka drop ZooKeeper, and what else changed in Kafka 4?', p=0, d='intermediate', i='list',
 a='''**KRaft** stores cluster metadata (topics, partitions, configs, ACLs, leader assignments) in an internal Raft-replicated log managed by a small quorum of **controller** nodes (often 3 or 5). One controller is active; brokers follow the metadata log and cache it.

Why: one system to deploy, secure and monitor instead of two; much faster controller failover and startup; support for millions of partitions; and no metadata sync bugs between ZooKeeper and the controller. Kafka 4.0 (2025) **removed ZooKeeper mode completely**; clusters must migrate through a 3.x bridge release first.

Other recent changes worth knowing:
- The new consumer **rebalance protocol** (KIP-848) with server-side assignment, generally available in 4.0.
- **Tiered storage** (old segments in object storage) production-ready since 3.9.
- Share groups (KIP-932), queue-style consumption where several consumers share one partition, arriving through the 4.x releases.
- Java 17 baseline for brokers.''',
 f=['How do you migrate a ZooKeeper cluster to KRaft?', 'Should controllers run on the same nodes as brokers?'],
 k=['KRaft', 'controller', 'removed ZooKeeper mode completely'], h='Metadata in a Raft log; ZooKeeper gone in 4.0'),
dict(q='Trace a message from producer.send() to the consumer committing its offset. Where can it be lost, and where can it be duplicated?', p=0, d='advanced', i='flow',
 a='''1. **Producer buffer**: `send()` is asynchronous; if the app crashes before the batch is sent, the record is lost unless you check the callback or future.
2. **Broker write**: with `acks=1` the leader confirms before followers copy; if it dies, the write is lost. Use **`acks=all`** with `min.insync.replicas=2` and replication factor 3, and keep `unclean.leader.election.enable=false`.
3. **Producer retries**: a lost acknowledgement causes a resend; **idempotence** (on by default since Kafka 3.0) de-duplicates by producer id and sequence number per partition.
4. **Consumer**: if offsets are committed **before** processing (auto-commit), a crash loses messages (at-most-once). If committed **after** processing, a crash between processing and commit replays them (**at-least-once** duplicates).
5. **Downstream side effects** (DB writes, emails) are outside Kafka transactions, so consumers must be idempotent.''',
 f=['What does min.insync.replicas protect against?', 'Why can rebalances cause duplicates even with manual commits?'],
 k=['acks=all', 'idempotence', 'at-least-once'], h='Buffer, acks, retries, commit timing, side effects'),
dict(q='What happens during a consumer group rebalance, and how do cooperative rebalancing, static membership and the new KIP-848 protocol help?', p=0, d='advanced', i='compare',
 a='''A rebalance reassigns partitions when consumers join, leave, crash or miss `max.poll.interval.ms`.

- **Eager** protocol (old default): every consumer revokes all partitions, then all are reassigned — a stop-the-world pause for the whole group, plus duplicates from uncommitted work.
- **Cooperative sticky** assignor: only the partitions that must move are revoked, over a couple of rounds; others keep consuming.
- **Static membership** (`group.instance.id`): a consumer that restarts within `session.timeout.ms` (for example during a rolling deploy) gets its partitions back without triggering a rebalance.
- **KIP-848 consumer protocol** (`group.protocol=consumer`, GA in Kafka 4.0): the group coordinator on the broker computes assignments incrementally, with no group-wide synchronisation barrier, making rebalances faster and less disruptive.

Always commit offsets for revoked partitions in the `onPartitionsRevoked` callback.''',
 f=['Why do rolling deploys cause rebalance storms, and how do you avoid them?', 'What does onPartitionsRevoked need to do?'],
 k=['Eager', 'Cooperative sticky', 'Static membership'], h='Eager stops all; cooperative moves few; static skips restarts'),
dict(q='How should a consumer commit offsets, and what are the trade-offs of each approach?', p=0, d='intermediate', i='compare',
 a='''- **Auto-commit** (`enable.auto.commit=true`): offsets are committed on a timer during `poll()`. Simple, but if processing happens asynchronously the commit can run ahead of the work (loss) or behind it (duplicates). Fine only for idempotent, synchronous processing where small loss is acceptable.
- **Manual commit after processing**: process the batch, then `commitSync()` (blocking, retried) or `commitAsync()` (faster; follow with a final `commitSync` on shutdown). This gives **at-least-once**.
- **Per-record commits** reduce replay on crash but cost throughput; committing per batch is the usual compromise.
- **Store offsets with the results**: save the offset in the same database transaction as the side effect and seek to it on startup — effectively exactly-once for that sink.
- For Kafka-to-Kafka pipelines, use **transactions** (`sendOffsetsToTransaction`).

In Spring Kafka, `AckMode.RECORD` or `BATCH` and `MANUAL_IMMEDIATE` map to these choices.''',
 f=['What is the committed offset: the last processed or the next to read?', 'Why is commitAsync not retried automatically?'],
 k=['Auto-commit', 'at-least-once', 'transactions'], h='Commit after work; store offsets with results for exactly-once sinks'),
dict(q='How do you implement retries and a dead-letter topic in Spring Kafka, and what does each approach do to ordering?', p=1, d='intermediate', i='compare',
 a='''**Blocking retries** (`DefaultErrorHandler` with `FixedBackOff` or `ExponentialBackOff`): the consumer retries the record in place, then publishes it to a DLT (`DeadLetterPublishingRecoverer`). Order within the partition is preserved, but the whole partition **stalls** during retries. Good for short transient errors.

**Non-blocking retries** (`@RetryableTopic`): a failed record is sent to retry topics with increasing delays (`orders-retry-0`, `orders-retry-1`, ...) and finally to `orders-dlt`, while the main topic keeps flowing. Throughput is preserved, but **ordering per key is broken**: later events for the same order may be processed before the retried one.

Rules:
- Classify errors: do not retry deserialisation or validation failures; send them straight to the DLT.
- Include headers with the original topic, partition, offset and exception.
- Build a replay tool for the DLT and alert on DLT growth.
- If ordering matters, use blocking retries or park all later events for that key.''',
 f=['How do you replay messages from a DLT safely?', 'How would you keep per-key ordering with non-blocking retries?'],
 k=['Blocking retries', '@RetryableTopic', 'ordering per key is broken'], h='Block to keep order, or retry topics to keep flowing'),
dict(q='How do you implement an idempotent consumer in practice?', p=0, d='intermediate', i='flow',
 a='''Assume every message can arrive more than once and design so the second delivery has no extra effect.

Approaches:
1. **Processed-messages table**: in the **same DB transaction** as the business change, insert the event id into `processed_events` with a unique constraint. A duplicate violates the constraint, the transaction rolls back and you skip it.
```sql
INSERT INTO processed_events(event_id) VALUES (:id) ON CONFLICT DO NOTHING;
-- if 0 rows inserted: already processed
```
2. **Naturally idempotent writes**: upserts keyed by business id, `SET status = 'PAID'` rather than incrementing.
3. **Version checks**: apply an update only if `event.version > row.version`, which also handles out-of-order delivery.
4. For external side effects (emails, payments), pass an idempotency key to the provider.

Expire old dedupe records after the maximum replay window. The event id must be stable across producer retries, so generate it at the source.''',
 f=['Why must the dedupe insert be in the same transaction?', 'How long do you keep processed event ids?'],
 k=['same DB transaction', 'upserts', 'Version checks'], h='Record event id with the change; upsert; check versions'),
dict(q='What is log compaction in Kafka and when do you use compacted topics?', p=1, d='intermediate', i='list',
 a='''With `cleanup.policy=compact`, Kafka keeps at least the **latest record for each key** and removes older records for that key in the background, instead of deleting by time or size. A record with a null value is a **tombstone**: it marks the key deleted and is removed after `delete.retention.ms`.

Uses:
- Changelog of current state: latest customer profile, product price, account settings.
- Kafka Streams state store changelogs and `KTable`s.
- Internal topics such as `__consumer_offsets`.
- Bootstrapping a new service: read the compacted topic from the beginning to build its local view.

Notes: compaction is not immediate (the active segment is never compacted), so consumers can still see older values. Keys are required, and `cleanup.policy=compact,delete` combines latest-per-key with a time limit.''',
 f=['How would a new service build its cache from a compacted topic?', 'Why might a consumer still see two values for one key?'],
 k=['latest record for each key', 'tombstone', 'KTable'], h='Keep the latest per key; null deletes'),
dict(q='How do Kafka transactions work internally, and what is zombie fencing?', p=2, d='advanced', i='flow',
 a='''A transactional producer sets a stable `transactional.id`. On `initTransactions()` the **transaction coordinator** bumps the producer **epoch** for that id. If an old instance with the same id (a "zombie" after a long GC pause or network partition) tries to write, its lower epoch is rejected — **fencing**.

Flow: `beginTransaction()` → sends to several partitions → `sendOffsetsToTransaction()` for consumed offsets → `commitTransaction()`. The coordinator writes commit or abort **markers** into every partition involved.

Consumers with `isolation.level=read_committed` only read up to the last stable offset and skip aborted records.

Result: read-process-write within Kafka is exactly-once. It does not cover external systems (databases, HTTP calls). Costs: extra latency per transaction, and consumers see data only after commit, so keep transactions short and batch work.''',
 f=['What is the last stable offset?', 'How should transactional.id be chosen when scaling consumers?'],
 k=['transaction coordinator', 'epoch', 'read_committed'], h='Epoch fences zombies; markers commit; read_committed hides aborts'),
dict(q='How do you design events that other teams can depend on?', p=1, d='intermediate', i='list',
 a='''- Choose the style: **event notification** (thin: `OrderPlaced{orderId}`, consumers call back for details) vs **event-carried state transfer** (the full order snapshot, so consumers need no callback). Fat events reduce coupling at runtime but increase payload size and schema surface.
- Name events in the past tense for facts (`PaymentCaptured`), separate from commands (`CapturePayment`).
- Standard envelope: unique `eventId`, `type`, `schemaVersion`, `occurredAt`, producer, correlation or trace id, and the entity key (also the Kafka key for ordering). CloudEvents is a common standard.
- Use a **schema registry** (Avro, Protobuf or JSON Schema) with compatibility checks so producers cannot break consumers.
- Treat events as a public API: document them, version them, never remove fields abruptly.
- Do not leak internal table structure or personal data that consumers do not need.''',
 f=['Thin or fat events for an order service?', 'How do you deprecate a field in an event schema?'],
 k=['event notification', 'event-carried state transfer', 'schema registry'], h='Facts in past tense, envelope, registry, treat as API'),
dict(q='Why is Kafka so fast?', p=1, d='core', i='list',
 a='''- **Sequential I/O**: each partition is an append-only log split into segment files; appends and sequential reads are fast even on spinning disks.
- **OS page cache**: Kafka relies on the kernel's cache instead of a large JVM heap, so recently written data is read by consumers straight from memory, and GC pressure stays low.
- **Zero-copy**: data goes from the page cache to the network socket with `sendfile`, without copying through user space (when TLS is off).
- **Batching** at every level: producers batch records per partition (`linger.ms`, `batch.size`), brokers write batches, consumers fetch batches.
- **Compression** of whole batches (lz4, zstd) reduces network and disk use.
- **Partitioning** spreads load across brokers and lets consumers scale horizontally.
- Simple broker: consumers track their own offsets, so the broker does not keep per-message delivery state.''',
 f=['Why does TLS reduce the zero-copy benefit?', 'How do linger.ms and batch.size trade latency for throughput?'],
 k=['Sequential I/O', 'page cache', 'Zero-copy'], h='Append logs, page cache, sendfile, batches, compression'),
dict(q='Consumers keep getting kicked out of the group with "max.poll.interval.ms exceeded". What is happening and how do you fix it?', p=1, d='intermediate', i='warn',
 a='''The consumer must call `poll()` again within `max.poll.interval.ms` (default 5 minutes). If processing the records returned by one poll takes longer — slow DB writes, a slow downstream API, a large `max.poll.records` (default 500) — the coordinator considers the consumer dead and **rebalances**. Its uncommitted work is replayed elsewhere, often hitting the same slowness, causing a loop of rebalances and duplicates.

Fixes:
- Lower **`max.poll.records`** so each batch finishes quickly.
- Make processing faster: batch DB writes, add timeouts to downstream calls.
- Raise `max.poll.interval.ms` if long processing is legitimate.
- Process in parallel per key with a bounded pool (for example the Confluent Parallel Consumer), committing only completed offsets.
- Pause partitions (`consumer.pause`) while a long job runs, keep polling, then resume.

Note: heartbeats come from a background thread, so `session.timeout.ms` detects crashes, while the poll interval detects stuck processing.''',
 f=['session.timeout.ms vs max.poll.interval.ms: what does each detect?', 'How does Spring Kafka concurrency map to partitions?'],
 k=['max.poll.interval.ms', 'rebalances', 'max.poll.records'], h='Poll too slow, kicked out; smaller batches, faster work'),
dict(q='How do you trace and debug a business flow that spans many services connected by Kafka?', p=1, d='intermediate', i='flow',
 a='''- **Propagate trace context in record headers** (W3C `traceparent`); Micrometer Tracing / OpenTelemetry instrumentation for Spring Kafka does this, so a trace continues across producer and consumer spans.
- Put a **correlation id** (order id, payment id) in every event and every log line, so you can search all services' logs for one order.
- Emit metrics per topic and consumer group: consumer lag, processing time, error and DLT rates.
- Keep an audit trail: a consumer that indexes key events into a searchable store gives a timeline per business entity.
- Tools: a UI such as AKHQ, Kafbat or Redpanda Console to inspect messages by key or offset, and replay tooling for DLTs.
- In production debugging, check whether the event was produced (producer logs or the outbox table), whether it is in the topic (find by key), whether the consumer group has passed that offset, and what it logged.''',
 f=['How do you link a trace across an asynchronous hop that happens hours later?', 'Which consumer-lag alert threshold would you set?'],
 k=['Propagate trace context in record headers', 'correlation id', 'consumer lag'], h='Trace headers, correlation id, lag metrics, find by key'),
dict(q='Events for the same order can arrive out of order at a consumer. How do you handle it?', p=1, d='advanced', i='list',
 a='''First, prevent most of it: use the entity id as the **message key** so all events for one order go to one partition and are read in order. Out-of-order delivery still happens with retry topics, multiple producers, events from different topics, or replays.

Consumer-side strategies:
- **Version or sequence numbers**: each event carries the entity version; apply it only if it is newer than the stored version, otherwise ignore it as stale.
- **State machine validation**: reject impossible transitions (`Shipped` before `Paid`) and park the event for a later retry.
- **Fetch latest state**: treat the event as a notification and read the current state from the owning service, so order no longer matters.
- **Buffer and reorder** within a short window when sequence numbers have gaps (more complex, rarely needed).
- Timestamps alone are not reliable for ordering across producers.''',
 f=['What do you do with an event that is stale but contains a field the newer one lacked?', 'How do retry topics create reordering?'],
 k=['message key', 'Version or sequence numbers', 'State machine validation'], h='Key by entity, compare versions, validate transitions'),
dict(q='How do you safely reprocess a Kafka topic, for example after fixing a bug in a consumer?', p=1, d='intermediate', i='flow',
 a='''1. Check **retention**: the data must still be in the topic (or in tiered storage); otherwise rebuild from the source database or an archive.
2. Make sure the consumer is **idempotent**, because reprocessing replays events that were already applied.
3. Pick the approach:
   - Reset the existing group's offsets while it is stopped: `kafka-consumer-groups --reset-offsets --to-datetime 2026-03-01T00:00:00.000 --execute` (or `--to-offset`, `--shift-by`).
   - Or start a **new consumer group** that reads from the beginning and writes to a new table or index, then switch reads over (blue-green for data). Safer, and production processing is not disturbed.
4. Throttle reprocessing so downstream systems and databases are not overloaded, and suppress side effects such as emails during the replay.
5. Verify with counts and spot checks before switching traffic.''',
 f=['How do you avoid re-sending customer notifications during a replay?', 'What if the events were already deleted by retention?'],
 k=['retention', 'idempotent', 'new consumer group'], h='Check retention, idempotent consumer, new group, throttle, verify'),
dict(q='How do you run Kafka across regions or data centres?', p=2, d='advanced', i='compare',
 a='''Options:
- **Stretched cluster** across nearby zones or data centres (synchronous replication, `acks=all`, rack-aware placement). Strong durability, but latency between sites must be low (a few milliseconds); not suitable across distant regions.
- **Asynchronous replication between clusters**: MirrorMaker 2 (built on Kafka Connect) or vendor cluster linking copies topics to a cluster in another region.
  - Active-passive: consumers fail over to the replica cluster. Offsets differ between clusters, so MirrorMaker 2 translates and syncs consumer group offsets; expect some duplicates and a small loss window equal to replication lag.
  - Active-active: each region produces locally; topics are replicated with prefixes (`us.orders`), and consumers read both. Watch for loops and conflicting updates to the same entity.

Plan the failover runbook: DNS or bootstrap switch, offset translation, producer idempotency keys, and regular failover drills.''',
 f=['Why do offsets differ between source and replica clusters?', 'What is the data-loss window in active-passive replication?'],
 k=['Stretched cluster', 'MirrorMaker 2', 'Active-active'], h='Stretch nearby, mirror far; translate offsets on failover'),
]
