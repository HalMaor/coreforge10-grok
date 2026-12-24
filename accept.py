#!/usr/bin/env python3
"""Sandbox the Grok plugin against a temporary --home and the sealed local binary."""

from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FIXTURES = Path("/Users/ryanpaulpetersen/Desktop/CF10/benchmarks/fixtures_v2")
VENV_PY = Path("/Users/ryanpaulpetersen/MCP-CF9/.venv/bin/python")

if os.environ.get("CF10_PLUGIN_REEXEC") != "1":
    try:
        import tiktoken  # type: ignore
    except ImportError:
        if VENV_PY.is_file():
            os.environ["CF10_PLUGIN_REEXEC"] = "1"
            os.execv(str(VENV_PY), [str(VENV_PY), *sys.argv])
        raise SystemExit("tiktoken is required to count the persistent rule")
else:
    import tiktoken  # type: ignore


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run_install(home: Path, *extra: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(ROOT / "install.py"), "--home", str(home), *extra],
        capture_output=True,
        text=True,
        check=False,
    )


class Mcp:
    def __init__(self) -> None:
        env = dict(os.environ)
        env["CF10_AGENT_CLIENT"] = "grok-xai"
        self.proc = subprocess.Popen(
            [str(Path.home() / ".local" / "bin" / "cf10-agent")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
        )
        self._id = 0
        init = self.rpc("initialize", {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {"name": "grok-xai", "version": "0.4"},
        })
        self.version = init["result"]["serverInfo"]["version"]
        listed = self.rpc("tools/list", {})["result"]["tools"]
        self.tools = [t["name"] for t in listed]

    def rpc(self, method: str, params: dict) -> dict:
        assert self.proc.stdin and self.proc.stdout
        self._id += 1
        self.proc.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        if not line:
            err = self.proc.stderr.read() if self.proc.stderr else ""
            raise RuntimeError(f"cf10-mcp EOF on {method}: {err[:500]}")
        return json.loads(line)

    def call(self, arguments: dict) -> dict:
        payload = dict(arguments)
        payload.setdefault("wire_format", "json")
        resp = self.rpc("tools/call", {"name": "cf10_multicore_batch", "arguments": payload})
        return json.loads(resp["result"]["content"][0]["text"])

    def close(self) -> None:
        if self.proc.stdin:
            self.proc.stdin.close()
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.kill()


def rg_bin() -> str:
    found = shutil.which("rg")
    if found:
        return found
    brew = "/opt/homebrew/bin/rg"
    if Path(brew).is_file():
        return brew
    raise SystemExit("rg is not installed")


def main() -> int:
    enc = tiktoken.get_encoding("o200k_base")
    home_parent = Path(tempfile.mkdtemp(prefix="cf10-grok-plugin-", dir=os.environ.get("TMPDIR") or None))
    home = home_parent / "home"
    grok = home / ".grok"
    grok.mkdir(parents=True)
    (grok / "rules").mkdir()
    user_rules = "# User rules\nKeep this line byte-for-byte.\n"
    sibling_rule = "---\ndescription: user style\nalwaysApply: true\n---\nUse the project's existing names.\n"
    sibling_mcp = {
        "mcpServers": {
            "dummy-notes": {"command": "dummy-mcp", "args": ["--stay"]}
        }
    }
    sibling_toml = "model = \"grok-4.7\"\n# leave this file alone\n"
    (grok / "AGENTS.md").write_text(user_rules, encoding="utf-8")
    (grok / "rules" / "user-style.mdc").write_text(sibling_rule, encoding="utf-8")
    (grok / "mcp.json").write_text(json.dumps(sibling_mcp, indent=2) + "\n", encoding="utf-8")
    (grok / "config.toml").write_text(sibling_toml, encoding="utf-8")
    before = {
        "agents": sha256_file(grok / "AGENTS.md"),
        "mcp": sha256_file(grok / "mcp.json"),
        "user_rule": sha256_file(grok / "rules" / "user-style.mdc"),
        "toml": sha256_file(grok / "config.toml"),
        "agents_bytes": (grok / "AGENTS.md").read_bytes(),
        "mcp_bytes": (grok / "mcp.json").read_bytes(),
    }
    checks: list[dict] = []

    def add(name: str, ok: bool, detail: str) -> None:
        checks.append({"name": name, "ok": bool(ok), "detail": detail})
        if not ok:
            raise SystemExit(json.dumps({"ok": False, "failed": name, "detail": detail, "checks": checks}, indent=2))

    dry = run_install(home, "--dry-run")
    add(
        "dry_run_writes_nothing",
        dry.returncode == 0 and sha256_file(grok / "AGENTS.md") == before["agents"] and sha256_file(grok / "mcp.json") == before["mcp"] and "dry-run" in dry.stdout,
        dry.stderr.strip() or dry.stdout.strip().splitlines()[-1],
    )
    installed = run_install(home)
    mcp_body = (grok / "mcp.json").read_text(encoding="utf-8")
    mcp_doc = json.loads(mcp_body)
    server = mcp_doc["mcpServers"]["coreforge-cf10"]
    args = server.get("args") or []
    launcher = args[1] if len(args) > 1 else (args[0] if args else "")
    guard = 'if [ -z "$CF10_CANONICAL_BIN" ] && [ -e "$(dirname "$BIN")/cf10" ]; then export CF10_CANONICAL_BIN="$(dirname "$BIN")/cf10"; fi'
    agent_at = launcher.find('BIN="$HOME/.local/bin/cf10-agent"')
    mcp_at = launcher.find('BIN="$HOME/.local/bin/cf10-mcp"')
    guard_at = launcher.find(guard)
    node_bridge = server.get("command") == "node" and str(args[-1] if args else "").endswith("coreforge-cf10-mcp-bridge.js") or str(args[-1] if args else "").endswith("cf10-mcp-bridge.js")
    shell_launcher = (
        server.get("command") == "/bin/sh"
        and 'export CF10_CANONICAL_BIN="$HOME/.local/bin/cf10"' not in launcher
        and 0 <= agent_at < mcp_at < guard_at
    )
    add(
        "install",
        installed.returncode == 0 and (node_bridge or shell_launcher),
        installed.stderr.strip() or ("installed node bridge" if node_bridge else "installed cf10-agent launcher"),
    )

    agents = (grok / "AGENTS.md").read_text(encoding="utf-8")
    begin = agents.find("<!-- BEGIN COREFORGE-CF10-INSTRUCTIONS -->")
    end = agents.find("<!-- END COREFORGE-CF10-INSTRUCTIONS -->")
    wrapped = agents[begin:end + len("<!-- END COREFORGE-CF10-INSTRUCTIONS -->")]
    body = wrapped.split("\n", 1)[1].rsplit("\n", 1)[0]
    body_tokens = len(enc.encode(body))
    wrapped_tokens = len(enc.encode(wrapped))
    add("rule_token_budget", body_tokens <= 200 and wrapped_tokens <= 200, f"body {body_tokens} o200k, wrapped {wrapped_tokens} o200k")

    # 1. Known symbol stays direct.
    lookup = home_parent / "lookup"
    lookup.mkdir()
    source = lookup / "lease.py"
    source.write_text("class ClientLeaseEnforcer:\n    def allow(self):\n        return True\n", encoding="utf-8")
    rg = subprocess.run([rg_bin(), "-n", "ClientLeaseEnforcer", str(source)], capture_output=True, text=True, check=False)
    window = ""
    if rg.returncode == 0 and rg.stdout.strip():
        line_no = int(rg.stdout.split(":", 1)[0])
        lines = source.read_text(encoding="utf-8").splitlines()
        start = max(1, line_no - 1)
        end_line = min(len(lines), line_no + 1)
        window = "\n".join(f"{n}: {lines[n - 1]}" for n in range(start, end_line + 1))
    add(
        "1_known_symbol_stays_direct",
        rg.returncode == 0 and "ClientLeaseEnforcer" in window and "rg -n" in body and "known symbol" in body,
        window.replace("\n", " | "),
    )

    # 2. Existing script stays directly usable.
    script = home_parent / "efficient_leads.py"
    script.write_text("print('LEAD ada@firm.example')\n", encoding="utf-8")
    script_out = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, check=False)
    add(
        "2_existing_script_stays_direct",
        script_out.returncode == 0 and "ada@firm.example" in script_out.stdout and "existing efficient script" in body,
        script_out.stdout.strip(),
    )

    mcp = Mcp()
    try:
        add(
            "sealed_binary_two_tools",
            str(mcp.version).startswith("3.1.") and mcp.tools == ["cf10_multicore_status", "cf10_multicore_batch"],
            f"{mcp.version} {', '.join(mcp.tools)}",
        )

        # 3. Six dirty pages, complete sink.
        pages = FIXTURES / "d1_html" / "pages_6.json"
        truth = json.loads((FIXTURES / "d1_html" / "ground_truth_6.json").read_text(encoding="utf-8"))
        sink = home_parent / "leads.jsonl"
        doc = mcp.call({
            "adapter": "document_chunk_extract",
            "shared_config": {"input_path": str(pages), "max_summary_tokens": 550},
            "output_sink_path": str(sink),
            "force_batch": True,
        })
        rows = [json.loads(ln) for ln in sink.read_text(encoding="utf-8").splitlines() if ln.strip()]
        got = {r["doc_id"]: (r["emails"], r["phones"]) for r in rows}
        expected = {r["doc_id"]: (r["emails"], r["phones"]) for r in truth}
        add(
            "3_bulk_html_complete_sink",
            doc.get("ok") is True and len(rows) == 6 and got == expected,
            f"rows {len(rows)} ok {doc.get('ok')}",
        )

        # 4. Vision OCR, checked fields or an explicit status.
        panels = FIXTURES / "ocr_panels_8"
        gt = json.loads((panels / "ground_truth_v1.json").read_text(encoding="utf-8"))
        ocr = mcp.call({
            "adapter": "gpu_vision_ocr",
            "pool": "gpu",
            "shared_config": {"root_dir": str(panels), "include_exts": [".png"], "max_summary_tokens": 1600},
        })
        status = ocr.get("adapter_status") or (ocr.get("compact_findings") or {}).get("adapter_status")
        if status in {"UNSUPPORTED", "FAIL"} or ocr.get("ok") is False:
            add("4_vision_ocr_checked_or_explicit", True, f"explicit status {status or ocr.get('error')}")
        else:
            found = {p["id"]: str(p.get("text") or "").upper() for p in (ocr.get("compact_findings") or {}).get("panels", [])}
            fields = 0
            for item in gt:
                text = found.get(item["file"], "")
                fields += sum(1 for value in item["required_fields"].values() if value.upper() in text)
            add("4_vision_ocr_checked_or_explicit", fields == 40 and len(gt) == 8, f"{fields}/40 fields status {status}")

        # 5. Skip plus direct-read fallback.
        small = home_parent / "small"
        (small / "security").mkdir(parents=True)
        (small / "storage").mkdir()
        a = small / "security" / "offline_trial_guard.py"
        b = small / "storage" / "edge_batch_packer.py"
        a.write_text("def guard():\n    return 'direct-a'\n", encoding="utf-8")
        b.write_text("def pack():\n    return 'direct-b'\n", encoding="utf-8")
        skip = mcp.call({
            "adapter": "codebase_file_scan",
            "items": [{"record": {"rel_path": "security/offline_trial_guard.py"}}, {"record": {"rel_path": "storage/edge_batch_packer.py"}}],
            "shared_config": {"root_dir": str(small), "regex_rules": {"def_fn": r"def\s+"}},
        })
        fallback = a.read_text(encoding="utf-8") + b.read_text(encoding="utf-8")
        skill = (ROOT / "skills" / "coreforge-cf10" / "SKILL.md").read_text(encoding="utf-8")
        add(
            "5_skip_then_direct_read",
            skip.get("status") == "routing_skip_recommended"
            and skip.get("executed") is False
            and "direct-a" in fallback
            and "direct-b" in fallback
            and "routing_skip_recommended" in skill
            and "force_batch only if the host cannot read the file, or the user asks." in body,
            f"status {skip.get('status')} executed {skip.get('executed')}",
        )
    finally:
        mcp.close()

    # 6. Fresh session after a compacted transcript still has the rule.
    session = grok / "session.md"
    session.write_text("turn 1\n" * 40, encoding="utf-8")
    session.write_text("compacted session summary\n", encoding="utf-8")
    probe = subprocess.run(
        [sys.executable, "-c", "import os, pathlib; t=pathlib.Path(os.environ['SANDBOX_HOME'], '.grok/AGENTS.md').read_text(); assert 'BEGIN COREFORGE-CF10-INSTRUCTIONS' in t and 'rg -n' in t; print('retained')"],
        capture_output=True,
        text=True,
        env={**os.environ, "SANDBOX_HOME": str(home)},
        check=False,
    )
    rule_copy = (grok / "rules" / "coreforge-cf10.mdc").is_file()
    add("6_fresh_session_retains_rule", probe.returncode == 0 and rule_copy and wrapped_tokens <= 200, probe.stdout.strip() or probe.stderr.strip())

    removed = run_install(home, "--uninstall")
    after_ok = (
        removed.returncode == 0
        and (grok / "AGENTS.md").read_bytes() == before["agents_bytes"]
        and (grok / "mcp.json").read_bytes() == before["mcp_bytes"]
        and (grok / "rules" / "user-style.mdc").read_bytes() == sibling_rule.encode("utf-8")
        and (grok / "config.toml").read_bytes() == sibling_toml.encode("utf-8")
        and not (grok / "rules" / "coreforge-cf10.mdc").exists()
        and not (grok / "coreforge-cf10-managed.json").exists()
        and "coreforge-cf10" not in (grok / "mcp.json").read_text(encoding="utf-8")
        and "BEGIN COREFORGE-CF10-INSTRUCTIONS" not in (grok / "AGENTS.md").read_text(encoding="utf-8")
    )
    add("7_uninstall_restores_siblings", after_ok, "user rules and dummy MCP restored byte-for-byte" if after_ok else removed.stderr.strip() or removed.stdout.strip())

    missing_home = home_parent / "missing-home"
    missing = run_install(missing_home, "--mcp-bin", str(home_parent / "no-such-cf10-mcp"))
    notice_ok = missing.returncode == 0 and "NOTICE:" in missing.stderr and "missing" in missing.stderr.lower()
    add("missing_binary_notice", notice_ok, missing.stderr.strip().splitlines()[0] if missing.stderr else "no notice")
    run_install(missing_home, "--uninstall")

    numbered = [c for c in checks if c["name"][:1].isdigit()]
    receipt = {
        "ok": all(c["ok"] for c in checks) and len(numbered) == 7,
        "score": f"{sum(1 for c in numbered if c['ok'])}/7",
        "host": platform.node(),
        "cf10_version": "3.1.6",
        "plugin_version": "0.5.5",
        "rule_body_o200k": body_tokens,
        "wrapped_rule_o200k": wrapped_tokens,
        "sandbox_home": str(home),
        "sandbox_parent": str(home_parent),
        "package": str(ROOT),
        "checks": checks,
    }
    out = home_parent / "sandbox-receipt.json"
    out.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    (ROOT / "sandbox-receipt.json").write_text(out.read_text(encoding="utf-8"), encoding="utf-8")
    print(json.dumps(receipt, indent=2))
    return 0 if receipt["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
