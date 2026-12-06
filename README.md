# terics · 课序

**本地优先的课表工作台 · local-first timetable workbench**

把学校导出的 ICS、CSV/HTML/XLSX，或扩展交接的课表带进浏览器，按教学周查看、直接编辑，再导出标准 `.ics` 或 `.terics.json`。没有账号、没有上传、没有遥测；原始文件保留在工作区中。

[![CI](https://github.com/styayur/terics/actions/workflows/ci.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/ci.yml)
[![Pages](https://github.com/styayur/terics/actions/workflows/pages.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/pages.yml)
[![Release](https://img.shields.io/github/v/release/styayur/terics?include_prereleases)](https://github.com/styayur/terics/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

- **Web 工作台**：<https://styayur.github.io/terics/>
- **Repository**：<https://github.com/styayur/terics>
- **当前候选版本** `v0.7.0-rc.2`（Refinement）
- **发行说明**：[docs/release-notes-v0.7.0-rc.2.md](docs/release-notes-v0.7.0-rc.2.md)
- **验收报告**：[docs/v0.7.0-rc.2-acceptance.md](docs/v0.7.0-rc.2-acceptance.md)（rc.1 报告保留为 [docs/v0.7.0-acceptance.md](docs/v0.7.0-acceptance.md)）

> `v0.7.0-rc.2` 是 v0.7.0 工作台形态的收敛候选版：界面去噪、ICS 语义合并、时区/WKST 安全、rc.1 兼容与导入性能。真实 Google OAuth、真实 Calendar 网页端写入和真实学校登录回归仍缺少外部账号环境，不能标记为已通过；Stable 继续受这些门槛约束。

## v0.7.0-rc.2 收敛

RC.2 不扩展功能范围，只收敛 RC.1：

1. **空工作台去噪**：只剩一个居中的导入区（点击、多文件拖放、Enter/Space、触摸），格式说明收缩为一行；品牌标签、版本/状态、常驻流程文案和原则列表移出首屏。
2. **信息入口收敛**：应用栏的圆圈 i 打开原生对话框，分「当前工作区 / 使用 / 关于」三页，支持方向键、Home/End、Escape 与焦点恢复；版本只在关于页出现。
3. **ICS 语义合并**：忽略 `SEQUENCE`/`DTSTAMP`/属性顺序的比较指纹；同 UID 不同地点/教师/描述判为内容冲突，必须显式跳过、替换或重命名；系列与例外是一个冲突单元，改名保持 UID 映射。
4. **时区与重复规则安全**：`VTIMEZONE` 定义冲突默认阻止导出并要求明确选择；真实 `WKST` 与 `COUNT` 展开生效，非法 `WKST`/序号 `BYDAY` 整条规则拒绝并通过警告横幅 + 提示弹窗呈现。
5. **rc.1 兼容与性能**：真实 rc.1 工作区、`.terics.json` 与 Schema 2.0 文件可直接打开；ICS 折行重写后 3,840 事件压力预览 2,645 → 267 ms（同机同浏览器），压力后 JS 堆 133.7 → 55.5 MB。

## v0.7.0 重点

1. **课表优先的 Web 工作台**：首页只有一个导入入口。导入成功后直接进入周视图，不再有常驻流程侧栏、巨大导出面板或营销式首屏。
2. **ICS 成为核心文档**：每个数据源保存原始内容行，未编辑的属性按原样导出。保留 UID、DTSTART/DTEND/DURATION、TZID/VTIMEZONE、RRULE/RDATE/EXDATE、RECURRENCE-ID、VALARM、DESCRIPTION、SEQUENCE、`X-*` 以及未知合法组件。
3. **多文件合并与幂等导入**：最多 8 个来源；文件哈希相同的重复导入直接跳过；重复 UID 可选择跳过、替换或重命名，不会静默覆盖；同名课程默认隔离，不按标题自动合并。
4. **对象式编辑**：点击选中、双击课程结构、多选、右键菜单、键盘操作与触屏操作等价；批量改名/地点/教师/备注/删除，保存前显示影响范围，全部可撤销/重做。
5. **教学周工作台**：12 节固定行高的七日周视图、教学周标尺、全天事件条、冲突提示和分组列表；移动端使用底部操作栏与底部抽屉。
6. **本地持久化**：工作区保存在 IndexedDB；可另存/重开 `.terics.json` 工作区文件。关闭页面不会丢失已导入内容。
7. **可选的旧入口**：教务网址识别、Google Calendar 同步和学期/节次设置收进按需菜单，不干扰日常编辑。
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
- 学期开始、教学周数、显示时区、提醒时间在设置中按需调整
- 教学周标尺、七日周视图、全天事件、冲突横幅
- 列表按来源/课程/上课系列分组，可展开每次发生
- 事件详情面板（桌面右侧，移动端底部抽屉）
- 选中操作栏：编辑、分组、导出选中、删除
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
- **删除**：显示涉及事件数、日期范围和课程组；原子提交，支持撤销。
- **重复系列**：本版本编辑整条系列；单次发生编辑、按周编辑和调课裁剪推迟到 v0.8.0，界面会明确提示。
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
- Google Calendar 同步必须预览、确认，并保留手动修改保护；未配置 OAuth 时直接禁用。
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
- Google installed-app OAuth + 系统 keyring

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

## Google Calendar

Web 使用 Google Identity Services Token Model；access token 只在内存，页面隐藏时撤销。Python 使用 installed-app OAuth，refresh token 在系统 keyring。

- Scopes：`calendar.events`、`calendar.app.created`、`calendar.calendarlist.readonly`
- 不请求 Gmail、通讯录或邮件
- 目标日历必须显式选择并可看到名称/ID
- 预览 Create / Update / Skip / Conflict / Delete
- 空课表禁止批量删除，删除需额外确认
- 检测到托管事件被手动修改时跳过覆盖

真实账号授权与网页端验收不能由 mock 代替。清单见 [docs/google-calendar.md](docs/google-calendar.md)。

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

性能对比见 [docs/acceptance/v0.7.0-rc.2/perf](docs/acceptance/v0.7.0-rc.2/perf)；rc.1 的完整截图保留在 [docs/acceptance/v0.7.0](docs/acceptance/v0.7.0)。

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

当前自动化结果、覆盖范围和未验证项见 [docs/testing.md](docs/testing.md) 和 [docs/v0.7.0-rc.2-acceptance.md](docs/v0.7.0-rc.2-acceptance.md)。

## 已知限制

- 复杂重复规则编辑（单次发生、BYDAY 组合调整、跨学期迁移）推迟到 v0.8.0；当前会明确提示而不是静默改写。
- 外部 ICS 的教师/备注只在结构化 `DESCRIPTION` 下可编辑；其他格式保持只读。
- 单文件 10 MiB、工作区 24 MiB；超出时拒绝导入或保存。
- 真实 Google OAuth、完整学期 Calendar 写入、重复同步、Update/Skip、删除和网页端核验仍未完成。
- 真实 WHUT 登录回归需要可用账号环境；已完成的历史验收不代表当前会话可用。
- 不提供签名 EXE 或浏览器商店包。

## 文档

- [用户指南](docs/user-guide.md)
- [ICS 编辑与兼容](docs/ics-editing.md)
- [架构](docs/architecture.md)
- [界面设计系统](.interface-design/system.md)
- [输入格式](docs/formats.md)
- [测试](docs/testing.md)
- [v0.7.0 验收报告（rc.1）](docs/v0.7.0-acceptance.md)
- [v0.7.0-rc.2 验收报告](docs/v0.7.0-rc.2-acceptance.md)
- [发行说明（rc.2）](docs/release-notes-v0.7.0-rc.2.md)
- [浏览器扩展](docs/browser-extension.md)
- [Python Desktop](docs/desktop.md)
- [Google Calendar](docs/google-calendar.md)
- [隐私](docs/privacy.md)
- [威胁模型](docs/threat-model.md)
- [数据流](docs/data-flow.md)
- [Connector 支持矩阵](docs/support-matrix.md)
- [第三方声明](THIRD_PARTY_NOTICES.md)

## English

**terics** is a local-first timetable workbench: import ICS files or exported registrar timetables, inspect and edit them by teaching week, and export standards-compliant ICS without uploading anything. The Web app is a static TypeScript/Vite SPA; the repository also contains a Manifest V3 Chrome/Edge extension and a Python 3.12+ Tkinter desktop app that share the same documented exchange format.

v0.7.0 reorganizes the product around the calendar document: multi-source imports with duplicate and UID-conflict handling, reversible batch edits, teaching-week and grouped-list views, IndexedDB persistence, and lossless round-trips for unedited ICS properties. Account-free, telemetry-free and offline-first remain invariants.

`v0.7.0-rc.2` is a refinement of that candidate: a single-zone empty state, an information dialog behind the app-bar **i**, semantic merge fingerprints with explicit content conflicts, timezone/WKST safety, verified rc.1 workspace compatibility, and a ~10× faster stress import preview.

## License

MIT. See [LICENSE](LICENSE). Third-party sources and fixtures are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
