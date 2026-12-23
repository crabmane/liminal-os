from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import contrast_x11_smoke as contrast

GROUND = "0e1023"


def row(**changed):
    """One measured text: light grey, 14 px, over one dark colour, drawn as asked."""
    made = {"screen": "a screen", "text": "0", "kind": "SpinBoxLineEdit", "state": "", "px": 14.32, "pixels": 86,
            "ink": [0.875, 0.875, 0.875, 1.0], "behind": [[GROUND, 86]], "reach": 0.981, "off": 0.39}
    made.update(changed)
    return made


def between(part):
    """The colour that part of the way from the ground to the asked ink."""
    return [g + part * (0.875 - g) for g in contrast.rgb(GROUND)]


class ContrastJudge(unittest.TestCase):
    def test_a_text_that_reaches_its_colour_is_judged_at_the_colour_asked_for(self):
        asked = contrast.ratio(between(1.0), contrast.rgb(GROUND))
        for reach in (contrast.REACH, 0.981, 1.0, 1.02):
            lowest, needed, reached = contrast.judge(row(reach=reach))
            self.assertAlmostEqual(lowest, asked, places=9)
            self.assertEqual((needed, reached), (contrast.NORMAL, 1.0))

    def test_a_text_that_stops_short_is_judged_at_the_colour_it_reaches(self):
        asked = contrast.ratio(between(1.0), contrast.rgb(GROUND))
        lowest, needed, reached = contrast.judge(row(reach=0.836))
        self.assertAlmostEqual(lowest, contrast.ratio(between(0.836), contrast.rgb(GROUND)), places=9)
        self.assertEqual((needed, reached), (contrast.NORMAL, 0.836))
        self.assertLess(lowest, asked)
        self.assertGreater(lowest, needed)

    def test_a_text_drawn_fainter_than_asked_falls_short(self):
        # Asked for at full strength and passing on paper; on screen it gets just over half way.
        self.assertGreater(contrast.ratio(between(1.0), contrast.rgb(GROUND)), contrast.NORMAL)
        lowest, needed, reached = contrast.judge(row(reach=0.516, off=0.21))
        self.assertEqual(reached, 0.516)
        self.assertLess(lowest, needed)

    def test_a_text_that_gets_less_than_half_way_stops_the_check(self):
        # The stage measures how far off the blend a text is on its pixels past half way, and
        # reports -1 when it has none.
        with self.assertRaisesRegex(AssertionError, "not in the colour the application asked for"):
            contrast.judge(row(reach=0.207, off=-1.0))

    def test_a_translucent_ink_is_judged_at_its_own_share_of_the_part_reached(self):
        lowest, needed, reached = contrast.judge(row(ink=[0.875, 0.875, 0.875, 0.8], reach=0.85))
        self.assertAlmostEqual(lowest, contrast.ratio(between(0.8 * 0.85), contrast.rgb(GROUND)), places=9)

    def test_the_worst_colour_behind_the_text_decides(self):
        light = "9a9a9a"
        lowest, needed, reached = contrast.judge(row(behind=[[GROUND, 80], [light, 6]], reach=0.85))
        there = [g + 0.85 * (0.875 - g) for g in contrast.rgb(light)]
        self.assertAlmostEqual(lowest, contrast.ratio(there, contrast.rgb(light)), places=9)
        self.assertLess(lowest, needed)

    def test_large_text_needs_less(self):
        self.assertEqual(contrast.judge(row(px=contrast.LARGE_FROM))[1], contrast.LARGE)
        self.assertEqual(contrast.judge(row(px=contrast.LARGE_FROM - 0.01))[1], contrast.NORMAL)

    def test_a_frame_in_another_colour_stops_the_check(self):
        for wrong in (row(off=contrast.OFF + 0.01), row(off=-1), row(reach=0.85, off=contrast.OFF + 0.01), row(reach=0), row(reach=-0.2)):
            with self.assertRaisesRegex(AssertionError, "not in the colour the application asked for"):
                contrast.judge(wrong)

    def test_a_disabled_text_that_stops_short_stops_the_check(self):
        # It is exempt from the ratio, so nothing else would notice that it is not as asked.
        self.assertEqual(contrast.judge(row(state="disabled"))[2], 1.0)
        with self.assertRaisesRegex(AssertionError, "not in the colour the application asked for"):
            contrast.judge(row(state="disabled", reach=contrast.REACH - 0.001))

    def test_a_text_with_no_pixel_on_screen_stops_the_check(self):
        for gone in (row(pixels=0), row(behind=[])):
            with self.assertRaisesRegex(AssertionError, "no pixel of this text is on screen"):
                contrast.judge(gone)


if __name__ == "__main__":
    unittest.main()
