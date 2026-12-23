# Oh My Paseo

**一个纯粹、优雅、易用的多 Agent 工作台。**

在电脑上启动编程任务，出门后从手机查看进度、处理授权、继续对话。Oh My Paseo 基于 [Paseo 0.22.3](https://github.com/getpaseo/paseo/tree/065d94f59e1d684b2290a5cd95860081164ada4e) 独立维护，保留原有的主机连接、工作区、插件和通信协议。

工作台沿用 Paseo 的连接、服务商配置和对话界面。单台主机的扩展优先使用插件。跨主机接力、客户端设置和安装更新由独立的[产品适配器](docs/upstream.md)接入。

## 启动与升级

首次安装 Windows 日常版，先等任务结束并退出旧窗口，再运行 `Oh-My-Paseo-r<版本号>-setup.exe`。以后在「设置 → 关于」点「更新并重启」。遇到任务运行中，可选「任务结束后更新」。测试用便携包里的 `Preview.cmd`，它有独立的后台和数据目录。

手机首次安装 APK 后扫码配对，后续更新在应用内下载，由安卓确认覆盖安装。本机静态网页用 `Open-OhMyPaseo-Web.cmd`，需先构建 Web。三端共用 R 编号，设置 → 关于显示当前客户端的版本。详见[启动与更新](scripts/oh-my-paseo/README.md#启动与更新)。

## 日常使用

- 连接工作电脑和远程主机，为各台主机选择服务商及订阅配置。会话、工作区、模型切换和权限审批沿用 Paseo。
- 在「设置 → 通用」打开「接力工作台」，即可从侧栏找会话或直接选取一条回复。新设备默认关闭。
- 选取最多四条回复，核对来源和目标主机，选择交叉审查、综合方案或继续实施。生成的草稿可以编辑，只有手动发送之后才会开始新任务。
- 已发送的消息由对应主机保存。接力开关和未发送的草稿保留在当前设备。详见[工作区与数据边界](docs/oh-my-paseo-workspaces.md)。

## 本地构建

准备 Node.js 24 和 npm 11。在独立的 Windows 工作副本根目录运行下列命令。

```powershell
npm.cmd ci --include=dev
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\oh-my-paseo\build.ps1 -Target Windows -Edition oh-my-paseo-dev -SkipZip
```

测试时打开 `artifacts/oh-my-paseo-dev/Preview.cmd`，并使用临时项目。不同目录的预览有各自的界面数据、后台和端口。直接打开 `Oh My Paseo.exe` 会沿用日常后台。安装和升级前先读[构建与验收](scripts/oh-my-paseo/README.md)。

## 项目入口

| 用途                         | 路径                                                              |
| ---------------------------- | ----------------------------------------------------------------- |
| 桌面与移动端共享界面         | [packages/app](packages/app)                                      |
| Windows 外壳                 | [packages/desktop](packages/desktop)                              |
| 后台与命令行                 | [packages/server](packages/server) · [packages/cli](packages/cli) |
| 本地网页、远程配对与任务概览 | [oh-my-paseo](oh-my-paseo/README.md)                              |
| 架构与开发约定               | [CLAUDE.md](CLAUDE.md) · [docs](docs/architecture.md)             |

## 迭代方式

保持 `main` 可构建，每个需求从它创建一条短分支，在独立的开发副本中修改与测试。先验收候选包，再合并和标记版本。推送不会自动替换本机软件。旧版本和后台的切换分开操作，保留可从 Windows 直接启动的上一版。

使用 `origin` 保存本仓库，使用 `upstream` 获取 [Paseo](https://github.com/getpaseo/paseo) 的更新。[同步与回归指南](docs/upstream.md)说明了定时试合并、工作台模块边界和视觉验收流程。原有 `@getpaseo/*` 依赖、`PASEO_*` 设置和 `paseo` 命令保留兼容性。安装依赖和构建 CLI 后，可运行 `npx.cmd --no-install paseo --help`。

## 来源

Paseo 由 Mohamed Boudra 和贡献者开发。本项目沿用 [Apache-2.0 许可证](LICENSE)，第三方组件遵循各自的许可证。参见[修改说明](scripts/oh-my-paseo/NOTICE.txt)和[上游文档](https://github.com/getpaseo/paseo/tree/v0.22.3)。
