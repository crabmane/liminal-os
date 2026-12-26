# Broadcast District: first-time setup (Electron)

This guide covers the **current Electron source candidate**, not a published
stable release. The provider registration, real account authorization, physical
native dialogs/browser and OBS interoperability have not yet been verified live.
Godot editions do not have this equivalent integration. Start with a disposable
local test profile and a channel you own or have explicit permission to access.
Do not use it on a live stream until your own setup and provider obligations
are verified.

From LIMINAL OS open **Station desktop → Broadcast District** (or **Nexus →
Broadcast District** on the colony map). Simply opening it connects nothing.
Choose a provider; Twitch is the default view, not a default connection.

**Never send passwords, client secrets, OAuth tokens, authorization codes,
configuration files or private local URLs in chat, screenshots, GitHub issues,
or to an AI agent.** Keep registration files in private local storage outside
the repository, shared/synced folders and application profile.

## 1. Twitch (recommended first test)

**What you need:**
- Your own registered Twitch **Public** application and its public Client ID.
  Enable two-factor authentication and follow Twitch's [registration
  instructions](https://dev.twitch.tv/docs/authentication/register-app/) and
  [device authorization guide](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#device-code-grant-flow).
  This app uses a public-client device grant, not an application secret.
- The numeric broadcaster user ID (the channel) and numeric read-as user ID
  (the account that will authorize). They can be the same when reading your
  own channel. Use known authorized IDs, not usernames; the official [Users
  API](https://dev.twitch.tv/docs/api/reference/users#get-users) describes how to obtain
  IDs. LIMINAL OS does not look these up for you.
- Authorization for the read-as account, which must be allowed to join that
  chat. The exact requested scope is user:read:chat according to the official
  [Channel Chat Message EventSub](https://dev.twitch.tv/docs/eventsub/reference/chat#channel-chat-message)
  reference. No send/moderation permission is requested.

**In LIMINAL OS:**
1. Choose **Twitch**. Enter the three public identifiers, check the read-only authorization box, then press **Request Twitch device
   authorization** and review the native confirmation.
2. The panel displays a temporary user code. Open
   [Twitch activation](https://www.twitch.tv/activate) yourself in a trusted
   browser, sign in to the intended read-as account and enter only that code
   there. Check the registered application and requested permission before
   authorizing. Cancel any unexpected request.
3. Return to LIMINAL OS and press **Check authorization** when ready. Wait for
   **Receiving Twitch chat**; if necessary use **Refresh connection status**.
   The backend enforces provider intervals and validates the intended account.
4. Press **Read buffered Twitch messages** to display received messages.
   **Stop Twitch session** disconnects this local reader.

Optional, separately approved Twitch-only features: select the exact cosmetic
commands (!lights, !weather, !dance), press **Enable local cosmetic review**, manually
read messages, choose **Review viewer proposals**, then explicitly approve or
reject each proposal. Effects are local, temporary and not verified events or
automatic world/stream/agent actions. After approving one, optionally click
**Show approved effect on mall map**; it displays only a fixed temporary local
cosmetic after the next verified observation, not a public or real event.
**Reset local preview** and **Stop local review** clear the display. To review viewer wording, choose **Enable local
sample review**, manually drain new messages, **Refresh local sample**, select
individual rows and **Prepare selected local review**. It is a bounded
extractive selection, not an AI summary or audience metric; the draft is not
sent to a model. Stop or clear the sample when finished. See the
[cosmetic review](../multiverse/CURTAIN_COMMUNITY_REVIEW.md) and
[Broadcaster sample guide](TWITCH_BROADCASTER_REVIEW.md).

Optional private delivery proof: after selecting the recent manually drained
sample rows, press **Review private local delivery**. Read the exact native
confirmation; Cancel sends nothing. Approval alone starts no listener. If the
pane is still open and the approval is current, press **Deliver approved
private snapshot** separately. This one-time local in-process receiver verifies
the selected literal bytes and returns delivery status only; it does not
publish chat, provide an OBS feed, expose a URL, or send to an AI. A new drain,
Stop or leaving the pane invalidates the selection or mounted dispatch. The
source is tested with synthetic receipts and disposable local HTTP only; actual
Twitch account and native graphical verification remain open. See the
[private snapshot boundaries](TWITCH_PRIVATE_SNAPSHOT.md).

## 2. YouTube Live (separate viewer)

**What you need:** In your own Google Cloud project, enable YouTube Data API v3,
configure Google Auth consent (test users/verification where required), and
create an OAuth client of type **Desktop app**, not Web application. Follow the
official [YouTube API authorization guide](https://developers.google.com/youtube/data/guides/authentication)
and [desktop OAuth guide](https://developers.google.com/identity/protocols/oauth2/native-app).
Download its Desktop OAuth JSON to a private local regular file. The current
strict parser requires a supported installed-client JSON with one loopback
redirect entry; it refuses incompatible files rather than bypassing checks.
You also need the exact live chat ID, not a video URL or channel ID. Google's
[live chat documentation](https://developers.google.com/youtube/data/reference/rest/v3/liveChatMessages/list)
identifies it as liveBroadcast.snippet.liveChatId or
video.liveStreamingDetails.activeLiveChatId. Obtain the ID through your already
authorized channel/API workflow; this app does not resolve video URLs.

1. Select **YouTube**. Enter the live chat ID and check the read-only box.
2. Press **Choose Desktop configuration and request authorization**. Approve
   the native prompt only if correct, then select your local JSON in the native
   chooser. Do not paste the configuration contents or its secret.
3. Press **Open official Google authorization** when ready. Sign in and review
   consent in the opened system browser. The requested scope is
   the read-only YouTube OAuth scope (youtube.readonly), which is broader
   account-level read authority than one chat; LIMINAL OS restricts its reader
   to the selected chat. Do not proceed if that scope is unacceptable.
4. Return and press **Refresh YouTube status**. When ready, press **Poll YouTube
   live chat**, then **Read buffered YouTube messages**. Continue manually and
   honor provider intervals and quota; no automatic polling or token refresh.
5. **Stop YouTube session** when done.

See [YouTube UI](YOUTUBE_BROADCAST_UI.md) and [desktop configuration and
security](../curtain/YOUTUBE_DESKTOP_SESSION.md). Google API quota,
verification and account eligibility are owner responsibilities, not proof of
a valid local connection.

**Twitch + YouTube** explicitly opens both as independent columns, each with
its own registration, authorization and stop. Switching workspace modes clears
the prior panels and requests cleanup; it does not migrate a connection or
merge messages. Kick is exclusive and cannot run alongside these providers.

## 3. Kick (advanced; requires independent HTTPS forwarding)

Kick is not a ready-made public relay. Register your own app following the
official [Kick App Setup](https://github.com/KickEngineering/KickDevDocs/blob/main/getting-started/kick-apps-setup.md)
(2FA, Developer settings and application registration) and
[developer terms](https://dev.kick.com/terms-of-service). Your registered app
must be authorized for the broadcaster and webhook. This implementation uses
the official [app client-credentials flow](https://docs.kick.com/getting-started/generating-tokens-oauth2-flow),
not a user OAuth grant. The [official API specification](https://api.kick.com/swagger/doc.yaml)
allows an app access token for event subscriptions; events:subscribe applies to
the separate user-token alternative, which this app does not use. It requests
one chat.message.sent webhook subscription and narrowly authorized cleanup,
not chat writing.

- Privately obtain your registered client ID, secret and exact registered app
  ID. Use the application-specific JSON example in the
  [Kick desktop setup guide](../multiverse/KICK_DESKTOP_SESSION.md). It is not
  a Kick-exported credential format. If the exact app ID cannot be established
  from authorized provider records, stop; don't guess or substitute it.
- Obtain the public numeric broadcaster ID and exact channel slug from your
  authorized information (see [Kick Channels API](https://github.com/KickEngineering/KickDevDocs/blob/main/apis/channels.md)).
  Choose a simple local route label, for example my-test-chat, not a URL.
- Have a separately configured and approved public HTTPS webhook forwarding
  arrangement for your registered app. LIMINAL OS does not create that
  infrastructure, expose your computer to the Internet, deploy a tunnel, or
  verify reachability. Obtain a separate security review before exposing any
  route. Do not open router ports or weaken local security controls for this
  guide.

1. Stop Twitch and YouTube first and confirm cleanup. Choose **Kick**; enter
   broadcaster ID, slug and route label, then check its prepare consent box.
2. Press **Prepare Kick relay**, review the native prompt and select your
   private registered-app JSON. This stage may obtain the app token and public
   verification key and bind an **inactive IPv4 loopback** listener. It does
   not yet subscribe remotely.
3. Press **Confirm forwarding and subscribe** only to inspect the exact local
   destination in the second native prompt. If your separate authorized
   HTTPS forwarding configuration is not already set to that exact address,
   choose Cancel. Do not affirm forwarding or remote cleanup permission until
   both are understood and true; a changed local port requires fresh review.
4. After explicit confirmation, the app checks the precise subscription.
   **Awaiting delivery** is not receipt or proof of reachability. Press
   **Read buffered Kick messages** to check for actual verified signed
   deliveries. Stop using it if status or verification is uncertain.
5. **Stop Kick session** disables intake and requests the exact previously
   authorized subscription cleanup. If **cleanup pending** or **cleanup
   blocked** is reported, do not start another provider; refresh status or
   obtain independent operator review of the exact registered app. Never
   delete guessed or unrelated subscriptions.

Full limitations: [Kick desktop session](../multiverse/KICK_DESKTOP_SESSION.md),
[local relay boundary](../multiverse/KICK_LOCAL_HTTP_RELAY.md). No live public
forwarding or provider registration is demonstrated by the source tests.

## 4. Optional OBS status display

Keep OBS on the same local computer. In the Broadcast District's **Local
OBS Browser Source** section, select the provider reader statuses you want.
Press **Start local OBS overlay**, review the separate native consent, then
**Copy local OBS URL** and review that second consent. Open OBS yourself,
add a **Browser** source in a private test scene and paste the temporary
localhost URL in its URL field with Local file unchecked ([OBS Browser Source
guide](https://obsproject.com/kb/browser-source)).

This shows only the chosen local reader connection states (unknown is
possible), not broadcast health, viewer count, chat or a mall-map capture.
It does not start recording/streaming, open OBS automatically or grant
permission to publish. Keep the URL private: clipboard syncing/history and
OBS scene files may retain it. **Stop local OBS overlay** invalidates it;
remove the Browser Source before broadcasting if it is not intended for your
output. See [OBS session guide](OBS_DESKTOP_SESSION.md).

## Safe use and troubleshooting

Each provider displays at most 50 retained literal messages with receipt
times. Search filters that local view only. Counts are not audience metrics;
gaps, timeouts, expiry and cleanup failures are not success. Text may itself
contain personal information. Do not relay it to an external model, publish it,
or keep extra logs. Derived YouTube/Kick reviews are deliberately deferred
under the current data-use policies and unresolved authorization/retention
requirements; see the [provider review boundaries](BROADCAST_REVIEW_PROVIDER_BOUNDARIES.md).
Raw display is not a legal compliance certification.

If a button is disabled, check identity inputs, consent, exact reported
session, provider interval and cleanup status; a status refresh does not
automatically adopt a session. A Manage reported session action is an
explicit, exact-session management decision. Leave approvals unconfirmed if
in doubt. Stop locally and clear retained text before switching worlds,
leaving the panel or using another provider. Local stop does not necessarily
revoke an external account grant; check the provider's own connected-app
settings if you intend to revoke it.

Official provider references were reviewed 25 December 2026. Current terms,
configuration requirements and registration can change. Source test evidence
is documented in [Broadcast District](BROADCAST_DISTRICT.md) and the linked
provider guides; there is no verified real credential, live account, native
package GUI, public relay, OBS stream or provider compliance approval in this
guide.
