---
name: coreforge-cf10
description: >-
  Call local CoreForge 10 (CF-10 >= 2.2.1) through stdio MCP cf10-mcp when a
  batch is at or above the routing baseline. Use for 6 or more pages, a SQL
  load, 4 or more text screenshots, a 5-page dirty-HTML extract, or a long
  document question whose words appear in the files. `rg -n` the phrase
  before a semantic call. Do not use for a pasted file, a change, a command,
  a comparison, publishing, a memory, one image, a spreadsheet already in
  the chat, a decision, edits, git history, logs, config reads, test output,
  a csv total, a picture with no text, a repeated call, or a status,
  benchmark, grade, or benchmark-report the user did not ask for.
---

# CoreForge 10 on Grok

The user selected this plugin. Do not auto-detect a model and do not apply an unmeasured sub-model stereotype. Every CF-10 process uses `CF10_AGENT_CLIENT=grok-xai`.

## Surfaces

- Desktop and CLI, on a machine where `~/.local/bin/cf10-mcp` exists: call that stdio server. The CLI is `~/.local/bin/cf10`.
- Cloud agents have no local binary. If `cf10-mcp` is missing, say so and stay on direct tools. Never invent a batch result.
- This package is plain text. The sealed binary is an external install, not a file in the plugin.

## Routing

| Situation | Action |
|---|---|
| Known symbol | `rg -n`, then a short line window. Do not call CF-10. |
| Existing efficient script | Run that script. Do not call CF-10. |
| 5 or fewer known files | Read them directly. |
| Multi-file edit, one log line, config read, git history, test failure, csv total | Stay direct. The batch reply omitted the line, the subject, the diff, or the total. |
| 1,000 or more NDJSON or CSV SLA rows | `partner_compute` with `input_path`, `required_fields`, `numeric_thresholds`, `regex_rules`, and `output_sink_path`. |
| 6 or more pages, or a SQL load | `cf10_multicore_batch` and a complete sink. Non-contact CSV uses `d1_sql_pack` with `normalize_contacts` false. Above 125,000 rows pass `pack_chunk_rows` 100. |
| Question, lookup, summary, or a repo path whose phrase is in the files | `rg -n` first. On three quotas, `rg` returned every line (163 tokens) and semantic search returned one (547). |
| 5 dirty HTML pages | `document_chunk_extract` with `force_batch`. The unforced call skips. |
| 4 or more text screenshots | `gpu_vision_ocr` when Vision is supported. Otherwise keep `UNSUPPORTED` or `FAIL`. A picture with no text stays direct. |
| Same question again, or a fresh session after compaction | Reuse the reply or the retained rule. Do not call status to recover routing. |
| Plain question that shares the file's words | `rg -n` the phrase. Semantic search is the later step only when `rg` has no hit. A paraphrase with none of the file's words returned none of the quota lines. |
| Plain question with no shared words | Stay direct. The measured top hit was the wrong file. |
| Short contact list, partner JSON, or a short point list | Stay direct. The capped summary was larger than the file, or it omitted the finding. |
| Distance join at the measured 1,000-pair run | `gpu_spatial_matrix`. A 995-pair run skipped. |
| Status, benchmarks, grade, benchmark report | Call only if the user asked. |
| `routing_skip_recommended` | The call did not run and wrote nothing. Read the files directly. `force_batch` only for the measured HTML case, or if the user asks. |

Load this skill for argument shapes. The always-on rule stays the short routing text.

## Measured workflows

Hecate, sealed CF-10 2.2.1, o200k, temp files. These calls won. Recipes that were not remeasured here stay out.

SLA audit, 1,600 unique NDJSON rows. Raw file 49,144 tokens. `partner_compute` reply 407 tokens. The sink had 1,600 rows, 10 missing `event_id`, 12 latency breaches, and 12 `webhook_timeout` matches.

```json
{
  "adapter": "partner_compute",
  "shared_config": {
    "input_path": "/absolute/events.ndjson",
    "required_fields": ["event_id", "route", "latency_ms"],
    "numeric_thresholds": {"latency_ms": 500},
    "regex_rules": {"sla": "webhook_timeout"},
    "max_summary_tokens": 700
  },
  "output_sink_path": "/absolute/sla.jsonl"
}
```

Identical rows with the id removed collapsed to one sink row on an earlier call. Keep a distinguishing field on each event.

Non-contact CSV. `normalize_contacts` false. 5,000 rows: reply 416 tokens versus 54,009 raw, SQLite `events` had 5,000 rows and `e0 / us-east-1`. 150,000 rows with `pack_chunk_rows` 25 wrote 125,000 rows, `admitted_count` 5,000, `omitted_by_cap_count` 1000, `input_sliced_by_cap` true. The same file with `pack_chunk_rows` 100 wrote 150,000 rows and omitted 0. Upsert SQL in the sink was `ON CONFLICT ... DO UPDATE` and the largest statement was 3,048 bytes. The compact reply did not contain `ON CONFLICT`; read the sink.

```json
{
  "adapter": "d1_sql_pack",
  "shared_config": {
    "input_path": "/absolute/events.csv",
    "table": "events",
    "columns": ["event_id", "region", "latency_ms"],
    "conflict_mode": "upsert",
    "conflict_target": ["event_id"],
    "normalize_contacts": false,
    "pack_chunk_rows": 100,
    "max_summary_tokens": 500
  },
  "sqlite_sink_path": "/absolute/events.sqlite",
  "output_sink_path": "/absolute/upsert.jsonl"
}
```

Twelve Markdown notes, no contacts. Default extract wrote 0 rows. `sink_scope` `unique_all` and `sink_include_chunks` true wrote 12 rows, chunks included, and the rollback sentence was in the sink. Reply 401 tokens versus 3,096 raw.

Secret sweep, eight files including `.env.local` and `.github/workflows/deploy.yml`. `include_hidden` false returned match count 0. `include_hidden` true returned match count 2.

Zero-shared-word search on the 80-file fixture. The original question's top hit was `telemetry/gpu_temperature_poller_04.py`. Six technical synonyms each returned `storage/edge_batch_packer.py`. Budget `max(750, 450 * len(queries))` was 3,150 and the reply was 1,951 tokens. `rg -n kilobyte` was 34 tokens and the same file. Use `rg` when one synonym is a literal string. Send the expanded `queries` list when `rg` of the user's words returns nothing.

## Post-call checks

- `input_resolution.input_sliced_by_cap` true, or `omitted_by_cap_count` above 0, means the 5,000-item cap dropped the tail. A 5,200-row file admitted 5,000 and omitted 200. Shard the input. A `max_summary_tokens` of 300 on that file returned `summary_token_budget_unreachable` with a minimal envelope of 402. Raise the budget before treating `ok: false` as an empty audit.
- A PDF-only folder forced through `document_chunk_extract` returned `AdmissionError: items must contain 1..5000 records` and `license_batch_limit_exceeded`. That is 0 resolved documents, not a dead license. A scan that names only `only.pdf` and skips below 6 files is the same empty-extension case. Use a native reader for PDF, audio, and video.
- Scope a subdirectory with `root_dir` set to that directory plus `include_exts`. `glob` `backend/**/*.py` included `backend/nested/b.py` and missed `backend/a.py`. `root_dir` `.../backend` plus `include_exts` `[".py"]` included the direct child.
- Hidden secret scans need `include_hidden` true. Non-contact Markdown needs `sink_scope` `unique_all`. Chunk text needs `sink_include_chunks` true. CSV loads above 125,000 rows need `pack_chunk_rows` 100.

## Jobs outside the signed rows

Hecate, sealed CF-10 2.2.1, o200k, temp files and a temp runtime. Every job below was called.

| Job | Direct | CF-10 | Decision |
|---|---|---|---|
| Edit 8 files, rename `charge_invoice` | `rg -n` 150 tokens, 3 lines | scan 312, count 3, line text absent | Direct |
| 8 logs, one `disk full` error | `rg -n` 69, line present | scan 314, error text absent. Raw logs 6,079 | Direct |
| 4 dependency and config files | read 75, `react`, `flask`, and `zod` present | skip 119, names absent | Direct |
| Two git commits | `git log` 25, both subjects | scan 107 and `cf10 run-batch` 406, subjects absent | Direct |
| One failing pytest | output 152, assertion present | skip 108, diff absent | Direct |
| 8 markdown guides, fact in `guide_6.md` | full text 14,596 | extract 399, fact absent, sink empty. Semantic 553, top file had the fact, that file 1,786 | Semantic, then that file |
| 40-row csv, total 1,180 | sum script 23 tokens plus the answer | `d1_sql_pack` 319, 40 rows loaded, total absent | Script for a total. SQL load only when the table is the goal |
| 4 text images, not the demo panels |  | OCR 482, 4 of 4 phrases | Call |
| 4 images with no text |  | OCR 460, empty text | Direct |
| Same scan again, then a new symbol | new symbol `rg` 250 | 314 then 312, then 312 | Do not repeat a call. New symbol stays on `rg` |
| Fresh process after the session was compacted to one line | retained rule 195, `rg -n` still present | status 1,311, routing text absent | Keep the rule. Do not call status to recover it |

## Session categories

Same engine, temp files. `rg` is ahead of semantic search when the phrase is in the question.

| Category | Direct | Call | Decision |
|---|---|---|---|
| Ask a question with the phrase | `rg` 55, line had the quota | semantic 389, also the right file. Status 1,315 did not answer a question with no files | Direct `rg` |
| Paste a file | paste 18, function present | skip 107, body absent | Direct |
| Ask for a change | `rg` 6, line present | scan 72, body absent | Direct |
| Ask to run something | script output 8, `RUN-OK total=1180` | `cf10 run-batch` 103, output absent | Run the command |
| Look something up | `rg` 55, the quota sentence | scan 74, sentence absent | Direct `rg` |
| Ask for a summary of three quotas | `rg` 163, all three lines | semantic 547, only the beta line. Extract 312, no quota sentence | Direct `rg` |
| Ask for a comparison | both files 14, both numbers | skip 103, numbers absent | Direct |
| Ask to publish |  | tool list has no publish tool. Status 1,315, no URL | Do not call |
| Ask to remember | 4-token note has the phrase. The rule a new chat reads does not | grade 124 wrote a grade file, not the rule | Do not call grade |
| Follow up in the same chat | reuse the earlier `rg`, 0 extra | second scan 73 | Do not repeat |
| Start a fresh chat | new process, no session file, rule 200 tokens, `rg -n` present |  | Do not call status |
| Attach one image |  | skip 106, text absent | Direct |
| Attach a spreadsheet | csv 245, rows present, total 1,180 | SQL call 71, total absent | Direct |
| Point at a repo | `rg` 55, quota present. README 18, quota absent | semantic 388, quota present | Direct `rg` |
| Point at a log | `rg` 11, `disk full` present. Raw log 8,004 | skip 107, line absent | Direct `rg` |
| Ask for a decision | rule text has `Stay direct` | scan 75, that sentence absent | Use the rule |

## Measured surface

Hecate, sealed `cf10-mcp` 2.2.1, o200k, runtime root in a temp directory. These calls do not add a new threshold.

| Tool or adapter | This run | Decision |
|---|---|---|
| `tools/list` | 540 tokens. The schemas below are that list. | Do not call it to discover tools. |
| `cf10_multicore_status` | 1,312 tokens. Version 2.2.1. | Only if the user asks for topology, seal, or license. |
| `document_chunk_extract` | 5 pages skipped, no sink, raw 17,611. `force_batch` wrote a sink that matched ground truth at 491 tokens. 6 pages ran unforced at 494 versus 21,133 raw. | Call. Force the 5-page extract. |
| `codebase_file_scan` for a known name | `rg -n` was 41 tokens and the right line. The scan was 317 and found the same file. | Stay on `rg`. |
| `gpu_semantic_index` | Shared-word question: top file `security/offline_trial_guard.py` at 564 tokens. Zero-overlap question: top file `telemetry/gpu_temperature_poller_04.py` at 564 tokens, the wrong file. | Call only when the question shares the file's words, then read that file. |
| `gpu_vision_ocr` | 3 screenshots skipped. 4 ran, `panels_ok` 4, 684 tokens. | Call at 4 or more. |
| `property_contact_etl` | 5 rows skipped, raw 372. 6 rows ran, summary 489 versus file 444, and the sink phone was `+15612201000`. 25 rows: summary 484 versus file 1,854, 25 sink rows. | Do not call 6 rows to save tokens. Call when the file is the measured 25-row size or larger and the user wants the normalized file. |
| `d1_sql_pack` | 5 rows skipped. 6 rows wrote 6 SQLite rows and `contact0@parcel-domain-0.net`, summary 419 versus file 444. 25 rows: summary 416 versus 1,854, 25 table rows. | Call at 6 or more rows when the user wants the database. |
| `partner_compute` | 5 rows skipped. At 6, 30, 100, and 400 rows the summary stayed about 400 tokens and did not mention the missing email. The sink had it, and the sink was larger than the file at every size (30 rows: sink 6,495 versus file 1,131). | Stay direct. Read the JSON. |
| `gpu_spatial_matrix` | 6 points and 1 anchor: correct nearest, summary 673 versus raw 232. 5 points and 199 anchors (995 pairs) skipped. 5 points and 200 anchors (1,000 pairs) ran, nearest was `a0`, summary 638 versus raw 5,297. Forcing the 995-pair job was also correct at 630 versus 5,261. Forcing 5 points and 1 anchor was 635 versus 197. | Call the 1,000-pair join. Stay direct on a short point list. |
| `cf10_db_write_benchmark` | 747 tokens. A timing report, not the user's rows. | Only if the user asks for the benchmark. |
| `cf10_gpu_benchmark` | 882 tokens. A timing report, not the user's distances. | Only if the user asks for the benchmark. |
| `cf10_pool_contention_benchmark` | 366 tokens. | Only if the user asks for the benchmark. |
| `cf10_grade_run` | 129 tokens and it wrote a grade into the sandbox runtime. | Only if the user asks to record a grade. |
| `cf10_benchmark_report` | Sandbox report 3,037 tokens. The live history report was 28,145 tokens. | Only if the user asks for the report. |
| Missing `cf10-mcp`, including a cloud VM | The spawn error was 22 tokens and no result. | Say the binary is absent and stay direct. Invent nothing. |

## Tool schemas

Live `tools/list` from sealed `cf10-mcp` 2.2.1. Seven tools.

### cf10_multicore_status

Status and topology. No arguments.

```json
{"name":"cf10_multicore_status","description":"Status & topology.","inputSchema":{"type":"object"}}
```

### cf10_multicore_batch

Tri-pool batch. `shared_config` carries `root_dir`, `glob`, `include_exts`, `input_path`, `regex_rules`, and `max_summary_tokens`. `output_sink_path` writes the complete `.jsonl` sink.

```json
{
  "name": "cf10_multicore_batch",
  "description": "Tri-Pool batch via shared_config (root_dir/glob or input_path, output_sink_path, max_summary_tokens).",
  "inputSchema": {
    "type": "object",
    "properties": {
      "adapter": {
        "type": "string",
        "enum": [
          "property_contact_etl",
          "document_chunk_extract",
          "codebase_file_scan",
          "partner_compute",
          "d1_sql_pack",
          "gpu_spatial_matrix",
          "gpu_semantic_index",
          "gpu_vision_ocr"
        ]
      },
      "pool": {"type": "string"},
      "items": {"type": "array"},
      "shared_config": {"type": "object"},
      "output_sink_path": {"type": "string"},
      "sqlite_sink_path": {"type": "string"},
      "return_all_items": {"type": "boolean"},
      "force_batch": {"type": "boolean"}
    },
    "required": ["adapter"]
  }
}
```

Dirty HTML. At 6 or more pages omit `force_batch`. At 5 pages the engine skips, so set `force_batch`:

```json
{
  "adapter": "document_chunk_extract",
  "shared_config": {"input_path": "/absolute/pages.json", "max_summary_tokens": 550},
  "output_sink_path": "/absolute/leads.jsonl",
  "force_batch": true
}
```

Check the sink value by value. Do not treat the compact reply as the full lead list.

Screenshots, 4 or more:

```json
{
  "adapter": "gpu_vision_ocr",
  "pool": "gpu",
  "shared_config": {"root_dir": "/absolute/panels", "include_exts": [".png"], "max_summary_tokens": 1600}
}
```

A pass names the checked fields. `adapter_status` of `UNSUPPORTED` or a `FAIL` panel stays explicit. Do not relabel a miss as unsupported.

Five or fewer known files, no `force_batch`:

```json
{
  "adapter": "codebase_file_scan",
  "items": [{"record": {"rel_path": "a.py"}}, {"record": {"rel_path": "b.py"}}],
  "shared_config": {"root_dir": "/absolute/repo", "regex_rules": {"def_fn": "def\\s+"}}
}
```

Expect `status` `routing_skip_recommended` and `executed` false, then read the files.

### cf10_db_write_benchmark

```json
{
  "name": "cf10_db_write_benchmark",
  "description": "SQLite/D1 benchmark.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "row_count": {"type": "integer"},
      "work_rounds": {"type": "integer"},
      "trials": {"type": "integer"}
    }
  }
}
```

### cf10_gpu_benchmark

```json
{
  "name": "cf10_gpu_benchmark",
  "description": "GPU/SIMD benchmark.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "points": {"type": "integer"},
      "anchors": {"type": "integer"}
    }
  }
}
```

### cf10_pool_contention_benchmark

```json
{
  "name": "cf10_pool_contention_benchmark",
  "description": "Contention benchmark.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "urgent_waves": {"type": "integer"}
    }
  }
}
```

### cf10_grade_run

Log a grade only when the user asked to record one.

```json
{
  "name": "cf10_grade_run",
  "description": "Log grade (1-10).",
  "inputSchema": {
    "type": "object",
    "properties": {
      "score_1_to_10": {"type": "number"},
      "letter_grade": {"type": "string"},
      "use_case": {"type": "string"},
      "notes": {"type": "string"},
      "wave_id": {"type": "string"}
    },
    "required": ["score_1_to_10", "use_case", "notes"]
  }
}
```

### cf10_benchmark_report

```json
{"name":"cf10_benchmark_report","description":"Benchmark report.","inputSchema":{"type":"object"}}
```

## Install

From this directory's parent:

```bash
python3 install.py --home /path/to/sandbox-home
python3 install.py --home /path/to/sandbox-home --dry-run
python3 install.py --home /path/to/sandbox-home --uninstall
```

`--home` is required so a run cannot edit the live `~/.grok` directory. The installer writes only under that home: the marked block in `.grok/AGENTS.md`, the `coreforge-cf10` key in `.grok/mcp.json`, and `.grok/rules/coreforge-cf10.mdc`.
