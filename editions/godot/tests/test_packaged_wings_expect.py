"""packaged_wings_expect.py and its fixture, checked without the app."""
import copy
import json
from pathlib import Path
import unittest

import packaged_wings_expect as expect
import packaged_wings_linux as linux
import packaged_wings_windows as windows
import packaged_work_expect as work
from wings_desktop_smoke import place, wing

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "src"
STORE, PANEL, SERVER, FLOW, PROFILE, WINGS = [(SOURCE / name).read_text(encoding="utf-8") for name in ("wing_buildings.gd", "wings_panel.gd", "server_room.gd", "guide_flow_panel.gd", "profile.gd", "wings.gd")]
PARITY = json.loads((HERE / "fixtures" / "building-parity.json").read_text(encoding="utf-8"))
BULK = json.loads((HERE / "fixtures" / "bulk-parity.json").read_text(encoding="utf-8"))
FLOWS = json.loads((HERE / "fixtures" / "packaged-flows.json").read_text(encoding="utf-8"))
LABELS = PARITY["labels"]
WALKS = {"Walk north": (0, -1), "Walk east": (1, 0), "Walk south": (0, 1), "Walk west": (-1, 0)}
FIRST = {"server_room": "Measure again", "command_office": "Crew chat · optional local model", "workflow_hall": "picker", "commons": "Start the colony clock"}


def steps(part=None):
    return [step for run in ([part] if part else ("first", "restart")) for step in expect.FIXTURE[run]]


ALL = [step["saves"] for step in steps() if "saves" in step]


def go(*effects, profile=None):
    for effect in effects:
        profile = expect.after(effect, profile, None, 0)
    return profile


def page(at, standing, nooks, last):
    """What Tab meets in this wing, top to bottom."""
    ways = [way for way, (dx, dy) in WALKS.items() if at[0] + dx >= 0 or at[1] + dy >= 1]
    if at == (0, 0):
        return [*ways, "Back to district"]
    if at[0] in (-2, -1) and at[1] in (1, 2):
        return [*ways, "Return to the Atrium", "Back to district"]
    kind = standing.get("%d,%d" % at)
    plot = ["Open " + LABELS[kind], "Demolish the building"] if kind else ["picker", "Build here"]
    return ["picker", "Save wing nook", *plot, *ways, "Return to the Atrium", "picker", "Furnish the block", *(["Clear every nook in this seed"] if nooks else []),
            *(["Undo last bulk change"] if last else []), "Back to district"]


def kept(nooks, at):
    """Where the list of furnishings starts: on what the nook holds."""
    return ["empty", *expect.ITEMS].index(nooks.get("%d,%d" % at, "empty"))


class Buildings(unittest.TestCase):
    def test_every_building_goes_up_and_comes_down_as_electrons_does(self):
        standing, changed = {}, 0
        for act, x, y, kind, error, count in PARITY["steps"]:
            if error is None:
                standing = expect.step(standing, " ".join([act, f"{x},{y}", *([kind] if kind else [])]))
                changed += 1
            self.assertEqual(len(standing), count)
        self.assertEqual((standing, changed), (PARITY["wings"], 108))
        self.assertEqual(tuple(LABELS), expect.KINDS)

    def test_the_store_has_electrons_names_and_words(self):
        for kind, label in LABELS.items():
            self.assertEqual(STORE.count(f'"{kind}":{{"label":"{label}"'), 1, kind)
        for error in {row[4] for row in PARITY["steps"] if row[4]}:
            if "already has a" not in error and "generated wing" not in error:
                self.assertTrue(f'"{error}"' in STORE, error)
        self.assertTrue('"This wing already has a %s. Demolish it first."' in STORE)


class Blocks(unittest.TestCase):
    def test_blocks_change_as_electrons_do(self):
        """The same steps the app and Electron's own store are held to, where this rule can name them."""
        named = 0
        for walk in BULK["walks"]:
            nooks, last = {}, {}
            for act, where, item, error, changed, _skipped, (here, total, undo) in walk:
                if error or (act == "many" and changed == [] and item):
                    continue
                before = nooks
                if act == "set":
                    nooks = {wing: there for wing, there in {**nooks, "%d,%d" % tuple(where): item}.items() if there != "empty"}
                elif act in ("clear", "undo"):
                    if act == "clear" and not nooks:
                        continue
                    nooks, last = expect.bulk(nooks, last, act)
                else:
                    middle = next((((x, y), reach) for reach in (1, 2) for x in range(-3, 62) for y in range(-1, 62) if expect.block(f"{x},{y}", reach) == ["%d,%d" % tuple(at) for at in where]), None) if item != "empty" and len(where) > 3 else None
                    if middle:
                        nooks, last = expect.bulk(nooks, last, "fill %d,%d %d %s" % (*middle[0], middle[1], item))
                        named += 1
                    else:
                        changes = {"%d,%d" % tuple(at): [nooks.get("%d,%d" % tuple(at), "empty"), item] for at in where if nooks.get("%d,%d" % tuple(at), "empty") != item}
                        nooks, last = {wing: there for wing, there in {**nooks, **{wing: now for wing, (_was, now) in changes.items()}}.items() if there != "empty"}, changes
                if changed is not None:
                    self.assertEqual({wing: nooks.get(wing, "empty") for wing, _now in changed}, dict(map(tuple, changed)))
                    self.assertEqual({wing for wing in {**before, **nooks} if before.get(wing) != nooks.get(wing)}, {wing for wing, _now in changed})
                self.assertEqual((len(nooks), len(nooks), len(last)), (here, total, undo))
        self.assertGreater(named, 25)

    def test_the_store_has_electrons_words_for_blocks(self):
        for error in {step[3] for walk in BULK["walks"] for step in walk if step[3]}:
            if not error.startswith("This world"):
                self.assertTrue(f'"{error}"' in WINGS, error)
        self.assertTrue('"This world can hold %d furnished wings and has %d. %s would add %d. %s"' in WINGS)


class Fixture(unittest.TestCase):
    def test_what_it_saves(self):
        self.assertEqual([[step["saves"] for step in steps(part) if "saves" in step] for part in ("first", "restart")],
                         [["nook 1,0 plant", "build 1,0 server_room", "build 2,0 command_office"],
                          ["demolish 2,0", "build 2,0 workflow_hall", "demolish 1,0", "build 1,0 commons", "fill 1,0 1 lamp", "undo", "fill 1,0 2 plant", "clear", "undo"]])
        self.assertEqual(sum(step["times"] for step in steps()), 171)

    def test_every_key_is_one_every_rehearsal_can_send(self):
        for step in steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down"), step["name"])
            self.assertEqual(len(windows.journeys.Desk.presses(expect, step)), step["times"], step["name"])

    def test_every_key_lands_where_the_page_has_it(self):
        """The whole walk again: where the walker stands, what the lists hold and which page is open."""
        standing, nooks, last = {}, {}, {}
        for part in ("first", "restart"):
            run = steps(part)
            start = next(index for index, step in enumerate(run) if step["name"] == "open the wings")
            self.assertEqual(run[start]["focus"], "Walk north")
            at, on, away, listed, index, size = (0, 0), 0, None, None, 0, 0
            for step in run[start + 1:]:
                name, stops = step["name"], page(at, standing, nooks, last)
                if away:  # On the page of a building; only its way back is walked here.
                    if step["key"] == "Tab":
                        self.assertEqual(step["focus"], "Back to the wing", name)
                    elif run[run.index(step) - 1]["focus"] == "Back to the wing":
                        on, away = stops.index("Open " + LABELS[away]), None
                        self.assertEqual(step["focus"], stops[on], name)
                    else:
                        self.assertEqual((away, step["focus"], step["status"]), ("server_room", "Measure again", "Measured again."), name)
                    continue
                if step["key"] in ("Tab", "shift+Tab"):
                    on += step["times"] if step["key"] == "Tab" else -step["times"]
                    if stops[on] == "picker" and on in (0, 2):
                        index = kept(nooks, at) if on == 0 else 0
                elif step["key"] == "Down":
                    self.assertTrue(listed, name)
                    if on in (0, 2):
                        index += step["times"]
                    else:
                        size += step["times"]
                elif stops[on] == "picker":
                    listed = not listed
                elif stops[on] in WALKS or stops[on] == "Return to the Atrium":
                    way = WALKS.get(stops[on])
                    at = (at[0] + way[0], at[1] + way[1]) if way else (0, 0)
                    self.assertEqual(step["status"], f"Now in {place(*at)}. Walking saves nothing.", name)
                    on = page(at, standing, nooks, last).index(stops[on] if way else "Walk east")
                    index = size = 0
                elif stops[on] == "Save wing nook":
                    self.assertEqual(step["saves"], "nook %d,%d %s" % (*at, ["empty", *expect.ITEMS][index]), name)
                    nooks = {**nooks, "%d,%d" % at: expect.ITEMS[index - 1]}
                elif stops[on] in ("Furnish the block", "Clear every nook in this seed", "Undo last bulk change"):
                    done = {"F": "fill %d,%d %d %s" % (*at, size + 1, ["empty", *expect.ITEMS][index]), "C": "clear", "U": "undo"}[stops[on][0]]
                    self.assertEqual(step["saves"], done, name)
                    before = nooks
                    nooks, last = expect.bulk(nooks, last, done)
                    many = len({wing for wing in {**before, **nooks} if before.get(wing) != nooks.get(wing)})
                    self.assertIn(f" {many} nooks ", step["status"], name)
                    on, size, index = page(at, standing, nooks, last).index("Furnish the block"), 0, kept(nooks, at)
                elif stops[on].startswith("Open "):
                    away = standing["%d,%d" % at]
                    self.assertEqual(step["focus"], FIRST[away], name)
                    continue
                else:
                    done = "demolish %d,%d" % at if stops[on] == "Demolish the building" else "build %d,%d %s" % (*at, expect.KINDS[index])
                    self.assertEqual(step["saves"], done, name)
                    standing, index = expect.step(standing, done), 0
                    self.assertEqual(step["status"], f"Built a {LABELS[done.split(' ')[2]]}." if done.startswith("build") else "Demolished. The wing is back to how the seed made it.", name)
                    on = page(at, standing, nooks, last).index("Open " + LABELS[done.split(" ")[2]] if done.startswith("build") else "Build here")
                self.assertEqual(page(at, standing, nooks, last)[on], step["focus"], name)
                self.assertTrue(listed or step["key"] != "Down", name)
        self.assertEqual(standing, {"2,0": "workflow_hall", "1,0": "commons"})

    def test_the_way_back_from_the_workflows_is_as_far_as_its_own_journey_says(self):
        names = [step["name"] for step in FLOWS["first"]]
        self.assertEqual(names[10:14], ["open the workflows", "on to the name", "make it handoffs", "on to saving"])
        name, _typed, save = [step["times"] for step in FLOWS["first"][11:14]]
        self.assertEqual([step["times"] for step in steps("restart") if step["focus"] == "Back to the wing"], [name + save + 1])

    def test_the_wings_are_the_ones_the_seed_draws(self):
        shown = [words for step in steps() for words in step.get("shows", [])]
        told = [words for words in shown if words.startswith("Wing 1 east · ")]
        self.assertEqual(told, [f"Wing 1 east · {wing(1, 0)['name']} · "] * 2)

    def test_the_captions_are_the_pages(self):
        for words, source in (("Save wing nook", PANEL), ("Build here", PANEL), ("Demolish the building", PANEL), ("Return to the Atrium", PANEL), ("Measure again", SERVER), ("Back to the wing", SERVER)):
            self.assertEqual(source.count(f':= "{words}"'), 1, words)
        self.assertTrue("ui._btn(_leave,back)" in FLOW)
        said = {step["status"] for step in steps()}
        self.assertIn("Built a Server Room.", said)
        self.assertTrue('"Built a %s."' in PANEL and '"Measured again."' in SERVER)


class Rule(unittest.TestCase):
    def test_the_whole_journey_ends_as_told(self):
        self.assertEqual(expect.told(go(*ALL)), {"built": 4, "standing": 2, "ferns": 19})

    def test_only_the_wings_two_parts_ever_change(self):
        for done in range(1, len(ALL) + 1):
            profile = go(*ALL[:done])
            self.assertEqual({**{key: value for key, value in profile.items() if key not in ("wing_buildings", "wing_bulk")}, "wing_nooks": {}}, work.EMPTY, ALL[done - 1])
        for part in ("wing_buildings", "wing_bulk"):  # Nor in a new profile of the app.
            self.assertNotIn(part, work.EMPTY)
            self.assertFalse(part in PROFILE, part)

    def test_what_the_rule_was_given_stays_as_it_was(self):
        before = go(*ALL[:3])
        same = copy.deepcopy(before)
        go(*ALL[3:], profile=before)
        go("nook 2,0 lamp", profile=before)
        self.assertEqual(before, same)

    def test_a_second_nook_joins_the_first(self):
        self.assertEqual(go("nook 1,0 plant", "nook 2,0 lamp")["wing_nooks"], {"version": 1, "seeds": {"after-hours": {"1,0": "plant", "2,0": "lamp"}}})

    def test_a_step_out_of_place_is_refused(self):
        for wrong in (["demolish 1,0"], ["build 1,0 casino"], ["build 1,0"], ["build 1,0 commons", "build 1,0 server_room"], ["build 1,0 commons", "demolish 1,0 commons"], ["build 1,0 commons", "demolish 2,0"],
                      ["burn 1,0 commons"], ["build 1,0 commons twice"], ["nook 1,0 empty"], ["nook 1,0 couch"], ["nook 1,0 plant", "nook 1,0 plant"],
                      ["undo"], ["clear"], ["nook 1,0 plant", "undo"], ["fill 1,0 1 lamp", "undo", "undo"], ["fill 1,0 1 lamp", "fill 1,0 1 lamp"], ["fill 1,0 3 lamp"], ["fill 1,0 1 couch"]):
            with self.assertRaises(AssertionError, msg=wrong):
                go(*wrong)

    def test_the_end_is_not_told_of_another_profile(self):
        for wrong in (go(*ALL[:-1]), go(*ALL, "nook 2,0 lamp"), {**go(*ALL), "tasks": [1]}, {**go(*ALL), "colony_sim": {"tick": 1}}, go(*ALL, "build 3,0 commons")):
            with self.assertRaises(AssertionError):
                expect.told(wrong)


class Runs(unittest.TestCase):
    def test_every_run_holds_the_same_journey(self):
        self.assertEqual((linux.SAVES, linux.Wings.word, linux.Wings.after), (12, "wings", expect.after))
        rule, saves, told, desk, parts = windows.JOURNEYS["wings"]
        self.assertEqual((rule, saves, desk, parts), (expect, 12, windows.journeys.Desk, ("first", "restart", "")))
        self.assertEqual(told(None, go(*ALL)), {"built": 4, "standing": 2, "ferns": 19})


if __name__ == "__main__":
    unittest.main()
