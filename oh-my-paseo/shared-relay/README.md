# 私人中继管理

适配 Oh My Paseo R16 的可选目录插件与 Ubuntu 接入网关。只把 `plugin/`、`Install.cmd`、`Install.ps1` 和 `START.md` 打进同事安装包。保留用户原有配对方式。个人主机继续使用原转发规则。

## 管理员

在管理员环境设置 `OMP_RELAY_HOST`（不含端口的中继域名，只解析到一个公网 IPv4 地址）及 `OMP_RELAY_REGION`（ECS 地域）。分发邀请时一并提供域名和端口。首次在服务器上运行 `install.sh` 还需设置 `OMP_RELAY_HOST` 与 `OMP_RELAY_SITE_SHA256`，后者来自已审核的原始站点文件。不要自动读取待安装机器上的当前摘要作为校验值。

在已配置阿里云 CLI 的电脑上，双击 `Admin.cmd`。它通过当前 Windows 用户已有的阿里云 CLI 配置和云助手执行固定的管理命令。也可以直接调用下面的 PowerShell 命令，CLI 路径可用 `-Aliyun` 指定。

```powershell
.\manage.ps1 list
.\manage.ps1 issue -Label guest01 -Hours 24 -KiB 1024
.\manage.ps1 limit -Id 3 -KiB 256
.\manage.ps1 revoke -Id 3
```

请按列表实际编号操作。没有独立的公网管理入口。每个邀请码只显示一次，明文在本地生成，云助手仅接收摘要。名称使用不含个人信息的别名。限速为主机所有连接的上行和下行合计。计数为中继收到的 WebSocket 数据字节，含握手后的控制帧，按授权累计。与阿里云计费口径不同。已绑定表示授权有效，不能据此判断是否在线。失效时间只限制首次激活。

## 连接与隔离

- `gateway.py` 在 ECS 回环地址 4319 验证主机令牌，将符合条件的 v2 连接交给 4318 的现有中继。服务按授权编号管理连接、计数和限速。每秒核对一次撤销状态。SQLite 只保存授权及摘要、主机标识、期限、速率和字节计数，撤销后删除主机标识和凭据摘要。最后一秒的流量在异常退出时可能未写入。
- 插件只在本机回环地址监听。后台把原有加密帧交给插件，插件通过 TLS 连接网关，并单独提供主机凭据。手机仍按原协议端到端加密，连接二维码携带公网地址。使用邀请前设置主机密码。主机授权不能代替手机配对和主机认证。
- 只更改本机 `config.json` 的 `daemon.relay`。R11 的插件 API 不能热切换中继地址，因此保存后需重启后台。原配置及主机凭据保存在主机自己的 `private-relay.json`，请勿复制给其他人。禁用插件前先恢复。插件异常时，可停机后将其中 previous 恢复到配置的 daemon.relay，previous 为空则删除 daemon.relay 自定义项并显式设 enabled 为 false。
- 管理命令和 `install.sh` 仅适用于这台服务器。安装脚本校验原 nginx 站点摘要，会拒绝覆盖已改动的站点。首次部署自动备份原站点。回退时先恢复备份的 agent-tunnel，经 nginx -t 检查后重载，再停用 omp-relay.service。保留 /var/lib/omp-relay/members.db，勿覆盖个人主机规则。
- 开发验证使用 `npm run typecheck`、`python -B -m unittest -v test_gateway.py`。浏览器界面用 packages/app 下的 `vitest run src/plugins/private-relay.browser.test.tsx`。在空白的独立主机上做接入测试，不复用日常目录。
