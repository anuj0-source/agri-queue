# VIDYA-SETU

APAAR-linked admissions, intake monitoring and academic history for AICTE, institutions and students.

## JWT authentication

**Browser sign-in** uses `POST /api/v1/auth/login` with JSON email, password and an OTP when enabled. The response sets a host-only `vidya_setu_session` cookie scoped to `/api/v1`, with HttpOnly, SameSite=Strict and Secure in production or on HTTPS. Serve the frontend and API under the same origin. Local Vite already proxies `/api`. Sign in again after upgrading from session storage.

The app keeps only the `X-CSRF-Token` response header in memory and restores it via `GET /api/v1/auth/me` after a reload. Cookie-authenticated writes including `POST /api/v1/auth/logout` require that header. Signing out revokes the login and removes the cookie. Tabs in one browser profile share the login. To demonstrate multiple roles at once, use different browser profiles. Closing a tab does not sign out. The default lifetime is eight hours (`VIDYA_SETU_ACCESS_TOKEN_EXPIRE_MINUTES`).

**API integrations** that need a bearer token should post the same credentials to `/api/v1/auth/token` and send `data.access_token` as `Authorization: Bearer <token>` on protected requests and logout. The server checks the session, account version, role and institution on each authenticated request. Startup creates the login_sessions table.

Set `VIDYA_SETU_JWT_SIGNING_KEY` in the backend environment to a dedicated random secret shared by all API workers. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep it out of Git. Rotating this key signs everyone out. Leave the existing data and identity keys unchanged. Without a JWT key, development generates a temporary key per process and production falls back to the configured secret key.

## Roles

- **AICTE** registers institutions and their administrators, suspends or reactivates access, archives institutions, and monitors admissions and alerts. AICTE cannot submit or edit student enrolments.
- **Institutions** configure courses and intake by academic year, add students individually or with the CSV/XLSX template, update semester and enrolment status, decide additional admissions, review corrections and remove enrolments.
- **Students** can see their own academic history, download a summary and request corrections. Institutions can attach academic PDFs. There is no public verifier or QR sharing.

## Admission rules

- A repeated student, course and cohort is rejected on individual entry. A bulk re-upload reconciles the same record. Enrolments awaiting a decision and archived records cannot be overwritten.
- An additional course for a student with an active enrolment goes to **Students → Allow / Decline** at the admitting institution. It takes no active seat until allowed. Approval notifies AICTE and checks intake. Declining records a withdrawal. Pre-existing active overlaps keep their seats while awaiting review.
- When active regular seats exceed approved intake or total seats exceed the combined limit, the institution and AICTE receive a notification. The bell receives updates over an authenticated event stream. The inbox loads 50 messages at a time. Load earlier notifications for older pages. New case, admission and intake messages link to their workflows.
- Study year follows the current semester. Semesters 1–2 are year 1, semesters 3–4 are year 2, and so on. The admission cohort stays fixed. Institutions may enable a cohort schedule or update the semester through **Students → Edit** or bulk upload. **History** shows status and semester changes. Institutions see their own records, while students and AICTE can follow the full academic journey.
- Removing a student archives that enrolment, releases the seat and notifies AICTE. Suspension blocks institution access until reactivation. Removing an institution blocks access and archives its current enrolments. Historical records remain available. There is no undo button for removal.

## Reviewing admissions and results

- **Institution → Bulk upload** accepts CSV and XLSX. Preview runs the importer in a rolled-back transaction. Expand rows to correct them, or skip unwanted rows. A blank replacement APAAR field keeps the original value. Recheck changes and confirm. Errors and reconciliation conflicts block the import. Warnings remain visible for review. API clients may post the same file to `/api/v1/enrolments/bulk-upload` with multipart `mode=preview` or `mode=confirm` and a JSON `changes` field such as `{"2":{"branch":"Computing"},"3":null}`. Numbers count nonblank data rows starting at 2. Omitting mode keeps the direct import API.
- Under **Students → History → Credits**, add or edit one result per subject code. The latest published grade replaces the earlier result for that subject. Semester GPA and CGPA weight points by attempted credits, including failures. Grades below 4 out of 10 earn no credit and block graduation. Existing registrar checks still apply. Students see results in academic history.
- **Transfers** begins with student consent. The destination must be another approved institution offering the same programme name, degree level and academic year. Branches may differ. The source releases the record, then the destination reviews the subjects and assigns a unique local student ID. Only acceptance changes seats. Semester, seat classification and results carry over. Transferred results are read-only. Missing capacity, unresolved holds and failing results block acceptance. Students can cancel before acceptance. AICTE can monitor requests.
- **AICTE → Analytics → India & outlook** shows an interactive geographic map using [Vardhan Maps](https://github.com/Vardhan-Systems/vardhan-maps) boundary data derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The adapted SVG path data in `frontend/src/components/indiaPaths.json` is licensed under ODbL 1.0 for illustrative use. See `frontend/public/map-attribution.md` for source notes and boundary limitations. Select a region to filter institutions. Review priority adds 20 per excess course (maximum 40), 15 per active overlap flag (maximum 35) and 10 per open case (maximum 25). This is a review aid with no automatic penalties. A least-squares trend estimates next-year admissions using up to five observed cohorts, requiring at least three. Removed, pending and incoming transfer admissions are excluded. Forecasts depend on cohort completeness.

## Local development

Use synthetic data. APAAR is used for local format checks and matching only. No registry verification is performed. Legacy verification columns are retained for database compatibility. Quality scoring compares the submitted name and birth date with the stored identity. Both manual admissions and imports provision a dormant login per identity. Existing identities without accounts are backfilled on startup.

The backend creates missing tables on startup. Existing databases receive an initial intake and overlapping enrolment check. A fresh database includes sample accounts and courses. The API reference is at `http://127.0.0.1:8000/docs`.

## Using the new workflows

- **Student activation** — New students receive a single-use code at their admission email after [outgoing mail is configured](#student-activation-by-email). The student selects Activate student account, enters that email and code, chooses a password and stores their recovery code. The original admitting institution can issue a replacement under Students → History → Student activation. Additional courses reuse the account.
- **Account security** — Each role can change its password, generate a replacement recovery code or set up an authenticator with a time-based setup key. Security changes invalidate existing sessions. Use Forgot password to request a 15-minute email code. This path keeps the authenticator enabled and requires its current code. A saved recovery code or administrator-issued reset is available as a fallback and clears the old authenticator. AICTE can issue a short-lived reset code to a verified institution or student under Account security. Share reset codes privately with the verified recipient.
- **Semester plans** — In Courses & intake → Semester progression, choose the semester 2 start, interval and maximum. Enabling a schedule applies overdue changes immediately. On each new boundary the system moves active students forward, records an audit event and notifies them. It never automatically awards completion. Institutions should check exceptions such as repeat years before scheduling a cohort.
- **Student records** — Students → Edit updates the local admission. For canonical name or DOB corrections the student selects an enrolment, submits a request from Student profile and the institution reviews it in Pending issues. Branch corrections move the record to an existing branch in the same programme and year and recheck capacity.
- **Results and documents** — Institutions open Students → History → Results, qualifications and graduation documents. Add a dated entry with an optional PDF of up to 3 MB. The issuing institution can withdraw a mistaken entry. The student dashboard includes these records and a sharing history. Optional consent lets another eligible institution see academic entries and PDFs. Revocation stops future access through this app. It cannot recall previous downloads. Documents are institution uploads, not officially verified certificates.
- **Cases** — AICTE can request clarification or confirm a duplicate from Anomalies. Each affected institution gets a separate thread under Review cases. Correct records through Students, then respond in the thread. AICTE can request further changes or close with a decision. A confirmed overlap must be corrected or reassessed before closure. Cases opened by the previous notification-only version have no thread. Reissue those requests if a reply is needed.
- **Automated checks** — While the API runs, the maintenance job checks schedules and re-evaluates anomaly rules at startup and approximately every minute. Cleared findings leave the current findings list with an audit record. A recurring finding reopens. Closing correspondence and resolving the underlying regulatory alert are separate operations.

## Upgrade and deployment

Back up the database before the first start of this version. Install the updated backend requirements in the environment used to launch the API. Startup creates the new tables, encrypts previously unprotected student APAAR ID values and provisions missing student accounts. Existing plaintext database backups remain sensitive.

Use a fresh database for production. Never promote a demo database containing demonstration logins. The included Compose defaults run in development mode. For a deployment set `VIDYA_SETU_ENVIRONMENT=production`, a random private `VIDYA_SETU_SECRET_KEY` of at least 32 characters, a distinct persistent Fernet `VIDYA_SETU_DATA_KEY`, a private database connection and a strong URL-safe `POSTGRES_PASSWORD` for Compose. Generate the data key with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` and store it outside the repository. Development uses a local fallback key. Keep both keys stable and backed up separately from the database. Changing keys without migrating existing data can make records unreadable or break identity matching.

On a fresh production installation start the backend, then run `python -m app.bootstrap` from backend (or `docker compose exec backend python -m app.bootstrap`) to create the first AICTE login. Save a recovery code immediately. Deploy behind HTTPS. Database and backup access controls are still necessary. Only specific fields are encrypted by the app, including student APAAR IDs, authenticator secrets, case message bodies and academic entries and PDFs. Notification excerpts and administrative audit data remain sensitive. PDF format checks do not scan uploads for malware.

Run `python -m tests.concurrency_check` from backend to exercise an isolated SQLite database with 10,000 added enrolments, 12 concurrent workers and 120 read requests. This does not measure network, PostgreSQL, multi-worker writes or national deployment capacity.

## Running Locally

### 1. Backend API (Port 8000)
```powershell
cd backend
# On first setup, create the virtual environment with python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend Web App (Port 5173)
```powershell
cd frontend
npm ci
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

## First administrator

The application starts without sample records or preset credentials. On a new database, start the backend first to create the tables. From a second PowerShell terminal in `backend`, run `.\.venv\Scripts\python.exe -m app.bootstrap` and enter the first AICTE administrator’s details. Existing installations keep their administrator. Synthetic fixtures are restricted to automated tests.

## Institution activation by email

In **AICTE → Institutions → Add institution**, enter the official institution email. This is also the administrator’s sign-in address. Registration accepts `contact_email` and optional `admin_name`. The previous `admin_email` and `admin_password` fields are no longer accepted. Existing accounts keep their credentials.

Approval queues a private invitation through the same SMTP service described below. Select **Institution → Activate institution account** on the sign-in page, enter that email and the single-use code within 30 minutes of issue, then set a password and save the recovery code. If the code expires, AICTE can use **Institutions → Resend code** on the pending account. Resending or suspending the institution invalidates the previous code. AICTE receives an alert after three failed delivery attempts.

## Student activation by email

Set the following in `backend/.env` when running from the backend directory, or the root `.env` for Docker Compose. Use the sending account and app password supplied by your mail provider. Keep secrets out of version control. Restart the backend or recreate its container after configuration.

```dotenv
VIDYA_SETU_SMTP_HOST=smtp.example.edu
VIDYA_SETU_SMTP_PORT=587
VIDYA_SETU_SMTP_SSL=false
VIDYA_SETU_SMTP_USERNAME=registrar@example.edu
VIDYA_SETU_SMTP_PASSWORD=replace-with-mail-app-password
VIDYA_SETU_SMTP_FROM=registrar@example.edu
VIDYA_SETU_PORTAL_URL=https://portal.example.edu
```

Port 587 requires STARTTLS. For implicit TLS use port 465 and set SMTP_SSL=true. Set PORTAL_URL to a trusted sign-in page reachable by students, or leave it blank to omit the link.

Enter the student's login email in Add student or the CSV/XLSX `email` column. New active or completed admissions with new accounts queue an invitation. Older files without email still support manual activation. Existing accounts keep their login details. Re-uploading records does not resend codes.

Jobs wait in the database until SMTP is configured. Starting the configured backend sends outstanding invitations. The worker retries a failed send twice and alerts the institution if all attempts fail. SMTP acceptance does not guarantee inbox delivery. Students choose **Activate student account**, enter the same email, their code and a new password within 30 minutes of issue. For expired codes, use **Students → Student activation emails** to resend, or issue a manual code under **Students → History → Student activation**. Issuing a manual code replaces any previous code and cancels a queued invitation.

## Managing students

- **Courses & intake → Semester progression** supports two modes per course and admission cohort. For a manual review, save the calendar with automatic promotion off. Reopen the panel and select **Review batch promotion**, choose a semester, review results and check the eligible students to advance by one semester. Exclude anyone whose results are pending. Each submission can promote up to 1,000 students. The server rechecks the entire selection before committing changes. Manual reviews use the registrar’s approval date. For fully scheduled progression enable automatic promotion instead.
- **Student portal → Account security → Change sign-in email** requires the current password, an authenticator code if enabled and a single-use code sent to the new address. Codes expire after 15 minutes. Confirming the change signs out existing sessions and issues a replacement recovery code. Save it privately and sign in using the new address and existing password.

- **Students → Student activation emails** shows first eligible admissions, grouped by delivery and account status. Search by name or roll ID. Confirm the recipient before changing a pending address. Sending a new invitation cancels the old code. Activated accounts cannot be reassigned. Sent means SMTP acceptance. This panel refreshes every 15 seconds while open.
- **Students → History → Academic history → Progression and graduation** lets the admitting institution pause promotion for a repeat term or backlogs. For each backlog, enter the subject name or code and optional marks. Clear each subject after a pass, then resume progression. A repeat can move the student back to an earlier semester. Resuming while automatic promotion is enabled preserves the delay and continues advancement on later boundaries until the student reaches the final semester.
- **Graduate and issue certificate** sets the enrolment to completed, releases the active seat and issues a numbered institutional completion PDF. Graduation requires published results for every semester, passing grades in all recorded and required subjects, and no unresolved backlogs. Without a configured subject list, the system can check only recorded subjects and requires at least one result per semester. The registrar resolves holds and admission reviews and records a date after the final teaching period. The configured final semester must match the current semester. The earliest award date is one day before the next semester boundary after the final semester. Student edits and CSV uploads cannot mark a new completion. The issuing institution and student can download the PDF from Academic history. The PDF contains the full APAAR ID. Protect it as personal information. Certificate details are captured at issue time. For corrections revoke and reissue. Revocation stops future downloads and preserves completion history. This certificate is an institutional record without a government signature.
- Record a graduate’s destination under **Update alumni status**. Use **Reports → Progression and alumni** for CSV and Excel exports. Only enrolments with a progression or graduation entry appear.
- Low-fill findings compare nonempty cohorts of the same programme and academic year with at least 20 permitted seats. At least eight cohorts across five institutions are needed. A shortfall must reach 25 percentage points and 3.5 scaled median absolute deviations. Check reporting dates and demand before drawing conclusions.

## Production profile

Use a fresh database and a separate Compose project. Keep secrets in the deployment environment or the ignored root .env file. Supply POSTGRES_PASSWORD, VIDYA_SETU_SECRET_KEY, VIDYA_SETU_DATA_KEY, VIDYA_SETU_PORTAL_URL and the SMTP settings above. The portal URL must be the public HTTPS origin. Use a current Docker Compose release with !override support.

```powershell
docker compose -p vidya-prod -f docker-compose.yml -f compose.production.yml config -q
docker compose -p vidya-prod -f docker-compose.yml -f compose.production.yml up -d --build
docker compose -p vidya-prod -f docker-compose.yml -f compose.production.yml exec backend python -m app.bootstrap
```

The profile keeps the API internal and serves the frontend on loopback port 5173. Terminate HTTPS at a trusted reverse proxy and forward the event stream without buffering. Verify /api/v1/ready, session expiry, SMTP delivery, access boundaries, backup restoration and rollback on staging before allowing admissions. Check disk space and schedule index creation for a maintenance window on an existing database. The application rate limiter is per process. Apply shared request limits at the ingress when scaling out.

From backend, run `python -m tests.concurrency_check --students 100000 --workers 12 --requests 120` for an isolated read benchmark. Measure mixed uploads, concurrent writes and streaming clients on target infrastructure separately.

## Institution semester results

In **Bulk upload → Semester results**, select one course cohort and semester. Choose a combined PDF, XLSX, XLS or UTF-8 CSV, then **Extract results**. The Excel template is optional. Extraction is a draft and does not modify any grades.

- Check student identifiers, subject codes, marks, credit weights and grade points against the source. Page or sheet references accompany each row. Roster matches fill a missing name or ID only when unique. English OCR and local AI can omit or misread values, including entire subjects. Check warnings and the student count before importing.
- Edit missing cells, add omitted subjects or remove unrelated rows. For repeated subject codes, the fill button copies a unique title, credit value and maximum mark into blanks. Grade points must follow institutional policy. CGPA is optional and checked against the cumulative ledger. SGPA and CGPA are credit-weighted.
- Choose **Preview results**, then **Save draft**. Open **Review batch** to compare corrections with the published marks. Approve the draft and review it again to publish. An institution administrator can perform both actions. Review and publication are recorded separately. Discard incorrect drafts and submit a corrected file. Existing grades remain visible until publication. Unchanged results are skipped. Source files are processed on the backend, with no original file saved by the importer.
- Limits per extraction are 20 MB, 150 PDF pages, 10,000 subject rows, 40 MB expanded XLSX. Split dense or slow documents into smaller parts. Use visible sheets and export calculated values. Handwriting, protected PDFs and arbitrary layouts are not guaranteed.

### Grading, progression and reports

- Open **Grading and promotion** in Semester results. Enter comma-separated mandatory subject codes, unique across semesters. Saving the first rule enables result-based progression for the whole course cohort. Configure every semester, including earlier ones for existing students. For each term, supply points manually or define minimum percentage thresholds including zero. The highest applicable threshold wins. Blank points are calculated and conflicting supplied points are flagged. Set the scale before publishing.
- Results below four points appear as academic backlogs. Publish a passing correction using the same student ID, subject code and semester to clear a result backlog. Separate manual holds still require registrar action. Individual changes on courses with rules or result batches go through draft review. Legacy courses without either retain direct single-entry grading and calendar promotion.
- Set the final semester and schedule in **Courses & intake**. Required subject checks apply to scheduled and batch promotion and graduation. Scheduled advancement is rechecked after publication. Graduation eligibility is recalculated in Academic history and the registrar confirms completion before issuing the certificate.
- **Academic history → Credits** provides semester marksheets and a cumulative transcript for each enrolment. **Institution → Reports** and **AICTE → Analytics → Academic performance** show published semester averages and subject failure rates.

### Local reader setup

Install the backend requirements. For scanned PDF pages, install Tesseract English data into the backend Python environment. From the backend directory in PowerShell:

```powershell
New-Item -ItemType Directory -Force .venv/tessdata
Invoke-WebRequest https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/eng.traineddata -OutFile .venv/tessdata/eng.traineddata
Get-FileHash .venv/tessdata/eng.traineddata
```

Expected SHA256 is `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`. Set `VIDYA_SETU_OCR_DATA` to override the trained data directory.

Recognized tables are parsed directly. For other layouts, run Ollama on the backend host at `127.0.0.1:11434` and install the local model with `ollama pull qwen2.5:3b`. Set `VIDYA_SETU_RESULT_MODEL` to another installed local model supporting structured output, or leave the setting explicitly empty to disable inference. Use only locally hosted models. The local model receives the relevant document text, including student identifiers. Unrecognized sections are flagged if inference is unavailable.
