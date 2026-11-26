# Source errata found during Visualize (not changed — content is kept 1:1; user decides)

| Topic | Where | Source says | Correct | Found by |
|---|---|---|---|---|
| java/lecture-23 (enums) | §1 code comment | `f.compareTo(d)); // 3 (5 - 2, by ordinal)` with `Day { MONDAY…SUNDAY }`, f = FRIDAY, d = WEDNESDAY | FRIDAY.ordinal() = 4, WEDNESDAY = 2 → **2** | Java viz agent, 2026-11-26 |
| java/lecture-41 (Optional) | Demo2 comment | `name.flatMap(Demo2::nickname)` → `Optional[ada]` | with "ADA" (length 3) and `length() > 3`, the result is **Optional.empty** | Java viz agent, 2026-11-26 |
| dsa/dsa-15 (DP) | "Buy/Sell + Transaction Cap" (learn[224]) and "Stock IV" (learn[233]) | returns `ahead[0][K]` | should return `ahead[1][K]` (on [3,3,5,0,0,3,1,4], K=2: gives 9, correct answer 6) | DSA notes agent, 2026-11-27 |
| dsa/dsa-15 (DP) learn[224], [233] | Stock III / Stock IV (rolling) | returns `ahead[0][K]` | `ahead[1][K]` (Stock III [3,3,5,0,0,3,1,4] → 6 not 9; Stock IV [2,4,1], k=2 → 2 not 4) — verified by reviewer | review agent, 2026-11-27 |
| dsa/dsa-15 learn[98] | Ninja's Training (rolling) | seeds `prev[a] = points[0][a]` | seed with the best of the OTHER two activities (as the table version does); returns 9 instead of 11 | review agent, 2026-11-27 |
| dsa/dsa-15 learn[242] | Stock with fee | `hold = Long.MIN_VALUE` then `-prices[i] + hold` overflows | start `hold` at 0 → correct answer 8 | review agent, 2026-11-27 |
