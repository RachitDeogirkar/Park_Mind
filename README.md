# PARKMIND — AI-Powered Urban Parking Intelligence System

**PARKMIND** is a full-stack smart-city parking intelligence platform designed to help urban drivers discover legally verified parking zones, inspect live and ML-predicted availability, coordinate departures through a real-time **Exit Signal Network**, and navigate safely to zone entrances — while equipping municipal administrators with zone governance, report moderation, occupancy analytics, and advisory decision-support tools.

> **Pilot Geography:** Sitabuldi, Mohan Nagar, Manewada, Civil Lines, and Jaripatka (**Nagpur, Maharashtra**).

---

## Important Data Integrity & AI Safety Notice

- **Simulated Pilot Dataset:** All seeded parking zones, capacity counts, permits, schedules, and emergency placeholders are explicitly marked **`SIMULATED`** and must **not** be treated as verified public municipal parking or real emergency contacts.
- **No Unverified Occupancy Promises:** Expired sessions trigger a **30-minute grace period**, after which the zone transitions to **`UNKNOWN`** rather than automatically assuming vacancy without independent confirmation. Vacancy claims ("I'm leaving") signal **`VACATING_SOON`** and are **not** guaranteed reservations.
- **Honest ML Evaluation:** Predictive models are trained and chronologically evaluated on synthetic Nagpur pilot curves combined with live database snapshots. Metrics **do not** claim real-world accuracy, and confidence scores are explicitly downgraded when zone status is `unknown`, `restricted`, or stale.
- **Advisory Decision Support:** Municipal inspection, signage, and traffic-management alerts are recommendations for human review — never automated enforcement decisions.

---

## Key Features

### 1. Driver / User Dashboard (Mobile-First)
- **Interactive Nagpur Map (`MapLibre GL JS`):** Color-coded and icon-labeled markers for **Available (Green)**, **Occupied / Full (Red)**, **Vacating Soon (Orange)**, **Unknown / Stale (Grey)**, and **Restricted (Purple)**.
- **Smart Discovery & Filters:** Search by locality/zone, filter by vehicle class (`2-Wheeler` / `4-Wheeler` / `All`), status, distance radius, and verified-only results, plus saved locations and notifications.
- **Parking Session Lifecycle:** *I parked here* (presets `5–10m`, `30m`, `1h`, or custom duration), *Extend parking time*, *I'm leaving*, *Report occupied / available / incorrect info*, and automatic 30-minute grace period handling.
- **Real-Time Exit Signal Network (`WebSockets`):** Drivers broadcast departure intentions (`VACATING_SOON`), others can express interest, and departures can be confirmed or cancelled in real time across connected clients without page refresh.
- **Safe-Entrance Routing (`OSRM`):** Computes road-aware routes to verified `safe_entrance_lat/lng` coordinates with turn-by-turn steps, Google Maps / OSM fallback links, and hard blocks on restricted/unverified zones.
- **Multilingual Voice Search (`EN` / `HI` / `MR`):** Speech recognition + provider abstraction supporting English, Hindi (*"मुझे सीताबर्डी के पास पार्किंग चाहिए।"*), and Marathi (*"मला सीताबर्डीजवळ पार्किंग शोधायची आहे."*), with confirmation prompts before modifying active sessions.
- **Grounded AI Parking Assistant:** Floating assistant grounded strictly in live backend database telemetry (never invents availability, routes, or legal rules).
- **Live ML Availability Forecasts:** Displays `15m / 30m / 60m` predicted open bays, expected demand tier, target timestamp, model/data status, confidence interval, and uncertainty justification.

### 2. Admin / Municipal Dashboard (Desktop-First, RBAC-Protected)
- **Protected Admin Area:** Enforced via `require_admin` RBAC on backend APIs and `AdminProtectedRoute` on frontend routes.
- **Admin Overview:** Registered zones, total estimated capacity, open vs occupied spaces, unknown-status zones, active sessions, recent user reports, and high-demand Nagpur localities.
- **Admin Pilot Map:** Spatial overview across all 5 Nagpur localities with filters for Locality, Parking Status, Vehicle Class, Verification Status, and Time Range.
- **Zone & Governance Management:** Create/edit zones, update capacity, update safe entrance coordinates, manage permitted vehicle types & hours, update restrictions, record legal verification details, and toggle verified/restricted status with audit logging (`admin_audit_logs`).
- **Report Moderation:** Inspect submitted reports, filter conflicting reports, approve or reject with persisted `moderation_reason`, and review admin audit history.
- **Occupancy Analytics & Exports:** Hourly demand profile, locality demand breakdown, zone utilization & turnover, report volume, telemetry freshness, non-automatic human-review decision-support recommendations, and **CSV + PDF export**.
- **ML Prediction Analytics:** Random Forest vs Same-Hour Baseline evaluation on a strict **chronological time-based split (80% train / 20% holdout)**, MAE/RMSE/R², prediction-vs-actual curve, 24h historical trend chart, feature importances, per-zone MAE breakdown, baseline-vs-observed variance table, on-demand retraining, and persisted prediction history.

---

## System Architecture

```text
+-------------------------------------------------------------------+
|               React + TypeScript + Tailwind Frontend              |
|  Driver UI (MapLibre GL JS, Voice, AI Chat) | Admin UI (Recharts) |
+---------------------------+-----------------------+---------------+
                            | REST (/api/v1/*)      | WebSocket (/ws)
                            v                       v
+-------------------------------------------------------------------+
|                   FastAPI Application Server                      |
|  Auth/RBAC | Zones & Sessions | Exit Signal WS | OSRM | Voice/AI  |
|  Admin Governance & Analytics | Modular ML Prediction Engine      |
+---------------------------+-----------------------+---------------+
                            | SQLAlchemy ORM        | Scikit-learn /
                            v                       v Pandas / NumPy
+-----------------------------------+   +---------------------------+
|   MySQL 8.x / SQLite (Local Dev)  |   |   Random Forest &         |
|   Alembic Migrations + Seed Data  |   |   Same-Hour Baseline ML   |
+-----------------------------------+   +---------------------------+
```

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons |
| **Maps & Routing** | MapLibre GL JS, OpenStreetMap-compatible tiles, OSRM HTTP API |
| **Backend** | Python, FastAPI, Uvicorn, SQLAlchemy 2.0, Pydantic v2, Alembic, WebSockets |
| **Database** | MySQL 8.x (`pymysql`, `docker-compose.yml`) or SQLite for local standalone development |
| **Auth & Security** | JWT (`PyJWT`), `bcrypt` password hashing, Role-Based Access Control (`driver`, `admin`, `operator`) |
| **AI / ML** | Pandas, NumPy, Scikit-learn (`RandomForestRegressor`, `BaseParkingPredictor` modular interface) |
| **Testing** | Pytest, FastAPI `TestClient`, TypeScript (`tsc --noEmit`), Vite production build |

---

## Repository Structure

```text
Park_Mind/
├── frontend/
│   ├── src/
│   │   ├── components/         # Floating AI assistant, status badges, demo banners
│   │   ├── layouts/            # DriverLayout & AdminLayout shells
│   │   ├── maps/               # MapLibre GL JS map, filters, voice search & route overlay
│   │   ├── pages/
│   │   │   ├── admin/          # Overview, Map, Zones, Reports, Analytics, ML Predictions, Settings
│   │   │   └── driver/         # Home, Map, Zone Details, Sessions, Saved, Notifications, Emergency
│   │   ├── services/           # Typed REST API client, WebSocket client, Context state
│   │   ├── types/              # Domain TypeScript types
│   │   └── utils/              # Analytics PDF & CSV export utilities
│   └── package.json
├── backend/
│   ├── alembic/versions/       # Schema migrations (0001 through 0004)
│   ├── app/
│   │   ├── api/v1/             # Auth, Zones, Sessions, Reports, Vacancy, Navigation, Voice, AI, ML, Admin
│   │   ├── api/ws.py           # Real-time WebSocket endpoint
│   │   ├── ml/                 # BaseParkingPredictor, Dataset, Features, Baseline, Random Forest, Pipeline
│   │   ├── models/             # SQLAlchemy models (13 tables incl. audit logs & prediction records)
│   │   ├── schemas/            # Pydantic validation schemas
│   │   ├── services/           # Status transition engine, Exit Signal, OSRM, Voice, AI Assistant
│   │   ├── database/           # Engine, session, idempotent seed script
│   │   └── main.py             # FastAPI entrypoint
│   ├── tests/                  # Automated pytest suites (22 tests)
│   └── requirements.txt
├── docs/                       # Documentation & optional README screenshots
├── docker-compose.yml          # MySQL 8.0 + FastAPI orchestration
├── .env.example                # Environment variable template
└── README.md
```

---

## Key API Endpoints

- **Health:** `GET /api/v1/health`
- **Auth:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- **Zones & Discovery:** `GET /api/v1/zones`, `GET /api/v1/zones/search`, `GET /api/v1/zones/{zone_id}`
- **Sessions & Exit Signal Network:** `POST /api/v1/sessions/start`, `POST /api/v1/sessions/{id}/extend`, `POST /api/v1/sessions/{id}/leaving`, `POST /api/v1/sessions/{id}/end`, `GET /api/v1/sessions/history`, `POST /api/v1/vacancy-claims`, `POST /api/v1/vacancy-claims/{id}/interest`, `POST /api/v1/vacancy-claims/{id}/cancel`, `POST /api/v1/vacancy-claims/{id}/confirm`
- **Reports:** `POST /api/v1/reports`, `GET /api/v1/reports/mine`
- **Navigation, Voice & AI Assistant:** `POST /api/v1/navigation/route`, `POST /api/v1/voice/interpret`, `POST /api/v1/assistant/chat`
- **ML Predictions:** `POST /api/v1/predictions/predict`, `GET /api/v1/predictions/history`, `GET /api/v1/predictions/confidence/{zone_id}`
- **Admin Governance & Analytics (`admin` role required):**
  - `POST /api/v1/admin/zones`, `PATCH /api/v1/admin/zones/{id}`, `DELETE /api/v1/admin/zones/{id}`
  - `GET /api/v1/admin/reports`, `PATCH /api/v1/admin/reports/{id}/review`, `GET /api/v1/admin/audit-logs`
  - `GET /api/v1/admin/analytics/overview`, `GET /api/v1/admin/analytics/occupancy`
  - `GET /api/v1/admin/analytics/predictions`, `POST /api/v1/admin/analytics/predictions/retrain`
- **Real-Time WebSocket:** `ws://localhost:8000/ws/live`

---

## Local Setup & Execution

### Prerequisites
- Python **3.11+** (tested on Python 3.13)
- Node.js **18+** & npm
- MySQL 8.x (optional if using SQLite for quick local evaluation)

### 1. Backend Setup (`backend/`)
In **PowerShell**:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Option A: Quick local SQLite database
$env:DATABASE_URL="sqlite:///./parkmind_local_dev.db"

# Option B: MySQL (update credentials to match your local MySQL or .env)
# $env:DATABASE_URL="mysql+pymysql://parkmind_user:parkmind_pass@localhost:3306/parkmind_db"

.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.database.seed
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

Interactive Swagger docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup (`frontend/`)
In a separate **PowerShell** window:

```powershell
cd frontend
npm install
npm run dev -- --port 5173
```

Open `http://localhost:5173/` in your browser.

### 3. Docker Compose (MySQL + Backend)
```powershell
copy .env.example .env
docker compose up --build
```

---

## Demo Accounts (Simulated Pilot)

| Role | Email | Password |
|---|---|---|
| **Driver** | `driver.demo@parkmind.example.com` | `driver123` |
| **Municipal Admin** | `admin.demo@parkmind.example.com` | `admin123` |

---

## Running Tests & Build Verification

### Backend Automated Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v --tb=short
```
Covers API endpoints, RBAC enforcement, session expiry & status transitions, WebSocket broadcasts & Exit Signal Network concurrency, OSRM navigation safety, multilingual voice & AI assistant grounding, admin moderation & analytics, and modular ML chronological evaluation.

### Frontend Typecheck & Production Build
```powershell
cd frontend
npm run typecheck
npm run build
```

---

## Screenshots *(Add yours in `docs/screenshots/`)*

Once you capture screenshots of the live UI, place them in `docs/screenshots/` and uncomment the blocks below:

```markdown
### Driver Interactive Map & Route Guidance
![Driver Map](docs/screenshots/driver-map.png)

### Municipal Admin Overview & Governance
![Admin Overview](docs/screenshots/admin-overview.png)

### ML Prediction Evaluation (Random Forest vs Baseline)
![ML Predictions](docs/screenshots/ml-predictions.png)
```
