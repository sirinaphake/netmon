# NetMon — Real-time Network Operations Console

เว็บแอปพลิเคชันสำหรับติดตามสถานะเครือข่ายและระบบแบบเรียลไทม์ พัฒนาด้วย **Python (FastAPI + WebSocket + psutil)** พร้อมเครื่องมือวินิจฉัยเครือข่ายที่ใช้งานได้จริง

---

## Features

| Feature | รายละเอียด |
|---|---|
| **Bandwidth Monitor** | กราฟ Upload / Download แบบเรียลไทม์ (Mbps) อัปเดตทุก 2 วินาทีผ่าน WebSocket |
| **ICMP Ping & Custom Targets** | ตรวจสอบ Latency / Packet Loss พร้อมเพิ่ม-ลบ IP/Domain ที่ต้องการเฝ้าระวังได้เอง |
| **Alert Event Log** | บันทึกเหตุการณ์อัตโนมัติเมื่อ Host ขาดการเชื่อมต่อ, กลับมาออนไลน์ หรือ Latency สูง |
| **Port Scanner** | สแกนพอร์ต TCP บนเครื่องเดียวหรือค้นหาอุปกรณ์ในช่วง IP |
| **DNS Lookup** | ตรวจสอบ A / AAAA (IPv4/IPv6) และ Reverse DNS (PTR) |
| **Traceroute** | ตรวจสอบเส้นทางแพ็กเก็ตและ Latency ทีละ Hop ไปยังปลายทาง |
| **Active Connections & Export CSV** | ดูรายการ TCP/UDP Connections พร้อมโปรเซส, ตัวกรอง, Pause และส่งออกไฟล์ CSV |
| **System Health & Dark Mode** | แสดง CPU, RAM, Disk Usage, Top Processes และสลับธีม Light/Dark |

---

## Tech Stack

- **Backend**: Python 3.12, FastAPI, Uvicorn, WebSocket
- **System & Network**: `psutil`, `asyncio`, `socket`, `iputils-ping`, `traceroute`
- **Frontend**: Vanilla JavaScript, Chart.js, CSS Variables

---

## วิธีรันบนเครื่อง (Local)

```bash
cd netmon

# สร้างและเปิดใช้งาน virtual environment
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # Linux / macOS

# ติดตั้ง dependencies
pip install -r requirements.txt

# รันเซิร์ฟเวอร์
uvicorn main:app --host 0.0.0.0 --port 8000
```

เปิดเบราว์เซอร์ไปที่ `http://localhost:8000` (หรือ `http://<LAN-IP>:8000` จากอุปกรณ์อื่นในวง LAN เดียวกัน)

---

## วิธี Deploy ขึ้น Cloud (Render / Docker)

### รันด้วย Docker
```bash
docker build -t netmon .
docker run -p 8000:8000 netmon
```

### Deploy ฟรีบน Render.com
1. Push โค้ดขึ้น GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: NetMon real-time network operations console"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/netmon.git
   git push -u origin main
   ```
2. เข้า [render.com](https://render.com) → **New +** → **Web Service** → เชื่อมต่อ Repository `netmon`
3. เลือก **Language: Docker** → เลือกแผน **Free** → กด **Create Web Service**
4. รอ Build เสร็จจะได้ลิงก์ `https://netmon-xxxx.onrender.com` ใช้งานได้ทันที

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Dashboard UI |
| `WS` | `/ws` | WebSocket stream (metrics, ping, alerts) |
| `GET` | `/api/snapshot` | System & network snapshot |
| `GET` | `/api/targets` | รายการ Ping targets |
| `POST` | `/api/targets` | เพิ่ม Ping target (`{"name": "...", "host": "..."}`) |
| `DELETE` | `/api/targets/{host}` | ลบ Ping target |
| `POST` | `/api/scan/host` | สแกนพอร์ตเครื่องเดียว |
| `POST` | `/api/scan/network` | สแกนช่วง IP |
| `POST` | `/api/tools/dns` | DNS & Reverse PTR lookup |
| `POST` | `/api/tools/traceroute` | Traceroute ไปยังปลายทาง |
