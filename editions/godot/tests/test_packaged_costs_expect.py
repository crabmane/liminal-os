"""packaged_costs_expect.py, its fixture and the keys of its desks, checked without the app."""
import copy
import json
from pathlib import Path
import re
import unittest

import packaged_costs_expect as expect
import packaged_costs_linux as linux
import packaged_costs_windows as windows
import packaged_work_expect as work
import packaged_work_linux
import packaged_work_windows as journeys

SOURCE = Path(__file__).resolve().parent.parent / "src"
STATION, RULES, PROVIDERS = [(SOURCE / name).read_text(encoding="utf-8") for name in ("station.gd", "typed_expenses.gd", "providers.gd")]
USD, EUR = "19.90 USD", "0.30 EUR"
# What the app saves for each cost, written out by hand beside the rule.
PLAN = {"id": 1, "date": "2026-12-01", "amount": "19.90", "currency": "USD", "source": "claude", "department": "engineering", "note": "plan"}
BILL = {"id": 2, "date": "2026-11-30", "amount": "0.10", "currency": "EUR", "source": "other", "department": "", "note": ""}
SEAT = {"id": 3, "date": "2026-11-30", "amount": "0.20", "currency": "EUR", "source": "openai", "department": "research", "note": ""}
AGAIN = {**SEAT, "id": 4}
SAVINGS = [("add plan", 2, [PLAN]), ("add bill", 3, [PLAN, BILL]), ("add seat", 4, [PLAN, BILL, SEAT]),
           ("add seat again", 5, [PLAN, BILL, SEAT, AGAIN]), ("remove seat again", 5, [PLAN, BILL, SEAT])]


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


def holding(number, rows):
    return {**copy.deepcopy(work.EMPTY), "expenses": {"next": number, "rows": copy.deepcopy(rows)}}


def upto(effect):
    """The whole profile once this has been saved."""
    profile = None
    for name, *_ in SAVINGS:
        profile = expect.after(name, profile, None, 0)
        if name == effect:
            return profile
    raise KeyError(effect)


END = upto("remove seat again")


class Rule(unittest.TestCase):
    def test_every_saving_is_the_one_written_out_by_hand(self):
        for effect, number, rows in SAVINGS:
            self.assertEqual(upto(effect), holding(number, rows), effect)

    def test_a_saving_leaves_what_was_there_before_alone(self):
        before = {**holding(2, [PLAN]), "notes": {"a": "kept"}}
        kept = copy.deepcopy(before)
        now = expect.after("add bill", before, None, 0)
        self.assertEqual(before, kept)
        self.assertEqual(now, {**holding(3, [PLAN, BILL]), "notes": {"a": "kept"}})

    def test_what_does_not_fit_is_refused(self):
        for effect, before in (("add bill", None), ("add plan", upto("add plan")), ("remove seat again", upto("add seat")),
                               ("remove seat again", END), ("change plan", upto("add plan"))):
            with self.assertRaises(AssertionError, msg=effect):
                expect.after(effect, before, None, 0)
        with self.assertRaises(ValueError):
            expect.after("add tea", upto("add plan"), None, 0)

    def test_amounts_are_written_as_the_app_writes_them(self):
        for amount, text in (("19.90", "19.90"), ("0.1", "0.10"), ("12", "12"), ("12.0000", "12"), ("0.125", "0.125"), ("0.0001", "0.0001"), ("7.5", "7.50"), ("120", "120")):
            self.assertEqual(expect.written(amount), text, amount)
        for amount in ("0", "-1", "0.00001"):
            with self.assertRaises(AssertionError, msg=amount):
                expect.written(amount)


class Report(unittest.TestCase):
    def test_it_is_the_operations_report_with_nothing_but_the_costs(self):
        said = json.loads(expect.report(END))
        typed = said.pop("typed_expenses")
        plain = json.loads(work.report())
        self.assertEqual(set(said), set(plain))
        for row in said["departments"].values():
            self.assertEqual({*row["linked_work"].values(), *row["handoffs"].values()}, {0})
        self.assertEqual(said["expenses"], plain["expenses"])
        self.assertEqual(typed, {
            "entries": 3, "first_date": "2026-11-30", "last_date": "2026-12-01", "totals": {"USD": "19.90", "EUR": "0.30"},
            "by_month": {"2026-12": {"USD": "19.90"}, "2026-11": {"EUR": "0.30"}},
            "by_source": {"claude": {"USD": "19.90"}, "openai": {"EUR": "0.20"}, "other": {"EUR": "0.10"}},
            "by_department": {"engineering": {"USD": "19.90"}, "research": {"EUR": "0.20"}, "none": {"EUR": "0.10"}}, "coverage": expect.COVERAGE})

    def test_the_cost_typed_twice_would_show(self):
        self.assertEqual(json.loads(expect.report(upto("add seat again")))["typed_expenses"]["totals"], {"USD": "19.90", "EUR": "0.50"})

    def test_the_end_is_told_and_nothing_else_passes_for_it(self):
        self.assertEqual(expect.told(END), {"typed": 4, "refused": 1, "removed": 1, "kept": 3, "totals": {"USD": "19.90", "EUR": "0.30"}, "reports": 1})
        for wrong in (upto("add seat again"), holding(5, [PLAN, BILL, AGAIN]), holding(4, [PLAN, BILL, SEAT]), holding(5, [PLAN, SEAT, {**BILL, "id": 3}]),
                      {**END, "workbench": {"tasks": []}}, {**END, "model_usage": {"days": {}}}, holding(5, [PLAN, {**BILL, "amount": "0.1001"}, SEAT]),
                      holding(5, [PLAN, {**BILL, "date": "2026-10-30"}, SEAT])):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Fixture(unittest.TestCase):
    def test_the_savings_come_in_their_order_and_the_report_last(self):
        self.assertEqual([step["saves"] for step in steps() if "saves" in step], [effect for effect, *_ in SAVINGS])
        self.assertEqual([step["name"] for step in steps() if "reports" in step], [steps()[-1]["name"]])
        self.assertEqual((linux.SAVES, windows.JOURNEYS["costs"][1]), (5, 5))

    def test_what_is_typed_and_chosen_is_what_the_rule_holds(self):
        sources = ["", "ollama", "claude", "openai", "lmstudio", "other"]
        departments = ["", "operations", "engineering", "research", "creative"]
        currency, costs, row = "USD", [], {}
        for step in steps("first"):
            if step["key"] == "type":
                row[step["focus"].removeprefix("line: ").split(",")[0].split(" ")[0]] = step["text"]
            elif step["key"] == "Down":
                kind = "source" if step["focus"].startswith("What it was for") else "department"
                row[kind] = (sources if kind == "source" else departments)[step["times"]]
            elif "saves" in step:
                costs.append((row["Date"], row["Amount"], row.get("Currency", currency), row["source"], row.get("department", ""), row.get("Note", "")))
                currency, row = costs[-1][2].upper(), {}
        self.assertEqual(costs, [(date, amount, code, source, department, note) for date, amount, code, source, department, note in expect.COSTS.values()])

    def test_the_comma_is_typed_refused_and_typed_over(self):
        typed = [step["text"] for step in steps() if step["key"] == "type"]
        at = typed.index(expect.REFUSED)
        self.assertEqual(typed[at + 1], expect.COSTS["seat"][1])
        refused, = [step for step in steps() if step["name"] == "be refused for the comma"]
        self.assertIn(refused["status"], RULES)
        self.assertNotIn("saves", refused)

    def test_every_word_it_waits_for_is_one_the_app_has(self):
        lines = {step["focus"].removeprefix("line: ") for step in steps() if step["focus"].startswith("line: ")}
        self.assertEqual(lines, {"Date, as year-month-day", "Amount, such as 12.50", "Currency, three letters", "Note, if you want one"})
        for words in [*lines, "What it was for", "Remove…", "Keep it", "Remove it", "Add this expense", "Measured operations report", "Typed expenses",
                      "AFTERHOURS · Typed Expenses", "Expense saved locally.", "Expense removed.", "Operations report saved locally."]:
            self.assertIn(f'"{words}"', STATION, words)
        for label in ("Claude · Anthropic API", "GPT · OpenAI API"):
            self.assertIn(f'"{label}"', PROVIDERS)

    def test_the_lists_are_in_the_order_the_keys_count_on(self):
        self.assertIn('var sources: Array = ["","ollama","claude","openai","lmstudio","other"]', STATION)
        self.assertIn('var departments: Array = [""] + Afterhours.DEPARTMENTS.keys()', STATION)
        names = re.search(r"const DEPARTMENTS := \{\n(.*?)\n\}", (SOURCE / "afterhours.gd").read_text(encoding="utf-8"), re.S)[1]
        self.assertEqual(re.findall(r'"(\w+)":"', names), ["operations", "engineering", "research", "creative"])

    def test_the_removal_opens_the_second_row_which_is_the_one_typed_last(self):
        shown = sorted([PLAN, BILL, SEAT, AGAIN], key=lambda row: (row["date"], row["id"]), reverse=True)
        self.assertEqual([row["id"] for row in shown], [1, 4, 3, 2])
        # Six lines and lists and the button to add stand before the rows, from the eighth stop on.
        presses = [step["times"] for step in steps("restart") if step["focus"].startswith("Remove 2026")]
        self.assertEqual(presses, [8 + 7 + shown.index(AGAIN)] * 2)

    def test_what_the_pages_show_adds_up(self):
        shows = [words for step in steps() for words in step.get("shows", [])]
        for count, total in ((1, USD), (2, f"{USD} · 0.10 EUR"), (3, f"{USD} · {EUR}"), (4, f"{USD} · 0.50 EUR")):
            self.assertIn(f"{count} expense{'' if count == 1 else 's'} of at most 200. In all: {total}", shows)
        self.assertIn("LIMIT := 200", RULES)
        self.assertIn(f"In all: {USD} · {EUR}", shows)

    def test_the_apps_own_words_on_the_coverage_are_the_reports(self):
        self.assertIn(f'const COVERAGE := "{expect.COVERAGE}"', RULES)


class Keys(unittest.TestCase):
    def test_a_windows_desk_types_every_sign_as_its_own_key(self):
        presses = windows.Counter.presses
        self.assertEqual([[code for code, released in one if not released] for one in presses(None, {"key": "type", "text": "2026-1,0.eur", "times": 12})],
                         [[code] for code in (0x32, 0x30, 0x32, 0x36, 0xBD, 0x31, 0xBC, 0x30, 0xBE, 0x45, 0x55, 0x52)])
        for step in steps():
            for one in presses(None, step):
                self.assertEqual(sorted(released for _code, released in one), sorted([False, True] * (len(one) // 2)), step)
            self.assertEqual(len(presses(None, step)), step["times"], step)
        self.assertEqual(presses(None, {"key": "Tab", "times": 2}), journeys.strokes({"key": "Tab", "times": 2}))
        with self.assertRaises(AssertionError):
            presses(None, {"key": "type", "text": "ab", "times": 1})

    def test_x_is_asked_for_a_sign_by_its_name(self):
        self.assertEqual(packaged_work_linux.SIGNS, {",": "comma", "-": "minus", ".": "period"})
        typed = {sign for step in steps() if step["key"] == "type" for sign in step["text"]}
        self.assertEqual({sign for sign in typed if not sign.isalnum()}, set(packaged_work_linux.SIGNS))
        self.assertEqual(set(windows.SIGNS), set(packaged_work_linux.SIGNS))
        self.assertIn('SIGNS.get(letter, letter)', Path(packaged_work_linux.__file__).read_text(encoding="utf-8"))

    def test_both_desks_hold_the_report_to_this_rule(self):
        for desk in (linux.Costs, windows.Counter):
            one = desk.__new__(desk)
            one.kept, one.reported = json.dumps(END).encode(), False
            self.assertIsNone(one.report())
            one.reported = True
            self.assertEqual((one.report(), one.kind), (expect.report(END), work.REPORT))


if __name__ == "__main__":
    unittest.main()
