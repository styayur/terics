# Testing

## 原则

terics 不通过删除失败用例、跳过测试或伪造外部验收来通过发布门禁。外部账号不可用时，报告明确区分：

- 自动化单元/集成测试
- 本地真实浏览器测试
- 真实学校登录提取
- 真实 Google OAuth / Calendar 写入
- Google Calendar 网页端人工核验

所有测试数据均为合成或脱敏 fixture。

## 自动化命令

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
npm run audit:licenses
npm run audit:python-licenses

.\.venv\Scripts\ruff.exe check python main.pyw
.\.venv\Scripts\python.exe -m pytest python/tests
python main.pyw --smoke-test
```

本机 Vitest 为 jsdom 环境，创建开销较大；完整套件使用 `--no-file-parallelism` 更稳定，避免 Windows 上 worker 启动超时。

## v0.7.0-rc.2 本地结果 — 2026-12-06

| Suite | Result |
|---|---|
| TypeScript check | **passed** |
| Vitest | **156 passed**（30 files） |
| Playwright Web E2E | **27 passed**（desktop Chromium；含空状态交互、信息弹窗键盘、移动端触摸/视口） |
| Production build | **passed**（Vite 8.4.0） |
| Python pytest | **33 passed** |
| Cross-language consistency | **6 fixtures / 318 events passed** |
| Windows Edge smoke | **passed**（extension 0.7.0-rc.2、opaque handoff、external claim、replay rejected） |
| Python Tkinter smoke | **passed** |
| Ruff | **passed** |
| NPM / Python license audits | **passed**（197 npm packages / 50 Python distributions） |
| 1440px / 768px / 390px / 320px visual audit | **passed**，无页面横向溢出，无 console error |

rc.2 新增覆盖：语义指纹去重（忽略 SEQUENCE/DTSTAMP/属性顺序）、内容冲突（地点/教师/描述）、同批次冲突、系列+例外冲突单元与改名 UID 映射、VTIMEZONE 等价与冲突阻止导出、真实 WKST/COUNT、非法 WKST 与序号 BYDAY 整条拒绝及警告横幅、真实 rc.1 工作区/`.terics.json` 升级、批量原子性、ICS 折行回归、适配器节次/学期保留、空状态点击/拖放/键盘、信息弹窗三个页签与键盘/焦点恢复。

这些结果不包含真实 WHUT 登录、真实 Google OAuth 或 Calendar 网页端人工验收。同机性能对比见 [docs/v0.7.0-rc.2-acceptance.md](v0.7.0-rc.2-acceptance.md) 与 `docs/acceptance/v0.7.0-rc.2/perf`。

## v0.7 覆盖范围

### 文档与往返

- ICS 原始行树解析、折行/CRLF、非法属性、多个 VCALENDAR、嵌套深度
- UID 缺失补齐、重复 UID、VTIMEZONE 等价判断与真实冲突阻止导出
- `WKST` 周界、非法 `WKST`/序号 `BYDAY` 整条拒绝与警告呈现
- 未编辑属性逐行保留：RRULE、RDATE、EXDATE、RECURRENCE-ID、VALARM、SEQUENCE、DESCRIPTION、`X-*`
- VTODO/VJOURNAL/VFREEBUSY 与未知组件保留
- 全天事件、UTC 事件、显示时区不改写 TZID
- 导出全部 / 导出选中，选中模式省略非事件组件的提示

### 导入与合并

- CSV / HTML / XLSX 单批预览与混合导入
- 多个 ICS 一次导入为多个来源
- 原始字节哈希重复导入跳过
- 语义指纹重复事件（忽略 SEQUENCE/DTSTAMP/属性顺序）跳过
- UID 冲突按开始时间/内容区分，跳过/替换/重命名；同批次冲突同规则；替换后空来源清理
- 系列与例外作为一个冲突单元，改名保持 UID 映射
- 同名课程隔离，不自动合并
- 工作区 JSON 保存/重开、来源备份下载路径
- 扩展 hash fragment 与 opaque handoff

### 编辑与历史

- 单个字段编辑、地点清空、SEQUENCE 递增
- 批量编辑与影响确认、原子失败
- 结构化 DESCRIPTION 教师/备注；非结构化只读并阻止
- 课程组新建/调整/移出
- 删除影响、取消/恢复、撤销/重做
- 键盘选择、删除、Escape、Ctrl+Z/Y/S/O
- 空状态：点击/Enter/Space 打开文件选择器、多文件拖放预览、320px 无横向溢出
- 信息弹窗：三个页签、方向键/Home/End、Escape 关闭与焦点恢复、恶意文本不执行
- rc.1 真实工作区与旧 Schema 2.0 文件升级打开，课程组/原始备份保留

### 安全

- HTML 导入清洗：脚本、`onerror`、img/iframe 探针不执行、不请求
- ICS 摘要注入 `<img onerror>` 保持惰性
- 超过 10 MiB 的 ICS 在解析前拒绝
- 移动端无页面横向溢出、底部抽屉尺寸
- Google 未配置状态与 URL 协议校验

### 已知未覆盖

- 物理 Android/iOS 设备手势与虚拟键盘
- 屏幕阅读器（NVDA/VoiceOver）人工走查
- 真实第三方日历（Google/Outlook/Apple）导入后的网页端显示
- 大规模 ICS 的长时间内存曲线与 GC 行为
- 真实学校登录回归与 OAuth 写入

## Python 测试范围

- 三类文件格式与编码
- XLSX ZIP/XML 资源防护
- v2 Schema 与 ICS
- Google OAuth 未配置状态
- Google event camelCase/legacy 属性
- manual edit conflict
- exact courseId Calendar removal
- browser connector bridge、GUI smoke
- 与 TypeScript 的一致性 fixture

## 跨语言一致性

`npm run test:consistency` 使用相同 fixture 比较 TypeScript 与 Python 的会议/事件数量、UID、日期、时间、时区和周末/跨月边界。任何不一致都视为失败。

## Edge 扩展 smoke

`npm run test:extension-install:edge` 在 Windows Microsoft Edge 中加载未打包扩展，验证 MV3 service worker、popup、权限、sanitized fixture、handoff URL 不含 payload、`chrome.storage` pending record、外部领取和 replay 拒绝。该 smoke 使用本地 fixture，不等同于真实学校登录验收。

## 外部验收状态

| 项目 | 状态 | 说明 |
|---|---|---|
| WHUT 2026-2027-1 历史验收 | Passed（基线） | 42/42 页面课程块，13/13 节次，242 事件；见 `docs/whut-acceptance.md` |
| v0.7.0 WHUT 真实登录回归 | Blocked | 当前环境没有可用的 WHUT 登录会话 |
| Google OAuth 真实授权 | Blocked | 未配置 OAuth Client，未获得测试账户授权 |
| Google Calendar 完整学期写入 | Blocked | 需要独立测试日历 |
| Calendar 重复同步 / Update / Skip | Blocked | 需要真实 Calendar 环境 |
| 整门课程 Calendar 删除 | Blocked | 需要真实测试日历与网页核验 |
| Google Calendar 网页端核验 | Blocked | 不得以 API 200 或 mock 代替 |
| ICS 导入 Google Calendar 网页端 | Not verified | 需要用户账号环境 |
| 物理移动设备 | Not verified | 仅 Chromium 移动视口/触摸模拟 |

## CI

`.github/workflows/ci.yml` 在 Linux 上运行 TypeScript、Python、跨语言一致性与 Chromium E2E。Windows Edge smoke 需在 Windows 本地/自托管环境运行，不作为 Linux CI 的替代证据。

最终 CI 链接、提交 SHA 与 Pages 部署记录在发行说明和交付报告中。
