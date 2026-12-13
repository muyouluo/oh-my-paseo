# Oh My Paseo

**Your agents. Your workflow. Your way.**

在电脑上启动编程任务，出门后从手机查看进度、处理授权、继续对话。Oh My Paseo 基于 [Paseo 0.21.1](https://github.com/getpaseo/paseo/tree/cfdc734f2bf8a4468138ed1ac9d90510ab872b80) 独立维护，保留原有的主机连接、工作区、插件和通信协议。

## 日常使用

- 在首页搜索项目、分支或工作区，按最近活动、进行中和待处理筛选。
- 在侧栏按项目或状态组织工作区。多个工作区可以同时展开，单独记忆折叠状态。
- 在同一工作区切换对话、拆分窗格、折叠执行步骤或进入专注模式。
- 手机可用相机或相册识别配对码。已发送的消息由连接的后台保存，未发送的草稿留在当前设备。

## 本地构建

准备 Node.js 24 和 npm 11。在独立的 Windows 工作副本根目录运行下列命令。

```powershell
npm.cmd ci --include=dev
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\oh-my-paseo\build.ps1 -Target Windows -SkipZip
```

成品位于 `artifacts/oh-my-paseo-r4/windows/win-unpacked/Oh My Paseo.exe`。直接启动会沿用所选的 Paseo 后台。测试时使用同目录的 `Preview.cmd`，并只打开临时项目。安装和升级前先读[构建与验收](scripts/oh-my-paseo/README.md)。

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

使用 `origin` 保存本仓库，使用 `upstream` 获取 [Paseo](https://github.com/getpaseo/paseo) 的更新。上游版本升级在单独分支验证。原有 `@getpaseo/*` 依赖、`PASEO_*` 设置和 `paseo` 命令保留兼容性。安装依赖和构建 CLI 后，可运行 `npx.cmd --no-install ompaseo --help`。

## 来源

Paseo 由 Mohamed Boudra 和贡献者开发。本项目沿用 [Apache-2.0 许可证](LICENSE)，第三方组件遵循各自的许可证。参见[修改说明](scripts/oh-my-paseo/NOTICE.txt)和[上游文档](https://github.com/getpaseo/paseo/tree/v0.21.1)。
