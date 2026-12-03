# 开发进度

开发分支 development/v6-study。基础题 150，道数按已保存的 25 题文件累计。

已提交新增 600 题，本阶段公开题目标 300，按新要求保留全部已完成题，合计 750 题。独立临床审核待完成。

恢复步骤：检查 git log 和 bank/items 分块，运行 python3 tools/build-bank.py，随后检查 ACCEPTANCE.md 的剩余任务。资料、同步和授权见 docs/DEVELOPMENT.md。

## 开发日志
- 迁移150题并建立分块索引、校验器与按需加载器
- Validate adult questions 1–25
- Validate adult questions 26–50
- Validate fund questions 1–25
- Validate fund questions 26–50
- Validate maternal questions 1–25
- Validate maternal questions 26–50
- Validate peds questions 1–25
- Validate pharm questions 1–25
- Validate pharm questions 26–50
- Validate psych questions 1–25
- Validate psych questions 26–50
- Validate adult questions 51–75
- Validate fund questions 51–75
- Validate peds questions 26–50
- Validate psych questions 51–75
- Validate maternal questions 51–75
- Validate peds questions 51–75
- Validate pharm questions 51–75
- Validate adult questions 76–100
- Validate fund questions 76–100
- Validate maternal questions 76–100
- Validate peds questions 76–100
- Validate pharm questions 76–100
- Validate psych questions 76–100
- 共享学习事件接口、部分给分及部分得分能力估计模块已保存，等待集成验收
- 按新目标保留全部750道公开题；索引校验通过
- 保存公开练习菜单、分步作答与可访问控件；浏览器验收中
- 本机私有题库加密与解锁模块通过单元测试
- 管理员本机生成、下载和轮换 AES-256 密钥；正式密钥独立保存

## V6 界面验收预览 · 2026-12-01

- 复用此前保存在工作区的公开题库首页、学习报告和练习记录接入，首页从实际清单与当前浏览器的记录读取数据。
- 统一学习中心与题库页面的导航、主操作和阅读样式。病例记录按来源展开或折叠，桌面并栏、窄屏顺序阅读。资料库保留手册、PDF、图片和教学视频入口，空分类显示暂无资料。
- Chromium 已验证 1440、820、390 像素布局、首页导航、报告、视频空状态、病例记录和页面宽度。15 种交互题型、六阶段病例、考试反馈隔离、草稿恢复和 Pixel 7 模拟触摸拖放回归通过。执行入口为 tests/practice-browser.cjs。私人题库单元测试 4 项通过。
- 待验收：GitHub Pages 独立路径 v6-preview/，由维护者体验后确定是否切换正式首页。iOS Safari 及 Android 真机仍待验证。

## V6.1 · 2026-12-02 · 答题界面与计时

公开练习使用蓝白答题界面、双计时和英中解析。单题提交后停止计时，解析阅读计入累计用时，暂停与退出后可从原进度继续。回归入口为 tests/practice-clock.browser.cjs 和 tests/practice-browser.cjs。独立私有文件解锁页保留原有会话行为。

## V6.2 · 2026-12-02

四个页面入口共用蓝白视觉规范。公开答题工具栏集中显示进度、双计时、收藏及暂停，普通选项使用原生单选和复选控件。题库与学习记录格式沿用 V6.1。Chromium 已回归 15 种题型、三档宽度、触摸拖放、计时恢复与私有练习。
