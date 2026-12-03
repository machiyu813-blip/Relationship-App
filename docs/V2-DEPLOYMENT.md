# V2 云开发部署

公开版使用示例配置。部署前先在本地副本中填好本项目的 AppID、云环境、成员身份和消息模板。新版服务包含 coupleApiV2、coupleNoticeV2、coupleWorld 和 notificationSweep。

在仓库根目录运行 `node scripts/stage-v2-functions.js`。开发者工具 CLI 的 `cloud functions deploy --paths` 以目录名作为部署名。部署时传入暂存目录下的目标子目录、已核验的环境、原项目路径和 `--remote-npm-install`。直接上传源码目录 `cloudfunctions/coupleApi` 或 `cloudfunctions/information` 将覆盖旧服务。新建函数如在 Creating 状态拒绝上传，等 Active 后重试，并用云端调用核对实际运行的代码。

1. 登录目标 AppID，核对项目绑定的环境。导出已有集合、索引、存储规则与云函数版本并验证备份可读取。保留原数据，按缺项新增资源。
2. 按 [V2 清单](../deployment/v2.json) 创建集合，把 collectionRules 应用于清单中的每个集合。按 indexes 为对应集合创建索引，每个字符串是一组有序字段，逗号表示下一字段，减号表示降序。等待所有索引就绪。[数据库安全规则](https://docs.cloudbase.net/database/security-rules)
3. 世界媒体经 coupleWorld 校验身份后上传与读取。当前客户端代码未发现直接调用云存储上传或临时链接接口。切换整个桶权限前，核查线上旧记录中的文件引用及仍在使用的旧客户端。共享桶有依赖时先迁移旧素材或隔离环境。对实际媒体桶应用 storageRules，使用客户端验证已知文件 ID 的读取、写入均被拒绝，再将 coupleWorld 的 COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED 从默认 false 改为 true。COUPLE_WORLD_STORAGE_FILE_PREFIX 使用真实环境与桶组成的完整前缀，格式为 `cloud://实际环境.实际桶/`。[存储安全规则](https://docs.cloudbase.net/en/storage/security-rules)
4. 将清单中四个函数连同各自依赖及 config.json 部署到同一环境。在控制台核对 coupleWorld 每 30 分钟、notificationSweep 每分钟的已绑定触发器。验证两个授权账号和第三个未授权账号的访问结果。确认旧版本退出使用后，按 retireAfterCutover 下线旧函数。
5. 在云控制台打开 `coupleNoticeV2` 函数的环境变量设置，新增 `COUPLE_NOTIFICATION_TEMPLATES`，将[已核对的模板映射](../deployment/notification-templates.json)从最外层左花括号到右花括号完整复制到值栏，保留 created 和 status 下的 templateId、version 和 fields。若值栏只支持单行，粘贴压缩为一行的等价 JSON 对象文本。保存时保持 `COUPLE_NOTIFICATIONS_ENABLED=false`。COUPLE_NOTIFICATIONS_ENABLED_AT 使用切换时的 ISO 时间，COUPLE_NOTIFICATION_STATE 取 developer、trial 或 formal。给 coupleApiV2、coupleNoticeV2 与 notificationSweep 配置相同、至少 32 字符的 COUPLE_NOTIFICATION_DISPATCH_KEY，密钥仅存于服务端。核对配置及用户订阅授权后再开启通知。[订阅消息接口](https://developers.weixin.qq.com/miniprogram/dev/server/API/mp-message-management/subscribe-message/api_sendmessage.html)
6. 发布前运行 `node scripts/verify-mini-program.js`、`node scripts/validate-deployment-config.js` 和 `node --test "scripts/*.test.js"`。回退时先关闭通知和媒体开关，停用相应触发器，再切回上一个有访问控制的函数及客户端版本。历史订单、积分、新增内容和访问控制均应保留。
