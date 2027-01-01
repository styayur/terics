# Threat Model

## Assets

- 学生身份和学校登录会话
- 个人课表、教师、教室、日历事件
- 导出的 ICS 与 `.terics.json` 数据完整性
- GitHub 仓库、Actions、Release 和 Pages 供应链

## 威胁与控制

| 威胁 | 控制 |
|---|---|
| URL scheme 注入 | Resolver 只允许 HTTP/HTTPS，拒绝 javascript/data/file/chrome-extension |
| 私网 SSRF/代理滥用 | 网址识别在浏览器本地完成，不请求输入的网址。拒绝 localhost、私网和保留 IP，不提供网址代理 |
| 域名欺骗 | 精确 host 或注册域名边界匹配；不用 substring；WHUT 专用规则优先 |
| 恶意 redirect 参数 | 识别跨主机 `next`/`redirect_uri` 等并警告，不自动跟随 |
| HTML 注入/XSS | DOMPurify 按标签与属性白名单净化 HTML，提取课表文本和链接；UI 使用 `textContent`；CSP 限制脚本执行 |
| Extension 越权 | 仅 activeTab/scripting/storage；无固定 host 和 Cookie 权限 |
| Handoff 泄露 payload | 课表留在扩展本地存储中，工作台领取后才收到数据。链接含一次性领取信息，不要公开分享 |
| Handoff 重放 | requestId+nonce、TTL、consumed、in-flight、sessionStorage、sender origin/path 和 extension ID |
| Handoff 篡改 | Schema 2.0 校验、SHA-256 payloadHash、payloadSize、最大 2 MiB |
| 恶意 extension message | 严格消息类型、协议版本、targetOrigin、sender origin/path |
| XLSX ZIP Bomb | 10 MiB输入 + entry/total/ratio 三层配额 + streaming inflate limit |
| ZIP Slip / symlink | 拒绝绝对路径、`..`、反斜杠、符号链接、重复 entry |
| XML attack | 拒绝 DTD/ENTITY、限制 XML depth 和 entry size |
| 伪造课程身份 | 精确 courseId/meetingId；禁止按标题模糊删除 |
| 重复/误删本地事件 | 删除区分单次与整系列并显示影响范围；生成实例写 `EXDATE`；全部操作可撤销 |
| 异常重复规则被误改 | 不支持的 RRULE/`RDATE` 周期值阻止系列平移；界面提示改为单次调课 |
| Remote code in extension | 本地 bundle；验证器拒绝 eval/new Function/远程 importScripts |
| 依赖/供应链 | lockfile、npm audit、license audit、Actions Node 24 majors、SHA-256 assets |

## Native sync retirement

v0.8.0 removes Google native sync, OAuth token handling and Calendar API clients from both Web and Python. There is no token, refresh token or calendar credential to protect, and the apps issue no calendar-provider requests. Interoperability is limited to standard ICS export, which users import manually into their chosen calendar application.

## 残余风险

- 真实学校页面/API 变化会导致 Connector 失效。
- 恶意但结构合法的学校响应仍可能产生错误课程数据；用户必须预览。
- 第三方日历应用对 ICS 的导入、去重和显示行为不由本项目控制，也未做真实网页端人工验收。
- 本版提供 Python 源码，不提供经过签名和验证的 Windows 可执行文件。
- GitHub Pages 的可用性依赖外部托管。

## 范围外

- 绕过 CAPTCHA/MFA/访问控制
- 窃取 Cookie、复制日常浏览器 profile
- 向学校系统写入选课/退课/成绩变更
- 后台监控、云同步、AI 处理
