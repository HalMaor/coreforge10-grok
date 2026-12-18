---
name: coreforge-cf10
description: >-
  Call local CoreForge 10 v3.1.3 through stdio MCP cf10-agent (2 tools) when
  the batch is at or above the routing baseline. Use for 6 or more PDFs,
  scanned PDFs, docx, xlsx, or saved HTML pages, 4 or more text images, or a
  large nested JSON/CSV log. Use `cf10-mcp` only if cf10-agent is missing.
  Do not use for 1-5 text edits, a known symbol, an existing script,
  a pasted file, git history, one log line, a csv total, or a status call the
  user did not ask for.
---

# CoreForge 10 on Grok

Plugin v0.4.1. The user selected it. Do not auto-detect a model. Every CF-10 process uses `CF10_AGENT_CLIENT=grok-xai`. The launcher exports `CF10_CANONICAL_BIN` to the `cf10` beside the resolved launcher when that file exists and the variable is unset, so the next tool call hot-reloads a newer installed engine. An explicit launcher in another folder is not pulled back to `~/.local/bin/cf10`.

## Surfaces

- Desktop and CLI: call `~/.local/bin/cf10-agent`. It exposes `cf10_multicore_status` and `cf10_multicore_batch` only.
- If `cf10-agent` is missing, `cf10-mcp` is the fallback only. `cf10 run-batch` remains the CLI path when neither MCP binary is installed. On the measured 2,400-row nested log, that CLI JSON was 1,817 o200k and the agent line was 100 o200k with the GRP groups. Prefer the agent.
- Cloud agents have no local binary. Say so and stay on direct tools. Never invent a batch result.
- This package is plain text. The sealed binary is an external install.

## Routing

| Situation | Action |
|---|---|
| Known symbol | `rg -n`, then a short line window. Do not call CF-10. |
| Existing efficient script | Run that script. Do not call CF-10. |
| 1-5 text files, an edit, git, a config, a test, one log line, a csv total | Stay direct. |
| PDF, scanned PDF, docx, xlsx, saved HTML | At 6 or more, call. Under 6, `force_batch` only when the host cannot read the file. A `SKIP ... use=read_file` line is for text and code, not for a PDF. |
| 4 or more text images | `gpu_vision_ocr` with `text_output_path`. |
| Large or nested JSON/CSV log | `large_file_reduce`. Read the GRP line. |
| `routing_skip_recommended` or a `SKIP` line | The call did not run and wrote nothing. Read text files directly. Other `force_batch` only if the user asks. |
| Status, benchmarks, grade | Only if the user asked. |

## Do not read the source twice

The compact reply is not a second copy of the file. After a call:

- Do not open the source PDF, image, HTML, or log.
- A document reply names `text_output_path` and can omit the invoice number. Read that handoff. On the measured files the handoff held the invoice and the reply did not: vector PDF `INV-2026-4000` / `$540.00` (handoff 80 o200k, reply 65), scanned PDF `INV-2026-4001` / `$577.80` (82 and 66, source line `ocr`), docx `INV-2026-4002` / `$615.60` (105 and 67).
- Saved HTML, default reply, 6 pages: 578 o200k and the reply contained `owner.0000@florida-parcel-00.org`. The source was 21,080. Do not open the source. `wire_format` `compact` was 55 o200k and did not contain the address; then read the sink, not the pages.
- Nested log, 2,400 rows, 73,400 o200k. Agent reply 100 o200k: `AGG tot=2400 match=480 sum=99600.0` and `GRP api:160(avg=207.5) edge:160(avg=207.5) worker:160(avg=207.5)`. Do not open the log.
- Four text panels: reply 163 o200k, `OCR ok=4/4`, panel lines present. The text handoff was 312. Do not re-read the PNGs.
- Three Python files: `SKIP ... use=rg -n + read_file` at 21 o200k. `rg -n def alpha` was 4. Stay on `rg`.

## Calls

Documents. One binary file needs `force_batch` because the unforced call returns `SKIP ... items=1<6 use=read_file` and writes nothing.

```json
{
  "adapter": "document_chunk_extract",
  "force_batch": true,
  "output_sink_path": "/absolute/sink.jsonl",
  "shared_config": {
    "root_dir": "/absolute/one-doc",
    "include_exts": [".pdf"],
    "text_output_path": "/absolute/hand.txt"
  }
}
```

Use `structured_doc_extract` for a spreadsheet total. The measured xlsx reply said `AGG docs=1 ver=1 sum=USD:653.4`. The invoice number was in the handoff and the sink.

Saved pages, 6 or more, no `force_batch`:

```json
{
  "adapter": "document_chunk_extract",
  "output_sink_path": "/absolute/leads.jsonl",
  "shared_config": {"input_path": "/absolute/pages.json", "max_summary_tokens": 700}
}
```

Images:

```json
{
  "adapter": "gpu_vision_ocr",
  "output_sink_path": "/absolute/ocr.jsonl",
  "shared_config": {
    "root_dir": "/absolute/panels",
    "include_exts": [".png"],
    "text_output_path": "/absolute/ocr.txt"
  }
}
```

Nested log. Dotted fields work. `http.status` 503 grouped by `service`:

```json
{
  "adapter": "large_file_reduce",
  "output_sink_path": "/absolute/reduced.jsonl",
  "shared_config": {
    "input_path": "/absolute/events.jsonl",
    "filter": {"http.status": 503},
    "group_by": "service",
    "sum_field": "http.latency_ms"
  }
}
```

CLI fallback, same arguments, only when both `cf10-agent` and `cf10-mcp` are absent:

```bash
cf10 run-batch --adapter large_file_reduce --shared-config '{"input_path":"/absolute/events.jsonl","filter":{"http.status":503},"group_by":"service","sum_field":"http.latency_ms"}' --output-sink /absolute/reduced.jsonl --force-batch
```

## Tool schemas

Live `tools/list` from sealed `cf10-agent` with `CF10_AGENT_CLIENT=grok-xai`. Two tools. The compact result JSON is 214 o200k. Do not call `tools/list` to discover them.

### cf10_multicore_status

```json
{"name":"cf10_multicore_status","description":"Engine status, hardware GPU/CPU topology & license.","inputSchema":{"type":"object"}}
```

### cf10_multicore_batch

```json
{
  "name": "cf10_multicore_batch",
  "description": "Local CPU/GPU batch (shared_config.root_dir or input_path + output_sink_path; adapter='describe' for recipes).",
  "inputSchema": {
    "type": "object",
    "properties": {
      "adapter": {"type": "string"},
      "shared_config": {"type": "object"},
      "output_sink_path": {"type": "string"},
      "sqlite_sink_path": {"type": "string"},
      "wire_format": {"type": "string", "enum": ["json", "compact"]},
      "pool": {"type": "string"},
      "items": {"type": "array"},
      "return_all_items": {"type": "boolean"},
      "force_batch": {"type": "boolean"}
    },
    "required": ["adapter"]
  }
}
```

`adapter` on this build includes `describe`, `document_chunk_extract`, `structured_doc_extract`, `gpu_vision_ocr`, `large_file_reduce`, `codebase_file_scan`, `d1_sql_pack`, `gpu_semantic_index`, `gpu_spatial_matrix`, `partner_compute`, and `property_contact_etl`. Pass `adapter` `describe` once if a parameter is unclear. `wire_format` `json` returns the status object, including `routing_skip_recommended`.

## Install

```bash
python3 install.py --home /path/to/sandbox-home
python3 install.py --home /path/to/sandbox-home --dry-run
python3 install.py --home /path/to/sandbox-home --uninstall
```

`--home` is required. A run cannot edit the live `~/.grok` directory unless that path is passed. The installer writes the marked block in `.grok/AGENTS.md`, the `coreforge-cf10` server pointed at `cf10-agent`, and `.grok/rules/coreforge-cf10.mdc`.
