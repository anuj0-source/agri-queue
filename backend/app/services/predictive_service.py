"""Predictive Enrolment Analytics service (Feature 9).

Strictly distinguishes historical ACTUAL data from statistical PREDICTED forecasts
and attaches explicit uncertainty intervals to every projected point.
"""

import math
from typing import Any
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.models.institution import Course, Institution
from app.models.student import Enrolment


def _linear_forecast(counts: list[int], horizon_steps: int = 2) -> list[dict[str, Any]]:
    """Simple ordinary least-squares trend forecast with prediction intervals."""
    n = len(counts)
    if n == 0:
        return []
    if n == 1:
        base = counts[0]
        return [
            {
                "step": h,
                "predicted": base,
                "lower_bound": max(0, round(base * 0.85)),
                "upper_bound": round(base * 1.15) + 1,
            }
            for h in range(1, horizon_steps + 1)
        ]

    xs = list(range(n))
    mean_x = sum(xs) / n
    mean_y = sum(counts) / n
    denom = sum((x - mean_x) ** 2 for x in xs)
    slope = (sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, counts)) / denom) if denom else 0.0
    intercept = mean_y - slope * mean_x

    residuals = [y - (slope * x + intercept) for x, y in zip(xs, counts)]
    stderr = math.sqrt(sum(r * r for r in residuals) / max(1, n - 2)) if n > 2 else max(1.0, mean_y * 0.15)

    forecasts = []
    for h in range(1, horizon_steps + 1):
        x_future = (n - 1) + h
        pred = max(0, round(slope * x_future + intercept))
        # Uncertainty widens with forecast horizon
        margin = max(1, round(1.5 * stderr * math.sqrt(1 + (h * 0.4))))
        forecasts.append(
            {
                "step": h,
                "predicted": pred,
                "lower_bound": max(0, pred - margin),
                "upper_bound": pred + margin,
            }
        )
    return forecasts


def _next_academic_year(last_ay: str, offset: int) -> str:
    try:
        start = int(last_ay.split("-")[0]) + offset
        return f"{start}-{(start + 1) % 100:02d}"
    except (ValueError, IndexError):
        return f"Forecast+{offset}"


def compute_predictive_analytics(
    db: Session,
    *,
    institution_id: int | None = None,
) -> dict[str, Any]:
    """Generate actual vs predicted enrolment trends by academic year, course, and region."""
    stmt = (
        select(Enrolment.academic_year, func.count(Enrolment.id))
        .where(Enrolment.enrolment_status == "ACTIVE")
        .group_by(Enrolment.academic_year)
        .order_by(Enrolment.academic_year.asc())
    )
    if institution_id is not None:
        stmt = stmt.where(Enrolment.institution_id == institution_id)

    actual_rows = db.execute(stmt).all()
    timeline: list[dict[str, Any]] = [
        {
            "academic_year": ay,
            "data_type": "ACTUAL",
            "is_predicted": False,
            "enrolments": int(cnt),
            "lower_bound": int(cnt),
            "upper_bound": int(cnt),
        }
        for ay, cnt in actual_rows
    ]

    if timeline:
        counts = [pt["enrolments"] for pt in timeline]
        last_ay = timeline[-1]["academic_year"]
        for f in _linear_forecast(counts, horizon_steps=2):
            timeline.append(
                {
                    "academic_year": _next_academic_year(last_ay, f["step"]),
                    "data_type": "PREDICTED",
                    "is_predicted": True,
                    "enrolments": f["predicted"],
                    "lower_bound": f["lower_bound"],
                    "upper_bound": f["upper_bound"],
                }
            )

    # Course-level demand forecast
    course_stmt = (
        select(Course.course_name, Enrolment.academic_year, func.count(Enrolment.id))
        .join(Enrolment, Enrolment.course_id == Course.id)
        .where(Enrolment.enrolment_status == "ACTIVE")
        .group_by(Course.course_name, Enrolment.academic_year)
        .order_by(Course.course_name.asc(), Enrolment.academic_year.asc())
    )
    if institution_id is not None:
        course_stmt = course_stmt.where(Enrolment.institution_id == institution_id)

    course_history: dict[str, list[tuple[str, int]]] = {}
    for cname, ay, cnt in db.execute(course_stmt).all():
        course_history.setdefault(cname, []).append((ay, int(cnt)))

    course_forecasts = []
    for cname, series in course_history.items():
        vals = [c for _, c in series]
        next_f = _linear_forecast(vals, horizon_steps=1)[0]
        trend = "GROWING" if len(vals) >= 2 and vals[-1] > vals[0] else ("DECLINING" if len(vals) >= 2 and vals[-1] < vals[0] else "STABLE")
        course_forecasts.append(
            {
                "course_name": cname,
                "latest_actual_year": series[-1][0],
                "latest_actual": vals[-1],
                "forecast_year": _next_academic_year(series[-1][0], 1),
                "predicted_demand": next_f["predicted"],
                "lower_bound": next_f["lower_bound"],
                "upper_bound": next_f["upper_bound"],
                "trend": trend,
            }
        )

    # Regional (state-level) forecast for AICTE
    regional_forecasts = []
    if institution_id is None:
        state_stmt = (
            select(Institution.state, Enrolment.academic_year, func.count(Enrolment.id))
            .join(Enrolment, Enrolment.institution_id == Institution.id)
            .where(Enrolment.enrolment_status == "ACTIVE")
            .group_by(Institution.state, Enrolment.academic_year)
            .order_by(Institution.state.asc(), Enrolment.academic_year.asc())
        )
        state_hist: dict[str, list[tuple[str, int]]] = {}
        for st, ay, cnt in db.execute(state_stmt).all():
            state_hist.setdefault(st, []).append((ay, int(cnt)))
        for st, series in state_hist.items():
            vals = [c for _, c in series]
            next_f = _linear_forecast(vals, horizon_steps=1)[0]
            regional_forecasts.append(
                {
                    "state": st,
                    "latest_actual": vals[-1],
                    "forecast_year": _next_academic_year(series[-1][0], 1),
                    "predicted_enrolments": next_f["predicted"],
                    "lower_bound": next_f["lower_bound"],
                    "upper_bound": next_f["upper_bound"],
                }
            )

    return {
        "timeline": timeline,
        "course_forecasts": course_forecasts,
        "regional_forecasts": regional_forecasts,
        "methodology_note": (
            "Forecasts use linear trend projection on historical active enrolments with 90%-style "
            "uncertainty bounds. ACTUAL historical observations and PREDICTED values are explicitly separated."
        ),
    }
