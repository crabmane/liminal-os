# Build prompt for LIMINAL OS OLED mode

Implement an optional OLED mode in the main LIMINAL OS desktop app. Start with the existing Comfort and display panel, validated display profile and Palm Court controller. Preserve the user's worlds, lighting, motion settings, low-power mode, sound, running tasks and approvals.

- Offer Off (default) and 1, 3 or 5 minutes until black. Save the choice locally. Keep the Palm Court interval separate and restore its behavior when OLED mode is off.
- While enabled, use black backgrounds for static panels and reduce bright fixed highlights. After 30 seconds without input, dim the app. At the chosen deadline cover the entire content area in solid black. Leave no clock, logo, animation or persistent prompt. Include a preview and keyboard-accessible instructions.
- Count only input inside the app. Protect a visible idle window even when another app has focus. Keep pending approvals accessible and wake immediately on an approval request. Consume the first wake gesture on black and return focus safely. Dimming alone must never eat input.
- With the Infinite City open, suspend view updates and movement behind the cover. Use the city’s existing opt-in controller input, not a new global reader; the first controller gesture only wakes and remains consumed until neutral. Never process controller actions behind the modal.
- Use the existing clock and native dialog. Avoid new polling loops, desktop-wide hooks, hardware commands and stored activity logs. Keep the feature reversible and explain that it can reduce static exposure but cannot guarantee against burn-in.
- Verify old and invalid profiles, persistence, both idle thresholds, cancellation, reduced motion, focus, shortcuts, pointer input, approvals and unchanged Palm Court behavior. Run the project checks and exercise the actual Electron window. Distinguish software tests from physical display testing.
