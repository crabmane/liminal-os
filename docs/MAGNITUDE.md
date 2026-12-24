# Optional Magnitude local inference

Magnitude is an independent Apache-2.0 inference engine. LIMINAL OS is not bundling, installing, downloading models for, or modifying Magnitude. The existing license is unchanged. The integration works through its documented OpenAI-compatible chat API at the fixed IPv4 loopback address `http://127.0.0.1:10100/inference/v1`.

## Setup (Windows, macOS, Linux)

1. Follow the [official project's installation instructions](https://github.com/magnitudedev/magnitude). Use the installer suited to your machine; review its provenance and requirements. Install only if desired.
2. In Magnitude, keep **Network access off**; choose and download a model that fits your storage, GPU and RAM and whose license permits your use. Start Magnitude and copy the exact downloaded model ID from Connections. Do not use a public or third-party endpoint.
3. In LIMINAL OS Electron, open **Command Mode**, pick **Magnitude (this PC)** when creating a crew or agent, and enter the model ID. This is an explicit model selection: agent tasks use the existing active runner, project scopes, budgets, and tool-approval mechanisms. For task tools, select a model supporting tool calls; unsupported behavior is not silently routed to another model. CLI: use `--provider magnitude --model YOUR_EXACT_ID` with the existing agent commands. Remote endpoint options and Relay Tower execution are not supported for this provider.
4. In Godot 2D, enable **Magnitude local chat** for June, Kit or Moss in Crew Permissions, then choose Magnitude in Crew Chat. Preview and approve the message before sending. Built-in chat only; no attachments, custom crew, Workbench or worker handoffs. Permissions default off even on older profiles; the daily request cap defaults to 10.
5. If your local server requires a bearer credential, set `MAGNITUDE_API_KEY` in the environment you use to start the app. Do not save it in a model string, project, chat, shell history or commit. The adapter never reads your cloud API keys for this provider. It makes no request when not selected. The local server is trusted software; verify its settings independently, because a locally bound process could proxy requests.

## What this does and does not prove

No new runtime dependencies, automatic installation, auto-start, hardware/SSD reservations, download manager, inference scheduling, remote access, automatic permission grants, or model fallback. Existing provider budgets and audit/approval boundaries remain. Model usage is recorded using the application's existing metering semantics. The standalone Godot 3D preview has no shared model-runtime UI yet. Raspberry Pi hardware compatibility is not established. Real performance depends on hardware and the downloaded model.

The dedicated Node and Godot tests use a synthetic localhost HTTP responder, with an exact request path, payload and usage accounting, error/permission checks, and fixture credentials kept out of persistence. They prove adapter behavior, not a live Magnitude model, vendor performance claims or physical hardware support.

Official upstream: [Magnitude](https://github.com/magnitudedev/magnitude), [OpenAI-compatible configuration example](https://docs.magnitude.dev/integrations/pi), [installation](https://docs.magnitude.dev/installation/linux).
