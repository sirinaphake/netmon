#!/bin/bash
echo "==========================================="
echo "  NetMon - Real-time Network Dashboard"
echo "==========================================="
echo ""
echo "Starting server on http://localhost:8000"
echo "Press Ctrl+C to stop"
echo ""
source .venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
