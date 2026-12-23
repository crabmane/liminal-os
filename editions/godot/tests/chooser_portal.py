"""Stands in for the part of a Linux desktop that opens file choosers for applications.

On Linux an application does not open the desktop's file chooser itself: it asks the desktop's
portal over the message bus (org.freedesktop.portal.FileChooser), and the portal shows the
chooser and answers with what the person chose, or that they cancelled. This answers on a private
bus in the portal's place, keeps what was asked, and answers when it is told to. It shows nothing.

The application asks the portal's version only once and waits a quarter of a second for it, so
the portal listens on a thread of its own for as long as it is open.
"""
import re
import threading
import time

from screen_reader_bus import Desktop

PORTAL = "org.freedesktop.portal.Desktop"
CHOOSER = "org.freedesktop.portal.FileChooser"
ERROR = "org.freedesktop.DBus.Error."


def extensions(filters):
    """The file endings a list of filters lets through: "*.[tT][xX][tT]" is txt.

    Godot adds a last filter of its own, "All Files", behind the ones an application names. It is
    left out here, so choosing it is still open to a person, and refusing the file is up to the app.
    """
    found = []
    if len(filters) > 1 and [list(pattern) for pattern in filters[-1][1]] == [[0, "*"]]:
        filters = filters[:-1]
    for _name, patterns in filters:
        for kind, pattern in patterns:
            plain = re.sub(r"\[(.)(.)\]", lambda pair: pair[1] if pair[1] == pair[2].lower() else pair[0], pattern)
            assert kind == 0 and re.fullmatch(r"\*\.[a-z]+", plain), f"not a plain file ending: {kind} {pattern}"
            found.append(plain[2:])
    return found


class Portal(Desktop):
    names = (PORTAL,)

    def __init__(self):
        self.lock = threading.Lock()
        self.open = self.failed = None  # The request that has no answer yet; what ended the listening.
        self.asked = []
        super().__init__()
        self.over = threading.Event()
        self.thread = threading.Thread(target=self.serve, daemon=True)
        self.thread.start()

    def serve(self):
        try:
            while not self.over.is_set():
                self.listen(.05)
        except Exception as wrong:  # Told by whoever waits for the portal next.
            self.failed = wrong

    def close(self):
        self.over.set()
        self.thread.join(timeout=10)
        self.link.close()
        assert self.failed is None, f"the portal stopped: {self.failed!r}"

    def send(self, *message):
        with self.lock:
            return super().send(*message)

    def answer(self, kind, head, values):
        if kind != 1:
            return
        what, back = (head.get(2), head.get(3)), [(5, ("u", head["serial"])), (6, ("s", head[7]))]
        if what[1] == "Get" and values == [CHOOSER, "version"]:
            self.send(2, back, "v", [("u", 4)])
        elif what == (CHOOSER, "OpenFile"):
            window, title, options = values
            options = {name: value for name, value in options}
            path = "/org/freedesktop/portal/desktop/request/" + head[7].replace(".", "_").removeprefix(":") + "/" + options["handle_token"]
            self.asked.append({"window": window, "title": title, "one": not options.get("multiple"), "file": not options.get("directory"),
                               "endings": [] if options.get("directory") else extensions(options.get("filters", [])), "path": path, "to": head[7]})
            self.send(2, back, "o", [path])
            self.open = self.asked[-1]
        else:
            self.send(3, [*back, (4, ("s", ERROR + "UnknownMethod"))], "s", ["This portal opens file choosers only."])

    def request(self, wait):
        """What the application asks to have chosen now, or None when it asked for nothing in time."""
        until = time.monotonic() + wait
        while self.open is None and self.failed is None and time.monotonic() < until:
            time.sleep(.05)
        assert self.failed is None, f"the portal stopped: {self.failed!r}"
        return self.open

    def respond(self, file=None):
        """End the open request: with a file, as a person who chose it, or with none, as one who cancelled."""
        asked, self.open = self.open, None
        assert asked, "no chooser is open"
        self.send(4, [(1, ("o", asked["path"])), (2, ("s", "org.freedesktop.portal.Request")), (3, ("s", "Response")), (6, ("s", asked["to"]))],
                  "ua{sv}", [1, []] if file is None else [0, [("uris", ("as", [file.as_uri()]))]])
