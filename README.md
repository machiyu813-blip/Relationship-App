# 小马和鸭鸭的家

微信小程序 2.3.0 的公开源码快照。打开小程序就能进入客厅，摸猫、查看消息与待办，或点冰箱打开菜单。仓库也包含双人合拍、写信、夸夸记录、积分和订单提醒的客户端与云函数。

## 本地验证

在仓库根目录使用 Node.js 运行以下命令。

```sh
node --test
node scripts/validate-deployment-config.js
```

## 连接自己的微信环境

用微信开发者工具导入仓库根目录。在准备部署的本地副本中配置以下示例值。

| 示例值 | 对应配置 |
| --- | --- |
| `touristappid` | 将 `project.config.json` 的 `appid` 设置为自己的小程序 AppID。 |
| `example-cloud-env` | 将客户端环境列表与运维脚本里的目标环境设置为同一个微信云开发环境。 |
| `EXAMPLE_OPENID_ME`、`EXAMPLE_OPENID_TA` | 用同一小程序下两位成员的 OpenID 替换前端、云函数与本地校验用例中的对应值。 |
| `EXAMPLE_TEMPLATE_CREATED`、`EXAMPLE_TEMPLATE_STATUS` | 在 `deployment/notification-templates.json` 中填写已申请的模板 ID，并核对模板字段。 |

本地私有配置应留在部署副本中。云函数、数据库、存储及订阅消息配置见[部署说明](docs/V2-DEPLOYMENT.md)。

本项目基于 Rainbow Cats 的情侣小程序。代码授权见 [LICENSE](LICENSE)。原作者注明旧版图片来自网络，商业使用前请先联系原作者。
