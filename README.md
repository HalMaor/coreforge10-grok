# CoreForge 10 for Grok

Plain-text Grok plugin for local CoreForge 10. The user picks this plugin. It does not auto-detect a model and it does not ship a sub-model stereotype.

Engine requirement: CF-10 >= 2.2.1, already installed as `~/.local/bin/cf10-mcp` (stdio) and `~/.local/bin/cf10` (CLI). Tag: `CF10_AGENT_CLIENT=grok-xai`.

## Alignment

[Grok plugins](https://grok.com/help/customization/plugins) load two package shapes. This directory carries both:

- Agent Plugins: root `plugin.json`, `skills/`, and `mcp.json`. Skills and MCP only.
- Grok Build plugins: `.cursor-plugin/plugin.json`, `rules/*.mdc` with `alwaysApply: true`, and the same skill and MCP files. Rules exist on this surface, which is why the always-on routing text lives in `rules/coreforge-cf10.mdc`.

`.mcp.json` matches the CLI plugin layout, which discovers MCP beside `plugin.json`. It is the same server entry as `mcp.json`.

Marketplace security says plugins are open text and no binaries are shipped. This package follows that. The sealed CF-10 binary is an external dependency the user installs on the machine. Do not commit `cf10` or `cf10-mcp` into a marketplace repo. A review can read every file here. It cannot accept the binary by finding it inside the plugin, because it is not here.

## Surfaces

| Surface | Local binary | What to do |
|---|---|---|
| Grok Build desktop | Yes, when `~/.local/bin/cf10-mcp` is installed | Enable the plugin. The always-on rule is in `rules/`. The skill loads on demand. |
| Grok CLI | Yes, same binary | `install.py` writes the rule into `.grok/AGENTS.md` between the CoreForge markers and registers stdio MCP under `.grok/mcp.json`. |
| Cloud agent | No. The cloud VM cannot spawn the user's `cf10-mcp`. | Say the local binary is absent and stay on `rg`, direct reads, and existing scripts. Do not invent a sink, an OCR reading, or a skip receipt. |

`cf10-mcp` on `PATH` is what the shipped `mcp.json` calls. The installer writes the absolute `~/.local/bin/cf10-mcp` path into the home MCP file so a desktop app with a short `PATH` still finds it, and it sets `CF10_AGENT_CLIENT=grok-xai`.

## Routing

- Stay direct for an edit, git history, one log line, a config read, test output, a csv total, a known symbol (`rg -n`, then a short line window), an existing efficient script, and 5 or fewer known files.
- Offload at 6 or more pages, a SQL load, or a 1,000-row SLA audit, and write a complete sink. Non-contact CSV uses `normalize_contacts` false. Above 125,000 rows, `pack_chunk_rows` is 100.
- A question, lookup, summary, or repo path that contains a phrase uses `rg -n` first. Semantic search returned one of three quota lines; `rg` returned all three.
- At 5 dirty HTML pages, `force_batch`. At 6 the extract runs without it.
- At 4 or more text screenshots, call `gpu_vision_ocr` only where Vision is supported. An unsupported host or a failed panel stays an explicit status. A picture with no text stays direct.
- Status, benchmarks, grade, and the benchmark report only if the user asks.
- `routing_skip_recommended` means the engine did not run and wrote nothing. Read the files directly. Other `force_batch` calls only if the user asks.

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

It preserves text outside the markers and every MCP server other than `coreforge-cf10`. If `cf10-mcp` is missing it prints a NOTICE and still installs the rule, so a later binary install has the routing text. It does not invent tool results.

`python3 accept.py` runs the seven sandbox checks against a temporary `--home` and the sealed local binary. It does not edit `~/.grok`, `~/.claude`, `~/.codex`, or `~/.gemini`.

## Hub data handling

Zero user content leaves the machine.

- All `cf10-mcp` tool calls (`cf10_multicore_batch`, `cf10_multicore_status`, and local benchmarks) and `cf10 run-batch` executions run 100% locally on the user's computer.
- Zero source files, prompts, filenames, HTML pages, CSV/SQL rows, screenshots, OCR outputs, or usage telemetry (`~/.cf10_runtime/agents/<slug>/telemetry.jsonl` stays strictly on local disk) are ever transmitted over the network.

The compiled `cf10` binary has two license endpoints and no others.

- Explicit CLI activation, only when the user runs `cf10 activate --license-key <KEY>` (the plugin never calls this): `POST /v1/license/activate` or `/v1/license/renew` at `https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/v1/license/activate`. The JSON body is `{"license_key": "<key>", "machine_fingerprint_sha256": "<64-hex one-way SHA-256 host hardware hash>", "binary_version": "2.2.1", "cores_detected": <int>, "client_epoch": <unix_timestamp>}`. The Ed25519 lease is saved at `~/.cf10_runtime/state/node_lease.signed.json`.
- Read-only revocation check: `GET /v1/license/crl` with headers `Accept: application/json` and `User-Agent: AccurateVentures-CRL/1.0`. Zero query parameters, zero license IDs, and zero machine identifiers are sent.

Public installer:

```bash
curl -fsSL https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/install.sh | sh
```

## Repository root

This directory is the root of the Grok wrapper (`HalMaor/coreforge10-grok`). It already contains `plugin.json`, `.cursor-plugin/plugin.json`, `skills/`, and `install.py`. No engine source and no sealed binary are in the folder. This plugin does not create the remote repository.

## License & Legal

- **Grok Plugin Wrapper (this repository):** Licensed under the [MIT License](LICENSE). The MIT License applies solely to the plain-text plugin manifests, launcher/hook scripts, rules, and skill instructions in this repository.
- **CoreForge 10 Engine (`cf10` / `cf10-mcp`):** Separately installed proprietary compiled software (`© 2026 CoreForge 10 LLC & Accurate Ventures, LLC. All Rights Reserved. U.S. Patent Pending.`), governed by the CoreForge 10 Engine License Agreement at https://coreforge10.com — not licensed under the MIT License.
- **Trademarks:** `CoreForge 10™` and `CodeForge 10™` are trademarks of Accurate Ventures, LLC. No trademark rights are granted by the wrapper license.
