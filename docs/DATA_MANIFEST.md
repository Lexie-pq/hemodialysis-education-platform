# 数据清单与交接

## V2.0 · 2026-12-28

复查原压缩包中 25 份 PDF。按归档 PDF 顺序，除第 11、12、19 份外其余 22 份均未进入本机语料。制备脚本逐页比对文本行并按选定范围取原文，开发者编写九道演示题，每题关联一条片段。D11 第 4、5 页，D12 第 5 页，D19 第 9、10、11 页。D11 第三段末尾有跨页截断，保留原始数据，扩充前复核。没有找到完整 pilot-v0.2 导出。新增 30–50 题可沿用下方 JSONL 和 backend.import_data，导入独立目录，校验唯一编号、问题、缺失和重复引用。development 与 test 分离，用户提问仅存 SQLite，不进入开发集。

## 现场核实

授权 FYP 工作区内找到会议材料、医工交叉申请书、FYP Proposal，以及 `jinrui/指南/知识库.zip`。压缩包内有 25 份 PDF，已核对三份核心文献的首页题名和 DOI。其余 PDF 与 pilot 原始文献清单的对应关系有待确认。

| 编号 | 文献 | 取样位置（PDF 从 1 计） | DOI |
| --- | --- | --- | --- |
| D11 | 维持性血液透析患者高钾血症预防与管理的最佳证据总结 | 第 4、5 页 | 10.11675/j.issn.0253-4304.2023.23.16 |
| D12 | 成年维持性血液透析患者高磷血症管理的最佳证据总结 | 第 5 页 | 10.3760/cma.j.cn115682-20230404-01317 |
| D19 | 中国慢性肾脏病营养治疗临床实践指南（2021版） | 第 9、10、11 页 | 10.3760/cma.j.cn112137-20201211-03338 |

## 本机数据目录

- `private_data/reference/` 保存项目要求与 Proposal 的本地副本。
- `private_data/sources/` 保存三份已核对的 PDF 副本，按 D11、D12、D19 命名。
- `private_data/pilot/original/source-excerpts-v0.1/` 保存本次从上述 PDF 选取的九条片段、九个匹配问题及来源映射。
- `private_data/pilot/normalized/` 保存当前运行数据，含 9 条证据、9 个检索问题、0 条历史回答。

PDF 片段经过排版换行和指数上标的文本整理，并保留出处与适用条件。资料及运行数据均在 Git 忽略目录中。医学适用性与患者通俗表达等待专业审查。

## Pilot 原始实验待交接

Proposal 附录 D（文档 pp. 38–41，PDF pp. 41–44）记录了 `pilot-v0.2` 的方法和部分结果。当前工作区待补的独立文件包括 63 条证据片段与原始 PDF 页码映射、12 道固定题及 3 道调试题、24 条标准与通俗回答、TF-IDF 与 Qwen2-7B-Instruct 脚本、原始运行日志和结果。优先提供原实验的本地目录，或明确授权的 HPC 工作目录与访问方式。当前未连接 HPC。

## 统一导入格式

每条 UTF-8 JSONL 记录占一行。导入器验证字段、唯一编号、题目与证据关联及回放引用，然后写入空目标目录。证据索引只读取证据片段。题目分区用于控制展示和回放。

| 文件 | 字段 |
| --- | --- |
| `evidence.jsonl` | `evidence_id`、`document_id`、`title`、`original_text` 必填。可附 `page`、`section`、`population`、`conditions`、`source_url`、`doi`。页码从 1 开始，未知可留空 |
| `questions.jsonl` | `question_id`、`category`（`potassium`、`phosphorus`、`nutrition`）、`question`、`reference_evidence_ids`、`answerability`（`answerable` 或 `unanswerable`）、`partition`（`development` 或 `test`） |
| `answers.jsonl` | `question_id`、`style`（`standard` 或 `plain`）、`answer_text`、`retrieved_evidence_ids`、`citation_mapping`、`model`、`run_id`。正文引用规范为 `[数字]`，与映射一致 |
| `source_map.json` | 以 `document_id` 为键，记录源文件名、标题、DOI 和页码规则 |

原始 pilot 数据格式要在交接后确认，随后核对字段映射、完整性及真实 PDF 页码。

## 2026-12-23 · V1.0 数据核查

本机实际使用 private_data/pilot/normalized。3 个 document_id、9 条证据、9 道开发题、0 条历史回答、0 条本轮真实模型回答。25 份归档 PDF 未全部建索引。未找到 pilot-v0.2 对应导出。QA 的模拟响应和审阅不计入研究样本。授权范围确认前不上传本机片段、原文、路径映射或研究文件。
