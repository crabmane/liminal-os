"""What the profile must hold after each step of fixtures/packaged-costs.json, and what the saved report must say, worked out here.

Shared by packaged_costs_source_smoke.py, which runs the journey on the source scene, and by
packaged_costs_linux.py, packaged_costs_windows.py and packaged_journeys_macos.py, which run it on
the packaged apps. A step names what it saves, if anything; `after` returns the whole profile
expected then, not only the section that changed.

The journey types four made-up costs into the Typed expenses page of AFTERHOURS and removes the
last, which was typed twice. Nothing the app saves here is drawn at random or read from a clock, so
nothing is taken as found. The sums are worked out with Python's own decimals, not in the app's way.
"""
import copy
from decimal import Decimal
import json
from pathlib import Path

import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-costs.json").read_text(encoding="utf-8"))
KIND = work.REPORT
# As typed or chosen, in the order the app keeps the fields: date, amount, currency, purpose, department, note.
COSTS = {
    "plan": ("2026-12-01", "19.90", "USD", "claude", "engineering", "plan"),
    "bill": ("2026-11-30", "0.1", "eur", "other", "", ""),
    "seat": ("2026-11-30", "0.2", "EUR", "openai", "research", ""),
    "seat again": ("2026-11-30", "0.2", "EUR", "openai", "research", ""),
}
REFUSED = "0,2"  # Typed for the seat first. A comma is refused, since it means a thousand in some countries.
FIELDS = ("date", "amount", "currency", "source", "department", "note")
COVERAGE = ("Typed in by the person using this app. Not measured, not checked against a bill, and not matched with the token counts. "
            "Currencies are never added together. Notes are left out.")


def written(amount):
    """An amount as the app writes it: whole, or with two places and up to four where they are needed."""
    amount = Decimal(amount)
    assert amount > 0 and amount == amount.quantize(Decimal("0.0001")), amount
    if amount == amount.to_integral_value():
        return str(int(amount))
    text = f"{amount:.4f}"
    return text[:-2] if text.endswith("00") else text[:-1] if text.endswith("0") else text


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet). Nothing is read from `found`."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    what, _, name = effect.partition(" ")
    # A profile that never held a cost has no section for one.
    kept = want.setdefault("expenses", {"next": 1, "rows": []})
    number = list(COSTS).index(name) + 1
    if what == "add":
        assert kept["next"] == number, f"The costs are typed in their order: {effect}, {kept}"
        row = dict(zip(FIELDS, COSTS[name]))
        kept["rows"].append({"id": number, **row, "amount": written(row["amount"]), "currency": row["currency"].upper()})
        kept["next"] = number + 1
    elif what == "remove":
        gone = [row for row in kept["rows"] if row["id"] == number]
        assert len(gone) == 1, f"There is no such cost: {effect}, {kept}"
        # The number is not given out again.
        kept["rows"].remove(gone[0])
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want


def sums(rows):
    """What these rows come to, one currency at a time."""
    total = {}
    for row in rows:
        total[row["currency"]] = total.get(row["currency"], Decimal(0)) + Decimal(row["amount"])
    return {currency: written(amount) for currency, amount in total.items()}


def typed(profile):
    """The part of the operations report that tells the typed costs."""
    rows = profile["expenses"]["rows"]

    def by(key):
        return {name: sums([row for row in rows if key(row) == name]) for name in {key(row) for row in rows}}

    dates = sorted(row["date"] for row in rows)
    return {"entries": len(rows), "first_date": dates[0], "last_date": dates[-1], "totals": sums(rows),
            "by_month": by(lambda row: row["date"][:7]), "by_source": by(lambda row: row["source"]),
            "by_department": by(lambda row: row["department"] or "none"), "coverage": COVERAGE}


def report(profile):
    """The whole text of the operations report this profile must give: no task, no handoff, no request, and the typed costs."""
    said = json.loads(work.report())
    for row in said["departments"].values():
        for part in ("linked_work", "handoffs"):
            row[part] = dict.fromkeys(row[part], 0)
    said["typed_expenses"] = typed(profile)
    return json.dumps(said, indent=2, sort_keys=True)


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    kept = end["expenses"]
    assert (kept["next"], [row["id"] for row in kept["rows"]]) == (5, [1, 2, 3]), kept
    said = json.loads(report(end))["typed_expenses"]
    # A tenth and two tenths are three tenths, which they are not in a computer's usual numbers.
    assert said["by_month"] == {"2026-12": {"USD": "19.90"}, "2026-11": {"EUR": "0.30"}}, said
    assert '"plan"' not in report(end), "The report holds a note."
    assert not end["workbench"] and not end["model_usage"], "Typing a cost started a task or counted a request."
    return {"typed": 4, "refused": 1, "removed": 1, "kept": 3, "totals": said["totals"], "reports": 1}
