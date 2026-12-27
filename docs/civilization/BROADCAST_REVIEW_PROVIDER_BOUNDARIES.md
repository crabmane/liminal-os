# The Broadcaster — provider data-use boundaries

Reviewed the current official provider policies on 2026-12-25. This is a conservative engineering decision, not legal advice, approval by a provider, or certification that the application as a whole complies with provider terms. No account was accessed, no provider data was fetched, and no external content was published for this review.

## Implemented and available in source

- **Twitch:** The Broadcaster's existing separately approved local sample review, which prepares bounded literal questions/repeated suggestions and a reviewable untrusted draft without model execution. Its source/implementation limits are in [TWITCH_BROADCASTER_REVIEW.md](TWITCH_BROADCASTER_REVIEW.md). This is not a general permission to send Twitch chat to an AI service, publish it or make audience claims.
- **YouTube and Kick:** Existing provider-specific raw literal manual read/drain and local message search over the current retained 50 messages. The owner can inspect wording directly, without automatic classification, aggregation, derived analytics, retention beyond the existing session display, or exporting data. Search is a presentation filter, not a report, and provider streams remain separate. See [BROADCAST_DISTRICT.md](BROADCAST_DISTRICT.md). Existing source tests use synthetic provider transport; real account, policy/registration approval and native graphical testing are unverified.

## YouTube: derived review deferred

Official [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies), section III.E:

- III.E.4.8 restricts replacing API data with independently calculated information and prohibits creating new or derived data/metrics from API data. This is broader than numerical audience analytics.
- III.E.2 restricts aggregation by recognized content-owner scope and prohibits combining data from different owners. Owner consent to read one chat does not itself authorize cross-provider or derived processing.
- III.E.3.2–3 restrict access to the authorizing user or expressly approved agents and require the declared privacy-policy purpose and user consent.

An automatic extractive report that groups questions, infers suggestion categories, calculates repeated wording counts or prepares an AI draft would add processing beyond the existing literal display. Because the official policy explicitly restricts derived data, do not implement or enable these features for YouTube API chat without applicable written provider permission or a verified contractual exception and a fresh privacy/data-use review. Even then, obtain separate owner consent for that precise purpose. A local-only implementation or a lack of AI calls does not by itself resolve the restriction.

## Kick: derived review deferred pending explicit clearance

Official [Kick Developer Agreement](https://dev.kick.com/terms-of-service), section 5 and API Schedule:

- §§5.1–5.2 covers both API data and derived insights. It describes permitted end-user-benefit purposes; limited other purposes granted by a user require prior written Kick permission. Sharing, commercial distribution/monetization and affiliate/third-party disclosure have separate written-permission constraints. Retain personal/sensitive data only as needed and honor removal/revocation.
- API Schedule B provides separate approval routes for marketing and research uses. A local channel-owner utility must not be turned into trend research, marketing analytics or an external model pipeline by default.
- API Schedule C requires following end-user controls, deletion/revocation and limits copying/cache/redistribution. A time-limited cache rule is not blanket authorization for a new derivative purpose.
- API Schedule D.2 acknowledges streamer feedback and answering questions as chat use cases, but also requires minimal chat-log retention and honoring all end-user requests to block, discontinue, delete or opt out of retention.

The feedback use-case language is encouraging but does not explicitly settle the proposed automated grouped question/suggestion report or additional review sample retention. This repository has not established the provider's permission for that specific processing, a verified individual viewer retention opt-out/deletion process or an approved privacy-policy change. Do not add a duplicate retained dataset, derived report or external model draft on that basis alone. Keep the existing separate raw literal manual display/search. Revisit after explicit provider clarification/authorization where needed and documented privacy/opt-out/retention controls. Do not claim the policy categorically prohibits all local review; the blocker is unresolved permission/compliance for this specific expanded feature.

## Release gate

The absence of derived YouTube/Kick review is deliberate, not an unfinished hidden stub. The Twitch-only extractive review remains distinct. Do not introduce cross-provider aggregation, summaries, audience inference, retention, export, model invocation, or publishing under a generic Broadcast approval. Separate future authorizations must identify the actual provider, data, purpose, scope, handling/retention and recipients, and include applicable provider terms. Existing authorized raw display itself still requires valid registration, account permissions and provider compliance when exercised live.
