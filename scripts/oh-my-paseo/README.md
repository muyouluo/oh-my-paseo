# Oh My Paseo 本地构建

Windows、Android 和 Web 共用一个 R 编号。当前编号保存在 `packages/app/oh-my-paseo.json`，例如 R11 的成品位于 `artifacts/oh-my-paseo-r11`。设置 → 关于显示 R 编号和上游版本，上游版本相同也能区分构建。

## 启动与更新

**Windows 日常版**

1. 首次从 R10 或更早版本升级，先等任务结束，正常退出旧窗口，双击 `artifacts\oh-my-paseo-r11\Oh-My-Paseo-r11-setup.exe`。不必卸载旧版。安装程序将应用放到 `%LOCALAPPDATA%\Programs\Oh My Paseo` 下的独立目录。新窗口和启用管理的本机后台就绪后，才更新桌面、开始菜单入口。旧目录保留。
2. 如提示「升级本机后台」，点一次即可接管旧版。仅处理本机默认 `.paseo` 目录、回环地址上的旧 Umbra 或受管理的较早 Oh My Paseo 后台。重连时保留原目录和配对。外部服务、远端主机和独立预览由各自的管理端负责。
3. 后续在侧栏提示或「设置 → 关于」点「更新并重启」。安装前和切换前都会检查任务。忙时选「任务结束后更新」，保持程序打开，等待期间可以取消。应用每 20 秒复查。完全退出应用后不会记住排队决定。更新过程会短暂断开主机连接，先保存未提交的输入。
4. 从本地 `artifacts\oh-my-paseo-r<编号>` 直接安装会记住这个构建目录。后续优先查找其中更高编号的安装程序和签名，找不到时再查 GitHub 正式发布。手动复制到下载目录后首次安装的应用通常只查 GitHub。便携 ZIP 仍可解压后运行 `Preview.cmd` 进行隔离测试。

从 R13 起，关闭最后一个工作台窗口会收起到 Windows 系统托盘，本机后台继续运行。单击托盘图标或再次启动可恢复原窗口。需要完全退出时，右键托盘图标，选择「退出 Oh My Paseo」。打开多个工作台窗口时，关闭其中一个只会关掉该窗口。

**其他设备**

- **安卓**。首次安装 `Oh-My-Paseo-r11-android.apk`，从同签名旧版直接覆盖。以后点更新，首次按系统提示允许此来源安装，返回后再点一次。下载完成后应用核对摘要、包名、版本号和签名，系统弹出安装确认。签名冲突时保留旧应用，先确认来源。
- **网页**。本机在仓库根目录双击 `Open-OhMyPaseo-Web.cmd`，访问 `http://127.0.0.1:18372/`。需要 Node.js、仓库依赖和默认目录的 Web 成品。它只提供本机网页，主机和配对由客户端管理。仅在自己启动的网页控制台按 Ctrl+C 可停止该服务。自托管时将 Web ZIP 解压到独立目录，先上传带哈希的资源，再切换入口和版本清单。保留旧资源以兼容已打开的页面，`index.html` 和 `oh-my-paseo.json` 禁用强缓存。原网站地址不变才能沿用浏览器数据。带独立后台的部署见[网页服务](../../oh-my-paseo/README.md)。
- **检查更新**。启动后自动检查，之后每 30 分钟复查，也可以在「设置 → 关于」手动检查。私有仓库、限流或离线时可能不能匿名检查，点 GitHub 在已登录的浏览器查看或直接使用本机成品。网页只查当前网站已部署的版本，确认后重新加载。

### 版本与模型

- R10 起，设置 → 关于会列出每台在线主机的后台版本。上方是当前设备的客户端。后台较旧时，等该机的任务结束再更新。客户端较旧时，更新当前设备。旧后台若只显示 `v0.21.1`，只能确认基础版本，无法据此判断 R 编号。
- 在服务商标签里点星标收藏，再点一次取消。电脑上悬停显示星标。下次打开时收藏靠前，随后是最近直接选过的 3 个模型，重复项只出现一次。搜索仍按相关度排序。手动筛选的模型列表保留原来的折叠规则。
- 收藏和最近选择只存在当前设备的应用配置中，按主机和服务商区分。手机、网页、日常桌面和隔离预览各自保存。创建配置的 `+` 仍然可用。

## 服务商识别

- 从 R13 起，Windows x64 桌面端可以在「设置 → 本机 → 模型服务」中选一个未安装的工具，点「一键安装」。支持 Antigravity、DeepSeek Harness、Claude Code、Codex、GitHub Copilot、OpenCode、Pi 和 Oh My Pi。应用会复查命令，登录仍由各工具完成。切换到远程主机后请在目标主机上安装。
- 工具保存在当前后台的 `PASEO_HOME\tools\agents`。只给桌面端管理的后台追加这些工具的目录，已有命令优先。独立版按内置校验值验证，npm 包使用隔离的 Node.js 运行环境和指定版本，禁用安装脚本。安装失败时可重试或打开安装说明。预览版和日常版的工具互相独立。

- Antigravity 使用 `agy acp`。Windows 额外检查用户目录下的标准安装位置和 Codex 安装器重定向位置。只安装图形界面时还需 CLI。
- DeepSeek Harness 由内置插件 `deepseek-harness-provider` 提供，使用 `dsh --profile acp`。Windows 还检查用户的 npm 启动脚本。服务商的账号、模型和授权设置沿用对应 CLI。若模型列表缺项，先检查设置中当前主机的服务商状态和模型筛选，再检查 CLI 登录。手机和网页不需要单独安装 CLI。
- DeepSeek Harness 启动时就确定能否接收图片。默认启动命令会通过 `--patch` 使用 `deepseek-official / deepseek-flash` 声明图片能力，实际请求仍使用会话选择的模型。若自行指定了其他命令、启动参数，或已在 `profiles/acp/cordis.patch.yml` 或主目录的 `cordis.patch.yml` 中配置 `id: acp`，请确认该配置的 `provider` 和 `model` 支持图片。修改后需新建 ACP 连接。
- 先查明确设置的路径和 PATH，再检查 Windows 的补充路径。手工指定的路径无效时不会偷偷切换到其他副本。选择助手后先确认运行权限。

## 构建与发布约定

[三端发布步骤与回退](RELEASE.md)包含离线校验、草稿复核和手动发布。

R 编号只在准备正式发布时升一次。同一轮改动和复测共用一个编号。日常构建默认写入 `artifacts/oh-my-paseo-dev`，加 `-Candidate` 写入候选目录。两者都不会触发本机更新。正式发布使用 `oh-my-paseo-r<编号>` 标签，附上 Windows 安装程序、更新签名、便携 ZIP、安卓 APK、Web ZIP 和校验清单。Windows 便携版未做代码签名，使用可信的发布渠道并核对文件哈希。

## 独立预览

- 测试时双击 `Preview.cmd`。标题末尾的 `Preview` 和六位编号用于区分窗口。每个程序路径对应一个独立目录 `%LOCALAPPDATA%\Oh My Paseo\Previews\<编号>\`，其中 `desktop` 保存界面数据，`daemon` 保存会话和后台设置。首次启动不导入日常版或旧预览版的数据。
- 重复打开同一份预览会回到已有窗口。同一路径重新构建会沿用设置，换目录可并排测试另一份。预览后台只监听本机，自动分配空闲端口，默认关闭中继。新预览默认关闭听写和语音模式，以免每份副本都下载语音模型。需要时可在预览中开启。
- 预览仍能读写当前用户的文件，也能使用已登录的编程工具。请只打开临时项目或单独的 Git 工作副本，不要添加正式主机。
- `Oh My Paseo.exe` 使用 `%APPDATA%\Oh My Paseo` 界面数据，并连接所选后台。未发送的草稿和客户端偏好不会从其他产品目录自动迁移。

## 常用操作

| 目标           | 操作                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 接着上次的任务 | 首页在「最近」「进行中」「待处理」中选择。列表右上角可搜项目、分支、路径，方向键移动，回车打开。全局搜索用 `Ctrl+K`。                                     |
| 切换助手       | 在 `Ctrl+K` 的「全部」里输入 `@`，按最近活动浏览对话。可加标题、工作区名或服务商，例如 `@codex 登录`。方向键选择，回车切换。                              |
| 查看本轮改动   | 折叠步骤时，点摘要旁的「审查改动」，可按执行顺序查看每次编辑或写入。点摘要本身展开完整过程。这里只显示助手返回的内容，工作区当前的 Git 差异仍在变更面板。 |
| 开新任务       | 桌面端点工作区旁的「+」新建会话。需要新建工作区时，在项目上右键或点「…」。选「了解项目」「审查改动」「查看测试」只填入文字，确认后再发送。                 |
| 看进度和结果   | 桌面点标题旁的下拉箭头，手机点右上角「…」，可临时收起或展开已完成的步骤。全局的聊天显示偏好保留。                                                         |
| 专注阅读和分屏 | 桌面点右上角四角框进入专注模式，退出时恢复面板。「+」菜单里可拆分窗格。缩窄窗口后项目和分支移入标题菜单。                                                 |
| 手机切换对话   | 点顶部数字打开工作区标签列表。点模型名称直接换模型，可以横向切换服务商、跨服务商搜索或点滑杆进入其他选项。                                                |
| 改外观         | 打开设置，搜索「字体」或「主题」，回车进入相应分区。                                                                                                      |

## 重新编译

在仓库根目录打开 PowerShell。关闭正在使用的这一份 `Oh My Paseo.exe` 后运行以下命令。官方客户端和其他成品目录中的版本可以保留。如要另存一份，在命令末尾加 `-Edition oh-my-paseo-test`，成品将写到 `artifacts\oh-my-paseo-test`。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\oh-my-paseo\build.ps1 -Target All
```

| 目标                       | 适用场景                                                  | 输出                                                              |
| -------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| `-Target Windows -SkipZip` | 改界面后快速试用，跳过压缩                                | `windows\win-unpacked\Oh My Paseo.exe`                            |
| `-Target Windows`          | 生成安装程序、更新签名和便携 ZIP                          | `Oh-My-Paseo-r<编号>-setup.exe`、对应 `.sig` 及 `windows-x64.zip` |
| `-Target Android`          | 构建并签名，覆盖安装同签名的 Oh My Paseo 包               | `Oh-My-Paseo-r<编号>-android.apk`                                 |
| `-Target Web`              | 生成静态文件，需要网站服务器把前端路由回退到 `index.html` | `web\` 和 `Oh-My-Paseo-r<编号>-web.zip`                           |

- 首次在其他机器上构建 Windows 或网页端，先在项目根目录运行 `npm.cmd ci --include=dev`。这会重建该目录的依赖。测试环境使用 Git、Node.js 24.14.1 和 npm 11.11.0。
- Windows 构建会重新编译捆绑的后台和 CLI。安卓默认复用隔离目录的依赖，只有需要重装依赖时才加 `-RebuildDeps`。
- 官方安装和本地版使用不同的界面配置。本地版的 Windows 界面数据位于 `%APPDATA%\Oh My Paseo`，首次打开可能出现引导，可先跳过。上游官方更新通道保持关闭。保留整个 `win-unpacked`，其中的 `resources`、动态链接库和语言包也要一起移动。
- 构建脚本只写本机文件。不会替换现有网页服务、部署到中继或改动防火墙。网页安装清单和主屏图标只在 Oh My Paseo 导出目录中生成。

## 手机和桌面共用会话

直接启动 `Oh My Paseo.exe` 时沿用 `PASEO_HOME`，缺省为 `%USERPROFILE%\.paseo`。打开桌面端时会连接该目录对应的本地服务。发现已有桌面后台时，Oh My Paseo 避免因版本差异主动替换它。若没有运行中的后台，桌面端可启动随包附带的服务。主动执行设置中的停止或重启操作仍可能中断其他客户端。

安卓包名是 `io.github.muyouluo.ohmypaseo`。首次打开时，在电脑端打开「设置 → 设备 → 配对设备」，用手机端的「扫描二维码」连接这台主机。也可从相册识别配对码或粘贴配对链接。核对主机后再确认。已发送的对话由同一个后台提供，未发送的草稿和外观偏好按设备保留。配对码属于连接凭据，请勿发到聊天或代码仓库。

连接中断时可以继续编辑。当前对话会显示重连提示，新对话在输入内容后会显示主机状态。连接恢复后请核对草稿，再手动发送。界面不会在恢复时自动提交离线编辑的内容。

这份安卓包面向 Android 10 及以上的 ARM64 手机和 x86_64 模拟器。没有关联官方推送项目，应用内可用「状态」查看进度。iOS 和安卓共用大部分界面。安装到 iPhone 另需 macOS、Xcode 和有效的签名。

## 安卓环境和签名

- 默认取项目所在盘的 `Ubu26`，也可以用 `-ToolchainRoot` 指定短目录。Windows 原生编译对路径长度敏感，请选不带空格的短路径。
- JDK 21 来自工具目录的 `jdk-21.0.13.1+2` 或环境变量 `JAVA_HOME`。Android SDK 来自工具目录的 `sdk` 或 `ANDROID_HOME`。本机使用 SDK 36、Build Tools 36.0.0、NDK 27.1.12297006、CMake 3.22.1 和 Gradle 9.3.1。缺少本地 Gradle 时脚本使用项目的 Gradle Wrapper。
- `stage-android.mjs` 将工作树的源文件复制到独立的短路径后才执行 Expo 原生工程生成。每次构建结束会释放这次 Gradle 启动的后台进程。新建、删除源文件或更新原生配置时可能产生新的缓存目录。保留 `.oh-my-paseo-build-id`，它用于区分本项目创建的目录。生成的原生工程只作构建缓存，长期修改写回仓库源文件。
- 相册扫码使用随包的识别器。升级 `expo-camera` 时，同时核对 `patches/expo-camera+57.0.6.patch`、`scripts/postinstall-patches.mjs` 与 `packages/app/package.json` 的 `buildFromSource`。绕过补丁或复用预编译库可能导致没有 Google Play 服务的手机只能用相机扫码。
- 首次签名在 `%LOCALAPPDATA%\Oh My Paseo\Signing` 生成 `oh-my-paseo-android.p12` 和 `oh-my-paseo-android.dpapi`，后者用 Windows 当前用户保护口令。需要原签名才能覆盖安装，后续请沿用同一电脑和账户。重装系统前另做安全的签名备份。不要把签名文件放进源码、安装包或传输目录。

## 设计和验证入口

参考了 [Orca v1.4.307](https://github.com/stablyai/orca/tree/v1.4.307) 的侧栏层级、输入区布局和移动端续接方式。对照版本为 `97a29f12`。这里保留了 Paseo 的工作区、标签页、主机和配对协议。图标源稿位于 `packages/app/assets/images/oh-my-paseo/`。`icon.svg` 用于常规尺寸，`icon-small.svg` 用于 32 像素及以下的 Windows 图标、应用内标志和浏览器标签。修改源稿后，从仓库根目录运行 `node scripts/oh-my-paseo/icons.mjs` 重新生成 PNG 和 ICO，再构建对应平台。

| 用途             | Orca 对照位置                                                                                                                                                                                                                              | 本仓库入口                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 明暗界面和层级   | [主题变量](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/assets/main.css#L290)                                                                                                                                           | `packages/app/src/styles/theme.ts:273`、`packages/app/src/styles/theme.ts:421`                                                            |
| 侧栏、项目和对话 | [侧栏顶部](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/components/sidebar/chrome/SidebarHeader.tsx#L39)                                                                                                                | `packages/app/src/components/sidebar/workspaces-section-header.tsx:27`、`packages/app/src/components/sidebar/open-workspace-chats.tsx:95` |
| 工作区入口       | [工作区输入卡片](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/components/new-workspace/composer/NewWorkspaceComposerCard.tsx#L53)                                                                                       | `packages/app/src/screens/new-workspace/workspace-activity.tsx:315`                                                                       |
| 手机首页和聊天   | [手机首页](https://github.com/stablyai/orca/blob/v1.4.307/mobile/src/home/MobileHomeScreen.tsx#L53)、[手机输入区](https://github.com/stablyai/orca/blob/v1.4.307/mobile/src/session/native-chat/composer/MobileNativeChatComposer.tsx#L61) | `packages/app/src/screens/workspace/compact-workspace-header/index.tsx:37`、`packages/app/src/composer/dock/internal/capacity.ts:70`      |
| 本机配对         | 沿用 Paseo 的确认与鉴权                                                                                                                                                                                                                    | `packages/app/src/components/left-sidebar.tsx:722`、`packages/app/src/components/welcome-screen.tsx:157`                                  |

桌面和手机共用 `packages/app/src/components/model-browser-panes.tsx:356` 的服务商标签。电脑用鼠标滚轮浏览超出宽度的标签，左右键切服务商，上下键选模型，回车确认。搜索时左右键移光标。模型列表的宽度和高度由 `packages/app/src/components/model-browser-panes.tsx:80` 和 `packages/app/src/components/model-browser-panes-view.ts:166` 控制。手机根据可用高度决定面板初始高度，为四行模型和底部搜索留出空间。拖标题或把手可以改变面板高度，列表单独滚动。高度计算见 `packages/app/src/components/mobile-model-page-view.ts:19`，初始选中行的定位见 `packages/app/src/components/mobile-model-page.tsx:702`。桌面标题栏的折叠顺序见 `packages/app/src/screens/workspace/workspace-screen.tsx:491`。

安卓横屏时，有些系统会先从应用视图中扣除三键导航栏。原生模块在同一次布局中比较视图宽度、系统窗口和导航栏，避免重复缩进。尺寸换算见 `packages/app/modules/paseo-window-layout/android/src/main/java/sh/paseo/windowlayout/WindowGeometryPayload.kt:67`。系统留白、界面布局和折叠屏事件会合并到同一帧读取。窗口首次获得焦点时，再向界面确认一次有效尺寸，见同目录的 `PaseoWindowLayoutModule.kt:41`。回归时在两个横屏方向分别打开和关闭文件面板，保留面板打开的状态冷启动和覆盖安装，确认两侧没有重复留白，面板中的刷新和更多操作都可见。

在 `packages/app` 目录中可以单独复查工作区、输入框、相册和配对流程。浏览器用例需要 Playwright Chromium 与已构建的项目依赖。

```powershell
npx.cmd --no-install vitest run src/screens/new-workspace/activity.test.ts src/composer/dock/internal/capacity.test.ts src/hosts/add-host/internal/pair-scan-model.test.ts --bail=1
npx.cmd --no-install vitest run src/components/mobile-model-page-view.test.ts src/components/ui/scroll-reveal.test.ts src/components/adaptive-modal-sheet-lifecycle.test.tsx --bail=1
npx.cmd --no-install vitest run src/components/settings/row-density.browser.test.tsx src/usage/pinned.test.ts src/usage/format.test.ts src/utils/time.test.ts --bail=1
npx.cmd --no-install playwright test e2e/browser/new-workspace-composer-draft.spec.ts e2e/browser/workspace-split-header.spec.ts --workers=1
npx.cmd --no-install playwright test e2e/browser/model-search-across-providers.spec.ts e2e/browser/workspace-tab-switcher-rename.spec.ts --workers=1
npx.cmd --no-install playwright test e2e/browser/turn-collapse.spec.ts --grep "switching transcript detail" --workers=1
npx.cmd --no-install playwright test e2e/browser/offline-draft.spec.ts e2e/browser/viewed-agent-timelines.spec.ts --grep "offline workspace draft|the sidebar and the tab strip|keeps an editable draft offline|preserves reconnecting toast" --workers=1
```
