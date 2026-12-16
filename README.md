# PARKMIND — AI-Powered Urban Parking Intelligence System

PARKMIND helps urban drivers discover legally verified parking zones, inspect live and AI-predicted availability, submit parking activity reports, and navigate directly to suitable parking areas, while equipping municipal administrators with verification, moderation, and analytics tools.

> **Project Status:** Architecture & Planning Phase (`PROMPT 0`). Application code implementation is pending plan approval.

---

## Pilot Geography

Initial deployment targets five pilot areas in **Nagpur, Maharashtra**:
- Sitabuldi
- Mohan Nagar
- Manewada
- Civil Lines
- Jaripatka

> **Data Integrity Policy:** No synthetic data is presented as real-world parking locations, legal permits, emergency contacts, or live municipal availability. Official zone boundaries and legal verification metadata must be imported or approved by authorized municipal administrators.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React, Vite, TypeScript, Tailwind CSS, React Router, Recharts |
| **Maps & Routing** | MapLibre GL JS, OpenStreetMap-compatible tiles, OSRM |
| **Backend** | Python, FastAPI, SQLAlchemy, Pydantic, WebSockets |
| **Database** | MySQL 8.x |
| **Geospatial** | GeoPandas, Shapely |
| **AI / ML** | Pandas, NumPy, Scikit-learn (Random Forest) |
| **Auth** | Firebase Authentication (Client SDK + Firebase Admin SDK) |

---

## Dual-Dashboard Architecture

1. **User / Driver Dashboard**
   - Discover nearby legally verified parking zones on an interactive MapLibre map
   - View live occupancy counts and Random Forest availability predictions at arrival ETA
   - Submit crowd-sourced parking activity & availability reports
   - Compute and preview OSRM navigation routes to chosen parking zones

2. **Admin / Municipal Dashboard**
   - Register, edit, and legally verify or suspend parking zones and geofences
   - Monitor real-time zone occupancy via WebSockets
   - Review and moderate driver-submitted parking reports
   - Inspect utilization trends, peak congestion hours, and ML model performance with Recharts

---

## Repository Structure

```text
Park_Mind/
├── frontend/
│   ├── src/
│   │   ├── components/   # Reusable UI, map cards, charts, report modals
│   │   ├── pages/        # Driver & Admin route views, auth pages
│   │   ├── layouts/      # Role-based layout shells (DriverLayout, AdminLayout)
│   │   ├── maps/         # MapLibre GL JS wrappers, layers, OSRM route overlays
│   │   ├── services/     # REST API clients, WebSocket client, Firebase Auth client
│   │   ├── hooks/        # Custom hooks (auth, geolocation, live WS occupancy)
│   │   └── assets/       # Static icons, styles, brand assets
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routers & WebSocket endpoints
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── schemas/      # Pydantic request/response schemas
│   │   ├── services/     # Business logic, OSRM client, GeoPandas/Shapely helpers
│   │   ├── ml/           # Feature engineering, Random Forest training & inference
│   │   ├── database/     # MySQL engine, session management, base declarations
│   │   └── main.py       # FastAPI app entrypoint & middleware
│   ├── tests/            # Pytest unit & integration tests
│   └── requirements.txt
├── docs/                 # Architecture notes, API specs, GIS import guides
├── docker-compose.yml    # Local orchestration (MySQL, Backend, Frontend, optional OSRM)
├── .env.example          # Environment variable template
└── README.md
```

---

## Environment Setup

1. Copy `.env.example` to `.env` and populate your MySQL, Firebase, OSRM, and map tile values.
2. Place your Firebase Admin service-account JSON at the path specified by `FIREBASE_CREDENTIALS_PATH` (keep secrets out of version control).
3. Implementation steps, dependency manifests, and Docker definitions will be added in subsequent development phases once the project plan is approved.
