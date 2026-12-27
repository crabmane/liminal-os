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
counter was registered. Registration is isolated from other clients' live paints by a short
server grab on this disposable test display, never during a measured interval.

Run as a program with --paint WIDTH HEIGHT WHOLE PART, it opens a window of that size, counts
on it, draws the whole window WHOLE times and its left half PART times as an X client of its
own, and prints what was counted as one JSON line. test_packaged_poolnet_rest.py uses that to
check the count against a drawing it knows.
"""
import ctypes
import ctypes.util
import json
import os
import sys
import time
import threading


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
    x.XGrabServer.argtypes = [ctypes.c_void_p]
    x.XUngrabServer.argtypes = [ctypes.c_void_p]
    pointer, word, number, unsigned = ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_uint
    x.XGetGeometry.argtypes = [pointer, word, ctypes.POINTER(word), ctypes.POINTER(number), ctypes.POINTER(number),
                              ctypes.POINTER(unsigned), ctypes.POINTER(unsigned), ctypes.POINTER(unsigned), ctypes.POINTER(unsigned)]
    x.XTranslateCoordinates.argtypes = [pointer, word, word, number, number, ctypes.POINTER(number), ctypes.POINTER(number), ctypes.POINTER(word)]
    x.XInternAtom.restype = word
    x.XInternAtom.argtypes = [pointer, ctypes.c_char_p, number]
    x.XGetWindowProperty.argtypes = [pointer, word, word, ctypes.c_long, ctypes.c_long, number, word,
                                    ctypes.POINTER(word), ctypes.POINTER(number), ctypes.POINTER(word), ctypes.POINTER(word), ctypes.POINTER(pointer)]
    x.XFree.argtypes = [pointer]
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
        self.window = int(window)
        try:
            first, error = ctypes.c_int(), ctypes.c_int()
            assert damage.XDamageQueryExtension(self.display, ctypes.byref(first), ctypes.byref(error)), "This X server has no DAMAGE extension."
            self.notify = first.value  # XDamageNotify is the extension's first event.
            # The disposable X server processes only our requests while grabbed.
            # Registration itself reports the visible region. An unrelated live
            # paint before read() otherwise joins the same raw rectangle queue.
            # Do not weaken the original exact one-full-window criterion.
            try:
                self.x.XGrabServer(self.display)
                self.x.XSync(self.display, 0)
                self.initial_geometry = self.geometry()
                # 0 is XDamageReportRawRectangles: one report per drawing rectangle.
                assert damage.XDamageCreate(self.display, self.window, 0), "The X server would not report drawing in the window."
                self.initial = self.read()
                self.whole = self.initial == {"rectangles": 1, "windows": 1.0}
            finally:
                self.x.XUngrabServer(self.display)
                self.x.XSync(self.display, 0)
        except BaseException:
            self.close()
            raise

    def geometry(self):
        """Actual drawable bounds in root coordinates, and its advertised PID.

        Only the selected window and its root are queried. This is a test
        identity/geometry check, not authentication or a screenshot.
        """
        word, number, unsigned = ctypes.c_ulong, ctypes.c_int, ctypes.c_uint
        def get(window):
            root, x, y = word(), number(), number()
            width, height, border, depth = unsigned(), unsigned(), unsigned(), unsigned()
            assert self.x.XGetGeometry(self.display, window, root, x, y, width, height, border, depth), "The counter could not read window geometry."
            return root.value, width.value, height.value, border.value
        root, width, height, border = get(self.window)
        _, screen_width, screen_height, _ = get(root)
        x, y, child = number(), number(), word()
        assert self.x.XTranslateCoordinates(self.display, self.window, root, 0, 0, x, y, child), "The window was not on its reported root screen."
        pid = None
        atom = self.x.XInternAtom(self.display, b"_NET_WM_PID", 1)
        if atom:
            kind, form, count, left, data = word(), number(), word(), word(), ctypes.c_void_p()
            status = self.x.XGetWindowProperty(self.display, self.window, atom, 0, 1, 0, 6, kind, form, count, left, data)
            try:
                if status == 0 and kind.value == 6 and form.value == 32 and count.value == 1 and left.value == 0 and data.value:
                    pid = ctypes.cast(data, ctypes.POINTER(word))[0]
            finally:
                if data.value:
                    self.x.XFree(data)
        return {"window": self.window, "root": root, "pid": pid, "x": x.value, "y": y.value,
                "width": width, "height": height, "border": border,
                "screen_width": screen_width, "screen_height": screen_height}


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



def geometry_whole(geometry, window, pid):
    return (type(pid) is int and pid > 0 and geometry["window"] == int(window) and geometry["pid"] == pid and geometry["root"] > 0
            and geometry["width"] > 0 and geometry["height"] > 0 and geometry["screen_width"] > 0 and geometry["screen_height"] > 0
            and geometry["x"] >= 0 and geometry["y"] >= 0
            and geometry["x"] + geometry["width"] <= geometry["screen_width"]
            and geometry["y"] + geometry["height"] <= geometry["screen_height"])


def ready_drawn(window, pid, alive, *, new=Drawn, clock=time.monotonic, sleep=time.sleep):
    """Wait before measurement for a stable whole-visible live window.

    Bounded readiness probes are not readings: no CPU or drawing result is
    retained. Each probe must independently satisfy the strict initial DAMAGE
    visibility check as well as actual drawable/root bounds and PID. The
    final counter remains attached; no retry is allowed once a sample starts.
    """
    deadline = clock() + 5.0
    prior, since, history = None, None, []
    for _ in range(51):
        now = clock()
        if now >= deadline:
            break
        alive()
        probe = new(window)
        keep = False
        try:
            alive()
            now = clock()
            geometry = probe.initial_geometry
            eligible = probe.whole and geometry_whole(geometry, window, pid)
            observed = {"geometry": geometry, "initial": probe.initial, "eligible": eligible}
            if len(history) < 8:
                history.append(observed)
            else:
                history[-1] = observed
            if eligible:
                if prior != geometry:
                    prior, since = geometry, now
                elif now >= since + 0.25 and now < deadline:
                    keep = True
                    return probe, history
            else:
                prior, since = None, None
        finally:
            if not keep:
                probe.close()
        if now < deadline:
            sleep(min(0.1, deadline - now))
    raise AssertionError("The live app's window never became stably and wholly visible before measurement: "
                         + json.dumps(history, sort_keys=True))

def painter_api(x):
    word = ctypes.c_ulong
    x.XDefaultRootWindow.restype = word
    x.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    x.XCreateSimpleWindow.restype = word
    x.XCreateSimpleWindow.argtypes = [ctypes.c_void_p, word, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, word, word]
    x.XMapWindow.argtypes = [ctypes.c_void_p, word]
    x.XCreateGC.restype = ctypes.c_void_p
    x.XCreateGC.argtypes = [ctypes.c_void_p, word, word, ctypes.c_void_p]
    x.XFillRectangle.argtypes = [ctypes.c_void_p, word, ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]


def paint(width, height, whole, part):
    """Open a window, count on it, draw it `whole` times and its left half `part` times, and return what was counted."""
    x, _ = libraries()
    painter_api(x)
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


def exercise_ready():
    """Real X server fixture: old interleaved report, coverage and live paints.

    Use only from an isolated Xvfb test server. The other client deliberately
    paints between legacy registration and read, then paints while the new
    registration is used. No app or performance measurement is involved.
    """
    x, damage = libraries()
    assert x.XInitThreads(), "Could not initialize Xlib threads for the fixture."
    painter_api(x)
    pointer, word, number = ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int
    x.XMoveWindow.argtypes = [pointer, word, number, number]
    x.XDestroyWindow.argtypes = [pointer, word]
    x.XChangeProperty.argtypes = [pointer, word, word, word, number, number, pointer, number]
    display = x.XOpenDisplay(None)
    assert display, "The readiness fixture could not open its disposable display."
    counter = thread = None
    stop, allow_move, errors = threading.Event(), threading.Event(), []
    try:
        root = x.XDefaultRootWindow(display)
        window = x.XCreateSimpleWindow(display, root, 20, 20, 400, 300, 0, 0, 0)
        atom = x.XInternAtom(display, b"_NET_WM_PID", 0)
        value = word(os.getpid())
        x.XChangeProperty(display, window, atom, 6, 32, 0, ctypes.byref(value), 1)
        x.XMapWindow(display, window)
        x.XSync(display, 0)
        context = x.XCreateGC(display, window, 0, None)

        # Keep the original registration/read semantics as a positive
        # regression fixture. The separate painter request must be counted
        # in that initial batch even though the window is wholly visible.
        legacy = Drawn.__new__(Drawn)
        legacy.x, legacy.window = x, int(window)
        legacy.display = x.XOpenDisplay(None)
        assert legacy.display
        try:
            first, error = number(), number()
            assert damage.XDamageQueryExtension(legacy.display, first, error)
            legacy.notify = first.value
            assert damage.XDamageCreate(legacy.display, window, 0)
            x.XSync(legacy.display, 0)
            x.XFillRectangle(display, window, context, 0, 0, 400, 300)
            x.XSync(display, 0)
            interleaved = legacy.read()
            assert interleaved == {"rectangles": 2, "windows": 2.0}, interleaved
        finally:
            legacy.close()

        covered_by = x.XCreateSimpleWindow(display, root, 20, 20, 200, 300, 0, 0, 0)
        x.XMapWindow(display, covered_by)
        x.XSync(display, 0)
        covered = Drawn(window)
        try:
            assert not covered.whole and geometry_whole(covered.initial_geometry, window, os.getpid()), covered.initial
            covered_report = covered.initial
        finally:
            covered.close()
            x.XDestroyWindow(display, covered_by)
            x.XSync(display, 0)

        # A window partly outside its screen is also not whole.
        x.XMoveWindow(display, window, -200, 20)
        x.XSync(display, 0)
        clipped = Drawn(window)
        try:
            assert not clipped.whole and not geometry_whole(clipped.initial_geometry, window, os.getpid()), clipped.initial
            clipped_report = clipped.initial
        finally:
            clipped.close()

        # Leave it clipped initially, then make it whole while the separate
        # client continues to draw. The grab is never held while waiting for
        # the painter to acknowledge a request or while taking samples.
        def drawing():
            other = None
            try:
                other = x.XOpenDisplay(None)
                assert other
                gc = x.XCreateGC(other, window, 0, None)
                moved = False
                while not stop.is_set():
                    if not moved and allow_move.is_set():
                        x.XMoveWindow(other, window, 20, 20)
                        moved = True
                    x.XFillRectangle(other, window, gc, 0, 0, 400, 300)
                    x.XSync(other, 0)
                    stop.wait(0.01)
            except BaseException as exc:
                errors.append(str(exc))
            finally:
                if other:
                    x.XCloseDisplay(other)
        thread = threading.Thread(target=drawing, daemon=True)
        thread.start()
        def alive():
            assert thread.is_alive() and not errors, errors
        def initial_probe(window_id):
            probe = Drawn(window_id)
            # Release the painter's move only *after* the first actual
            # registration of the deliberately clipped window. No scheduler
            # timing assumption, and no wait is made under the server grab.
            allow_move.set()
            return probe
        counter, readiness = ready_drawn(window, os.getpid(), alive, new=initial_probe)
        assert counter.whole and counter.initial == {"rectangles": 1, "windows": 1.0}
        assert any(not item["eligible"] for item in readiness), readiness
        # Observe multiple actual paints after registration, before stop.
        counter.read()
        total = 0.0
        for _ in range(20):
            alive()
            time.sleep(0.02)
            total += counter.read()["windows"]
            if total >= 2.0:
                break
        assert total >= 2.0, total
        return {"legacy": interleaved, "covered": covered_report, "clipped": clipped_report,
                "fixed_initial": counter.initial, "live_windows": total, "ready": readiness}
    finally:
        if counter is not None:
            counter.close()
        stop.set()
        try:
            if thread is not None:
                thread.join(timeout=5)
                assert not thread.is_alive() and not errors, errors
        finally:
            x.XCloseDisplay(display)


if __name__ == "__main__":
    if sys.argv[1:] == ["--exercise-ready"]:
        print(json.dumps(exercise_ready(), sort_keys=True))
        raise SystemExit(0)
    if len(sys.argv) != 6 or sys.argv[1] != "--paint":
        raise SystemExit("Give --paint and four whole numbers: width, height, whole windows to draw, left halves to draw.")
    print(json.dumps(paint(*(int(word) for word in sys.argv[2:])), sort_keys=True))
