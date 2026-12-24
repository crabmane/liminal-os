"""Search a folder for two whole words at a line's end, and by a pattern at its start, in the packaged Windows x64 app with real keys.

The journey is told in packaged_sought_linux.py. The folders are chosen in Windows' own chooser with
real keys, by packaged_chosen_windows.py, which also says what that does not show.
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_chosen_windows as chosen
import packaged_sought_expect as sought
import packaged_work_windows as journeys

SIGNS = {"?": (0xBF, True), "*": (0x38, True), "\\": (0xDC, False)}  # On a US keyboard: the key, and whether Shift is held.


class Sought(chosen.Chooser):
    """The chooser's desk, which also types the three signs of a pattern."""

    @staticmethod
    def presses(rule, step):
        if step["key"] != "type":
            return chosen.Chooser.presses(rule, step)
        assert len(step["text"]) == step["times"], step
        sent = []
        for letter in step["text"]:
            code, shifted = SIGNS.get(letter, (0, False))
            press = [(code, False), (code, True)] if code else journeys.letter_key(letter)
            sent.append([(chosen.SHIFT, False), *press, (chosen.SHIFT, True)] if shifted else press)
        return sent


JOURNEYS = {"sought": (sought, 2, chosen.told, Sought, ("first", "restart", ""))}

if __name__ == "__main__":
    journeys.main(JOURNEYS)
