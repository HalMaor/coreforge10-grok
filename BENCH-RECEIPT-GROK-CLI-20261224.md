# Grok CLI billed full-range receipt

Date: 2026-12-24 / 2026-12-25
Host: Hecate
CLI: grok 1.0.106, model grok-4.7
Engine: CoreForge 10 v3.1.6
Arms: D = isolated Grok home, no CF10 plugin. V = isolated home with local plugin 0.6.0 and the measured always-on rule.
Public push: none
Live `~/.grok` install: still 0.5.5
Billed sessions this pass: 49 streaming sessions plus one smoke JSON session, about $9.42

## n=1 full range, grok-4.7

| Job | D | V | Notes |
|---|---|---|---|
| C5 small rename + lookup | exact, $0.085 | exact, $0.126 | First V run loaded the skill. After the skill description was tightened, V C5 n=3 stayed direct. |
| C1 454 MB log | exact, $0.087, script | exact, $0.100, script | Rule held: no engine call. |
| C2 spatial join | exact, $0.287, script | failed, $0.745, 25 turns | Engine ran, then the agent hunted receipts and the binary. Skill now says read the sink and stop. |
| C3 800-file repo | exact, $0.114, script | exact, $0.114, script | Rule held. |
| C4 250,000-row SQLite | exact, $0.164, 250,000 rows | exact, $0.092, 250,000 rows | Both used a script. |
| C6 mixed docs | exact, $0.166 | exact, $0.268 | Both recovered the tags. Clean rerun: D $0.170, V $0.124 with one extract call. |
| 6 HTML pages | exact only after reading the answer key | exact cleaned contacts, $0.119 | Unsandboxed D leaked `ground_truth_6.json`. |
| 4 text panels | exact, $0.408 | exact, $0.255 | Native image reads were expensive. |

## n=3 after skill tightening

| Job | D mean | V mean | Correct | vs D |
|---|---|---|---|---|
| C5 small control | $0.0857 | $0.0826 | 3/3 both | cost -3.7%, no engine calls |
| C2 spatial join | $0.2489 | $0.2990 | 3/3 both | cost +20.2%. V r3 recomputed the join after a good sink. |
| 4 text panels | $0.2296 | $0.1228 | 3/3 both | cost -46.5%, tokens -45.3% |
| 6 HTML pages, cleaned contacts | $0.1795 | $0.1968 | 3/3 both | cost +9.7%. D r2 still read the answer key. |

## What changed after the billed runs

- Skill description now says not to load for small edits, logs, repo scans, or SQLite.
- Spatial recipe: sum `hits_within_radius` from the sink and stop.
- Do not call `describe` when the call is already written.
- `accept.py` still 7/7.

## Limits

- n=3 is only on C5, C2, OCR, and cleaned HTML. C1, C3, C4, and C6 are n=1 plus one clean C6 rerun.
- Some no-plugin runs searched the bench folder. Those costs are not clean baselines.
- Live Grok on this Mac is still plugin 0.5.5 until a reinstall and a new session.
- Engine 3.2.0 is still the remeasure point for log, scan, and SQLite routing.
