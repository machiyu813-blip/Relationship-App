# 旧客户端共存期间的云函数守卫

过渡包从目标环境下载的备份生成。它保留原入口的查询、字段、写入顺序和返回值，只在可信微信 OpenID 和旧集合名校验成功后进入业务代码。按文档 ID 查询时只接受普通字符串，按用户查询时只接受已绑定用户的标识。

| 函数 | 过渡期允许的集合 |
| --- | --- |
| getList | MarketList、MissionList |
| getElementById、addElement、editAvailable、editStar、deleteElement | MarketList、MissionList、StorageList |
| getElementByOpenId | UserList、StorageList |
| editCredit | UserList |

旧客户端仍按原流程分别扣分、发奖、增加库存和更新状态。过渡包保留这些行为及原先的分步写入风险。工作区 `cloudfunctions/editAvailable` 的新事务实现属于另外一次切换。

旧 `coupleApi` 从 `getWXContext()` 取真实身份，在原有配置中精确匹配两人。未绑定用户仅可查询自身绑定状态。旧客户端的下单、接单、完成、撤销、任务确认、取消和夸夸积分操作，由包内的 V2 事务处理器执行。处理器在同一云函数运行时自行读取微信身份。过渡构建使用从目标环境 `coupleApiV2` 回读的三个源文件，逐字节验证其与工作区版本一致，再以独立文件名打包。构建前将其下载到 `output/legacy-bridge-source-coupleApiV2`。旧客户端未提供请求标识时，每次创建订单或夸夸均分配新标识。此方式保留相同配置连续创建两笔业务的旧语义；无法去除旧客户端在网络超时后自行发起的新创建请求。订单状态变更通过同一事务检查，重复结算不会二次扣款或退款。旧客户端的订单操作同步产生 ActivityEvents，定时派发可读取这些事件。

## 复现与回读

在仓库根目录运行 `rtk proxy node scripts/check-legacy-guards.js` 可用本地 SDK 替身核对过渡包和原函数的查询及响应。运行 `rtk proxy node scripts/stage-legacy-guards.js` 构造八个旧函数包，附加 `coupleApi` 参数可单独构造旧业务入口。脚本验证备份入口 SHA-256 并保留原依赖版本。

仅在获得目标环境部署授权后运行 `scripts/deploy-legacy-guards.ps1` 并传入绝对暂存路径 `-Stage`。旧业务入口需要额外传入 `-CoupleApiOnly`。脚本固定目标环境为 `example-cloud-env`，逐项重新下载、核对、部署和再次下载对比。回读证据保存在 `output/legacy-guard-verification-*`。脚本不调用业务函数。

如需恢复，可从 `output/v2-cloud-backup/<原函数名>` 取对应原包。恢复会重新开放原入口，须先隔离私密集合或停止相关入口访问并确认授权。代码恢复不会撤销已发生的积分或库存变更。
