# 血液透析饮食健康智能宣教平台

## 2026-12-24 · ECS 实测更新

ECS 已通过受限 SSH 隧道完成双角色验收。现有三篇文献的 9 条证据与 9 道问题已导入。运行模式为本地字符检索。模型下载进度由管理员报告，真实推理与 RAGFlow 联调仍待验证。

Hemodialysis Dietary Education Platform · FYP V1.0 本地研究演示

**2026-12-23** 本机已验证单轮检索、证据查看、反馈和护士审阅。当前无真实大模型、Embedding 或 RAGFlow 服务。ECS 尚未登录或部署。公开仓库不含真实语料。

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
