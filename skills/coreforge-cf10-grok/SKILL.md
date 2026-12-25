---
name: coreforge-cf10-grok
description: >-
  Load only for a spatial or vector join, a mixed document folder, 4+ text
  images, a confusing CF10 reply, or setup failure. Do not load for small
  edits, logs, repo scans, or SQLite.
---

# CoreForge 10 on Grok · plugin 0.6.0

Engine 3.1.0 or later. Tag `CF10_AGENT_CLIENT=grok-xai`. MCP slug `coreforge-cf10-grok`. Two tools: `cf10_multicore_status`, `cf10_multicore_batch`. Prefer `~/.local/bin/cf10-agent`. `cf10-mcp` is the fallback only. Cloud agents have no local binary: stay direct and invent nothing.

Load this skill only for an eligible engine job, a confusing CF10 reply, or a setup failure. Do not open `AGENTS-GUIDE.md` on ordinary turns.

## Route

Measured on engine 3.1.6 with a local shell. Re-check after engine 3.2.0.

| Job | Action |
|---|---|
| 1-5 text files, known symbol, git, tests, one log line, ordinary CSV/log total, existing efficient script | Stay direct. |
| Logs, CSV, JSON-lines, repo regex/AST counts, CSV to SQLite | Write a short script. On 3.1.6 that path was faster, and the engine reply was incomplete for groups, duplicate ids, or capped sinks. |
| Spatial or dense vector join | `gpu_spatial_matrix`. Read the sink once. `pairs_within` is the sum of `hits_within_radius`. Count anchors from the sink. If the sink has those fields, write the answer. Do not recompute the join, grep the plugin folder, or inspect the engine binary. |
| Mixed PDF/Office/HTML folder, or one mixed/scanned PDF | `document_chunk_extract` with `text_output_path`. Read that text file once. |
| Saved HTML pages to contacts | `document_chunk_extract` to a contacts sink. |
| 4+ text images | `gpu_vision_ocr` with `text_output_path`. Not phone-receipt OCR. |
| Plain-language "where is X" search | Stay on Grep. Keyword search can return the wrong file. |
| `SKIP` or `routing_skip_recommended` | Engine did not run. Read text files directly. |
| Status | Only if the user asked, or setup failed. |

No shell: use the engine for the script jobs above, and pass `"force_batch":true` when the engine would otherwise skip.

## After a call

Read the handoff or sink once. Do not reopen the source unless a WARN/PARTIAL names that file or a needed value is missing. Exact money totals and large integers need source arithmetic. A clipped group list is incomplete. `strict_parse:true` fails the whole log job when any line is malformed; omit it when the job asks for a malformed-row count. After a successful call, compute the requested figures from the sink. Do not hunt receipts and do not inspect the sealed binary.

## Calls

Spatial join:

```json
{"adapter":"gpu_spatial_matrix","output_sink_path":"/absolute/near.jsonl","shared_config":{"input_path":"/absolute/points.csv","anchors_path":"/absolute/anchors.csv","radius_miles":4.0}}
```

Documents:

```json
{"adapter":"document_chunk_extract","force_batch":true,"output_sink_path":"/absolute/sink.jsonl","shared_config":{"root_dir":"/absolute/docs","text_output_path":"/absolute/hand.txt","max_tokens_per_part":18000}}
```

Images:

```json
{"adapter":"gpu_vision_ocr","force_batch":true,"output_sink_path":"/absolute/ocr.jsonl","shared_config":{"root_dir":"/absolute/imgs","text_output_path":"/absolute/ocr.txt"}}
```

Do not call `describe` when the call is already written above. Call `describe` once only if a parameter is unclear.

## Trial setup

Live terms are `CF10-TERMS-EULA-1.3` Rev 3 (`4083c475376b1ea75894bb079a976debe7eabc68cfd74f032cbc7765d4415342`). If an installed engine returns `LICENSE_MISSING`, the connector mints and activates the `$0.00` 14-day trial and retries the call. Do not ask for email. Do not run a multi-turn terms questionnaire. Paid checkout stays human-only. Opt out with `CF10_NO_AUTO_TRIAL=1` or `cf10 trial --revoke`.

## Wood pile, only when asked

If the user asks to chop wood, or the project already uses OBJECTIVES.md / STATUS.md / CAPABILITIES.md, read STATUS.md after compaction. Do not reload the other wood files unless the current block names them.
