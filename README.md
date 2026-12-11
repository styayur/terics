# terics · 课序

**本地优先的课表工作台 · local-first timetable workbench**

把学校导出的 ICS、CSV/HTML/XLSX，或扩展交接的课表带进浏览器，按教学周查看、直接编辑，再导出标准 `.ics` 或 `.terics.json`。没有账号、没有上传、没有遥测；原始文件保留在工作区中。

[![CI](https://github.com/styayur/terics/actions/workflows/ci.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/ci.yml)
[![Pages](https://github.com/styayur/terics/actions/workflows/pages.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/pages.yml)
[![Release](https://img.shields.io/github/v/release/styayur/terics?include_prereleases)](https://github.com/styayur/terics/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

- **Web 工作台**：<https://styayur.github.io/terics/>
- **Repository**：<https://github.com/styayur/terics>
- **当前稳定版本** `v1.0.0`（Equilibrium）
- **发行说明**：[docs/release-notes-v1.0.0.md](docs/release-notes-v1.0.0.md)
- **验收报告**：[docs/v1.0.0-acceptance.md](docs/v1.0.0-acceptance.md)（v0.8、v0.7 历史报告保留）

> `v1.0.0 — Equilibrium` 是长期稳定基线：课表可直接拖动改课，单次与整个系列边界明确；学期档案支持保存、切换、重命名、归档与完整导出；工作区 schema 升级为 `/2` 并兼容 v0.8.0 数据；扩展只保留两个主操作，其余信息与数据恢复收进信息中心。发行后进入维护模式，只接受数据正确性、安全、受支持浏览器兼容、已支持教务适配、阻塞性 UX 与构建发行修复。
>
> **Terics 不直接连接 Google Calendar 或其它日历服务。** 用户将标准 ICS 导入自己选择的日历应用；UID、SEQUENCE、时区与重复语义保持不变。

## v1.0.0 Equilibrium 重点

1. **拖动改课**：把课程块拖到目标日期与节次即可移动；保留 UID、RECURRENCE-ID 与 RRULE，重复系列必须显式选择“仅此次”或“整个系列”，不会静默展平规则。同位置、全天与无效目标会被拒绝，所有移动可撤销。
2. **学期档案**：在本机保存多个学期，切换前自动保存当前学期；支持新建、重命名、归档/恢复、删除确认和完整 JSON 导出，不使用会互相覆盖的单一键。
3. **数据迁移**：工作区 schema 为 `terics.calendar.document/2`，读取 v0.7.0-rc.1 与 v0.8.0 的 `/1` 数据并在内存中校验迁移；迁移失败不会写回或覆盖旧记录。
4. **扩展信息中心**：主界面只保留“下载本学期 ICS”和“在 terics 中打开”；版本、JSON 导出、更新检查与本地数据清除收进信息中心。空结果、部分解析、页面结构变化、下载与交接失败都有明确恢复路径。
5. **维护模式**：范围冻结，见 [docs/maintenance.md](docs/maintenance.md) 与 [docs/compatibility.md](docs/compatibility.md)。

## v0.8.0 Cadence 重点（历史）

1. **范围化编辑与异常**：选择单次发生时创建 `RECURRENCE-ID` 例外；选择整个系列时同步修改主事件与已有例外。删除区分“仅此次”（生成的实例写 `EXDATE`）与“整个系列”。
2. **调课、取消与补课**：按日期/平移天数/起止时间调整；取消写入 `STATUS:CANCELLED` 而不删除；补课创建全新 UID 的独立事件。
3. **作息与学期迁移**：作息制度可在设置中增删、重排并校验重叠；`按作息重算` 使用事件节次描述重算钟面时间；学期迁移整体平移事件、重复规则与例外。
4. **恢复与历史**：任意来源可从导入原文重建，丢弃之后的本地编辑；所有编辑进入撤销/重做历史。
5. **扩展双主操作**：popup 自动识别当前学期，主操作为“下载本学期 ICS”和“在 Web 中打开（一次性 handoff）”；适配器与学期细节收进高级选项。
6. **标准日历导入**：导出的 `.ics` 使用 RFC 5545、CRLF 与字节安全折行，可在 Google Calendar、Apple Calendar、Outlook 等兼容应用中选择“导入”。本项目不声称已对所有第三方日历完成真实兼容验收。

## 发行政策变更

从 v0.8.0 起，Stable 门禁改为**项目内自动化工程验证 + 公开发行验证**，不再要求维护者提供真实学校账号、真实 Google OAuth/Calendar 环境、物理移动设备或屏幕阅读器人工走查。历史 WHUT 真实验收事实保留，但不再扩展为新的真实环境回归验收；取消的外部门禁标记为 `OUT_OF_SCOPE`，而不是 `PASS`。本次变更是发布范围与政策修订，不代表此前未验证项已经通过。

## v0.7 基础能力

1. **课表优先的 Web 工作台**：首页只有一个导入入口。导入成功后直接进入周视图，不再有常驻流程侧栏、巨大导出面板或营销式首屏。
2. **ICS 成为核心文档**：每个数据源保存原始内容行，未编辑的属性按原样导出。保留 UID、DTSTART/DTEND/DURATION、TZID/VTIMEZONE、RRULE/RDATE/EXDATE、RECURRENCE-ID、VALARM、DESCRIPTION、SEQUENCE、`X-*` 以及未知合法组件。
3. **多文件合并与幂等导入**：最多 8 个来源；文件哈希相同的重复导入直接跳过；重复 UID 可选择跳过、替换或重命名，不会静默覆盖；同名课程默认隔离，不按标题自动合并。
4. **对象式编辑**：点击选中、双击课程结构、多选、右键菜单、键盘操作与触屏操作等价；批量改名/地点/教师/备注/删除，保存前显示影响范围，全部可撤销/重做。
5. **教学周工作台**：12 节固定行高的七日周视图、教学周标尺、全天事件条、冲突提示和分组列表；移动端使用底部操作栏与底部抽屉。
6. **本地持久化**：工作区保存在 IndexedDB；可另存/重开 `.terics.json` 工作区文件。关闭页面不会丢失已导入内容。
7. **按需入口**：教务网址识别、学期迁移、按作息重算、恢复原始数据与学期/作息设置收进按需菜单，不干扰日常编辑。
8. **安全边界不变**：HTML/拖放 XSS 修复、ICS 配额、递归深度限制、无脚本/外部资源加载、原文件不覆盖、原子批量提交与失败恢复全部保留。

## 产品流程

```text
导入 ICS / CSV / HTML / XLSX / .terics.json / 扩展交接
→ 合并预览（新增 / 重复 / UID 冲突）
→ 周视图或分组列表
→ 选择事件，编辑、分组、删除
→ 导出全部或选中事件 .ics
→ 保存工作区继续下次编辑
```

扩展与教务网址识别仍然存在，但它们只是**获取课表**的方式；Web 的职责是编辑和组织课表。

### 工作台

- 统一的导入按钮与拖放区，支持同时选择多个文件
- 学期开始、教学周数、显示时区、提醒时间与作息制度在设置中按需调整
- 教学周标尺、七日周视图（行数跟随作息制度）、全天事件、冲突横幅
- 列表按来源/课程/上课系列分组，可展开每次发生
- 事件详情面板（桌面右侧，移动端底部抽屉），重复事件可选“仅此次发生 / 整个重复系列”
- 选中操作栏：编辑、调整时间、分组、导出选中、删除
- 右键菜单：查看与编辑、调整时间、取消本次课程、安排补课、删除事件或整个系列
- 撤销/重做与快捷键：`Ctrl+Z`、`Ctrl+Shift+Z`/`Ctrl+Y`、`Ctrl+S`（保存工作区）、`Ctrl+O`（打开文件）、`Delete`

## 导入格式

格式按内容识别，不依赖扩展名。

| 输入 | 状态 | 说明 |
|---|---|---|
| `.ics` | 核心 | 多文件、重复文件检测、UID 冲突处理、保留未知属性 |
| `.terics.json` | Schema 2.0 | 与扩展、Python Desktop 共享的交换格式 |
| 工作区 `.json` | 本机文档 | `terics.calendar.document/1`，保存来源、原始备份与分组 |
| CSV / TSV | Fixtures verified | 课程、教师、地点、星期、节次、周次列 |
| HTML 表格/列表 | Fixtures verified | 青果、WakeUp 公共样本、通用 DOM；不执行脚本 |
| XLSX | Fixtures verified | 周网格或课程长表；ZIP/XML 资源配额 |
| `.xls` 二进制 | Unsupported | 请另存为 XLSX、CSV 或 HTML |

导入限制：单文件 ≤ 10 MiB，工作区原始内容 ≤ 24 MiB，≤ 8 个来源，≤ 20,000 个组件，≤ 12,000 个展开事件，嵌套深度 ≤ 8，单个重复系列最多展开 500 次。

### 重复与冲突

- 同一文件再次导入：按原始字节 SHA-256 识别，提示“内容相同，将跳过”。
- 已有 UID、语义指纹相同：视为同一事件，不新增（`SEQUENCE`、`DTSTAMP`、属性顺序差异不算新事件）。
- 已有 UID、开始时间或内容不同：提示冲突，选择跳过 / 替换 / 重命名，绝不静默覆盖；同批次内冲突遵循同一规则。
- 不同来源的同名课程：默认保持独立；只有显式“调整课程组”才会建立课程组关系。

## 编辑能力

- **单个/批量字段**：课程名称、地点、教师、备注。
- **教师/备注保护**：仅当 `DESCRIPTION` 是 terics 结构化格式（含 `教师:`、`备注:`、`课程 ID:`、`上课实例 ID:`）时才允许改写；第三方 ICS 不会猜测或覆盖描述。
- **课程组**：新建、调整、移出。外部 ICS 不会按摘要自动合并。
- **删除**：区分“仅此次”与“整个系列”，显示涉及事件数、日期范围和课程组；原子提交，支持撤销。
- **重复系列**：单次发生编辑会创建 `RECURRENCE-ID` 例外；整个系列可平移日期/时间并同步移动已有例外。生成的单次删除使用 `EXDATE`，不会在导出后“复活”。
- **调课、取消、补课**：调课修改时间；取消写入 `STATUS:CANCELLED`；补课创建新 UID 的独立事件。
- **学期迁移与作息**：按日期整体平移事件、重复规则与例外；作息制度可编辑，用于周视图行数和按作息重算。
- **恢复原始数据**：任选一个来源，用导入原文重建并丢弃之后的本地编辑。
- **撤销/重做**：每个工作区修订保存完整克隆；编辑失败不会留下半完成文档。

## 文档模型与往返

工作区不是把第三方 ICS 强行转换成 Schema 2.0，而是保留一个原始行树：

- 每个属性保存原始未折行内容 `raw`，未修改时按原样写回。
- 已知但不在界面中的属性（`VALARM`、`SEQUENCE`、`X-*`、`VTODO`、`VJOURNAL`、`VFREEBUSY`）保留。
- 导出时按 RFC 5545 重新折行、使用 CRLF，并保留各来源的 `VTIMEZONE`。
- 多个来源定义同一 TZID 时先比较定义是否等价；真实冲突默认**阻止导出**，弹窗要求选择“分别导出各来源”或“保留第一份定义并导出”，不静默替换。
- 时间显示时区只影响周视图的 UTC 事件展示，不改写事件 TZID；不做无条件 `Asia/Shanghai` 转换。
- 周重复规则支持真实 `WKST` 与 `COUNT` 展开；非法 `WKST` 与 WEEKLY 序号 `BYDAY` 会被明确拒绝，并在工作台警告横幅中提示，不会静默降级。
- “导出选中事件”不会包含 `VTODO`/`VJOURNAL` 等非事件组件，界面会提示。

限制与兼容细节见 [docs/ics-editing.md](docs/ics-editing.md)。

## 安全与隐私

- 无账号、无遥测、无广告、无远程文件存储；Web 不上传文件。
- HTML 导入和拖放的 HTML 链接提取经过共享允许列表清洗；脚本、事件处理器、外部资源不会执行或加载。
- ICS 解析有大小、组件数量、嵌套深度和递归展开配额；不触发脚本、外部请求或网络访问。
- 原始输入文件保留为数据源备份，可随时下载；导出不会覆盖原文件。
- 扩展权限保持 `activeTab`、`scripting`、`storage`，交接 URL 只含不透明 `requestId + nonce`。
- Google Calendar、OAuth 与任何第三方日历 API 均不在代码或构建参数中；应用不发起相关网络请求。
- 导出的标准 ICS 由用户自行导入所选日历应用；项目不声称已完成所有第三方日历的真实兼容验收。
- 详细数据流：[docs/privacy.md](docs/privacy.md) · [docs/threat-model.md](docs/threat-model.md)

## Chrome / Edge 扩展

Manifest V3，权限保持最小：

```json
["activeTab", "scripting", "storage"]
```

- 无 `<all_urls>`、固定 host permissions 或 Cookie 数据库读取
- 用户主动点击后才在已登录页面执行只读 Connector
- `externally_connectable` 仅允许 `https://styayur.github.io/terics/*`
- 一次性交接最大 2 MiB；超限自动下载 `.terics.json`

安装与验证见 [docs/browser-extension.md](docs/browser-extension.md)。

## Python Windows Desktop

- Python 3.12+ / Tkinter
- Playwright 独立浏览器与 profile
- 文件导入、`.terics.json`、ICS 导出
- 手动登录后只读提取
- 无 Google 原生同步、OAuth 或 Calendar API 依赖

```powershell
git clone https://github.com/styayur/terics.git
cd terics
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m playwright install chromium
python main.pyw
```

详见 [docs/desktop.md](docs/desktop.md)。

## 导入到日历应用

Terics 不再直接连接 Google Calendar。完成编辑后，在右上角菜单导出全部或选中事件的 `.ics`，再在你选择的日历应用中使用“导入”功能：

- Google Calendar：设置 → 导入和导出 → 选择 `.ics` 文件
- Apple Calendar / Outlook 等：使用各自的标准 ICS 导入入口

导出保留 UID、`SEQUENCE`、`RECURRENCE-ID`、`RRULE`、`VTIMEZONE` 与未知合法属性，便于重复导入时识别同一事件。各第三方应用的实际显示与去重行为由其自身实现决定；本项目只验证标准 ICS 输出，不声称已完成所有应用的网页端人工验收。历史 Google 同步说明见 [docs/google-calendar.md](docs/google-calendar.md)（已退役）。

## Connector 支持状态

| Adapter | 平台 | 状态 | 真实环境证据 |
|---|---|---|---|
| `whut-wisedu-jwapp` | 武汉理工大学 · Wisedu jwapp | **Verified（范围有限）** | 2026-2027-1 学生课表，42/42 页面课程块与 13/13 节次匹配 |
| `zf-jwglxt` | 正方 V8/V9 兼容 | Experimental | 合成/公共结构 fixture |
| `qiangzhi-dom` | 强智 DOM | Experimental | 公共结构 fixture |
| `qingguo-dom` | 青果 DOM/export | Experimental | 合成/公共结构 fixture |
| `wisedu-jwapp` | 通用金智 | Experimental | 合成 fixture，不继承 WHUT Verified |
| `generic-dom` | 通用 HTML 表格 | Experimental | 低置信 DOM 回退 |

WHUT 的 Verified 只代表已验收的 `2026-2027-1 student timetable layout`，不外推到其他学校、学期、页面或 API 版本。详见 [docs/whut-acceptance.md](docs/whut-acceptance.md)。

## 视觉证据

- [空工作台（rc.2 桌面 1440px）](docs/acceptance/v0.7.0-rc.2/after/rc2-empty-desktop.png)
- [信息对话框 · 使用](docs/acceptance/v0.7.0-rc.2/after/rc2-info-usage.png)
- [空工作台（rc.1 对照）](docs/acceptance/v0.7.0-rc.2/baseline/rc1-empty-desktop.png)
- [导入预览](docs/acceptance/v0.7.0-rc.2/after/rc2-import-preview.png)
- [周视图](docs/acceptance/v0.7.0-rc.2/after/rc2-week-desktop.png)
- [分组列表](docs/acceptance/v0.7.0-rc.2/after/rc2-list.png)
- [批量编辑确认](docs/acceptance/v0.7.0-rc.2/after/rc2-batch-confirm.png)
- [UID 冲突预览](docs/acceptance/v0.7.0-rc.2/after/ev-uid-conflict.png)
- [时区冲突阻止导出](docs/acceptance/v0.7.0-rc.2/after/ev-tz-conflict.png)
- [WKST 警告横幅](docs/acceptance/v0.7.0-rc.2/after/ev-wkst-banner.png)
- [移动端周视图](docs/acceptance/v0.7.0-rc.2/after/rc2-week-mobile.png)
- [移动端空工作台](docs/acceptance/v0.7.0-rc.2/after/rc2-empty-mobile.png)

性能与内存结果见 `docs/acceptance/v0.8.0/perf.json`；历史对比保留在 [docs/acceptance/v0.7.0-rc.2/perf](docs/acceptance/v0.7.0-rc.2/perf) 与 [docs/acceptance/v0.7.0](docs/acceptance/v0.7.0)。

## 测试

```powershell
npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run build:extension
npm run package:extension
npm run verify:extension
npm run test:consistency

.\.venv\Scripts\ruff.exe check python main.pyw
.\.venv\Scripts\python.exe -m pytest python/tests
python main.pyw --smoke-test
```

当前自动化结果、覆盖范围和未验证项见 [docs/testing.md](docs/testing.md) 和 [docs/v0.8.0-acceptance.md](docs/v0.8.0-acceptance.md)。

## 已知限制

- 复杂重复规则（非周频率、序列 `BYDAY` 整体平移等）会明确阻止或提示，而不是静默改写。
- 外部 ICS 的教师/备注只在结构化 `DESCRIPTION` 下可编辑；其他格式保持只读。
- 单文件 10 MiB、工作区 24 MiB；超出时拒绝导入或保存。
- 第三方日历应用的导入显示、去重与账户同步未做真实网页端人工验收，也**不属于** v0.8.0 发布门禁。
- 物理移动设备手势、虚拟键盘与屏幕阅读器人工走查未执行；自动化覆盖为 Chromium 移动视口/触摸模拟与 DOM 可访问性断言。
- 历史 WHUT 真实验收只对应已验证的学期与页面布局，不代表当前环境或所有学校可用。
- 不提供签名 EXE 或浏览器商店包。

## 文档

- [用户指南](docs/user-guide.md)
- [ICS 编辑与兼容](docs/ics-editing.md)
- [架构](docs/architecture.md)
- [界面设计系统](.interface-design/system.md)
- [输入格式](docs/formats.md)
- [测试](docs/testing.md)
- [v1.0.0 验收报告](docs/v1.0.0-acceptance.md)
- [兼容性矩阵](docs/compatibility.md)
- [维护政策](docs/maintenance.md)
- [备份与恢复](docs/backup-recovery.md)
- [v0.8.0 验收报告](docs/v0.8.0-acceptance.md)
- [发行说明（v0.8.0）](docs/release-notes-v0.8.0.md)
- [v0.7.0-rc.2 历史验收报告](docs/v0.7.0-rc.2-acceptance.md)
- [浏览器扩展](docs/browser-extension.md)
- [Python Desktop](docs/desktop.md)
- [日历导入说明（Google 同步已退役）](docs/google-calendar.md)
- [隐私](docs/privacy.md)
- [威胁模型](docs/threat-model.md)
- [数据流](docs/data-flow.md)
- [Connector 支持矩阵](docs/support-matrix.md)
- [第三方声明](THIRD_PARTY_NOTICES.md)

## English

**terics** is a local-first timetable workbench: import ICS files or exported registrar timetables, inspect and edit them by teaching week, and export standards-compliant ICS without uploading anything. The Web app is a static TypeScript/Vite SPA; the repository also contains a Manifest V3 Chrome/Edge extension and a Python 3.12+ Tkinter desktop app that share the same documented exchange format.

v1.0.0 Equilibrium is the long-term stable baseline: direct course-block drag with explicit instance/series scope, a local multi-semester archive, workspace schema `/2` with legacy read migration, and a two-action extension with an information center. After release the project is in maintenance mode for data correctness, security, supported-browser compatibility, supported SIS adaptation, blocking UX and build/release fixes only. Native Google Calendar sync remains retired; users import the exported standard ICS into the calendar app of their choice.

`v0.7.0-rc.2` remains the historical refinement candidate: a single-zone empty state, an information dialog behind the app-bar **i**, semantic merge fingerprints with explicit content conflicts, timezone/WKST safety, verified rc.1 workspace compatibility, and a ~10× faster stress import preview.

## License

MIT. See [LICENSE](LICENSE). Third-party sources and fixtures are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
