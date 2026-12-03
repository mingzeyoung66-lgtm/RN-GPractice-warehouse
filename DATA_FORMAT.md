# 资料接口 · V5

正式题库由所有者在本机转换和导入。`examples/fictional-bank.json` 是可用的虚构模板，不代表真实 NCLEX 医学内容。

顶层 JSON：`questions`（必需）、`vocabulary`、`roots`、`knowledge`、`cases`（后四项可选数组）。所有 ID 为稳定的字母/数字/点/下划线/连字符，最长 100 字符，同一数组内不可重复。每道题必须有 `id,type,category,stem,rationale`；可选 `version`（默认1）、`format`（Traditional / NGN）、`caseId`、`vocabIds,rootIds,knowledgeIds`、`images,rationaleImages,exhibits`。不根据国内课程名强制分类，category 填实际原资料标签；题型入口优先区分 Traditional 与 NGN。

- MCQ：`options` 为字符串数组，`correct` 为单个字母数组，例如 `["B"]`；SATA：多个正确字母数组，默认整题对错。`scoring:"plusMinus"` 可启用简化正负部分计分，仅在经校验适合的题型使用。
- MATRIX / BOWTIE / CLOZE：`rows` 数组，每行含 `id,label,options:[{id,label}],correct:[id]`，多选行 `multiple:true`；行完全匹配得 1 分。Bowtie 使用三列布局，非官方考试控件复制。CLOZE 下拉单选。
- ORDER：`options` 字符串数组，`correct` 为按顺序排列的全部选项字母。
- HIGHLIGHT：选词块，`options` 字符串数组、`correct` 字母数组，可用简化 plusMinus。
- TREND：`exhibits` 数组包含 `title,text,images`，配单选或 `multiple:true` 多选。
- `caseId` 指向 `cases` 中的同 ID 对象（`id,title,stem,exhibits`），创建练习时同病例的题目成组加入。NGN 题也可能是 MCQ/SATA，只要设置 `format:"NGN"` 或 `caseId`。题目显示按数据文件顺序；正式病例顺序须由资料导入时明确。
- 每个词汇/词根/知识点条目：`id,front,back`，可选 `images`。相关联的题目通过三个 ID 数组引用；显示原文而非自动生成医学解释。
- 图片字段是字符串数组，仅接受 `data:image/png;base64,...` 等 PNG/JPEG/WebP/GIF；图片随题库整体加密。大量图片先测移动端，必要时在未来改为加密分块或独立媒体。

原 v4 CSV 表头 `id,type,category,stem,options,correct,rationale` 继续支持，其中 options/correct 以 `|` 分隔。完整资源建议采用 JSON。

题目修订：轻微更正保留 ID，递增 version；实质换题应使用新 ID。历史答题记录保留原版本号和成绩，但系统不保存旧题干快照，当前版解析可能不同。不要在导入时重新编号所有题目，否则旧错题与统计无法正确关联。
