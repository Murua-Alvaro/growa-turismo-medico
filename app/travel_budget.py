"""Budget comparison for the illustrative English travel catalog."""
from fastapi import APIRouter, Query

router = APIRouter()
NIGHTLY_USD = {"Marina Suites": 95, "Centro Courtyard": 70, "Pacific Terrace": 125}


def compare_stays(nights: int, budget: int):
    options = []
    for name, rate in sorted(NIGHTLY_USD.items(), key=lambda item: item[1]):
        total = nights * rate
        options.append({"name": name, "total": total, "balance": budget - total})
    return {"currency": "USD", "options": options}


@router.get("/api/trip-planner/stays")
def lodging_options(nights: int = Query(ge=1, le=30),
                    budget: int = Query(ge=0, le=1000000)):
    return compare_stays(nights, budget)
