# 微信情侣小程序部署 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将现有微信小程序源码安全地部署到用户自己的 AppID 和云开发环境，并交付仅供用户与对象使用的体验版。

**Architecture:** 小程序前端位于 `miniprogram/`，通过 `wx.cloud.callFunction` 访问 `cloudfunctions/` 中的十个云函数；业务数据存放在四个云数据库集合中。部署分成“本地去绑定与验证”“微信账号和云资源创建”“双方身份绑定”“端到端体验验证”四个阶段，账号本人操作作为明确检查点。

**Tech Stack:** 微信小程序原生 JavaScript/WXML/WXSS、微信云开发数据库、微信云函数、`wx-server-sdk`、WeUI MiniProgram。

**Spec:** `docs/deployment-spec.md`

## Global Constraints

- 仅用户和其对象作为体验成员使用，不公开发布未加固版本。
- 原作者的 AppID、环境 ID、OpenID 和订阅消息模板 ID必须从生效配置中移除。
- 微信密码、验证码、支付信息不得写入本地文件。
- 账号登录、实名认证、付费和最终外部发布由用户亲自确认。
- 当前目录是下载的 ZIP，不含 `.git`；本次不创建提交，所有修改均保留为可直接查看的本地文件。

---

### Task 1: 本地配置去绑定与可验证化

**Files:**
- Modify: `project.config.json`
- Modify: `miniprogram/envList.js`
- Modify: `miniprogram/app.js`
- Modify: `miniprogram/pages/MainPage/index.js`
- Modify: `miniprogram/pages/MissionAdd/index.js`
- Modify: `cloudfunctions/information/index.js`
- Create: `scripts/validate-deployment-config.js`

**Interfaces:**
- Consumes: 原仓库内硬编码的 AppID、环境 ID、OpenID 和订阅模板 ID。
- Produces: 可在未配置账号时安全启动的本地代码，以及读取 JSON/JavaScript 文本并拒绝原作者标识的校验脚本。

- [x] **Step 1: 记录所有原作者绑定值及其引用位置**

运行：

```powershell
rtk rg -n --glob '!**/node_modules/**' "wx461db390b6650bea|database-9gvijjqq01b68032|onsgK5|R5sHALA7" .
```

预期：只返回当前已知的项目配置、运行配置和通知配置位置。

- [x] **Step 2: 编写部署配置校验脚本**

脚本必须检查 JSON 可解析、`envList` 导出结构正确、四个集合名完整、十个云函数目录及 `package.json` 存在，并在发现任一原作者绑定值时以非零状态退出。

- [x] **Step 3: 运行校验并确认它在旧绑定仍存在时失败**

运行：

```powershell
rtk node scripts/validate-deployment-config.js
```

预期：失败并列出仍需移除的旧绑定。

- [x] **Step 4: 将账号相关配置改为安全的未配置状态**

`project.config.json` 使用微信开发者工具支持的未指定 AppID 状态；`envList.js` 导出空数组；`app.js` 不再包含原作者 OpenID，并在双方身份尚未绑定时显示明确提示；通知入口在用户模板尚未配置时不调用云函数且不显示发送成功。

- [x] **Step 5: 再次运行本地校验**

运行：

```powershell
rtk node scripts/validate-deployment-config.js
```

预期：退出状态为 `0`，输出四个集合和十个云函数均通过结构检查。

### Task 2: 开发者工具与项目导入

**Files:**
- Modify through WeChat DevTools: `project.private.config.json`

**Interfaces:**
- Consumes: 用户扫码登录状态和微信公众平台提供的小程序 AppID。
- Produces: 微信开发者工具中可编译的本地项目。

- [ ] **Step 1: 检查微信开发者工具安装状态**

在已知安装目录和 Windows 应用列表中查找开发者工具；若未安装，仅从微信官方开发者工具下载页下载安装包。

- [ ] **Step 2: 在运行新下载的安装程序前请求用户确认**

用户确认后完成安装；扫码登录界面交给用户操作。

- [ ] **Step 3: 使用源码根目录导入项目**

导入路径为当前工作区根目录，使用用户自己的 AppID，确认小程序根目录为 `miniprogram/`、云函数根目录为 `cloudfunctions/`。

- [ ] **Step 4: 编译并记录首轮诊断信息**

预期：前端能加载；未创建云环境时只出现明确的未配置提示，不连接原作者资源。

### Task 3: 云开发资源部署

**Files:**
- Modify: `miniprogram/envList.js`
- Deploy: `cloudfunctions/addElement`
- Deploy: `cloudfunctions/deleteElement`
- Deploy: `cloudfunctions/editAvailable`
- Deploy: `cloudfunctions/editCredit`
- Deploy: `cloudfunctions/editStar`
- Deploy: `cloudfunctions/getElementById`
- Deploy: `cloudfunctions/getElementByOpenId`
- Deploy: `cloudfunctions/getList`
- Deploy: `cloudfunctions/getOpenId`
- Deploy: `cloudfunctions/information`

**Interfaces:**
- Consumes: 微信为该 AppID 生成的云开发环境 ID。
- Produces: 四个集合和十个可调用云函数。

- [ ] **Step 1: 在开发者工具中开通云开发并创建一个环境**

若微信显示套餐或付款页面，暂停并由用户决定；记录平台生成的环境 ID。

- [ ] **Step 2: 将生成的环境 ID 写入 `miniprogram/envList.js`**

导出结构保持 `{ envList: [{ envId, alias: 'cloud' }] }`。

- [ ] **Step 3: 创建四个数据库集合**

集合名严格为 `MarketList`、`MissionList`、`StorageList`、`UserList`，数据库权限保持默认关闭客户端直连写入。

- [ ] **Step 4: 上传十个云函数并选择云端安装依赖**

逐个确认部署结果，失败时读取对应构建日志后修复依赖或运行时配置。

- [ ] **Step 5: 从开发者工具调用 `getOpenId` 和 `getList` 验证环境**

预期：`getOpenId` 返回当前登录微信的 OpenID；`getList` 对空集合返回空数组而不是权限错误。

### Task 4: 双方身份绑定与体验版生成

**Files:**
- Modify: `miniprogram/app.js`
- Modify: `cloudfunctions/information/index.js`
- Modify: `miniprogram/pages/MainPage/index.js`
- Modify: `miniprogram/pages/MissionAdd/index.js`

**Interfaces:**
- Consumes: 用户与对象各自通过目标小程序获得的 OpenID，以及两个人希望显示的名称。
- Produces: 只识别两位使用者的业务配置和可分享的体验版。

- [ ] **Step 1: 将对象添加为体验成员**

此步骤会改变微信平台访问权限，执行到最终确认前向用户展示目标微信号并请求确认。

- [ ] **Step 2: 上传识别用体验版**

上传前运行本地校验；版本说明写明“首次身份绑定测试”，上传动作按用户已授权的部署目标执行。

- [ ] **Step 3: 由双方在手机上分别创建一条任务**

从 `MissionList` 中读取两条记录的 `_openid`，由用户确认哪一个属于自己、哪一个属于对象。

- [ ] **Step 4: 写入两条 `UserList` 记录**

每条记录包含确认后的 `_openid` 和数值型 `credit: 0`，不写入其他个人信息。

- [ ] **Step 5: 写入双方显示名称和 OpenID**

更新 `app.js` 的运行配置，重新运行部署配置校验，确认原作者值未恢复。

- [ ] **Step 6: 配置或明确关闭订阅消息**

若用户未在自己的小程序后台选取订阅模板，则保留关闭状态；若已选取模板，则同时更新前端申请、云函数发送字段和 `miniprogramState: 'trial'`，并重新部署 `information`。

### Task 5: 端到端验收与交付

**Files:**
- Create: `docs/对象使用说明.md`

**Interfaces:**
- Consumes: 已绑定身份的体验版和目标云环境。
- Produces: 验证记录及面向用户的日常操作说明。

- [ ] **Step 1: 上传最终体验版并由两台手机打开**

预期：双方首页名称正确，初始积分均为 `0`，无原作者账号或环境引用。

- [ ] **Step 2: 验证任务积分流程**

一方创建任务，另一方完成确认，目标用户积分按任务值增加；创建者不能给自己直接加分。

- [ ] **Step 3: 验证商城与库存流程**

有积分的一方购买商品，积分扣减，商品进入其库存；标记使用后状态不可逆。

- [ ] **Step 4: 验证访问边界与错误表现**

确认只有已添加的体验成员能进入；身份未绑定、积分不足和云函数失败时均显示真实错误，不假报成功。

- [ ] **Step 5: 编写对象使用说明**

说明如何从微信进入体验版、收藏到“我的小程序”、创建和完成任务、购买和使用商品，以及体验成员变更方法。

- [ ] **Step 6: 运行最终验证**

运行：

```powershell
rtk node scripts/validate-deployment-config.js
```

同时核对微信开发者工具编译无错误、十个云函数部署成功、四个集合存在，并记录任何需要用户后续处理的微信平台限制。
