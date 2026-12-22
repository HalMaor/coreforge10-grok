"""Explicit terminal opt-in for the separate engine. Never imported by MCP startup."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile

INSTALL_URL = "https://codeforge-cf10-hub.albatross-weather-storm-catalog.workers.dev/install.sh"


def interactive_setup(home, *, disabled=False):
    if (disabled or Path(home) != Path.home().resolve() or not (sys.stdin.isatty() and sys.stdout.isatty())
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
        if not cli() and confirmed("Download and install the signed CoreForge 10 engine from the official publisher now?"):
            if windows:
                subprocess.run(["winget", "install", "9N8HXPTDFX46", "--source", "msstore"], check=True)
            else:
                with tempfile.TemporaryDirectory(prefix="coreforge10-setup-") as temp:
                    script = Path(temp) / "install.sh"
                    subprocess.run(["curl", "-fsSL", "--proto", "=https", "--proto-redir", "=https", INSTALL_URL, "-o", str(script)], check=True)
                    subprocess.run(["sh", str(script)], env={**os.environ, "CF10_NO_AUTO_UI": "1"}, check=True)
        engine = cli()
        if engine and subprocess.run([engine, "license-status"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=8).returncode != 0:
            if confirmed("Open the interactive CoreForge 10 trial setup now?"):
                subprocess.run([engine, "trial"], check=False)
    except (OSError, subprocess.SubprocessError):
        print("Engine setup did not finish. The wrapper can still show setup instructions. Visit https://coreforge10.com/#trial.", file=sys.stderr)
