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
