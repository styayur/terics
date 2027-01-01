# Privacy

## 本地优先

terics 没有课表后端、账号系统、遥测服务、远程文件存储或第三方日历连接。Web 文件由浏览器 JavaScript 在当前标签页内解析；工作区保存在本机 IndexedDB，不会上传。

## Web 工作区

- 导入文件在内存中解析。当前工作区保存在 IndexedDB 数据库 `terics-workbench` 的 `workspace` 存储中（键 `current`），学期快照保存在 `semesters`。
- 备份用于“下载原始文件”和失败恢复；只存在当前浏览器配置文件中。
- 清除站点数据可能删除本地工作区。其他浏览器或隐私窗口不能直接读取当前配置中的工作区。
- 可导出 `*-workspace.json` [工作区备份](backup-recovery.md)。它包含课程、设置、来源文本，还可能包含完整的导入文件，请按个人数据保管。
- HTML 清洗与 ICS 解析不执行脚本、不加载图片/iframe/外部资源，也不发起网络请求。
- 信息对话框（圆圈 i）只把文件中的来源名、事件名和警告当作文本节点渲染，不使用 `innerHTML`，恶意标记不会执行或加载。
- 课程组、编辑和撤销历史都只在本地文档中，不发送到服务器。

## URL-first Resolver

- URL 只用于浏览器本地域名/路径规则匹配。
- GitHub Pages 不代理、不抓取用户输入的任意网址。
- 未知网址不会触发接口猜测。
- 若用户主动打开教务系统，后续请求发生在该学校 origin 的已登录标签页中。

## Extension

- 权限仅为 `activeTab`、`scripting`、`storage`。
- 不读取 Cookie 数据库、密码、浏览器历史或用户资料目录。
- 用户主动点击 popup 后才注入只读 Connector。
- 不绕过 MFA/CAPTCHA。
- Handoff 数据写入 `chrome.storage.local`，最多 2 MiB。
- 当前扩展的交接链接只携带请求标识、一次性随机值、扩展 ID、目标与过期时间。旧式 `#terics-data=` 链接包含编码后的课表内容，请勿转发或公开。
- 记录领取后标记 consumed；当前标签页 sessionStorage 另做短期重放保护。
- 清除扩展本地数据会删除最后提取和 pending handoff。

## 已退役的原生日历同步

v0.8.0 移除了 Google Calendar 原生同步、OAuth 流程与 Calendar API 调用。应用不保存任何日历服务 token，也不向 `www.googleapis.com` 或其它日历服务发起请求。导出的标准 ICS 由用户自行导入所选日历应用；导入行为发生在第三方应用中，受其自身隐私政策约束。

## Python Desktop

- Playwright 使用独立 profile `%LOCALAPPDATA%\terics\browser-profile`。
- 不复制日常 Edge/Chrome Cookie 或 profile。
- 无 Google OAuth、refresh token、keyring 授权或同步日志。
- 可清除浏览器 profile。

## 数据最小化

`.terics.json` 只包含转换所需信息：

- 学校/Connector/Adapter 元数据
- 学期、日期、节次、时区
- 课程、教师、地点、周次、调课记录
- 验证计数

课表交换文件的校验会拒绝 `password`、`cookie`、`access_token`、`authorization`、`credential`、`csrf` 等字段。该检查不能识别任意字段内的私人信息。分享前仍需核对内容。

## 外部网络表

| 操作 | 网络目标 |
|---|---|
| Web 文件导入 | 无；样例按钮只 fetch 同源静态文件；工作区写入本机 IndexedDB |
| URL Resolver | 无网络请求 |
| Extension 提取 | 用户已打开的学校 origin |
| Extension → Web | 本地 Chrome extension storage；Web 不请求第三方 |
| Web 导出 ICS | 无网络请求；文件由用户自行导入日历应用 |
| Python 文件导入 | 无 |
| Python 浏览器提取 | 用户打开并登录的学校 origin |
| Python 导出 ICS | 无网络请求；文件由用户自行导入日历应用 |

## 用户控制

- 使用离线 ICS/JSON；不存在第三方日历同步入口。
- 清楚查看导出的 `.ics` 后再导入所选日历应用。
- 导入前保留原始文件或工作区备份。
- 清除扩展数据与 Python profile。
- 不把真实课表提交到 Issue/PR/测试 fixture。
