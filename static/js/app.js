/* NetMon Console — app.js */
"use strict";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const COLORS = { down: "#22d3ee", up: "#34d399", ok: "#10b981", warn: "#fbbf24", bad: "#fb7185" };
const MAX_POINTS = 60;
let bwChart = null;
let isPaused = false;

/* ── Dark Mode ──────────────────────────────────────────── */
const html = document.documentElement;
const themeBtn = $("theme-toggle");

function applyTheme(dark) {
  html.classList.toggle("dark", dark);
  const moon = $("theme-icon-moon");
  const sun = $("theme-icon-sun");
  if (moon && sun) {
    moon.classList.toggle("hidden", dark);
    sun.classList.toggle("hidden", !dark);
  }
  localStorage.setItem("netmon-theme", dark ? "dark" : "light");
  if (bwChart) {
    bwChart.options.scales.y.grid.color = dark
      ? "rgba(145,167,189,.14)"
      : "rgba(139,162,180,.15)";
    bwChart.options.scales.y.ticks.color = dark ? "#91a7bd" : "#8ba2b4";
    bwChart.options.plugins.tooltip.backgroundColor = dark ? "#0b1c2d" : "#ffffff";
    bwChart.options.plugins.tooltip.borderColor = dark ? "#29445c" : "#dce1e8";
    bwChart.options.plugins.tooltip.titleColor = dark ? "#b9d0df" : "#667286";
    bwChart.options.plugins.tooltip.bodyColor = dark ? "#e8f2fb" : "#17212f";
    bwChart.update("none");
  }
}

if (themeBtn) {
  themeBtn.addEventListener("click", () => applyTheme(!html.classList.contains("dark")));
}

/* ── Pause / Resume Live ────────────────────────────────── */
const pauseBtn = $("pause-btn");
if (pauseBtn) {
  pauseBtn.addEventListener("click", () => {
    isPaused = !isPaused;
    pauseBtn.classList.toggle("paused", isPaused);
    $("pause-text").textContent = isPaused ? "Paused" : "Live";
  });
}

/* ── Clock ─────────────────────────────────────────────── */
function updateClock() {
  $("clock").textContent = new Date().toLocaleTimeString("th-TH");
}
setInterval(updateClock, 1000);
updateClock();

/* ── Formatting ────────────────────────────────────────── */
function splitRate(mbps) {
  mbps = Number(mbps) || 0;
  if (mbps >= 1) return { v: mbps.toFixed(2), u: "Mbps" };
  return { v: (mbps * 1000).toFixed(1), u: "Kbps" };
}
const fmtRate = mbps => { const r = splitRate(mbps); return `${r.v} ${r.u}`; };

function fmtBytes(b) {
  b = Number(b) || 0;
  if (b >= 1e9) return (b / 1e9).toFixed(2) + " GB";
  if (b >= 1e6) return (b / 1e6).toFixed(2) + " MB";
  if (b >= 1e3) return (b / 1e3).toFixed(1) + " KB";
  return b + " B";
}

const levelColor = p => (p > 85 ? COLORS.bad : p > 65 ? COLORS.warn : COLORS.ok);

/* ── Bandwidth chart ───────────────────────────────────── */
function areaGradient(hex) {
  return ctx => {
    const { chart } = ctx;
    if (!chart.chartArea) return hex + "22";
    const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
    g.addColorStop(0, hex + "4d");
    g.addColorStop(1, hex + "00");
    return g;
  };
}

function initChart() {
  if (typeof Chart === "undefined") {
    document.querySelector(".chart-wrap").innerHTML =
      '<p class="empty">โหลด Chart.js ไม่สำเร็จ ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วรีเฟรชหน้า</p>';
    return;
  }
  Chart.defaults.font.family = '"Anuphan", "IBM Plex Sans Thai", sans-serif';
  Chart.defaults.color = "#8ba2b4";

  const mk = (label, color) => ({
    label,
    data: Array(MAX_POINTS).fill(0),
    borderColor: color,
    backgroundColor: areaGradient(color),
    borderWidth: 2,
    pointRadius: 0,
    pointHoverRadius: 4,
    fill: true,
    tension: 0.35,
  });

  bwChart = new Chart($("bwChart").getContext("2d"), {
    type: "line",
    data: {
      labels: Array.from({ length: MAX_POINTS }, (_, i) => `${MAX_POINTS - i} วินาทีก่อน`),
      datasets: [mk("ดาวน์โหลด", COLORS.down), mk("อัปโหลด", COLORS.up)],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { display: false },
        y: {
          beginAtZero: true,
          grid: { color: "rgba(139,162,180,.15)" },
          border: { display: false },
          ticks: { maxTicksLimit: 5, callback: v => v + " Mbps" },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#ffffff",
          borderColor: "#dce1e8",
          borderWidth: 1,
          padding: 10,
          titleColor: "#667286",
          bodyColor: "#17212f",
          boxPadding: 4,
          callbacks: { label: c => `${c.dataset.label}: ${fmtRate(c.parsed.y)}` },
        },
      },
    },
  });
}

function pushBandwidth(history) {
  const toSeries = key => {
    const arr = history.map(h => +(Number(h[key]) || 0).toFixed(3));
    while (arr.length < MAX_POINTS) arr.unshift(0);
    return arr.slice(-MAX_POINTS);
  };
  const down = toSeries("download_mbps");
  const up = toSeries("upload_mbps");

  if (bwChart) {
    bwChart.data.datasets[0].data = down;
    bwChart.data.datasets[1].data = up;
    bwChart.update("none");
  }
  $("download-peak").textContent = fmtRate(Math.max(...down));
  $("upload-peak").textContent = fmtRate(Math.max(...up));
}

/* ── Gauges ────────────────────────────────────────────── */
const RING = 263.9;
function setRing(ringId, valId, pct) {
  pct = Math.max(0, Math.min(100, Number(pct) || 0));
  const ring = $(ringId);
  ring.style.strokeDashoffset = RING * (1 - pct / 100);
  ring.style.stroke = levelColor(pct);
  $(valId).textContent = Math.round(pct);
}

/* ── Metrics ───────────────────────────────────────────── */
function renderMetrics(d) {
  const bw = d.bandwidth || {};
  const dl = splitRate(bw.download_mbps);
  const ul = splitRate(bw.upload_mbps);
  $("download-val").textContent = dl.v;
  $("download-unit").textContent = dl.u;
  $("upload-val").textContent = ul.v;
  $("upload-unit").textContent = ul.u;

  setRing("cpu-ring", "cpu-val", d.cpu && d.cpu.percent);
  setRing("mem-ring", "mem-val", d.memory && d.memory.percent);

  if (d.hostname) $("hostname").textContent = d.hostname;
  if (d.bandwidth_history && d.bandwidth_history.length) pushBandwidth(d.bandwidth_history);

  const ifaces = d.interfaces || [];
  $("sys-ifaces").textContent = ifaces.filter(i => i.is_up).length + " / " + ifaces.length;
  renderInterfaces(ifaces);

  allConns = d.connections || [];
  $("sys-conns").textContent = allConns.length;
  renderConnections();

  if (d.disk) renderDisk(d.disk);
  renderTopProcesses(allConns);
}

/* ── Disk ──────────────────────────────────────────────── */
function renderDisk(disk) {
  const pct = Number(disk.percent) || 0;
  const bar = $("disk-bar");
  const pctEl = $("disk-text");
  const detail = $("disk-detail");

  bar.style.width = pct + "%";
  bar.className = "disk-fill" + (pct > 90 ? " bad" : pct > 75 ? " warn" : "");
  pctEl.textContent = pct.toFixed(1) + "%";
  pctEl.style.color = pct > 90 ? "var(--bad)" : pct > 75 ? "var(--warn)" : "var(--ink)";
  const freeGb = disk.free_gb != null ? disk.free_gb : Math.max(0, (disk.total_gb || 0) - (disk.used_gb || 0));
  detail.textContent = `ใช้ไป ${fmtBytes((disk.used_gb || 0) * 1e9)} จาก ${fmtBytes((disk.total_gb || 0) * 1e9)} · ว่าง ${fmtBytes(freeGb * 1e9)}`;
}

/* ── Top Processes ─────────────────────────────────────── */
function renderTopProcesses(conns) {
  const counts = {};
  conns.forEach(c => {
    const name = c.process || "unknown";
    counts[name] = (counts[name] || 0) + 1;
  });
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const box = $("top-proc-list");
  if (!sorted.length) {
    box.innerHTML = '<span class="empty">ไม่มีข้อมูล</span>';
    return;
  }
  const max = sorted[0][1];
  box.innerHTML = sorted.map(([name, cnt]) => `
    <div class="proc-row">
      <span class="proc-name" title="${esc(name)}">${esc(name)}</span>
      <div class="proc-bar-wrap">
        <div class="proc-bar" style="width:${(cnt / max * 100).toFixed(0)}%"></div>
      </div>
      <span class="proc-count">${cnt}</span>
    </div>`).join("");
}

/* ── Interfaces ────────────────────────────────────────── */
function renderInterfaces(list) {
  const box = $("interfaces-list");
  if (!list.length) { box.innerHTML = '<p class="empty">ไม่พบการ์ดเครือข่าย</p>'; return; }

  const sorted = [...list].sort((a, b) => Number(b.is_up) - Number(a.is_up));
  box.innerHTML = sorted.map(i => {
    const addrs = (i.addresses || [])
      .filter(a => a.address && !String(a.address).toLowerCase().startsWith("fe80"))
      .map(a => `<span class="chip mono">${esc(a.address)}<small>${esc(a.family)}</small></span>`);
    if (i.speed) addrs.push(`<span class="chip">${esc(i.speed)} Mbps</span>`);
    return `
      <div class="iface ${i.is_up ? "" : "down-state"}">
        <div class="iface-name">
          <span class="state ${i.is_up ? "ok" : "dim"}"><i></i></span>
          <span>${esc(i.name)}</span>
        </div>
        <div class="iface-traffic">
          <span class="d">RX ${fmtBytes(i.bytes_recv)}</span> &nbsp; <span class="u">TX ${fmtBytes(i.bytes_sent)}</span>
        </div>
        ${addrs.length ? `<div class="iface-addrs">${addrs.join("")}</div>` : ""}
      </div>`;
  }).join("");
}

/* ── Connections (with filter & CSV export) ────────────── */
let allConns = [];
const CONN_LIMIT = 200;

function connState(status) {
  if (status === "ESTABLISHED") return "ok";
  if (status === "LISTEN") return "info";
  return "dim";
}

function getFilteredConns() {
  const q = $("conn-filter").value.trim().toLowerCase();
  const st = $("conn-status").value;
  return allConns.filter(c => {
    if (st && c.status !== st) return false;
    if (!q) return true;
    return [c.local, c.remote, c.process, c.status, c.type]
      .some(v => String(v ?? "").toLowerCase().includes(q));
  });
}

function renderConnections() {
  const rows = getFilteredConns();
  $("conn-count").textContent = rows.length === allConns.length
    ? allConns.length
    : `${rows.length} / ${allConns.length}`;

  const tbody = $("conn-tbody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty">${allConns.length ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ยังไม่มีการเชื่อมต่อ"}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.slice(0, CONN_LIMIT).map(c => `
    <tr>
      <td><span class="proto ${String(c.type).toLowerCase()}">${esc(c.type)}</span></td>
      <td class="mono">${esc(c.local)}</td>
      <td class="mono">${esc(c.remote || "—")}</td>
      <td><span class="state ${connState(c.status)}"><i></i>${esc(c.status || "—")}</span></td>
      <td>${esc(c.process || "—")}</td>
    </tr>`).join("") +
    (rows.length > CONN_LIMIT
      ? `<tr><td colspan="5" class="empty">แสดง ${CONN_LIMIT} จาก ${rows.length} รายการ ใช้ช่องค้นหาเพื่อกรอง</td></tr>`
      : "");
}

$("conn-filter").addEventListener("input", renderConnections);
$("conn-status").addEventListener("change", renderConnections);

$("export-csv-btn").addEventListener("click", () => {
  const rows = getFilteredConns();
  const header = ["Protocol", "Local", "Remote", "Status", "Process"];
  const lines = [
    header.join(","),
    ...rows.map(c =>
      [c.type, c.local, c.remote || "", c.status || "", c.process || ""]
        .map(v => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `netmon-connections-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* ── Ping & Custom Targets ─────────────────────────────── */
function sparkline(values, cls) {
  const W = 72, H = 22, pad = 2;
  const nums = values.filter(v => v != null);
  if (nums.length < 2) return '<span class="hint">—</span>';
  const max = Math.max(...nums, 1);
  const step = (W - pad * 2) / (values.length - 1);
  const pts = [];
  values.forEach((v, i) => {
    if (v == null) return;
    pts.push(`${(pad + i * step).toFixed(1)},${(H - pad - (v / max) * (H - pad * 2)).toFixed(1)}`);
  });
  return `<svg class="spark ${cls}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><polyline points="${pts.join(" ")}"/></svg>`;
}

function renderPing(data) {
  const results = data.current || [];
  const hist = data.history || [];
  const tbody = $("ping-tbody");
  if (!results.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">ยังไม่มีปลายทาง กดเพิ่มด้านบนได้เลย</td></tr>';
  } else {
    tbody.innerHTML = results.map(r => {
      const ok = !!r.reachable;
      const ms = r.latency_ms;
      const latCls = ms == null ? "" : ms > 200 ? "lat-bad" : ms > 100 ? "lat-warn" : "lat-ok";
      const series = hist.map(h => {
        const m = (h.results || []).find(x => x.host === r.host);
        return m && m.latency_ms != null ? m.latency_ms : null;
      });
      const sparkCls = ms > 200 ? "bad" : ms > 100 ? "slow" : "";
      const loss = r.packet_loss_pct;

      return `
        <tr>
          <td>${esc(r.name || r.host)}<span class="sub">${esc(r.host)}</span></td>
          <td class="${latCls}">${ms != null ? esc(ms) + " ms" : "—"}</td>
          <td>${ok ? sparkline(series, sparkCls) : ""}</td>
          <td class="${loss > 0 ? "lat-bad" : ""}">${loss != null ? esc(loss) + "%" : "—"}</td>
          <td><span class="state ${ok ? "ok" : "bad"}"><i></i>${ok ? "ออนไลน์" : "ไม่ตอบสนอง"}</span></td>
          <td><button class="del-btn" type="button" data-host="${esc(r.host)}" title="ลบปลายทาง">×</button></td>
        </tr>`;
    }).join("");
  }

  if (data.alerts) renderAlerts(data.alerts);
}

$("ping-tbody").addEventListener("click", async e => {
  const btn = e.target.closest(".del-btn");
  if (!btn) return;
  const host = btn.dataset.host;
  if (!host) return;
  btn.disabled = true;
  await fetch(`/api/targets/${encodeURIComponent(host)}`, { method: "DELETE" });
});

$("target-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("target-name").value.trim();
  const host = $("target-host").value.trim();
  if (!host) return;
  const res = await fetch("/api/targets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, host }),
  });
  if (res.ok) {
    $("target-name").value = "";
    $("target-host").value = "";
  }
});

/* ── Alert Event Log ───────────────────────────────────── */
function renderAlerts(alerts) {
  const box = $("alerts-list");
  if (!alerts || !alerts.length) {
    box.innerHTML = '<p class="empty">ยังไม่มีเหตุการณ์ผิดปกติ</p>';
    return;
  }
  box.innerHTML = alerts.map(a => `
    <div class="alert-item ${esc(a.severity)}">
      <span class="alert-src">${esc(a.source)}</span>
      <span class="alert-msg">${esc(a.message)}</span>
      <span class="alert-time">${esc(a.timestamp)}</span>
    </div>`).join("");
}

$("clear-alerts-btn").addEventListener("click", async () => {
  await fetch("/api/alerts/clear", { method: "POST" });
  renderAlerts([]);
});

/* ── Diagnostic Tools Tabs ─────────────────────────────── */
document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));
    tab.classList.add("active");
    const pane = $("tab-" + tab.dataset.tab);
    if (pane) pane.classList.add("active");
  });
});

const out = $("tool-results");
function setBusy(btn, busy, idleText) {
  btn.disabled = busy;
  btn.textContent = busy ? "กำลังทำงาน…" : idleText;
}
const busyMsg = text => `<p><span class="spinner"></span>${esc(text)}</p>`;
const portChips = ports => ports.length
  ? `<div class="ports">${ports.map(p => `<span class="chip">${esc(p.port)}<small>${esc(p.service)}</small></span>`).join("")}</div>`
  : '<p class="empty">ไม่พบพอร์ตที่เปิดอยู่ในกลุ่มพอร์ตทั่วไป</p>';

$("host-form").addEventListener("submit", async e => {
  e.preventDefault();
  const host = $("scan-host-input").value.trim();
  if (!host) { $("scan-host-input").focus(); return; }
  const btn = $("scan-host-btn");
  setBusy(btn, true, "สแกน");
  out.innerHTML = busyMsg(`กำลังสแกนพอร์ต ${host}`);
  try {
    const res = await fetch("/api/scan/host", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "เซิร์ฟเวอร์ตอบกลับ " + res.status);
    out.innerHTML = `
      <div class="scan-summary">
        <span>เครื่อง <b>${esc(d.host)}</b></span>
        <span>IP <b class="mono">${esc(d.ip || "ไม่ทราบ")}</b></span>
        <span>สถานะ <b>${d.reachable ? "ตอบสนอง" : "ไม่ตอบสนอง"}</b></span>
        <span>สแกนแล้ว <b>${esc(d.total_scanned)}</b> พอร์ต</span>
      </div>
      ${portChips(d.open_ports || [])}`;
  } catch (err) {
    out.innerHTML = `<p class="err-msg">สแกนไม่สำเร็จ: ${esc(err.message)}</p>`;
  }
  setBusy(btn, false, "สแกน");
});

$("net-form").addEventListener("submit", async e => {
  e.preventDefault();
  const base = $("scan-net-input").value.trim();
  const start = parseInt($("scan-start").value, 10) || 1;
  const end = parseInt($("scan-end").value, 10) || start;
  if (!base) { $("scan-net-input").focus(); return; }
  const btn = $("scan-net-btn");
  setBusy(btn, true, "สแกน");
  out.innerHTML = busyMsg(`กำลังสแกน ${base}.${start} ถึง ${base}.${end}`);
  try {
    const res = await fetch("/api/scan/network", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base_ip: base, start, end }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "เซิร์ฟเวอร์ตอบกลับ " + res.status);
    if (!data.length) {
      out.innerHTML = '<p class="empty">ไม่พบอุปกรณ์ที่ตอบสนองในช่วงนี้</p>';
    } else {
      out.innerHTML = `
        <div class="scan-summary"><span>พบอุปกรณ์ <b>${data.length}</b> เครื่อง</span></div>
        ${data.map(h => `
          <div class="scan-row">
            <span class="ip">${esc(h.ip)}</span>
            ${portChips(h.open_ports || [])}
          </div>`).join("")}`;
    }
  } catch (err) {
    out.innerHTML = `<p class="err-msg">สแกนไม่สำเร็จ: ${esc(err.message)}</p>`;
  }
  setBusy(btn, false, "สแกน");
});

$("dns-form").addEventListener("submit", async e => {
  e.preventDefault();
  const host = $("dns-input").value.trim();
  if (!host) { $("dns-input").focus(); return; }
  const btn = $("dns-btn");
  setBusy(btn, true, "ตรวจสอบ DNS");
  out.innerHTML = busyMsg(`กำลังสืบค้น DNS สำหรับ ${host}`);
  try {
    const res = await fetch("/api/tools/dns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "เซิร์ฟเวอร์ตอบกลับ " + res.status);
    if (d.error) {
      out.innerHTML = `<p class="err-msg">${esc(d.error)}</p>`;
    } else {
      const v4 = (d.ipv4 || []).map(ip => `<span class="chip mono">${esc(ip)}<small>IPv4</small></span>`).join("");
      const v6 = (d.ipv6 || []).map(ip => `<span class="chip mono">${esc(ip)}<small>IPv6</small></span>`).join("");
      out.innerHTML = `
        <div class="scan-summary">
          <span>เป้าหมาย <b>${esc(d.host)}</b></span>
          <span>Reverse PTR <b class="mono">${esc(d.reverse || "—")}</b></span>
          <span>ใช้เวลา <b>${esc(d.elapsed_ms)} ms</b></span>
        </div>
        <div class="ports">${v4}${v6 || ""}</div>`;
    }
  } catch (err) {
    out.innerHTML = `<p class="err-msg">ตรวจสอบไม่สำเร็จ: ${esc(err.message)}</p>`;
  }
  setBusy(btn, false, "ตรวจสอบ DNS");
});

$("trace-form").addEventListener("submit", async e => {
  e.preventDefault();
  const host = $("trace-input").value.trim();
  if (!host) { $("trace-input").focus(); return; }
  const btn = $("trace-btn");
  setBusy(btn, true, "เริ่ม Traceroute");
  out.innerHTML = busyMsg(`กำลัง Traceroute ไปยัง ${host} (อาจใช้เวลา 5–20 วินาที)`);
  try {
    const res = await fetch("/api/tools/traceroute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host, max_hops: 15 }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "เซิร์ฟเวอร์ตอบกลับ " + res.status);
    if (d.error && !(d.hops && d.hops.length)) {
      out.innerHTML = `<p class="err-msg">${esc(d.error)}</p>`;
    } else {
      out.innerHTML = `
        <div class="scan-summary">
          <span>ปลายทาง <b>${esc(d.host)}</b></span>
          <span>จำนวน Hop <b>${d.hops.length}</b></span>
          <span>ใช้เวลา <b>${esc((d.elapsed_ms / 1000).toFixed(1))} วินาที</b></span>
        </div>
        <table>
          <thead><tr><th>Hop</th><th>IP Address</th><th>Latency</th></tr></thead>
          <tbody>
            ${d.hops.map(h => `
              <tr>
                <td class="mono">${h.hop}</td>
                <td class="mono">${esc(h.ip)}</td>
                <td class="mono">${h.timeout ? '<span class="hint">Request timed out</span>' : esc(h.rtts.join(" / "))}</td>
              </tr>`).join("")}
          </tbody>
        </table>`;
    }
  } catch (err) {
    out.innerHTML = `<p class="err-msg">Traceroute ไม่สำเร็จ: ${esc(err.message)}</p>`;
  }
  setBusy(btn, false, "เริ่ม Traceroute");
});

/* ── WebSocket ─────────────────────────────────────────── */
let ws = null;
let reconnectTimer = null;

function setStatus(cls, text) {
  $("ws-status").className = "status " + cls;
  $("ws-text").textContent = text;
}

function connectWS() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => {
    setStatus("ok", "เชื่อมต่อแล้ว");
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  };

  ws.onmessage = ({ data }) => {
    if (isPaused) return;
    try {
      const msg = JSON.parse(data);
      if (msg.type === "metrics") renderMetrics(msg.data);
      else if (msg.type === "ping") renderPing(msg.data);
      else if (msg.type === "init") renderMetrics({ ...msg.data, bandwidth: {}, bandwidth_history: [] });
    } catch (err) { console.error("WS parse error", err); }
  };

  ws.onclose = () => {
    setStatus("err", "ขาดการเชื่อมต่อ กำลังลองใหม่");
    reconnectTimer = setTimeout(connectWS, 3000);
  };
  ws.onerror = () => ws.close();
}

initChart();
(function initTheme() {
  const saved = localStorage.getItem("netmon-theme");
  // Premium Dark is the default on first visit; a saved user preference wins.
  applyTheme(saved ? saved === "dark" : true);
})();
connectWS();