"""Explicit terminal opt-in for the separate engine. Never imported by MCP startup."""
from pathlib import Path
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile

INSTALL_URL = "https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/install.sh"


def interactive_setup(home, *, disabled=False):
    if (disabled or Path(home) != Path.home().resolve() or not (sys.stdin.isatty() and sys.stdout.isatty())
            or any(os.getenv(k) for k in ("CLAUDECODE", "CODEX_SANDBOX", "CODEX_MANAGED_BY_NPM",
                                          "GEMINI_CLI", "ANTIGRAVITY_AGENT", "CURSOR_AGENT", "GROK_AGENT"))
            or os.getenv("CF10_AGENT_CLIENT") or os.getenv("CF10_NONINTERACTIVE") == "1" or os.getenv("CI")):
        return
    windows = os.name == "nt"

    def cli():
        name = "cf10.exe" if windows else "cf10"
        local = Path(home) / ".local" / "bin" / name
        direct = Path(os.getenv("LOCALAPPDATA", "")) / "Programs" / "CoreForge10" / name
        return str(local) if local.is_file() else shutil.which(name) or (str(direct) if windows and direct.is_file() else None)

    def confirmed(question):
        try:
            return input(question + " [y/N]: ").strip().lower() in {"y", "yes"}
        except EOFError:
            return False

    try:
        if not cli():
            if not confirmed(f"Install the official CoreForge 10 engine on {platform.node()} ({sys.platform} {platform.machine()})?"):
                print("Only the connector is installed. Resume setup from its status tool.")
                return
            if windows:
                subprocess.run(["winget", "install", "9N8HXPTDFX46", "--source", "msstore"], check=True)
            else:
                with tempfile.TemporaryDirectory(prefix="coreforge10-setup-") as temp:
                    script = Path(temp) / "install.sh"
                    subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--proto-redir", "=https", INSTALL_URL, "-o", str(script)], check=True)
                    if not script.stat().st_size:
                        raise ValueError("empty installer")
                    subprocess.run(["sh", str(script)], env={**os.environ, "CF10_NO_AUTO_UI": "1"}, check=True)
        engine = cli()
        if not engine:
            raise ValueError("engine unavailable")
        def check(*args):
            run = subprocess.run([engine, *args], capture_output=True, timeout=30)
            response = json.loads((run.stdout if run.returncode == 0 else run.stderr.strip() or run.stdout))
            if not isinstance(response, dict):
                raise ValueError("unexpected reply")
            if any(type(response[k]) is not bool for k in ("valid", "license_valid", "ok") if k in response):
                raise ValueError("malformed verification flags")
            return run.returncode, response

        code, seal = check("verify-seal", "--require-compiled")
        if code or seal.get("ok", True) is not True or seal.get("product") != "CoreForge 10 (CF-10)" or seal.get("sealed_binary") is not True or seal.get("valid") is not True:
            raise ValueError("verification failed")
        code, lease = check("license-status")
        if (code == 3 and lease.get("valid", False) is False and lease.get("license_valid", False) is False
                and lease.get("ok") is False and lease.get("code") == "LICENSE_MISSING"):
            step = lease.get("setup", {})
            if (not isinstance(step, dict) or step.get("opened", False) is not False
                    or (step.get("reason") == "cooldown" and step.get("url"))):
                print("Check the existing setup window and recheck your license before continuing.")
                return
            print("Only a human may accept terms. Never send a key in chat. Existing key? Use cf10 ui or https://coreforge10.com/account/.")
            if windows:
                print("Use Get 14-Day Trial Key in the local console, or enter an existing key there. Then recheck status.")
                if confirmed("Open the CoreForge 10 console?"):
                    subprocess.run([engine, "ui"], check=True)
                return
            if not confirmed("Start a new interactive 14-day trial here?"):
                print("Activation pending. Resume with cf10 ui on this computer.")
                return
            subprocess.run([engine, "trial"], check=False)
            code, lease = check("license-status")
        if (code or lease.get("valid") is not True or lease.get("license_valid", True) is not True
                or lease.get("ok", True) is not True or "code" in lease):
            print("License not confirmed. Review cf10 license-status locally before continuing. Recovery at https://coreforge10.com/account/.", file=sys.stderr)
            return
        print("Signed engine and license verified here. Run a sample through your connector to verify the first result.")
    except (OSError, ValueError, subprocess.SubprocessError):
        print("Engine setup could not be verified. Check the connector status on this computer to resume.", file=sys.stderr)
