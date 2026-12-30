"""
Documents service — upload, SHA-256 custody lock, page image rendering, and custody logging.
Compliant with NIST SP 800-86 and ETO 2002.
"""
import io
import uuid
import fitz  # PyMuPDF
from PIL import Image
from fastapi import HTTPException, status
from prisma import Prisma

from app.config import get_settings
from app.core import security, storage
from app.db.client import set_org_context
from app.modules.bank_statements.engines.bank_identity import find_other_bank

settings = get_settings()

HTTP_422 = getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422)

VALID_DOCUMENT_TYPES = {
    "BANK_STATEMENT", "SALARY_SLIP", "UTILITY_BILL", "TAX_CERTIFICATE",
    "IDENTITY_DOCUMENT", "COMMERCIAL_INVOICE", "DIGITAL_WALLET_LEDGER", "OTHER"
}


async def upload_document(
    db: Prisma,
    investigation: object,
    filename: str,
    data: bytes,
    document_type: str = "OTHER",
    actor_id: str | None = None,
    ip_address: str | None = None,
    allow_other_bank: bool = False,
) -> object:
    """
    Ingest a document into an investigation:
    1. Validate size and binary magic-bytes.
    2. Check for duplicate upload (investigationId + sha256Hash).
    3. Detect password-encryption (reject if locked).
    4. Compute SHA-256 + MD5 cryptographic custody hashes.
    5. Fast-path multi-modal document classification triage (Stage 0).
    6. Save working copy + immutable custody clone.
    7. Render multi-res page images (150 DPI canvas + 72 DPI thumbnail).
    8. Atomically create Document, DocumentPage, and CustodyEvent records.

    A statement of another bank than the organisation's own is refused with the code BANK_MISMATCH,
    unless allow_other_bank says that the user has seen the warning and wants to go on.
    """
    # 0. Organization Monthly Quota Verification (Fast-Path)
    org_quota = await db.organization.find_unique(where={"id": investigation.organizationId})
    if org_quota and str(org_quota.subscriptionTier) != "ENTERPRISE" and org_quota.monthlyDocUsed >= org_quota.monthlyDocLimit:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": "DOCUMENT_QUOTA_EXCEEDED",
                "message": f"Monthly document intake quota reached ({org_quota.monthlyDocUsed}/{org_quota.monthlyDocLimit}). Upgrade subscription tier to continue ingestion.",
                "tier": str(org_quota.subscriptionTier),
                "limit": org_quota.monthlyDocLimit,
                "used": org_quota.monthlyDocUsed,
            }
        )

    # 1. Size check (Max 50MB)
    max_size = 50 * 1024 * 1024
    if len(data) > max_size:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of 50MB (received {len(data) / (1024*1024):.1f}MB)."
        )

    # 2. Magic-byte MIME detection
    mime = security.detect_file_mime_type(data)
    if not mime:
        raise HTTPException(
            status_code=HTTP_422,
            detail="Unsupported or corrupt file format. Only PDF, PNG, JPEG, and WebP are allowed."
        )

    # 3. Cryptographic Hashes
    sha256 = security.compute_sha256(data)
    md5 = security.compute_md5(data)

    # 4. Preliminary Structure & Encryption Verification
    if mime == "application/pdf":
        try:
            pdf_doc = fitz.open(stream=data, filetype="pdf")
        except Exception as e:
            raise HTTPException(
                status_code=HTTP_422,
                detail=f"Corrupt or malformed PDF structure: {str(e)}"
            )

        if pdf_doc.is_encrypted:
            pdf_doc.close()
            raise HTTPException(
                status_code=HTTP_422,
                detail="PASSWORD_PROTECTED_PDF: This PDF is password-protected or encrypted. Please remove password encryption before submitting for digital forensics."
            )

        page_count = len(pdf_doc)
        if page_count == 0:
            pdf_doc.close()
            raise HTTPException(
                status_code=HTTP_422,
                detail="PDF contains 0 pages."
            )
    else:
        # Raster Image preliminary verification
        try:
            pil_img_check = Image.open(io.BytesIO(data))
            pil_img_check.verify()
        except Exception as e:
            raise HTTPException(
                status_code=HTTP_422,
                detail=f"Corrupt or unreadable image file: {str(e)}"
            )

    # 5. Mandatory Institutional Classification Gate: Bank Statements Only
    from app.modules.intake.engines.document_classifier import document_classifier
    try:
        cls_res = document_classifier.classify_document(data, mime)
    except Exception as exc:
        cls_res = None

    if not cls_res or cls_res.document_type != "BANK_STATEMENT":
        if mime == "application/pdf" and "pdf_doc" in locals() and not pdf_doc.is_closed:
            pdf_doc.close()

        readable_types = {
            "SALARY_SLIP": "Salary Slip / Payslip",
            "UTILITY_BILL": "Utility Bill",
            "TAX_CERTIFICATE": "Tax Return / Challan",
            "IDENTITY_DOCUMENT": "Identity Document / CNIC",
            "OTHER": "General / Non-Banking Document",
        }
        detected = readable_types.get(
            cls_res.document_type if cls_res else "OTHER",
            cls_res.document_type if cls_res else "Non-Banking Document",
        )
        subtype_str = ""
        if cls_res and cls_res.subtype and cls_res.subtype not in ("GENERIC_DOCUMENT", "UNCERTAIN_DOCUMENT"):
            subtype_str = f" ({cls_res.subtype.replace('_', ' ')})"

        raise HTTPException(
            status_code=HTTP_422,
            detail=(
                f"Document intake rejected: DeepTrace strictly accepts and analyzes Bank Statements. "
                f"The uploaded document was classified as {detected}{subtype_str}. "
                f"Please upload an official bank account statement."
            ),
        )

    norm_doc_type = "BANK_STATEMENT"

    # 5b. The statement should belong to the bank the user is working in
    other_bank = find_other_bank(pdf_doc[0], org_quota.name) if mime == "application/pdf" and org_quota else None
    if other_bank and not allow_other_bank:
        pdf_doc.close()
        statement_bank, own_bank = other_bank
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "BANK_MISMATCH",
                "message": (
                    f"This looks like a statement from {statement_bank.name}, "
                    f"but you are working in {own_bank.name}."
                ),
                "statement_bank": statement_bank.name,
                "organization_bank": own_bank.name,
            },
        )

    doc_uuid = str(uuid.uuid4())
    primary_key = f"documents/{investigation.id}/{doc_uuid}/{filename}"
    clone_key = f"custody/{investigation.id}/{sha256}/{filename}"
    thumb_key = None

    # 6. Page Rendering & Physical Point Geometry
    pages_to_create = []

    if mime == "application/pdf":
        zoom = 150.0 / 72.0  # 150 DPI render
        mat = fitz.Matrix(zoom, zoom)

        for pno in range(page_count):
            page = pdf_doc[pno]
            rect = page.rect
            pix = page.get_pixmap(matrix=mat, alpha=False)
            img_bytes = pix.tobytes("png")

            page_key = f"documents/{investigation.id}/{doc_uuid}/pages/page_{pno + 1}.png"
            storage.upload_file(settings.s3_bucket_documents, page_key, img_bytes, "image/png")

            if pno == 0:
                thumb_pix = page.get_pixmap(matrix=fitz.Matrix(72.0 / 72.0, 72.0 / 72.0))
                thumb_bytes = thumb_pix.tobytes("png")
                thumb_key = f"documents/{investigation.id}/{doc_uuid}/pages/thumb_1.png"
                storage.upload_file(settings.s3_bucket_documents, thumb_key, thumb_bytes, "image/png")

            pages_to_create.append({
                "pageNumber": pno + 1,
                "widthPx": pix.width,
                "heightPx": pix.height,
                "widthPts": float(rect.width),
                "heightPts": float(rect.height),
                "dpi": 150,
                "renderedImagePath": page_key,
            })

        pdf_doc.close()

    else:
        # Raster Image (PNG / JPEG / WebP)
        try:
            pil_img = Image.open(io.BytesIO(data))
            width_px, height_px = pil_img.size
        except Exception as e:
            raise HTTPException(
                status_code=HTTP_422,
                detail=f"Unable to decode image: {str(e)}"
            )

        page_count = 1
        buf = io.BytesIO()
        pil_img.save(buf, format="PNG")
        img_bytes = buf.getvalue()

        page_key = f"documents/{investigation.id}/{doc_uuid}/pages/page_1.png"
        storage.upload_file(settings.s3_bucket_documents, page_key, img_bytes, "image/png")
        thumb_key = page_key

        pages_to_create.append({
            "pageNumber": 1,
            "widthPx": width_px,
            "heightPx": height_px,
            "widthPts": float(width_px * 72 / 96),
            "heightPts": float(height_px * 72 / 96),
            "dpi": 96,
            "renderedImagePath": page_key,
        })

    # 5. Dual Storage Dispatch & DB Transaction under Tenant RLS Context
    from prisma.errors import UniqueViolationError

    async with set_org_context(investigation.organizationId) as tx:
        # Organization monthly quota verification
        org = await tx.organization.find_unique(where={"id": investigation.organizationId})
        if org and str(org.subscriptionTier) != "ENTERPRISE" and org.monthlyDocUsed >= org.monthlyDocLimit:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "code": "DOCUMENT_QUOTA_EXCEEDED",
                    "message": f"Monthly document intake quota reached ({org.monthlyDocUsed}/{org.monthlyDocLimit}). Upgrade subscription tier to continue ingestion.",
                    "tier": str(org.subscriptionTier),
                    "limit": org.monthlyDocLimit,
                    "used": org.monthlyDocUsed,
                }
            )

        # Duplicate Check (Idempotency) with active RLS
        existing = await tx.document.find_first(
            where={
                "investigationId": investigation.id,
                "sha256Hash": sha256,
            }
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate document detected. This file (SHA-256: {sha256[:12]}...) is already in this investigation as Document ID: '{existing.id}'."
            )

        storage.upload_file(settings.s3_bucket_documents, primary_key, data, mime)
        storage.upload_file(settings.s3_bucket_artifacts, clone_key, data, mime)

        try:
            doc = await tx.document.create(
                data={
                    "investigationId": investigation.id,
                    "originalFilename": filename,
                    "mimeType": mime,
                    "fileSizeBytes": len(data),
                    "documentType": norm_doc_type,
                    "sha256Hash": sha256,
                    "md5Hash": md5,
                    "storagePath": primary_key,
                    "storagePathClone": clone_key,
                    "thumbnailPath": thumb_key,
                    "pageCount": page_count,
                    "processingStatus": "UPLOADED",
                }
            )

            # Atomically increment organization monthly document consumption
            if org:
                await tx.organization.update(
                    where={"id": investigation.organizationId},
                    data={"monthlyDocUsed": org.monthlyDocUsed + 1},
                )
        except UniqueViolationError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate document detected (SHA-256: {sha256[:12]}... already exists in this investigation)."
            )

        # Insert rendered pages
        for p_info in pages_to_create:
            await tx.documentpage.create(
                data={
                    "documentId": doc.id,
                    **p_info,
                }
            )

        # Acquire RFC 3161 Cryptographic Timestamp Seal (PECA 2016 / ETO 2002)
        rfc3161_meta = None
        try:
            from app.core import rfc3161_service
            ts_info = rfc3161_service.request_timestamp_token(sha256)
            tst_storage_path = f"custody_seals/{investigation.id}/{doc.id}_acquisition.tst"
            storage.upload_file(
                settings.s3_bucket_artifacts,
                tst_storage_path,
                ts_info["token_der"],
                "application/vnd.etsi.timestamp-token",
            )
            rfc3161_meta = {
                "status": ts_info["status"],
                "tsa_provider": ts_info["tsa_provider"],
                "is_pakistan_accredited": ts_info["is_pakistan_accredited"],
                "gen_time": ts_info["gen_time"],
                "serial_number": ts_info["serial_number"],
                "policy_oid": ts_info["policy_oid"],
                "digest_algorithm": ts_info["digest_algorithm"],
                "message_imprint": ts_info["message_imprint"],
                "token_storage_path": tst_storage_path,
                "token_b64": ts_info["token_b64"],
                "verified": ts_info["verified"],
                "legal_framework": ts_info["legal_framework"],
                "is_offline_local_seal": ts_info.get("is_offline_local_seal", False),
            }
        except Exception as tsa_err:
            rfc3161_meta = None

        from prisma import Json

        upload_note = f"'{filename}' was uploaded and its fingerprint (SHA-256) was saved."
        if other_bank:
            upload_note += (
                f" It looks like a statement from {other_bank[0].name}, not {other_bank[1].name}. "
                "The user chose to check it anyway."
            )

        # Insert NIST/ETO/PECA Custody Event
        await tx.custodyevent.create(
            data={
                "investigationId": investigation.id,
                "eventType": "ACQUISITION",
                "description": upload_note,
                "sha256Hash": sha256,
                "actorId": actor_id,
                "actorType": "user" if actor_id else "system",
                "ipAddress": ip_address,
                "metadata": Json({"rfc3161": rfc3161_meta}) if rfc3161_meta else None,
            }
        )

        return doc


async def list_documents(db: Prisma, org_id: str, investigation_id: str) -> list:
    """Return all documents associated with an investigation under tenant RLS context."""
    async with set_org_context(org_id) as tx:
        return await tx.document.find_many(
            where={"investigationId": investigation_id},
            order={"createdAt": "desc"}
        )


async def get_document(db: Prisma, org_id: str, investigation_id: str, document_id: str) -> object:
    """Fetch one document of this case with its pages. A document of another case is not found."""
    async with set_org_context(org_id) as tx:
        doc = await tx.document.find_first(
            where={"id": document_id, "investigationId": investigation_id},
            include={"pages": True}
        )
        if not doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Document '{document_id}' not found."
            )
        return doc


async def list_pages(db: Prisma, org_id: str, document_id: str) -> list:
    """Return all pages for a document with accessible URLs under tenant RLS context."""
    async with set_org_context(org_id) as tx:
        pages = await tx.documentpage.find_many(
            where={"documentId": document_id},
            order={"pageNumber": "asc"}
        )
        results = []
        for page in pages:
            p_dict = page.model_dump() if hasattr(page, "model_dump") else page.__dict__
            img_url = None
            if page.renderedImagePath:
                img_url = storage.generate_presigned_url(
                    settings.s3_bucket_documents,
                    page.renderedImagePath,
                    expiry_seconds=3600
                )
            p_dict["rendered_image_url"] = img_url
            results.append(p_dict)
        return results


async def get_custody_chain(db: Prisma, org_id: str, investigation_id: str) -> list:
    """Return chronological chain-of-custody audit log under tenant RLS context."""
    async with set_org_context(org_id) as tx:
        return await tx.custodyevent.find_many(
            where={"investigationId": investigation_id},
            order={"timestamp": "asc"}
        )


async def get_document_metadata(db: Prisma, org_id: str, document_id: str) -> object:
    """Fetch extracted PDF metadata for a document under tenant RLS context."""
    async with set_org_context(org_id) as tx:
        meta = await tx.documentmetadata.find_unique(where={"documentId": document_id})
        if not meta:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Metadata has not been extracted for this document yet."
            )
        return meta

