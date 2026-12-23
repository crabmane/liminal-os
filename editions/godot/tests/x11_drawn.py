"""Count how often an X11 window is drawn, from outside the program that draws it.

A second X client asks the X server's DAMAGE extension to report every rectangle drawn in one
window, its inner windows included. Each report names the rectangle and the window's size, so
the reports of a stretch of time add up to a number of whole windows drawn. A program that
puts a finished picture on its window once a frame draws the whole window once a frame, and
that number is then its frames. A program that draws nothing sends nothing.

This is what the X server saw drawn. It cannot tell a new picture from the same picture put
up again, and it knows nothing about frames a program made and never showed. The server
reports only the part of a window that is on the screen and not covered, so the count means
whole windows only for a window that is wholly in view; `whole` says whether it was when the
counting began.

Run as a program with --paint WIDTH HEIGHT WHOLE PART, it opens a window of that size, counts
on it, draws the whole window WHOLE times and its left half PART times as an X client of its
own, and prints what was counted as one JSON line. test_packaged_poolnet_rest.py uses that to
check the count against a drawing it knows.
"""
import ctypes
import ctypes.util
import json
import sys


class Rectangle(ctypes.Structure):
    _fields_ = [("x", ctypes.c_short), ("y", ctypes.c_short), ("width", ctypes.c_ushort), ("height", ctypes.c_ushort)]


class Notify(ctypes.Structure):
    # XDamageNotifyEvent.
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int), ("display", ctypes.c_void_p),
                ("drawable", ctypes.c_ulong), ("damage", ctypes.c_ulong), ("level", ctypes.c_int), ("more", ctypes.c_int),
                ("timestamp", ctypes.c_ulong), ("area", Rectangle), ("geometry", Rectangle)]


class Event(ctypes.Union):
    _fields_ = [("type", ctypes.c_int), ("notify", Notify), ("pad", ctypes.c_long * 24)]


def libraries():
    x = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
    damage = ctypes.CDLL(ctypes.util.find_library("Xdamage") or "libXdamage.so.1")
    x.XOpenDisplay.restype = ctypes.c_void_p
    x.XOpenDisplay.argtypes = [ctypes.c_char_p]
    x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
    x.XPending.argtypes = [ctypes.c_void_p]
    x.XNextEvent.argtypes = [ctypes.c_void_p, ctypes.POINTER(Event)]
    x.XCloseDisplay.argtypes = [ctypes.c_void_p]
    damage.XDamageQueryExtension.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
    damage.XDamageCreate.restype = ctypes.c_ulong
    damage.XDamageCreate.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int]
    return x, damage


def whole_windows(reports):
    """How many whole windows the reported rectangles add up to. Each report is (width, height, window width, window height)."""
    total = 0.0
    for width, height, window_width, window_height in reports:
        assert window_width > 0 and window_height > 0, "A report named a window with no size."
        total += (width * height) / (window_width * window_height)
    return total


class Drawn:
    """A second X client that hears of every rectangle drawn in one window. It draws nothing and sends the window nothing."""

    def __init__(self, window):
        self.x, damage = libraries()
        self.display = self.x.XOpenDisplay(None)
        assert self.display, "The drawing counter could not open the display."
        first, error = ctypes.c_int(), ctypes.c_int()
        assert damage.XDamageQueryExtension(self.display, ctypes.byref(first), ctypes.byref(error)), "This X server has no DAMAGE extension."
        self.notify = first.value  # XDamageNotify is the extension's first event.
        # 0 is XDamageReportRawRectangles: one report for each rectangle as it is drawn, none merged, nothing to answer.
        assert damage.XDamageCreate(self.display, int(window), 0), "The X server would not report drawing in the window."
        # The server answers the request itself with one report of the part of the window that is in view.
        self.whole = self.read() == {"rectangles": 1, "windows": 1.0}

    def read(self):
        """What was drawn since the last read: how many rectangles, and how many whole windows they add up to."""
        self.x.XSync(self.display, 0)
        reports = []
        event = Event()
        while self.x.XPending(self.display) > 0:
            self.x.XNextEvent(self.display, ctypes.byref(event))
            if event.type == self.notify:
                area, window = event.notify.area, event.notify.geometry
                reports.append((area.width, area.height, window.width, window.height))
        return {"rectangles": len(reports), "windows": whole_windows(reports)}

    def close(self):
        if self.display:
            self.x.XCloseDisplay(self.display)
            self.display = None


def paint(width, height, whole, part):
    """Open a window, count on it, draw it `whole` times and its left half `part` times, and return what was counted."""
    x, _ = libraries()
    word = ctypes.c_ulong
    x.XDefaultRootWindow.restype = word
    x.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    x.XCreateSimpleWindow.restype = word
    x.XCreateSimpleWindow.argtypes = [ctypes.c_void_p, word, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, word, word]
    x.XMapWindow.argtypes = [ctypes.c_void_p, word]
    x.XCreateGC.restype = ctypes.c_void_p
    x.XCreateGC.argtypes = [ctypes.c_void_p, word, word, ctypes.c_void_p]
    x.XFillRectangle.argtypes = [ctypes.c_void_p, word, ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
    display = x.XOpenDisplay(None)
    assert display, "The painter could not open the display."
    window = x.XCreateSimpleWindow(display, x.XDefaultRootWindow(display), 0, 0, width, height, 0, 0, 0)
    x.XMapWindow(display, window)
    x.XSync(display, 0)
    counter = Drawn(window)
    context = x.XCreateGC(display, window, 0, None)
    # Each drawing is sent by itself. Xlib would otherwise put drawings that follow one another into one request,
    # and the server would report that request as one rectangle.
    for _ in range(whole):
        x.XFillRectangle(display, window, context, 0, 0, width, height)
        x.XSync(display, 0)
    for _ in range(part):
        x.XFillRectangle(display, window, context, 0, 0, width // 2, height)
        x.XSync(display, 0)
    after = counter.read()
    still = counter.read()
    counter.close()
    x.XCloseDisplay(display)
    return {"whole": counter.whole, "after": after, "still": still}


if __name__ == "__main__":
    if len(sys.argv) != 6 or sys.argv[1] != "--paint":
        raise SystemExit("Give --paint and four whole numbers: width, height, whole windows to draw, left halves to draw.")
    print(json.dumps(paint(*(int(word) for word in sys.argv[2:])), sort_keys=True))
