"""Interactive first administrator creation on a fresh deployment."""
from getpass import getpass
from pydantic import EmailStr, TypeAdapter
from sqlalchemy import select
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.user import User
from app.routers.accounts import password, audit


def main():
    if get_settings().ENVIRONMENT in ("development", "test"):
        raise SystemExit("Local demo accounts already exist.")
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.role=="AICTE_ADMIN")):
            raise SystemExit("An AICTE administrator already exists.")
        email = TypeAdapter(EmailStr).validate_python(input("Administrator email: ").strip().lower())
        name = input("Full name: ").strip()
        secret = getpass("Initial password (at least 10 characters): ")
        if not name or getpass("Repeat password: ") != secret:
            raise SystemExit("Missing name or password mismatch.")
        user = User(role="AICTE_ADMIN",email=email,full_name=name,password_hash=password(secret))
        db.add(user)
        db.flush()
        audit(db,user,user,"ADMIN_BOOTSTRAPPED")
        db.commit()


if __name__=="__main__":
    main()
