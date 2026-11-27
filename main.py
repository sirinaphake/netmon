"""
main.py — FastAPI application entry point
Real-time Network Monitor Dashboard
"""
import asyncio
import json
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from app.collectors.net_tools import dns_lookup, traceroute_host, validate_host
from app.collectors.ping_monitor import add_target, load_targets, ping_all, remove_target
from app.collectors.port_scanner import scan_host, scan_network_range
from app.collectors.system_metrics import BandwidthTracker, get_system_snapshot

# ─── In-memory data stores ───────────────────────────────────────────────────
bandwidth_tracker = BandwidthTracker()
bandwidth_history: deque = deque(maxlen=60)   # last 60 samples (~2 min at 2s)
ping_history: deque = deque(maxlen=20)
alert_events: deque = deque(maxlen=50)
last_host_state: dict[str, bool] = {}
active_ws_clients: list[WebSocket] = []

HIGH_LATENCY_MS = 150.0


async def broadcast(payload: dict) -> None:
    text = json.dumps(payload)
    dead: list[WebSocket] = []
    for ws in list(active_ws_clients):
        try:
            await ws.send_text(text)
        except Exception:
            dead.append(ws)
    for ws in dead:
        if ws in active_ws_clients:
            active_ws_clients.remove(ws)


def record_alert(severity: str, source: str, message: str) -> dict:
    bkk_tz = timezone(timedelta(hours=7))
    now_bkk = datetime.now(bkk_tz)
    event = {
        "id": f"{now_bkk.timestamp():.3f}-{source}",
        "timestamp": now_bkk.strftime("%H:%M:%S"),
        "severity": severity,  # ok | warn | bad
        "source": source,
        "message": message,
    }
    alert_events.appendleft(event)
    return event


def evaluate_ping_alerts(results: list[dict]) -> list[dict]:
    new_alerts: list[dict] = []
    for r in results:
        host = r["host"]
        label = r.get("name") or host
        reachable = bool(r.get("reachable"))
        prev = last_host_state.get(host)

        if prev is None and not reachable:
            new_alerts.append(record_alert("bad", label, f"{host} ไม่ตอบสนอง"))
        elif prev is True and not reachable:
            new_alerts.append(record_alert("bad", label, f"{host} ขาดการเชื่อมต่อ"))
        elif prev is False and reachable:
            new_alerts.append(record_alert("ok", label, f"{host} กลับมาออนไลน์ ({r.get('latency_ms')} ms)"))
        elif reachable and r.get("latency_ms") is not None and r["latency_ms"] >= HIGH_LATENCY_MS:
            new_alerts.append(record_alert("warn", label, f"{host} ความหน่วงสูง ({r['latency_ms']} ms)"))

        last_host_state[host] = reachable
    return new_alerts


# ─── Background tasks ────────────────────────────────────────────────────────
async def collect_metrics_loop():
    """Every 2s: collect bandwidth + push to all WebSocket clients"""
    while True:
        try:
            bw = bandwidth_tracker.sample()
            snapshot = get_system_snapshot()
            bw["timestamp"] = snapshot["timestamp"]
            bandwidth_history.append(bw)

            await broadcast({
                "type": "metrics",
                "data": {
                    "bandwidth": bw,
                    "bandwidth_history": list(bandwidth_history),
                    "cpu": snapshot["cpu"],
                    "memory": snapshot["memory"],
                    "disk": snapshot["disk"],
                    "interfaces": snapshot["interfaces"],
                    "connections": snapshot["connections"],
                    "hostname": snapshot["hostname"],
                },
            })
        except Exception as e:
            print(f"[collector] error: {e}")

        await asyncio.sleep(2)


async def run_ping_cycle() -> list[dict]:
    results = await ping_all(load_targets())
    ping_history.append({
        "timestamp": datetime.now().isoformat(),
        "results": results,
    })
    new_alerts = evaluate_ping_alerts(results)
    await broadcast({
        "type": "ping",
        "data": {
            "current": results,
            "history": list(ping_history),
            "alerts": list(alert_events),
            "new_alerts": new_alerts,
        },
    })
    return results


async def ping_loop():
    """Every 10s: ping all hosts and push results"""
    while True:
        try:
            await run_ping_cycle()
        except Exception as e:
            print(f"[ping] error: {e}")

        await asyncio.sleep(10)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task1 = asyncio.create_task(collect_metrics_loop())
    task2 = asyncio.create_task(ping_loop())
    yield
    task1.cancel()
    task2.cancel()


# ─── App init ────────────────────────────────────────────────────────────────
app = FastAPI(title="NetMon Dashboard", version="1.1.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")


# ─── Routes ──────────────────────────────────────────────────────────────────
@app.get("/")
async def index(request: Request):
    return templates.TemplateResponse(request, "index.html")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    active_ws_clients.append(ws)
    try:
        snapshot = get_system_snapshot()
        await ws.send_text(json.dumps({
            "type": "init",
            "data": snapshot,
        }))
        if ping_history:
            await ws.send_text(json.dumps({
                "type": "ping",
                "data": {
                    "current": ping_history[-1]["results"],
                    "history": list(ping_history),
                    "alerts": list(alert_events),
                },
            }))
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        if ws in active_ws_clients:
            active_ws_clients.remove(ws)


@app.get("/api/snapshot")
async def api_snapshot():
    return JSONResponse(get_system_snapshot())


@app.get("/api/bandwidth")
async def api_bandwidth():
    return JSONResponse({
        "current": bandwidth_tracker.sample(),
        "history": list(bandwidth_history),
    })


@app.get("/api/ping")
async def api_ping():
    results = await ping_all(load_targets())
    return JSONResponse(results)


@app.get("/api/targets")
async def api_get_targets():
    return JSONResponse(load_targets())


@app.post("/api/targets")
async def api_add_target(payload: dict):
    try:
        host = validate_host(payload.get("host", ""))
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    name = (payload.get("name") or host).strip()[:40]
    targets = add_target(name, host)
    asyncio.create_task(run_ping_cycle())
    return JSONResponse(targets)


@app.delete("/api/targets/{host:path}")
async def api_delete_target(host: str):
    targets = remove_target(host)
    last_host_state.pop(host, None)
    asyncio.create_task(run_ping_cycle())
    return JSONResponse(targets)


@app.post("/api/alerts/clear")
async def api_clear_alerts():
    alert_events.clear()
    return JSONResponse({"ok": True})


@app.post("/api/scan/host")
async def api_scan_host(payload: dict):
    try:
        host = validate_host(payload.get("host", "localhost"))
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    result = await scan_host(host)
    return JSONResponse(result)


@app.post("/api/scan/network")
async def api_scan_network(payload: dict):
    base_ip = (payload.get("base_ip") or "192.168.1").strip()
    start = max(1, min(254, int(payload.get("start", 1))))
    end = max(start, min(254, int(payload.get("end", 20))))
    end = min(end, start + 50)
    results = await scan_network_range(base_ip, start, end)
    return JSONResponse(results)


@app.post("/api/tools/dns")
async def api_dns_lookup(payload: dict):
    try:
        result = await dns_lookup(payload.get("host", ""))
        return JSONResponse(result)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


@app.post("/api/tools/traceroute")
async def api_traceroute(payload: dict):
    try:
        max_hops = int(payload.get("max_hops", 15))
        result = await traceroute_host(payload.get("host", ""), max_hops=max_hops)
        return JSONResponse(result)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
