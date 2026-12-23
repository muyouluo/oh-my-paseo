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

### 增加功能时的边界

- 基座维护连接、鉴权、传输、Agent 生命周期及工作区目录。保持上游 API 的参数和响应契约。需要扩展时，先通过主机能力协商，在协议、客户端、服务端三处一起加兼容测试。
- 接力由 `packages/app/src/relay-desk/` 管理来源、目标、预览与草稿。只从现有会话目录读取数据。侧栏与消息组件只提供入口。主机 ID 和工作区 ID 一起确定目标。离线主机不出现在可发送列表中。
- 归档交互在 `src/archive-bin/` 和 `src/workspace/`。上游批量预览读取 warnings，单工作区归档检查 impact 和 revision。清理受管工作树另行确认。
- 品牌、应用 ID、图标、更新权限和 Android 构建号集中到 `packages/app/plugins/oh-my-paseo-config.js`。原版 Expo 配置只在 `APP_VARIANT=oh-my-paseo` 时调用它。工作台独有的四组文案放在 `packages/app/src/oh-my-paseo/locales/`，每份语言资源只引入对应语言。
- 安装、更新、插件和发布逻辑分别维护在 `scripts/oh-my-paseo/`、`oh-my-paseo/` 和本仓工作流。后续拆分优先处理工作区和协议中共同修改的路径，变更前先补复现用例。

## 自动检查

Windows 任务计划程序以当前用户身份运行 `Oh My Paseo - upstream`。默认每天本机时间 05:17 检查正式发布，首次运行和每周一同时检查上游 main。任务只在用户登录后运行，错过时间会在可用时补跑。安装或更新任务时，从仓库根目录运行以下命令。

```powershell
.\scripts\oh-my-paseo\windows\install-upstream-watch.ps1
Start-ScheduledTask -TaskName 'Oh My Paseo - upstream'
Get-Content "$env:LOCALAPPDATA\OhMyPaseo\upstream\latest.json" -Encoding UTF8
```

[执行脚本](../scripts/oh-my-paseo/watch.mjs) 在 `%LOCALAPPDATA%\OhMyPaseo\upstream` 使用专属 checkout、用户目录和报告目录。它获取本仓 main，核对基座版本、提交祖先和冻结清单。预演通过 Git 临时索引排除上游工作流，用 `git merge-tree` 比对完整目录树并列出冲突。上游候选只参与 Git 对比，本机只执行本仓已合入的代码。检测到上游冲突时仍会继续验证本仓。

主线变动时重新构建服务端和 Web，并运行类型检查。依赖锁或补丁更改时重新安装依赖。每次检查都在隔离实例运行 8 张截图的严格对比。最近状态写入 `latest.json`，详细报告保存在 `reports/<UTC 时间>/`。退出码 0 表示通过，2 表示发现上游冲突，1 表示检查执行失败或当前版本未通过回归。任务不会推送提交、修改常用开发目录或发布版本。可使用 `Disable-ScheduledTask -TaskName 'Oh My Paseo - upstream'` 暂停。

现有 [GitHub CI](../.github/workflows/ci.yml) 继续在主线推送、拉取请求和手动调度时运行 Linux 构建、类型检查、定向回归、发布保护及截图文件完整性检查。视觉像素比较在 Windows 任务中运行。

在有完整历史的仓库根目录，使用 Node 24 和支持 `git merge-tree --write-tree` 的 Git 运行以下检查。网络检查会获取公开上游对象并更新 FETCH_HEAD，保留当前索引与工作区。

```sh
node scripts/oh-my-paseo/inventory.mjs
node scripts/oh-my-paseo/inventory.mjs --live --paths
node scripts/oh-my-paseo/upstream.mjs verify
node scripts/oh-my-paseo/upstream.mjs stable
node scripts/oh-my-paseo/upstream.mjs main
node --test scripts/oh-my-paseo/upstream.test.mjs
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
