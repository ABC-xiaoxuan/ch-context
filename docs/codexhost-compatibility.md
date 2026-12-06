# CodexHost compatibility

The native marketplace package follows the [official Host extension guide](https://github.com/BytePioneer-AI/codex-host/blob/main/.agents/skills/codexhost-add-desktop-extension/SKILL.md). Its contract is `manifestVersion: 2` with a **Web-only** `web` entry targeting CodexHost **0.37.0** with graceful degradation back to **0.25.0**; no Desktop execution is claimed.

## Native entry

- `manifest.json` declares `web/index.mjs`, `web/style.css`, declarative `settingsSchema`, bilingual metadata, author, categories and raster assets.
- Standard ESM exports `activate(api)` and registers the main panel, settings page, native right-sidebar tab (when supported) and in-conversation dock/overlay through public `WebExtensionApi` contributions.
- React is bundled into the native entry and renders only owned nodes inside owned Shadow DOM roots wrapped in an ErrorBoundary. CSS selectors are shadow-scoped and chain `--dsw-*` and `--cx-page-*` Host variables; dark theme state is mirrored from `body[data-ds-dark-theme]` and `[data-cx-color-scheme]` onto the owned host.
- The entry uses `api.assets.url`, `api.storage`, `api.signal`, `api.track`, `api.dom.mount`, `api.panels.register`, `api.settings.registerPage`, and optionally `api.rightSidebar`, `api.threads`, `api.harnesses`, `api.session` and `api.navigate` when provided by the Host. It does not access Host-private React/Cordis state or credential files.
- No `desktop`, `page`, `widget` or `backend` is declared. Targets therefore infer to `web` only. Native import/list verification confirms `backendState: none`.
- On CodexHost 0.37+, `api.rightSidebar.registerTab()` adds a pinned native right-sidebar tab (`pinInStrip: true`, `showInGuide: true`) with live occupancy titles, `api.threads.watchTree()` supplies the local thread tree, delegations and cross-Harness handoffs, and `api.harnesses.describe()` supplies authoritative Harness display names and icons. On CodexHost 0.29+, `api.session` and `api.dom.mount('composer-dock')` place a native-styled **Context / 上下文** trigger beside the composer context meter (defaulting to toggling the right-sidebar tab on 0.37+ or opening a full/drawer overlay on 0.29–0.36). On earlier Hosts (0.25–0.28), the extension degrades gracefully to a compact floating trigger inside `api.dom.mount('conversation')`.
- Every render/activation owns and releases its React root, shadow host, stylesheet link, observers, listeners and subscriptions. Disabling the extension removes its navigation, right-sidebar tab and UI.

## Shared data contract

- All data reads use existing authenticated, same-origin browser-relative URLs, retaining proxy path prefixes.
- Usage: POST `api/ch/v1/rpc` with `codexhost/thread/usage/inspect` (passing `refresh: "exact"` on manual refresh with automatic fallback for older Hosts); GET `api/ch/v1/events` supplies cursor-resumed invalidations via a single ref-counted, cross-tab coordinated stream (Web Locks + `BroadcastChannel`). Account credits, fallback plan windows, prepaid balances and `apiOutputTokensPerSecond` are preserved honestly without inventing zeros.
- Host-wide statistics: POST `api/ch/v1/rpc` with `codexhost/usage/statistics/get` powers an optional, clearly scoped Host Machine Usage panel in Overview; older Hosts without this RPC degrade silently.
- Multi-Harness Group Chats (CodexHost 0.34+ / 0.37+): read-only POST `api/codexhost/groups/{list,get,memory/read}` (falling back to `api/ch/v1/rpc` and degrading silently to unsupported on older Hosts) plus `groupRoomsV1=1` on the shared `api/ch/v1/events` stream for live `groups-changed` invalidation. Detects `[data-group-chat-page]` read-only to present a Group Inspector inside the native right sidebar with member context matrices, delivery/roster/memory sync cursors, shared room memory, public timeline, in-place member drill-down and `<codexhost_group>` delivery envelope recognition. Remote group rooms remain read-only and mark remote members clearly without querying local Host RPC.
- Conversation picker: POST `api/session/list`, following opaque cursors and preserving `harnessIdentity.name`, `codexhostHandoff`, `roleSnapshot`, `codexhostImportSource`, `running` and `blank` projections.
- History & full tool output: obtain `asOfSeq` from `api/session/projections`, read `api/session/page`, and load Host-truncated tool outputs on demand via `api/session/toolOutput` (capped at 512,000 characters). Older reads preserve upper watermark and exclusive `beforeSeq`; cumulative `Append older` merges up to 600 records.
- Accepted-snapshot sequence drives latest-history refresh, independently of wall-clock precision. Refresh/Retry preserves an older cut; only Latest or changing conversations clears it.
- Native tool IDs/arguments/error flags and parent/fork/tree metadata are retained. Pairing requires unique ordered call IDs; ambiguous results remain unpaired. Subagent classification requires explicit origin evidence.
- Raw display/copy never reparses retained strings. Explicit errors are visible even without a matched call. HTML stays text, unsafe URL protocols are blocked and images do not fetch automatically.
- Current occupancy, billed usage, loaded-window activity and observed context samples have distinct scopes. Percent-only facts keep unknown counts unknown. Fractional credits and tiny costs retain nonzero display precision.
- Missing cache fields do not become zero; independently confirmed cache facts remain visible when full decomposition is unavailable.
- No exact prompt-section breakdown, historical per-request token curves, execution-phase durations or complete Fleet aggregate is inferred from this contract.

## Bounds

Overview merges up to 150 sessions across loaded pages; history retains up to 200 records per page (600 cumulative via `Append older`) and 8,000 characters per inline record, with on-demand full tool output capped at 512,000 characters. Context observations retain up to 120 changed samples per thread (persisted in `sessionStorage` for up to 16 recent threads). Thread/generation changes abort stale HTTP work, shared event streams pause when hidden and reconnect with bounded backoff, and unmount aborts all retained work.

## Optional compatibility entry

`lib/client.js` and `cordis.patch.yml` are a separate legacy DSH-compatible Web installation. It uses Host React/slots and provides the conversation tab plus a compatibility-labeled sidebar item. It is not the native market package. Only that optional embedded surface marks its owning conversation scroller to hide the ordinary composer; approval/review/question seats stay visible, and the mark is removed on cleanup.

Inherited standard-DSH sources/tests remain reference and selected pure display imports; they do not establish native Host extension compatibility.

## Verification and distribution

`npm run check` runs strict type checking, focused tests, both builds and native/compatibility validation. Browser fixtures exercise linked inspection, data boundaries, safe rich text, native entry lifecycle and shadow isolation. Real native ZIP import/enable/UI/disable was tested with a separate data directory; the user's live Web PID stayed unchanged, and the test Web/Host were stopped and data removed.

The curated native ZIP has no source tests, development executables or compatibility bootstrap. Registry parsing, ZIP reading, script static patterns, raster signatures and size limits are checked before stable Release publication. Matching image assets accompany the ZIP. Market listing remains pending until maintainers approve the repository submission.
