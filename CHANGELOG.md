# Changelog · 更新记录

All notable changes to **ch-context (Context Insights / 上下文洞察)** are documented in this file.

## [1.3.0] - 2026-12-06

### Added · 新增功能
- **Multi-Harness Group Chat Inspection (`codexhost/groups/*` + `groupRoomsV1=1`) / 多 Agent 群聊深度适配**:
  - Detects active CodexHost Group Chat rooms (`[data-group-chat-page]`) and turns the native right-sidebar tab (`api.rightSidebar`, also toggleable via `Alt+Shift+I`) into a dedicated **Group Inspector** showing live peak-member occupancy tab titles (`Group · 72%` / `群聊 · 72%`), Leader/P2P mode, reply & hop policies, per-member context occupancy bars, delivery/roster/memory sync cursors, read-only shared room memory (`memory/read`), and paginated public group timeline (`groups/get`).
  - Supports in-place drill-down from any group member row into that member's full Context Inspector (with one-click return to the group room or direct jump to the member's native Thread via `api.navigate.openThread`).
  - Surfaces a dedicated **Group Chats** card section in Overview, group membership badges on Overview cards and Inspector headers, **Group Teammates** inside Session Network, and structured read-only `<codexhost_group>` delivery envelope badges in Record Details.
  - Subscribes to `groups-changed` via the shared event stream (`api/ch/v1/events?groupRoomsV1=1`) with automatic `api/codexhost/groups/*` → `api/ch/v1/rpc` fallback and silent degradation on older Hosts.
- **Native Right-Sidebar Tab (`api.rightSidebar`, CodexHost 0.37+) / 原生右侧工作区一等标签页**:
  - Registers **Context Insights / 上下文洞察** as a first-class tab in CodexHost's native right sidebar (`pinInStrip: true`, `showInGuide: true`) with live occupancy tab titles (`Context · 38%` / `上下文 · 38%`) and native `data-cx-color-scheme` theme mirroring.
  - Defaults in-conversation open behavior (`overlayMode: 'auto'`) to toggle the native right-sidebar tab from the `composer-dock` trigger and `Alt+Shift+I` on CodexHost 0.37+, while preserving full/drawer overlay fallback on CodexHost 0.25–0.36.
- **Host Thread Tree & Cross-Harness Handoff Network (`api.threads.watchTree` + `codexhostHandoff`) / 全局会话树与跨 Harness 上下文交接网络**:
  - Subscribes lazily to `api.threads.watchTree` to merge cross-page parent/child links, `delegations`, `handoffs` and live node states (`running` / `waiting` / `idle` / `archived`) into Session Network.
  - Parses `codexhostHandoff`, `roleSnapshot`, `codexhostImportSource`, `running` and `blank` session projections, displaying handoff and role badges in the inspector header and overview cards.
- **Native Harness Presentation (`api.harnesses.describe`) / 原生 Harness 显示名与图标**:
  - Resolves authoritative Harness display names and native `/harness-icons/*` images (with clean monochrome SVG fallback) across Inspector, Context Card, Overview and Session Network, replacing plain-text initial badges.
- **Host-Wide Machine Usage Statistics (`codexhost/usage/statistics/get`) / 本机全局用量统计**:
  - Adds a dedicated Host Machine Usage panel in Overview (`Today` / `7d` / `30d` / `90d` / `All`) showing machine-wide requests, tokens, public-price cost, cache hit rate, daily trend bars and top models/Harnesses/projects — clearly separated from loaded-page metrics and silently hidden on older Hosts.
- **On-Demand Full Tool Output Loading (`session/toolOutput`) / 宿主截断工具输出按需展开**:
  - Preserves validated `meta.codexhostOutput` references and adds a **Load full output** button in Record Details so truncated tool outputs can be fetched on demand (bounded at 512,000 chars) and inspected with raw text, find-in-record, JSON, Diff and wide reader views.
- **Complete Thread Usage, Account Quota & Prepaid Balance / 完整用量、账号配额与预付余额**:
  - Adds `apiOutputTokensPerSecond` fallback in Performance, `refresh: "exact"` on explicit refresh (with automatic fallback on older Hosts), legacy Pi 4-bucket token decomposition, and a `QuotaStrip` rendering Host-reported `accountCredits` (or fallback 5h/7d plan windows) with reset countdowns or `accountBalance`.
- **Declarative `settingsSchema` in `manifest.json` / 插件中心原生设置表单**:
  - Exposes `language`, `overlayMode`, `palette`, `density`, `font` and `dockLiveBadge` in `manifest.json` `settingsSchema` so preferences can be edited directly in CodexHost's Plugin Detail modal and synced live via `api.storage.onChange`.

### Improved · 优化与修复
- **Connection-Pool-Safe Shared Event Stream / 多标签页共享事件流与断点续传**:
  - Shares a single `api/ch/v1/events` stream per tab via ref-counting and coordinates across same-origin tabs via Web Locks + `BroadcastChannel`, relinquishing leadership while hidden, resuming with `cursor` (`?epoch=...&after=...`), syncing on `hello { reset: true }`, and handling `turn/completed` and optional SSE `data:` lines.
- **Fixed Redundant Dock Auto-Fetch & Added Native Error Boundaries / 修复徽标重复拉取并加固错误边界**:
  - Deduplicated turn-end `dockLiveBadge` fetches per `(threadId, runEpoch)` and wrapped all native Shadow DOM roots in `MarketErrorBoundary` so runtime errors never leave a blank panel.
- **Native `--cx-page-*` Theme Token Fallback & Code Ligatures Off / 语义主题变量与代码排版对齐**:
  - Chained `--cx-page-*` standard Host extension CSS variables into panel surfaces, disabled ligatures on code/source views (`font-variant-ligatures: none`), and tuned narrow-container responsive styles for docked right-sidebar panes.

## [1.2.0] - 2026-12-03

### Added · 新增功能
- **In-conversation Dock Occupancy Badge & Optional Auto-Fetch / 会话内输入框占用徽标与可选自动拉取**:
  - The composer-dock trigger now displays the observed context occupancy percentage and status indicator (green / amber / red) once inspected, with detailed usage and cost in the tooltip while preserving zero idle background requests by default.
  - Added an opt-in **Dock occupancy badge** setting (`dockLiveBadge`) to automatically fetch active-thread occupancy when visible.
- **Drawer / Full Overlay Layout & Global Shortcut / 右侧抽屉模式与全局快捷键**:
  - Added a **Drawer / Full** toggle in the in-conversation overlay header and settings page (`overlayMode`), allowing side-by-side inspection alongside the chat on wide viewports (automatically falling back to full width on narrow containers).
  - Added `Alt+Shift+I` keyboard shortcut (outside editable inputs) to toggle the in-conversation Context Insights overlay.
- **Code Diff Viewer / 工具调用 Diff 视图**:
  - Added a dedicated **Diff** tab in record details for `apply_patch`, unified diffs, `old_string`/`new_string`, `old_str`/`new_str`, `Target`/`Replacement`, and multi-edit tool arguments with `+N / -M` summaries and color-coded additions/deletions.
- **Reasoning & Non-Text Content Inspection / 推理过程拆分与非文本块明细**:
  - Preserved `reasoning` blocks separately (`reasoningText` / `reasoningChars`) with a collapsible reasoning section and character-share indicator in record details, plus window-level reasoning volume in Context Stats.
  - Preserved non-text block counts by type (e.g. `image ×2`) instead of collapsing all non-text blocks into a single unavailable flag.
- **Enhanced Window Diagnostics & Compaction Milestones / 诊断能力与压缩事件里程碑**:
  - Detected consecutive tool error loops (`errorLoops`), host-clipped / truncated tool outputs (`clippedToolOutputs`), and context compaction/summary events (`compactionEvents`) in Context Stats clues.
  - Added purple **Compaction** milestone pins on the Activity Timeline.
- **Cumulative Older History Loading / 长会话追加更早记录**:
  - Added **Append older** in the Context Browser footer to merge earlier history pages sequentially (deduplicated by `seq`, bounded at 600 records) alongside page replacement and latest reset.
- **Session-Persisted Sparkline Observations / 采样趋势线持久化**:
  - Persisted observed context samples per thread in `sessionStorage` (up to 120 points per thread, 16 recent threads) so sparkline trends survive overlay close/reopen and page reloads.
- **Overview Date Range & Multi-Page Merge / 总览时间区间筛选与跨页追加**:
  - Added **All dates / Today / 7d / 30d** quick filters and a **Load more** action in Overview to aggregate across multiple session pages (up to 150 sessions).
- **Expanded File Tool Recognition / 扩展多 Harness 文件工具识别**:
  - Recognized explicit-path file tools including `create_file`, `delete_file`, `replace_file_content`, `multi_replace_file_content`, `notebook_edit`, `NotebookEdit`, `list_dir`, `find_by_name`, `grep_search`, and `LS` while keeping strict non-guessing path boundaries.

### Polished · 细节打磨
- **Overlay Drawer Button & Narrow Viewport Polish / 抽屉切换按钮视觉对齐与窄屏自动隐藏**:
  - Styled the in-conversation Drawer/Full toggle with matching bordered pill appearance and layout icons, and hid it on narrow containers (`<920px`) where overlays always use full width.
- **Turn-End Dock Badge Refresh / 回合结束自动刷新占用徽标**:
  - When `dockLiveBadge` is enabled, the dock trigger refreshes the active thread's occupancy automatically after a running turn completes.
- **Default Diff Mode & Collapsible Reasoning Chevron / 修改工具默认展示 Diff 与推理块折叠箭头**:
  - Tool calls with parsed diffs now open directly in **Diff** view (with instant switching back to Raw/JSON), and collapsible reasoning cards include a rotating chevron indicator and hover feedback.
- **Donut Center Typography Fit / 环形图中心文案间距优化**:
  - Tightened `.lc-donut-center span` width and font sizing so center labels never crowd the inner ring on compact 92px donuts.
- **Overview Multi-Page Usage Cap & Active Date-Range Chip / 总览跨页用量上限与时间筛选标签**:
  - Raised `useOverviewUsage` and KPI denominator alignment from 50 to 150 sessions to match multi-page **Load more** merges, and added a dismissible active date-range chip in the session gallery header.
- **Diagnostic Report Parity / 诊断报告同步新增洞察**:
  - Included `reasoningChars`, `errorLoops`, `clippedToolOutputs`, and `compactionEvents` in both JSON and Markdown diagnostic exports.

### Performance · 性能优化
- Throttled DOM `MutationObserver` reconciliations in `conversation-dock.tsx` with `requestAnimationFrame` coalescing to reduce overhead during streaming responses while keeping session transitions immediate.

---

## [1.1.0] - 2026-12-01

- Added native in-conversation Context Insights overlay and `composer-dock` trigger with automatic active-thread locking via `api.session` / `api.navigate` on CodexHost 0.29+, plus compact floating fallback trigger on CodexHost 0.25–0.28.
- Added sidebar handoff remembering the last active conversation automatically.

## [1.0.0]

- Redesigned UI with DSH Crisp default palette, stacked/DNA activity timeline, squarified treemap, split dual-pane record browser, focus reader, diagnostic Markdown/JSON exports, and multi-session Overview comparison.
