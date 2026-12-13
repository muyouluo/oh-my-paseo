# Oh My Paseo 本地构建

Windows、Android 和 Web 使用同一份界面源码。默认输出到 `artifacts/oh-my-paseo-r4`，版本号沿用上游 0.21.1。构建不会部署公网服务。

## 选择启动入口

- `Preview.cmd` 使用独立的 `%APPDATA%\Oh My Paseo Preview` 界面数据和 `%LOCALAPPDATA%\Oh My Paseo\Preview` 后台数据，监听 `127.0.0.1:18361`，默认关闭中继。启动前确认没有其他程序占用该端口。它仍能访问当前用户的文件和本地编程工具，只用测试项目，不要添加正式主机。
- `Oh My Paseo.exe` 使用 `%APPDATA%\Oh My Paseo` 界面数据，并连接所选后台。未发送的草稿和客户端偏好不会从其他产品目录自动迁移。

## 常用操作

| 目标           | 操作                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 接着上次的任务 | 首页在「最近」「进行中」「待处理」中选择。列表右上角可搜项目、分支、路径，方向键移动，回车打开。全局搜索用 `Ctrl+K`。                             |
| 开新任务       | 侧栏搜索框旁点新建。未选项目时可先写草稿，再选项目。已有工作区内点「+」新建对话，选「了解项目」「审查改动」「查看测试」只填入文字，确认后再发送。 |
| 看进度和结果   | 桌面点标题旁的下拉箭头，手机点右上角「…」，可临时收起或展开已完成的步骤。全局的聊天显示偏好保留。                                                 |
| 专注阅读和分屏 | 桌面点右上角四角框进入专注模式，退出时恢复面板。「+」菜单里可拆分窗格。缩窄窗口后项目和分支移入标题菜单。                                         |
| 手机切换对话   | 点顶部数字打开工作区标签列表。点模型名称直接换模型，可以横向切换服务商、跨服务商搜索或点滑杆进入其他选项。                                        |
| 改外观         | 打开设置，搜索「字体」或「主题」，回车进入相应分区。                                                                                              |

## 重新编译

在仓库根目录打开 PowerShell。关闭正在使用的这一份 `Oh My Paseo.exe` 后运行以下命令。官方客户端和其他成品目录中的版本可以保留。如要另存一份，在命令末尾加 `-Edition oh-my-paseo-test`，成品将写到 `artifacts\oh-my-paseo-test`。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\oh-my-paseo\build.ps1 -Target All
```

| 目标                       | 适用场景                                                  | 输出                                   |
| -------------------------- | --------------------------------------------------------- | -------------------------------------- |
| `-Target Windows -SkipZip` | 改界面后快速试用，跳过压缩                                | `windows\win-unpacked\Oh My Paseo.exe` |
| `-Target Windows`          | 生成完整便携目录及压缩包                                  | `Oh-My-Paseo-<版本>-windows-x64.zip`   |
| `-Target Android`          | 构建并签名，覆盖安装同签名的 Oh My Paseo 包               | `Oh-My-Paseo-<版本>-android.apk`       |
| `-Target Web`              | 生成静态文件，需要网站服务器把前端路由回退到 `index.html` | `web\`                                 |

- 首次在其他机器上构建 Windows 或网页端，先在项目根目录运行 `npm.cmd ci --include=dev`。这会重建该目录的依赖。测试环境使用 Git、Node.js 24.14.1 和 npm 11.11.0。
- 改过服务端或 CLI 后，加 `-RebuildDeps` 重建桌面捆绑的服务。安卓会重新安装隔离目录里的依赖。常规界面改动直接重编即可。
- 官方安装和本地版使用不同的界面配置。本地版的 Windows 界面数据位于 `%APPDATA%\Oh My Paseo`，首次打开可能出现引导，可先跳过。本地版没有官方自动更新，重新编译后打开新的程序即可。保留整个 `win-unpacked`，其中的 `resources`、动态链接库和语言包也要一起移动。
- 构建脚本只写本机文件。不会替换现有网页服务、部署到中继或改动防火墙。网页安装清单和主屏图标只在 Oh My Paseo 导出目录中生成。

## 手机和桌面共用会话

桌面端沿用 `PASEO_HOME`，缺省为 `%USERPROFILE%\.paseo`。打开桌面端时会连接该目录对应的本地服务。发现已有桌面后台时，Oh My Paseo 避免因版本差异主动替换它。若没有运行中的后台，桌面端可启动随包附带的服务。主动执行设置中的停止或重启操作仍可能中断其他客户端。

安卓包名是 `io.github.muyouluo.ohmypaseo`。首次打开时，用桌面侧栏的「配对手机」和手机端的「扫描二维码」连接同一主机。也可从相册识别配对码或粘贴配对链接。核对主机后再确认。已发送的对话由同一个后台提供，未发送的草稿和外观偏好按设备保留。配对码属于连接凭据，请勿发到聊天或代码仓库。

连接中断时可以继续编辑。当前对话会显示重连提示，新对话在输入内容后会显示主机状态。连接恢复后请核对草稿，再手动发送。界面不会在恢复时自动提交离线编辑的内容。

这份安卓包面向 Android 10 及以上的 ARM64 手机和 x86_64 模拟器。没有关联官方推送项目，应用内可用「状态」查看进度。iOS 和安卓共用大部分界面。安装到 iPhone 另需 macOS、Xcode 和有效的签名。

## 安卓环境和签名

- 默认取项目所在盘的 `Ubu26`，也可以用 `-ToolchainRoot` 指定短目录。Windows 原生编译对路径长度敏感，请选不带空格的短路径。
- JDK 21 来自工具目录的 `jdk-21.0.13.1+2` 或环境变量 `JAVA_HOME`。Android SDK 来自工具目录的 `sdk` 或 `ANDROID_HOME`。本机使用 SDK 36、Build Tools 36.0.0、NDK 27.1.12297006、CMake 3.22.1 和 Gradle 9.3.1。缺少本地 Gradle 时脚本使用项目的 Gradle Wrapper。
- `stage-android.mjs` 将工作树的源文件复制到独立的短路径后才执行 Expo 原生工程生成。每次构建结束会释放这次 Gradle 启动的后台进程。新建、删除源文件或更新原生配置时可能产生新的缓存目录。保留 `.oh-my-paseo-build-id`，它用于区分本项目创建的目录。生成的原生工程只作构建缓存，长期修改写回仓库源文件。
- 相册扫码使用随包的识别器。升级 `expo-camera` 时，同时核对 `patches/expo-camera+57.0.6.patch`、`scripts/postinstall-patches.mjs` 与 `packages/app/package.json` 的 `buildFromSource`。绕过补丁或复用预编译库可能导致没有 Google Play 服务的手机只能用相机扫码。
- 首次签名在 `%LOCALAPPDATA%\Oh My Paseo\Signing` 生成 `oh-my-paseo-android.p12` 和 `oh-my-paseo-android.dpapi`，后者用 Windows 当前用户保护口令。需要原签名才能覆盖安装，后续请沿用同一电脑和账户。重装系统前另做安全的签名备份。不要把签名文件放进源码、安装包或传输目录。

## 设计和验证入口

参考了 [Orca v1.4.307](https://github.com/stablyai/orca/tree/v1.4.307) 的侧栏层级、输入区布局和移动端续接方式。对照版本为 `97a29f12`。这里保留了 Paseo 的工作区、标签页、主机和配对协议。应用标志的路径保存在 `packages/app/assets/images/oh-my-paseo/mark.json`。执行 `node scripts/oh-my-paseo/icons.mjs` 可重新生成桌面和手机图标。

| 用途             | Orca 对照位置                                                                                                                                                                                                                              | 本仓库入口                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 明暗界面和层级   | [主题变量](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/assets/main.css#L290)                                                                                                                                           | `packages/app/src/styles/theme.ts:273`、`packages/app/src/styles/theme.ts:421`                                                            |
| 侧栏、项目和对话 | [侧栏顶部](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/components/sidebar/chrome/SidebarHeader.tsx#L39)                                                                                                                | `packages/app/src/components/sidebar/workspaces-section-header.tsx:27`、`packages/app/src/components/sidebar/open-workspace-chats.tsx:95` |
| 工作区入口       | [工作区输入卡片](https://github.com/stablyai/orca/blob/v1.4.307/src/renderer/src/components/new-workspace/composer/NewWorkspaceComposerCard.tsx#L53)                                                                                       | `packages/app/src/screens/new-workspace/workspace-activity.tsx:315`                                                                       |
| 手机首页和聊天   | [手机首页](https://github.com/stablyai/orca/blob/v1.4.307/mobile/src/home/MobileHomeScreen.tsx#L53)、[手机输入区](https://github.com/stablyai/orca/blob/v1.4.307/mobile/src/session/native-chat/composer/MobileNativeChatComposer.tsx#L61) | `packages/app/src/screens/workspace/compact-workspace-header/index.tsx:37`、`packages/app/src/composer/dock/internal/capacity.ts:70`      |
| 本机配对         | 沿用 Paseo 的确认与鉴权                                                                                                                                                                                                                    | `packages/app/src/components/left-sidebar.tsx:722`、`packages/app/src/components/welcome-screen.tsx:157`                                  |

模型列表的宽度和高度由 `packages/app/src/components/model-browser-panes.tsx:80` 和 `packages/app/src/components/model-browser-panes-view.ts:170` 控制。手机根据可用高度决定面板初始高度，为四行模型和底部搜索留出空间。拖标题或把手可以改变面板高度，列表单独滚动。高度计算见 `packages/app/src/components/mobile-model-page-view.ts:19`，初始选中行的定位见 `packages/app/src/components/mobile-model-page.tsx:821`。桌面标题栏的折叠顺序见 `packages/app/src/screens/workspace/workspace-screen.tsx:491`。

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
