# Terics · 课序

把大学课表转换成日历文件。在浏览器中按教学周核对、拖动改课，再导出 iCalendar，课表无需上传。

[打开工作台](https://styayur.github.io/terics/) · [下载](https://github.com/styayur/terics/releases/latest) · [English](README.md)

[![CI](https://github.com/styayur/terics/actions/workflows/ci.yml/badge.svg)](https://github.com/styayur/terics/actions/workflows/ci.yml)
[![Latest stable](https://img.shields.io/github/v/release/styayur/terics?label=stable&color=315b50)](https://github.com/styayur/terics/releases/latest)

![第 3 教学周的示例课表，课程均为虚构](docs/assets/showcase/hero.webp)

## 试用课表

1. 下载[示例课表](docs/showcase/fixtures/showcase-autumn.ics)的原始文件，或导入自己的 ICS、CSV/TSV、HTML、XLSX 或 `.terics.json`。
2. 合并前检查重复项和 UID 冲突。切换到目标教学周，把课程拖到新的节次。
3. 对重复课程，选择**仅此次**或**整个系列**。移错时可撤销。
4. 将全部或选中的事件导出为 `.ics`（RFC 5545），再手动导入日历应用。Terics 不提供实时同步。

[观看演示](docs/assets/showcase/workflow.gif) · [格式与限制](docs/formats.md) · [重复课程规则](docs/ics-editing.md)

## 备份与隐私

清除站点数据或更换浏览器前，打开「更多」，选择「保存工作区 JSON」。下载的 `*-workspace.json` 包含当前文档，也可能包含原始课表，请妥善保管。其他学期请在「学期档案」中逐一导出。

[恢复备份](docs/backup-recovery.md)时，选择「打开工作区 JSON…」，确认替换当前文档。扩展下载的 `.terics.json` 用于在客户端之间传递课表，无法恢复整个工作区。

学期档案保存在当前浏览器配置的 IndexedDB 中。无需注册，也没有遥测。

## 选择客户端

Terics 已进入[维护模式](docs/maintenance.md)。请[下载最新稳定版](https://github.com/styayur/terics/releases/latest)，并按 `SHA256SUMS.txt` 核对 ZIP 文件。[v1.0.0](https://github.com/styayur/terics/releases/tag/v1.0.0) 仍是维护基线。

- **网页工作台**已在桌面 Chromium 验证，也可下载离线包。
- **[浏览器扩展](docs/browser-extension.md)** 仅在点击后读取当前标签页，使用 `activeTab`、`scripting` 和 `storage` 权限。已在 Windows 验证 Edge 加载。该项检查不涵盖 Chrome 品牌版。真实提取仅验证了 WHUT 2026–2027-1 页面布局。
- **[桌面端](docs/desktop.md)** 在 Windows 10/11 上使用 Python 3.12 从源码运行，无签名可执行文件。

处理真实课表前请阅读[兼容性](docs/compatibility.md)、[隐私说明](docs/privacy.md)和[威胁模型](docs/threat-model.md)。

## 本地运行网页工作台

安装 Node.js 22.12 或更高版本，在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm run preview
```

[文档](docs/README.md) · [架构](docs/architecture.md) · [测试](docs/testing.md) · [安全政策](SECURITY.md)

[MIT](LICENSE) © styayur · [第三方声明](THIRD_PARTY_NOTICES.md)
