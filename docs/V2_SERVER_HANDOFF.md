# V2.0 · Workbench 部署交接

## 2026-12-28 · ECS V2 发布记录

基于 43a903b 部署。服务器启用 FYP_LLAMA_GRAMMAR=1、ANSWER_MODE=generative、PROTECTED_DEMO=0，模型按单并发工作。小模型曾将禁用条件反写，现按本机约束输出短中文和引用，额外检查明确禁用条件。所有新生成结果只存护士草稿，患者端显示处理进度和证据。需人工核对、修订后批准，通用问题另行发布才可复用。词项校验不能代替临床审核。此开关需随生产配置保留。

已保留旧项目目录、V1 两个镜像、原模型容器、配置及切换前 SQLite 快照。生产服务使用独立发布目录及 Compose override，勿从旧目录直接重建。当前 Qwen 内存上限 1550 MiB，-b 128 -ub 32 --cache-ram 0，MODEL_MAX_TOKENS=256，MODEL_TEMPERATURE=0.1，REQUEST_TIMEOUT_SECONDS=60，REMOTE_CALLS_PER_MINUTE=12。回退前先暂停写入、另存 V2 现库。使用已留存 V1 镜像和原配置，按需将旧快照恢复至独立卷；不要覆盖新记录，旧版不支持新审核状态。脚本保存在服务器私有目录。

隔离库连接真实模型。血钾题拦截，血磷题得到护士可见草稿，AI 辅助修改返回 200。注册、跨账号拒绝、人工回复、修订审批、通知、复用与撤回通过隔离流程测试。营养题连续调用触发异常，未验证最终效果。内部调用限额从每分钟 6 调到 12 后仅复核配置和健康。公网护士工作台可访问。SQLite 迁移后版本 2、完整性 ok，账号、问答、审阅与反馈数量一致。未执行整机重启、实际回滚或临床质量评价。

以下为发布前交接记录。


2026-12-28 本地验收完成。服务器仍使用既有版本。V1 基线 57bceaa，原来按编号抽取。V2 新增受控生成、身份隔离、护士草稿、人工回复、通知和审核答案快照。以下命令在获准的 Workbench 会话使用，未在 ECS 演练。

## 保留现场

先核对正在运行容器的 Compose 项目、工作目录、配置文件、镜像、网络和挂载。以下假设原项目服务名为 api 和 web、状态卷挂在 /state。若存在多个 -f、--env-file、-p、手动接入网络或额外启动参数，全程沿用原值。不要打印容器环境及密钥。

```sh
umask 077
git status -sb
git rev-parse HEAD
docker compose ps
docker compose config --services
docker inspect -f '{{.Config.Image}} {{range .Mounts}}{{.Destination}} {{.Name}} {{end}}{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$(docker compose ps -q api)"
free -h
df -h .
```

核查线上实际源码及 Dockerfile 与 Git 的差异。保留私有配置、未跟踪文件、覆盖文件、独立 HTTPS 代理、现有证书、ACME webroot 和续期任务。保留原有 server-corpus，只读挂载至 /corpus，保持组号和读取权限。以下在原项目根目录操作。备份放在仓库之外的受限目录，确认磁盘足够。

```sh
stamp=$(date -u +%Y%m%dT%H%M%SZ)
safe="$HOME/fyp-backup-$stamp"
mkdir -m 700 "$safe"
git rev-parse HEAD > "$safe/base"
git diff HEAD > "$safe/local.patch"
cp -p .env "$safe/env"
tar --exclude=.git --exclude=node_modules --exclude=.venv -czf "$safe/site.tar.gz" .
for svc in api web; do
  docker tag "$(docker inspect -f '{{.Image}}' "$(docker compose ps -q "$svc")")" "fyp-backup-$svc:$stamp"
done
git fetch origin main
git diff --stat HEAD origin/main
git worktree add --detach "$safe/candidate" origin/main
```

比较候选和线上目录，尤其核对未提交的模型适配、代理和 Compose 覆盖。只在干净且可快进时使用 git merge --ff-only origin/main。存在差异时在候选副本逐项合并，保留原目录及未跟踪文件，复核后以相同项目名、相同状态卷、语料绝对路径、相同内网和私有环境部署。不得直接套用默认 Compose 另起空项目。后续命令以已核实的部署目录为准。

## 参数与容量

- 保持 APP_MODE=ragflow、RAGFLOW_CHAT_ID=dataset:<已授权知识库标识>，沿用 RAGFLOW_BASE_URL、RAGFLOW_API_KEY、MODEL_BASE_URL（含 /v1）、MODEL_NAME、MODEL_API_KEY。原生聊天 ID 仍用旧聊天路径。保留已有 RAGFlow、Embedding、Qwen、索引和它们的网络别名。只更新 api/web。
- ANSWER_MODE 先用 extractive 验证兼容，再切 generative。evidence_only 仅检索。MODEL_TEMPERATURE=0.2，MODEL_MAX_TOKENS=320，REQUEST_TIMEOUT_SECONDS=40，REMOTE_CALLS_PER_MINUTE=6。单 worker 共享限额，每次 dataset 问答最多调用两次，生成锁为 1，繁忙降级。Nginx 内层读取 135 秒，核查外层超时。实测 llama.cpp 的 -c 2048、-np 1、--reasoning off 是否适用于现有版本，核对模板、JSON 输出和抽取 grammar。输入按字符预算估算，超长先缩短原文候选和指令，观察内存及实际 token 用量。不要并行启动第二个模型。
- NURSE_CONTACT_NAME、NURSE_CONTACT_PHONE、NURSE_CONTACT_URL、NURSE_CONTACT_HOURS 可选，链接使用 HTTPS。未配置使用平台内回复。
- 公网保持 PRODUCTION=1、PROTECTED_DEMO=0，两个独立强密码至少 12 位。保持现有外层 Host/Origin 转发策略和 PUBLIC_ORIGIN，复核 HTTPS 会话 Cookie。简化密码仅限隔离个人电脑、绑定回环、无外部转发、PRODUCTION 关闭且 PUBLIC_ORIGIN 留空，在私有 .env 显式 PROTECTED_DEMO=1。切回前先设不同强密码再关闭开关并重启。

## 备份、迁移与验证

```sh
docker compose config --quiet
docker compose build api
docker compose build web
```

在维护窗口暂停入口写入，保留证书验证路径。下面各步仅在上一步成功后继续，SQLite 在线快照包含 WAL 已提交内容。

```sh
docker compose exec -T api python -c 'import sqlite3,sys
s=sqlite3.connect("file:/state/app.db?mode=ro",uri=True)
d=sqlite3.connect(":memory:")
s.backup(d)
assert d.execute("pragma integrity_check").fetchone()[0]=="ok"
sys.stdout.buffer.write(d.serialize())' > "$safe/app.db"
test -s "$safe/app.db"
docker compose up -d --no-deps --wait api
docker compose up -d --no-deps --wait web
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
docker compose exec -T api python -c 'import sqlite3
d=sqlite3.connect("file:/state/app.db?mode=ro",uri=True)
print(d.execute("pragma user_version").fetchone(),d.execute("pragma integrity_check").fetchone())'
```

API 首次启动时自动备份旧库到状态卷并幂等迁移，检查版本 2 和 ok。若原网络是手动连接，按现场记录给新 API 恢复该网络，再检查 DNS 和端点。比较迁移前后账号、历史问答、反馈、审阅数。检查 HTTPS、证书续期计划、登录、注册、跨账号拒绝。确认 9 条证据和 9 道题或实际授权新计数。

切换模式后用 docker compose up -d --no-deps --force-recreate api。用三类题各一题检查实际生成、来源字段、数值和单位、适用条件、拒答、页面跳转，不能仅看健康状态。再验证护士 AI 草稿、手动修订、发布复用、撤回、风险不同问题隔离、患者通知及批准后的历史回读。经许可重启 API 后复核记录。恢复入口前确认真实响应无思维过程，医学质量由专业人员复核。

## 回滚

优先将 ANSWER_MODE 切回 extractive 并仅重建 api。需要完整回滚时继续暂停写入，另存当前库以保留 V2 新记录。回到原工作目录和原配置，必要时将 site.tar.gz 解压到新目录逐项核对，保持原卷及网络。以下沿用原 Compose 文件列表并在末尾追加覆盖文件，示例使用单一配置。原镜像能读追加表时优先保留当前库。仅在需要恢复且已确认新写入处置后，执行 SQLite 恢复块。

```sh
docker compose stop web api
cat > "$safe/rollback.yml" <<EOF
services:
  api:
    image: fyp-backup-api:$stamp
  web:
    image: fyp-backup-web:$stamp
EOF
# 仅经批准恢复快照时执行下一条，先保留故障库。
docker compose run --rm -T --no-deps api python -c 'import sqlite3,sys
s=sqlite3.connect(":memory:")
s.deserialize(sys.stdin.buffer.read())
assert s.execute("pragma integrity_check").fetchone()[0]=="ok"
d=sqlite3.connect("/state/app.db")
d.backup(sqlite3.connect("/state/pre-rollback-'"$stamp"'.db"))
s.backup(d)' < "$safe/app.db"
docker compose -f docker-compose.yml -f "$safe/rollback.yml" up -d --no-build --no-deps api web
curl -fsS http://127.0.0.1:8080/api/health
```

复查证书、原有网络、登录及历史后恢复入口。当前没有新增付费依赖。真实延迟、资源余量、备份恢复和线上兼容性待确认。