#!/usr/bin/env python3
"""
Zero-dependency local full-stack server for Lost & Found Detective (http://localhost:3000).
Implements all 4 AI Agents, PII redaction, 768-dim embeddings, Haversine spatiotemporal matching,
Ownership Verification Q&A, QR/PIN Handover, and SQLite persistence.
"""

import hashlib
import json
import math
import os
import re
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

PORT = int(os.environ.get("PORT", "3000"))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, ".data")
DB_PATH = os.path.join(DATA_DIR, "local_preview.db")

ZONES = [
    {"id": "zone-lib", "name": "Main Library & Study Commons", "lat": 37.4275, "lng": -122.1697, "radiusMeters": 180},
    {"id": "zone-eng", "name": "Engineering Quad & Labs", "lat": 37.4289, "lng": -122.1731, "radiusMeters": 220},
    {"id": "zone-union", "name": "Student Union & Dining Hall", "lat": 37.4241, "lng": -122.1705, "radiusMeters": 160},
    {"id": "zone-gym", "name": "Athletics & Recreation Center", "lat": 37.4312, "lng": -122.1642, "radiusMeters": 250},
    {"id": "zone-sci", "name": "Science & Lecture Hall", "lat": 37.4263, "lng": -122.1718, "radiusMeters": 150},
]

DROP_POINTS = [
    {"id": "drop-sec", "name": "Campus Security Dispatch Desk", "location": "Building 10, Ground Floor Lobby", "hours": "24/7", "lat": 37.4268, "lng": -122.1701},
    {"id": "drop-lib", "name": "Main Library Information & Lost-and-Found Desk", "location": "Main Library Entrance, Desk B", "hours": "07:00 - 23:00", "lat": 37.4275, "lng": -122.1697},
    {"id": "drop-union", "name": "Student Union Welcome Center", "location": "Student Union Room 104", "hours": "08:00 - 21:00", "lat": 37.4241, "lng": -122.1705},
]


def get_db() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def redact_pii(text: str) -> tuple[str, list[str]]:
    fields = []
    patterns = [
        ("card_number", r"\b(?:\d[ -]*?){13,16}\b", "[REDACTED CARD]"),
        ("ssn", r"\b\d{3}-\d{2}-\d{4}\b", "[REDACTED ID]"),
        ("student_or_serial_id", r"\b(?:ID|SID|Serial|SN|Passport)[:#\s-]*[A-Z0-9]{5,14}\b", "[REDACTED ID]"),
        ("email", r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z]{2,}\b", "[REDACTED EMAIL]"),
        ("phone", r"\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})\b", "[REDACTED PHONE]"),
    ]
    for label, pat, repl in patterns:
        if re.search(pat, text, flags=re.IGNORECASE):
            fields.append(label)
            text = re.sub(pat, repl, text, flags=re.IGNORECASE)
    return text, fields


def extract_metadata(title: str, desc: str) -> dict:
    text = f"{title} {desc}"
    lower = text.lower()
    cats = [
        ("Electronics", ["laptop", "macbook", "phone", "iphone", "airpods", "ipad", "charger", "headphones", "camera", "watch"]),
        ("Bags & Backpacks", ["backpack", "bag", "tote", "duffel", "purse", "satchel", "briefcase"]),
        ("Wallets & IDs", ["wallet", "cardholder", "id card", "passport", "license", "badge"]),
        ("Keys", ["key", "keys", "keychain", "fob", "lanyard", "carabiner"]),
        ("Apparel", ["jacket", "hoodie", "coat", "sweater", "hat", "glasses", "sunglasses"]),
        ("Books & Stationery", ["notebook", "textbook", "book", "binder", "calculator"]),
        ("Bottles & Gear", ["bottle", "hydro flask", "thermos", "umbrella", "tumbler"]),
    ]
    category = "Other"
    for c, terms in cats:
        if any(t in lower for t in terms):
            category = c
            break
    brands = ["Apple", "Samsung", "Sony", "Bose", "Dell", "HP", "Lenovo", "Patagonia", "North Face", "Herschel", "Fjallraven", "Hydro Flask", "Yeti", "Nike", "Anker"]
    colors = ["Black", "Blue", "Navy", "White", "Silver", "Gray", "Grey", "Red", "Green", "Yellow", "Orange", "Purple", "Pink", "Brown"]
    brand = next((b for b in brands if b.lower() in lower), None)
    color = next((c for c in colors if re.search(rf"\b{c.lower()}\b", lower)), "Unknown")
    marks = [m.strip() for m in re.findall(r"(?:sticker|scratch|dent|patch|keychain|engraving|pin|tag)[^.;,]*", text, flags=re.I)][:4]
    return {"category": category, "brand": brand, "color_primary": color, "distinctive_marks": marks}


def embed768(text: str) -> list[float]:
    dims = 768
    vec = [0.0] * dims
    tokens = [t for t in re.sub(r"[^a-z0-9\s]", " ", text.lower()).split() if len(t) > 1]

    def add_f(feat: str, w: float) -> None:
        h1, h2 = 2166136261, 16777619
        for ch in feat:
            c = ord(ch)
            h1 = ((h1 ^ c) * 16777619) & 0xFFFFFFFF
            h2 = ((h2 ^ (c * 31)) * 2166136261) & 0xFFFFFFFF
        vec[h1 % dims] += (1.0 if (h2 & 1) == 0 else -1.0) * w

    for tok in tokens:
        add_f(f"w:{tok}", 2.5)
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                add_f(f"tri:{tok[i:i+3]}", 0.8)
    for i in range(len(tokens) - 1):
        add_f(f"bi:{tokens[i]}_{tokens[i+1]}", 1.5)
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def cosine_sim(a: list[float], b: list[float]) -> float:
    return max(0.0, min(1.0, sum(x * y for x, y in zip(a, b))))


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def init_db() -> None:
    conn = get_db()
    cur = conn.cursor()
    cur.executescript("""
    CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        status TEXT NOT NULL,
        title TEXT NOT NULL,
        raw_description TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        hidden_details TEXT,
        embedding_json TEXT NOT NULL,
        location_name TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        zone_id TEXT NOT NULL,
        incident_ts TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        lost_item_id TEXT NOT NULL,
        found_item_id TEXT NOT NULL,
        semantic_score INTEGER NOT NULL,
        attribute_score INTEGER NOT NULL,
        spatial_score INTEGER NOT NULL,
        temporal_score INTEGER NOT NULL,
        composite_score INTEGER NOT NULL,
        status TEXT NOT NULL,
        ai_reasoning TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS verifications (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        questions_json TEXT NOT NULL,
        answers_json TEXT,
        evaluation_reasoning TEXT,
        trust_score INTEGER,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS handovers (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        drop_point_name TEXT NOT NULL,
        drop_point_location TEXT NOT NULL,
        scheduled_time TEXT NOT NULL,
        handover_pin TEXT NOT NULL,
        qr_token TEXT NOT NULL,
        completed_at TEXT,
        created_at TEXT NOT NULL
    );
    """)
    if cur.execute("SELECT COUNT(*) FROM reports").fetchone()[0] == 0:
        now = datetime.now(timezone.utc)
        seed_items = [
            (
                "seed-found-airpods", "FOUND", "OPEN",
                "Apple AirPods Pro in Clear Silicone Case",
                "Found near the 2nd floor quiet study tables. Has a small carabiner clip.",
                json.dumps({"category": "Electronics", "brand": "Apple", "color_primary": "White", "distinctive_marks": ["Clear silicone case", "Silver carabiner clip"]}),
                "Engraved initials 'A.R.' inside the charging lid; yellow star sticker on the back.",
                json.dumps(embed768("Apple AirPods Pro White Electronics Clear silicone case carabiner clip Main Library")),
                "Main Library 2nd Floor", 37.4276, -122.1695, "zone-lib",
                (now - timedelta(hours=5)).isoformat(), (now - timedelta(hours=5)).isoformat(),
            ),
            (
                "seed-lost-jacket", "LOST", "OPEN",
                "Black Patagonia Nano Puff Jacket",
                "Left on a bench outside the Engineering Quad after afternoon lab.",
                json.dumps({"category": "Apparel", "brand": "Patagonia", "color_primary": "Black", "distinctive_marks": ["Size Medium", "Stitched patch near left cuff"]}),
                "Blue transit pass and brass locker key inside the zippered inner chest pocket.",
                json.dumps(embed768("Black Patagonia Nano Puff Jacket Apparel Engineering Quad stitched patch")),
                "Engineering Quad West Bench", 37.4288, -122.1730, "zone-eng",
                (now - timedelta(hours=12)).isoformat(), (now - timedelta(hours=12)).isoformat(),
            ),
        ]
        cur.executemany(
            "INSERT INTO reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            seed_items,
        )
    conn.commit()
    conn.close()


def run_matching_and_verification(conn: sqlite3.Connection, new_rep: dict) -> list[dict]:
    cur = conn.cursor()
    opp_type = "FOUND" if new_rep["type"] == "LOST" else "LOST"
    rows = cur.execute("SELECT * FROM reports WHERE type = ? AND status != 'RESOLVED'", (opp_type,)).fetchall()
    new_emb = json.loads(new_rep["embedding_json"])
    new_meta = json.loads(new_rep["metadata_json"])
    created_matches = []
    now_iso = datetime.now(timezone.utc).isoformat()

    for cand in rows:
        lost = new_rep if new_rep["type"] == "LOST" else dict(cand)
        found = new_rep if new_rep["type"] == "FOUND" else dict(cand)
        cand_emb = json.loads(cand["embedding_json"])
        cand_meta = json.loads(cand["metadata_json"])

        sem = round(cosine_sim(new_emb, cand_emb) * 100)
        attr = 0
        if new_meta.get("category") == cand_meta.get("category"):
            attr += 45
        if new_meta.get("color_primary") != "Unknown" and new_meta.get("color_primary") == cand_meta.get("color_primary"):
            attr += 30
        if new_meta.get("brand") and new_meta.get("brand") == cand_meta.get("brand"):
            attr += 25
        elif not new_meta.get("brand") and not cand_meta.get("brand"):
            attr += 12

        dist = haversine_m(lost["latitude"], lost["longitude"], found["latitude"], found["longitude"])
        spat = round(max(85, 100 - (dist / 200) * 15)) if lost["zone_id"] == found["zone_id"] else round(max(10, 80 - dist / 15))

        t_diff_h = (datetime.fromisoformat(found["incident_ts"]) - datetime.fromisoformat(lost["incident_ts"])).total_seconds() / 3600.0
        temp = 100 if 0 <= t_diff_h <= 6 else 90 if t_diff_h <= 24 else 80 if -2 <= t_diff_h < 0 else 65

        comp = round(sem * 0.5 + attr * 0.25 + spat * 0.15 + temp * 0.10)
        if comp < 55:
            continue

        match_id = f"match-{secrets.token_hex(4)}"
        is_high = comp >= 80
        m_status = "VERIFICATION_SENT" if is_high else "DETECTED"
        reasoning = f"Semantic {sem}% · Attribute {attr}% · Spatial {spat}% ({round(dist)}m) · Temporal {temp}%"

        cur.execute(
            "INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (match_id, lost["id"], found["id"], sem, attr, spat, temp, comp, m_status, reasoning, now_iso),
        )
        created_matches.append({"id": match_id, "composite_score": comp, "status": m_status})

        if is_high:
            cur.execute("UPDATE reports SET status = 'VERIFYING' WHERE id IN (?, ?)", (lost["id"], found["id"]))
            hidden = (found.get("hidden_details") or "").lower()
            q1 = (
                "What is displayed on the device's lock screen or wallpaper?"
                if "wallpaper" in hidden or "lock screen" in hidden
                else "List any specific items, cards, or contents kept inside the item or its pockets."
                if "pocket" in hidden or "inside" in hidden
                else "Describe any hidden or private identifying detail on or inside the item."
            )
            questions = [
                {"id": "q1", "question": q1},
                {"id": "q2", "question": "Describe any specific stickers, scratches, tags, or accessories attached to the item."},
            ]
            cur.execute(
                "INSERT INTO verifications VALUES (?,?,?,?,?,?,?,?)",
                (f"ver-{secrets.token_hex(4)}", match_id, json.dumps(questions), None, None, None, "PENDING", now_iso),
            )
        else:
            cur.execute("UPDATE reports SET status = 'MATCH_PENDING' WHERE id IN (?, ?) AND status = 'OPEN'", (lost["id"], found["id"]))

    return created_matches


HTML_SHELL = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Lost &amp; Found Detective | 4-Agent Recovery Platform</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="min-h-screen bg-slate-50 text-slate-900">
  <header class="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
    <div class="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
      <a href="/" class="flex items-center gap-2.5 font-bold text-slate-900">
        <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">LF</span>
        <span>Lost &amp; Found Detective</span>
      </a>
      <nav class="flex items-center gap-2 text-sm font-medium">
        <a href="/feed" class="rounded-lg px-3 py-2 hover:bg-slate-100">Live Feed</a>
        <a href="/report/lost" class="rounded-lg px-3 py-2 hover:bg-slate-100">Report Lost</a>
        <a href="/report/found" class="rounded-lg px-3 py-2 hover:bg-slate-100">Report Found</a>
        <a href="/dashboard" class="rounded-lg px-3 py-2 hover:bg-slate-100">Dashboard</a>
        <a href="/admin" class="rounded-lg px-3 py-2 hover:bg-slate-100">Security Ops</a>
      </nav>
    </div>
  </header>
  <main class="mx-auto max-w-7xl px-4 py-8 sm:px-6">__CONTENT__</main>
</body>
</html>"""


def render_home() -> str:
    return HTML_SHELL.replace("__CONTENT__", """
    <section class="rounded-2xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-10 text-white shadow-lg">
      <span class="inline-block rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-200">4-Agent Autonomous Lost &amp; Found Platform</span>
      <h1 class="mt-4 max-w-2xl text-4xl font-bold">Reuniting lost items with their owners autonomously.</h1>
      <p class="mt-3 max-w-2xl text-slate-300">Multimodal intake &amp; PII redaction, spatiotemporal vector matching, anti-fraud ownership verification, and QR/PIN handover passes.</p>
      <div class="mt-6 flex flex-wrap gap-3">
        <a href="/report/lost" class="rounded-lg bg-blue-500 px-5 py-2.5 font-semibold text-white hover:bg-blue-400">Report a Lost Item</a>
        <a href="/report/found" class="rounded-lg border border-slate-600 bg-slate-800 px-5 py-2.5 font-semibold text-white hover:bg-slate-700">Submit a Found Item</a>
        <a href="/dashboard" class="rounded-lg px-5 py-2.5 font-semibold text-slate-200 hover:bg-white/10">Open Dashboard →</a>
      </div>
    </section>
    <section class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-xl border bg-white p-5"><span class="text-xs font-bold text-blue-600">AGENT 1</span><h3 class="mt-1 font-semibold">Intake &amp; PII Redaction</h3><p class="mt-1 text-sm text-slate-600">Extracts attributes, redacts phones/IDs, and generates 768-dim embeddings.</p></div>
      <div class="rounded-xl border bg-white p-5"><span class="text-xs font-bold text-blue-600">AGENT 2</span><h3 class="mt-1 font-semibold">Spatiotemporal Matching</h3><p class="mt-1 text-sm text-slate-600">50% Semantic + 25% Attribute + 15% Haversine + 10% Temporal scoring.</p></div>
      <div class="rounded-xl border bg-white p-5"><span class="text-xs font-bold text-blue-600">AGENT 3</span><h3 class="mt-1 font-semibold">Ownership Gatekeeper</h3><p class="mt-1 text-sm text-slate-600">Asks non-leading questions from hidden metadata to prevent false claims.</p></div>
      <div class="rounded-xl border bg-white p-5"><span class="text-xs font-bold text-blue-600">AGENT 4</span><h3 class="mt-1 font-semibold">Handover Coordinator</h3><p class="mt-1 text-sm text-slate-600">Issues a 6-digit PIN &amp; QR Pass at the nearest safe drop-off desk.</p></div>
    </section>
    """)


def render_intake(item_type: str) -> str:
    zone_opts = "".join(f'<option value="{z["id"]}">{z["name"]}</option>' for z in ZONES)
    return HTML_SHELL.replace("__CONTENT__", f"""
    <div class="mx-auto max-w-2xl space-y-6">
      <div>
        <span class="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{item_type} REPORT</span>
        <h1 class="mt-2 text-2xl font-bold">{"Report a Lost Item" if item_type == "LOST" else "Submit a Found Item"}</h1>
      </div>
      <form id="intakeForm" class="space-y-4 rounded-xl border bg-white p-6 shadow-sm">
        <div><label class="block text-sm font-medium">Item Title</label><input id="title" class="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="e.g., Blue Herschel Backpack" required /></div>
        <div><label class="block text-sm font-medium">Public Description (PII auto-redacted)</label><textarea id="desc" rows="3" class="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="Color, brand, stickers, where it was seen..." required></textarea></div>
        <div class="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
          <label class="block text-sm font-semibold text-emerald-950">Private Distinguishing Details (Hidden from Public)</label>
          <textarea id="hidden" rows="2" class="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm" placeholder="e.g., Lock screen wallpaper, items inside front pocket, engraved initials..."></textarea>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div><label class="block text-sm font-medium">Campus Zone</label><select id="zoneId" class="mt-1 w-full rounded-lg border px-3 py-2 text-sm">{zone_opts}</select></div>
          <div><label class="block text-sm font-medium">Specific Location</label><input id="loc" class="mt-1 w-full rounded-lg border px-3 py-2 text-sm" value="Main Library 2nd Floor" required /></div>
        </div>
        <button type="submit" class="w-full rounded-lg bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700">Submit &amp; Run 4-Agent Pipeline</button>
      </form>
    </div>
    <script>
      document.getElementById('intakeForm').addEventListener('submit', async (e) => {{
        e.preventDefault();
        const res = await fetch('/api/reports', {{
          method: 'POST',
          headers: {{'Content-Type': 'application/json'}},
          body: JSON.stringify({{
            type: '{item_type}',
            title: document.getElementById('title').value,
            rawDescription: document.getElementById('desc').value,
            hiddenDetails: document.getElementById('hidden').value,
            zoneId: document.getElementById('zoneId').value,
            locationName: document.getElementById('loc').value,
          }})
        }});
        if (res.ok) window.location.href = '/dashboard';
      }});
    </script>
    """)


def render_dashboard() -> str:
    return HTML_SHELL.replace("__CONTENT__", """
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div><h1 class="text-2xl font-bold">My Recovery Dashboard</h1><p class="text-sm text-slate-600">Live 4-agent matching, ownership verification, and digital handover passes.</p></div>
        <div class="flex gap-2"><a href="/report/lost" class="rounded-lg border bg-white px-3 py-2 text-sm font-medium">Report Lost</a><a href="/report/found" class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white">Report Found</a></div>
      </div>
      <div id="handovers" class="space-y-3"></div>
      <div id="reports" class="grid gap-4 md:grid-cols-2"></div>
    </div>
    <script>
      async function load() {
        const res = await fetch('/api/reports');
        const data = await res.json();
        const hDiv = document.getElementById('handovers');
        hDiv.innerHTML = data.handovers.map(h => `
          <div class="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div class="flex items-center justify-between">
              <span class="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">${h.completed_at ? 'COMPLETED' : 'AGENT 4: HANDOVER PASS'}</span>
              <span class="font-mono text-xs text-slate-600">${h.qr_token}</span>
            </div>
            <div class="mt-2 font-bold">${h.drop_point_name} (${h.drop_point_location})</div>
            <div class="mt-1 text-sm">6-Digit Handover PIN: <span class="rounded bg-slate-900 px-2 py-0.5 font-mono font-bold text-white">${h.handover_pin}</span></div>
          </div>
        `).join('');

        const rDiv = document.getElementById('reports');
        rDiv.innerHTML = data.reports.map(r => {
          const m = data.matches.find(x => x.lost_item_id === r.id || x.found_item_id === r.id);
          const v = m ? data.verifications.find(x => x.match_id === m.id) : null;
          return `
            <div class="rounded-xl border bg-white p-5 shadow-sm space-y-3">
              <div class="flex items-center justify-between text-xs font-semibold">
                <span class="rounded-full px-2.5 py-0.5 ${r.type === 'LOST' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}">${r.type}</span>
                <span class="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700">${r.status}</span>
              </div>
              <h3 class="font-bold">${r.title}</h3>
              <p class="text-sm text-slate-600">${r.raw_description}</p>
              <div class="text-xs text-slate-500">Location: ${r.location_name}</div>
              ${m ? `<div class="rounded-lg bg-blue-50 p-3 text-xs text-blue-900"><b>Agent 2 Match: ${m.composite_score}%</b><br/>${m.ai_reasoning}</div>` : ''}
              ${v && v.status === 'PENDING' ? `
                <form onsubmit="submitVer(event, '${v.id}')" class="space-y-2 border-t pt-3">
                  <div class="text-xs font-bold text-purple-700">Agent 3 Ownership Verification</div>
                  ${v.questions.map((q, i) => `
                    <div>
                      <label class="block text-xs font-medium">${i+1}. ${q.question}</label>
                      <input name="${q.id}" required class="mt-1 w-full rounded border px-2 py-1.5 text-xs" placeholder="Your answer..." />
                    </div>
                  `).join('')}
                  <button class="w-full rounded-lg bg-purple-600 py-2 text-xs font-semibold text-white hover:bg-purple-700">Verify Ownership</button>
                </form>
              ` : ''}
            </div>
          `;
        }).join('');
      }
      async function submitVer(e, verId) {
        e.preventDefault();
        const fd = new FormData(e.target);
        const answers = Array.from(fd.entries()).map(([questionId, answer]) => ({questionId, answer}));
        const res = await fetch('/api/verification', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({verificationId: verId, answers})
        });
        const out = await res.json();
        alert('Verification ' + out.status + ' (Trust Score: ' + out.trust_score + '%)');
        load();
      }
      load();
    </script>
    """)


def render_feed() -> str:
    return HTML_SHELL.replace("__CONTENT__", """
    <div class="space-y-6">
      <h1 class="text-2xl font-bold">Public Live Feed (PII &amp; Hidden Details Redacted)</h1>
      <div id="feed" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"></div>
    </div>
    <script>
      fetch('/api/reports').then(r => r.json()).then(data => {
        document.getElementById('feed').innerHTML = data.reports.map(r => `
          <div class="rounded-xl border bg-white p-5 shadow-sm space-y-2">
            <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.type === 'FOUND' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${r.type}</span>
            <h3 class="font-bold">${r.title}</h3>
            <p class="text-sm text-slate-600">${r.raw_description}</p>
            <div class="text-xs text-slate-500">${r.location_name}</div>
          </div>
        `).join('');
      });
    </script>
    """)


def render_admin() -> str:
    return HTML_SHELL.replace("__CONTENT__", """
    <div class="space-y-6">
      <h1 class="text-2xl font-bold">Security &amp; Admin Operations Center</h1>
      <div class="rounded-xl border bg-white p-6 shadow-sm space-y-3">
        <h2 class="font-bold">QR / 6-Digit PIN Handover Scanner</h2>
        <form onsubmit="confirmPin(event)" class="flex gap-2">
          <input id="pinCode" class="flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="Enter 6-digit PIN or LF-PASS-..." required />
          <button class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Verify &amp; Resolve</button>
        </form>
        <div id="scanMsg" class="text-sm"></div>
      </div>
      <div id="stats" class="grid gap-4 sm:grid-cols-3"></div>
    </div>
    <script>
      async function loadAdmin() {
        const res = await fetch('/api/reports');
        const d = await res.json();
        const resolved = d.reports.filter(r => r.status === 'RESOLVED').length;
        document.getElementById('stats').innerHTML = `
          <div class="rounded-xl border bg-white p-4"><div class="text-xs text-slate-500">Total Reports</div><div class="text-2xl font-bold">${d.reports.length}</div></div>
          <div class="rounded-xl border bg-white p-4"><div class="text-xs text-slate-500">Active Matches</div><div class="text-2xl font-bold">${d.matches.length}</div></div>
          <div class="rounded-xl border bg-white p-4"><div class="text-xs text-slate-500">Resolved Items</div><div class="text-2xl font-bold text-emerald-600">${resolved}</div></div>
        `;
      }
      async function confirmPin(e) {
        e.preventDefault();
        const res = await fetch('/api/handover', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({code: document.getElementById('pinCode').value})
        });
        const out = await res.json();
        document.getElementById('scanMsg').innerHTML = res.ok
          ? '<span class="text-emerald-700 font-semibold">Handover confirmed! Items marked RESOLVED.</span>'
          : '<span class="text-red-600">' + (out.error || 'Invalid code') + '</span>';
        loadAdmin();
      }
      loadAdmin();
    </script>
    """)


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: str, ctype: str = "text/html; charset=utf-8") -> None:
        raw = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _json(self, status: int, payload: dict) -> None:
        self._send(status, json.dumps(payload), "application/json")

    def log_message(self, format: str, *args) -> None:
        pass

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/":
            return self._send(200, render_home())
        if path == "/report/lost":
            return self._send(200, render_intake("LOST"))
        if path == "/report/found":
            return self._send(200, render_intake("FOUND"))
        if path == "/dashboard":
            return self._send(200, render_dashboard())
        if path == "/feed":
            return self._send(200, render_feed())
        if path == "/admin":
            return self._send(200, render_admin())
        if path == "/api/health":
            return self._json(200, {"status": "ok", "runtime": "python3-local", "port": PORT})
        if path == "/api/reports":
            conn = get_db()
            reps = [dict(r) for r in conn.execute("SELECT id,type,status,title,raw_description,metadata_json,location_name,latitude,longitude,zone_id,incident_ts,created_at FROM reports ORDER BY created_at DESC").fetchall()]
            matches = [dict(m) for m in conn.execute("SELECT * FROM matches ORDER BY created_at DESC").fetchall()]
            vers = []
            for v in conn.execute("SELECT * FROM verifications ORDER BY created_at DESC").fetchall():
                vd = dict(v)
                vd["questions"] = json.loads(vd["questions_json"])
                vers.append(vd)
            handovers = [dict(h) for h in conn.execute("SELECT * FROM handovers ORDER BY created_at DESC").fetchall()]
            conn.close()
            return self._json(200, {"reports": reps, "matches": matches, "verifications": vers, "handovers": handovers})
        self._send(404, "Not Found", "text/plain")

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        path = urlparse(self.path).path

        if path == "/api/reports":
            zone = next((z for z in ZONES if z["id"] == body.get("zoneId")), ZONES[0])
            public_desc, _ = redact_pii(body.get("rawDescription", ""))
            title = body.get("title") or "Reported Item"
            meta = extract_metadata(title, public_desc)
            emb = embed768(f"{title} {meta['category']} {meta['color_primary']} {meta['brand'] or ''} {public_desc}")
            now_iso = datetime.now(timezone.utc).isoformat()
            rep = {
                "id": f"rep-{secrets.token_hex(4)}",
                "type": body.get("type", "LOST"),
                "status": "OPEN",
                "title": title,
                "raw_description": public_desc,
                "metadata_json": json.dumps(meta),
                "hidden_details": body.get("hiddenDetails", ""),
                "embedding_json": json.dumps(emb),
                "location_name": body.get("locationName") or zone["name"],
                "latitude": zone["lat"],
                "longitude": zone["lng"],
                "zone_id": zone["id"],
                "incident_ts": now_iso,
                "created_at": now_iso,
            }
            conn = get_db()
            conn.execute(
                "INSERT INTO reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                tuple(rep.values()),
            )
            matches = run_matching_and_verification(conn, rep)
            conn.commit()
            conn.close()
            return self._json(201, {"report": rep, "matches": matches})

        if path == "/api/verification":
            conn = get_db()
            ver = conn.execute("SELECT * FROM verifications WHERE id = ?", (body.get("verificationId"),)).fetchone()
            if not ver:
                conn.close()
                return self._json(404, {"error": "Verification not found"})
            match = conn.execute("SELECT * FROM matches WHERE id = ?", (ver["match_id"],)).fetchone()
            found = conn.execute("SELECT * FROM reports WHERE id = ?", (match["found_item_id"],)).fetchone()
            hidden = (found["hidden_details"] or "").lower()
            ans_text = " ".join(a.get("answer", "") for a in body.get("answers", [])).lower()
            stop = {"the", "and", "with", "that", "this", "from", "have", "has", "was", "are", "for", "inside"}
            h_toks = [t for t in re.sub(r"[^a-z0-9\s]", " ", hidden).split() if len(t) > 2 and t not in stop]
            a_toks = [t for t in re.sub(r"[^a-z0-9\s]", " ", ans_text).split() if len(t) > 2 and t not in stop]
            hits = sum(1 for ht in h_toks if any(at == ht or ht in at or at in ht for at in a_toks))
            cov = (hits / min(len(h_toks), 6)) if h_toks else 0.9
            score = round(min(100, (cov * 0.7 + 0.3 * min(1.0, hits / 3)) * 100))
            status = "APPROVED" if score >= 85 else "ESCALATED" if score >= 60 else "REJECTED"
            now_iso = datetime.now(timezone.utc).isoformat()
            conn.execute("UPDATE verifications SET answers_json=?, trust_score=?, status=? WHERE id=?", (json.dumps(body.get("answers", [])), score, status, ver["id"]))
            if status == "APPROVED":
                conn.execute("UPDATE matches SET status='VERIFIED' WHERE id=?", (match["id"],))
                conn.execute("UPDATE reports SET status='HANDOVER_SCHEDULED' WHERE id IN (?,?)", (match["lost_item_id"], match["found_item_id"]))
                dp = min(DROP_POINTS, key=lambda d: haversine_m(found["latitude"], found["longitude"], d["lat"], d["lng"]))
                pin = str(secrets.randbelow(900000) + 100000)
                qr = f"LF-PASS-{secrets.token_hex(6).upper()}"
                conn.execute(
                    "INSERT INTO handovers VALUES (?,?,?,?,?,?,?,?,?)",
                    (f"ho-{secrets.token_hex(4)}", match["id"], dp["name"], dp["location"], (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat(), pin, qr, None, now_iso),
                )
            conn.commit()
            conn.close()
            return self._json(200, {"status": status, "trust_score": score})

        if path == "/api/handover":
            code = (body.get("code") or "").strip().upper()
            conn = get_db()
            ho = conn.execute("SELECT * FROM handovers WHERE completed_at IS NULL AND (handover_pin = ? OR UPPER(qr_token) = ?)", (code, code)).fetchone()
            if not ho:
                conn.close()
                return self._json(400, {"error": "Invalid or already redeemed PIN / QR Token"})
            now_iso = datetime.now(timezone.utc).isoformat()
            conn.execute("UPDATE handovers SET completed_at=? WHERE id=?", (now_iso, ho["id"]))
            m = conn.execute("SELECT * FROM matches WHERE id=?", (ho["match_id"],)).fetchone()
            if m:
                conn.execute("UPDATE reports SET status='RESOLVED' WHERE id IN (?,?)", (m["lost_item_id"], m["found_item_id"]))
            conn.commit()
            conn.close()
            return self._json(200, {"status": "RESOLVED"})

        self._json(404, {"error": "Not found"})


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Lost & Found Detective listening on http://localhost:{PORT}", flush=True)
    server.serve_forever()
