# DeepTrace: 30% Implementation

**DeepTrace: An Explainable Multi-Agent AI System and Computer Vision Pipeline for Digital Document Forensics and Tampering Detection**

BS Computer Science Final Year Project, Department of Computer Science, University of Gujrat.
Supervisor: Dr. Muhammad Sami Ullah. Team: Muhammad Shaheer Ul Hassan, Samreen Aslam, Mahnoor Sajid.

This repository is the 30% implementation milestone. **Scope: web only.** The
proposal's Flutter mobile scanner is out of scope; documents are uploaded through the web studio.

The code is organised in one
folder per module, using the same module numbers as the proposal. You can show,
test and assign each module on its own.

## What is in the 30%

You can upload a Pakistani bank statement in the web studio and get back:

1. A SHA-256 custody hash and an RFC 3161 timestamp for the file (Module 1).
2. An error level analysis (ELA, Q=95) heatmap, plus PDF structure, font baseline and copy-move checks (Module 2).
3. Every running balance recomputed with `Decimal` arithmetic, Lakh/Crore amount parsing, the IBAN checked with MOD-97, and AML/sanctions screening (Module 3).
4. A plain-language explanation from the Lead Investigator agent, which only cites evidence the deterministic checks produced (Module 6, one-agent slice).
5. A review page in the Next.js studio with the document canvas, overlays, findings list and risk score (Module 9, web only).

## Module map

| Proposal module | Status in this milestone | Code |
|---|---|---|
| **M1** Document intake & preprocessing | **Done** (web upload) | `app/modules/intake/` |
| **M2** Computer vision & pixel forensics | **Done** | `app/modules/image_forensics/` |
| **M3** Bank statement verification & regulatory engine | **Done** | `app/modules/bank_statements/` |
| **M4** Digital certification oracle | Later (link checker seed only) | `app/modules/certificates/` |
| **M5** BISE results verification | Later (placeholder) | `app/modules/bise/` |
| **M6** Multi-agent reasoning swarm (LangGraph) | **Partly done** (Lead Investigator explainer works; 4-agent deliberation later) | `app/modules/agents/` |
| **M7** Multi-tenant admin & governance | Partly done (login, users, roles, organizations) | `app/modules/auth/`, `users/`, `organizations/` |
| **M8** Case management & triage hub | Partly done (case list, statuses, dashboard) | `app/modules/investigations/`, `case_management/` |
| **M9** Review studio (web) | **Done** | `frontend/` |

Supporting modules: `pipeline/` runs the 8 stages in order (it holds no checks of its own), and
`evidence/`, `risk/` (evidence fusion and risk score) and `reports/` (PDF dossier) support the checks.

## Folder layout

```
app/
  main.py                 FastAPI app, mounts each module's router
  config.py               settings from .env
  core/                   shared infrastructure: security, storage, cache, Celery, RFC 3161
  db/                     Prisma client, enums, SQL migration (RLS, triggers)
  modules/
    intake/               M1  router.py service.py schemas.py
      engines/            document_classifier.py ocr_backends.py
      stages/             custody.py classify.py ocr.py
    image_forensics/      M2
      engines/            copy_move.py trufor.py inplace_tampering.py pdf_signature.py
      stages/             ela.py pdf_structure.py font_glyph.py
    bank_statements/      M3
      engines/            iban.py amounts.py table_parser.py ledger_state_machine.py
                          bank_templates.py pk_calendar.py sanctions_screening.py sanctions_data.py
      stages/             ledger_audit.py
    certificates/         M4  (later)
    bise/                 M5  (later)
    agents/               M6  swarm/ (base, structural, visual, semantic_pk, lead_investigator)
    auth/ users/ organizations/                        M7
    investigations/ case_management/                   M8
    pipeline/ evidence/ risk/ reports/                 orchestration and outputs
frontend/                 M9  Next.js studio (login, dashboard, investigations, upload, review)
tests/<module>/           tests grouped by module
```

The rules for each module:

- `engines/` holds pure functions with no database or web code, so they are easy to unit test and explain.
- `stages/` holds the pipeline step, which reads and writes the database and calls the engines.
- `router.py`, `service.py` and `schemas.py` hold the API endpoints, business logic and request/response models.

## Pipeline stages

| # | Stage | Module |
|---|---|---|
| 0 | Document classification (bank statements only) | intake |
| 1 | Custody lock (SHA-256, RFC 3161) | intake |
| 2 | PDF structure and revision history | image_forensics |
| 3 | Font and glyph baseline analysis | image_forensics |
| 4 | Error level analysis and copy-move | image_forensics |
| 5 | OCR extraction | intake |
| 6 | Ledger audit, IBAN, AML screening | bank_statements |
| 7 | Evidence fusion and risk score | risk |
| 8 | Report generation | reports |

## Main API endpoints

All of these are under `/api/v1/investigations`. The interactive docs are at `/docs`.

| Method | Path | What it does |
|---|---|---|
| POST | `/{id}/documents` | Upload a bank statement (M1) |
| POST | `/{id}/analyze` | Run the pipeline |
| GET | `/{id}/pipeline` | Pipeline status per stage |
| GET | `/{id}/evidence` | Findings with bounding boxes |
| GET | `/{id}/risk` | Risk score and tier |
| POST | `/{id}/ask` | Ask the Lead Investigator agent (M6) |
| POST | `/{id}/report` | Generate the PDF dossier |

## Running it locally

You need Python 3.12, Node 22 and Docker.

```bash
cp .env.example .env            # then fill in the secrets; GROQ_API_KEY is needed for the agent
docker compose up -d            # Postgres 16 + Redis 7

python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
bash scripts/setup_dev_db.sh    # schema, RLS policies, demo organizations and users

uvicorn app.main:app --reload --port 8000

cd frontend && npm ci && npm run dev    # http://localhost:3000
```

Demo login after seeding: `analyst@meezan.pk` / `Analyst@12345`.

### Windows without Docker

Only PostgreSQL is required (14 or newer). Redis, Celery and MinIO are optional: without
them the pipeline runs inside the API process and files go to a local `storage/` folder.
Run the steps in `scripts/setup_dev_db.sh` by hand in PowerShell, and set
`$env:PYTHONUTF8='1'` before `prisma generate`, otherwise the generated client is written
in the wrong encoding and the API cannot connect to the database.

```powershell
# window 1: API
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8000
# window 2: web app
cd frontend; npm start
```

## Tests

```bash
python -m pytest -q
```

The tests need the database from `setup_dev_db.sh`. A few tests call outside services
(the Groq LLM, the FreeTSA timestamp server, Coursera), so they fail without internet access.

## Stack

FastAPI, Prisma Client Python on PostgreSQL 16 (row-level security), Redis and Celery,
PyMuPDF, OpenCV/NumPy, RapidOCR, LangGraph with Groq, Next.js 16 and React 19.
