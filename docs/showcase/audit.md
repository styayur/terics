# v1.0.0 展示层审计

审计日期：2026-12-11（Asia/Shanghai）
范围：仓库门面、README、文档导航、品牌资产、GitHub 元数据与社区模板。
基线：`v1.0.0 — Equilibrium`，生产站点 <https://styayur.github.io/terics/>。

本审计只记录展示层事实与改进项，不修改产品行为、不触碰 `v1.0.0` 标签、Release 附件与历史验收证据。

## 结论摘要

- 产品、文档与验收证据完整；短板集中在仓库门面：描述仍以 Google Calendar 转换器为定位，README 19,725 字节且以历史版本列表为主，首屏没有当前稳定版截图。
- 缺少品牌资产：除 `public/favicon.svg` 外没有字标、Logo 或社交预览图。
- 缺少 PR 模板与文档总入口 `docs/README.md`；历史文档入口分散在 README 长列表中。
- README 徽章使用 `include_prereleases=true`，会把预发布计入 “Latest”；需要改为只显示最新稳定发行。
- 仓库话题包含已退役的 `google-calendar`，缺少 `ics`、`course-schedule`、`university`、`browser-extension`。

## GitHub 元数据（审计时实测）

| 项目 | 实测值 | 判定 |
|---|---|---|
| Description | `Local-first university timetable to Google Calendar compatible ICS converter` | 需更新，Google 同步已于 v0.8.0 退役 |
| Homepage | `https://styayur.github.io/terics/` | 正确 |
| Topics | `google-calendar`, `icalendar`, `local-first`, `python`, `timetable`, `tkinter`, `typescript` | 需增补并移除 `google-calendar` |
| License | MIT | 正确，`LICENSE` 存在 |
| Default branch | `main` | 正确 |
| Discussions | 已启用 | 保留 |
| Latest release | `v1.0.0`，2026-12-11 发布，非草稿、非预发布 | 正确 |
| Code scanning | GitHub 默认设置（`state: configured`），无仓库内 CodeQL 工作流文件 | 正确，徽章不指向不存在的文件 |
| Stars / forks | 1 / 0 | 不用于任何展示或背书 |

## README 审计

| 项 | 现状 | 问题 |
|---|---|---|
| 体积 | 19,725 字节 | 超过门面所需的 6–9 KB，首屏信息密度过高 |
| 结构 | 版本重点（v1.0.0 / v0.8.0 / v0.7）→ 流程 → 格式 → 编辑 → 安全 → 扩展 → 桌面 → 日历导入 → 适配器 → 视觉证据 → 测试 → 限制 → 文档 | 以变更史组织，而非“这是什么 / 现在可用什么 / 如何开始” |
| 定位 | 首段准确描述本地优先课表工作台；但徽章、描述与部分章节仍暗示 Google Calendar 同步 | 与 v0.8.0 起的“标准 ICS 导出 + 用户自行导入”边界不一致 |
| 徽章 | CI、Pages、Release（`include_prereleases=true`）、License | Release 徽章可能显示预发布；缺少“最新稳定发行”的明确表达 |
| 截图 | 仅链接 v0.7.0-rc.2 验收截图与 v0.6 资产 | 无法代表 v1.0.0；首屏没有真实截图或工作流演示 |
| 语言 | 中文为主，末尾简短英文 | 保留双语，但英文应前置为紧凑概览 |
| 文档入口 | 单行长列表 | 需要按用户 / 开发者 / 维护者重组的 `docs/README.md` 入口 |

必须保留的事实：v1.0.0 的五项重点（拖动改课、学期档案、schema `/2` 迁移、扩展信息中心、维护模式）、RFC 5545 导出语义、扩展与 Python 桌面存在性、适配器验证范围、历史证据链接、维护模式边界。

## 文档审计

- `docs/` 下共有 40+ 篇文档，包含 `architecture.md`、`user-guide.md`、`formats.md`、`compatibility.md`、`maintenance.md`、`privacy.md`、`threat-model.md`、各版本验收与发行说明。
- `docs/google-calendar.md` 是退役说明，必须保留，不应从 README 首屏链接为当前能力。
- 缺少 `docs/README.md` 文档总入口；README 目前承担了全部索引职责。
- `CONTRIBUTING.md`（1,976 字节）与 `SECURITY.md`（1,164 字节）存在且口径为 v1.0.0；`CHANGELOG.md`（19,495 字节）完整保留。
- Issue 模板：`bug_report.yml`、`data_compatibility.yml`，均提示不要提交真实学生数据；缺少 PR 模板。
- 维护模式已在 `docs/maintenance.md` 与 README 中声明：仅安全、数据正确性、受支持兼容性、已支持教务适配、阻塞性 UX 与发行维护。

## 品牌与视觉审计

- `public/favicon.svg`：深色圆角方块 + 米色横线 + 橙色准星，已具备可延伸的识别元素。
- 缺少字标（terics）、中文品牌名（课序）组合、独立 Logo 与 1280×640 社交预览图。
- 产品界面使用 `.interface-design/system.md` 的纸张色系（`#f8faf6` / `#243632` / `#315b50`），展示资产应沿用，不修改产品设计系统。
- 现有 `docs/assets/` 仅有 v0.6 截图，README 的 v0.7 验收截图位于 `docs/acceptance/`，均不作为 v1.0.0 门面主图。

## v1.0.0 功能一致性

展示内容必须与以下已交付能力一致，不得外推：

- 拖动改课：重复系列必须选择“仅此次”（`RECURRENCE-ID` 例外）或“整个系列”；可撤销。
- 学期档案：本地多学期保存、切换前自动保存、重命名/归档/删除/JSON 导出。
- 数据迁移：工作区 schema `terics.calendar.document/2`，读取 v0.7/v0.8 的 `/1` 数据。
- 扩展：两个主操作（下载本学期 ICS、在 terics 中打开），其余收进信息中心。
- 不连接 Google Calendar 或其他日历服务；导出标准 ICS 后由用户自行导入。
- WHUT 适配器仅对已验收的 2026-2027-1 页面布局给出 Verified，不外推到其他学校或学期。

## 问题清单

| 优先级 | 问题 | 处置 |
|---|---|---|
| P0 | 仓库描述包含已退役的 Google 同步定位 | 更新描述并回读验证 |
| P0 | README 无 v1.0.0 真实截图与演示 | 用真实构建 + 虚构 fixture 重新截图与录制 |
| P1 | Release 徽章含预发布 | 改为最新稳定发行徽章 |
| P1 | 话题含 `google-calendar`，缺少核心检索词 | 增补 9 个话题并移除退役话题 |
| P1 | README 体积与结构不适合门面 | 重写为 6–9 KB 的双语概览，细节下沉到文档 |
| P2 | 缺少品牌字标、Logo、社交预览 | 新增品牌资产与 1280×640 预览图 |
| P2 | 缺少 PR 模板与 `docs/README.md` | 新增精简模板与文档入口 |
| P2 | README 视觉证据指向 v0.7-rc.2 | 由新展示资产取代首屏，历史证据保留在文档中 |

## 明确不做

- 不修改 Web、扩展、Python 桌面功能代码；不引入运行时依赖。
- 不移动/重建 `v1.0.0` 标签；不替换已发布 Release 附件；不创建 v1.1.0。
- 不删除历史验收、发行说明与退役文档；不把未验证项写成 PASS。
- 不使用虚构指标、虚构截图或真实学生数据；示例学校、课程与教师均为虚构 fixture。
