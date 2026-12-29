# 血液透析饮食健康智能宣教平台

## 2026-12-29 · 护士端内瘘问答库

护士登录后可在问答库查看六列模板、拖动字号滑块、按来源和状态筛选。在文献提取页选择权威片段，可为已有问题拟答或自动生成新问答。护士核对答案、依据与边界后通过入库。患者反馈独立处理。私有资料包 fistula.json 放在 DATA_DIR 中，结构见 backend/tests/test_studio.py。入库仅用于护士端。

## 2026-12-28 · 连续追问与历史对话

患者可在每条回答下继续追问，或从历史记录打开旧问题继续。点击「查看前文」可看最近五轮，点击「新话题」清空上下文。检索使用前五轮患者问题的末尾 300 字加本轮提问。各轮证据、反馈和护士复核分别保存。


## 2026-12-28 · 患者初步回复与独立演示库

新提问在等待护士复核时可先看一般解读。支持按主题匹配已核对的文献摘要，营养补充问题还会尝试实时生成受约束的开场白。无匹配时提供澄清提示，不自动发布自由生成的医学判断。演示库使用独立数据库与会话，启用时在 API 容器私有环境设置 FYP_SANDBOX_PASSWORD，留空关闭。只使用虚构演示内容。同角色演示者共享记录，原登录方式与注册用户仍在原库。


## 2026-12-28 · Qwen3-1.7B 与常见题解读

ECS 使用 Qwen3-1.7B Q4_K_M。已发布的护士标准答案优先。9 道开发题中，demo-1、4、8、9 使用筛选后的模型预生成段落，其余 5 道保留预写解读。两种内容均标明来源，未经临床审核。其他问题继续实时检索，生成结果进护士工作台。

在部署目录用 `docker compose exec -T api python -m backend.app.faq_generation demo-1 demo-9` 生成私有候选，可用 --rewrite 传入改写约束。输出不得直接发布。对照原文逐项核对后，在私有语料目录的 faq_generated.json 按题号保存选用的 id、binding、text、model 和 selected_sha256（所选正文 UTF-8 SHA-256）。binding 绑定整个 faq.json 对应行。文件缺失或校验不符时回退预写解读。模型、候选及医学内容不入库。


## 2026-12-28 · 常见题文献解读

护士已发布答案优先。未命中时按开发题原句读取私有语料目录 faq.json，以 question_id 为键，字段为 question、source（证据 ID）、page、digest（原文 UTF-8 SHA-256）、summary。缺失或不匹配时回到原流程。解读属于待审阅的预写内容，不是模型实时生成或临床审核。历史记录不重写。ECS 临时库关闭模型路径后 9/9 道题经患者接口获得回答及引用，盐类题检查禁用字样，切换 API 后健康检查正常。未做临床验收。


## 2026-12-28 · ECS V2 发布记录

基于 43a903b 部署。服务器启用 FYP_LLAMA_GRAMMAR=1、ANSWER_MODE=generative、PROTECTED_DEMO=0，模型按单并发工作。小模型曾将禁用条件反写，现按本机约束输出短中文和引用，额外检查明确禁用条件。所有新生成结果只存护士草稿，患者端显示处理进度和证据。需人工核对、修订后批准，通用问题另行发布才可复用。词项校验不能代替临床审核。此开关需随生产配置保留。


## V2.0 · 2026-12-28

本地已完成患者注册与个人历史、人工回复、护士 AI 草稿、审批、发布和撤回。ECS 仍运行既有版本。新部署请先读 [部署交接](docs/V2_SERVER_HANDOFF.md)，历史记录中的抽取式流程可通过 ANSWER_MODE=extractive 使用。

按下方本地启动步骤操作。已有 .env 跳过初始化。默认 ANSWER_MODE=generative，本机无模型时提供证据或转人工。注册使用 3–24 位小写字母、数字、汉字或下划线，密码至少 8 位。患者可在「我的提问与护士回复」查看更新。护士的修订需另行通过，通用 FAQ 需再次明确发布才可复用。测试和限制见 [V2 实施记录](docs/V2_IMPLEMENTATION_LOG.md)。

## 2026-12-24 · 公网 HTTPS 入口

ECS 演示入口已使用受信任的 IP 证书和独立 Nginx 反向代理。使用项目方提供的 HTTPS 链接即可登录，无需 SSH 隧道。原隧道留作备用。仅使用示例问题，禁止输入真实患者信息。

## 2026-12-24 · ECS 原文选取模式

网页后端使用 RAGFlow 检索、Qwen3-Embedding-0.6B 向量模型及本机 Qwen3-0.6B。TF-IDF 提供最多三条本地候选，与 RAGFlow 返回的前九条按证据 ID 和原文严格匹配。模型只输出候选编号，程序展示对应原文、页码和引用。单一候选时编号已由约束确定。没有自由生成、临床验证或自动学习护士反馈。

设置 `APP_MODE=ragflow`、`RAGFLOW_CHAT_ID=dataset:<知识库ID>`、`RAGFLOW_BASE_URL`、`RAGFLOW_API_KEY`、`MODEL_BASE_URL`（含 /v1）和 `MODEL_NAME`。知识库每块格式为证据 ID、一个空格和原文。模型端须支持 llama.cpp grammar。每题最多两次远程请求，共用限额。服务异常时回退到本地原文，证据不足时不输出答案。保留原生聊天 ID 路径。切回 `local_rag` 并清空模型参数可恢复仅检索模式。

通过 Nginx 登录患者演示账号返回 200。demo-2 提问返回 201，耗时约 7.3 秒，generated_ragflow，唯一候选 demo-D11-2 关联第 4 页且 cited=true。健康接口仍以 configured_unverified 表示配置存在。仅验证单题调用链，未验证多候选效果、重启恢复或切换后的护士流程。

[部署与恢复](docs/DEPLOYMENT.md) · [项目决策](docs/PROJECT_LOG.md) · [研究路线](docs/ROADMAP.md) · [变更](CHANGELOG.md)

## 本地启动

使用 Python 3.12 和 Node.js 24 LTS。从仓库根目录执行。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m backend.setup_demo --mode local_rag
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

打开 <http://127.0.0.1:8000/> 查看构建后的网页。在另一个终端执行 `npm.cmd --prefix frontend run dev` 可用 <http://127.0.0.1:5173/> 开发。SQLite 首次启动时自动初始化。API 状态与文档分别位于 `/api/health` 和 `/docs`。

初始化程序生成随机密码并保留已有的 `.env`。选择「患者」使用 `patient` 和本机 `DEMO_PATIENT_PASSWORD`。选择「护士」使用 `nurse` 和本机 `DEMO_NURSE_PASSWORD`。

## 演示流程

1. 在患者端选择血钾、血磷或营养主题，选择常见问题或输入一个问题。
2. 展开证据卡核对原文、出处、PDF 页码、适用人群与条件。回答编号链接到对应证据卡。
3. 提交反馈。切换到护士账号查看原始记录、证据与反馈，填写准确性、证据支持性、适用性和可读性四项审阅。复核与修订可选填七类错误，护士可按问题和状态筛选。
4. 带合法引用的修订保留原始记录，修订后可另行通过审核或标记复核。患者可从「最近查询」打开记录查看结果。

## 模式和配置

| `APP_MODE` | 行为 | 本次验证 |
| --- | --- | --- |
| `local_rag` | 字符 2–3 gram TF-IDF 检索。生成服务未配置时显示候选原文 | 本地已验证三篇来源、九条片段和九个预设问题 |
| `offline` | 精确匹配已导入的问题，回放原始实验输出，优先采用通俗表达版本 | 非医学测试通过，实际 pilot 输出待导入 |
| `ragflow` | RAGFlow 1.x 聊天 API，每题独立请求 | 模拟响应测试通过，实际远端未连接 |

使用已获授权的 OpenAI 兼容端点时，填写 `MODEL_BASE_URL`（含服务版本路径，例如 `…/v1`）、`MODEL_NAME` 和服务要求的 `MODEL_API_KEY`。RAGFlow 使用 `RAGFLOW_BASE_URL`、`RAGFLOW_API_KEY` 和 `RAGFLOW_CHAT_ID`，相应 Chat 需配置可用知识库、证据引用与研究宣教提示词。远程服务会收到提问，模型端点也会收到候选片段。修改配置后重启后端。 [RAGFlow HTTP API](https://ragflow.io/docs/http_api_reference)

将授权实验原件放入 `private_data/pilot/original/`，按数据清单将导出字段映射到统一格式，再导入一个空目录。 [数据清单](docs/DATA_MANIFEST.md)

```powershell
.\.venv\Scripts\python.exe -m backend.import_data private_data/pilot/original/mapped-export private_data/pilot/pilot-v02-normalized
```

在 `.env` 中将 `DATA_DIR` 指向新目录并重启。当前本机演示使用 `private_data/pilot/normalized/`。公开仓库只含代码、文档与非医学测试材料。新克隆在导入授权私有数据后才会显示真实证据。

运行 `.\.venv\Scripts\python.exe -m pytest -q backend/tests` 可执行后端测试。 [验收记录](docs/ACCEPTANCE_TESTS.md) · [开发日志](docs/DEVELOPMENT_LOG.md)

研究原型，仅供授权演示。实际患者应用需专业审查和相关批准。
