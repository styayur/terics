# Legacy ICS / UID Migration

## 背景

terics v0.1 使用：

```text
terics-<SHA256(name|teacher|location|date|startPeriod|endPeriod).slice(0,32)>@terics
```

v0.5+ 使用：

```text
terics-<SHA256(termId|courseId|meetingId|date|startPeriod|endPeriod).slice(0,32)>@terics
```

以上竖线表示字段分隔，代码实际用 U+001F 连接各字段。旧版使用课程名称、教师和地点，新版使用学期、课程和课次标识。直接导入旧 ICS 后重新导出可能产生重复事件。terics 不提供“按课程标题全删”的快捷迁移。

## 工具行为

`npm run migrate:uid`：

1. 读取当前 Schema 2.0 `.terics.json`。
2. 为每个当前事件计算 legacy UID。
3. 读取旧 ICS 的 VEVENT。
4. 生成一对一映射预览。
5. 标记 unmatched / ambiguous 事件。
6. 至少匹配一个事件、没有未匹配或歧义项，且显式传入 `--confirm` 后才写入。
7. 在输出文件中把匹配的旧 UID 换成新 UID，保留事件和标题。原始 ICS 仍保存旧 UID。
8. 工具先写临时文件，再将其重命名为输出文件。**请使用全新的输出路径**。已有文件可能被替换，尤其不要把输出指向输入课表 JSON、原始 ICS 或其别名。

## 预览

先备份课表和原始日历。以下两条命令用示例课表演示参数。迁移自己的日历时，请在两条命令中都换成与旧 ICS 对应的当前课表。

```powershell
npm run migrate:uid -- `
  --timetable fixtures\exchange\terics-example.terics.json `
  --ics legacy.ics `
  --out migrated.ics
```

输出包括：

- `legacyEventCount`
- `alreadyMigrated`
- `matched`
- `unmatched`
- `ambiguous`
- `safeToApply`

`alreadyMigrated` 也包括 UID 格式不符或已有课程标识的事件。它们会被跳过，仅凭该计数无法确认迁移成功。检查 `matched` 中的日期、标题和新旧 UID。预览含课表信息，请在本机查看。

## 应用

确认 `safeToApply` 为 `true` 后，用原来的输入文件和同一个未占用的输出路径再运行一次。仅追加 `--confirm`。

```powershell
npm run migrate:uid -- `
  --timetable fixtures\exchange\terics-example.terics.json `
  --ics legacy.ics `
  --out migrated.ics `
  --confirm
```

## 失败保护

- 任一 unmatched → 退出码 1，不写文件。
- 任一 ambiguous → 退出码 1，不写文件。
- 缺少 `--confirm` → 只做 dry-run。
- 没有可替换的事件 → 退出码 1，不写文件。
- 输出路径与原始 ICS 路径解析成同一字符串 → 退出码 2。工具不会替你检查所有文件别名。
- 写入失败 → 原始 ICS 保持存在；输出临时文件不冒充完成结果。

## 用户审核清单

- 核对学期是否与旧 ICS 一致。
- 核对课程名称、教师、教室、日期和节次。
- 检查是否有同一课程因多个教学班产生同一 legacy UID。
- 把生成的 `migrated.ics` 导入独立测试日历，再检查重复/缺失。
- 不要直接删除旧 Calendar 事件；先导出备份并人工比较。

## 限制

- 如果旧 UID 对应的课程名称、教师、教室、日期或节次已发生变化，legacy UID 可能无法重算匹配，工具会标记 unmatched。
- 旧 ICS 缺少课程身份时，无法安全执行整门课程删除；必须人工确认。
- 本工具不做 Calendar API 批量写入或删除。
