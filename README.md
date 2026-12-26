# 车贷房贷计算器微信小程序

中文 | [English](#car-loan-and-mortgage-calculator-wechat-mini-program)

小程序名称：**云鑫真实贷款计算器**（导航栏、分享标题和 PDF 抬头统一用这个名字）。

原生微信小程序，无第三方依赖。面向车贷、房贷和还款计划核算场景，所有计算在本地完成，不提供贷款申请、放款或金融撮合服务。

## 功能

- 贷款类型：车贷 / 房贷
- 还款方式：等额本息、等额本金、先息后本
- 首页提供四步“贷款报价体检”：选用途 → 填本金和期数 → 填还款/费用 → 看折算资金成本与签约前核对项；还款结构支持等额月供、等额本金（填首月还款，首期不是整月计息时改填第 2 期）、含尾款、先息后本
- 第 2、3 步离开的报价，再从任一报价体检入口回来会接着填（首页按钮显示“继续未完成的报价”）；点另一用途的首页卡片会先确认，确认后才清空并新建；有未完成的报价时从记录页打开历史报告也会先确认，取消则回到原报价接着填
- 车贷工具：算月供、折算利率、平息换算、尾款贷、全款 vs 分期落地总价
- 房贷工具：算月供、组合贷、反推本金、提前还款、LPR 手动情景
- 快捷期数：车贷 12/24/36/48/60 期；房贷 5/10/20/30 年
- 金额单位：元 / 万；切换单位或贷款类型时保持实际金额不变；月供/月供预算、账单应计利息、账单模式固定违约金和落地总价各项永远按元；结果一律按元显示（结果区标注“金额单位：元”）
- 普通贷款利率支持年化% / 月利率%，切换口径时自动换算已填利率（年化 ÷ 12 ↔ 月利率 × 12），实际利率不变；平息工具单独使用平息月费率/年费率
- 支持车价或房价减首付模式，首付比例快捷档位：车贷 20/30/40/50%，房贷 15/20/25/30%
- 再点已选中的贷款类型不做任何事；车贷/房贷切换时，算月供期数还是没被改过的默认值或超过新类型上限才换成新类型默认期数，用户填过的期数来回切换都保留；报价体检切换用途同样处理（期数超过新用途上限也换成默认期数），另外期数为空时会填上新用途的默认期数
- 还款明细按“分”入账，汇总金额与逐期明细严格一致
- 折算利率支持等额月供、尾款贷和先息后本现金流
- “只知总利息”仅按等额月供折算，不用于尾款贷或先息后本
- 支持前置费用摊入，展示含费月利率、含费名义年化、含费复利年化及总融资成本；对外标注利率填 0 时不算倍数，所有倍数固定两位小数
- 平息换算同时展示折算月利率、名义年化和复利年化
- 提前还款支持等额本息、等额本金、比例/固定违约金，以及可选的当前剩余本金
- 提前还款分“快速估算”和“账单/按日估算”：后者可录入剩余本金、账单应计利息，或按 ACT/365F、ACT/360、30/360 估算应计利息；计息区间超过 62 天会被拒绝
- 快速提前还款会拦截已还满期、余额超过原本金和提前还款超出剩余本金；账单余额与推算不同时，按当前余额、利率和剩余期数重建计划估算，以最新还款计划和结清试算单为准
- 违约金比例范围 0–100%；固定违约金（快速估算的违约金额、账单模式的固定违约金）不能超过提前归还本金；违约金留空时显示“未核对”，结果按 0 元暂估并注明未含违约金
- 报价体检会把前置费用、每期费用、尾款一起放入现金流；费用状态为“未核对”（默认），或选了“有费用”但前置费用、每期费用没有都填（没有请填 0）时，只给已录入项目的下限，不能加入横向对比
- 报价结果同时显示复利年化和单利年化（月利率 × 12），以及已录入成本合计、单项最高已录入支出、最高每期还款和末期还款
- 报价可手动临时加入对比，最多 3 份；只应比较同一用途且费用已确认的报价，不自动给出“哪份更划算”的结论；切换用途时另一用途的对比暂存不丢；对比卡和历史记录每行带“本金 · 期数 · 每期还款”概要
- 车贷落地总价会分开显示全款价、分期价、优惠、税费、保险、上牌、必选装，以及前置费用是现金另付还是从放款中代扣；分期方案的优惠、保险、必选装/礼包与全款不同时可单独填写，留空表示与全款相同
- LPR 情景由用户手动填写合同加点、重定价期和假设 LPR；不联网查询实时 LPR
- 支持手动保存最多 30 份报价体检记录到本机；已满时先确认删除最早一份，读取失败或待删除的记录发生变化时停止保存；打开历史报告后再保存会覆盖原记录并置顶（只点已选中的选项或改了又改回不算改过）；不保存姓名、手机号、证件号等身份信息
- 历史记录读取失败、损坏或版本不兼容时，禁止保存或删除单条以避免覆盖原数据。旧报告的成本与重新测算的成本不一致时，先核对金额，再另存为新报告
- 可读取但损坏或不兼容的历史可在记录页确认清空后重新保存；读取失败时保留原数据
- 支持还款明细和报价体检报告的本地 PDF 导出，以及自愿分享：明细 PDF 首页带测算摘要（行数多时自动续到下一页，不丢行），报价 PDF 带“输入参数”一节、按内容高度分页；导出进行中重复点击不会重复生成文件；分享只转发小程序，不带测算数据；聊天分享卡片用 5:4 封面
- 历史页可经确认清理本机导出的 PDF；清理前应完成分享或另存
- 别人从朋友圈点开时进入的是微信“单页模式”预览（已做降级，尚未在开发者工具单页模式和真机验收）：只能看和算，复制结果、导出、保存报告、分享和历史入口不显示，页面顶部提示“当前为朋友圈预览，可直接试算；复制、导出和保存需在完整小程序中使用。”
- 首页底部显示当前小程序版本号
- 页面明细默认展示前 12 期，完整明细导出 PDF；列宽按各列内容计算，百万级余额在常见手机宽度内不用滑动，位数再多时表格可横向滑动；没设首期年月时第一列为“期数”，设了为“月份”，可点“改回按期数显示”清除；结果区提供一句话结论与复制，复制文本带本金、期数、利率等关键输入
- 新版本在后台下载好后提示重启小程序
- 各工具提供场景说明与一键示例（已填内容与示例不同时先确认再覆盖）；首付/尾款比例即时显示约合金额
- 空着未填为灰色提示，真填错才红色报错
- 必填项、期数、首付、尾款和前置费用均进行显式校验（顺序与界面从上到下一致），不再静默改写关键输入；金额按元换算后超过 1 万亿元时提示核对单位；年化超过 1200%、月利率或平息月费率超过 100% 时提示核对小数点
- 带逗号的输入只接受规范千分位（如 1,234,567.89）；“3,1”、单独一个逗号、中文逗号等一律提示格式不正确，不参与计算；利率类输入不接受逗号

## 计算口径

- 年化%按名义年利率处理，月利率 = 年化利率 / 12。
- 普通“月利率%”按剩余本金递减计息；按原始本金全期计费的销售报价应使用“平息换算”。
- 平息总利息 = 本金 × 平息月费率 × 期数（按年化填写时 = 本金 × 年费率 × 期数 ÷ 12），再按实际还款现金流反推真实资金成本。
- 真实利率通过完整月度现金流 IRR 反推；无有效非负利率时返回明确错误，不伪装成 0%。
- 前置费用口径以净到手本金 = 名义本金 − 前置费用反推。
- 报价体检的“已录入成本合计” = 合同还款额 + 已录入每期费用 + 已录入前置费用 − 贷款本金；各项金额先四舍五入到分再计算；全部还款（合同还款 + 每期费用）合计比本金少的分币尾差按 0 计，不抵减前置费用。
- 报价体检的费用状态为“未核对”（默认）或费用没填全时，未填写费用不能按 0 处理；年化和总成本仅代表已录入项目的下限。
- 报价体检的“单利年化” = 月 IRR × 12，“复利年化” = (1 + 月 IRR)^12 − 1；“约为宣传口径的 N 倍”按单利口径（月利率之比）计算。
- 总还款只比本金少不超过“期数 × 1 分”时，按分币尾差视为 0 息：利息按 0 计，已录入成本只剩已录入的前置费用（如 0 息 + 前置费用 3000 元，成本为 3000.00 元）；复利年化超过 10000% 时不显示数值，提示核对本金、还款金额和单位（平息换算同样不显示，提示核对费率）。
- 金额按十进制四舍五入到分（x.xx5 一律进位，正负对称；平息总利息、按日应计利息、0 利率月供同样如此）；换算成元后不足 1 分的金额按“必须大于0”拦截；按比例算出的首付、尾款先四舍五入到分，首付 + 贷款本金恒等于总价，按元、按万填写结果一致。
- 车贷落地总价 = 车价 − 优惠 + 购置税 + 保险 + 上牌 + 必选装；前置费用为零时，两种支付方式的校验一致。融资成本与购车落地价分开核算，避免把贷款本金或首付重复算进成本。
- LPR 情景利率 = 手动填写的 LPR + 合同加点（相加后按 10 位小数归整）；在设定的重定价期按剩余本金重新测算；情景 LPR 与当前 LPR 相同时，月供和利息与不调整完全一致。复制文本和 PDF 都保留两段 LPR 和执行利率。
- 提前还款净省 = 原计划剩余利息 − 新计划剩余利息 − 违约金。利息增加时保留负差额；快速估算的节省利息是剩余期内少付利息的名义合计，未折现。
- 账单/按日模式：本次结算的应计利息按提前还款前的全部余额结到提前还款日；新旧计划的首期都只计本期剩余部分（剩余比例 = 1 − 已结应计利息 ÷（原余额 × 月利率），夹在 0..1），所以明细第 1 期月供会低于整期月供，“新月供”显示整期金额，若下期应还不同则另列下期金额；“预计后续计划利息节省”从提前还款日起比较。之后的还款计划仍按固定利率和剩余期数估算；缩短期限时等额本金沿用原计划的逐期本金，新剩余期数与快速估算一致。
- 月供预算反推保证整张明细每一期（含末期分币补差）都不超过预算，可贷本金因此可能比闭式解少几元；0 利率直接按“预算 × 期数”精确到分；页面“月供”取明细第 1 期实际金额（反推本金、尾款贷与算月供同一做法）。
- 尾款贷若末期实际还款与月供加尾款相差过大，页面停止测算并提示核对；不可用作机构正式计划。
- 首期年月只用于明细标签，不参与普通月供测算的按日计息。

## 适用边界

默认按固定利率、等间隔月度还款测算。LPR 页面是手动情景，不是实时利率或合同重定价模拟；不包含机构的具体重定价日、计息天数和特殊规则。账单/按日提前还款测算仅适用于正常的等额本息/等额本金、固定利率、无逾期/跳期且无尾款的情况；它不能代替结清试算单。未录入或未确认的费用、非整月首期、浮动利率和合同特殊条款需要以合同、正式还款计划、账单及最终结清试算单为准。

## 隐私与安全

- 不需要登录。
- 不接入后台服务。
- 不上传用户输入的金额、利率或还款明细。
- 报价记录只在本机存储，最多 30 条；保存前会过滤姓名、手机号、证件号（含 15 位）、邮箱和地址等身份信息（数字间夹空格或连字符、全角数字、“姓名=张三”这类写法也会识别）；写成“两位小数 + 元/倍”的金额（如 13800138000.00 元）不会被当成手机号。
- 本机历史读取失败时，记录页提示“本机历史暂时无法读取，请稍后重试”，不显示空状态、不清空也不覆盖原数据；此时点“打开报告”同样提示稍后重试。
- PDF 在小程序本地用户文件目录生成，不上传。
- “复制结果”用到剪贴板：上线或提审前需在微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引中勾选“剪切板”（用途：复制测算结果）；复制失败时页面提示“复制失败，请检查隐私授权”。
- 公开仓库中的 `project.config.json` 使用 `touristappid`；真实 AppID 应放在本地未提交的 `project.private.config.json`。

## 开发

用微信开发者工具打开本目录。预览和上传需要当前微信号是该小程序开发者；换成自己的小程序时，在根目录新建 `project.private.config.json`，写入 `{"appid": "你的AppID"}`（该文件已被 git 忽略，不要改 `project.config.json`）。`npm test` 不需要安装依赖，Node 20 及以上已实测。功能规格和计算口径见 [docs/开发文档.md](docs/开发文档.md)。

```bash
npm test
node --check utils/loan.js
node --check pages/index/index.js
npm run test:device   # 真机自动测试：需 Node 22+，开发者工具已登录并在设置里开启服务端口，手机微信解锁并停在前台
```

默认测试包含真机脚本的 PDF 文件隔离自检，不连接手机。真机测试只清理本轮使用独立名称导出的文件。测试覆盖计算引擎、现金流 IRR、分币不变量、报价费用边界、车贷落地总价、LPR 情景、提前还款账单/按日估算、本机历史、PDF 生成和页面逻辑，并锁住公开配置（`touristappid`、`uploadWithSourceMap: false`、上传包排除项）和图片大小（均低于 200K）。发布包通过 `project.config.json` 的 `packOptions.ignore` 排除文档（含所有 `.md` 文件）、测试、npm 文件、私有配置、Git 文件，以及所有以点开头的目录和文件（含任意层级的 `.DS_Store`）。

## 免责声明

本工具结果仅供测算和对照使用，具体贷款成本、还款计划、费用和违约金以正式合同、还款计划书及相关机构最终确认为准。

## License

本仓库源代码按 [PolyForm Noncommercial License 1.0.0](LICENSE) 公开：源码公开、只限非商业使用，不是可以随意商用的开源许可。大白话：

- 可以：个人学习、研究、自己用；在非商业目的下修改和再分发（要一并附上 LICENSE 全文或其网址，以及 `Required Notice:` 开头的版权行）；学校、公益组织、政府机构等非商业组织也可以使用。
- 不可以：任何商业用途，例如放进收费或带广告的产品、作为公司或门店的业务工具、有偿替别人部署或定制。商用须先取得版权方的书面授权，可在本仓库提 Issue 联系。
- 不包括：“云鑫”名称、logo 及 `assets/` 下的品牌图片（`logo.png`、`share-cover.png`）不在授权范围内，相关商标及品牌权利由版权方保留；发布修改版请换用自己的名称和 logo，详见 [TRADEMARKS.md](TRADEMARKS.md)。

以上只是方便理解的概括，具体以 [LICENSE](LICENSE) 英文原文为准。

---

# Car Loan and Mortgage Calculator WeChat Mini Program

[中文](#车贷房贷计算器微信小程序) | English

Mini Program name: **云鑫真实贷款计算器** (Yunxin Real Loan Calculator).

A native WeChat Mini Program with no third-party dependencies. It is built for car loan, mortgage, repayment-schedule, and funding-cost calculations. All calculations run locally. The app does not provide loan applications, lending, brokerage, or financial matching services.

## Features

- Car-loan and mortgage modes
- Equal installment, equal principal, and interest-only repayment
- A four-step quote health check: purpose, principal/term, repayment/fees, then result and contract checklist; supports equal payment, equal principal (enter the first-month payment), balloon, and interest-only structures
- Payment, real-rate, flat-rate, balloon, combined-loan, affordability, prepayment, car landed-cost, and manual LPR-scenario tools
- Yuan / ten-thousand-yuan input with amount-preserving unit switches; monthly payments, statement interest, fixed statement penalties, and landed-cost fields are always in yuan, and results are always shown in yuan
- Annual / monthly rate switches convert the entered rate so the effective rate stays the same
- Cent-level repayment schedules whose row totals exactly match summary totals
- Cash-flow IRR for equal payments, balloon loans, and interest-only loans
- Upfront-fee-adjusted monthly, nominal annual, and effective annual rates
- Flat-rate conversion with both nominal and effective annual rates
- Quick prepayment estimates plus bill-accrual or day-count estimates for normal fixed-rate loans
- Quote fees included in cash-flow IRR; an unconfirmed fee (the default "not checked" status, or "has fees" with either fee field left blank) is not silently treated as zero and blocks quote comparison
- Quote results show both the effective annual rate and the simple annual rate (monthly IRR × 12)
- Up to three manually added temporary quote comparisons, without an automatic recommendation
- Local-only quote history (up to 30 saved reports) and local PDF reports
- Explicit input validation instead of silently clamping important values
- Calendar-labelled schedules, local PDF export (with an input summary), and voluntary sharing that never carries calculation data
- When opened from Moments (single-page preview), copy, export, save, share, and history entries are hidden and a hint explains that those features need the full Mini Program (implemented, not yet verified in DevTools single-page mode or on a device)
- An update prompt asks the user to restart once a new version has been downloaded

## Calculation Rules

- Annual-rate input is treated as a nominal annual rate; monthly rate = annual rate / 12.
- Standard monthly-rate input is charged on the declining balance.
- Flat-rate quotes are charged against the original principal for the full term and are converted through actual cash flows.
- Real rates are inferred from complete monthly cash flows. Invalid or insufficient cash flows return an explicit error rather than a fake 0% result, except that a total repayment short of the principal by no more than one cent per period is treated as cent rounding and shown as 0% interest.
- Fee-adjusted quote rates use the entered repayment cash flows, upfront fees, recurring fees, and any balloon payment.
- An unconfirmed fee means the displayed quote cost is only a lower bound, not a comparison-ready result.
- Car landed cost and financing cost are separated so that loan funding, down payment, and cash-versus-deducted fees are not counted twice.
- LPR scenarios use manually entered LPR values plus the contractual spread; they are not live-rate queries.
- Early-repayment net saving = original remaining interest − revised remaining interest − penalty. Negative differences are preserved. Quick-estimate savings are nominal, undiscounted totals.
- Statement/day-count prepayment: interest is settled on the full pre-prepayment balance up to the prepayment date, and the first period of both plans only counts its remaining part.
- Amounts are rounded half-up to the cent on decimal digits (x.xx5 always rounds away from zero).

## Assumptions

Calculations assume a fixed rate and equally spaced monthly payments. LPR is a manual scenario, not a live rate or a contractual repricing simulation. Bill-accrual and day-count prepayment modes still estimate the future schedule and cannot replace a settlement statement. Irregular first periods, unconfirmed fees, rate resets, and special contract terms require confirmation against the contract, formal repayment plan, bill, and final settlement quote.

## Privacy and Security

- No login or backend service
- No upload of entered amounts, rates, or schedules
- Quote history is stored locally only (up to 30 reports) and filters identity-like text before saving
- PDFs are generated locally in the Mini Program user file directory
- "Copy result" uses the clipboard; declare clipboard use in the Mini Program privacy guide before release
- The public project uses `touristappid`; the real AppID remains in the uncommitted private config

## Development

Open this folder in WeChat DevTools. To run it under your own Mini Program, create `project.private.config.json` in the project root containing `{"appid": "your AppID"}` (ignored by git; do not edit `project.config.json`). `npm test` needs no dependencies and is verified on Node 20+. Specifications and calculation rules are in [docs/开发文档.md](docs/开发文档.md) (Chinese).

```bash
npm test
node --check utils/loan.js
node --check pages/index/index.js
npm run test:device   # on-device test: needs Node 22+, DevTools logged in with the service port enabled, phone unlocked with WeChat in the foreground
```

## Disclaimer

This tool is for estimation and comparison only. Actual loan cost, repayment schedule, fees, and penalties should be confirmed against formal contracts and repayment plans.

## License

The source code is released under the [PolyForm Noncommercial License 1.0.0](LICENSE). It is source-available for noncommercial use only; it is not an open-source license that permits commercial use.

- Allowed: personal study, research, and personal use; modifying and redistributing for noncommercial purposes, as long as recipients also get the license terms (or their URL) and the `Required Notice:` line; use by noncommercial organizations such as schools, charities, and government institutions.
- Not allowed without a separate written license from the copyright holder: any commercial use, such as paid or ad-supported products, use as a business tool, or paid deployment or customization for others. Open an issue in this repository to ask about commercial licensing.
- Not covered: the "Yunxin" / "云鑫" name, the logo, and the brand images in `assets/` (`logo.png`, `share-cover.png`). All trademark and brand rights are reserved; modified versions must use their own name and logo. See [TRADEMARKS.md](TRADEMARKS.md).

This summary is for convenience only; the [LICENSE](LICENSE) text governs.
