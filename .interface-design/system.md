# terics Interface System

## Intent

- **Human:** a university student holding a registrar export or a calendar file who needs to make it accurate, portable and calm to read.
- **Job:** bring the timetable in, verify it by teaching week, correct names/rooms/teachers/notes, and export a standards-compliant calendar.
- **Feel:** a light working desk — paper, muted green, fine rules; local and quiet, not a SaaS dashboard.

v1.0.0 (Equilibrium) keeps the same visual system and adds no permanent chrome: drag affordances appear only on course blocks, the archive is a single 学期档案 dialog with a compact list, and the extension moves version, JSON export, update check and local-data clearing into the circle **i** information center. Failure states are shown as short reasons next to the action they block, not as a new panel.

v0.8 (Cadence) keeps the **document-first** stance. The home screen is one import action; the workbench is the teaching-week timetable. URL resolution, semester migration, period recompute, source restore and semester/period settings exist on demand, not as a permanent process sidebar. There is no calendar-sync surface.

v0.7.0-rc.2 refined density: the empty state is a single centered import zone with one low-contrast format line, and the rest of the product lives behind the circle **i** (three native dialog tabs) and the 更多 menu.

v0.8.0 adds editing depth without adding chrome: scoped occurrence/series editing lives in the inspector, contextual time/cancel/makeup actions live in the right-click menu, and the period schedule is a compact row editor inside settings. Week rows follow the document's period schedule instead of a fixed twelve-row assumption.

## Domain

1. Teaching-week ruler and semester cadence.
2. Period rows driven by the editable schedule, with morning / afternoon / evening breathing space.
3. Course meeting blocks, multi-period spans and all-day events.
4. Course groups and meeting series that survive repeated imports.
5. Conflict, cancellation, reschedule and makeup states.
6. Source provenance: original file, hash, warnings and backup.

## Color World

Semantic tokens in `src/styles.css`:

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f8faf6` | Work surfaces, dialogs, inspector |
| `--bg` | `#e3e8e3` | Page field behind the workbench |
| `--ink` | `#243632` | Primary text |
| `--muted` | `#556760` | Metadata, hints |
| `--line` | `#c5cdc6` | Structural rules and borders |
| `--line-soft` | `#d8ded8` | Internal separators |
| `--accent` | `#315b50` | Primary action, focus, active states |
| `--accent-soft` | `#e2ebe5` | Selected/soft accent surfaces |
| `--danger` | `#8d4231` | Destructive text and confirmations |
| `--danger-soft` | `#f3e6e1` | Destructive confirmation surfaces |

The palette is low-saturation and light. There is no black top bar, no saturated orange, no gradient, no noise texture and no decorative grid.

## Signature

**The teaching-week ruler.** Week notches sit directly above the seven-day grid; the selected week is filled with the accent, and the 30px week buttons wrap on wide screens and scroll horizontally at 720px and below. It is the navigational spine of the product.

**The ruled paper block.** Course blocks are paper surfaces with a thin left accent; name first, room and time second. Cancellation is a dashed/broken edge; conflict is a marked count in the banner, not color alone.

## Layout

```text
App bar: brand · save state · undo/redo · import · info (i) · 更多 menu
Main:
  empty: one centered import zone (click / drag / Enter / Space / touch),
         one line `ICS · CSV · HTML · XLSX · terics.json`
  workbench: document heading + view tabs + week nav + filter
             conflict banner (conditional) / warning banner (conditional)
             week ruler
             week grid OR grouped list
             selection bar (conditional)
Inspector: right panel above 720px, bottom sheet at 720px and below
Dialogs: native <dialog>, bottom sheet on mobile
App bar height: 56px above 720px, 52px at 720px and below (save flash hidden)
```

- No permanent process sidebar, no dashboard cards, no giant hero.
- The workbench toolbar is one row; filter/search wraps below at narrow widths.
- The menu groups workspaces and semester archives, import and export, settings and recovery. The sample timetable is last.

## Components

- **Empty state:** one centered import zone (icon, one line `ICS · CSV · HTML · XLSX · terics.json`), click/multi-drop/keyboard/touch equivalent, ≥44×44 hit areas. No hero copy, principles, brand tag or version label. The sample timetable lives in the 更多 menu.
- **Info dialog:** circle **i** in the app bar, 24px icon in a 44×44 button (40×40 at 720px and below); native dialog with three tabs (当前工作区 / 使用 / 关于), `role=tablist` + ArrowLeft/Right/Home/End, Escape closes and focus returns to the trigger. Content is `textContent` only — imported file text is never interpreted as markup.
- **Week ruler:** numbered notches, selected state, current teaching week; horizontal scroll on mobile.
- **Week grid:** one row per period in the document schedule (up to 30, `--row: 64px`), seven weekday columns, sticky period labels, lane assignment for overlaps, all-day strip above the grid.
- **Course block:** summary, location, time; selected outline; conflict/cancelled variants use geometry plus text.
- **Grouped list:** source → group/series → occurrence chips; series toggle reveals occurrences; filter matches summary, location, teacher and source.
- **Selection bar:** count + 编辑 / 调整时间 / 分组 / 导出选中 / 删除 / 取消选择; bottom-centered floating bar; becomes compact on mobile.
- **Inspector:** summary and count, fields, blocked-field explanation, save/cancel; right panel desktop, `min(78vh, 640px)` bottom sheet mobile.
- **Menus and dialogs:** on-demand, native modal, Escape closes, focus returns to trigger.
- **Toast:** single line, status role, auto-dismiss; undo is a real button in the app bar.

## Type and density

- UI: Segoe UI / PingFang SC / Noto Sans SC; 15px body, 12–13px metadata.
- Mono: Cascadia Mono / Consolas for dates, hashes, week labels and times.
- 4px base unit; 8/12/16/24 spacing; 8px outer radii, 5px small radii.
- Borders do the structural work; shadows appear only on the mobile inspector and floating bars.

## States

- Empty, import preview, import error, partial warnings (warning banner), merged/duplicate, UID conflict, timezone-conflict export block.
- Selected, multi-selected, inspected, batch impact, destructive confirmation.
- Conflict, cancelled, rescheduled, makeup, all-day.
- Saved as a transient flash; save failed keeps an explicit state; undo/redo availability.
- No native third-party calendar sync surface; calendar interoperability is standard ICS export only.

## Motion and accessibility

- 120–180ms opacity/transform; `prefers-reduced-motion` removes movement.
- Visible `:focus-visible` ring in accent.
- Skip link first in tab order; all actions reachable by keyboard.
- Aim for 44px touch targets where space allows. Week buttons and the compact selection bar have smaller controls.
- Text contrast targets WCAG AA; state never relies on color alone.
- Mobile: no document horizontal overflow; only the week canvas and ruler scroll.

## Rejected defaults

- Permanent left process navigation → one document, on-demand menus.
- Large always-visible export panel → menu export plus selection bar.
- Metric-card dashboard → compact document meta and source ledger.
- Automatic course grouping by title → explicit group action with impact.
- Decorative gradients, oversized headings, rounded card feeds → ruled paper workbench.

## Audit

- **2026-12-10, v0.8.0:** layout unchanged from rc.2; week rows now follow the editable period schedule. Automated Playwright checks cover 320/390 mobile viewports with touch, no horizontal overflow, dialog focus/Escape, accessible names, tab/toolbar semantics, and Cadence dialogs (time, cancel, makeup, migration, restore, period editor). No new screenshot set was captured for this release; automated assertions and `docs/acceptance/v0.8.0/perf.json` are the evidence.
- **2026-12-06, v0.7.0-rc.2:** desktop 1440×900, tablet 768 and mobile 320/390 captures; no console errors; no document horizontal overflow at any width. Empty state measured at 40 visible characters, 5 visible controls and 1 description block, versus 232 characters, 8 controls and 3 blocks in rc.1 (same viewports, screenshot-backed). Info dialog keyboard path, focus restore and `textContent`-only rendering verified by e2e.
- **2026-12-06, v0.7.0-rc.1:** desktop 1440×900 and mobile 390×844 captures; no console errors; document horizontal overflow absent; week canvas scrolls only on mobile.
- **Swap test:** replacing the week ruler with generic tabs loses the teaching-week model; replacing the grid with cards loses multi-period geometry.
- **Squint test:** the timetable remains dominant; metadata and controls stay subordinate. In rc.2 the empty state reads as one target, and the loaded workbench reads as the timetable first, chrome second.
- **State test:** empty, preview, week, list, edit, batch, oversized error, large import, mobile inspector, duplicate preview, UID conflict, timezone-conflict block, WKST warning banner and info tabs all captured.
- **Evidence:** [rc.2 empty](../docs/acceptance/v0.7.0-rc.2/after/rc2-empty-desktop.png), [rc.2 info](../docs/acceptance/v0.7.0-rc.2/after/rc2-info-usage.png), [rc.2 week](../docs/acceptance/v0.7.0-rc.2/after/rc2-week-desktop.png), [rc.2 mobile](../docs/acceptance/v0.7.0-rc.2/after/rc2-week-mobile.png); rc.1 set under [docs/acceptance/v0.7.0](../docs/acceptance/v0.7.0).
