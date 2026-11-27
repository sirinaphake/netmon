"""
collectors/ping_monitor.py
Ping multiple hosts concurrently, track latency + packet loss + persistent targets
"""
import asyncio
import json
import time
from pathlib import Path
from typing import Dict, Any, List
from datetime import datetime


TARGETS_FILE = Path(__file__).resolve().parent.parent.parent / "targets.json"

DEFAULT_HOSTS = [
    {"name": "Google DNS",     "host": "8.8.8.8"},
    {"name": "Cloudflare DNS", "host": "1.1.1.1"},
    {"name": "Quad9 DNS",      "host": "9.9.9.9"},
    {"name": "Google",         "host": "google.com"},
]


def load_targets() -> List[Dict[str, str]]:
    """Load monitored ping targets from targets.json or fallback to DEFAULT_HOSTS."""
    if TARGETS_FILE.exists():
        try:
            data = json.loads(TARGETS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list) and data:
                return data
        except Exception:
            pass
    save_targets(DEFAULT_HOSTS)
    return list(DEFAULT_HOSTS)


def save_targets(targets: List[Dict[str, str]]) -> None:
    TARGETS_FILE.write_text(
        json.dumps(targets, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def add_target(name: str, host: str) -> List[Dict[str, str]]:
    targets = load_targets()
    clean_host = host.strip()
    clean_name = (name or clean_host).strip()
    if not any(t["host"].lower() == clean_host.lower() for t in targets):
        targets.append({"name": clean_name, "host": clean_host})
        save_targets(targets)
    return targets


def remove_target(host: str) -> List[Dict[str, str]]:
    targets = load_targets()
    filtered = [t for t in targets if t["host"].lower() != host.strip().lower()]
    save_targets(filtered)
    return filtered


async def ping_host_async(host: str, count: int = 3) -> Dict[str, Any]:
    """Ping a host using system ping command (works on Windows/Linux/Mac)"""
    import sys
    import platform

    is_windows = platform.system() == "Windows"
    if is_windows:
        cmd = ["ping", "-n", str(count), "-w", "1000", host]
    else:
        cmd = ["ping", "-c", str(count), "-W", "1", host]

    start = time.time()
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=10)
        elapsed = time.time() - start
        output = stdout.decode(errors="ignore")

        # Parse latency from output
        latency_ms = None
        loss_pct = 0

        if is_windows:
            # Windows: "Average = 10ms"
            import re
            avg_match = re.search(r"Average = (\d+)ms", output)
            loss_match = re.search(r"\((\d+)% loss\)", output)
            if avg_match:
                latency_ms = float(avg_match.group(1))
            if loss_match:
                loss_pct = int(loss_match.group(1))
        else:
            import re
            avg_match = re.search(r"rtt .* = [\d.]+/([\d.]+)", output)
            loss_match = re.search(r"(\d+)% packet loss", output)
            if avg_match:
                latency_ms = float(avg_match.group(1))
            if loss_match:
                loss_pct = int(loss_match.group(1))

        reachable = proc.returncode == 0 and latency_ms is not None

        return {
            "host": host,
            "reachable": reachable,
            "latency_ms": latency_ms,
            "packet_loss_pct": loss_pct,
            "timestamp": datetime.now().isoformat(),
        }

    except asyncio.TimeoutError:
        return {
            "host": host,
            "reachable": False,
            "latency_ms": None,
            "packet_loss_pct": 100,
            "timestamp": datetime.now().isoformat(),
        }
    except Exception as e:
        return {
            "host": host,
            "reachable": False,
            "latency_ms": None,
            "packet_loss_pct": 100,
            "error": str(e),
            "timestamp": datetime.now().isoformat(),
        }


async def ping_all(hosts: List[Dict] = None) -> List[Dict[str, Any]]:
    """Ping all hosts concurrently"""
    target_hosts = hosts if hosts is not None else load_targets()
    if not target_hosts:
        return []
    tasks = [ping_host_async(h["host"]) for h in target_hosts]
    results = await asyncio.gather(*tasks)
    
    output = []
    for host_info, result in zip(target_hosts, results):
        result["name"] = host_info["name"]
        output.append(result)
    return output
