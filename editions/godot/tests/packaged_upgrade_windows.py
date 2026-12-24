"""Do saved work with real keys across an upgrade of the packaged Windows app, and across a roll-back.

The arguments are two packaged apps' own executables: one exported from an earlier commit and
one from this commit; after them, any of the journeys to make. The journeys, their keys, their
rules and where they may run are packaged_work_windows.py's. Each has a first run, a second
that can only do its part from what the first saved, and a third with no key. Here they are made

    upgrade     by the earlier app, then this one, then the earlier one
    roll-back   by this app, then the earlier one, then this one (the work journey only, for time;
                packaged_upgrade_linux.py makes all five)

After every step the whole profile must be what the journey's own rule works out, whichever app
saved it, and every start and close must leave it byte for byte. Windows x64 only.
"""
import os
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_upgrade import logged, same, rule_for_app
import packaged_work_windows as work

ROLLED_BACK = ("work",)


class Handing(work.Windows):
    """The desktop, on which each start of a journey is made with the next app of an order."""

    def __init__(self, order, earlier=None):
        self.order, self.starts = order, 0
        self.earlier = earlier if earlier is not None else order[0]

    def after_for(self, word, rule):
        assert 0 < self.starts <= len(self.order)
        return rule_for_app(rule.after, word, self.order[self.starts - 1], self.earlier)

    def launch(self, app, env, log):
        app = self.order[self.starts % len(self.order)]
        self.starts += 1
        return super().launch(app, env, log)


def journeys(words, earlier, current):
    """Each journey to make, with its name and the apps of its three starts."""
    made = [(word, "upgrade", (earlier, current, earlier)) for word in words]
    return made + [(word, "roll-back", (current, earlier, current)) for word in words if word in ROLLED_BACK]


def main():
    apps, words = sys.argv[1:3], sys.argv[3:] or list(work.JOURNEYS)
    if len(apps) != 2 or not Path(apps[1]).is_file():
        raise SystemExit("Give the earlier packaged app's executable, then this one's.")
    stopped = work.refusal(os.name, os.environ.get("LIMINAL_DISPOSABLE_DESKTOP"), [apps[0], *words], time.localtime().tm_gmtoff)
    if stopped:
        raise SystemExit(stopped)
    if same(*apps):
        raise SystemExit("Both arguments are the same app.")
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    if work.SHOTS:
        Path(work.SHOTS).mkdir(parents=True, exist_ok=True)
    made = journeys(words, *(str(Path(app).resolve()) for app in apps))
    for word, way, order in made:
        print(f"{word}, {way}")
        desktop = Handing(order, str(Path(apps[0]).resolve()))
        desktop.prepare()
        work.staff.LOGGED = logged(way)
        work.carry(order[0], word, desktop)
        assert desktop.starts == len(order), (word, way, desktop.starts)
    print(f"GODOT_PACKAGED_UPGRADE_WINDOWS_OK {len(made)}")


if __name__ == "__main__":
    main()
