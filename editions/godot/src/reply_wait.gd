extends RefCounted
## How long one approved model request may wait for its reply, in seconds.
## The person picks one on the approval screen. The first is what every request had
## before there was a choice; it stays the default and is never written down.
## This is how long this app waits. It is not sent, so it is not part of the approved request.

const SECONDS := [120, 300, 600, 1800]
const DEFAULT := 120
const REFUSED := "The reply time limit must be 2, 5, 10 or 30 minutes. No request was sent."

static func allowed(seconds: Variant) -> bool:
	if not (seconds is int or seconds is float) or not is_finite(float(seconds)): return false
	return floorf(float(seconds)) == float(seconds) and int(seconds) in SECONDS

static func minutes(seconds: int) -> int:
	return int(seconds / 60.0)

static func choice(seconds: int) -> String:
	return "Wait up to %d minutes for the reply" % minutes(seconds)
