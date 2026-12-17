import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.v1.router import api_router
from app.api.ws import router as ws_router
from app.core.config import get_settings
from app.core.websocket_manager import ws_manager
from app.database.session import engine

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ws_manager.set_event_loop(asyncio.get_running_loop())
    yield


app = FastAPI(
    title="PARKMIND API",
    description="AI-Powered Urban Parking Intelligence System — Real-Time WebSockets & Exit Signal Network",
    version="0.4.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "Request validation failed",
            "errors": exc.errors(),
        },
    )


@app.get("/", tags=["Health"])
def root_info() -> dict:
    return {
        "service": "PARKMIND API",
        "health": f"{settings.API_V1_PREFIX}/health",
        "docs": "/docs",
    }


@app.get(f"{settings.API_V1_PREFIX}/health", tags=["Health"])
def health_check() -> dict:
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "service": settings.APP_NAME,
        "database_connected": db_ok,
        "websocket_clients": ws_manager.active_count,
        "simulated_demo_mode": True,
    }


app.include_router(api_router, prefix=settings.API_V1_PREFIX)
app.include_router(ws_router)
