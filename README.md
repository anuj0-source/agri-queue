# VIDYA-SETU
### National Academic Identity & Student Enrolment Intelligence Platform

Centralized APAAR-anchored student data management, regulatory compliance, anomaly intelligence, and consent-based verification platform designed for the **All India Council for Technical Education (AICTE)**.

## AICTE requirements review

This is a development prototype. Use synthetic data. The local card submission, institutional approval and AICTE result display have been tested in Chrome. Live registry access, production infrastructure and national-scale performance remain unverified.

| # | Requirement | Status | Evidence and limitations |
|---|---|---|---|
| 1 | Approved institutions submit and update records | Partial | `routers/enrolments.py` supports individual records, PATCH and CSV/XLSX uploads. Creation blocks suspended institutions but permits pending ones. PATCH checks ownership without checking approval status. |
| 2 | Intake, actual enrolment, supernumerary, NRI, OCI, FN | Present | `schemas/student.py` and `services/intake_service.py` store categories and count active students by course. The form now sends OCI and FN flags. Bulk reconciliation of existing rows updates the seat label but skips changes to individual category flags. |
| 3 | Automatic validation and anomaly detection | Present locally | The enrolment service checks required 12-digit syntax, exact duplicates, conflicts across institutions, demographics and intake warnings. Broader anomaly scans are triggered by an administrator. Official identity checks require a provisioned gateway. |
| 4 | Real-time monitoring | Partial | AICTE and institution dashboards fetch snapshots on load and after actions. Changes in another session require a refresh. |
| 5 | Authorized stakeholder verification | Partial | `routers/wallet.py` supports expiring, revocable links, consent and access logs. Anyone holding the link can use it. The verifier label is self-reported and the audience is not enforced through login. |
| 6 | Verifiable student records | Present locally | The student wallet generates QR links resolving to consented repository data. A downloaded text summary has no independent proof of authenticity. |
| 7 | Institutional and AICTE integration | Partial | FastAPI exposes versioned endpoints and OpenAPI at `/docs`. The configurable APAAR client was tested with simulated responses. Live AICTE synchronization is unverified. |
| 8 | Security, privacy, roles, audit and consent | Partial | JWT, password hashing, role checks, masked output, audit chaining and field consent exist. The database also stores raw APAAR IDs. Startup seeds demo accounts and Compose contains placeholder credentials. Address these before using real records. |
| 9 | Regulatory and policy reports | Present | `routers/analytics.py` exports CSV, XLSX and an executive workbook covering institutions, compliance, anomalies and quality. Specific accreditation formats need confirmation. |
| 10 | Degree certificates with both IDs | Missing | Wallet printing and a verification summary exist. There is no degree-awarding workflow or certificate template printing the full APAAR ID alongside the institutional student ID. |

Before deployment, enforce approval on every institutional write, reconcile seat flags consistently, authenticate external recipients and remove demo configuration. Then validate the official integrations, cross-session updates and certificate workflow with the issuing bodies.

---

## Try the offline APAAR review

No government credentials are needed for this demo. Leave `VIDYA_SETU_APAAR_PROVIDER_MODE=mock` in the backend. Install the updated backend requirements and restart the API. Startup adds two tables to the configured database and seeds five synthetic reference identities independently of enrolments.

1. Sign in with the prefilled **Student** account. On the dashboard, find **APAAR card review** and download [Aarav’s synthetic example](frontend/public/sample-apaar.png).
2. Choose that file, grant consent and submit. The enrolment should show **Sandbox matched** and **Awaiting review**. Official verification remains pending.
3. Sign in as **Institution** with the default PIET account. Open **Students → Review card**, check the preview, enter a short reason without personal data and approve locally or reject.
4. Sign in as **AICTE** and open **Students** to see the result. The student can also refresh the review panel. AICTE sees field comparisons and the decision, without access to the scan.

The local Tesseract worker accepts English PNG, JPEG and unlocked single-page PDF files up to 5 MB. Use a clear 12-digit ID, a name and a date formatted as DD/MM/YYYY or YYYY-MM-DD. Multiple dates or IDs can require resubmission. Cards without all three readable fields cannot be approved. OCR checks agreement with enrolment data and cannot prove authenticity. A sandbox match only means that the synthetic registry agrees.

The server keeps a re-encoded full-card preview in the database while a review is pending. The student can withdraw it. Withdrawal, rejection or approval clears the preview from the active record. There is no automatic expiry for unattended reviews. Audit entries and historical mismatch findings remain. Never upload real student documents to this prototype.

Only the owning approved institution can view the preview and decide. Approval is blocked on mismatches, changed identity data and unresolved duplicates. An unknown sandbox ID can still receive an institutional decision. No local decision grants official status. A mismatch creates a separate AICTE anomaly for human investigation.

The authenticated API is under `/api/v1/documents`. Use GET for the scoped list, GET `/{enrolment_id}/sandbox` for a synthetic lookup, POST `/{enrolment_id}` for multipart submission, GET `/{enrolment_id}/preview` for institution review, PATCH for a decision and DELETE for withdrawal. Preview, decision and withdrawal require the current submission version. See `/docs` for parameters.

The bundled [English Tesseract model](https://github.com/tesseract-ocr/tessdata_fast/blob/main/eng.traineddata) is distributed under the [Apache 2.0 license](backend/app/tessdata/LICENSE). The model and installed dependencies run locally.

## Architecture & Tech Stack
- **Backend (`backend/`):** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 (SQLite for local dev/testing, PostgreSQL-ready), `PyJWT`, `bcrypt`, `openpyxl`, `GZipMiddleware`.
- **Frontend (`frontend/`):** React 19, TypeScript, Vite (route-level `React.lazy` code splitting), Tailwind CSS v4, `lucide-react`, `qrcode.react`.

## Implemented Capabilities (Phases 1 – 4)

### 1. Trust & Identity Verification
- **4-Level APAAR Validation Engine:**
  - *Level 1:* Strict 12-digit numeric syntax check (explicitly distinguished from official authenticity).
  - *Level 2:* Intra-institution and cross-institution duplicate detection.
  - *Level 3:* Pluggable `APAARVerificationProvider` interface with a clearly labeled `MockAPAARProvider` (maintains `PENDING_VERIFICATION` when official APIs are unavailable; never represents mock checks as official verification) plus batch retry and attempt history.
  - *Level 4:* Demographic consistency mismatch detection across submissions and sandbox records.
- **Tamper-Evident SHA-256 Audit Trail:** Append-only hash-chained `AuditEvent` ledger with cryptographic chain verification (`GET /api/v1/analytics/audit-verify-chain`).
- **Access control** uses JWT for AICTE, institution and student accounts. External verification uses a student-issued bearer link.

### 2. Institution & Student Operations
- **Institution & Course Intake Management:** AICTE registration, approval/suspension controls, institution contact profile management, course/branch setup, and supernumerary seat tracking (NRI/OCI/TFW).
- **Bulk CSV / Excel Upload & Automated Reconciliation:** Row-level partial success for `.csv` and `.xlsx`, downloadable CSV error reports, CSV template download, and upload reconciliation (`new_students`, `updated_records`, `unchanged_records`, `withdrawn_students`, `conflicting_records`, `unexpected_status_changes`).
- **Student Correction Workflow:** Students can submit correction requests reviewed and applied with audit logging by their institution.

### 3. Intelligence & Analytics
- **National Enrolment Intelligence Dashboard:** National KPIs, state-wise and course-wise visualizations, and intake compliance monitoring.
- **Rule-Based Anomaly Detection Engine:** Persisted explainable findings (`EXCESS_ENROLMENT`, `MULTIPLE_ACTIVE_ENROLMENTS`, `REPEATED_DATA_INCONSISTENCIES`, `UNUSUAL_WITHDRAWAL_PATTERN`, `INCONSISTENT_ADMISSION_DATES`) with investigator review workflow.
- **Institution Data Quality Score:** Weighted 0–100 indicator (APAAR readiness 30, completeness 20, duplicate-free 20, reporting 15, consistency 15) with improvement guidance.
- **Predictive Enrolment Analytics:** Multi-year historical trends (`ACTUAL`) vs linear-trend projections (`PREDICTED`) with explicit uncertainty bounds.
- **Controlled Natural Language Analytics Assistant:** Maps questions strictly to permission-checked, parameterized backend query templates (unrestricted SQL disabled).
- **Advanced Reporting:** CSV and `.xlsx` exports plus a multi-sheet **Executive Regulatory Workbook** (`executive_bundle`).

### 4. Student Academic Wallet & QR Verification
- **Student Identity Wallet** includes academic history, selective field consent, expiring links, individual and bulk revocation, and verifier access logs.
- **External Verification Portal (`/?verify=<token>`):** Resolves unpredictable opaque QR tokens (no PII embedded inside QR codes) and displays only student-consented fields.

---

## Running Locally

### 1. Backend API (Port 8000)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend Web App (Port 5173)
```powershell
cd frontend
npm run dev
```

### 3. Docker Compose (PostgreSQL + Backend + Frontend)
```powershell
docker compose up --build
```

### 4. Automated Verification
```powershell
# Backend tests
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend lint & production build
cd ..\frontend
npm run lint
npm run build
```

---

## Demo Accounts (Seeded on First Run)
- **AICTE Admin:** `admin@aicte-india.org` / `Aicte@2026`
- **PIET Pune (Engineering):** `registrar@piet.edu.in` / `Inst@2026`
- **JSMT Jaipur (PGDM):** `admin@jsmt.edu.in` / `Inst@2026`
- **Student Wallet (Aarav Sharma):** `aarav.sharma@student.vidyasetu.in` / `Student@2026`
- **Demo QR Verification Token:** `vidya-demo-aarav-2026`
