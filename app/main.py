"""
DeepTrace — FastAPI Application Factory
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db.client import connect, disconnect
from app.exceptions import register_exception_handlers

# Module routers (one per proposal module, see README)
from app.modules.auth.router          import router as auth_router
from app.modules.organizations.router import router as organizations_router
from app.modules.investigations.router import router as investigations_router
from app.modules.intake.router     import router as documents_router
from app.modules.pipeline.router      import router as pipeline_router
from app.modules.evidence.router      import router as evidence_router
from app.modules.risk.router          import router as risk_router
from app.modules.agents.router        import router as agents_router
from app.modules.reports.router       import router as reports_router
from app.modules.users.router         import router as users_router
from app.modules.case_management.router import router as case_management_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage Prisma client lifecycle with FastAPI startup/shutdown."""
    await connect()
    yield
    await disconnect()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="DeepTrace Forensics API",
        description=(
            "Explainable AI Document Forensics & Verification API Platform. "
            "Aligned with SBP regulatory circulars and NIST SP 800-86 forensic guidance. Pakistan & Global Edition."
        ),
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        debug=settings.app_debug,
    )

    # ── Middleware ───────────────────────────────────────────────────────────
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ── Exception handlers ───────────────────────────────────────────────────
    register_exception_handlers(app)

    # ── Routers ──────────────────────────────────────────────────────────────
    # Auth & identity
    app.include_router(auth_router,            prefix="/api/v1/auth",           tags=["Auth"])
    app.include_router(users_router,           prefix="/api/v1/users",          tags=["Users"])
    app.include_router(organizations_router,   prefix="/api/v1/org",            tags=["Organization"])

    # Investigation domain (all nested under /investigations)
    app.include_router(investigations_router,  prefix="/api/v1/investigations", tags=["Investigations"])
    app.include_router(documents_router,       prefix="/api/v1/investigations", tags=["Documents"])
    app.include_router(pipeline_router,        prefix="/api/v1/investigations", tags=["Pipeline"])
    app.include_router(evidence_router,        prefix="/api/v1/investigations", tags=["Evidence"])
    app.include_router(risk_router,            prefix="/api/v1/investigations", tags=["Risk"])
    app.include_router(agents_router,          prefix="/api/v1/investigations", tags=["Agents"])
    app.include_router(reports_router,         prefix="/api/v1/investigations", tags=["Reports"])

    # Module 8: case management dashboard
    app.include_router(case_management_router, prefix="/api/v1/analytics",      tags=["Case Management"])
    app.include_router(case_management_router, prefix="/api/v1/dashboard",      tags=["Case Management"])



    # ── Local Storage Preview Streaming ───────────────────────────────────────
    @app.api_route("/api/v1/storage/{bucket}/{path:path}", methods=["GET", "HEAD"], tags=["Storage"], include_in_schema=False)
    async def serve_local_storage(bucket: str, path: str):
        from pathlib import Path
        from fastapi import HTTPException
        from fastapi.responses import FileResponse, Response
        from app.core import storage

        local_file = storage.LOCAL_STORAGE_DIR / bucket / path
        if local_file.is_file():
            mime = "image/png" if path.endswith(".png") else "application/pdf"
            return FileResponse(local_file, media_type=mime)

        try:
            data = storage.download_file(bucket, path)
            if data is None:
                raise HTTPException(status_code=404, detail="File not found in storage.")
            mime = "image/png" if path.endswith(".png") else "application/pdf"
            return Response(content=data, media_type=mime)
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=404, detail="File not found in storage.")

    # ── Health check ─────────────────────────────────────────────────────────
    @app.get("/health", tags=["Health"], include_in_schema=False)
    async def health_check():
        return {"status": "ok", "service": "deeptrace-api"}

    return app


app = create_app()
