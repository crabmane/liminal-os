"""The order in which packaged_upgrade_windows.py starts the two apps, without a Windows desktop."""
from pathlib import Path
import tempfile
import unittest
import time
import copy
from unittest import mock

import packaged_upgrade_windows as upgrade
import packaged_work_windows as work
from packaged_upgrade import rule_for_app
import test_packaged_crew_expect as crew
import test_packaged_staff_expect as staff


class Order(unittest.TestCase):
    def test_each_journey_is_handed_over_and_back(self):
        made = upgrade.journeys(["work", "crew"], "old", "new")
        self.assertEqual(made, [("work", "upgrade", ("old", "new", "old")), ("crew", "upgrade", ("old", "new", "old")),
                                ("work", "roll-back", ("new", "old", "new"))])

    def test_each_start_takes_the_next_app_whatever_the_journey_names(self):
        with mock.patch.object(work.Windows, "launch", lambda _self, app, _env, _log: app):
            desktop = upgrade.Handing(("old", "new", "old"))
            self.assertEqual([desktop.launch("named", {}, None) for _ in range(3)], ["old", "new", "old"])
        self.assertEqual(desktop.starts, 3)

    def test_each_app_requires_its_own_exact_permission_schema(self):
        for word, module, first in (("crew", crew, "create"), ("staff", staff, "hire")):
            before = module.go(first)
            now = time.time() - 5
            found = module.app("allow", before)
            current = rule_for_app(module.expect.after, word, "new", "old")("allow", before, found, now)
            earlier = rule_for_app(module.expect.after, word, "old", "old")("allow", before, found, now)
            expected = copy.deepcopy(current)
            self.assertIs(expected["agent_policy"]["rules"][module.WHO].pop("magnitude"), False)
            self.assertEqual(earlier, expected)
            self.assertNotEqual(current, earlier)
            self.assertEqual([k for k,v in earlier["agent_policy"]["rules"][module.WHO].items() if v], ["offline_fixture"])
            # Never relax the new app's expectation merely because the file was written in the old app.
            if word == "crew":
                revoked = module.expect.after("refuse", earlier, module.app("refuse", earlier), now)
                self.assertIs(revoked["agent_policy"]["rules"][module.WHO]["magnitude"], False)
                self.assertFalse(any(revoked["agent_policy"]["rules"][module.WHO].values()))

    def test_windows_handing_chooses_schema_by_actual_launch_not_initial_path(self):
        with mock.patch.object(work.Windows, "launch", lambda _self, app, _env, _log: app):
            for order in (("old","new","old"), ("new","old","new")):
                desktop = upgrade.Handing(order, "old")
                for name in order:
                    self.assertEqual(desktop.launch("ignored", {}, None), name)
                    after = desktop.after_for("crew", crew.expect)
                    before = crew.go("create")
                    found = after("allow", before, crew.app("allow", before), time.time()-5)
                    self.assertEqual("magnitude" in found["agent_policy"]["rules"][crew.WHO], name == "new")

    def test_every_rolled_back_journey_exists(self):
        self.assertLessEqual(set(upgrade.ROLLED_BACK), set(work.JOURNEYS))

    def test_two_mac_apps_with_one_engine_are_told_apart_by_their_packs(self):
        with tempfile.TemporaryDirectory() as tmp:
            apps = []
            for name, pack in (("one", b"first"), ("two", b"second"), ("three", b"first")):
                contents = Path(tmp) / f"{name}.app" / "Contents"
                for folder, file, data in (("MacOS", "LIMINAL OS", b"engine"), ("Resources", "LIMINAL OS.pck", pack)):
                    (contents / folder).mkdir(parents=True)
                    (contents / folder / file).write_bytes(data)
                apps.append(contents / "MacOS" / "LIMINAL OS")
            self.assertFalse(upgrade.same(apps[0], apps[1]))
            self.assertTrue(upgrade.same(apps[0], apps[2]))


if __name__ == "__main__":
    unittest.main()
