# Oh My Paseo 三端发布

## 日常开发

推送到 `main`、创建或更新拉取请求时，[Oh My Paseo CI](../../.github/workflows/ci.yml) 自动构建后台、检查类型并运行定向测试。日常修改、提交、预览和测试都沿用当前 R 编号。本机开发构建写入 `artifacts/oh-my-paseo-dev`，日常版不会从这里安装更新。

## 正式发布

仅在获准发布后使用独立的 Windows 发布副本。将经过审查的改动提交到这个副本的 `main` 分支，确保它包含远端最新的 `main`。检查 `git status`，将发布说明、私有配置、签名密钥和日志留在仓库外面。发布机需要 [三端构建环境](README.md)、Python 3.11+、已登录的 GitHub CLI 和已有的签名身份。以下命令都在独立副本的根目录执行。

### 1. 查看版本并签名构建

```powershell
py -3 -B scripts/oh-my-paseo/ship.py status
py -3 -B scripts/oh-my-paseo/ship.py build
```

`status` 只读。明确执行 `build` 后，从 GitHub 最新正式版取下一个 R 编号，在此副本里调用 `release.py begin`、`npm ci`、`build.ps1 -Target All -Candidate` 和 `release.py prepare`。例如上次发布 R14，本轮构建和重试都用 R15。构建不会直接推送代码、创建标签或公开安装包。候选成品位于 `artifacts/oh-my-paseo-candidate<编号>`。构建记录 `build.json` 只保存在本地。

脚本校验安装程序中的 Windows ZIP、应用内更新签名、网页包、安卓包名、版本、架构、安装权限与签名身份。请用 `Preview.cmd`、安卓模拟器覆盖安装和独立浏览器检查成品。依赖或源码发生变化时重新构建。

Windows 应用内更新使用项目的 RSA 签名，系统仍可能提示未知发布者。私钥由当前 Windows 用户通过 DPAPI 加密存放在 `%LOCALAPPDATA%\Oh My Paseo\Signing\windows-release.dpapi`。请保留签名用户、密钥和恢复能力，单独复制密文到另一台电脑不能保证恢复。不得自行初始化新密钥。Windows 和安卓的私钥均留在本机，GitHub 使用公钥和证书指纹复核。

### 2. 上传草稿并在 GitHub 复核

```powershell
py -3 -B scripts/oh-my-paseo/ship.py draft --notes ..\release-notes.md
```

`draft` 复核本地文件，只提交版本清单，一次性推送已审查的 `main` 和对应标签。该步骤会公开源码和标签。上传到草稿的文件限定为 Windows 安装包、更新签名、便携 ZIP、安卓 APK、网页 ZIP 和 `SHA256SUMS`。脚本将标签和本地记录的校验文件摘要传给 [Oh My Paseo release](../../.github/workflows/oh-my-paseo-release.yml)，默认只复核草稿。推送同时触发 CI。

如果上传中断，先检查远端分支、标签、草稿和已有文件。标签已经推送时保留原标签，用 GitHub CLI 补齐原草稿后运行 `py -3 -B scripts/oh-my-paseo/ship.py check`。复核失败或说明调整后也可用 `check` 重试。不要覆盖已发布版本。

### 3. 正式发布并验证

```powershell
py -3 -B scripts/oh-my-paseo/ship.py publish --feed 'D:\example\oh-my-paseo\artifacts'
```

将示例目录换成日常版 `local-feed.txt` 指向的现有 `artifacts` 目录。不使用本机更新目录时可省略 `--feed`。脚本检查草稿和上次复核结果，等待该提交的 CI 通过，再请求正式发布。GitHub 会重新下载并复核所有附件，确认主分支、标签、版本、说明和附件未变才公开。

[Oh My Paseo verify](../../.github/workflows/oh-my-paseo-verify.yml) 在发布后检查最新版本、匿名更新接口、桌面备用地址、六个公开下载、签名和校验值。匿名接口触发 GitHub 限流时会记录警告，安卓的自动发现结果仍待确认。这个只读工作流也可单独运行。通过网页手动公开正式版时，发布事件也会触发验证。

验证成功后脚本将同一批六个文件先复制到临时目录，再整体改名为 `oh-my-paseo-r<编号>`。如发布后检查失败，请先看 GitHub 上的正式版状态。已经公开时单独重跑验证，必要时用 `ship.py promote --feed <目录>` 补齐本地更新目录。任何现有正式目录都不会被覆盖。

## 手动恢复

在 GitHub Actions 中选择 **Oh My Paseo release**，从 `main` 运行。填入标签和本机 `release.py prepare` 输出的 `SHA256SUMS` 摘要。默认关闭 `publish` 时仅复核，明确勾选后才会发布。仓库需要开启 Actions，允许固定到提交的 `actions/checkout` 和 `actions/setup-node`，保留默认只读权限。读取私有草稿和发布的两个任务单独申请写权限。

Windows 和安卓会自动检查版本，也可在「设置 → 关于」手动检查。安装更新需要用户确认。托管网页需单独部署 [Web ZIP](../../oh-my-paseo/README.md)，核对站点的 `/oh-my-paseo.json`。发布不会自动重启日常后台或启动网页服务。

## 回退

Windows 运行旧目录的 `UseThisVersion.cmd`，待任务结束后切回旧程序。网页恢复旧目录并重新加载。安卓请保留原安装和数据，修复后用相同签名和更高版本号发布。
