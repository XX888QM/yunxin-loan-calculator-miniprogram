# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目

原生微信小程序（WXML/WXSS/JS），车贷/房贷计算器。零第三方依赖、零构建步骤。UI 文案和 git 提交信息用中文，conventional 前缀（feat:/fix:/docs:/chore:）。

版本号每次只升最后一位（如 1.3.0 → 1.3.1），不要一次跳 0.1；`package.json` 的 `version` 和 `app.js` 的 `globalData.version` 同步改。

## 常用命令

```bash
npm test                    # 全部测试 = loan + history + pdf + page
node tests/loan.test.js     # 只跑计算引擎测试
node tests/history.test.js  # 只跑本机历史记录测试
node tests/pdf.test.js      # 只跑 PDF 导出测试
node tests/page.test.js     # 只跑页面逻辑测试
node --check utils/loan.js  # 语法检查
npm run test:device         # 真机自动测试（需开发者工具登录、手机微信在前台）
```

- 测试是原生 `assert` 脚本，无测试框架，不能跑单个 case——整文件跑，秒级完成。
- 可视化验证用微信开发者工具打开项目根目录（CLI：`/Applications/wechatwebdevtools.app/Contents/MacOS/cli open --project <项目路径>`）。

## 架构

三层，职责严格分离：

### utils/loan.js — 计算引擎（ES5 风格：var/function）

- **所有金额参数一律是"元"**；利率入参是百分数（`13.14` = 年化 13.14%），返回值里的利率是小数（`0.01095`）。
- 入口防御统一走 `toNumber`（空串/非法返回 fallback）、`nonNegative`、`normalizeMonths`（期数夹 1..600）；零利率分支用 `isZeroRate`/`ZERO_RATE` 避免除零。
- IRR 反推以完整月度现金流为基础：`solveMonthlyRateFromCashflows` 负责求根与无根状态，`inferMonthlyRateFromPayment` 保持旧接口并支持末期尾款。
- 分期表按整数“分”入账：月供和利息逐期舍入到分，等额本金按累计目标分摊余分，末期校正余额；汇总一律从明细求和。`round`/`toCents` 按十进制字符串移位后四舍五入（x.xx5 一律进位，正负对称）。
- **向后兼容铁律：给现有函数加参数必须可缺省，缺省时行为与旧版完全一致**（V1 测试断言一条不许改）。

### utils/pdf.js — PDF 导出（零依赖）

- 生成还款明细 PDF 和报价体检报告 PDF，供页面写入小程序本地用户文件目录后用 `wx.openDocument` 打开。
- 打开失败只清理当次生成的文件；历史页经用户确认可清理本小程序命名的已导出 PDF。
- 不引入第三方库、不上传数据；`textLine` 把每行自动拆段：所有 ASCII 段（数字、百分号、页码、英文）用 `Helvetica`（F2），其余用系统 CJK 字体 `STSong-Light` + UCS-2BE（F1），在同一个 BT 内切换。PDF 金额不显示千分位逗号，避免数字被中文字体拉开，也避免嵌入字体导致包体变大；BMP 之外的字符（emoji、扩展区汉字）一律替换成 `?`。
- 明细 PDF 首页页眉下放测算摘要（`options.summary`，最多 16 行），后续页每页 34 行；工具名优先用页面传入的 `options.toolLabel`；表头第一列按 `options.startMonth` 写“月份”或“期数”，没设首期时“首期”显示 `-`。

### utils/history.js — 本机历史（零依赖）

- 只保存白名单内的计算字段和结果摘要，最多 30 条；姓名、电话、身份证、地址、邮箱等内容一律不写入本机历史。
- 历史仅供用户主动保存的报价体检结果使用，不做自动保存、云同步或后台上传。
- 历史读取失败、损坏或版本不兼容时不得覆盖原数据；页面使用 `saveResult`/`removeResult` 显示失败原因。
- 可读取但损坏或不兼容的历史，可在记录页经确认清空；读取失败（`readFailed`）时不得清空，记录页显示“本机历史暂时无法读取”（页面 `quoteHistoryData` 只调一次 `inspect()`，给出 `quoteHistoryReadFailed`）。
- 已满 30 条再保存新报告，页面先弹窗确认会删除最早一份；覆盖已有 id 不弹窗。
- `title`/`summary` 先去掉数字之间的空格和连字符再匹配手机号、身份证（含 15 位）；关键词（姓名、身份证、手机号、联系电话、住址、地址、邮箱）后跟冒号或空白都会被拦截。

### pages/index/index.js — 单页多工具（ES6：const/箭头函数）

- 每个工具一个 `build*Result()` 方法；页面在调用引擎前显式校验空值、范围、首付/尾款/费用边界（顺序与界面从上到下一致）；`parseNumberField` 对所有数字按元换算后不超过 `MAX_AMOUNT_YUAN`（1e12，与本机历史白名单一致），按万填写的金额字段必须传 `unit`。`recalculate` 按 `activeTool` 把全量明细挂到页面实例 `this.fullSchedule`（不进 `setData`），`data` 只放前 12 行 `activeScheduleDisplay`；PDF 导出读 `this.fullSchedule`。
- 首页定义 `onShareAppMessage`（封面 `assets/share-cover.png`，5:4）/ `onShareTimeline`（方形 `assets/logo.png`）并在 `onLoad` 调 `wx.showShareMenu`；分享 `path` 不带任何数据。还款明细区的分享按钮是自愿转发入口，PDF 导出不依赖分享状态。
- 两个 PDF 导出共用 `writeAndOpenPdf(prefix, data)`，文件名 `loan-quote-`/`loan-schedule-` 加时间戳（历史页清理正则依赖它）；写入失败含 exceed/limit 时提示本机空间不足。
- 表单全存 `data.xxxForm`；事件主要通过 `onInput`/`setFormValue`/`setMonths` 处理，由 WXML 的 `data-form`/`data-field`/`data-value` 驱动，三者共用 `applyFormPatch`：`setData` 后直接重算，不等渲染回调。成对字段的互斥清空写在 handler 里（`downRatio`↔`downPayment`、`balloonRatio`↔`balloonAmount`、`penaltyType` 在固定金额与百分比互切时清空 `penaltyValue`）。`rateMode` 切换走 `rateModeSwitchPatch`（年化 ÷12 保留 12 位 ↔ 月 ×12 保留 10 位），`asAnnualRate`/`asMonthlyFlatRate` 按同精度归整，保证同一利率两种口径交给引擎的是同一个数。
- 首页通过 `screenMode` 在报价体检、历史记录和全部工具间切换；报价体检的费用未知状态只能显示已录入的最低口径，不得进入横向对比。报价对比去重和“保存报告是否覆盖原记录”共用 `quoteComparisonSignature`（打开/保存时记 `quoteHistorySignature`，签名相同才复用 `quoteHistoryId`）。
- **万/元换算只发生在页面层**：引擎永远收元；单位切换通过 `unitSwitchPatch` 同步转换金额输入，保持实际金额不变；月供/月供预算类字段、账单应计利息、账单模式固定违约金、落地总价全部字段永远按元、不参与换算。
- `onPageScroll`：深色头部（`.screen-hero`）滚出状态栏后用 `wx.setNavigationBarColor` 切黑字，回到头部或 `scrollToTop` 时切回白字。
- 工具导航按贷款类型过滤：车贷含尾款贷和落地总价，房贷含组合贷、反推本金、提前还款和 LPR 情景；快捷期数同理走 `TERM_OPTIONS`。

### WXML/WXSS

- 工具页复用 `field/label/input/unit`、`segmented(.two)`、`quick-row`、`result-grid/metric(.main)`、`panel`；报价体检页使用已选定的 `quote-*` 层级，不引入第三方组件或构建依赖。
- `app.json` 使用 `navigationStyle: custom`（`backgroundColorTop` #031132、`backgroundColor`/`backgroundColorBottom` 白色、导航文字白色）；首页、报价、历史、工具页的自定义头部（class `screen-hero`，`style="{{headerStyle}}"`）顶部留白为 max(72rpx + `env(safe-area-inset-top)`, 胶囊底边 + 8px)，`onLoad` 用 `wx.getMenuButtonBoundingClientRect` 生成 `headerStyle`；CSS 里的 `env(safe-area-inset-top)` 保留作兜底，不能与状态栏重叠。
- `app.json` 开了 style v2，基础库默认 `wx-button:not([size=mini]){width:184px;margin-left/right:auto}` 优先级高于单个类名：按钮的宽度和左右外边距必须用 `!important`（集中写在共享重置块之后）；并排不换行的按钮用相邻兄弟外边距留间距，会换行的 `quick-row`、`quote-result-navigation` 仍用 `gap`。
- 小程序名称统一为“云鑫真实贷款计算器”（`app.json`、`pages/index/index.json`、分享标题、PDF 抬头）；`app.js` 只放 `globalData.version` 和 `onLaunch` 里的 `wx.getUpdateManager` 更新提示。
- 品牌资源放在 `assets/`；顶部 logo 使用 `assets/logo.png`（256×256，已用 pngquant 压缩，测试锁 50K 以内），聊天分享封面 `assets/share-cover.png`（500×400）；所有图片低于微信代码质量建议的 200K（测试有锁）。
- 公开仓库的 `project.config.json` 使用 `touristappid`；真实 AppID 只放本地未提交、且上传包忽略的 `project.private.config.json`。
- 发布包通过 `project.config.json` 的 `packOptions.ignore` 排除文档、测试、npm 文件、私有配置、Git 文件和其他开发资料（`.cursor`、`.claude`；任意层级的 `.DS_Store`、`CLAUDE.local.md` 用 `glob` 规则）；`uploadWithSourceMap` 保持关闭。ignore 的 `type` 只能是 folder/file/suffix/prefix/regexp/glob。

## 测试约定

- `page.test.js` mock 全局 `Page`/`wx` 后 require 页面文件，直接调 `build*` 方法和真实事件 handler 断言；它还读取 index.wxml 做文案断言，WXSS 断言先用 `b5Rules`/`b5Decl` 解析到具体选择器再判断，不做整文件子串匹配；只有“某种写法整份文件都不得出现”（如 `100vw`、`::before`）这类检查才整文件搜索。
- `page.test.js` 同时锁公开配置（`touristappid`、`uploadWithSourceMap: false`、关键 `packOptions.ignore` 项）、`assets/` 图片大小，以及 `app.js` 的更新提示（mock 全局 `App`）。
- 数值断言优先用**独立闭式公式**交叉验证（测试里自己写年金公式，不复用引擎内部函数）。
- 本仓库全程 TDD：改公式先写失败测试，再改实现。
- `tests/device.js`（`npm run test:device`，不在 `npm test` 里）：用开发者工具自动化端口连手机开发版，同一组场景真机与 Node 逐项对比（忽略结果里 `raw` 的浮点尾数），并实测导出 PDF（mock `openDocument`）、剪贴板、分享封面、头部避开胶囊和运行时报错；真机上 `Page.callMethod` 不可靠，统一走 `App.callFunction` 取当前页执行；自动连接失败时打开二维码等扫码。

## 合规红线（测试有锁，不可违反）

- WXML 不得出现"厘"字（page.test.js 断言，历史上删除过"月息厘"模式）。
- 页面文案不点名任何银行/机构，用"真实资金成本/宣称口径/反推年化"等中性词（详见 docs/开发文档.md §11）。
- 上线类目走"工具"类；公开发布版不包含汽车融资租赁相关测算入口和源码。

## 文档同步

功能改动后同步 `README.md` 和 `docs/开发文档.md`（§3 功能规格、§6 计算口径），只改受影响章节。设计与实施计划存放在本地未提交的 `docs/superpowers/`（被 `.gitignore` 排除，不进公开仓库）；里面现有的 2026-07-03 V2 计划只是存档。
