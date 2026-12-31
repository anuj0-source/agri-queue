# VIDYA-SETU

APAAR-linked admissions, intake monitoring and academic history for AICTE, institutions and students.

## Roles

- **AICTE** registers institutions and their administrators, suspends or reactivates access, archives institutions, and monitors admissions and alerts. AICTE cannot submit or edit student enrolments.
- **Institutions** configure courses and intake by academic year, add students individually or with the CSV/XLSX template, update semester and enrolment status, decide additional admissions, review corrections and remove enrolments.
- **Students** can see their own academic history, download a summary and request corrections. There is no public verifier, document upload or QR sharing.

## Admission rules

- A repeated student, course and cohort is rejected on individual entry. A bulk re-upload reconciles the same record. Enrolments awaiting a decision and archived records cannot be overwritten.
- An additional course for a student with an active enrolment goes to **Students → Allow / Decline** at the admitting institution. It takes no active seat until allowed. Approval notifies AICTE and checks intake. Declining records a withdrawal. Pre-existing active overlaps keep their seats while awaiting review.
- When active regular seats exceed approved intake or total seats exceed the combined limit, the institution and AICTE receive a notification. The bell receives updates over an authenticated event stream. Open it to see the latest 50 messages.
- The year of study advances on each admission anniversary. The admission cohort stays fixed. The institution updates the actual semester through **Students → Edit** or bulk upload. **History** shows status and semester changes. Institutions see their own records, while students and AICTE can follow the full academic journey.
- Removing a student archives that enrolment, releases the seat and notifies AICTE. Suspension blocks institution access until reactivation. Removing an institution blocks access and archives its current enrolments. Historical records remain available. There is no undo button for removal.

## Local development

Use synthetic data. This prototype includes demo credentials. APAAR checks use local format, duplicate and sample data checks by default. No government verification is provided in mock mode. Existing student records and student sign-in accounts are separate. Importing a row does not create login credentials.

The backend creates missing tables on startup. Existing databases receive an initial intake and overlapping enrolment check. A fresh database includes sample accounts and courses. The API reference is at `http://127.0.0.1:8000/docs`.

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

## Demo Accounts (Seeded on First Run)
- **AICTE Admin:** `admin@aicte-india.org` / `Aicte@2026`
- **PIET Pune (Engineering):** `registrar@piet.edu.in` / `Inst@2026`
- **JSMT Jaipur (PGDM):** `admin@jsmt.edu.in` / `Inst@2026`
- **Student Wallet (Aarav Sharma):** `aarav.sharma@student.vidyasetu.in` / `Student@2026`
