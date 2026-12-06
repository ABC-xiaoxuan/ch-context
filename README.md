# ch-context · Context Insights

Read-only context and conversation insights for **CodexHost Web**. An independent Apache-2.0 adaptation of [dsh-context](https://github.com/bowenliang123/dsh-context).

## Native CodexHost extension

The marketplace package follows CodexHost's [Host extension development guide](https://github.com/BytePioneer-AI/codex-host/blob/main/.agents/skills/codexhost-add-desktop-extension/SKILL.md):

- Root `manifest.json` with **`manifestVersion: 2`** and declarative `settingsSchema` synced with extension storage.
- A standard ESM `web` entry exporting `activate(api)`.
- Native right-sidebar tab (`api.rightSidebar` on CodexHost 0.37+), main-panel, settings and in-conversation dock/overlay contributions through the public `WebExtensionApi` (`api.panels.register`, `api.settings.registerPage`, `api.dom.mount`, and optional `api.session`, `api.navigate`, `api.threads`, `api.harnesses`, `api.rightSidebar`).
- Owned Shadow DOM with scoped CSS (chaining `--dsw-*` and `--cx-page-*` Host tokens), self-contained React with ErrorBoundary isolation, bundled offline Inter Variable Latin typography, abort/dispose cleanup and extension-owned language, layout, palette, density, font and dock-badge preferences.
- **CH Web only**, with no `desktop`, `page`, `widget` or `backend` declaration. No extension backend process is started.
- No private React/Cordis objects, ModuleLoader integration or credential files are used by the native entry. Data reads use the existing authenticated, same-origin Web client channel.

### Install

Use **Plugins → Plugin Center** in CodexHost 0.25.0 or newer. Import the public repository URL or the native ZIP from [Releases](https://github.com/ABC-xiaoxuan/ch-context/releases):

```text
https://github.com/ABC-xiaoxuan/ch-context
```

Enable **Context Insights / 上下文洞察**. On CodexHost 0.37+, open it directly from the native right-sidebar top strip or start guide (with live occupancy tab titles) so you can inspect context side-by-side while chatting, or click **Context / 上下文** in `composer-dock` (CodexHost 0.29+) or press `Alt+Shift+I`. On CodexHost 0.25–0.28 without `api.session` / `composer-dock`, a compact in-conversation floating button opens the overlay in place. You can also open the left sidebar entry for Host-wide machine statistics and multi-conversation Overview. Preferences can be configured from CodexHost's Plugin Detail modal (`settingsSchema`), the extension settings page, or the panel language selector.

First marketplace registration requires the catalog maintainers' review. A public GitHub Release alone does not mean the extension is already listed.

## Features

- **Native CodexHost 0.37+ integration**: first-class right-sidebar tab (`pinInStrip` + start guide + live occupancy title), `api.threads.watchTree` merged thread-tree / delegation / cross-Harness handoff network with live status dots, `api.harnesses.describe` native Harness icons, Host-wide machine usage statistics (`codexhost/usage/statistics/get`), on-demand full tool output loading (`session/toolOutput`), account quota/balance strip, declarative `settingsSchema`, and Web Locks + `BroadcastChannel` shared event stream.
- **In-conversation ergonomics**: `composer-dock` trigger with observed occupancy badge (plus opt-in auto-fetch), `Alt+Shift+I` shortcut, native right-sidebar / right-drawer / full-overlay modes, Diff viewer, collapsible reasoning blocks, non-text block summaries, error-loop/compaction diagnostics and cumulative `Append older` loading (up to 600 records).
- Two-column Context Stats Ledger (5 semantic KPI tiles with clickable Window Clues + 2×2 tool/command/file/volume breakdown) paired with the Current Context hero gauge (13px hatched capacity bar with 75%/90% reference zones, observation sparkline and integrated top-3 largest records by character volume), symmetric Dual Donuts (Token Stats + loaded-window Payload Distribution strictly by measured text characters with hover/click cross-dimming), plus a sticky header with an out-of-flow floating occupancy pill when scrolled past the hero.
- Full-width Stacked / DNA Activity Timeline & Context Browser workbench: Step/Turn granularity, Total/Delta character-volume modes, chronological DNA bar mode, circular Milestone Pins (Peak payload & Tool error) with collision-free `#seq` step flags, interactive proportional Turn Ribbon, 3-row Step Summary + category bar, bidirectional filter highlighting, Squarified Treemap, chronological DNA split bar, Categories / Sequence / Split dual-pane browser views, inline-expandable category accordions, structured tool-call argument tables, lossless read-only JSON tree viewer, full-width Focus Reader modal, Find-in-Record match highlighting and scoped keyboard shortcuts (`/` search, `[` / `]` step filtered records, `Esc` clear).
- Dockable bottom panels (`All panels`, `File activity`, `Command executions`, `Session network`) with read/write/search filters, command KPIs and searchable program distribution bars, inline output previews and visual Session Network node tree.
- One-click Diagnostic Report export (copy Markdown or download `.md` / `.json`) summarizing reported usage, loaded-window activity, files, commands and relationships without inventing missing metrics.
- Context Insights Overview dashboard with 2×3 KPI tiles, horizontal queried-session usage comparison bars, aggregate token distribution, 12-week updated-date activity heatmap, workspace/harness breakdowns, high-context and relation quick filters, up to 3-session side-by-side comparison with honest extremum highlights and Markdown copy, and overview `.csv` / summary Markdown exports.
- Markdown messages, tables, code blocks, raw-text view and copying. Raw mode preserves retained text verbatim; HTML stays escaped and remote images remain explicit links.
- Host context occupancy and window capacity, separate from cumulative billed usage. Unknown values stay `—` (never fabricated zeros).
- English/Chinese UI, Light/Dark theme support and responsive container layouts.

## Build and verify

Node.js 24 or newer is required for development.

```sh
npm ci
npm run check
npm run test:browser
npm run test:market
npm run pack:market
```

`npm run check` performs strict type checking, focused Node tests, both builds, and native/compatibility package validation. Browser commands require installed Chrome/Edge/Chromium; set `CH_CONTEXT_CHROME_PATH` when needed. Synthetic fixtures exercise UI and lifecycle without model turns or real conversation data.

- `npm run pack:market` creates `dist/ch-context-1.3.0.zip` and its SHA-256 file. The ZIP contains only the native manifest, prebuilt ESM/CSS, declared raster assets, documentation (`README.md`, `CHANGELOG.md`) and licenses. ZIP timestamps and text line endings are normalized. Release images are also attached individually for the official registry's byte comparison.

Tracked prebuilt files `web/index.mjs`, `web/style.css` and `lib/client.js` must be rebuilt with source changes. CI rejects stale artifacts. Never change published ZIP bytes without increasing the manifest version.

## Optional legacy compatibility entry

The repository retains a separate **DSH-compatible Web entry** for existing installations under CodexHost's legacy `/extensions` recovery/management page. It adds a conversation **Context** tab and a sidebar item labeled **Context Insights (compatibility)**. Its `.tgz` is not the native marketplace ZIP.

The compatibility entry uses Host React/slots and `lib/client.js`; the native entry uses the formal v2 manifest and public `WebExtensionApi`. They are separate installation systems. Disable the compatibility entry if you want a single sidebar entry; doing so also removes its conversation tab. The native marketplace package remains usable without it.

The npm name `ch-context` is not published by this project.

## Data boundaries

- Conversation data is read from the selected CodexHost instance and is not automatically sent to a third-party service.
- Missing telemetry stays unavailable. Reported percentages take precedence over derived ratios; unknown token counts remain unknown. Charts clamp visual geometry independently of native values.
- Cost is the Host's native amount or public-price estimate, not necessarily a subscription invoice. Unpriced models retain the Host's lower-bound indication.
- The common Host contract does not provide exact system-prompt/tool-definition/message token composition, complete historical request-token curves or execution phase timing. These are not fabricated.
- Activity counts/searches cover the loaded history window. File rows group exact supplied paths and count observed attempts, including failed calls; they do not prove successful filesystem changes.
- Call/result pairing requires unique, ordered native call IDs. Event bars show sequence positions, not inferred duration or tokens. Raw native sequence IDs remain available in details/tooltips.
- Latest history refreshes on accepted usage invalidations. Older cuts survive Refresh and Retry, and reset only on explicit Latest navigation or changing conversations.
- History displays at most 200 events and 8,000 characters per event. Affected records identify previews, local clipping and unavailable content.
- Relationship navigation covers reported metadata on the loaded page, not a complete Agent inventory or aggregate Fleet cost.
- At most 120 changed context observations are retained in memory for the selected conversation; they are not the full request history.
- The extension does not modify conversations, prompts or model settings. Its native language preference is stored only in its own Host-managed settings.
- Desktop execution is not supported by this release.

See [compatibility and verification](docs/codexhost-compatibility.md) and [CHANGELOG](CHANGELOG.md).

## Attribution

Forked from [bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context). The upstream donut/format primitives and source history are retained under Apache-2.0. See [NOTICE](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md). This is not an official CodexHost or DeepSeek product.
