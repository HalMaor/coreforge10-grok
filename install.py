#!/usr/bin/env python3
"""Install or remove the CoreForge 10 Grok rule and MCP entry under --home.

The sealed engine is not wrapped and is not copied. --home is required so this
script cannot write the live ~/.grok directory by default.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

BEGIN = "<!-- BEGIN COREFORGE-CF10-INSTRUCTIONS -->"
END = "<!-- END COREFORGE-CF10-INSTRUCTIONS -->"
SERVER_KEY = "coreforge-cf10"
MANIFEST_NAME = "coreforge-cf10-managed.json"


def plugin_root() -> Path:
    return Path(__file__).resolve().parent


def rule_body() -> str:
    text = (plugin_root() / "rules" / "coreforge-cf10.mdc").read_text(encoding="utf-8")
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end == -1:
            raise SystemExit("rules/coreforge-cf10.mdc is missing a frontmatter closer")
        text = text[end + 4 :]
    return text.strip("\n")


def marked_block() -> str:
    return f"{BEGIN}\n{rule_body()}\n{END}\n"


def default_mcp_bin() -> Path:
    return Path.home() / ".local" / "bin" / "cf10-agent"


def notice_if_missing(mcp_bin: Path) -> str | None:
    if mcp_bin.is_file() and os.access(mcp_bin, os.X_OK):
        return None
    return (
        f"NOTICE: cf10-agent is missing or not executable at {mcp_bin}. "
        "The routing rule can still be installed. Desktop and CLI need the sealed "
        "CF-10 >= 3.1.0 binary at ~/.local/bin/cf10-agent. If that server is missing, "
        "cf10-mcp is the fallback only. Cloud agents have no local binary: stay on "
        "direct tools and do not invent a batch result."
    )


def engine_version(mcp_bin: Path) -> str | None:
    cli = mcp_bin.parent / "cf10"
    if not cli.is_file():
        return None
    proc = subprocess.run([str(cli), "dna-status"], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return None
    try:
        doc = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None
    return ((doc.get("binary_seal") or {}).get("version"))


def server_entry(mcp_bin: Path, bridge: Path) -> dict:
    packaged = json.loads((plugin_root() / "mcp.json").read_text(encoding="utf-8"))
    entry = packaged["mcpServers"][SERVER_KEY]
    env = dict(entry.get("env") or {})
    env["CF10_AGENT_CLIENT"] = "grok-xai"
    if mcp_bin != default_mcp_bin():
        env["CF10_MCP_BIN"] = str(mcp_bin)
    else:
        env.pop("CF10_MCP_BIN", None)
    entry["args"] = [str(bridge)]
    entry["env"] = env
    return entry


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def paths(home: Path) -> dict[str, Path]:
    grok = home / ".grok"
    return {
        "grok": grok,
        "agents": grok / "AGENTS.md",
        "mcp": grok / "mcp.json",
        "rule": grok / "rules" / "coreforge-cf10.mdc",
        "manifest": grok / MANIFEST_NAME,
        "bridge": grok / "coreforge-cf10-mcp-bridge.js",
    }


def insert_mcp(original: str, mcp_bin: Path, bridge: Path) -> tuple[str, int, str]:
    if f'"{SERVER_KEY}"' in original:
        return original, 0, ""
    match = re.search(r'"mcpServers"\s*:\s*\{', original)
    if not match:
        raise SystemExit('mcp.json has no "mcpServers" object to extend')
    snippet = '\n    "coreforge-cf10": ' + json.dumps(server_entry(mcp_bin, bridge), separators=(", ", ": "))
    if not original[match.end():].lstrip().startswith("}"):
        snippet += ","
    updated = original[: match.end()] + snippet + original[match.end() :]
    return updated, match.end(), snippet


def apply_agents(original: str, block: str) -> tuple[str, int]:
    if BEGIN in original or END in original:
        start = original.find(BEGIN)
        end = original.find(END)
        if start == -1 or end == -1 or end < start:
            raise SystemExit("AGENTS.md CoreForge markers are incomplete; refusing to rewrite")
        end += len(END)
        prefix = original[:start]
        suffix = original[end:]
        if suffix.startswith("\n"):
            suffix = suffix[1:]
        updated = prefix + block + suffix
        return updated, len(prefix.encode("utf-8"))
    prefix = original
    addition = block if (original == "" or original.endswith("\n")) else "\n" + block
    return prefix + addition, len(prefix.encode("utf-8"))


def install(home: Path, mcp_bin: Path, dry_run: bool) -> int:
    note = notice_if_missing(mcp_bin)
    if note:
        print(note, file=sys.stderr)
    else:
        version = engine_version(mcp_bin)
        if version is None:
            print(f"NOTICE: could not read a version from {mcp_bin.parent / 'cf10'} dna-status.", file=sys.stderr)
        else:
            parts = tuple(int(p) for p in version.split(".") if p.isdigit())
            if parts < (3, 1, 0):
                print(f"NOTICE: CF-10 {version} is older than 3.1.0.", file=sys.stderr)
                return 1
    loc = paths(home)
    upgrading = loc["manifest"].is_file() or (loc["agents"].is_file() and BEGIN in loc["agents"].read_text(encoding="utf-8"))
    if (loc["bridge"].exists() or loc["bridge"].is_symlink()) and not upgrading:
        raise SystemExit("Existing CoreForge bridge; uninstall before reinstalling")
    bridge = (plugin_root() / "server/cf10-mcp-bridge.js").read_bytes()
    block = marked_block()
    agents_original = loc["agents"].read_text(encoding="utf-8") if loc["agents"].is_file() else ""
    mcp_existed = loc["mcp"].is_file()
    mcp_original = loc["mcp"].read_text(encoding="utf-8") if mcp_existed else ""
    agents_new, prefix_len = apply_agents(agents_original, block)
    if mcp_existed:
        mcp_new, insert_at, snippet = insert_mcp(mcp_original, mcp_bin, loc["bridge"])
    else:
        mcp_new = json.dumps({"mcpServers": {SERVER_KEY: server_entry(mcp_bin, loc["bridge"])}}, indent=2) + "\n"
        insert_at = 0
        snippet = ""
    rule_text = (plugin_root() / "rules" / "coreforge-cf10.mdc").read_text(encoding="utf-8")
    print(f"home: {home}")
    print(f"rule: {loc['rule']}")
    print(f"agents: {loc['agents']}")
    print(f"mcp: {loc['mcp']} server {SERVER_KEY}")
    if dry_run:
        print("dry-run: no files written")
        return 0
    loc["grok"].mkdir(parents=True, exist_ok=True)
    (loc["grok"] / "rules").mkdir(parents=True, exist_ok=True)
    loc["agents"].write_text(agents_new, encoding="utf-8")
    loc["mcp"].write_text(mcp_new, encoding="utf-8")
    loc["rule"].write_text(rule_text, encoding="utf-8")
    loc["bridge"].write_bytes(bridge)
    skill_src = plugin_root() / "skills" / "coreforge-cf10" / "SKILL.md"
    skill_dst = loc["grok"] / "skills" / "coreforge-cf10" / "SKILL.md"
    skill_dst.parent.mkdir(parents=True, exist_ok=True)
    skill_dst.write_text(skill_src.read_text(encoding="utf-8"), encoding="utf-8")
    manifest = {
        "agents_existed": agents_original != "",
        "agents_prefix_len": prefix_len,
        "agents_prefix_sha256": sha256_bytes(agents_original.encode("utf-8")),
        "mcp_existed": mcp_existed,
        "mcp_original_sha256": sha256_bytes(mcp_original.encode("utf-8")) if mcp_existed else None,
        "mcp_insert_at": insert_at,
        "mcp_snippet": snippet,
        "rule_path": str(loc["rule"]),
        "bridge_sha256": sha256_bytes(bridge),
    }
    loc["manifest"].write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return 0


def uninstall(home: Path, dry_run: bool) -> int:
    loc = paths(home)
    if not loc["manifest"].is_file():
        print(f"nothing to remove under {home}")
        return 0
    manifest = json.loads(loc["manifest"].read_text(encoding="utf-8"))
    print(f"home: {home}")
    print(f"remove block in {loc['agents']}")
    print(f"remove MCP server {SERVER_KEY} from {loc['mcp']}")
    print(f"remove {loc['rule']}")
    if dry_run:
        print("dry-run: no files written")
        return 0
    bridge_sha = manifest.get("bridge_sha256")
    if bridge_sha and (loc["bridge"].is_symlink() or not loc["bridge"].is_file() or sha256_bytes(loc["bridge"].read_bytes()) != bridge_sha):
        raise SystemExit("Owned MCP bridge has changed; refusing to uninstall")
    if loc["agents"].is_file():
        data = loc["agents"].read_bytes()
        prefix_len = int(manifest["agents_prefix_len"])
        prefix = data[:prefix_len]
        if sha256_bytes(prefix) != manifest["agents_prefix_sha256"]:
            raise SystemExit("AGENTS.md prefix changed; refusing to uninstall")
        if manifest["agents_existed"]:
            loc["agents"].write_bytes(prefix)
        else:
            loc["agents"].unlink()
    if loc["mcp"].is_file():
        if manifest["mcp_existed"]:
            text = loc["mcp"].read_text(encoding="utf-8")
            snippet = manifest["mcp_snippet"]
            at = int(manifest["mcp_insert_at"])
            if text[at : at + len(snippet)] != snippet:
                raise SystemExit("mcp.json insert no longer matches; refusing to uninstall")
            restored = text[:at] + text[at + len(snippet) :]
            if sha256_bytes(restored.encode("utf-8")) != manifest["mcp_original_sha256"]:
                raise SystemExit("mcp.json restore would not match the original bytes")
            loc["mcp"].write_text(restored, encoding="utf-8")
        else:
            loc["mcp"].unlink()
    rule = Path(manifest["rule_path"])
    if rule.is_file():
        rule.unlink()
    rules_dir = rule.parent
    if rules_dir.is_dir() and not any(rules_dir.iterdir()):
        rules_dir.rmdir()
    if bridge_sha:
        loc["bridge"].unlink()
    loc["manifest"].unlink()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Install the CoreForge 10 Grok plugin into --home")
    parser.add_argument("--home", required=True, help="Sandbox or user home. Required.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--uninstall", action="store_true")
    parser.add_argument("--mcp-bin", default="", help="Override cf10-agent path. Defaults to ~/.local/bin/cf10-agent.")
    args = parser.parse_args()
    home = Path(args.home).expanduser().resolve()
    mcp_bin = Path(args.mcp_bin).expanduser().resolve() if args.mcp_bin else default_mcp_bin()
    if args.uninstall:
        return uninstall(home, args.dry_run)
    sys.path.insert(0, str(plugin_root() / "server"))
    from cf10_terminal_setup import interactive_setup
    interactive_setup(home, disabled=args.dry_run or bool(args.mcp_bin))
    return install(home, mcp_bin, args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
