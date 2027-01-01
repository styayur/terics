# Testing

## 原则

terics 不通过删除失败用例、跳过测试或伪造外部验收来通过发布门禁。报告使用统一状态：

`PASS` · `FAIL` · `NOT_TESTED` · `HISTORICALLY_VERIFIED` · `OUT_OF_SCOPE`

所有测试数据均为合成或脱敏 fixture。v1.0.0 延续项目内自动化工程验证 + 公开发行验证；真实学校账号、第三方日历网页 UI、物理设备与屏幕阅读器人工走查不作为 Stable 阻塞项，并保持 `NOT_TESTED`/`HISTORICALLY_VERIFIED`，绝不改写为 `PASS`。

## 自动化命令

在 Windows 上准备 Node.js 22.12 或更高版本及带 Tkinter 的 Python 3.12。从仓库根目录打开 PowerShell，在同一窗口中运行以下命令。已有虚拟环境时可跳过创建步骤。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
$env:PYTHONPATH = "python"

npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run security:test
npm run build:extension
npm run package:extension
npm run verify:extension
npm run test:consistency
npm run audit:licenses
npm run audit:python-licenses

.\.venv\Scripts\ruff.exe check python main.pyw
.\.venv\Scripts\python.exe -m pytest python/tests
python main.pyw --smoke-test
```

本机 Vitest 为 jsdom 环境，创建开销较大；完整套件使用 `--no-file-parallelism` 更稳定，避免 Windows 上 worker 启动超时。

## v1.0.0 本地结果 — 2026-12-11

| Suite | Result |
|---|---|
| TypeScript check | **passed** |
| Vitest | **183 passed**（32 files；含拖动、边界、工作区兼容、扩展错误分类） |
| Playwright Web E2E | **40 passed**（desktop Chromium；含拖动改课、学期档案、视觉/窄屏/移动端布局、键盘焦点、DOM 可访问性） |
| Production build | **passed**（Vite 8.4.0） |
| Python pytest | **27 passed** |
| Ruff / compileall | **passed** |
| Cross-language consistency | **6 fixtures / 318 events passed** |
| Extension build/package/verify | **passed**（v1.0.0，6 files） |
| Extension install + handoff (bundled Chromium) | **passed**；版本/信息中心/MV3 worker/handoff URL/外部领取/replay 拒绝 |
| Extension install + handoff (branded Chrome 159 / Edge) | Chrome：`NOT_TESTED`（浏览器策略禁止命令行加载未打包扩展）；Edge：由 Windows CI job 验证 |
| NPM / Python license audits | **passed**（197 npm packages / 17 Python distributions） |
| Dependency security test | **passed**（0 known vulnerabilities） |
| Performance/memory vs v0.8.0 | **PASS**；见 `docs/acceptance/v1.0.0/perf.json` |
| Visual/a11y artifacts | desktop / narrow / mobile / archive dialog 截图 与 DOM 断言通过 |

v1.0.0 新增覆盖：课程块拖动（standalone / instance / series、同位置拒绝、全天拒绝、取消块不可拖动）、跨年与午夜结束、闰日、跨来源重复 UID、学期档案保存/切换/重命名/归档/恢复/导出/删除、切换前自动保存、刷新后恢复、schema `/2` 与 `/1` 迁移、IDB v2 升级、扩展空结果/部分解析阻断、错误恢复路径、信息中心版本一致性。

## v0.8.0 本地结果 — 2026-12-10

| Suite | Result |
|---|---|
| TypeScript check | **passed** |
| Vitest | **164 passed**（29 files） |
| Playwright Web E2E | **31 passed**（desktop Chromium；含 Cadence 编辑、键盘/触摸模拟、DOM 可访问性断言） |
| Production build | **passed**（Vite 8.4.0） |
| Python pytest | **27 passed** |
| Cross-language consistency | **6 fixtures / 318 events passed** |
| Extension build/package/verify | **passed**（v0.8.0，6 files） |
| Python Tkinter smoke | **passed** via pytest |
| Ruff / compileall | **passed** |
| NPM / Python license audits | **passed**（197 npm packages / 17 Python distributions） |
| Dependency security test | **passed** |
| Performance/memory | **passed**；见 `docs/acceptance/v0.8.0/perf.json` |

v0.8.0 新增覆盖：单次 `RECURRENCE-ID` 例外、整系列平移、`EXDATE` 删除不复活、整系列删除、取消、补课新 UID、作息重算、学期迁移、来源恢复、作息制度增删/校验/持久化、范围选择器、对话框连续切换、按钮可访问名称与 `aria-expanded` 状态。

## v0.8.0 覆盖范围

### 日历正确性

- ICS 原始行树解析、折行/CRLF、非法属性、多个 VCALENDAR、嵌套深度
- UID 缺失补齐、重复 UID、VTIMEZONE 等价判断与真实冲突阻止导出
- `WKST` 周界、非法 `WKST`/序号 `BYDAY` 整条拒绝与警告呈现
- 未编辑属性逐行保留：RRULE、RDATE、EXDATE、RECURRENCE-ID、VALARM、SEQUENCE、DESCRIPTION、`X-*`
- VTODO/VJOURNAL/VFREEBUSY 与未知组件保留
- 全天事件、UTC 事件、显示时区不改写 TZID
- 单次编辑创建例外且主事件不变；生成实例删除后导出/重解析不再出现
- 取消写入 `STATUS:CANCELLED`；补课使用新 UID；系列平移同步移动例外
- 学期迁移保留相对周次偏移；恢复原始导入重建来源

### 导入、合并与兼容

- CSV / HTML / XLSX 单批预览与混合导入
- 多个 ICS 一次导入为多个来源
- 原始字节哈希重复导入跳过
- 语义指纹重复事件（忽略 SEQUENCE/DTSTAMP/属性顺序）跳过
- UID 冲突按开始时间/内容区分，跳过/替换/重命名；同批次冲突同规则
- 系列与例外作为一个冲突单元，改名保持 UID 映射
- 工作区 JSON 保存/重开、来源备份下载路径
- 扩展 hash fragment 与 opaque handoff
- rc.1 真实工作区与旧 Schema 2.0 文件升级打开

### 编辑与历史

- 单个字段编辑、地点清空、SEQUENCE 递增
- 批量编辑与影响确认、原子失败
- 结构化 DESCRIPTION 教师/备注；非结构化只读并阻止
- 课程组新建/调整/移出
- 时间调整（日期/平移/起止时间/按作息重算）与范围选择
- 取消、补课、单次删除、整系列删除、学期迁移、来源恢复
- 作息制度编辑、重叠校验、持久化
- 撤销/重做、键盘选择、删除、Escape、Ctrl+Z/Y/S/O
- 空状态：点击/Enter/Space、多文件拖放预览、320px 无横向溢出
- 信息弹窗三页签、方向键/Home/End、Escape 与焦点恢复

### 安全与可访问性

- HTML 导入清洗：脚本、`onerror`、img/iframe 探针不执行、不请求
- ICS 摘要注入 `<img onerror>` 保持惰性
- 超过 10 MiB 的 ICS 在解析前拒绝
- 无 Google/OAuth 菜单、无第三方日历请求，所有导航保持本地
- 移动端无页面横向溢出、底部抽屉尺寸、触摸编辑
- 自动化可访问性：`lang`、`main` landmark、跳转链接焦点、tablist/toolbar 语义、可访问名称、`aria-expanded`、原生 dialog 标题与 Escape 关闭
- 对话框连续打开不会因旧 `close` 事件清空新内容

### 已知未覆盖（NOT_TESTED）

- 物理 Android/iOS 设备手势与虚拟键盘
- 屏幕阅读器（NVDA/VoiceOver）人工走查
- 真实第三方日历（Google/Outlook/Apple）导入后的网页端显示与去重
- 大规模 ICS 的长时间内存曲线与 GC 行为（仅做过压力轮次快照）
- 当前环境的真实学校登录回归

## Python 测试范围

- 三类文件格式与编码
- XLSX ZIP/XML 资源防护
- v2 Schema 与 ICS
- browser connector bridge、GUI smoke
- 与 TypeScript 的一致性 fixture
- Google 同步模块、OAuth 与 Calendar API 测试已随功能退役删除

## 跨语言一致性

`npm run test:consistency` 使用相同 fixture 比较 TypeScript 与 Python 的会议/事件数量、UID、日期、时间、时区和周末/跨月边界。任何不一致都视为失败。

## Edge 扩展 smoke

`npm run test:extension-install:edge` 在 Windows Microsoft Edge 中加载未打包扩展，验证 MV3 service worker、popup、权限、sanitized fixture、自动学期识别、handoff URL 不含 payload、`chrome.storage` pending record、外部领取和 replay 拒绝。该 smoke 使用本地 fixture，不等同于真实学校登录验收；该 Windows 测试必须在 Windows runner 上执行。

## 线上 Pages 回归

发布后以 `PLAYWRIGHT_BASE_URL=https://styayur.github.io/terics/ npx playwright test` 对 GitHub Pages 运行同一套 Chromium E2E，也可通过 GitHub Actions 的 `Live Pages regression`（`workflow_dispatch`）在干净 runner 上执行。`playwright.config.ts` 在目标地址不以 `http://127.0.0.1:4173` 开头时跳过本地构建与 webServer；`gotoApp` 与同源断言基于实际页面地址，因此同一套用例既能跑本地 `127.0.0.1:4173`，也能跑 Pages 子路径。远程模式使用 90 秒测试 / 20 秒断言超时以容忍公网延迟，本地保持 30 秒 / 5 秒。线上回归覆盖应用功能与“无外部请求”，但不是第三方日历、物理设备或屏幕阅读器人工验收。

## 外部验收状态

| 项目 | 状态 | 说明 |
|---|---|---|
| WHUT 2026-2027-1 历史验收 | `HISTORICALLY_VERIFIED` | 42/42 页面课程块，13/13 节次，242 事件；见 `docs/whut-acceptance.md`；不代表当前环境回归 |
| 真实学校登录回归（v0.8.0） | `NOT_TESTED` | 新政策下不作为 Stable 门禁 |
| Edge 扩展自动安装与交接 | `PASS` | Windows runner 的 `extension-edge` job 通过；自动化安装不等同物理设备验收 |
| Chrome 扩展自动安装与交接 | `NOT_TESTED` | 品牌 Chrome 159 策略禁止命令行加载未打包扩展；v1.0.0 未执行开发者模式人工安装 |
| Google OAuth / Calendar 写入/删除/网页端 | `OUT_OF_SCOPE` | 功能已退役，测试已删除并记录原因 |
| 第三方日历导入网页端显示 | `NOT_TESTED` | 只验证标准 ICS 输出；不声称全应用兼容验收 |
| 物理移动设备 | `NOT_TESTED` | 仅 Chromium 移动视口/触摸模拟 |
| 屏幕阅读器人工走查 | `NOT_TESTED` | 自动化 DOM 可访问性断言不等同人工走查 |

## CI

`.github/workflows/ci.yml` 在 Linux 上运行 TypeScript、Python、跨语言一致性与 Chromium E2E；Windows runner 运行 Edge 扩展 smoke；CodeQL 由 GitHub 仓库默认设置（Code Scanning）扫描 JavaScript/TypeScript、Python 与 Actions。平台专属测试必须在对应 runner 上执行，Linux Codespace 结果不作为 Windows 原生证据。

最终 CI 链接、提交 SHA 与 Pages 部署记录在发行说明和交付报告中。
