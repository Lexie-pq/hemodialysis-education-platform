# V1.0 受控部署手册

## V2.0 · 2026-12-28

当前以 [V2 服务器交接](V2_SERVER_HANDOFF.md) 为准。保留已有 HTTPS、证书、服务网络与数据，先核对线上差异。以下为 V1 历史。

## 2026-12-24 · 公网 HTTPS 入口

ECS 演示入口已使用受信任的 IP 证书和独立 Nginx 反向代理。使用项目方提供的 HTTPS 链接即可登录，无需 SSH 隧道。原隧道留作备用。仅使用示例问题，禁止输入真实患者信息。TCP 80 仅处理 ACME 验证和跳转，443 代理至回环 8080。独立入口先检查目标主机和浏览器 Origin，再将请求转到本机应用。证书由 Certbot webroot 申请，cron 每日检查两次，续期脚本已成功执行一次。项目容器均采用 unless-stopped。独立代理配置、定时任务和证书在服务器单独管理，重新创建模型容器时需复核重启策略及网络。

## 2026-12-24 · ECS 实测更新

目标 ECS 已运行基于 68c3ac4 的 Nginx、API 和 SQLite。管理员报告构建时使用 umask 077，源码归属 root 导致非 root API 进程读取 main.py 失败。Dockerfile 的 COPY --chown=10001:10001 backend/app backend/app 将应用目录归属运行用户，保留原权限并避免放宽全局 umask。管理员已在现有镜像使用相同修复。本次没有重新构建服务器。部署账号仅限 SFTP 及转发至服务器回环 8080。核对主机和用户指纹后上传两份 JSONL，逐文件回下载校验 SHA-256，再上传空 READY。服务随后从 0/0 变为 9/9。凭据单独保存于本机用户专属 ACL 目录。

2026-12-23 仅完成本地应用验证、Compose YAML 解析和脚本静态检查。以下为获准登录后执行的步骤。目标主机、容器构建、HTTPS 和外部访问均待验证。

## 先看资源与权限

通过管理员授权的项目 SSH 别名连接，先从独立渠道核对主机指纹。也可按[阿里云 Workbench CLI 说明](https://www.alibabacloud.com/help/zh/ecs/user-guide/connect-to-an-instance-through-workbench-cli/)配置受限临时身份。不得尝试未知账号、修改安全组或覆盖已有应用。

在本地 Git Bash 执行 `ssh fyp-host 'sh -s' < inspect-server.sh`。脚本不提权，列出系统资源、进程监听、容器、软件和软件源 HTTP 状态。输出仅供本地检查。另查实际项目挂载点的 df、可用内存峰值、服务归属和授权模型端点的连通性。无权查看时请管理员确认。不要假定端口空闲或存在 GPU。

用户提供的规格为 Ubuntu 22.04、2 vCPU、4 GiB、1 Mbps，尚未登录核实。先试单进程 API + SQLite WAL + Nginx 静态资源和反代。逐个构建镜像，观察内存和磁盘，必要时在相同架构的可信构建机离线构建并导入镜像。Web 和 API 内存上限为 128 MiB 和 1200 MiB，不限制构建阶段。日志滚动，静态资源缓存 30 天，API 禁缓存。轻量路径无需 GPU。

[RAGFlow 官方要求](https://ragflow.io/docs)包括至少 4 核、16 GB 内存和 50 GB 空闲空间。安装前按选定版本复核。可考虑 80–100 GB 总盘，实测决定带宽。达标后再评估检索栈及独立模型资源。禁止在小实例上直接部署完整大模型。订阅升级按剩余有效期及配置差额结算，按量实例需核对目标规格单价。需要实例族、地域库存、原订单及折扣才能确定差价。以[官方计费说明](https://www.alibabacloud.com/help/en/ecs/subscription)及控制台变配预览为准，未获授权不得下单。

## 首次部署

使用已有 Docker Engine、支持 up --wait 的 Compose v2、Git、Python 3、curl。确认 8080 未被占用，使用仅项目成员可访问的非 root 目录，核查现有同名 Compose 项目和 volume。空目录首次操作如下。

```sh
umask 077
git clone https://github.com/Lexie-pq/hemodialysis-education-platform.git
cd hemodialysis-education-platform
python3 -m backend.setup_demo --mode local_rag
mkdir -p private_data/server-corpus
```

仅将获准用于目标环境的规范化文件按[数据清单](DATA_MANIFEST.md)放入 server-corpus。不得复制整个 private_data。使用专用项目组，确保文件与目录同组，文件权限 640。脚本保存目录组号到 .env 供 API 只读挂载。保持 .env 权限 600，不要在日志输出配置。不要复用本机密码。

```sh
sh deploy.sh
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
```

健康响应仅表示进程可达。local_rag 还应确认 available=true、data_status=configured、片段和题目计数与授权文件相符。缺数据时只可检查空壳。访问方式为本机执行 `ssh -N -L 8080:127.0.0.1:8080 fyp-host`，再浏览 http://127.0.0.1:8080/ 。每台获准设备需要独立授权及隧道。不要直接开放 API、数据库、模型或 8080。若需对外服务，先获准配置域名、证书、访问控制与 HTTPS 反代，保留原 Host，设置 PUBLIC_ORIGIN 为准确的 https 源并重建容器。当前共享演示账号不适合真实患者。

## 模型联调

优先使用获准的实验室服务。百炼须核对工作空间、区域、数据传输许可、模型可用性、密钥与预算。按照[国际站兼容接口](https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope)填写 .env 的 MODEL_BASE_URL（以 /v1 结尾）、MODEL_NAME、MODEL_API_KEY。ECS 地域不能确定模型端点。费用按[模型区域及 token 档位](https://www.alibabacloud.com/help/en/model-studio/qwen-plus)核价。未授权时保留空值。

默认 HTTP 超时参数 40 秒，输出上限 800 tokens，单进程每分钟最多 6 次远程请求，不自动重试。限流不能代替费用上限。修改 .env 后执行 sh deploy.sh。configured_unverified 仅表示填入配置。实际检查三个主题的已知题、未知题和断网降级，逐条核对引用、页码、限定条件、调用状态和账单。RAGFlow 要另核实版本、知识库、embedding 与引用格式。

## 维护与恢复

- 停止用 `docker compose stop`，原配置重新启动用 `docker compose start`。查看 `docker compose ps` 和 `docker compose logs --tail 60 api`。不要执行 down -v。
- 更新前确认 main 干净，记录当前 git rev-parse HEAD，暂停写入。运行 `sh update.sh`，使用 SQLite 在线备份保存到 private_data/backups，再快进拉取并重建。另行受控备份 .env 及授权数据，备份包含会话和审阅，限制访问并加密保管。
- 恢复先停止服务并保留原 volume。在独立项目副本使用已知可用的提交、配置和数据。设置新的 Compose 项目名以建立空卷，核验备份后恢复。下面的 SNAPSHOT 指向已批准的备份绝对路径，恢复项目名须未占用。绝不覆盖原库。

```sh
export COMPOSE_PROJECT_NAME=fyp-recovery
docker compose build api
docker compose run --rm -T --no-deps -v "${SNAPSHOT:?}:/backup.db:ro" api python - <<'PY'
import pathlib, sqlite3
if pathlib.Path('/state/app.db').exists():
    raise SystemExit('Choose a fresh volume')
source = sqlite3.connect('file:/backup.db?mode=ro&immutable=1', uri=True)
if source.execute('pragma integrity_check').fetchall() != [('ok',)]:
    raise SystemExit('Invalid backup')
dest = sqlite3.connect('/state/app.db')
source.backup(dest)
with dest:
    dest.execute('DELETE FROM sessions')
dest.close()
PY
```

恢复成功后在同一 shell 中执行 sh deploy.sh，核对角色、记录计数、原答、审阅顺序与重启持久性。失败则停止恢复项目，确认端口释放后回原目录、取消 COMPOSE_PROJECT_NAME 并启动原项目。
