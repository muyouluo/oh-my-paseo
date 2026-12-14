# Oh My Paseo 三端发布

## 本地准备

日常迭代只做这一节。先递增 `packages/app/oh-my-paseo.json` 中的 `revision`，再从同一份源代码生成三端成品。保留上一轮目录和安卓签名，发布过的编号不复用。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\oh-my-paseo\build.ps1 -Target All
py -3 scripts/oh-my-paseo/release.py prepare
```

校验需要 Python 3.11 或更新版、Node.js、Android SDK Build Tools 36.0.0 和 Java。默认查同盘的 `Ubu26`，也可传 `--sdk` 和 `--java`。脚本核对两个 ZIP 的内容、版本和 Windows 公钥，确认安装程序内嵌同一份 ZIP 并验证 `.exe.sig`。同时检查 APK 包名、版本、架构、安装权限和签名身份。

通过后在同轮目录生成 `SHA256SUMS`，记录终端最后一行的 64 位摘要。每次重新构建后重新校验。用 `Preview.cmd`、安卓模拟器覆盖安装和独立浏览器检查本轮成品。

Windows 使用项目自己的 RSA 签名校验应用内更新，系统仍可能提示未知发布者。私钥由生成它的 Windows 用户通过 DPAPI 加密存放在 `%LOCALAPPDATA%\Oh My Paseo\Signing\windows-release.dpapi`，仓库仅保留 `windows/update-key.json` 公钥。请保留该用户的密钥及恢复能力，单独复制密文到另一台电脑不能保证恢复。不要重新初始化或直接换公钥，已安装的应用会拒绝新签名。没有签名密钥时可用 `-Target Windows -SkipZip` 做本机预览。

## GitHub 草稿和正式发布

仅在获准发布后，在独立发布环境操作。开发目录不发布。发布前确认代码已审查，远端标签指向当前 `main` 的构建提交，校验通过的文件与该提交对应。不要上传整个成品目录、日志、用户目录、证书私钥或环境文件。

1. 在已登录 GitHub CLI 的发布环境，进入只存放本轮发布文件的目录。把下面的 R11 换为实际编号，附上本轮变更说明。

```powershell
gh release create oh-my-paseo-r11 --repo muyouluo/oh-my-paseo --verify-tag --draft --title "Oh My Paseo R11" --notes-file release-notes.md Oh-My-Paseo-r11-setup.exe Oh-My-Paseo-r11-setup.exe.sig Oh-My-Paseo-r11-windows-x64.zip Oh-My-Paseo-r11-android.apk Oh-My-Paseo-r11-web.zip SHA256SUMS
```

2. 在 Actions → Oh My Paseo release → Run workflow 选择 `main`，填标签和本地记录的 `SHA256SUMS` 摘要。保持 `publish` 关闭进行复核。它会下载该草稿的 6 个附件，检查版本递增、签名、文件内容和校验值。流程需要仓库开启 Actions，并允许该工作流写入 Releases。构建机私钥留在本地。
3. 检查说明和校验结果，确认发布后再执行同一流程，勾选 `publish`。工作流重新验证，确认草稿未变，然后发布并检查最新发布标签。未勾选时不会发布。若显示失败，先查看 Releases 实际状态，尤其是最后的发布后检查。
4. Windows 和安卓会自动检查版本，也可在「设置 → 关于」手动检查。Windows 会验证更新签名并重启，安卓需在系统界面确认安装。私有仓库需在登录后的浏览器打开 Releases。网页站点单独部署 [Web ZIP](../../oh-my-paseo/README.md)，保留旧站点目录以便切回。打开部署地址的 `/oh-my-paseo.json` 核对编号，再检查加载。发版不会替换在运行的后台。

## 回退

Windows 运行旧目录的 `UseThisVersion.cmd`，待任务结束后切回旧程序。Web 恢复旧目录后重新加载。安卓不要卸载清数据，修复后用相同签名和更高版本号发新版。若已发布版本有问题，保留原标签及校验记录，使用新编号发布修复。
