# Oh My Paseo 的上游同步

基座固定在 [getpaseo/paseo v0.22.3](https://github.com/getpaseo/paseo/tree/065d94f59e1d684b2290a5cd95860081164ada4e)。[upstream.json](../scripts/oh-my-paseo/upstream.json) 同时记录 tag 和完整提交。主仓的包版本跟随基座，产品版本单独使用 [R 编号](../packages/app/oh-my-paseo.json)。升级基座不消耗 R 编号。

## 哪些代码需要一起检查

[逐文件清单](upstream-r22.tsv) 固定对比上游 v0.21.1 与 R22，保留 663 条路径，含新增 170、修改 479、删除 14。最后一列是路径。第三列标出首次升级中原版也改过的 278 条路径。重叠表示两个分支都动过文件，实际行冲突取决于共同祖先与合并策略。

| 主要责任范围 | 变更文件 | 上游也修改 | 审查重点                                       |
| ------------ | -------: | ---------: | ---------------------------------------------- |
| 工作区       |      122 |         70 | 会话切换、归档确认、工作树保留、关闭与恢复页签 |
| 客户端运行时 |       91 |         28 | 主机目录、重连、未发送草稿、权限状态           |
| 对话界面     |       88 |         36 | 流式消息、附件、模型选择、手机键盘             |
| 浏览器验收   |       73 |         31 | 多主机、移动布局、归档和恢复                   |
| 服务端和协议 |       57 |         47 | 同名归档 RPC 的单项和批量请求、权限边界        |
| 交付         |       43 |         13 | 工作流、依赖锁、独立发布与签名                 |
| 模型服务     |       42 |         16 | 订阅切换、用量统计、启动和安装                 |
| 产品界面     |       41 |         11 | 接力、图标、翻译与资源                         |
| 本地服务     |       40 |          0 | Web、共享接力与对话记录插件                    |
| 桌面和更新   |       38 |          9 | 桌面管理的后台、安装及回滚                     |
| 文档         |       15 |         11 | 本仓操作说明、上游原有署名                     |
| 构建         |       13 |          6 | 原生和 Web 入口、打包配置                      |

## 新功能放在哪里

1. 服务商、工具和单台主机上的操作优先使用 [Paseo 插件接口](../public-docs/reference/plugins.md)。插件用原版 SDK 编译。不能依赖给主机协议增加私有字段。
2. 跨主机行为需要使用客户端已有的会话、导航和草稿状态。实现放在[接力模块](../packages/app/src/relay-desk/)，入口放在[客户端适配器](../packages/app/src/oh-my-paseo/)。注册点、原版组件和挂接文件列在 [Metro 解析表](../packages/app/plugins/oh-my-paseo-resolver.cjs)。
3. 产品标识、签名和发布由[构建脚本](../scripts/oh-my-paseo/README.md)负责。Windows 外壳使用[独立入口](../packages/desktop/src/oh-my-paseo.ts)。[组装脚本](../packages/desktop/scripts/compose-oh-my-paseo.cjs)在产品打包时为主进程接入独立更新通道和命令处理器。普通构建仍启动原版 main.js。

### 产品构建和原版构建

默认构建直接返回 Paseo 的 Expo 和 Metro 配置。产品构建脚本同时设置 APP_VARIANT=oh-my-paseo 和 EXPO_PUBLIC_OH_MY_PASEO_BUILD=1。Expo 从 app.config.ts 委托给原版 app.config.js，然后仅对产品配置应用品牌。Metro 从 metro.config.js 委托给原版 metro.config.cjs，保留原版的平台解析顺序。

Metro 的模块缓存按调用方目录区分。同目录内引用同一模块时会得到同一份导出。注册表标出必须存在的调用文件，匹配键为调用目录和原版解析出的完整路径。每个适配器从自己的目录引用真实组件，未覆盖的导出直接转发。设置页按原版通用与关于标题定位，变更这些标题或分组时要复测入口。应用扩展无需改写原版文件。

### 升级检查

[边界检查](../scripts/oh-my-paseo/boundaries.mjs)逐个比对固定提交的文件模式、对象 ID 和本地改动。禁止修改或删除基座已有的 packages、plugins、public-docs 文件及根包清单和锁文件。即使加入[清单](../scripts/oh-my-paseo/base-edits.txt)也不能放行。其余差异仅限本仓的发布工作流、说明、检查和开发配置。新增文件仍需代码评审。

合并预演在 Git 对象中检查实际的导入关系，避免把没有文本冲突误判为接口可用。候选代码不会在巡检机上执行。真实的类型、平台解析、配置显示和跨主机交互由构建和测试验证。升级时优先更新插件或适配器，并复查同目录下新增的消费者。

## 自动检查

Windows 任务计划程序以当前用户身份运行 `Oh My Paseo - upstream`。默认每天本机时间 05:17 检查正式发布，首次运行和每周一同时检查上游 main。任务只在用户登录后运行，错过时间会在可用时补跑。安装或更新任务时，从仓库根目录运行以下命令。

```powershell
.\scripts\oh-my-paseo\windows\install-upstream-watch.ps1
Start-ScheduledTask -TaskName 'Oh My Paseo - upstream'
Get-Content "$env:LOCALAPPDATA\OhMyPaseo\upstream\latest.json" -Encoding UTF8
```

[执行脚本](../scripts/oh-my-paseo/watch.mjs) 在 `%LOCALAPPDATA%\OhMyPaseo\upstream` 使用专属 checkout、用户目录和报告目录。它获取本仓 main，核对基座版本、提交祖先和冻结清单。预演通过 Git 临时索引排除上游工作流，用 `git merge-tree` 比对完整目录树并列出冲突。上游候选只参与 Git 对比，本机只执行本仓已合入的代码。检测到上游冲突时仍会继续验证本仓。

主线变动时重新构建服务端和 Web，并运行类型检查。依赖锁或补丁更改时重新安装依赖。每次检查都在隔离实例运行接力交互和 8 张截图的严格对比。最近状态写入 `latest.json`，详细报告保存在 `reports/<UTC 时间>/`。退出码 0 表示通过，2 表示发现上游冲突，1 表示检查执行失败或当前版本未通过回归。任务不会推送提交、修改常用开发目录或发布版本。可使用 `Disable-ScheduledTask -TaskName 'Oh My Paseo - upstream'` 暂停。

现有 [GitHub CI](../.github/workflows/ci.yml) 继续在主线推送、拉取请求和手动调度时运行 Linux 构建、类型检查、定向回归、发布保护及截图文件完整性检查。视觉像素比较在 Windows 任务中运行。

在有完整历史的仓库根目录，使用 Node 24 和支持 `git merge-tree --write-tree` 的 Git 运行以下检查。网络检查会获取公开上游对象并更新 FETCH_HEAD，保留当前索引与工作区。

```sh
node scripts/oh-my-paseo/inventory.mjs
node scripts/oh-my-paseo/inventory.mjs --live --paths
node scripts/oh-my-paseo/upstream.mjs verify
node scripts/oh-my-paseo/upstream.mjs stable
node scripts/oh-my-paseo/upstream.mjs main
node --test scripts/oh-my-paseo/upstream.test.mjs scripts/oh-my-paseo/adapters.test.mjs
```

## 合入下一版

1. 从干净主线另建 worktree 和升级分支。检查稳定 tag 指向的完整 SHA，阅读上游变动及预演报告。保留真实上游合并父提交，以便 Git 下次使用正确的共同祖先。
2. 合并后恢复本仓的 `.github/workflows/`，审查新增脚本、包清单及配置，按责任范围逐一解决冲突。同步更新 `upstream.json`、README 和修改说明，保留 R22 冻结清单。
3. 在隔离的 PASEO_HOME、用户配置和端口上完成构建及定向测试。在升级分支手动调度 GitHub CI，检查通过后再更新主线。发布另走[独立发布流程](../scripts/oh-my-paseo/RELEASE.md)。

## 视觉回归

用 Windows 版 Playwright 和仓库锁定的 Chromium 打开生产 Web 构建。两个独立后台以 mock 提供商生成可复现的真实会话。桌面 1440 × 900 和手机视口 390 × 844 都检查浅色、深色下的预览与双来源对照，合计八张图。用例还检查来源文字、接力目标与操作按钮是否可用。手机视口覆盖移动 Web，原生安装和系统权限仍需原生验收。

常规检查禁止自动更新图像。失败时在报告的 `visual/` 目录检查实际图、差异图及 trace。要在隔离的 Windows 开发分支复现，预先完成 `npm ci`、`npm run build:server`、音频模块构建和 Web 导出，使用以下命令。

```powershell
npm exec --offline -- cross-env CI=1 PASEO_RELAY_VISUAL=1 E2E_WEB_DIST_DIR=packages/app/dist TZ=UTC npm run test:e2e --workspace=@getpaseo/app -- e2e/browser/relay-desk.visual.spec.ts --workers=1 --retries=0 --trace=retain-on-failure --update-snapshots=none
```

刻意调整设计时在开发分支将 `none` 换成 `all`，逐张检查 `packages/app/e2e/browser/relay-desk.visual.spec.ts-snapshots/` 里的候选图。再用 `none` 复测通过后一起提交。
