"""
collectors/system_metrics.py
Real-time system + network metrics collector using psutil
"""
import psutil
import time
import socket
from datetime import datetime
from typing import Dict, Any, List


def get_network_interfaces() -> List[Dict[str, Any]]:
    """Get all network interfaces with their stats"""
    interfaces = []
    stats = psutil.net_if_stats()
    addrs = psutil.net_if_addrs()
    io = psutil.net_io_counters(pernic=True)

    for name, stat in stats.items():
        iface_info = {
            "name": name,
            "is_up": stat.isup,
            "speed": stat.speed,  # Mbps
            "mtu": stat.mtu,
            "addresses": [],
            "bytes_sent": 0,
            "bytes_recv": 0,
            "packets_sent": 0,
            "packets_recv": 0,
            "errors_in": 0,
            "errors_out": 0,
            "drop_in": 0,
            "drop_out": 0,
        }

        # Add IP addresses
        if name in addrs:
            for addr in addrs[name]:
                family_name = addr.family.name if hasattr(addr.family, 'name') else str(addr.family)
                iface_info["addresses"].append({
                    "family": family_name,
                    "address": addr.address,
                    "netmask": addr.netmask,
                    "broadcast": addr.broadcast,
                })

        # Add IO stats
        if name in io:
            nic_io = io[name]
            iface_info.update({
                "bytes_sent": nic_io.bytes_sent,
                "bytes_recv": nic_io.bytes_recv,
                "packets_sent": nic_io.packets_sent,
                "packets_recv": nic_io.packets_recv,
                "errors_in": nic_io.errin,
                "errors_out": nic_io.errout,
                "drop_in": nic_io.dropin,
                "drop_out": nic_io.dropout,
            })

        interfaces.append(iface_info)

    return interfaces


def get_active_connections() -> List[Dict[str, Any]]:
    """Get active TCP/UDP connections"""
    connections = []
    try:
        for conn in psutil.net_connections(kind='inet'):
            laddr = f"{conn.laddr.ip}:{conn.laddr.port}" if conn.laddr else "-"
            raddr = f"{conn.raddr.ip}:{conn.raddr.port}" if conn.raddr else "-"
            
            proc_name = ""
            try:
                if conn.pid:
                    proc = psutil.Process(conn.pid)
                    proc_name = proc.name()
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                proc_name = "unknown"

            connections.append({
                "fd": conn.fd,
                "family": "IPv4" if conn.family.name == "AF_INET" else "IPv6",
                "type": "TCP" if conn.type.name == "SOCK_STREAM" else "UDP",
                "local": laddr,
                "remote": raddr,
                "status": conn.status,
                "pid": conn.pid,
                "process": proc_name,
            })
    except (psutil.AccessDenied, AttributeError):
        pass

    return connections[:50]  # limit to 50 for performance


def get_system_snapshot() -> Dict[str, Any]:
    """Full system + network snapshot"""
    cpu_percent = psutil.cpu_percent(interval=0.1)
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage('/')
    net_io = psutil.net_io_counters()

    return {
        "timestamp": datetime.now().isoformat(),
        "hostname": socket.gethostname(),
        "cpu": {
            "percent": cpu_percent,
            "count": psutil.cpu_count(),
            "freq_mhz": psutil.cpu_freq().current if psutil.cpu_freq() else 0,
        },
        "memory": {
            "total_gb": round(mem.total / 1e9, 2),
            "used_gb": round(mem.used / 1e9, 2),
            "percent": mem.percent,
        },
        "disk": {
            "total_gb": round(disk.total / 1e9, 2),
            "used_gb": round(disk.used / 1e9, 2),
            "free_gb": round(disk.free / 1e9, 2),
            "percent": disk.percent,
        },
        "network_total": {
            "bytes_sent": net_io.bytes_sent,
            "bytes_recv": net_io.bytes_recv,
            "packets_sent": net_io.packets_sent,
            "packets_recv": net_io.packets_recv,
            "errin": net_io.errin,
            "errout": net_io.errout,
        },
        "interfaces": get_network_interfaces(),
        "connections": get_active_connections(),
    }


class BandwidthTracker:
    """Track bandwidth usage over time (bytes/s)"""
    def __init__(self):
        self._prev = None
        self._prev_time = None

    def sample(self) -> Dict[str, float]:
        now = time.time()
        current = psutil.net_io_counters()

        if self._prev is None:
            self._prev = current
            self._prev_time = now
            return {"upload_bps": 0, "download_bps": 0}

        elapsed = now - self._prev_time
        if elapsed == 0:
            return {"upload_bps": 0, "download_bps": 0}

        upload_bps = (current.bytes_sent - self._prev.bytes_sent) / elapsed
        download_bps = (current.bytes_recv - self._prev.bytes_recv) / elapsed

        self._prev = current
        self._prev_time = now

        return {
            "upload_bps": max(0, upload_bps),
            "download_bps": max(0, download_bps),
            "upload_kbps": max(0, upload_bps / 1024),
            "download_kbps": max(0, download_bps / 1024),
            "upload_mbps": max(0, upload_bps / 1_000_000),
            "download_mbps": max(0, download_bps / 1_000_000),
        }
