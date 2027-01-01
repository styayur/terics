# terics v0.7.0-rc.2 — Refinement

Release Candidate · 2026-12-06

`v0.7.0-rc.1` 的收敛版本：不扩张功能范围，专注信息架构去噪、ICS 合并正确性、时区与重复规则安全、兼容性与性能。Web 端空状态回到一个居中的导入区，工作台保持课表主体；相同环境下 3,840 事件压力导入预览从 2.6 s 级降到 0.3 s 级。

- **Web**：<https://styayur.github.io/terics/>
- **Repository**：<https://github.com/styayur/terics>
- **完整变更**：[CHANGELOG](https://github.com/styayur/terics/blob/v0.7.0-rc.2/CHANGELOG.md)
- **验收报告**：[v0.7.0-rc.2-acceptance](https://github.com/styayur/terics/blob/v0.7.0-rc.2/docs/v0.7.0-rc.2-acceptance.md)

## 变更亮点

### 界面收敛

1. 空工作台只保留居中导入区：点击、拖放、Enter/Space 与触摸均可导入；格式说明收缩为一行。
2. 全局圆圈 i 打开原生对话框，分「当前工作区 / 使用 / 关于」三页；支持方向键、Home/End、Escape 与焦点恢复，内容仅用 textContent 渲染。
3. 低频操作（打开/保存工作区、示例课表、URL 识别、Google 同步）进入「更多」菜单；载入后工具栏只保留高频图标。
4. 保存状态改为瞬时提示，不再常驻；版本只在关于页与测试中可见。

### ICS 正确性

5. 合并按语义指纹比较：SEQUENCE/DTSTAMP/属性顺序差异不再制造“新事件”；同 UID 不同地点/教师/描述判为内容冲突，必须显式选择跳过、替换或保留为新 UID。
6. 同一批次内的冲突与对既有文档的冲突遵循同一套规则；系列主事件与例外作为一个冲突单元，改名保持 UID 映射。
7. VTIMEZONE 定义冲突默认阻止导出，弹窗要求选择「分别导出各来源」或「保留第一份定义并导出」。
8. 支持真实 WKST 周界与 COUNT 展开；非法 WKST 与 WEEKLY 序号 BYDAY 显式拒绝，并通过工作台警告横幅 + 提示弹窗呈现，不再静默降级。

### 兼容、安全与性能

9. 真实 rc.1 IndexedDB 工作区、rc.1 `.terics.json` 与旧 Schema 2.0 文件均可在 rc.2 打开；原始文本、备份与课程组不丢失；损坏记录保留并可恢复。
10. 修正 ICS 折行实现（ASCII 快速路径、按码点计字节、不拆代理对），压力导入预览与内存显著下降；正文转义与警告逻辑不变。
11. 信息弹窗、HTML/ICS 注入、10 MiB 上限、Google 未配置禁用与“无外部网络请求”回归全部保持通过。

## 资产

| 文件 | 内容 |
|---|---|
| `terics-web-v0.7.0-rc.2.zip` | 静态 Web 构建 |
| `terics-extension-v0.7.0-rc.2.zip` | Manifest V3 扩展（Chrome/Edge 开发者模式） |
| `terics-python-v0.7.0-rc.2.zip` | Python Desktop 源码包 |
| `SHA256SUMS.txt` | 三个资产的 SHA-256 |

扩展权限仍为 `activeTab`、`scripting`、`storage`，未新增权限。没有商店签名包。

## 验证

- `tsc --noEmit`、Vitest 156、Playwright 27、生产构建、Python pytest 33、Ruff、跨语言一致性 6 fixtures / 318 events 通过。
- 新增 rc.2 专项：语义合并、时区冲突、WKST、rc.1 工作区升级、原子性、折行、适配器节次、空状态交互、信息弹窗键盘。
- 同环境性能对比：首屏 FCP 60 → 44 ms；示例预览 80 → 56 ms；3,840 事件压力预览 2,645 → 267 ms，应用 490 → 373 ms；压力后 JS 堆 133.7 → 55.5 MB。
- 构建体积：JS gzip 98.42 → 102.10 kB，CSS 4.87 → 5.14 kB。

## 未验证 / 已知限制

- 真实 Google OAuth、Calendar 网页端写入与真实学校登录回归仍缺外部账号环境，标记为 Blocked。
- 物理移动设备与屏幕阅读器未人工验收；移动端为设备视口模拟。
- 复杂 RRULE 编辑、单次发生编辑与学期迁移仍推迟 v0.8.0。
- 不提供签名 EXE 或商店包，也不支持 OLE `.xls`。

## 升级说明

- 从 `v0.7.0-rc.1` 升级无需重新导入：本机工作区自动恢复，课程组与原始备份保留。
- 旧 `.terics.json` 与第三方 ICS 仍可导入；RC.2 不会强制改写为 Schema 2.0。
- 版本标识：Web/扩展 `version_name`/Python 为 `0.7.0-rc.2`，扩展数值版本为 `0.7.0.2`。

## Stable 门槛

以下门槛未满足前，本版本保持 Release Candidate：

- 真实 WHUT 学期登录回归
- 真实 Google OAuth 授权与专用测试日历
- Calendar 写入、更新、跳过、删除的网页端人工核验
- 至少一次物理移动设备与辅助技术人工检查
