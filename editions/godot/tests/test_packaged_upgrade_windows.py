"""The order in which packaged_upgrade_windows.py starts the two apps, without a Windows desktop."""
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import packaged_upgrade_windows as upgrade
import packaged_work_windows as work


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

    def test_every_rolled_back_journey_exists(self):
        self.assertLessEqual(set(upgrade.ROLLED_BACK), set(work.JOURNEYS))

    def test_a_firing_is_logged_where_this_app_makes_it(self):
        """The first app of an order makes the first run, and the staff journey fires in it."""
        self.assertIn("fire", [step.get("saves") for step in work.staff.FIXTURE["first"]])
        for _word, way, order in upgrade.journeys(["work"], "old", "new"):
            self.assertIs(upgrade.logged(way), order[0] == "new", way)

    def test_the_staff_rule_is_told_who_fires_before_each_journey(self):
        said = []
        with tempfile.TemporaryDirectory() as tmp:
            apps = [str(Path(tmp) / name) for name in ("old.exe", "new.exe")]
            for app in apps:
                Path(app).write_text(app)

            def carry(_app, word, desktop):
                said.append((word, work.staff.LOGGED))
                desktop.starts = 3
            with mock.patch.object(work, "carry", carry), mock.patch.object(work, "refusal", return_value=None), \
                    mock.patch.object(work, "SHOTS", ""), mock.patch.object(work.staff, "LOGGED", True), \
                    mock.patch.object(work.Windows, "prepare", lambda _self: None), mock.patch("sys.argv", ["run", *apps, "staff", "work"]), \
                    mock.patch("sys.stdout", mock.Mock()):
                upgrade.main()
        self.assertEqual(said, [("staff", False), ("work", False), ("work", True)])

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
