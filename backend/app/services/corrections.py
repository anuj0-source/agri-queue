from datetime import date, datetime

from fastapi import HTTPException


def parse_correction_dob(value: str) -> date:
    # Existing requests may contain day-first dates from the free-text form.
    for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(value.strip(), fmt).date()
        except ValueError:
            continue
    raise HTTPException(422, "Invalid date of birth. Use DD/MM/YYYY or YYYY-MM-DD.")
