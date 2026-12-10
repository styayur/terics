# Google Calendar 原生同步（已退役）

## 当前状态

从 **v0.8.0（Cadence）** 起，terics **不再直接连接 Google Calendar**。

- Web 工作台与 Python Desktop 均不再提供 Google 同步入口、OAuth 授权流程或 Calendar API 调用。
- 相关 OAuth 配置、环境变量、构建参数、网络请求、同步规划器与运行时依赖已移除。
- 未配置状态、灰色入口与“请先配置 OAuth”类提示一并移除，界面不存在不可用按钮。
- 标准 ICS 导出、UID、`SEQUENCE`、时区、重复规则与例外语义保持不变。
- 历史 Git 提交、Release 资产、验收记录与旧版说明继续保留，作为项目历史而非当前能力。

## 现在如何导入日历

1. 在工作台右上角菜单选择 **导出全部事件 .ics**，或选中事件后导出。
2. 在所选日历应用中使用“导入”：
   - Google Calendar：设置 → 导入和导出 → 选择文件
   - Apple Calendar / Outlook：使用各自的标准 ICS 导入入口
3. 需要更新时重新导出并导入；是否按 UID 去重由目标应用决定。

本项目验证的是 RFC 5545 标准输出，不声称已完成 Google Calendar、Apple Calendar、Outlook 或其它第三方应用的真实网页端兼容验收。

## 历史记录

- v0.7.0-rc.2 及更早版本曾包含 Google Calendar 原生同步实验实现。
- 历史发行说明：[release-notes-v0.7.0-rc.2.md](release-notes-v0.7.0-rc.2.md)
- 历史验收记录：[v0.7.0-rc.2-acceptance.md](v0.7.0-rc.2-acceptance.md) · [v0.7.0-acceptance.md](v0.7.0-acceptance.md) · [v0.6.0-calendar-acceptance.md](v0.6.0-calendar-acceptance.md)
- v0.8.0 移除说明：[release-notes-v0.8.0.md](release-notes-v0.8.0.md) · [v0.8.0-acceptance.md](v0.8.0-acceptance.md)

历史 Google 同步门禁在 v0.8.0 验收中标记为 `OUT_OF_SCOPE`，而不是 `PASS`。
