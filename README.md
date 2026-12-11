# terics · 课序

**本地优先的大学课表工作台。按教学周查看、直接编辑，导出标准 iCalendar。**

把教务系统导出的课表带进浏览器，在周视图里核对与改课，再导出 RFC 5545 的 `.ics` 或 `.terics.json`。解析、编辑与保存都发生在本地：没有账号、没有上传、没有遥测。

[![CI](https://github.com/styayur/terics/actions/workflows/ci.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/ci.yml)
[![Pages](https://github.com/styayur/terics/actions/workflows/pages.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/pages.yml)
[![Latest stable](https://img.shields.io/github/v/release/styayur/terics?label=stable&color=315b50)](https://github.com/styayur/terics/releases/latest)
[![License: MIT](https://img.shields.io/github/license/styayur/terics?color=315b50)](LICENSE)
[![CodeQL](https://img.shields.io/badge/CodeQL-enabled-315b50)](https://github.com/styayur/terics/security/code-scanning)

<img src="docs/assets/showcase/hero.webp" alt="terics v1.0.0 周视图工作台，第 3 教学周" width="100%">

| 当前稳定版 | 在线使用 | 下载 | 隐私 |
|---|---|---|---|
| [`v1.0.0` Equilibrium](https://github.com/styayur/terics/releases/tag/v1.0.0) | <https://styayur.github.io/terics/> | [Release 附件](https://github.com/styayur/terics/releases/latest) | 数据只留在当前浏览器；[隐私说明](docs/privacy.md) |

## 这是什么

Terics 面向需要把教务课表变成可靠日历文件的学生。它不替换教务系统，也不连接任何日历服务：

- **导入** ICS、CSV/TSV、HTML、XLSX 或 `.terics.json`，也可接收浏览器扩展从已登录教务页面提取的课表。
- **按教学周核对与编辑**：周视图、分组列表、冲突提示、课程与节次信息。
- **导出标准 ICS**：UID、`SEQUENCE`、`RECURRENCE-ID`、`RRULE`、`EXDATE`、`VTIMEZONE` 与未知合法属性尽量按原样保留，由你导入自己选择的日历应用。

## v1.0.0 能做什么

- **拖动改课**：把课程块拖到目标日期与节次。重复系列必须显式选择 **仅此次**（写入 `RECURRENCE-ID` 例外）或 **整个系列**，不会静默展平重复规则；操作可撤销。
- **学期档案**：在 IndexedDB 中保存多个学期，切换前自动保存；支持新建、重命名、归档/恢复、删除确认与完整 JSON 导出。
- **数据迁移**：工作区 schema 为 `terics.calendar.document/2`，可读取 v0.7/v0.8 的 `/1` 数据并在内存中校验迁移。
- **扩展信息中心**：扩展主界面只保留「下载本学期 ICS」与「在 terics 中打开」，版本、JSON 导出、更新检查与清除本地数据收进 **i**。
- **维护模式**：v1.0.0 是长期稳定基线，功能范围已冻结，见[维护政策](docs/maintenance.md)。

## 工作流演示

真实 v1.0.0 构建，示例学校、课程与教师均为虚构数据：导入 → 第 3 教学周 → 拖动改课 → 撤销 → 导出。

<img src="docs/assets/showcase/workflow.gif" alt="terics 工作流：导入 ICS、切换教学周、拖动改课、撤销并导出" width="100%">

| 编辑课程 | 拖动后选择作用范围 |
|---|---|
| <img src="docs/assets/showcase/workbench.webp" alt="选中课程并打开检查器" width="100%"> | <img src="docs/assets/showcase/drag-edit.webp" alt="移动重复课程时选择仅此次或整个系列" width="100%"> |

| 学期档案 | 浏览器扩展 |
|---|---|
| <img src="docs/assets/showcase/semester-archive.webp" alt="学期档案对话框，包含两个已保存学期" width="100%"> | <img src="docs/assets/showcase/extension-popup.webp" alt="扩展 popup 显示提取报告与教学周" width="320"> |

## 如何工作

```text
ICS / CSV / HTML / XLSX / .terics.json / 扩展交接
→ 合并预览（新增 / 重复 / UID 冲突）
→ 周视图或分组列表（按教学周）
→ 编辑、拖动改课、分组、删除（可撤销）
→ 导出全部或选中事件 .ics / 保存工作区
```

Web 端是静态 TypeScript + Vite 单页应用，部署在 GitHub Pages；工作区保存在 IndexedDB，也可另存为 `.terics.json`。扩展是 Manifest V3，仅在用户点击后对当前已登录页面执行一次读取。Python 桌面端共享同一交换格式。

## 支持格式

| 方向 | 格式 |
|---|---|
| 导入 | `.ics`、`.terics.json`、工作区 `.json`、`.csv` / `.tsv`、`.html` / `.htm`、`.xlsx` |
| 导出 | `.ics`（RFC 5545）、`.terics.json`、工作区 JSON |

字段、配额与限制见 [docs/formats.md](docs/formats.md)；ICS 编辑语义见 [docs/ics-editing.md](docs/ics-editing.md)。

## 隐私与安全

- 没有账号、云端同步或遥测；导入内容不会上传。
- 扩展只申请 `activeTab`、`scripting`、`storage`，没有 `host_permissions`、Cookie 权限或远程代码，且只在你点击后读取当前页面。
- 导出的 ICS 由你手动导入第三方日历，第三方网页端的显示与去重不在验收范围内。
- 威胁模型与数据流：[docs/threat-model.md](docs/threat-model.md)、[docs/data-flow.md](docs/data-flow.md)。

## 下载与安装

| 形态 | 获取方式 |
|---|---|
| Web 工作台 | 直接打开 <https://styayur.github.io/terics/>，无需安装 |
| Web 离线包 | Release 附件 `terics-web-v1.0.0.zip` |
| Chrome / Edge 扩展 | Release 附件 `terics-extension-v1.0.0.zip`，解压后在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式并「加载已解压的扩展程序」；详见 [docs/browser-extension.md](docs/browser-extension.md) |
| Python 桌面（Windows 10/11，Python 3.12） | Release 附件 `terics-python-v1.0.0.zip`；详见 [docs/desktop.md](docs/desktop.md) |
| 校验 | Release 附件 `SHA256SUMS.txt` |

从源码运行：`npm ci && npm run build` → `npm run preview`；测试见 [docs/testing.md](docs/testing.md)。

## 架构

```text
src/        TypeScript 工作台（解析、文档模型、周视图、编辑、导出）
extension/  Manifest V3 扩展（显式提取、双主操作、信息中心）
python/     Python 3.12 Tkinter 桌面端与共享 connector
docs/       用户、架构、格式、兼容性与验收证据
```

契约与边界见 [docs/architecture.md](docs/architecture.md)。Web 与 Python 共享 `schema 2.0` 课表交换格式；ICS 往返以 RFC 5545 为准。

## 兼容与限制

- **Web**：Chromium 桌面（Windows 与 Linux CI）为已验证环境；Edge、Firefox、Safari 与物理移动设备未实测，不作支持声明。
- **扩展**：Edge 解压加载已在 Windows CI 验证；Chrome 品牌版解压加载在 v1.0.0 未实测。真实教务提取仅对已验收的 WHUT 2026-2027-1 页面布局给出有限验证。
- **桌面**：Windows 10/11 + Python 3.12 源码运行；不提供签名可执行文件。
- 第三方日历网页端的导入显示与去重行为不在自动化验收范围内。

完整矩阵：[docs/compatibility.md](docs/compatibility.md)；适配器状态：[docs/supported-schools.md](docs/supported-schools.md)。

## 维护模式

v1.0.0 发布后进入维护模式：只接受安全、数据正确性、受支持浏览器兼容、已支持教务适配、阻塞性 UX 与构建/发行修复；不承诺新功能。Google Calendar 原生同步已于 v0.8.0 退役，历史说明保留在 [docs/google-calendar.md](docs/google-calendar.md)。

## 文档

- [文档总览](docs/README.md)：按使用者、开发者与维护者组织
- [用户指南](docs/user-guide.md) · [架构](docs/architecture.md) · [测试](docs/testing.md)
- [v1.0.0 发行说明](docs/release-notes-v1.0.0.md) · [v1.0.0 验收](docs/v1.0.0-acceptance.md) · [变更日志](CHANGELOG.md)
- [展示层审计与资产](docs/showcase/audit.md)

## 参与贡献

Issue 与 PR 使用合成或去标识化数据，不要提交真实学生信息、账号或捕获会话。范围与验证要求见 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## English

**terics** is a local-first university timetable workbench. Import ICS or exported registrar timetables, verify and edit by teaching week, then export standards-compliant iCalendar. The Web app is a static TypeScript/Vite SPA; the repository also ships a Manifest V3 browser extension and a Python 3.12 Tkinter desktop app sharing the same schema 2.0 exchange format.

- Current stable: **v1.0.0 «Equilibrium»** (maintenance mode).
- Live demo: <https://styayur.github.io/terics/> · Downloads: [Releases](https://github.com/styayur/terics/releases/latest).
- Drag-to-edit with explicit “this occurrence / whole series” scope, local semester archive, RFC 5545 export.
- No account, upload or telemetry. The product does not connect to calendar services; you import the exported ICS yourself.
- Docs: [docs/README.md](docs/README.md) · Compatibility: [docs/compatibility.md](docs/compatibility.md)

## License

[MIT](LICENSE) © styayur
