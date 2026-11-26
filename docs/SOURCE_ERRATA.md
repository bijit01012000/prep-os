# Source errata found during Visualize (not changed — content is kept 1:1; user decides)

| Topic | Where | Source says | Correct | Found by |
|---|---|---|---|---|
| java/lecture-23 (enums) | §1 code comment | `f.compareTo(d)); // 3 (5 - 2, by ordinal)` with `Day { MONDAY…SUNDAY }`, f = FRIDAY, d = WEDNESDAY | FRIDAY.ordinal() = 4, WEDNESDAY = 2 → **2** | Java viz agent, 2026-11-26 |
| java/lecture-41 (Optional) | Demo2 comment | `name.flatMap(Demo2::nickname)` → `Optional[ada]` | with "ADA" (length 3) and `length() > 3`, the result is **Optional.empty** | Java viz agent, 2026-11-26 |
