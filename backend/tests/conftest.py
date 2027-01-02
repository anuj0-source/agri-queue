"""Pytest fixtures for isolated in-memory/temp SQLite testing."""

import os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Ensure test secret key and isolated DB before importing app
os.environ["VIDYA_SETU_ENVIRONMENT"] = "test"
# The startup seeder runs before request-scoped database overrides.
os.environ["VIDYA_SETU_DATABASE_URL"] = "sqlite://"
os.environ["VIDYA_SETU_SMTP_HOST"] = ""
os.environ["VIDYA_SETU_SMTP_PASSWORD"] = ""
os.environ["VIDYA_SETU_SMTP_USERNAME"] = ""

from app.core.database import Base, get_db
from app.main import app
from tests.seed import seed_initial_data


@pytest.fixture()
def db_session(tmp_path: Path):
    db_file = tmp_path / "test_vidya_setu.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    seed_initial_data(db)
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture()
def client(db_session):
    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def auth_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    resp = client.post("/api/v1/auth/token", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}
