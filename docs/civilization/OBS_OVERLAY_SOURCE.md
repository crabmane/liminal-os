# Local OBS Browser Source (standalone engineering slice)

This opt-in source is not yet wired into the Electron Broadcast District, the provider managers or OBS. No OBS application, actual video stream, account, publication or external provider was accessed or tested. The official [OBS Browser Source guide](https://obsproject.com/kb/Browser-Source) confirms that Browser Source accepts a URL (Local file off), provides reload controls and browser page permissions on Windows, macOS and official Linux packages. An eventual native UI must request separate informed owner consent before starting and before showing the URL; configure minimum OBS page permissions and review the output before broadcasting. Remove/disable the OBS source when finished. Nothing here creates an OBS scene, opens a browser or publishes a stream.

## Trusted runtime API

`createObsOverlay({enabled:false}, {scope})` is disabled and opens no socket by default. To activate, construct with the explicit boolean opt-in and a trusted current-scope callback returning the existing exact `{organizationId,worldId,instance,owner}` shape; call `start({approved:true,providers:['twitch','youtube']})` after separate owner approval. Selection is 1–3 unique names from twitch/youtube/kick. The awaitable result contains only a random per-instance local capability URL. Treat that URL as a secret: do not log, persist, paste publicly or expose in general renderer/state APIs. Local processes that know the URL can read the intentionally selected projection, so loopback is not authentication against another local process. No cookies, credentials, provider tokens, channel names, user IDs, chat content, private tasks, projects, agents, arbitrary display text, aggregation or external links are exposed.

Trusted runtime can explicitly supply a fresh snapshot using exactly:

```js
overlay.update({
  version: 'liminal-obs-overlay/1',
  providers: {twitch: 'live', youtube: 'unknown'}
});
```

The approved provider keys must match exactly; each value is `live`, `unknown`, or `disconnected`. `live` means the trusted runtime asserts its local reader is connected, not that a channel is broadcasting; the overlay displays “Connected”. A future adapter must map actual independent manager states and send unknown if not established, never guess or infer real broadcast/viewer counts. Until a fresh snapshot arrives, selected rows are unknown; stale snapshots expire after 15 seconds. Invalid updates fail closed and remove the previous snapshot. No cross-provider calculations or combined export. The fixed title and labels cannot contain owner-defined or upstream text.

The HTML starts empty, is script/style hash-pinned with restrictive CSP, and refreshes only the same local capability endpoint every 5 seconds, stripping displayed status on each poll/failure. The browser reads at most 256 streaming UTF-8 bytes and stops polling, clears the display and aborts in-flight work on pagehide, unavailable/invalid response or timeout. It cannot repaint late results; manually reload the source after reviewing authorization. The JSON is bounded and versioned; no external dependencies. The endpoint is HTTP IPv4 loopback only, ephemeral port, exact path and Host, strict bodyless GET and bounded headers, local peer, one request per socket, bounded 8 connections and 32 valid-path requests per 10 seconds. Reject foreign origins/referrers, cookies/authorization, proxy and upgrade/framing inputs. No CORS; no-store/no-referrer response headers. A session stops after an hour or explicit clear/stop, disarms on scope mismatch, wipes transient snapshot/path, and never reuses the capability. The caller must stop/clear on owner/world/window shutdown and instantiate a fresh service only after verified closure; terminal status reports pending vs sticky cleanup failure. Browser/OBS may retain a previously captured frame or URL configuration; deleting source and confirming actual scene output remains the user's responsibility.

## Verification

`node --test test/obs-overlay.test.js` exercises actual privileged module with synthetic listeners and scope, including delayed native closure/stop-before-bind and sticky cleanup deadlines. Optional `node --test test/obs-overlay-native.smoke.js` binds real IPv4 localhost only, verifies exact HTML/CSP/JSON and hostile request refusal, freshness, scope change and actual listener closure. Neither test invokes OBS or provider traffic.
