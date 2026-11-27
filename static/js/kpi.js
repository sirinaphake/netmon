/* NetMon — kpi.js
   อ่านค่าจากส่วนที่ app.js วาดไว้แล้ว มาแสดงในการ์ดสรุป + ไฮไลต์เมนูตามส่วนที่กำลังดู
   ไม่ต้องแก้ app.js */
"use strict";
(() => {
    const $ = id => document.getElementById(id);
    const watch = (el, fn) => el && new MutationObserver(fn).observe(el, { childList: true, subtree: true, characterData: true });

    function updateOnline() {
        const rows = [...document.querySelectorAll("#ping-tbody tr")].filter(r => r.querySelector(".del-btn"));
        const on = rows.filter(r => r.querySelector(".state.ok")).length;
        $("kpi-online").textContent = rows.length ? `${on} / ${rows.length}` : "—";
        const off = rows.length - on;
        $("kpi-online-sub").textContent = !rows.length ? "ยังไม่มีปลายทาง" : off ? `ไม่ตอบสนอง ${off} รายการ` : "ทุกปลายทางตอบสนองปกติ";
        $("kpi-online-card").classList.toggle("bad", off > 0);
        $("kpi-online-card").classList.toggle("ok", rows.length > 0 && off === 0);
    }
    function updateAlerts() {
        const items = document.querySelectorAll("#alerts-list .alert-item");
        const bad = document.querySelectorAll("#alerts-list .alert-item.bad").length;
        $("kpi-alerts").textContent = items.length;
        $("kpi-alerts-sub").textContent = !items.length ? "ยังไม่มีเหตุการณ์" : bad ? `ร้ายแรง ${bad} รายการ` : "ไม่มีรายการร้ายแรง";
        $("kpi-alerts-card").classList.toggle("bad", bad > 0);
    }
    const mirror = (src, dst) => watch($(src), () => { $(dst).textContent = $(src).textContent; });

    watch($("ping-tbody"), updateOnline);
    watch($("alerts-list"), updateAlerts);
    mirror("sys-conns", "kpi-conns");
    mirror("sys-ifaces", "kpi-ifaces");

    /* ไฮไลต์เมนูตามส่วนที่กำลังเลื่อนดู */
    const links = [...document.querySelectorAll(".subnav a")];
    const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return;
        links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
    }), { rootMargin: "-20% 0px -70% 0px" });
    links.forEach(a => { const s = document.querySelector(a.getAttribute("href")); if (s) io.observe(s); });
})();