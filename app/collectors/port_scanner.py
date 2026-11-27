"""
collectors/port_scanner.py
Fast async TCP port scanner for local network
"""
import asyncio
import socket
from typing import List, Dict, Any
from datetime import datetime

COMMON_PORTS = {
    21: "FTP",
    22: "SSH",
    23: "Telnet",
    25: "SMTP",
    53: "DNS",
    80: "HTTP",
    110: "POP3",
    143: "IMAP",
    443: "HTTPS",
    445: "SMB",
    3306: "MySQL",
    3389: "RDP",
    5432: "PostgreSQL",
    5900: "VNC",
    6379: "Redis",
    8080: "HTTP-Alt",
    8443: "HTTPS-Alt",
    9200: "Elasticsearch",
    27017: "MongoDB",
}


async def scan_port(host: str, port: int, timeout: float = 1.0) -> Dict[str, Any]:
    """Check if a TCP port is open"""
    try:
        conn = asyncio.open_connection(host, port)
        reader, writer = await asyncio.wait_for(conn, timeout=timeout)
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        return {
            "port": port,
            "open": True,
            "service": COMMON_PORTS.get(port, "unknown"),
        }
    except (asyncio.TimeoutError, ConnectionRefusedError, OSError):
        return {
            "port": port,
            "open": False,
            "service": COMMON_PORTS.get(port, "unknown"),
        }


async def scan_host(host: str, ports: List[int] = None) -> Dict[str, Any]:
    """Scan a host for open ports"""
    target_ports = ports or list(COMMON_PORTS.keys())
    
    # Resolve hostname first
    try:
        ip = socket.gethostbyname(host)
    except socket.gaierror:
        return {"host": host, "ip": None, "reachable": False, "open_ports": [], "timestamp": datetime.now().isoformat()}

    tasks = [scan_port(ip, port) for port in target_ports]
    results = await asyncio.gather(*tasks)
    
    open_ports = [r for r in results if r["open"]]
    
    return {
        "host": host,
        "ip": ip,
        "reachable": len(open_ports) > 0,
        "open_ports": open_ports,
        "total_scanned": len(target_ports),
        "timestamp": datetime.now().isoformat(),
    }


async def scan_network_range(base_ip: str, start: int = 1, end: int = 20) -> List[Dict[str, Any]]:
    """
    Scan a range of IPs for port 80, 443, 22, 3389 to find active hosts.
    e.g. base_ip="192.168.1", start=1, end=20
    """
    quick_ports = [22, 80, 443, 3389, 8080]
    
    async def check_host(ip: str) -> Dict[str, Any]:
        tasks = [scan_port(ip, p, timeout=0.5) for p in quick_ports]
        results = await asyncio.gather(*tasks)
        open_ports = [r for r in results if r["open"]]
        return {
            "ip": ip,
            "alive": len(open_ports) > 0,
            "open_ports": open_ports,
        }

    hosts = [f"{base_ip}.{i}" for i in range(start, end + 1)]
    tasks = [check_host(h) for h in hosts]
    results = await asyncio.gather(*tasks)
    return [r for r in results if r["alive"]]
