# Changelog · 更新记录

All notable changes to **ch-context (Context Insights / 上下文洞察)** are documented in this file.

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
