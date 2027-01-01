# terics v0.7.0-rc.1 — Syllabus（课序）

Release Candidate · 2026-12-06

Web 端从“URL-first 转换器”重做为**课表优先、本地优先的 ICS 工作台**：导入课表，按教学周整理，直接编辑，再导出标准日历文件。扩展、Python Desktop、Schema 2.0 与 Google Calendar 能力继续保留。

- **Web**：<https://styayur.github.io/terics/>
- **Repository**：<https://github.com/styayur/terics>
- **完整变更**：[CHANGELOG](https://github.com/styayur/terics/blob/v0.7.0-rc.1/CHANGELOG.md)
- **验收报告**：[v0.7.0-acceptance](https://github.com/styayur/terics/blob/v0.7.0-rc.1/docs/v0.7.0-acceptance.md)

## 亮点

1. **一个导入入口**：选择文件、拖放或载入示例；导入后直接进入工作台。
2. **ICS 是文档**：原始属性行逐行保留；未编辑内容不会在导出时被重写。
3. **多来源合并**：最多 8 个来源；重复文件跳过；重复 UID 必须显式选择跳过/替换/重命名。
4. **对象式编辑**：单选、多选、右键菜单、批量修改、删除影响预览、撤销/重做。
5. **教学周工作台**：周标尺、12 节七日网格、冲突分列、全天事件、分组列表。
6. **本地保存**：IndexedDB 自动保存，可导入/导出 `.terics.json` 工作区。
7. **明确边界**：复杂重复规则编辑推迟 v0.8.0；第三方 DESCRIPTION 不会被猜测或覆盖。

## 资产

| 文件 | 内容 |
|---|---|
| `terics-web-v0.7.0-rc.1.zip` | 静态 Web 构建 |
| `terics-extension-v0.7.0-rc.1.zip` | Manifest V3 扩展（Chrome/Edge 开发者模式） |
| `terics-python-v0.7.0-rc.1.zip` | Python Desktop 源码包 |
| `SHA256SUMS.txt` | 三个资产的 SHA-256 |

扩展权限仍为 `activeTab`、`scripting`、`storage`。没有商店签名包。

## 验证

- `tsc --noEmit`、Vitest、Playwright、生产构建通过。
- Playwright 覆盖导入/合并、编辑、批量、撤销/重做、删除、重复规则/例外、往返保留、时区/全天、HTML/ICS 注入、超限、Google 未配置、键盘与移动触摸。
- 240 门课 × 16 周压力导入记录在验收报告。
- Python、扩展打包校验、跨语言一致性与 Edge smoke 在发布工作流执行。

## 未验证 / 已知限制

- 真实 WHUT 登录回归、真实 Google OAuth、Calendar 完整学期写入、重复同步、Update/Skip、删除和网页端核验仍缺少外部账号环境，标记为 Blocked。
- 物理移动设备与屏幕阅读器未人工验收。
- 复杂 RRULE 编辑、单次发生编辑和学期迁移推迟 v0.8.0。
- 压力导入预览约 3.9 秒（3,840 事件），可用但不算流畅。
- 不提供签名 EXE、商店包，也不支持 OLE `.xls`。

## 升级说明

- v0.6 的 URL-first 首页已被工作台首页替代；URL 识别在“更多操作 → 识别教务网址…”中。
- 旧 `.terics.json` Schema 2.0 文件仍可导入。
- 旧工作区不在 v0.7 自动迁移；请保留原文件，通过导入重新建立工作区。
- 版本标识：Web/扩展 `version_name`/Python 为 `0.7.0-rc.1`，扩展数值版本为 `0.7.0.1`。

## Stable 门槛

以下门槛未满足前，本版本保持 Release Candidate：

- 真实 WHUT 学期登录回归
- 真实 Google OAuth 授权与专用测试日历
- Calendar 写入、更新、跳过、删除的网页端人工核验
- 至少一次物理移动设备与辅助技术人工检查
