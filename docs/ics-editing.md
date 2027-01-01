# ICS 编辑与兼容

v1.0.0 把 ICS 当作**可编辑文档**，而不是一次性转换的输入。本文说明文档模型、往返规则、重复规则范围、编辑保护和配额。

## 1. 文档模型

当前工作区使用 `terics.calendar.document/2`，兼容读取旧版 `/1`。文档结构如下。

```text
CalendarDocument
  schema      文档版本
  revision    修订号
  meta        工作区 ID、创建时间
  settings    学期开始、教学周数、显示时区、提醒分钟
  sources[]   每个导入文件的原始内容、解析树、哈希、备份与统计
  groups[]    课程组定义
```

每个 `CalendarSource` 保存：

- `originalText`：导入的 ICS 文本或由其他格式转换生成的 ICS 文本
- `calendar`：按行保留的组件树
- `hash`：导入时的 ICS 文本哈希
- `originHash`：可选，文件转换前的哈希。CSV、HTML、XLSX 按输入字节计算，课表 JSON 按解码后的文本计算
- `backup`：可选，CSV、HTML、XLSX 原文件字节或课表 JSON 的 UTF-8 文本，以 Base64 保存
- `warnings`、`stats`

组件树中的每个属性同时保存：

```ts
{ name, group?, params[], value, raw }
```

`raw` 是未折行的原始属性行。只要该属性没有被界面编辑，导出时直接写回 `raw`，不重新序列化。

## 2. 导入与安全配额

| 限制 | 值 |
|---|---|
| 单个 ICS 或课表交换 JSON | 10 MiB |
| 工作区 JSON 导入 | 48 MiB |
| 工作区数据源 | 8 个 |
| 工作区来源文本及备份合计 | 24 MiB |
| 组件总数 | 20,000 |
| 展开后发生事件 | 12,000 |
| 嵌套深度 | 8 层 |
| 单个重复系列 | 500 次展开 |
| 未折行属性行 | 64 KiB |

超出限制时拒绝导入或保存，并给出具体原因；不会截断文件后继续。

解析器只读取文本，不执行脚本、不加载外部资源、不发起网络请求。`BEGIN:VCALENDAR` 之外的内容、多个根日历、`END` 不匹配、非法属性名都会被拒绝。

## 3. 重复规则支持范围

支持：

- `FREQ=DAILY|WEEKLY|MONTHLY|YEARLY`
- `INTERVAL`、`COUNT`、`UNTIL`
- `BYDAY`（含 `1MO`、`-1SU` 一类序数）
- `BYMONTHDAY`、`BYMONTH`
- `WKST`（周起始，影响跨周展开）
- `RDATE`、`EXDATE`
- `RECURRENCE-ID` 例外实例

不支持的 RRULE 部分（例如 `BYSETPOS`、`BYWEEKNO`、`BYHOUR`）不会被猜测执行。界面会显示“暂不支持的重复规则”警告，该系列只按可确定的主事件与 RDATE 显示。

以下情况按整条规则拒绝，而不是降级为错误的其他语义：非法 `WKST` 值，以及 WEEKLY 规则中的序号 `BYDAY`（例如 `2TU`）。被拒绝的规则只保留 `DTSTART` 单次发生，并在工作台警告横幅与提示弹窗中列出事件名和原因。

编辑范围由用户选择：`仅此次发生` 会创建 `RECURRENCE-ID` 例外并只改该次；`整个重复系列` 会修改主事件与已有例外，并可在时间调整时平移 `RRULE`/`RDATE`/`EXDATE`。删除单次生成实例写入 `EXDATE`，删除整个系列则级联移除同 UID 组件。不支持的复杂 RRULE 改写仍会阻止操作并提示改为单次调课。

## 4. 例外与取消

- `RECURRENCE-ID` 事件作为独立发生实例显示，并继承主事件的课程/上课身份。
- `STATUS:CANCELLED` 或 `X-TERICS-EVENT-KIND:CANCELLED` 显示为取消状态。
- 调课到其他日期显示为 `rescheduled`；同日修改显示为 `changed`；`X-TERICS-EVENT-KIND:MAKEUP` 显示为补课。
- 取消与补课不参与时间冲突计算；全天事件也不参与。

## 5. 时区与全天事件

- 事件保留原始 `TZID`、UTC 标记或浮动时间。
- `settings.timezone` 只影响 UTC 事件在周视图中的显示；不改写事件属性。
- 多来源出现同一 TZID 时，先判断 `VTIMEZONE` 定义是否等价。定义等价则正常合并；真实冲突时导出被阻止，弹窗要求选择「分别导出各来源」或「保留第一份定义并导出」，不会静默替换。
- 不做无条件 `Asia/Shanghai` 转换。
- 全天事件没有钟面时间，显示为全天条；导出保持原值与日期语义。

## 6. 往返保留

导出时保留：

- `UID`、`DTSTART`、`DTEND`、`DURATION`
- `TZID`、`VTIMEZONE`
- `RRULE`、`RDATE`、`EXDATE`、`RECURRENCE-ID`
- `VALARM`
- `DESCRIPTION`、`SEQUENCE`
- 所有 `X-*` 属性
- `VTODO`、`VJOURNAL`、`VFREEBUSY` 和未知组件
- 事件顺序按来源与原始顺序

导出会重新折行并统一为 CRLF；这是 RFC 5545 传输要求，不改变属性语义。未编辑的属性行内容保持原样。

“导出选中事件”只包含选中的 `VEVENT`；`VTODO`/`VJOURNAL` 等非事件组件会被省略并提示。工作区 JSON 始终保留全部来源。

## 7. 编辑保护

- **课程名称/地点**：直接改写 `SUMMARY`/`LOCATION`，并递增 `SEQUENCE`。
- **教师/备注**：只在结构化 `DESCRIPTION` 下允许。结构化标记为同时包含 `课程 ID:` 与 `上课实例 ID:`；字段行为 `教师:`、`备注:`。不满足时保存被阻止，界面解释原因。
- **不会猜测**：第三方 ICS 的描述不会被解析成教师或备注后覆盖。
- **批量原子性**：先解析所有目标，任一目标缺失或字段被阻止时整批取消，不写入部分结果。
- **删除**：按来源 + UID + `RECURRENCE-ID` 精确定位；先显示影响范围，再执行。
- **撤销/重做**：每次提交前克隆文档；失败时不替换当前文档。

## 8. 合并与重复

- 文件内容哈希相同：跳过整个来源。
- 事件比较使用语义指纹：忽略 `SEQUENCE`、`DTSTAMP`、`LAST-MODIFIED`、`X-TERICS-*` 与属性顺序。
- 主事件 UID 相同且指纹一致：重复，跳过。
- 主事件 UID 相同但开始时间不同（`reason: start`），或地点/教师/描述等内容不同（`reason: content`）：冲突，用户选择跳过 / 替换 / 重命名。
- 系列与其 `RECURRENCE-ID` 例外作为一个冲突单元；新批次中的例外不会被静默丢弃。
- 同一批次内多个文件之间的冲突与对已有文档的冲突遵循同一规则，先到者不会静默覆盖。
- 替换只移除旧来源中同 UID 的事件；来源变空时清理，但保留非事件内容。
- 重命名生成 `-terics-rename` 后缀，系列与例外保持同一 UID 映射，保证工作区内 UID 唯一。
- 同名但 UID 不同的课程不会被合并或删除。

## 9. 持久化与恢复

- 工作区自动保存到 IndexedDB（数据库 `terics-workbench`，单键 `current`）。
- 载入时校验 schema、来源结构、设置和总大小；损坏或不兼容时拒绝载入，不覆盖现有工作区。
- 可导出 `*-workspace.json` [工作区备份](backup-recovery.md)，在另一浏览器或另一台机器打开。
- “学期、作息与数据源”中的“下载原始文件”优先读取 `backup`。没有备份时，下载的是按当前日历树重新生成的 ICS。需要逐字节还原时请保留原文件。

## 10. 当前限制

- 不提供任意 RRULE 文本编辑；系列平移只支持可安全调整的日期/时间规则，其余明确阻止。
- 不自动识别学期第一周周一；需要用户确认。
- 传统 CSV/HTML/XLSX 导入使用界面确认的一套作息；可在设置中编辑并用于按作息重算。
- 未知 RRULE 部分只给出警告，不展开。
- `.xls` OLE 二进制不支持；若实际内容为 HTML，可按内容导入。
