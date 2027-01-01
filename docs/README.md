# terics 文档总览

[最新稳定版](https://github.com/styayur/terics/releases/latest) · [v1.0.1 维护说明](release-notes-v1.0.1.md) · 维护基线 `v1.0.0 — Equilibrium`
在线工作台：<https://styayur.github.io/terics/> · 返回 [README](../README.zh-CN.md)。

历史版本见 [GitHub Releases](https://github.com/styayur/terics/releases)。

## 使用者

| 文档 | 内容 |
|---|---|
| [用户指南](user-guide.md) | 导入、预览、周视图、编辑、导出与设置 |
| [支持格式](formats.md) | ICS、CSV/TSV、HTML、XLSX、`.terics.json` 与配额限制 |
| [备份与恢复](backup-recovery.md) | IndexedDB 工作区、JSON 导出与恢复路径 |
| [浏览器扩展](browser-extension.md) | 安装、提取课表、下载 ICS、交给工作台与故障处理 |
| [Python 桌面](desktop.md) | Windows 安装、文件导入、直接提取与 CLI |
| [隐私](privacy.md) · [威胁模型](threat-model.md) | 本地数据边界、扩展权限与信任假设 |
| [兼容性](compatibility.md) | 浏览器、平台与格式的验收状态与限制 |
| [已支持学校](supported-schools.md) | 适配器验证范围；WHUT 仅限已验收页面布局 |
| [Google 同步退役说明](google-calendar.md) | v0.8.0 起的历史记录，不是当前功能 |

## 开发者

| 文档 | 内容 |
|---|---|
| [架构](architecture.md) | Web、扩展、桌面端的模块与稳定契约 |
| [数据流](data-flow.md) | 导入、规范化、持久化与导出 |
| [ICS 编辑](ics-editing.md) | UID、`RECURRENCE-ID`、`EXDATE`、`SEQUENCE` 与往返语义 |
| [旧数据迁移](legacy-migration.md) | `/1` → `terics.calendar.document/2` |
| [Connector SDK](connector-sdk.md) · [Connectors](connectors.md) | 适配器接口与现有实现 |
| [适配器开发](adapter-development.md) | 选择器、验证与 fixture 要求 |
| [测试](testing.md) · [支持矩阵](support-matrix.md) | 单元、E2E、扩展与平台验证命令 |

## 维护者

| 文档 | 内容 |
|---|---|
| [维护政策](maintenance.md) | v1.0.0 维护模式的范围与响应边界 |
| [兼容性](compatibility.md) | 发布前必须保持的受支持环境 |
| [v1.0.0 验收](v1.0.0-acceptance.md) | 维护基线的验收证据 |
| [v0.8.0 验收](v0.8.0-acceptance.md) · [WHUT 验收](whut-acceptance.md) | 历史证据，保留原始结论 |
| [v1.0.0 发行说明](release-notes-v1.0.0.md) · [变更日志](../CHANGELOG.md) | 发行内容与历史 |
| [贡献指南](../CONTRIBUTING.md) · [安全政策](../SECURITY.md) | 提交、验证与漏洞报告 |

## 证据约定

本仓库使用 `PASS`、`FAIL`、`NOT_TESTED`、`HISTORICALLY_VERIFIED`、`OUT_OF_SCOPE` 表达验收状态。缺失证据不会被写成 `PASS`；平台相关测试只在其真实环境中有效。展示用示例课表均为虚构 fixture，不含真实学生数据。
