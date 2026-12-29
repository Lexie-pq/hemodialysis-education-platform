# 开发日志

## 2026-12-29 · 护士端内瘘问答库

新增 /api/studio 和 nurse_versions 追加式版本表。现有模型可复用，独立 OpenAI 兼容服务通过容器变量 NURSE_MODEL_BASE_URL（含 /v1）、NURSE_MODEL_NAME、NURSE_MODEL_KEY 配置。模型异常时保留原稿，禁止自动入库。

## 2026-12-28 · 连续追问与历史对话

使用现有 answers.original 的 parent_id 关联轮次。后端从当前用户的记录中读取前文，拒绝无效或越权关联。只传递患者问题，不将旧模型回答当作证据。护士详情可查看前文，含上下文的追问不能发布为通用答案。原有记录可作为起点，无需迁移。


## 2026-12-28 · 患者初步回复与独立演示库

API 镜像 fyp-api:preview1。临时库与原库通过带前缀的随机会话和分库查验隔离。演示数据库持久化在原库路径追加 .sandbox 的文件中。回退可恢复 beforePreview 中的 Compose 覆盖配置，重新创建 API 容器。不要将私有配置和数据库提交到 GitHub。


## 2026-12-28 · Qwen3-1.7B 与常见题解读

原容器停机保留，沿用内网与 llama.cpp，单并发，2048 上下文，1800 MiB 上限，CPU 配额 1.3。模型 ggml-org/Qwen3-1.7B-GGUF Q4_K_M，SHA-256 d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5。新 API 镜像 fyp-api:faq17。回退时恢复 before17.yml 为原 Compose 覆盖配置并重建 API，停用并改名当前模型容器，再将 fyp-qwen-06-rollback 改回 fyp-qwen 并启动。无需修改数据库。


## 2026-12-28 · 常见题文献解读

护士已发布答案优先。未命中时按开发题原句读取私有语料目录 faq.json，以 question_id 为键，字段为 question、source（证据 ID）、page、digest（原文 UTF-8 SHA-256）、summary。缺失或不匹配时回到原流程。解读属于待审阅的预写内容，不是模型实时生成或临床审核。历史记录不重写。ECS 临时库关闭模型路径后 9/9 道题经患者接口获得回答及引用，盐类题检查禁用字样，切换 API 后健康检查正常。未做临床验收。


## 2026-12-28 · ECS V2 发布记录

基于 43a903b 部署。服务器启用 FYP_LLAMA_GRAMMAR=1、ANSWER_MODE=generative、PROTECTED_DEMO=0，模型按单并发工作。小模型曾将禁用条件反写，现按本机约束输出短中文和引用，额外检查明确禁用条件。所有新生成结果只存护士草稿，患者端显示处理进度和证据。需人工核对、修订后批准，通用问题另行发布才可复用。词项校验不能代替临床审核。此开关需随生产配置保留。

隔离库连接真实模型。血钾题拦截，血磷题得到护士可见草稿，AI 辅助修改返回 200。注册、跨账号拒绝、人工回复、修订审批、通知、复用与撤回通过隔离流程测试。营养题连续调用触发异常，未验证最终效果。内部调用限额从每分钟 6 调到 12 后仅复核配置和健康。公网护士工作台可访问。SQLite 迁移后版本 2、完整性 ok，账号、问答、审阅与反馈数量一致。未执行整机重启、实际回滚或临床质量评价。


## V2.0 · 2026-12-28

已完成增量开发、备份迁移、17 项测试和 Chrome 流程。V2 未替换线上容器。详见 V2_IMPLEMENTATION_LOG.md 和 V2_SERVER_HANDOFF.md。

## 2026-12-24 · 公网 HTTPS 入口

外部 Chrome 可读取登录页和健康接口（ragflow，9 条证据、9 道题）。在服务器经本机 TLS 入口使用原有两个账号验证登录、Secure Cookie、角色和退出。未再次运行模型推理，未重启主机或强制换证。

## 2026-12-24 · ECS 原文选取模式

设置 `APP_MODE=ragflow`、`RAGFLOW_CHAT_ID=dataset:<知识库ID>`、`RAGFLOW_BASE_URL`、`RAGFLOW_API_KEY`、`MODEL_BASE_URL`（含 /v1）和 `MODEL_NAME`。知识库每块格式为证据 ID、一个空格和原文。模型端须支持 llama.cpp grammar。每题最多两次远程请求，共用限额。服务异常时回退到本地原文，证据不足时不输出答案。保留原生聊天 ID 路径。切回 `local_rag` 并清空模型参数可恢复仅检索模式。

## 2026-12-24 · ECS 实测更新

完成 ECS 受限 SFTP 导入与受控访问，记录详见 PROJECT_LOG、DEPLOYMENT 和 ACCEPTANCE_TESTS。

## 2026-12-10 · V0.1 本地演示

- 克隆现有 `main` 并读完开发文档。Windows 有 Git 2.48.1 和 Python 3.12.6。系统 Node 13 无法运行 Vite，使用校验 SHA-256 后解压到 Git 忽略目录的 Node 24.24.0 和 npm 11.21.3。
- 找到含 25 个 PDF 的本地压缩包及项目材料。核对三个核心 PDF，整理九条片段与九个问句，保留真实 DOI、PDF 页码和段落，完整 pilot 导出仍待交接。
- 实现 React/Vite、FastAPI、SQLite、角色校验和会话、患者反馈、护士审阅及修订历史。当前运行本地 TF-IDF，生成服务未配置，RAGFlow 未连接。远程适配器只用模拟响应验证。
- 后端测试发现单个常用词可触发候选展示，增加 n-gram 最低覆盖率后复测通过。Chrome 首次登录因 Vite 代理改写 Host 被拒绝。修复代理后完成登录、原文展开、反馈、护士复核和患者状态刷新，另核对手机排版和护士端编号在窄列中的可读性。
- `npm.cmd ci`、`npm.cmd run build` 和 `python -X utf8 -m pytest -q backend/tests` 实际运行成功。后端 10 项测试通过，含一条 Starlette 测试客户端依赖弃用提示。浏览器实际记录保存在本地 SQLite，复核意见注明为软件演示。
- 后续需要原始 pilot 导出及获准使用的模型或 RAGFlow 实例。医学内容和通俗表达有待专业评估。

## 2026-12-23 · V1.0

- 在 feature/server-deployment-ui-v1 分阶段完成部署文件、模型请求限制、界面重构、证据交互和审阅标签。具体提交见 [PROJECT_LOG](PROJECT_LOG.md)。
- 旧界面留存五张图，调整新版工作台留白、手机阅读顺序和首屏提问后重新截图。浏览器分类断言最初匹配到折叠表单，改为定位已展开的历史记录后复测通过。
- 独立 SQLite 测试库由新进程重启验证。12 项后端测试、生产构建和 Chrome 工作流通过。详情见 [验收记录](ACCEPTANCE_TESTS.md)。Docker 与 ECS 运行、模型真实调用仍待验证。
