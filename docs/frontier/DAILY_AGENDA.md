# Calendar · saved daily agenda

Open the existing local Calendar from the Station desktop application
launcher or Finder. Choose a local date and press **Read daily agenda**. This
is a read-time view of the saved calendar, not a reminder or alarm. It shows
only appointments overlapping that one civil day, clipped to the day bounds,
with continuation markers for overnight records, a count of saved appointments,
minutes covered by at least one, minutes with at least two simultaneous
appointments, and unbooked intervals. Adjacent intervals join without a gap;
triple overlaps do not inflate overlap duration. Unbooked does not mean the
user or employee is available, attending, or working. Employee associations
are shown only as an inert local link, not an identity or schedule.

UTC instants in the existing calendar are authoritative. The shared native and
renderer calculation determines the selected day in the actual system time
zone at the calendar's minute precision, never accepts a renderer-provided
time zone, and reads the first through last contiguous minute of that civil
calendar date (a bounded 76-hour UTC search). It handles 23/25-hour DST days,
30-minute shifts, midnight shifts, and ordinary 24-hour days; a fully skipped
civil date, discontinuous repeated date, non-minute offset or invalid date
fails closed. The year range is 2000–2100. Repeated clock times display a zone
label; actual UTC instants determine overlap. A timezone change during review
is refused rather than mixed. No alarm, background timer or dispatch exists.

The new read action cannot initialize a runtime; it requires the already-open
selected-world Harness, native main-frame scope and unique physical read-scope
check before and after. One read transaction uses the existing bounded
100-appointment, 100,000-byte calendar decoder with an additional strict
ambiguous/duplicate JSON rejection for this read, retaining prior editor
semantics. Stored title text is projected only for intersecting events; no
employee identity, credential, event handling or unrelated day title is
returned. Unsupported display text is refused. The renderer independently
recalculates coverage and compares the appointment projection and revision to
its explicitly loaded saved calendar, refusing changed/malformed results.
Calendar save/remove/reload, changing the date, route reopen/exit, accepted
world and Stop/Resume updates clear the old result and invalidate pending
reads. The calendar editor's unsaved draft is not part of the agenda and is
preserved on same-route reopen. The feature never changes the calendar, starts
an agent or executes an appointment.

This verifies only NF-063-1, a bounded daily planning operation. Scheduled or
OS reminders, alarm delivery/recovery, external calendars, broader migration,
platform accessibility and native package verification remain open.

## Frozen source validation

Exact source `73f643d40056a33a7bc52f0c1c945abf792e3a3f` (tree
`5ff6c27f7aa33c219980a734e7ca8c3c291e7706`): 12/12 focused Calendar
regressions passed; independent exact-source approval included 23 timezone
cases and 500 interval oracles, plus a real mid-read timezone-change rollback
with unchanged stored bytes. Full source suite: 1,494 total, 1,448 passed,
27 opt-in skips, 19 unchanged restricted-host Discord AF_UNIX `listen EPERM`
failures. Offline CORE exited 0. This is NF-063-1 only; no timer, reminder
delivery, native packaging, measured performance or release validation.
