"""Run from backend with python -m tests.concurrency_check. Uses disposable synthetic data only."""
import os
from tempfile import TemporaryDirectory
from time import perf_counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--students", type=int, default=10000)
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--requests", type=int, default=120)
    args = parser.parse_args()
    if args.students < args.requests*12 or min(args.requests,args.workers) < 1:
        parser.error("Require positive workers and requests, and at least 12 students per request")
    with TemporaryDirectory() as tmp:
        os.environ.update(VIDYA_SETU_ENVIRONMENT="test", VIDYA_SETU_SMTP_HOST="",
                          VIDYA_SETU_DATABASE_URL="sqlite:///"+str(Path(tmp)/"load.db"))
        from app.main import app
        from fastapi.testclient import TestClient
        from app.core.database import engine, SessionLocal
        from tests.seed import seed_initial_data
        from app.models.student import Enrolment, StudentIdentity
        from app.core.security import hash_apaar_id, mask_apaar_id
        from datetime import date
        from sqlalchemy import insert
        with TestClient(app) as client:
            with SessionLocal() as session:
                seed_initial_data(session)
            data=client.post("/api/v1/auth/token",json={"email":"admin@aicte-india.org","password":"Aicte@2026"}).json()["data"]
            headers={"Authorization":"Bearer "+data["access_token"]}
            with engine.begin() as conn:
                for start in range(1000,1000+args.students,500):
                    identities,rows=[],[]
                    for i in range(start,min(start+500,1000+args.students)):
                        raw=str(800000000000+i)
                        identities.append(dict(id=i,full_name=f"Student {i}",apaar_id=raw,masked_apaar=mask_apaar_id(raw),
                                               apaar_hash=hash_apaar_id(raw),dob=date(2006,1,1)))
                        rows.append(dict(student_identity_id=i,submitted_name=f"Student {i}",submitted_dob=date(2006,1,1),
                                         course_id=1,institution_id=1,institution_student_id=f"LOAD-{i}",admission_year=2026,
                                         academic_year="2026-27",admission_date=date(2026,8,1)))
                    conn.execute(insert(StudentIdentity),identities)
                    conn.execute(insert(Enrolment),rows)

            def fetch(i):
                urls=["enrolments?page_size=12&page="+str(i+1),"enrolments?dashboard=true",
                      "analytics/national-overview","notifications"]
                start=perf_counter()
                response=client.get("/api/v1/"+urls[i%4],headers=headers)
                response.raise_for_status()
                result=response.json()
                if i%4==0:
                    assert len(result["data"])==12 and result["meta"]["total"]>=args.students
                if i%4==1:
                    assert len(result["data"])<100
                return perf_counter()-start

            with ThreadPoolExecutor(max_workers=args.workers) as pool:
                start=perf_counter()
                times=sorted(pool.map(fetch,range(args.requests)))
                print(f"{args.students} students, {args.requests} successful requests, {args.workers} workers, {perf_counter()-start:.2f} s, p95 {times[int(len(times)*0.95)]*1000:.0f} ms")
        engine.dispose()


if __name__ == "__main__":
    main()
