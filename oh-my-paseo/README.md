# Oh My Paseo 独立网页服务

这个入口适合自托管网页和远程配对。只使用桌面应用时可以跳过。只想在这台电脑的浏览器中使用新版界面，按[本机网页](../scripts/oh-my-paseo/README.md#启动与更新)操作即可，无需另起配对后台。

## 部署准备

在独立工作副本构建网页服务。首次运行前设定自己的中继域名，不含协议、端口或路径。示例域名仅用于说明。

```powershell
npm.cmd ci --include=dev
npm.cmd run build:server
npm.cmd run build:daemon-web-ui
$env:OH_MY_PASEO_RELAY_HOST = "relay.example.org"
.\Start-OhMyPaseo.cmd
```

打开 `http://127.0.0.1:18371/`，确认首次直连目标为本机端口 18371。二维码和连接密码仅供本人使用。关闭配对窗口后服务继续运行。用 `Stop-OhMyPaseo.cmd` 停止本服务。

- 数据目录是 `%LOCALAPPDATA%\Oh My Paseo\Web`。桌面默认后台与网页后台的会话独立。
- 首次初始化会创建新的主机身份。已有设备不会自动切换。更换域名或主机前先处理现有配对，保留原始配置和恢复途径。
- [Nginx 模板](deploy/agent.nginx.template)需要在部署机上替换 `__RELAY_HOST__` 和 `__SERVER_ID__`，并核对证书、静态文件路径和本地中继端口。模板依赖已有的 `$connection_upgrade` 映射和 gzip_static 模块。
- 本地网页文件位于 `packages/server/dist/server/web-ui`。单独部署静态文件，保留对应的压缩文件和上一版资源。不要上传运行目录、配对信息或密钥。

## 任务概览

`oh-my-paseo-turns` 从 [turns](turns) 加载，记录运行状态、耗时和授权请求。仅将当前任务和最近 50 个已结束轮次保存在内存。重启会重置统计，会话历史由后台另行保存。

```powershell
node node_modules/typescript/bin/tsc -p oh-my-paseo/turns/tsconfig.json
node node_modules/vitest/vitest.mjs run oh-my-paseo/turns/server/records.test.ts --bail=1
```
