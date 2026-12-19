"""
DeepTrace — Celery Application Instance
Import `celery_app` in task files to register tasks.
"""

from celery import Celery

from app.config import get_settings

settings = get_settings()

celery_app = Celery(
    "deeptrace",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=[
        "app.modules.intake.stages.custody",
        "app.modules.image_forensics.stages.pdf_structure",
        "app.modules.image_forensics.stages.font_glyph",
        "app.modules.image_forensics.stages.ela",
        "app.modules.intake.stages.ocr",
        "app.modules.bank_statements.stages.ledger_audit",
        "app.modules.risk.stages.fusion",
        "app.modules.reports.stages.report",
        "app.modules.intake.stages.classify",
        "app.modules.pipeline.orchestrator",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=False,
    broker_connection_timeout=1.0,
    broker_connection_max_retries=1,
    # Route forensic pipeline tasks to a dedicated queue for prioritization
    task_routes={
        "app.modules.*": {"queue": "pipeline"},
    },
)
