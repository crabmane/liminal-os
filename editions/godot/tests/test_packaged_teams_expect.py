"""packaged_teams_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import unittest

import packaged_teams_expect as expect
import packaged_teams_linux as linux
import packaged_teams_windows as windows
import packaged_work_expect as work

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STATION, REPORT, BOARD = [(SOURCE / name).read_text(encoding="utf-8") for name in ("station.gd", "team_report.gd", "workbench.gd")]
NUMBER = " · its own number"
NOW = "2026-12-23T12:00:00"


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


class App:
    """What the app saves for each effect, written out by hand beside the rule: files, teams, board and permissions."""

    def __init__(self):
        self.profile, self.drawn = None, 0

    def draw(self):
        self.drawn += 1
        return f"crew-{self.drawn * 0x9E3779B97F4A7C15 % 2 ** 128:032x}"

    def saved(self, effect):
        found = copy.deepcopy(self.profile or work.EMPTY)
        rows = {row["name"]: row for row in found["custom_crew"].get("members", [])}
        board = found["workbench"]

        def log(action, number):
            board.setdefault("events", []).append({"action": action, "id": number, "time": NOW})

        if effect.startswith("hire "):
            one = self.draw()
            found["custom_crew"] = {"version": 1, "members": [*rows.values(), {"id": one, "name": effect.split(" ")[1], "lead": "June", "active": True, "revision": one}]}
        elif effect == "move wren finch":
            rows["wren"]["revision"] = self.draw()
            found["crew_teams"] = {"version": 1, "under": {rows["wren"]["id"]: {"lead": rows["finch"]["id"], "revision": rows["wren"]["revision"]}}}
        elif effect.startswith("allow "):
            one = rows[effect.split(" ")[1]]["id"]
            found["agent_policy"].setdefault("rules", {})[one] = {name: name == "offline_fixture" for name in expect.CONTROLS}
            found["agent_policy"].setdefault("audit", []).append({"agent": one, "permission": "offline_fixture", "enabled": True, "utc": NOW})
        elif effect.startswith("queue "):
            title, name = effect.split(" ")[1:]
            number = {"dusk": 1, "dawn": 2}[title]
            board.update(paused=False, next=number + 1)
            board.setdefault("tasks", []).append({"id": number, "title": title, "crew": rows[name]["id"] if name in rows else name, "recipe": "fixture", "note": "",
                                                  "after": 0, "memory_ref": {}, "state": "queued", "result": {}})
            log("queued", number)
        elif effect == "hand dusk finch":
            board["tasks"][0].update(crew=rows["finch"]["id"], handed=["June"])
            log("handed down", 1)
        elif effect == "hand dusk wren":
            board["tasks"][0].update(crew=rows["wren"]["id"], handed=["June", rows["finch"]["id"]])
            log("handed down", 1)
        elif effect == "run dusk":
            broken, fixed = "[Opening guide](docs/missing.md)", "[Opening guide](docs/opening.md)"
            board["tasks"][0].update(state="done", result={
                "kind": "Scoped offline fixture (not AI)", "original": broken, "original_passed": False, "draft": fixed, "draft_passed": True,
                "approval": work.digest([{"README.md": broken, "docs/opening.md": "# Opening guide"}, broken, fixed]), "at": NOW})
            log("completed", 1)
        elif effect == "fire finch":
            rows["finch"].update(active=False, revision=self.draw())
            rows["wren"]["revision"] = self.draw()
            found["crew_teams"] = {"version": 1, "under": {}}
            if found["agent_policy"]["rules"].pop(rows["finch"]["id"])["offline_fixture"]:
                found["agent_policy"]["audit"].append({"agent": rows["finch"]["id"], "permission": "offline_fixture", "enabled": False, "utc": NOW})
            if len(board["tasks"]) > 1:
                board["tasks"][1]["state"] = "cancelled"
                log("cancelled", 2)
        elif effect == "move wren Moss":
            rows["wren"].update(lead="Moss", revision=self.draw())
        else:
            raise AssertionError(effect)
        return found


def judge(effect, before, found):
    """The rule, with the clock of the times above."""
    now, work.time.time = work.time.time, lambda: 1.8e9
    try:
        return expect.after(effect, before, found, 0)
    finally:
        work.time.time = now


def go(*effects):
    app = App()
    for effect in effects:
        app.profile = judge(effect, app.profile, app.saved(effect))
    return app


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")], [
            ["hire finch June", "hire wren June", "move wren finch", "allow wren", "allow finch", "queue dusk June", "hand dusk finch", "hand dusk wren", "run dusk", "queue dawn finch"],
            ["fire finch", "move wren Moss"]])
        self.assertEqual(sum(step["times"] for step in steps()), 257)

    def test_the_report_is_saved_once_and_last(self):
        self.assertEqual([step["name"] for step in steps() if "reports" in step], ["save the report"])
        self.assertIn("reports", steps("restart")[-1])

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])
            self.assertEqual(step["key"] == "type", "text" in step, step["name"])

    def test_going_back_from_the_end_of_a_page_lands_where_the_page_has_it(self):
        """The pages as station.gd puts them together, from their last button up, with who is on staff and under whom at the time."""
        staff, former, under, page = [], [], {}, None
        for step in steps():
            if step["key"] == "Return":
                saves = step.get("saves", "").split(" ")
                if saves[0] == "hire":
                    staff.append(saves[1])
                    under[saves[1]] = saves[2]
                elif saves[0] == "move":
                    under[saves[1]] = saves[2]
                elif saves[0] == "fire":
                    staff.remove(saves[1])
                    former.append(saves[1])
                    under = {one: under[saves[1]] if lead == saves[1] else lead for one, lead in under.items() if one != saves[1]}
                order = [one for lead in ("June", "Kit", "Moss", *staff) for one in staff if under[one] == lead]
                hr = ["Back to district", *["Rehire sub-agent"] * len(former), *["Fire sub-agent"] * len(staff), "Teams and leads"]
                teams = ["Back to the HR Department", "Team report", *["Change the lead of " + one + NUMBER for one in reversed(order)]]
                page = {"open the HR Department": hr, "open the teams": teams, "open the move": ["Confirm the move", "Keep the lead", "new lead: Choose a lead"],
                        "open the review": ["Confirm firing", "Keep on staff"], "open the report": ["Back to teams and leads", "Save this report locally as JSON"],
                        "open the task": ["Back to board", "Hand down to their team"], "open the handover": [
                            "Confirm the handover", "Keep the task with them", "new owner: Choose somebody on the team"]}.get(step["name"]) or {
                                "hire": hr, "fire": hr, "move": teams, "hand": ["Back to board", "Hand down to their team"]}.get(saves[0], page)
            elif step["key"] == "shift+Tab" and "switch" not in step["name"]:
                self.assertEqual(page[step["times"] - 1], step["focus"], step["name"])

    def test_the_list_of_leads_holds_who_the_presses_reach(self):
        """Everybody but the lead of now and the one who is moved: first the original crew, then the staff files in order."""
        for effect, now, crew in (("move wren finch", "June", ["finch"]), ("move wren Moss", "June", [])):
            index = next(i for i, step in enumerate(steps()) if step.get("saves") == effect)
            down = [step for step in steps()[:index] if step["key"] == "Down"][-1]
            offered = [name for name in ("June", "Kit", "Moss") if name != now] + crew
            self.assertEqual(offered[down["times"] - 1], effect.split(" ")[2], effect)
            self.assertIn(f"They report to {now} now.", [words for step in steps()[:index] for words in step.get("shows", [])])

    def test_the_captions_are_the_pages(self):
        for step in steps():
            if step["key"] in ("Tab", "shift+Tab") and step["focus"] in (
                    "Hire sub-agent", "Teams and leads", "Confirm the move", "Hand down to their team", "Confirm the handover", "Team report", "Save this report locally as JSON", "Confirm firing"):
                self.assertIn(f'"{step["focus"]}"', STATION, step["name"])
        for words in ('"New lead"', '"New owner"', '"Change the lead of "', '"%s reports to %s now."', '"Task #%d is with %s now. Nothing ran."', '"Team report saved locally."', '"Sub-agent dismissed."'):
            self.assertIn(words, STATION)
        for words in (expect.COVERAGE, expect.EXPENSES, '"teams-report-","teams-report.json"', "whole local task board"):
            self.assertIn(words, REPORT)
        self.assertIn('"handed down"', BOARD)

    def test_a_number_drawn_at_random_is_never_in_the_fixture(self):
        self.assertNotRegex(json.dumps({part: expect.FIXTURE[part] for part in ("first", "restart")}), r"[0-9a-f]{8}")


class Rule(unittest.TestCase):
    def test_every_saving_is_what_the_app_would_save(self):
        app = App()
        for effect in ALL:
            found = app.saved(effect)
            self.assertEqual(judge(effect, app.profile, found), found, effect)
            app.profile = found
        self.assertEqual(expect.told(app.profile), {"hired": 2, "fired": 1, "moves": 2, "handed_down": 2, "finished": 1, "cancelled": 1, "teams": 3, "reports": 1})

    def test_what_the_rule_was_given_stays_as_it_was(self):
        app = App()
        for effect in ALL:
            found, before = app.saved(effect), copy.deepcopy(app.profile)
            same = copy.deepcopy(found)
            app.profile, old = judge(effect, app.profile, found), app.profile
            self.assertEqual((old, found), (before, same), effect)
        self.assertNotIn("crew_teams", work.EMPTY)

    def test_a_saving_that_does_more_or_less_is_seen(self):
        def spoiled(effect, change):
            app = go(*ALL[:ALL.index(effect)])
            found = app.saved(effect)
            change(found)
            try:
                return judge(effect, app.profile, found) != found
            except (AssertionError, KeyError, IndexError):
                return True

        def finch(found):
            return found["custom_crew"]["members"][0]

        def wren(found):
            return found["custom_crew"]["members"][1]

        for effect, what, change in (
                ("hire wren June", "the identity of the first", lambda found: wren(found).update(id=finch(found)["id"], revision=finch(found)["id"])),
                ("hire wren June", "an identity of another shape", lambda found: wren(found).update(id="wren", revision="wren")),
                ("move wren finch", "the old revision kept", lambda found: wren(found).update(revision=wren(found)["id"])),
                ("move wren finch", "the original lead changed on the file", lambda found: wren(found).update(lead="Kit")),
                ("move wren finch", "the other file touched", lambda found: finch(found).update(revision="crew-" + "a" * 32)),
                ("move wren finch", "a line of another revision", lambda found: found["crew_teams"]["under"][wren(found)["id"]].update(revision="crew-" + "a" * 32)),
                ("hand dusk wren", "the first owner forgotten", lambda found: found["workbench"]["tasks"][0]["handed"].pop(0)),
                ("hand dusk wren", "the task ran", lambda found: found["workbench"]["tasks"][0].update(state="done")),
                ("run dusk", "an earlier line of the log changed", lambda found: found["workbench"]["events"][1].update(action="queued")),
                ("fire finch", "wren still under finch", lambda found: found["crew_teams"]["under"].update({wren(found)["id"]: {"lead": finch(found)["id"], "revision": wren(found)["revision"]}})),
                ("fire finch", "the permission kept", lambda found: found["agent_policy"]["rules"].update({finch(found)["id"]: {}})),
                ("fire finch", "the change log silent", lambda found: found["agent_policy"]["audit"].pop()),
                ("fire finch", "wren's permission taken", lambda found: found["agent_policy"]["rules"].clear()),
                ("fire finch", "the queued task left", lambda found: found["workbench"]["tasks"][1].update(state="queued")),
                ("fire finch", "the finished task cancelled", lambda found: found["workbench"]["tasks"][0].update(state="cancelled")),
                ("fire finch", "the section taken away", lambda found: found.pop("crew_teams")),
                ("move wren Moss", "a revision the file had before", lambda found: wren(found).update(revision=wren(found)["id"])),
                ("move wren Moss", "the lead left on the file", lambda found: wren(found).update(lead="June")),
                ("move wren Moss", "the task moved too", lambda found: found["workbench"]["tasks"][0].update(crew="Moss"))):
            self.assertFalse(spoiled(effect, lambda _found: None), effect)
            self.assertTrue(spoiled(effect, change), f"{effect}: {what}")

    def test_a_profile_without_a_team_led_by_a_sub_agent_gets_no_section_for_one(self):
        app = go(*ALL[:2])
        found = copy.deepcopy(app.profile)
        found["custom_crew"]["members"][1].update(lead="Kit", revision=app.draw())
        self.assertEqual(judge("move wren Kit", app.profile, found), found)
        self.assertNotIn("crew_teams", found)

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["hire finch finch"], [ALL[0], ALL[0]], [ALL[0], "move finch June"], [*ALL[:3], "move finch wren"], [*ALL[:2], "move wren wren"], [*ALL[:4], "allow wren"],
                      [*ALL[:4], "queue dusk finch"], [*ALL[:6], "hand dusk wren"], [*ALL[:3], ALL[5], "hand dusk finch"], [*ALL[:9], "hand dusk wren"], [*ALL[:9], "run dusk"], [*ALL[:5], "queue dusk finch", "run dusk", "hand dusk wren"],
                      [*ALL[:2], "queue dawn June"], [*ALL, "fire finch"], [*ALL, "fire wren"], ["burn finch"], [*ALL[:3], "allow wren finch"]):
            app = go(*wrong[:-1])
            anything = app.saved("hire else June") if app.profile else App().saved("hire finch June")
            with self.assertRaises((AssertionError, ValueError), msg=wrong):
                judge(wrong[-1], app.profile, anything)
        # A move to the lead somebody has already, even where the file came back with a new revision.
        app = go(*ALL)
        found = copy.deepcopy(app.profile)
        found["custom_crew"]["members"][1].update(revision=app.draw())
        with self.assertRaises(AssertionError):
            judge("move wren Moss", app.profile, found)

    def test_the_end_is_not_told_of_another_profile(self):
        with self.assertRaises((AssertionError, KeyError)):
            expect.told(go(*ALL[:-1]).profile)
        for change in (lambda end: end["custom_crew"]["members"][0].update(active=True), lambda end: end["workbench"]["tasks"][0].pop("handed"),
                       lambda end: end["workbench"]["tasks"][0]["handed"].reverse(),
                       lambda end: end["agent_policy"]["rules"].clear(), lambda end: end["crew_teams"].update(version=2)):
            end = go(*ALL).profile
            change(end)
            with self.assertRaises(AssertionError):
                expect.told(end)


class Report(unittest.TestCase):
    @staticmethod
    def rows(profile):
        said = json.loads(expect.report(profile))
        names = {row["id"][-8:]: row["name"] for row in profile["custom_crew"]["members"]}

        def name(text):
            return names[text.split(" · ")[1]] if " · " in text else text

        def short(work):
            return "".join(str(work["tasks"][state]) for state in expect.STATES) + "+" + str(work["handed_to_others"])
        return ([(name(team["lead"]), name(team["reports_to"]), short(team["lead_work"]), {name(row["name"]): short(row["work"]) for row in team["members"]},
                  team["people"], short(team["whole_team"])) for team in said["teams"]], short(said["in_no_team"]))

    def test_a_team_inside_a_team_is_counted_in_both(self):
        self.assertEqual(self.rows(go(*ALL[:10]).profile), ([
            ("June", "", "00000+1", {"finch": "10000+1"}, 3, "10100+0"), ("Kit", "", "00000+0", {}, 1, "00000+0"), ("Moss", "", "00000+0", {}, 1, "00000+0"),
            ("finch", "June", "10000+1", {"wren": "00100+0"}, 2, "10100+0")], "00000+0"))

    def test_the_saved_one(self):
        self.assertEqual(self.rows(go(*ALL).profile), ([
            ("June", "", "00000+1", {}, 1, "00000+1"), ("Kit", "", "00000+0", {}, 1, "00000+0"), ("Moss", "", "00000+0", {"wren": "00100+0"}, 2, "00100+0")], "00001+1"))

    def test_somebody_gone_who_only_handed_work_on_is_counted_at_the_end(self):
        self.assertEqual(self.rows(go(*ALL[:9], "fire finch").profile)[1], "00000+1")

    def test_its_text_is_the_engines(self):
        text = expect.report(go(*ALL).profile)
        self.assertTrue(text.startswith('{\n  "coverage": "A task counts'), text[:60])
        self.assertIn('"members": [],', text)
        self.assertIn('"providers": {}', text)
        self.assertRegex(text, r'"name": "wren · [0-9a-f]{8}"')

    def test_what_the_page_shows_is_what_the_report_counts(self):
        shown = next(step["shows"] for step in steps() if step["name"] == "open the report")
        self.assertEqual(shown, ["Whole team, 2 people with everybody further down: 1 done", "Travelers and former staff: 1 cancelled, 1 handed to others"])


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Teams.word, linux.Teams.kind, linux.Teams.after), (12, "teams", expect.KIND, expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["teams"]
        self.assertEqual((rule, saves, desk, desk.kind, parts), (expect, 12, windows.Office, expect.KIND, ("first", "restart", "")))
        end = go(*ALL).profile
        for kind in (windows.Office, linux.Teams):
            one = object.__new__(kind)
            one.kept, one.reported = json.dumps(end).encode(), False
            self.assertIsNone(one.report())
            one.reported = True
            self.assertEqual(one.report(), expect.report(end))
        self.assertEqual(told(one, end)["reports"], 1)
        one.reported = False
        with self.assertRaises(AssertionError):
            told(one, end)


if __name__ == "__main__":
    unittest.main()
