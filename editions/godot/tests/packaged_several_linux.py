"""Gather files for one DEAD SIGNAL review in the packaged Linux app, save its report, and check files against it.

Run it as packaged_chosen_linux.py, whose app, portal and steps these are. That the portal is a
stand-in and shows no chooser, and what else is not exercised, is told there.

In the first run three files are gathered, one is left out again, one approval counts the other
two, and the report is saved. One of the two is then changed. In the second run each file is
chosen once more and compared with the report. A third run is opened and closed with no key. The
count is the only thing saved in the profile: gathering, leaving out and comparing must leave it
byte for byte. The report must be one file, in a folder of its own beside the profile, with
exactly the text packaged_several_expect.py works out. What a comparison said cannot be seen from
outside; packaged_several_source_smoke.py reads it.
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_linux as chosen
import packaged_several_expect as several


class Several(chosen.Chosen):
    """The chosen rehearsal's steps, held to this journey's rule and its own kind of report."""
    rule, word, kind = several, "several", several.KIND
    after = staticmethod(several.after)

    def report(self):
        return several.report(json.loads(self.kept)) if self.reported else None


if __name__ == "__main__":
    chosen.main(Several, 1)
