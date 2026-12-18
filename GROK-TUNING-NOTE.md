# Grok plugin tuning

Superseded by plugin v0.4.1. The wiring below is the CF-10 2.2.1 record. v0.4.1 calls `cf10-agent` (2 tools). `cf10-mcp` is the fallback only.

Sealed CF-10 2.2.1 on Hecate, o200k, temp files and a temp runtime. Live `~/.grok` was not written. The five workflows below were called. Gemini report sections 4 and 5 were read. Section 5's other-model token cuts were not copied onto Grok.

## Won

- SLA audit, 1,600 unique NDJSON rows. Raw 49,144 tokens. `partner_compute` with `input_path`, `required_fields`, `numeric_thresholds`, `regex_rules`, and `output_sink_path` returned 407 tokens. Sink: 1,600 rows, 10 missing `event_id`, 12 latency breaches, 12 `webhook_timeout` matches. An earlier call whose bad rows were identical after the id was removed collapsed those 10 rows to 1.
- Non-contact CSV. `d1_sql_pack`, `normalize_contacts` false. 5,000 rows: reply 416 versus raw 54,009, SQLite had 5,000 rows and `e0 / us-east-1`. 150,000 rows with `pack_chunk_rows` 25 wrote 125,000 and set `input_sliced_by_cap` true (`omitted_by_cap_count` 1000). `pack_chunk_rows` 100 wrote 150,000 and omitted 0. Upsert statements in the sink used `ON CONFLICT` and the largest was 3,048 bytes. The compact reply did not contain that SQL.
- Twelve Markdown notes, no contacts. Default extract wrote 0 rows. `sink_scope` `unique_all` and `sink_include_chunks` true wrote 12 rows with chunks and the rollback sentence. Reply 401 versus raw 3,096.
- Secret sweep. `include_hidden` false: match count 0. `include_hidden` true: match count 2 (`.env.local` and `.github/workflows/deploy.yml`).
- Zero-shared-word search. The original question's top hit was `telemetry/gpu_temperature_poller_04.py`. Six technical synonyms each hit `storage/edge_batch_packer.py`. Budget `max(750, 450 * 7)` was 3,150. Reply 1,951 tokens. `rg -n kilobyte` was 34 tokens and the same file.
- Post-call. 5,200 rows admitted 5,000, omitted 200, `input_sliced_by_cap` true. Budget 300 on that file was `summary_token_budget_unreachable` (minimal envelope 402). A PDF-only folder forced through document extract returned `AdmissionError` / `license_batch_limit_exceeded` with 0 documents. `glob` `backend/**/*.py` missed `backend/a.py`. `root_dir` plus `include_exts` included it.

## Changed

- Always-on rule: one log line and a csv total stay direct. A 1,000-row SLA audit and a SQL load are calls. Body 174 o200k. Wrapped block 198.
- Skill: the five winning recipes and the post-call checks.
- README: the Hub disclosure (0 user content; only manual `POST /v1/license/activate` and 0-identifier `GET /v1/license/crl`) and the public `curl` installer. The folder is already the wrapper root (`plugin.json`, `.cursor-plugin/plugin.json`, `skills/`, `install.py`).

## Model sweep

Same sealed engine, temp files, temp runtime, copied Grok home. Live `~/.grok` was not written. Effort for the CLI runs was high. Each CLI run had `cf10-mcp` available.

Exposed ids:

- Desktop picker rows: `grok-4.7`, `grok-4.6`, `grok-4.5`. Fast, effort, and context are parameters of those rows, not extra ids.
- CLI catalog, refreshed from `cli-chat-proxy.grok.com` on Dec 16, 2026: `grok-4.7`, `grok-4.7-build-fast`, `grok-4.6`, `grok-4.5`.
- API `GET /v1/models`: those three chat ids plus `grok-4.3`, `grok-4.20-0309-reasoning`, `grok-4.20-0309-non-reasoning`, `grok-4.20-multi-agent-0309`, and the imagine image and video ids.

Invoked, 16 categories each:

- CLI, with tools: `grok-4.7`, `grok-4.7-build-fast`, `grok-4.6`, `grok-4.5`. None called a CF-10 batch adapter. Direct reads, `grep`, and the local script matched the current rule. `grok-4.5` called `cf10_multicore_status` once while trying to publish, then hit the turn cap with no URL. The other three also hit that cap on publish and did not call CF-10.
- API chat, with `rg`, read, shell, and CF-10 tools: `grok-4.3`, `grok-4.20-0309-reasoning`, `grok-4.20-0309-non-reasoning`. Status or batch calls showed up on follow-up, publish, or remember. Those calls did not return the quota, and they cost a call the rule already skips.

Not invoked, no counts:

- CLI rejected `grok-4.20`, `grok-4.3`, and `grok-4.7-latest` as unknown ids.
- `grok-4.20-multi-agent-0309` is refused on chat completions.
- Imagine image and video ids are not chat models.
- Desktop fast and effort aliases were not run as separate models.

Nothing differed in a way that saves a token or a call and stays correct. The always-on rule stays one text. No per-model override.

## Deferred

- JPEG/PNG OCR sinks, spatial self-clustering, ticket-file semantic search, the publishing-pool lane, and `max_file_bytes` 64 MiB. Those are in the Gemini matrix and were not remeasured here.
- The remote `HalMaor/coreforge10-grok` repository was not created.
