"""
collectors/net_tools.py
Real network diagnostic utilities: DNS Lookup, Reverse DNS, and Traceroute.
"""
import asyncio
import ipaddress
import platform
import re
import socket
import time
from datetime import datetime
from typing import Any, Dict, List

_HOST_RE = re.compile(r"^[a-zA-Z0-9._:-]{1,253}$")


def validate_host(host: str) -> str:
    """Validate hostname or IPv4/IPv6 address to prevent shell/arg injection."""
    h = (host or "").strip()
    if not h or not _HOST_RE.match(h) or h.startswith("-"):
        raise ValueError("รูปแบบ Hostname หรือ IP ไม่ถูกต้อง")
    return h


async def dns_lookup(host: str) -> Dict[str, Any]:
    """Perform forward (A/AAAA) and reverse (PTR) DNS lookup."""
    target = validate_host(host)
    loop = asyncio.get_running_loop()
    start = time.perf_counter()

    ipv4: List[str] = []
    ipv6: List[str] = []
    reverse_name: str | None = None
    error: str | None = None

    def _resolve():
        nonlocal ipv4, ipv6, reverse_name
        # Check if input is already an IP for reverse lookup
        is_ip = False
        try:
            ipaddress.ip_address(target)
            is_ip = True
        except ValueError:
            is_ip = False

        infos = socket.getaddrinfo(target, None)
        for family, _, _, _, sockaddr in infos:
            ip = sockaddr[0]
            if family == socket.AF_INET and ip not in ipv4:
                ipv4.append(ip)
            elif family == socket.AF_INET6 and ip not in ipv6:
                ipv6.append(ip)

        lookup_ip = target if is_ip else (ipv4[0] if ipv4 else (ipv6[0] if ipv6 else None))
        if lookup_ip:
            try:
                rev, _, _ = socket.gethostbyaddr(lookup_ip)
                reverse_name = rev
            except (socket.herror, socket.gaierror):
                reverse_name = None

    try:
        await loop.run_in_executor(None, _resolve)
    except socket.gaierror as exc:
        error = f"ไม่พบข้อมูล DNS ({exc})"
    except Exception as exc:
        error = str(exc)

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "host": target,
        "ipv4": ipv4,
        "ipv6": ipv6,
        "reverse": reverse_name,
        "elapsed_ms": elapsed_ms,
        "error": error,
        "timestamp": datetime.now().isoformat(),
    }


async def traceroute_host(host: str, max_hops: int = 15) -> Dict[str, Any]:
    """Run system traceroute/tracert asynchronously and parse hops."""
    target = validate_host(host)
    max_hops = max(1, min(int(max_hops), 30))
    is_windows = platform.system() == "Windows"

    if is_windows:
        cmd = ["tracert", "-d", "-w", "600", "-h", str(max_hops), target]
    else:
        cmd = ["traceroute", "-n", "-w", "1", "-m", str(max_hops), target]

    start = time.perf_counter()
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=25)
        raw = stdout.decode(errors="ignore").strip()
        err_raw = stderr.decode(errors="ignore").strip()
    except asyncio.TimeoutError:
        return {
            "host": target,
            "hops": [],
            "raw": "",
            "error": "Traceroute หมดเวลา (Timeout 25 วินาที)",
            "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
        }
    except FileNotFoundError:
        return {
            "host": target,
            "hops": [],
            "raw": "",
            "error": "ไม่พบคำสั่ง traceroute/tracert ในระบบ",
            "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    hops: List[Dict[str, Any]] = []
    for line in raw.splitlines():
        m = re.match(r"^\s*(\d+)\s+(.*)$", line)
        if not m:
            continue
        hop_num = int(m.group(1))
        rest = m.group(2).strip()
        ip_match = re.search(r"(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{3,})", rest)
        rtts = re.findall(r"(\d+(?:\.\d+)?)\s*ms|<1\s*ms", rest)
        # Extract numeric ms values including <1 ms
        rtt_vals: List[str] = []
        for token in re.finditer(r"(<1|\d+(?:\.\d+)?)\s*ms", rest):
            rtt_vals.append(token.group(1) + " ms")

        ip_addr = ip_match.group(1) if ip_match else "*"
        timeout = ip_addr == "*" and not rtt_vals
        hops.append({
            "hop": hop_num,
            "ip": ip_addr,
            "rtts": rtt_vals if rtt_vals else (["*"] if timeout else []),
            "timeout": timeout,
            "raw": rest,
        })

    return {
        "host": target,
        "hops": hops,
        "raw": raw or err_raw,
        "error": None if hops or not err_raw else err_raw,
        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
        "timestamp": datetime.now().isoformat(),
    }

