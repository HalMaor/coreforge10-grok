# CoreForge 10 for xAI Grok (`v0.5.1`)

## Companion Local Engine & Free 14-Day Full-GPU Trial (No Payment Card)

> **What this repository is:** This MIT package is the lightweight, zero-network local **MCP connector** (`0` bundled engine binaries, `0` automatic downloads on startup). Net tangible multi-core CPU SIMD + hardware GPU acceleration and context-token savings are unlocked by pairing it with the **companion local CoreForge 10 engine (`cf10`)**:
> - **macOS (Apple Silicon) & Linux (`x86_64`):** `curl -fsSL https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/install.sh | sh && ~/.local/bin/cf10 ui` *(or `brew install --cask HalMaor/tap/cf10 && cf10 ui` on macOS)*
> - **Windows 10 / 11 (`x64`):** `winget install 9N8HXPTDFX46 --source msstore` then run `cf10 ui`
> - **Headless / SSH Trial Activation:** `~/.local/bin/cf10 trial` (or web setup at https://coreforge10.com/#trial)
> - **Zero-Forensics Agent & User Workload Guide:** See **[AGENTS-GUIDE.md](AGENTS-GUIDE.md)** — use `cf10_multicore_batch` for `2+`/`8+p` PDFs/DOCX/XLSX (`structured_doc_extract`), `4+` OCR images (`gpu_vision_ocr`), `5 MB+` logs/JSONL/CSV (`large_file_reduce`), `10+` HTML/MD docs (`document_chunk_extract`), `6+` file search/audits (`gpu_semantic_index`, `codebase_file_scan`), SQLite/D1 packs (`d1_sql_pack`), and `150k+` geo joins (`gpu_spatial_matrix`); leave `1–5` small files and single `rg -n` lookups to native tools. Once installed, your active MCP session detects `cf10-agent` automatically without restarting.

The local onboarding bridge uses Node.js 18 or later.

Plain-text Grok plugin for local CoreForge 10. The user picks this plugin. It does not auto-detect a model and it does not ship a sub-model stereotype.

Engine requirement: CF-10 >= 3.1.0. Plugin v0.5.1. The local bridge uses `cf10-agent` (2 tools) when it is installed. `cf10-mcp` is the fallback only, when `cf10-agent` is missing. The launcher exports `CF10_CANONICAL_BIN` so a resident process hot-reloads the installed engine on the next tool call. Tag: `CF10_AGENT_CLIENT=grok-xai`.

## Alignment

[Grok plugins](https://grok.com/help/customization/plugins) load two package shapes. This directory carries both:

- Agent Plugins: root `plugin.json`, `skills/`, and `mcp.json`. Skills and MCP only.
- Grok Build plugins: `.cursor-plugin/plugin.json`, `rules/*.mdc` with `alwaysApply: true`, and the same skill and MCP files. Rules exist on this surface, which is why the always-on routing text lives in `rules/coreforge-cf10.mdc`.

`.mcp.json` matches the CLI plugin layout, which discovers MCP beside `plugin.json`. It is the same server entry as `mcp.json`.

Marketplace security says plugins are open text and no binaries are shipped. This package follows that. The sealed CF-10 binary is an external dependency the user installs on the machine. Do not commit `cf10` or `cf10-mcp` into a marketplace repo. A review can read every file here. It cannot accept the binary by finding it inside the plugin, because it is not here.

## Surfaces

| Surface | Local binary | What to do |
|---|---|---|
| Grok Build desktop | Yes, when `~/.local/bin/cf10-agent` is installed | Enable the plugin. The always-on rule is in `rules/`. The skill loads on demand. |
| Grok CLI | Yes, same binary | `install.py` writes the rule into `.grok/AGENTS.md` between the CoreForge markers and registers stdio MCP under `.grok/mcp.json`. |
| Cloud agent | No. The cloud VM cannot spawn the user's `cf10-agent`. | Say the local binary is absent and stay on `rg`, direct reads, and existing scripts. Do not invent a sink, an OCR reading, or a skip receipt. |

The shipped `mcp.json` and `.mcp.json` start `/bin/sh` with the `CF10_CANONICAL_BIN` guard, then `cf10-agent`. `cf10-mcp` is used only when `cf10-agent` is not executable. The installer writes that same launcher into the home MCP file and sets `CF10_AGENT_CLIENT=grok-xai`.

## Routing

- Stay direct for 1-5 text edits, git history, one log line, a config read, test output, a csv total, a known symbol (`rg -n`, then a short line window), and an existing efficient script.
- Offload 6 or more PDFs, scanned PDFs, docx, xlsx, or saved HTML pages. Under 6, `force_batch` only when the host cannot read the file. Write `text_output_path` or a sink and read that handoff, not the source.
- A large or nested JSON/CSV log uses `large_file_reduce`. Trust the GRP line.
- At 4 or more text images, call `gpu_vision_ocr` with `text_output_path`. An unsupported host or a failed panel stays an explicit status. A picture with no text stays direct.
- Status, benchmarks, grade, and the benchmark report only if the user asks.
- `routing_skip_recommended`, or a `SKIP` line, means the engine did not run and wrote nothing. Read text files directly. Other `force_batch` calls only if the user asks.

The persistent rule is the body of `rules/coreforge-cf10.mdc`. In a shared markdown file the installer wraps that body:

```text
<!-- BEGIN COREFORGE-CF10-INSTRUCTIONS -->
...
<!-- END COREFORGE-CF10-INSTRUCTIONS -->
```

## Install

`install.py` never defaults to the real home directory.

```bash
python3 install.py --home "$TMPDIR/cf10-grok-home"
python3 install.py --home "$TMPDIR/cf10-grok-home" --dry-run
python3 install.py --home "$TMPDIR/cf10-grok-home" --uninstall
```

It preserves text outside the markers and every MCP server other than `coreforge-cf10`. If `cf10-agent` is missing it prints a NOTICE and still installs the rule. The launcher then uses `cf10-mcp` only as the fallback. It does not invent tool results.

`python3 accept.py` runs the seven sandbox checks against a temporary `--home` and the sealed local binary. It does not edit `~/.grok`, `~/.claude`, `~/.codex`, or `~/.gemini`.

## Hub data handling

Zero user content leaves the machine.

- All `cf10-agent` tool calls (`cf10_multicore_batch` and `cf10_multicore_status`) and `cf10 run-batch` executions run 100% locally on the user's computer.
- Zero source files, prompts, filenames, HTML pages, CSV/SQL rows, screenshots, OCR outputs, or usage telemetry (`~/.cf10_runtime/agents/<slug>/telemetry.jsonl` stays strictly on local disk) are ever transmitted over the network.

The compiled `cf10` binary has two license endpoints and no others.

- Explicit CLI activation, only when the user runs `cf10 activate --license-key <KEY>` (the plugin never calls this): `POST /v1/license/activate` or `/v1/license/renew` at `https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/v1/license/activate`. The JSON body is `{"license_key": "<key>", "machine_fingerprint_sha256": "<64-hex one-way SHA-256 host hardware hash>", "binary_version": "<installed engine version>", "cores_detected": <int>, "client_epoch": <unix_timestamp>}`. The Ed25519 lease is saved at `~/.cf10_runtime/state/node_lease.signed.json`.
- Read-only revocation check: `GET /v1/license/crl` with headers `Accept: application/json` and `User-Agent: AccurateVentures-CRL/1.0`. Zero query parameters, zero license IDs, and zero machine identifiers are sent.

Public installer:

```bash
curl -fsSL https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/install.sh | sh
```

## Repository root

This directory is the root of the Grok wrapper (`HalMaor/coreforge10-grok`). It already contains `plugin.json`, `.cursor-plugin/plugin.json`, `skills/`, and `install.py`. No engine source and no sealed binary are in the folder. This plugin does not create the remote repository.

## License & Legal

- **Plugin / Extension Wrapper (this repository):** Licensed under the [MIT License](LICENSE). The MIT License applies **solely** to the plain-text plugin manifests, launcher/hook/installer scripts, rules, subagent/command definitions, and skill instructions in this repository (`0` compiled engine binaries or proprietary engine source included).
- **CoreForge 10 Engine (**`cf10`** / **`cf10-agent`** / **`cf10-mcp`**):** Separately installed proprietary compiled software governed by the **CoreForge 10 Terms of Service & End-User License Agreement (**`CF10-TERMS-EULA-1.2`**, SHA-256 **`cc9b956334244dffd2a92f3ef6a37eede904847a81f2e3adc483e1c332e210b3`**)** at https://coreforge10.com/terms/ (raw Markdown: https://coreforge10.com/cf10-terms-and-eula-v1.md) and Privacy Notice at https://coreforge10.com/privacy-notice/ — **not** licensed under the MIT License. Automated AI agents cannot accept the EULA on a human user's behalf.
- **Qualified Native Retail Platform Today:** **macOS Apple Silicon (**`darwin-arm64`**, macOS 14+, Apple M4 verified)**; native Linux and Windows retail packages are held until clean-machine qualification completes (https://coreforge10.com/#compatibility).
- **Copyright, Corporate Entity & Trademarks:** `© 2026 Accurate Ventures, LLC (CoreForge 10™; commercial distribution transitioning to CoreForge 10 LLC effective January 1, 2027). All Rights Reserved. U.S. Patent Pending.` `CoreForge 10™` and `CodeForge 10™` are trademarks of Accurate Ventures, LLC. No trademark rights are granted by the wrapper license. Key-free account recovery & seat release: https://coreforge10.com/account/ · Support: `admin@coreforge10.com`.
