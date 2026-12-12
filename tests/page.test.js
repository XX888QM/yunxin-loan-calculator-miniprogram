const assert = require('assert')
const fs = require('fs')
const path = require('path')
const packageMetadata = require('../package.json')

let page
let writtenFile
let openedFile
let shareMenuOptions
let toastOptions
const removedFilePaths = []
let openDocumentShouldFail = false
let modalConfirm = true
let lastModalOptions
let readdirShouldFail = false
let writeFileErrMsg = ''
const userDataFiles = ['loan-quote-111.pdf', 'loan-schedule-222.pdf', 'manual.pdf', 'loan-quote-note.pdf']
const localStorage = {}
global.wx = {
  env: { USER_DATA_PATH: '/tmp' },
  setClipboardData() {},
  showShareMenu(options) {
    shareMenuOptions = options
  },
  getFileSystemManager() {
    return {
      writeFile(options) {
        writtenFile = options
        if (writeFileErrMsg) options.fail({ errMsg: writeFileErrMsg })
        else options.success()
      },
      unlink(options) {
        removedFilePaths.push(options.filePath)
        if (options.success) options.success()
      },
      readdir(options) {
        if (readdirShouldFail) options.fail()
        else options.success({ files: userDataFiles })
      }
    }
  },
  openDocument(options) {
    openedFile = options
    if (openDocumentShouldFail) options.fail()
  },
  getStorageSync(key) {
    return localStorage[key]
  },
  setStorageSync(key, value) {
    localStorage[key] = value
  },
  removeStorageSync(key) {
    delete localStorage[key]
  },
  showToast(options) {
    toastOptions = options
  },
  showModal(options) {
    lastModalOptions = options
    options.success({ confirm: modalConfirm, cancel: !modalConfirm })
  }
}
global.Page = function (config) {
  page = config
}
global.getApp = function () {
  return { globalData: { version: packageMetadata.version } }
}

require('../pages/index/index.js')

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

page.data = clone(page.data)
page.setData = function (patch, callback) {
  Object.keys(patch).forEach((path) => {
    const parts = path.split('.')
    let target = this.data
    while (parts.length > 1) {
      target = target[parts.shift()]
    }
    target[parts[0]] = patch[path]
  })
  if (callback) callback()
}

page.onLoad()
assert.strictEqual(page.data.appVersion, packageMetadata.version)
assert.deepStrictEqual(shareMenuOptions.menus, ['shareAppMessage', 'shareTimeline'])
assert.strictEqual(page.data.loanType, 'car')
assert.deepStrictEqual(page.data.toolList.map((item) => item.label), ['算月供', '折算利率', '平息换算', '尾款贷', '落地总价'])
assert.deepStrictEqual(page.data.termOptionList.map((item) => item.label), ['12期', '24期', '36期', '48期', '60期'])
assert.ok(page.data.paymentResult.copyText.includes('贷款类型：车贷'))

page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
assert.strictEqual(page.data.loanType, 'home')
assert.deepStrictEqual(page.data.toolList.map((item) => item.label), ['算月供', '组合贷', '反推本金', '提前还款', 'LPR情景'])
assert.deepStrictEqual(page.data.termOptionList.map((item) => item.label), ['5年', '10年', '20年', '30年'])

page.switchTool({ currentTarget: { dataset: { tool: 'combo' } } })
assert.strictEqual(page.data.activeTool, 'combo')
assert.strictEqual(page.data.loanType, 'home')
assert.deepStrictEqual(page.data.termOptionList.map((item) => item.label), ['5年', '10年', '20年', '30年'])

page.data.paymentForm = {
  principal: '350000',
  months: '36',
  annualRate: '7.08',
  rateMode: 'annual',
  method: 'equalInstallment'
}
const annualPayment = page.buildPaymentResult().primaryPayment
page.data.paymentForm.annualRate = '0.59'
page.data.paymentForm.rateMode = 'monthly'
assert.strictEqual(page.buildPaymentResult().primaryPayment, annualPayment)

page.data.actualForm = {
  principal: '350000',
  months: '36',
  monthlyPayment: '11816.50',
  claimedMonthlyRate: '0.59',
  claimedRateMode: 'monthly'
}
assert.ok(page.buildActualResult().copyText.includes('对外月息：0.59%'))
page.data.actualForm.claimedMonthlyRate = '7.08'
page.data.actualForm.claimedRateMode = 'annual'
assert.ok(page.buildActualResult().copyText.includes('对外年化：7.08%'))

page.data.paymentForm = {
  principal: '35',
  months: '36',
  annualRate: '13.14',
  rateMode: 'annual',
  method: 'equalInstallment',
  unit: 'wan',
  inputMode: 'loan',
  carPrice: '',
  downRatio: '',
  downPayment: ''
}
const wanPayment = page.buildPaymentResult().primaryPayment
page.data.paymentForm.unit = 'yuan'
page.data.paymentForm.principal = '350000'
assert.strictEqual(page.buildPaymentResult().primaryPayment, wanPayment)

// B3 #37：再点已选中的类型不再重置单位，所以先切到车贷，再验证切房贷/切车贷时的单位同步。
page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
assert.strictEqual(page.data.paymentForm.unit, 'wan')
page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
assert.strictEqual(page.data.paymentForm.unit, 'yuan')

page.data.paymentForm = {
  principal: '',
  months: '36',
  annualRate: '13.14',
  rateMode: 'annual',
  method: 'equalInstallment',
  unit: 'yuan',
  inputMode: 'price',
  carPrice: '437000',
  downRatio: '20',
  downPayment: ''
}
const priceResult = page.buildPaymentResult()
assert.strictEqual(priceResult.loanAmount, '349600.00')
assert.ok(priceResult.copyText.includes('车价'))

page.data.paymentForm.downRatio = ''
page.data.paymentForm.downPayment = '87000'
assert.strictEqual(page.buildPaymentResult().loanAmount, '350000.00')

// 联动：点比例清自定义额，输自定义额清比例
page.setFormValue({ currentTarget: { dataset: { form: 'paymentForm', field: 'downRatio', value: '30' } } })
assert.strictEqual(page.data.paymentForm.downPayment, '')
page.onInput({ currentTarget: { dataset: { form: 'paymentForm', field: 'downPayment' } }, detail: { value: '50000' } })
assert.strictEqual(page.data.paymentForm.downRatio, '')

page.data.actualForm = {
  principal: '350000',
  months: '36',
  monthlyPayment: '',
  totalInterest: '75394',
  inputMode: 'interest',
  upfrontFee: '0',
  claimedMonthlyRate: '0.59',
  claimedRateMode: 'monthly',
  unit: 'yuan'
}
const interestModeResult = page.buildActualResult()
assert.strictEqual(interestModeResult.monthlyRate, '1.0950%')

page.data.actualForm.months = '9999'
const cappedInterestMode = page.buildActualResult()
assert.strictEqual(cappedInterestMode.valid, false)
// B3 #40：折算利率只在车贷下出现，上限与车贷其他工具一致（120 期）。
assert.ok(cappedInterestMode.error.includes('120'))

page.data.actualForm.inputMode = 'payment'
page.data.actualForm.months = '36'
page.data.actualForm.monthlyPayment = '11816.50'
page.data.actualForm.upfrontFee = '10000'
const feeResult = page.buildActualResult()
assert.ok(parseFloat(feeResult.feeAdjustedMonthlyRate) > parseFloat(feeResult.monthlyRate))
assert.ok(feeResult.copyText.includes('含已录入费用'))

page.data.prepayForm = {
  principal: '350000',
  months: '36',
  annualRate: '13.14',
  rateMode: 'annual',
  paidMonths: '12',
  prepayAmount: '50000',
  reduceMode: 'term',
  penaltyMode: 'percent',
  penaltyPercent: '3',
  penaltyAmount: '',
  unit: 'yuan'
}
const prepayRes = page.buildPrepayResult()
assert.strictEqual(prepayRes.penalty, '1500.00')
assert.strictEqual(prepayRes.netSavedNegative, false)
assert.ok(prepayRes.copyText.includes('净省'))

page.data.prepayForm.paidMonths = '34'
page.data.prepayForm.prepayAmount = '20000'
page.data.prepayForm.penaltyPercent = '10'
assert.strictEqual(page.buildPrepayResult().netSavedNegative, true)

page.data.balloonForm = {
  principal: '200000',
  months: '36',
  annualRate: '14.4',
  rateMode: 'annual',
  balloonRatio: '40',
  balloonAmount: '',
  unit: 'yuan'
}
const balloonRes = page.buildBalloonResult()
assert.ok(balloonRes.copyText.includes('尾款：80000.00 元'))
assert.ok(parseFloat(balloonRes.monthlyPayment.replace(/,/g, '')) < parseFloat(balloonRes.normalMonthly.replace(/,/g, '')))
assert.ok(balloonRes.schedulePreview.length === 36)

page.data.scheduleStartYm = '2026-11'
page.data.paymentForm = {
  principal: '120000', months: '4', annualRate: '0', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan',
  inputMode: 'loan', carPrice: '', downRatio: '', downPayment: ''
}
const calRows = page.buildPaymentResult().schedulePreview
assert.deepStrictEqual(calRows.map((row) => row.label), ['2026-11', '2026-12', '2027-01', '2027-02'])
page.data.activeTool = 'payment'
page.data.loanType = 'car'
// B3 #11：全量明细挂在页面实例上（不进 setData），PDF 导出从这里读。
page.fullSchedule = calRows
writtenFile = undefined
openedFile = undefined
page.exportSchedulePdf()
assert.ok(writtenFile.filePath.endsWith('.pdf'))
assert.ok(writtenFile.data instanceof ArrayBuffer)
assert.strictEqual(openedFile.fileType, 'pdf')
removedFilePaths.length = 0
openDocumentShouldFail = true
page.exportSchedulePdf()
assert.deepStrictEqual(removedFilePaths, [writtenFile.filePath])
openDocumentShouldFail = false
removedFilePaths.length = 0
modalConfirm = false
page.confirmClearExportedPdfs()
assert.deepStrictEqual(removedFilePaths, [])
modalConfirm = true
page.confirmClearExportedPdfs()
assert.deepStrictEqual(removedFilePaths, ['/tmp/loan-quote-111.pdf', '/tmp/loan-schedule-222.pdf'])
readdirShouldFail = true
page.confirmClearExportedPdfs()
assert.strictEqual(toastOptions.title, '读取导出文件失败')
readdirShouldFail = false

const friendShare = page.onShareAppMessage()
assert.strictEqual(friendShare.title, '云鑫真实贷款计算器')
assert.strictEqual(friendShare.path, '/pages/index/index')

const timelineShare = page.onShareTimeline()
assert.strictEqual(timelineShare.title, '云鑫真实贷款计算器')
page.data.scheduleStartYm = ''
assert.strictEqual(page.buildPaymentResult().schedulePreview[0].label, '1')

const wxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
assert.ok(!wxml.includes('\u5398'))
assert.ok(wxml.includes('月份'))
assert.ok(wxml.includes('bindtap="exportSchedulePdf"'))
assert.ok(wxml.includes('填写与原计划不一致的账单余额时，按该余额、当前利率和剩余期数重建后续估算计划'))
assert.ok(wxml.includes('{{prepayResult.oldMonthlyPaymentLabel}}'))
assert.ok(wxml.includes('bindtap="confirmClearExportedPdfs"'))
assert.ok(wxml.includes('bindtap="confirmRecoverQuoteHistory"'))
assert.ok(wxml.includes('高利率、长期且本金偿还较少时，逐期四舍五入可能明显影响省息和期数，以最新还款计划和结清试算单为准。'))
assert.ok(wxml.includes('<view class="history-empty" wx:if="{{quoteHistory.length === 0 && !quoteHistoryRecovery && !quoteHistoryReadFailed}}">'))
assert.ok(wxml.includes('open-type="share"'))
assert.ok(wxml.includes('>分享</button>'))
assert.ok(wxml.includes('>导出PDF</button>'))

// 明细表和操作按钮的样式断言限定到具体规则，见文件末尾 B6 #90；上传包排除项见 B6 #61/#102。



// ---- 准确性加固回归测试 ----
page.data.activeTool = 'payment'
page.data.loanType = 'car'
page.data.paymentForm = {
  principal: '350000', months: '36', annualRate: '7.08', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
const paymentBeforeUnitSwitch = page.buildPaymentResult()
page.setFormValue({ currentTarget: { dataset: { form: 'paymentForm', field: 'unit', value: 'wan' } } })
assert.strictEqual(page.data.paymentForm.principal, '35')
assert.strictEqual(page.buildPaymentResult().primaryPayment, paymentBeforeUnitSwitch.primaryPayment)
page.setFormValue({ currentTarget: { dataset: { form: 'paymentForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.paymentForm.principal, '350000')
assert.strictEqual(page.buildPaymentResult().totalPayment, paymentBeforeUnitSwitch.totalPayment)

// 贷款类型切换也不能重新解释已有金额
page.data.paymentForm.principal = '350000'
page.data.paymentForm.unit = 'yuan'
page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
assert.strictEqual(page.data.paymentForm.unit, 'wan')
assert.strictEqual(page.data.paymentForm.principal, '35')
page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
assert.strictEqual(page.data.paymentForm.unit, 'yuan')
assert.strictEqual(page.data.paymentForm.principal, '350000')

// 必填项为空时不得暗中按1期或30年计算
page.data.paymentForm = {
  principal: '350000', months: '', annualRate: '7.08', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
const invalidPayment = page.buildPaymentResult()
assert.strictEqual(invalidPayment.valid, false)
assert.strictEqual(invalidPayment.primaryPayment, '—')
assert.strictEqual(invalidPayment.schedulePreview.length, 0)

page.data.comboForm = {
  commercialPrincipal: '100', commercialRate: '3.45', fundPrincipal: '50', fundRate: '2.85',
  years: '', rateMode: 'annual', method: 'equalInstallment', unit: 'wan'
}
assert.strictEqual(page.buildComboResult().valid, false)

// 尾款现金流应能在查真利率中往返回原利率
;(function () {
  const P = 200000, B = 80000, m = 36, r = 0.012
  const pay = (P - B / Math.pow(1 + r, m)) * r / (1 - Math.pow(1 + r, -m))
  page.data.actualForm = {
    principal: String(P), months: String(m), monthlyPayment: String(pay), totalInterest: '',
    inputMode: 'payment', paymentStructure: 'balloon', balloonAmount: String(B),
    upfrontFee: '', claimedMonthlyRate: '', claimedRateMode: 'monthly', unit: 'yuan'
  }
  const result = page.buildActualResult()
  assert.strictEqual(result.valid, true)
  assert.strictEqual(result.monthlyRate, '1.2000%')
})()

page.data.actualForm.upfrontFee = '200000'
const invalidFee = page.buildActualResult()
assert.strictEqual(invalidFee.valid, false)
assert.ok(invalidFee.error.includes('前置费用'))

// 提前还款支持等额本金与当前剩余本金
page.data.prepayForm = {
  principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual',
  paidMonths: '120', prepayAmount: '10', reduceMode: 'payment',
  method: 'equalPrincipal', currentBalance: '',
  penaltyMode: 'percent', penaltyPercent: '', penaltyAmount: '', unit: 'wan'
}
const equalPrincipalPrepay = page.buildPrepayResult()
assert.strictEqual(equalPrincipalPrepay.valid, true)
assert.strictEqual(equalPrincipalPrepay.remainingBalance, '666666.67')
page.data.prepayForm.currentBalance = '70'
assert.strictEqual(page.buildPrepayResult().valid, true)

// 降息后账单余额与按当前利率从头推算不同时，快速估算应以账单余额重建后续计划。
for (const method of ['equalInstallment', 'equalPrincipal']) {
  for (const reduceMode of ['term', 'payment']) {
    page.data.prepayForm = {
      principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual',
      paidMonths: '36', prepayAmount: '10', reduceMode,
      method, currentBalance: '95.263897',
      penaltyMode: 'percent', penaltyPercent: '', penaltyAmount: '', unit: 'wan'
    }
    const rebuiltBalancePrepay = page.buildPrepayResult()
    assert.strictEqual(rebuiltBalancePrepay.valid, true)
    assert.strictEqual(rebuiltBalancePrepay.remainingBalance, '952638.97')
    assert.strictEqual(rebuiltBalancePrepay.rebuiltFromCurrentBalance, true)
    assert.strictEqual(rebuiltBalancePrepay.oldMonthlyPaymentLabel, '按当前余额估算月供')
    assert.ok(rebuiltBalancePrepay.scopeText.includes('最新还款计划'))
    assert.ok(rebuiltBalancePrepay.copyText.includes('按账单余额重建后续计划'))
  }
}
page.data.prepayForm.prepayAmount = '96'
const balanceExceededPrepay = page.buildPrepayResult()
assert.strictEqual(balanceExceededPrepay.valid, false)
assert.ok(balanceExceededPrepay.error.includes('不能超过剩余本金'))
page.data.prepayForm.prepayAmount = '10'
page.data.prepayForm.currentBalance = '100.000001'
const originalPrincipalExceededBalance = page.buildPrepayResult()
assert.strictEqual(originalPrincipalExceededBalance.valid, false)
assert.strictEqual(originalPrincipalExceededBalance.error, '当前剩余本金不能超过原贷款本金')


// 其他表单的万元/元切换也必须保持实际金额
page.data.comboForm = {
  commercialPrincipal: '100', commercialRate: '3.45', fundPrincipal: '50', fundRate: '2.85',
  years: '30', rateMode: 'annual', method: 'equalInstallment', unit: 'wan'
}
page.setFormValue({ currentTarget: { dataset: { form: 'comboForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.comboForm.commercialPrincipal, '1000000')
assert.strictEqual(page.data.comboForm.fundPrincipal, '500000')

page.data.actualForm = {
  principal: '35', months: '36', monthlyPayment: '11816.5', totalInterest: '7.5394',
  inputMode: 'payment', paymentStructure: 'balloon', balloonAmount: '8',
  upfrontFee: '1', claimedMonthlyRate: '', claimedRateMode: 'monthly', unit: 'wan'
}
page.setFormValue({ currentTarget: { dataset: { form: 'actualForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.actualForm.principal, '350000')
assert.strictEqual(page.data.actualForm.totalInterest, '75394')
assert.strictEqual(page.data.actualForm.balloonAmount, '80000')
assert.strictEqual(page.data.actualForm.upfrontFee, '10000')
assert.strictEqual(page.data.actualForm.monthlyPayment, '11816.5')

page.data.flatForm = { principal: '35', months: '36', monthlyFlatRate: '0.59', rateMode: 'monthly', unit: 'wan' }
page.setFormValue({ currentTarget: { dataset: { form: 'flatForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.flatForm.principal, '350000')

page.data.balloonForm = {
  principal: '20', months: '36', annualRate: '14.4', rateMode: 'annual',
  balloonRatio: '', balloonAmount: '8', unit: 'wan'
}
page.setFormValue({ currentTarget: { dataset: { form: 'balloonForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.balloonForm.principal, '200000')
assert.strictEqual(page.data.balloonForm.balloonAmount, '80000')

page.data.prepayForm = {
  principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual', paidMonths: '120',
  prepayAmount: '10', method: 'equalPrincipal', currentBalance: '70', reduceMode: 'payment',
  penaltyMode: 'amount', penaltyPercent: '', penaltyAmount: '1', unit: 'wan'
}
page.setFormValue({ currentTarget: { dataset: { form: 'prepayForm', field: 'unit', value: 'yuan' } } })
assert.strictEqual(page.data.prepayForm.principal, '1000000')
assert.strictEqual(page.data.prepayForm.prepayAmount, '100000')
assert.strictEqual(page.data.prepayForm.currentBalance, '700000')
assert.strictEqual(page.data.prepayForm.penaltyAmount, '10000')

// 先息后本现金流和无根现金流应正确区分
page.data.actualForm = {
  principal: '120000', months: '12', monthlyPayment: '1200', totalInterest: '',
  inputMode: 'payment', paymentStructure: 'interestOnly', balloonAmount: '',
  upfrontFee: '', claimedMonthlyRate: '', claimedRateMode: 'monthly', unit: 'yuan'
}
const interestOnlyRate = page.buildActualResult()
assert.strictEqual(interestOnlyRate.valid, true)
assert.strictEqual(interestOnlyRate.monthlyRate, '1.0000%')
assert.strictEqual(interestOnlyRate.claimedMonthlyGap, '未填写')

page.data.actualForm.paymentStructure = 'equalPayment'
page.data.actualForm.monthlyPayment = '1000'
const insufficientRate = page.buildActualResult()
assert.strictEqual(insufficientRate.valid, false)
assert.ok(insufficientRate.error.includes('现金流不足'))

// 零利率是合法输入；首付和尾款超限必须报错
page.data.paymentForm = {
  principal: '120000', months: '12', annualRate: '0', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
assert.strictEqual(page.buildPaymentResult().valid, true)
assert.strictEqual(page.buildPaymentResult().primaryPayment, '10000.00')

page.data.paymentForm = {
  principal: '', months: '36', annualRate: '7.08', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'price',
  carPrice: '200000', downRatio: '', downPayment: '210000'
}
assert.strictEqual(page.buildPaymentResult().valid, false)
assert.ok(page.buildPaymentResult().error.includes('首付'))
assert.strictEqual(page.buildPaymentResult().errorLevel, 'error')

page.data.balloonForm = {
  principal: '200000', months: '36', annualRate: '14.4', rateMode: 'annual',
  balloonRatio: '', balloonAmount: '210000', unit: 'yuan'
}
assert.strictEqual(page.buildBalloonResult().valid, false)
assert.ok(page.buildBalloonResult().error.includes('尾款'))
assert.strictEqual(page.buildBalloonResult().errorLevel, 'error')

// 空表单只做灰色提示，不当成红色报错
page.data.paymentForm = {
  principal: '', months: '', annualRate: '', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
const emptyPayment = page.buildPaymentResult()
assert.strictEqual(emptyPayment.valid, false)
assert.ok(emptyPayment.error.includes('请输入'))
assert.strictEqual(emptyPayment.errorLevel, 'hint')

page.data.paymentForm = {
  principal: '100000', months: 'abc', annualRate: '7', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
const badMonths = page.buildPaymentResult()
assert.strictEqual(badMonths.valid, false)
assert.ok(badMonths.error.includes('整数') || badMonths.error.includes('格式'))
assert.strictEqual(badMonths.errorLevel, 'error')


// 页面显示的明细合计必须与结果区汇总完全一致
page.data.activeTool = 'payment'
page.data.loanType = 'home'
page.data.paymentForm = {
  principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual',
  method: 'equalInstallment', unit: 'wan', inputMode: 'loan',
  carPrice: '', downRatio: '', downPayment: ''
}
const centAccuratePayment = page.buildPaymentResult()
function displayedCents(value) {
  return Math.round(Number(String(value).replace(/,/g, '')) * 100)
}
assert.strictEqual(
  centAccuratePayment.schedulePreview.reduce((sum, row) => sum + displayedCents(row.payment), 0),
  displayedCents(centAccuratePayment.totalPayment)
)
assert.strictEqual(
  centAccuratePayment.schedulePreview.reduce((sum, row) => sum + displayedCents(row.principal), 0),
  displayedCents(centAccuratePayment.loanAmount)
)
assert.strictEqual(
  centAccuratePayment.schedulePreview.reduce((sum, row) => sum + displayedCents(row.interest), 0),
  displayedCents(centAccuratePayment.totalInterest)
)

// 实时输入只重算当前工具，避免反复构造所有长期明细
;(function () {
  const builderNames = [
    'buildPaymentResult', 'buildComboResult', 'buildBudgetResult',
    'buildActualResult', 'buildFlatResult', 'buildBalloonResult', 'buildPrepayResult',
    'buildCarCostResult', 'buildLprResult'
  ]
  const originals = {}
  const calls = []
  builderNames.forEach((name) => {
    originals[name] = page[name]
    page[name] = function () {
      calls.push(name)
      return { valid: true, error: '', schedulePreview: [], copyText: '' }
    }
  })
  page.data.activeTool = 'flat'
  page.recalculate()
  assert.deepStrictEqual(calls, ['buildFlatResult'])
  builderNames.forEach((name) => { page[name] = originals[name] })
})()

const latestWxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
assert.ok(latestWxml.includes('月利率%'))
assert.ok(latestWxml.includes('名义年化'))
assert.ok(latestWxml.includes('当前剩余本金'))
assert.ok(latestWxml.includes('一键示例'))
assert.ok(latestWxml.includes('一句话结论'))
assert.ok(latestWxml.includes('activeScheduleDisplay'))
assert.ok(latestWxml.includes('bindtap="fillSample"'))
assert.ok(latestWxml.includes('result-copy-btn'))
assert.ok(!latestWxml.includes('class="copy-btn"'))

// 一键示例只填当前工具表单，不改计算口径；算月供数字与引擎一致
page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
page.switchTool({ currentTarget: { dataset: { tool: 'payment' } } })
page.fillSample()
assert.strictEqual(page.data.paymentForm.principal, '200000')
assert.strictEqual(page.data.paymentForm.months, '36')
assert.strictEqual(page.data.paymentResult.valid, true)
assert.ok(page.data.paymentResult.summaryText.includes('月供'))
assert.ok(page.data.paymentResult.summaryText.includes('总利息'))
// 独立年金公式核对，不复用引擎：月供 = P·r/(1−(1+r)^−n)；总利息只差末期分币补差。
const sampleRate = 13.14 / 1200
const samplePayment = Math.round(200000 * sampleRate / (1 - Math.pow(1 + sampleRate, -36)) * 100) / 100
assert.strictEqual(page.data.paymentResult.primaryPayment, samplePayment.toFixed(2))
assert.ok(Math.abs(Number(page.data.paymentResult.totalInterest) - (samplePayment * 36 - 200000)) < 0.5)
assert.strictEqual(page.data.scheduleTotalCount, 36)
assert.strictEqual(page.data.activeScheduleDisplay.length, 12)
assert.strictEqual(page.fullSchedule.length, 36)
assert.strictEqual(page.data.scheduleTruncated, true)

// 首付比例即时显示金额（展示层，不改贷款额计算）
page.setFormValue({
  currentTarget: { dataset: { form: 'paymentForm', field: 'inputMode', value: 'price' } }
})
page.setFormValue({
  currentTarget: { dataset: { form: 'paymentForm', field: 'unit', value: 'wan' } }
})
page.onInput({
  currentTarget: { dataset: { form: 'paymentForm', field: 'carPrice' } },
  detail: { value: '20' }
})
page.setFormValue({
  currentTarget: { dataset: { form: 'paymentForm', field: 'downRatio', value: '30' } }
})
assert.strictEqual(page.data.downRatioAmountHint, '按比例约 6.00 万')
assert.strictEqual(page.data.paymentResult.loanAmount, '140000.00')

// 四步报价：不能跳过用途、车贷期数上限或还款输入。
page.data.quoteForm = {
  purpose: '', principal: '', months: '', structure: 'equalPayment',
  monthlyPayment: '', balloonAmount: '', feeStatus: 'unknown', upfrontFee: '', periodicFee: '',
  claimedRate: '', claimedRateMode: 'annual', prepayKnown: ''
}
page.data.quoteSelectedPurpose = ''
page.startQuoteForPurpose({ currentTarget: { dataset: { purpose: 'home' } } })
assert.strictEqual(page.data.screenMode, 'quote')
assert.strictEqual(page.data.quoteForm.purpose, 'home')
assert.strictEqual(page.data.quoteForm.months, '360')
page.previousQuoteStep()
assert.strictEqual(page.data.screenMode, 'home')
page.startQuickCalc()
assert.strictEqual(page.data.screenMode, 'quote')
assert.strictEqual(page.data.quoteStep, 1)
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 1)
assert.strictEqual(toastOptions.title, '请先选择用途')
page.setQuotePurpose({ currentTarget: { dataset: { purpose: 'car' } } })
assert.strictEqual(page.data.quoteSelectedPurpose, 'car')
assert.strictEqual(page.data.quoteForm.months, '36')
page.setQuotePurpose({ currentTarget: { dataset: { purpose: 'home' } } })
assert.strictEqual(page.data.quoteForm.months, '360')
page.setQuotePurpose({ currentTarget: { dataset: { purpose: 'car' } } })
assert.strictEqual(page.data.quoteForm.months, '36')
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 2)
page.data.quoteForm.principal = '200000'
page.data.quoteForm.months = '121'
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 2)
assert.ok(toastOptions.title.includes('120'))
page.data.quoteForm.months = '36'
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 3)
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 3)
assert.strictEqual(toastOptions.title, '请输入每期还款')

// 未知费用只能给最低口径，不能进入报价对比；确认后可本机保存和导出报告。
page.data.quoteForm = {
  purpose: 'car', principal: '200000', months: '36', structure: 'equalPayment',
  monthlyPayment: '6750', balloonAmount: '', feeStatus: 'unknown', upfrontFee: '', periodicFee: '',
  claimedRate: '', claimedRateMode: 'annual', prepayKnown: ''
}
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 4)
const incompleteQuote = page.data.quoteResult
assert.strictEqual(incompleteQuote.valid, true)
assert.strictEqual(incompleteQuote.comparable, false)
assert.ok(incompleteQuote.annualEffectiveRate.startsWith('≥'))
assert.ok(incompleteQuote.checklist.some((item) => item.includes('费用还未核对')))

page.data.quoteForm.feeStatus = 'known'
const incompleteKnownFeeQuote = page.buildQuoteResult()
assert.strictEqual(incompleteKnownFeeQuote.valid, true)
assert.strictEqual(incompleteKnownFeeQuote.comparable, false)
assert.ok(incompleteKnownFeeQuote.annualEffectiveRate.startsWith('≥'))

page.data.quoteForm.upfrontFee = '5000'
page.data.quoteForm.periodicFee = '50'
page.data.quoteForm.claimedRate = '0.59'
page.data.quoteForm.claimedRateMode = 'monthly'
page.data.quoteForm.prepayKnown = 'no'
const completeQuote = page.buildQuoteResult()
assert.strictEqual(completeQuote.valid, true)
assert.strictEqual(completeQuote.comparable, true)
assert.ok(!completeQuote.annualEffectiveRate.startsWith('≥'))
assert.ok(completeQuote.raw.totalFinancingCost > 0)
assert.ok(completeQuote.copyText.includes('费用核对状态：已填写费用'))

page.data.quoteForm.structure = 'unsupported'
assert.strictEqual(page.buildQuoteResult().valid, false)
assert.ok(page.buildQuoteResult().error.includes('还款结构'))
page.data.quoteForm.structure = 'equalPayment'
page.data.quoteForm.claimedRateMode = 'unsupported'
assert.strictEqual(page.buildQuoteResult().valid, false)
assert.ok(page.buildQuoteResult().error.includes('利率口径'))
page.data.quoteForm.claimedRateMode = 'monthly'

page.data.quoteResult = completeQuote
page.data.quoteComparisons = []
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 1)
page.data.quoteResult = Object.assign({}, completeQuote, { purpose: 'home' })
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 1)
assert.ok(toastOptions.title.includes('不同用途'))
page.data.quoteResult = completeQuote
page.addQuoteComparison()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 1)
assert.ok(toastOptions.title.includes('已在对比中'))
page.data.quoteForm.monthlyPayment = '6800'
page.data.quoteResult = page.buildQuoteResult()
page.addQuoteComparison()
page.data.quoteForm.monthlyPayment = '6900'
page.data.quoteResult = page.buildQuoteResult()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 3)
page.data.quoteForm.monthlyPayment = '7000'
page.data.quoteResult = page.buildQuoteResult()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 3)
assert.ok(toastOptions.title.includes('最多同时对比3份'))
page.removeQuoteComparison({ currentTarget: { dataset: { id: page.data.quoteComparisons[0].id } } })
assert.strictEqual(page.data.quoteComparisons.length, 2)
page.saveQuoteReport()
assert.strictEqual(page.data.quoteHistory.length, 1)
assert.strictEqual(page.data.quoteHistory[0].rateLabel, '复利年化')
assert.strictEqual(page.data.quoteHistory[0].costLabel, '已录入成本')
page.openHistory()
assert.strictEqual(page.data.screenMode, 'history')
assert.strictEqual(page.data.quoteHistory.length, 1)
const savedQuoteId = page.data.quoteHistory[0].id
page.restoreQuoteHistory({ currentTarget: { dataset: { id: savedQuoteId } } })
assert.strictEqual(page.data.screenMode, 'quote')
assert.strictEqual(page.data.quoteStep, 4)
page.openHistory()
page.confirmRemoveQuoteHistory({ currentTarget: { dataset: { id: savedQuoteId } } })
assert.strictEqual(page.data.quoteHistory.length, 0)
localStorage['yunxin-loan-history-v1'] = 'not json'
page.data.quoteResult = completeQuote
page.saveQuoteReport()
assert.strictEqual(toastOptions.title, '本机历史数据异常，已阻止覆盖')
assert.strictEqual(localStorage['yunxin-loan-history-v1'], 'not json')
page.removeQuoteHistory({ currentTarget: { dataset: { id: 'missing' } } })
assert.strictEqual(toastOptions.title, '本机历史数据异常，已阻止覆盖')
assert.strictEqual(localStorage['yunxin-loan-history-v1'], 'not json')
page.openHistory()
assert.strictEqual(page.data.quoteHistoryRecovery, true)
modalConfirm = false
page.confirmRecoverQuoteHistory()
assert.ok(lastModalOptions.content.includes('全部本机历史'))
assert.ok(lastModalOptions.content.includes('可能正常的记录'))
assert.strictEqual(localStorage['yunxin-loan-history-v1'], 'not json')
modalConfirm = true
page.confirmRecoverQuoteHistory()
assert.strictEqual(localStorage['yunxin-loan-history-v1'], undefined)
assert.strictEqual(page.data.quoteHistoryRecovery, false)
page.openTools()
assert.strictEqual(page.data.screenMode, 'tools')
writtenFile = undefined
openedFile = undefined
page.exportQuoteReport()
assert.ok(writtenFile.filePath.endsWith('.pdf'))
assert.ok(writtenFile.data instanceof ArrayBuffer)
assert.strictEqual(openedFile.fileType, 'pdf')

// 分期落地价：分期车价与全款车价、代扣费用分别计算，不能重复算首期现金。
page.data.carCostForm = {
  unit: 'yuan', cashVehiclePrice: '200000', installmentVehiclePrice: '205000',
  discount: '5000', purchaseTax: '10000', insurance: '6000', registrationFee: '1000',
  requiredOptions: '3000', purposeFunding: '150000', totalRepayment: '166000',
  upfrontFee: '3000', periodicFee: '0', upfrontFeePayment: 'deducted'
}
const carCost = page.buildCarCostResult()
assert.strictEqual(carCost.valid, true)
assert.ok(Number(carCost.installmentTotal) > Number(carCost.cashTotal))
assert.ok(carCost.copyText.includes('从放款中代扣'))

// LPR 只做手动情景，不假装实时利率或正式还款计划。
page.data.lprForm = {
  principal: '100', months: '360', initialLpr: '3.6', spreadBps: '-30',
  repriceMonth: '13', scenarioLpr: '3.3', method: 'equalInstallment', unit: 'wan'
}
const lprScenario = page.buildLprResult()
assert.strictEqual(lprScenario.valid, true)
assert.ok(lprScenario.schedulePreview.length === 360)
assert.ok(lprScenario.copyText.includes('手动 LPR 情景'))

// 账单结息模式只承诺本期结息已录入，后续计划必须标注为估算。
page.data.prepayForm = {
  mode: 'exact', unit: 'yuan', method: 'equalInstallment', remainingPrincipal: '100000',
  remainingMonths: '24', annualRate: '12', rateMode: 'annual', prepayPrincipal: '20000',
  settlementMode: 'statement', settlementInterest: '321.23', lastSettledDate: '', prepayDate: '',
  dayCount: 'ACT_365F', penaltyType: 'percentOfPrepay', penaltyValue: '3', reduceMode: 'payment'
}
const exactPrepay = page.buildPrepayResult()
assert.strictEqual(exactPrepay.valid, true)
assert.ok(exactPrepay.scopeText.includes('后续还款计划仍按固定利率'))
assert.ok(exactPrepay.copyText.includes('本次结算预计支付'))
assert.strictEqual(exactPrepay.penaltyKnown, true)
page.setFormValue({ currentTarget: { dataset: { form: 'prepayForm', field: 'unit', value: 'wan' } } })
assert.strictEqual(page.data.prepayForm.penaltyValue, '3')

// 违约金留空时不得把 0 当成已确认，也不得显示确定的“扣违约金后净省”。
page.data.prepayForm = {
  mode: 'quick', unit: 'yuan', method: 'equalInstallment', principal: '100000',
  months: '24', annualRate: '12', rateMode: 'annual', paidMonths: '6',
  prepayAmount: '20000', currentBalance: '', penaltyMode: 'percent',
  penaltyPercent: '', penaltyAmount: '', reduceMode: 'payment'
}
const unknownPenaltyQuick = page.buildPrepayResult()
assert.strictEqual(unknownPenaltyQuick.valid, true)
assert.strictEqual(unknownPenaltyQuick.penaltyKnown, false)
assert.ok(unknownPenaltyQuick.summaryText.includes('违约金未核对'))
assert.ok(unknownPenaltyQuick.netSavedLabel.includes('未含违约金'))

page.data.prepayForm = {
  mode: 'exact', unit: 'yuan', method: 'equalInstallment', remainingPrincipal: '100000',
  remainingMonths: '24', annualRate: '12', rateMode: 'annual', prepayPrincipal: '20000',
  settlementMode: 'statement', settlementInterest: '321.23', lastSettledDate: '', prepayDate: '',
  dayCount: 'ACT_365F', penaltyType: 'percentOfPrepay', penaltyValue: '', reduceMode: 'payment'
}
const unknownPenaltyExact = page.buildPrepayResult()
assert.strictEqual(unknownPenaltyExact.valid, true)
assert.strictEqual(unknownPenaltyExact.penaltyKnown, false)
assert.ok(unknownPenaltyExact.scopeText.includes('违约金尚未核对'))

// 按日模式计息区间跨多期时提示核对日期，不按单期结息估算。
page.data.prepayForm = Object.assign({}, page.data.prepayForm, {
  settlementMode: 'daily', settlementInterest: '', lastSettledDate: '2024-01-01', prepayDate: '2026-01-01', penaltyValue: '0'
})
const tooLongAccrual = page.buildPrepayResult()
assert.strictEqual(tooLongAccrual.valid, false)
assert.ok(tooLongAccrual.error.includes('计息区间超过两个月'))

page.data.prepayForm = {
  mode: 'quick', unit: 'yuan', method: 'equalInstallment', principal: '100000',
  months: '12', annualRate: '5', rateMode: 'annual', paidMonths: '6',
  prepayAmount: '90000', currentBalance: '', penaltyMode: 'percent',
  penaltyPercent: '0', penaltyAmount: '', reduceMode: 'term'
}
assert.strictEqual(page.buildPrepayResult().valid, false)

page.data.prepayForm.prepayAmount = '1000'
page.data.prepayForm.currentBalance = '100000'
const rebuiltHighBalance = page.buildPrepayResult()
assert.strictEqual(rebuiltHighBalance.valid, true)
assert.strictEqual(rebuiltHighBalance.rebuiltFromCurrentBalance, true)
assert.strictEqual(rebuiltHighBalance.oldMonthlyPaymentLabel, '按当前余额估算月供')
page.data.prepayForm.paidMonths = '12'
assert.strictEqual(page.buildPrepayResult().valid, false)

page.data.prepayForm = {
  mode: 'quick', unit: 'yuan', method: 'equalInstallment', principal: '100000',
  months: '600', annualRate: '36', rateMode: 'annual', paidMonths: '1',
  prepayAmount: '1000', currentBalance: '', penaltyMode: 'percent',
  penaltyPercent: '0', penaltyAmount: '', reduceMode: 'term'
}
const unreliableQuickPrepay = page.buildPrepayResult()
assert.strictEqual(unreliableQuickPrepay.valid, false)
assert.strictEqual(unreliableQuickPrepay.error, '当前金额、利率和期数组合无法可靠生成还款计划，请核对输入')

// 只拦截无法逐期偿还的计划；正常的小额长期贷款允许末期按分调整。
page.data.loanType = 'home'
page.data.paymentForm = {
  principal: '100000', months: '600', annualRate: '36', rateMode: 'annual',
  method: 'equalInstallment', unit: 'yuan', inputMode: 'loan'
}
assert.strictEqual(page.buildPaymentResult().valid, false)
page.data.paymentForm.annualRate = '24'
assert.strictEqual(page.buildPaymentResult().valid, true)
page.data.paymentForm.principal = '10000'
page.data.paymentForm.months = '360'
page.data.paymentForm.annualRate = '4.9'
assert.strictEqual(page.buildPaymentResult().valid, true)
page.data.comboForm = {
  commercialPrincipal: '30000', commercialRate: '3.1', fundPrincipal: '1000000', fundRate: '2.6',
  years: '30', rateMode: 'annual', method: 'equalInstallment', unit: 'yuan'
}
assert.strictEqual(page.buildComboResult().valid, true)
page.data.paymentForm.principal = '1'
page.data.paymentForm.months = '360'
page.data.paymentForm.annualRate = '3.1'
assert.strictEqual(page.buildPaymentResult().valid, false)
page.data.paymentForm.principal = '1000000'
assert.strictEqual(page.buildPaymentResult().valid, true)
page.data.comboForm = {
  commercialPrincipal: '100000', commercialRate: '36', fundPrincipal: '', fundRate: '',
  years: '50', rateMode: 'annual', method: 'equalInstallment', unit: 'yuan'
}
assert.strictEqual(page.buildComboResult().valid, false)
page.data.budgetForm = { monthlyBudget: '3000', months: '600', annualRate: '36', rateMode: 'annual', method: 'equalInstallment' }
assert.strictEqual(page.buildBudgetResult().valid, false)
page.data.lprForm = {
  principal: '100000', months: '600', initialLpr: '36', scenarioLpr: '36',
  spreadBps: '0', repriceMonth: '13', method: 'equalInstallment', unit: 'yuan'
}
assert.strictEqual(page.buildLprResult().valid, false)
page.data.lprForm = {
  principal: '10000', months: '360', initialLpr: '4.9', scenarioLpr: '4.9',
  spreadBps: '0', repriceMonth: '2', method: 'equalInstallment', unit: 'yuan'
}
assert.strictEqual(page.buildLprResult().valid, true)
page.data.prepayForm = {
  mode: 'exact', unit: 'yuan', method: 'equalInstallment', remainingPrincipal: '100000',
  remainingMonths: '600', annualRate: '36', rateMode: 'annual', prepayPrincipal: '1000',
  settlementMode: 'statement', settlementInterest: '0', penaltyType: 'fixed', penaltyValue: '0', reduceMode: 'payment'
}
assert.strictEqual(page.buildPrepayResult().valid, false)

page.data.quoteForm = {
  purpose: 'car', structure: 'equalPayment', feeStatus: 'known', principal: '1000',
  months: '1', monthlyPayment: '950', upfrontFee: '100', periodicFee: '',
  claimedRate: '', claimedRateMode: 'annual'
}
const unusualQuote = page.buildQuoteResult()
assert.strictEqual(unusualQuote.valid, false)
assert.ok(unusualQuote.error.includes('暂不支持'))

// 0 息按分舍入的月供（3333.33 × 36 比本金少 12 分）+ 服务费，应能算出含费成本。
page.data.quoteForm = {
  purpose: 'car', structure: 'equalPayment', feeStatus: 'known', principal: '120000',
  months: '36', monthlyPayment: '3333.33', upfrontFee: '3000', periodicFee: '',
  claimedRate: '', claimedRateMode: 'annual'
}
const zeroRateFeeQuote = page.buildQuoteResult()
assert.strictEqual(zeroRateFeeQuote.valid, true)
assert.ok(!zeroRateFeeQuote.annualEffectiveRate.includes('e+'))

// 本金/还款单位填错导致利率离谱时，提示核对而不是显示科学计数法。
page.data.quoteForm = Object.assign({}, page.data.quoteForm, { principal: '100', months: '12', monthlyPayment: '1000000', upfrontFee: '' })
const absurdQuote = page.buildQuoteResult()
assert.strictEqual(absurdQuote.valid, false)
assert.ok(absurdQuote.error.includes('利率异常偏高'))

const upgradedWxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
assert.ok(upgradedWxml.includes('quote-compare-add'))
assert.ok(upgradedWxml.includes('purpose-card-car'))
assert.ok(upgradedWxml.includes('purpose-card-home'))
assert.ok(!upgradedWxml.includes('purpose-image-wrap'))
assert.ok(!upgradedWxml.includes('quote-next-arrow'))
assert.ok(upgradedWxml.includes('quote-prepay-label'))
assert.ok(upgradedWxml.includes('quote-action-back'))
assert.ok(upgradedWxml.includes('quote-action-next'))
assert.ok(upgradedWxml.includes('quote-back-home'))
assert.ok(upgradedWxml.includes("quoteForm.purpose == 'home' ? '例如 360' : '例如 36'"))
assert.ok(upgradedWxml.includes('quote-result-navigation'))
assert.ok(upgradedWxml.includes('restoreQuoteHistory'))
assert.ok(upgradedWxml.includes('confirmClearQuoteHistory'))
assert.ok(upgradedWxml.includes("disabled=\"{{!quoteResult.comparable}}\""))
assert.ok(upgradedWxml.includes('费用确认后才能对比'))
assert.ok(upgradedWxml.includes("activeTool == 'carCost'"))
assert.ok(upgradedWxml.includes("activeTool == 'lpr'"))
assert.ok(upgradedWxml.includes('账单结息测算'))
assert.ok(upgradedWxml.includes('从放款中代扣'))
assert.ok(upgradedWxml.includes('class="home-version"'))

const appScript = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8')
assert.ok(appScript.includes("version: '" + packageMetadata.version + "'"))
// 引擎错误码的中文提示按页面行为测，见文件末尾 B6 #90。

// ---- B2 报价体检流程 ----
function quoteFixture(overrides) {
  return Object.assign({
    purpose: 'car', principal: '200000', months: '36', structure: 'equalPayment',
    monthlyPayment: '6750', balloonAmount: '', feeStatus: 'none', upfrontFee: '', periodicFee: '',
    claimedRate: '', claimedRateMode: 'annual', prepayKnown: 'yes'
  }, overrides || {})
}
function quoteInput(field, value) {
  page.onInput({ currentTarget: { dataset: { form: 'quoteForm', field } }, detail: { value } })
}
// 独立闭式：等额本息年金反推月利率（二分），不复用引擎。
function annuityMonthlyRate(principal, payment, months) {
  let low = 0
  let high = 1
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2
    const pv = payment * (1 - Math.pow(1 + mid, -months)) / mid
    if (pv > principal) low = mid
    else high = mid
  }
  return (low + high) / 2
}
const pct = (value) => (Math.round(value * 10000) / 100).toFixed(2) + '%'

// #9 未核对的费用不能在复制文本里写成 0；折算利率工具不重复写前置费用。
page.data.quoteForm = quoteFixture({ feeStatus: 'unknown' })
let b2Quote = page.buildQuoteResult()
assert.ok(b2Quote.copyText.includes('前置费用：未核对'))
assert.ok(b2Quote.copyText.includes('每期附加费用：未核对'))
assert.ok(!b2Quote.copyText.includes('前置费用：0.00 元'))
page.data.quoteForm = quoteFixture({ feeStatus: 'none' })
assert.ok(page.buildQuoteResult().copyText.includes('前置费用：0.00 元'))
page.data.quoteForm = quoteFixture({ feeStatus: 'known', upfrontFee: '3000', periodicFee: '' })
b2Quote = page.buildQuoteResult()
assert.ok(b2Quote.copyText.includes('前置费用：3000.00 元'))
assert.ok(b2Quote.copyText.includes('每期附加费用：未核对'))
page.data.actualForm = {
  principal: '100000', months: '36', monthlyPayment: '3200', totalInterest: '', inputMode: 'payment',
  paymentStructure: 'equalPayment', balloonAmount: '', upfrontFee: '', claimedMonthlyRate: '',
  claimedRateMode: 'monthly', unit: 'yuan'
}
const feeLines = (text) => text.split('\n').filter((line) => line.startsWith('前置费用'))
assert.deepStrictEqual(feeLines(page.buildActualResult().copyText), ['前置费用：未核对（当前只按已录入项目折算）'])
page.data.actualForm.upfrontFee = '2000'
assert.deepStrictEqual(feeLines(page.buildActualResult().copyText), ['前置费用：2000.00 元'])

// #62 复制文案与页面、PDF 同名。
page.data.quoteForm = quoteFixture()
b2Quote = page.buildQuoteResult()
assert.ok(b2Quote.copyText.includes('单项最高已录入支出：6750.00 元'))
assert.ok(!b2Quote.copyText.includes('最高单次'))

// #75 主结果旁给出单利年化（月利率×12），倍数注明按单利口径；复利年化保留。
page.data.quoteForm = quoteFixture({ claimedRate: '13.14', claimedRateMode: 'annual' })
b2Quote = page.buildQuoteResult()
const b2Irr = annuityMonthlyRate(200000, 6750, 36)
assert.strictEqual(b2Quote.annualEffectiveRate, pct(Math.pow(1 + b2Irr, 12) - 1))
assert.strictEqual(b2Quote.annualSimpleRate, pct(b2Irr * 12))
assert.ok(b2Quote.simpleRateLabel.includes('单利年化'))
assert.ok(b2Quote.summaryText.includes('单利口径'))
assert.ok(b2Quote.copyText.includes('单利年化（月利率×12）：' + pct(b2Irr * 12)))
page.data.quoteResult = b2Quote
assert.ok(page.buildQuoteReportDocument().costs.some((row) => row.label.includes('单利年化') && row.value === pct(b2Irr * 12)))
page.data.quoteForm = quoteFixture({ feeStatus: 'unknown' })
assert.ok(page.buildQuoteResult().annualSimpleRate.startsWith('≥'))

// #77 选“有费用”时两项都要填（没有填 0）才算确认，缺一项不能对比。
page.data.quoteForm = quoteFixture({ feeStatus: 'known', upfrontFee: '3000', periodicFee: '' })
b2Quote = page.buildQuoteResult()
assert.strictEqual(b2Quote.valid, true)
assert.strictEqual(b2Quote.comparable, false)
assert.ok(b2Quote.annualEffectiveRate.startsWith('≥'))
assert.ok(b2Quote.checklist.some((item) => item.includes('每期费用未填写')))
page.data.quoteForm = quoteFixture({ feeStatus: 'known', upfrontFee: '', periodicFee: '50' })
assert.strictEqual(page.buildQuoteResult().comparable, false)
page.data.quoteForm = quoteFixture({ feeStatus: 'known', upfrontFee: '3000', periodicFee: '0' })
assert.strictEqual(page.buildQuoteResult().comparable, true)
assert.ok(page.quoteHistoryRows([{ id: 'h1', loanType: 'car', form: { feeStatus: 'known', upfrontFee: '3000', annualEffectiveRate: '15' }, amounts: {} }])[0].rateLabel.includes('下限'))

// #79 计入合同本金的服务费也要填前置费用。
page.data.quoteForm = quoteFixture()
b2Quote = page.buildQuoteResult()
assert.ok(b2Quote.checklist.some((item) => item.includes('计入合同本金') && item.includes('已含在每期还款里的费用不要再填')))
assert.ok(!b2Quote.checklist.some((item) => item.includes('还是已计入本金')))

// #80 中性提示：房贷先息后本/尾款、超出常见期限；不拦截计算。
page.data.quoteForm = quoteFixture({ purpose: 'home', principal: '1000000', structure: 'interestOnly', monthlyPayment: '3000' })
b2Quote = page.buildQuoteResult()
assert.strictEqual(b2Quote.valid, true)
assert.ok(b2Quote.checklist.some((item) => item.includes('个人住房贷款通常')))
page.data.quoteForm = quoteFixture({ months: '96', monthlyPayment: '2800' })
b2Quote = page.buildQuoteResult()
assert.strictEqual(b2Quote.valid, true)
assert.ok(b2Quote.checklist.some((item) => item.includes('超过 60 期')))
page.data.quoteForm = quoteFixture({ purpose: 'home', principal: '1000000', months: '480', monthlyPayment: '4500' })
assert.ok(page.buildQuoteResult().checklist.some((item) => item.includes('超过 360 期')))
page.data.quoteForm = quoteFixture()
assert.ok(!page.buildQuoteResult().checklist.some((item) => item.includes('个人住房贷款通常') || item.includes('期，比常见')))

// #74 等额本金：按首月还款反推月利率，逐期递减现金流。100 万、360 期、3.1%。
const epPrincipal = 1000000
const epMonths = 360
const epRate = 0.031 / 12
const epFirst = Math.round((epPrincipal / epMonths + epPrincipal * epRate) * 100) / 100 // 5361.11
page.data.quoteForm = quoteFixture({
  purpose: 'home', principal: String(epPrincipal), months: String(epMonths), structure: 'equalPrincipal',
  monthlyPayment: String(epFirst), claimedRate: '3.1', claimedRateMode: 'annual'
})
b2Quote = page.buildQuoteResult()
assert.strictEqual(b2Quote.valid, true)
assert.strictEqual(b2Quote.comparable, true)
assert.strictEqual(b2Quote.annualSimpleRate, '3.10%')
assert.strictEqual(b2Quote.annualEffectiveRate, pct(Math.pow(1 + epRate, 12) - 1))
// 闭式：等额本金总利息 = 本金 × 月利率 × (期数 + 1) / 2；首月按分舍入，允许 2 元以内偏差。
assert.ok(Math.abs(b2Quote.raw.totalFinancingCost - epPrincipal * epRate * (epMonths + 1) / 2) < 2)
assert.strictEqual(b2Quote.maxPayment, epFirst.toFixed(2))
assert.ok(Math.abs(Number(b2Quote.lastPayment) - (epPrincipal / epMonths) * (1 + epRate)) < 0.02)
// B3 #73：倍数统一固定两位小数。
assert.ok(b2Quote.summaryText.includes('1.00 倍'))
assert.ok(b2Quote.copyText.includes('还款结构：等额本金'))
assert.ok(b2Quote.copyText.includes('首月还款：5361.11 元'))
page.data.quoteForm.feeStatus = 'known'
page.data.quoteForm.upfrontFee = '0'
page.data.quoteForm.periodicFee = '10'
const epWithFee = page.buildQuoteResult()
assert.ok(Math.abs(epWithFee.raw.totalFinancingCost - b2Quote.raw.totalFinancingCost - 10 * epMonths) < 0.01)
page.data.quoteForm = Object.assign({}, page.data.quoteForm, { feeStatus: 'none', upfrontFee: '', periodicFee: '', monthlyPayment: '2777.78' })
b2Quote = page.buildQuoteResult()
assert.strictEqual(b2Quote.valid, false)
assert.ok(b2Quote.error.includes('首月还款') && b2Quote.error.includes('2777.78'))
page.data.quoteForm.monthlyPayment = String(epFirst)
page.data.quoteStep = 3
page.setQuoteStructure({ currentTarget: { dataset: { structure: 'equalPrincipal' } } })
assert.strictEqual(page.data.quoteForm.structure, 'equalPrincipal')
// 历史白名单必须保留等额本金结构，否则打开报告会按等额月供重算。
delete localStorage['yunxin-loan-history-v1']
page.data.quoteResult = page.buildQuoteResult()
page.data.quoteHistoryId = ''
page.saveQuoteReport()
page.restoreQuoteHistory({ currentTarget: { dataset: { id: page.data.quoteHistory[0].id } } })
assert.strictEqual(page.data.quoteForm.structure, 'equalPrincipal')
assert.strictEqual(page.data.quoteResult.annualSimpleRate, '3.10%')
const b2Wxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
assert.ok(b2Wxml.includes('data-structure="equalPrincipal"'))
assert.ok(b2Wxml.includes("'首月还款'"))
assert.ok(b2Wxml.includes('{{quoteResult.annualSimpleRate}}'))
assert.ok(b2Wxml.includes('复利年化 {{item.annualEffectiveRate}}'))
assert.ok(b2Wxml.includes('每期费用') && b2Wxml.includes('placeholder="没有填 0'))
assert.ok(b2Wxml.includes('继续未完成的报价'))
assert.ok(!b2Wxml.includes('厘'))

// #41 打开历史报告再保存、同一份连续保存都不产生重复记录；改了参数再保存才是新记录。
delete localStorage['yunxin-loan-history-v1']
page.startNewQuote()
page.data.quoteForm = quoteFixture()
page.data.quoteStep = 3
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 4)
page.saveQuoteReport()
page.saveQuoteReport()
assert.strictEqual(page.data.quoteHistory.length, 1)
page.openHistory()
page.restoreQuoteHistory({ currentTarget: { dataset: { id: page.data.quoteHistory[0].id } } })
assert.strictEqual(page.data.quoteStep, 4)
page.saveQuoteReport()
assert.strictEqual(page.data.quoteHistory.length, 1)
page.previousQuoteStep()
quoteInput('monthlyPayment', '6800')
page.nextQuoteStep()
page.saveQuoteReport()
assert.strictEqual(page.data.quoteHistory.length, 2)
page.startNewQuote()
assert.strictEqual(page.data.quoteHistoryId, '')

// #35 隐藏字段残值、数字写法不同不影响去重。
page.data.quoteComparisons = []
page.data.quoteComparisonStash = []
page.data.quoteForm = quoteFixture()
page.data.quoteStep = 3
page.nextQuoteStep()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 1)
page.previousQuoteStep()
page.setQuoteStructure({ currentTarget: { dataset: { structure: 'balloon' } } })
quoteInput('balloonAmount', '1000')
page.setQuoteStructure({ currentTarget: { dataset: { structure: 'equalPayment' } } })
quoteInput('monthlyPayment', '6750.00')
page.nextQuoteStep()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 1)
assert.ok(toastOptions.title.includes('已在对比中'))

// #34 第 1 步误点另一种用途再点回来，已加入的对比还在。
page.data.quoteForm.monthlyPayment = '6800'
page.data.quoteResult = page.buildQuoteResult()
page.addQuoteComparison()
assert.strictEqual(page.data.quoteComparisons.length, 2)
page.startNewQuote()
page.setQuotePurpose({ currentTarget: { dataset: { purpose: 'home' } } })
assert.strictEqual(page.data.quoteComparisons.length, 0)
page.setQuotePurpose({ currentTarget: { dataset: { purpose: 'car' } } })
assert.strictEqual(page.data.quoteComparisons.length, 2)
page.startQuoteForPurpose({ currentTarget: { dataset: { purpose: 'home' } } })
page.startQuoteForPurpose({ currentTarget: { dataset: { purpose: 'car' } } })
assert.strictEqual(page.data.quoteComparisons.length, 2)

// #10 未完成的报价离开后能回来；已完成的报价再点“开始”才新建。
page.startQuoteForPurpose({ currentTarget: { dataset: { purpose: 'car' } } })
page.nextQuoteStep()
quoteInput('principal', '200000')
page.nextQuoteStep()
quoteInput('monthlyPayment', '6750')
assert.strictEqual(page.data.quoteStep, 3)
page.openHome()
page.startQuickCalc()
assert.strictEqual(page.data.screenMode, 'quote')
assert.strictEqual(page.data.quoteStep, 3)
assert.strictEqual(page.data.quoteForm.principal, '200000')
assert.strictEqual(page.data.quoteForm.monthlyPayment, '6750')
page.openTools()
page.startQuickCalc()
assert.strictEqual(page.data.quoteStep, 3)
assert.strictEqual(page.data.quoteForm.monthlyPayment, '6750')
page.nextQuoteStep()
assert.strictEqual(page.data.quoteStep, 4)
page.openHome()
page.startQuickCalc()
assert.strictEqual(page.data.quoteStep, 1)
assert.strictEqual(page.data.quoteForm.purpose, '')

// #17 买房报价里点“快速算月供”，工具页切到房贷并打开算月供。
page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
page.startQuoteForPurpose({ currentTarget: { dataset: { purpose: 'home' } } })
page.openTools()
assert.strictEqual(page.data.screenMode, 'tools')
assert.strictEqual(page.data.loanType, 'home')
assert.strictEqual(page.data.activeTool, 'payment')
assert.deepStrictEqual(page.data.termOptionList.map((item) => item.label), ['5年', '10年', '20年', '30年'])
assert.strictEqual(page.data.paymentForm.unit, 'wan')
page.openHome()
page.openTools()
assert.strictEqual(page.data.loanType, 'home')

const b2CssRules = b5Rules(fs.readFileSync(path.join(__dirname, '../pages/index/index.wxss'), 'utf8'))
assert.ok(b2CssRules.some((rule) => rule.selectors.includes('.quote-segmented.four .quote-segment-button')))
assert.ok(b2CssRules.some((rule) => rule.selectors.includes('.quote-result-simple')))

// ---- B3 其他工具页面逻辑（全部走真实 handler） ----
function b3(name, fn) { fn() }
const b3Tap = (form, field, value) => page.setFormValue({ currentTarget: { dataset: { form, field, value } } })
const b3Type = (form, field, value) => page.onInput({ currentTarget: { dataset: { form, field } }, detail: { value } })
const b3LoanType = (value) => page.setLoanType({ currentTarget: { dataset: { value } } })
const b3Tool = (tool) => page.switchTool({ currentTarget: { dataset: { tool } } })
page.data.screenMode = 'tools'
page.data.scheduleStartYm = ''

b3('#36 切到组合贷不改算月供的单位', () => {
  b3LoanType('car')
  b3LoanType('home')
  b3Tool('payment')
  b3Tap('paymentForm', 'inputMode', 'loan')
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Type('paymentForm', 'principal', '1000000')
  b3Tool('combo')
  b3Tool('payment')
  assert.strictEqual(page.data.paymentForm.unit, 'yuan')
  assert.strictEqual(page.data.paymentForm.principal, '1000000')
})

b3('#37 再点已选中的贷款类型不重置单位', () => {
  b3LoanType('home')
  b3LoanType('car')
  b3Tool('payment')
  b3Tap('paymentForm', 'unit', 'wan')
  b3Type('paymentForm', 'principal', '100')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.unit, 'wan')
  assert.strictEqual(page.data.paymentForm.principal, '100')
})

b3('#38 房贷切车贷时默认期数跟着换，超限期数不沿用', () => {
  b3LoanType('home')
  b3Tool('payment')
  page.fillSample()
  assert.strictEqual(page.data.paymentForm.months, '360')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '36')
  assert.strictEqual(page.data.paymentResult.valid, true)
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '360')
  b3Type('paymentForm', 'months', '240')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '36')
  b3Type('paymentForm', 'months', '48')
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '48')
  b3Type('paymentForm', 'months', '120')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '120')
  assert.strictEqual(page.data.paymentResult.valid, true)
})

b3('#32 切换年化/月利率时按 ÷12、×12 换算已填利率，实际利率不变', () => {
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  // 独立闭式：等额本息月供 = P·r/(1−(1+r)^−n)，r = 13.14%/12。
  const r = 0.1314 / 12
  const expected = (Math.round(200000 * r / (1 - Math.pow(1 + r, -36)) * 100) / 100).toFixed(2)
  assert.strictEqual(page.data.paymentResult.primaryPayment, expected)
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentForm.annualRate, '1.095')
  assert.strictEqual(page.data.paymentResult.primaryPayment, expected)
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentForm.annualRate, '1.095')
  b3Tap('paymentForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.paymentForm.annualRate, '13.14')
  assert.strictEqual(page.data.paymentResult.primaryPayment, expected)

  b3Tool('flat')
  page.fillSample()
  b3Tap('flatForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.flatForm.monthlyFlatRate, '7.08')
  b3Tool('balloon')
  page.fillSample()
  b3Tap('balloonForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.balloonForm.annualRate, '1.095')
  // 标注利率口径是声明合同写法，不换算。
  b3Tool('actual')
  page.fillSample()
  b3Tap('actualForm', 'claimedRateMode', 'annual')
  assert.strictEqual(page.data.actualForm.claimedMonthlyRate, '0.59')

  b3LoanType('home')
  b3Tool('combo')
  page.fillSample()
  const comboPayment = page.data.comboResult.primaryPayment
  b3Tap('comboForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.comboForm.commercialRate, '0.2875')
  assert.strictEqual(page.data.comboForm.fundRate, '0.2375')
  assert.strictEqual(page.data.comboResult.primaryPayment, comboPayment)
  b3Tool('budget')
  page.fillSample()
  b3Tap('budgetForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.budgetForm.annualRate, '0.258333333333')
  b3Tap('budgetForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.budgetForm.annualRate, '3.1')
  b3Type('budgetForm', 'annualRate', '')
  b3Tap('budgetForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.budgetForm.annualRate, '')
  b3Tool('prepay')
  page.fillSample()
  b3Tap('prepayForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.prepayForm.annualRate, '0.258333333333')
})

// 房贷 → 提前还款 → 账单结息测算（单位按万），50 万、240 期、年化 3.1%、提前还 10 万。
function b3ExactPrepay() {
  b3LoanType('home')
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'exact')
  b3Tap('prepayForm', 'unit', 'wan')
  b3Tap('prepayForm', 'rateMode', 'annual')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  b3Tap('prepayForm', 'penaltyType', 'percentOfPrepay')
  b3Type('prepayForm', 'remainingPrincipal', '50')
  b3Type('prepayForm', 'remainingMonths', '240')
  b3Type('prepayForm', 'annualRate', '3.1')
  b3Type('prepayForm', 'prepayPrincipal', '10')
  b3Type('prepayForm', 'settlementInterest', '523.45')
  b3Type('prepayForm', 'penaltyValue', '0')
}

b3('#8 账单应计利息和固定违约金永远按元，并做量级校验', () => {
  b3ExactPrepay()
  let res = page.data.prepayResult
  assert.strictEqual(res.valid, true)
  assert.strictEqual(res.accruedInterest, '523.45')
  assert.strictEqual(res.settlementTotal, '100523.45')
  b3Tap('prepayForm', 'unit', 'yuan')
  assert.strictEqual(page.data.prepayForm.remainingPrincipal, '500000')
  assert.strictEqual(page.data.prepayForm.settlementInterest, '523.45')
  b3Tap('prepayForm', 'unit', 'wan')
  b3Tap('prepayForm', 'penaltyType', 'fixed')
  b3Type('prepayForm', 'penaltyValue', '1000')
  assert.strictEqual(page.data.prepayResult.penalty, '1000.00')
  b3Tap('prepayForm', 'unit', 'yuan')
  assert.strictEqual(page.data.prepayForm.penaltyValue, '1000')
  b3Tap('prepayForm', 'unit', 'wan')
  // 上限 = 剩余本金 × 年利率 × 62/360（两期内最长计息天数），独立算出 2669.44。
  const limit = Math.round(500000 * 0.031 * 62 / 360 * 100) / 100
  b3Type('prepayForm', 'settlementInterest', limit.toFixed(2))
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Type('prepayForm', 'settlementInterest', '5234500')
  res = page.data.prepayResult
  assert.strictEqual(res.valid, false)
  assert.ok(res.error.includes('账单应计利息') && res.error.includes('元'))
  b3Type('prepayForm', 'settlementInterest', '523.45')
  b3Type('prepayForm', 'penaltyValue', '100001')
  res = page.data.prepayResult
  assert.strictEqual(res.valid, false)
  assert.ok(res.error.includes('违约金额'))
  const wxml8 = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(/data-field="settlementInterest"[^\n]*\n\s*<text class="unit">元<\/text>/.test(wxml8))
  assert.ok(wxml8.includes("{{prepayForm.penaltyType == 'fixed' ? '元' : '%'}}"))
})

b3('#6 违约金在固定金额和百分比之间切换时清空数值', () => {
  b3ExactPrepay()
  b3Type('prepayForm', 'penaltyValue', '1')
  b3Tap('prepayForm', 'penaltyType', 'fixed')
  assert.strictEqual(page.data.prepayForm.penaltyValue, '')
  b3Type('prepayForm', 'penaltyValue', '1000')
  b3Tap('prepayForm', 'penaltyType', 'percentOfBalance')
  assert.strictEqual(page.data.prepayForm.penaltyValue, '')
  b3Type('prepayForm', 'penaltyValue', '1')
  b3Tap('prepayForm', 'penaltyType', 'percentOfPrepay')
  assert.strictEqual(page.data.prepayForm.penaltyValue, '1')
})

b3('#33 违约金比例不能超过 100%', () => {
  b3ExactPrepay()
  b3Type('prepayForm', 'penaltyValue', '500')
  assert.strictEqual(page.data.prepayResult.valid, false)
  assert.ok(page.data.prepayResult.error.includes('100'))
  b3Type('prepayForm', 'penaltyValue', '5')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Tap('prepayForm', 'penaltyType', 'fixed')
  b3Type('prepayForm', 'penaltyValue', '500')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Tap('prepayForm', 'mode', 'quick')
  b3Type('prepayForm', 'principal', '100')
  b3Type('prepayForm', 'months', '360')
  b3Type('prepayForm', 'paidMonths', '36')
  b3Type('prepayForm', 'prepayAmount', '10')
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  b3Type('prepayForm', 'penaltyPercent', '500')
  assert.strictEqual(page.data.prepayResult.valid, false)
  assert.ok(page.data.prepayResult.error.includes('100'))
  b3Type('prepayForm', 'penaltyPercent', '5')
  assert.strictEqual(page.data.prepayResult.valid, true)
})

b3('#30 按日估算口径用按钮上的写法（ACT/365F、30/360）', () => {
  b3ExactPrepay()
  b3Tap('prepayForm', 'settlementMode', 'daily')
  b3Type('prepayForm', 'lastSettledDate', '2026-01-01')
  b3Type('prepayForm', 'prepayDate', '2026-01-15')
  b3Tap('prepayForm', 'dayCount', '30_360')
  let res = page.data.prepayResult
  assert.strictEqual(res.valid, true)
  assert.ok(res.scopeText.includes('按 30/360 估算'))
  assert.ok(!res.copyText.includes('30_360'))
  b3Tap('prepayForm', 'dayCount', 'ACT_365F')
  res = page.data.prepayResult
  assert.ok(res.scopeText.includes('按 ACT/365F 估算') && !res.copyText.includes('ACT_365F'))
})

b3('#45 提前还款结果无效时主卡片仍有标题，期数格不显示“—期”', () => {
  b3ExactPrepay()
  b3Type('prepayForm', 'remainingPrincipal', '')
  let res = page.data.prepayResult
  assert.strictEqual(res.valid, false)
  assert.ok(res.netSavedLabel)
  assert.strictEqual(res.penaltyKnown, false)
  assert.strictEqual(res.netSavedNegative, false)
  b3Tap('prepayForm', 'mode', 'quick')
  b3Type('prepayForm', 'principal', '')
  res = page.data.prepayResult
  assert.strictEqual(res.valid, false)
  assert.ok(res.netSavedLabel)
  assert.strictEqual(res.penaltyKnown, false)
  const wxml45 = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(!wxml45.includes('{{prepayResult.newRemainingMonths}}期'))
  assert.ok(wxml45.includes("{{prepayResult.newRemainingMonths}}{{prepayResult.valid ? '期' : ''}}"))
})

b3('#39 账单结息模式下点一键示例保留当前模式，并填入账单示例', () => {
  b3ExactPrepay()
  b3Type('prepayForm', 'remainingPrincipal', '55')
  page.fillSample()
  assert.strictEqual(page.data.prepayForm.mode, 'exact')
  assert.ok(page.data.prepayForm.remainingPrincipal && page.data.prepayForm.remainingPrincipal !== '55')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Tap('prepayForm', 'settlementMode', 'daily')
  page.fillSample()
  assert.strictEqual(page.data.prepayForm.settlementMode, 'daily')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  assert.strictEqual(page.data.prepayForm.mode, 'quick')
  assert.strictEqual(page.data.prepayResult.valid, true)
})

const b3Pct4 = (rate) => (Math.round(rate * 100 * 10000) / 10000).toFixed(4) + '%'

b3('#5 标注利率填 0 时不显示 0 倍、0 月息差', () => {
  b3LoanType('car')
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'claimedMonthlyRate', '0')
  const res = page.data.actualResult
  assert.strictEqual(res.valid, true)
  assert.ok(!/0(\.00)? 倍/.test(res.summaryText))
  assert.ok(res.summaryText.includes('对外标注利率为 0'))
  assert.ok(!res.claimedMultiple.includes('倍'))
  // 月息差 = 折算月利率 − 0，用独立年金二分反推核对。
  assert.strictEqual(res.claimedMonthlyGap, b3Pct4(annuityMonthlyRate(200000, 6750, 36)))
})

b3('#81 有前置费用时，结论里的倍数标明含费口径', () => {
  b3LoanType('car')
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'upfrontFee', '6000')
  const res = page.data.actualResult
  assert.strictEqual(res.valid, true)
  const feeIrr = annuityMonthlyRate(200000 - 6000, 6750, 36)
  assert.strictEqual(res.claimedMultiple, (Math.round(feeIrr / 0.0059 * 100) / 100).toFixed(2) + ' 倍')
  assert.ok(res.summaryText.includes('含已录入费用月利率 ' + b3Pct4(feeIrr)))
  assert.ok(res.summaryText.includes('含费口径约为对外口径的 ' + res.claimedMultiple))
})

b3('#40 车贷折算利率期数上限与其他车贷工具一致（120 期）', () => {
  b3LoanType('car')
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'months', '121')
  assert.strictEqual(page.data.actualResult.valid, false)
  assert.ok(page.data.actualResult.error.includes('120'))
  b3Type('actualForm', 'months', '120')
  assert.strictEqual(page.data.actualResult.valid, true)
})

b3('#73 倍数固定两位小数、按万比例提示两位小数、LPR 结论无多余空格', () => {
  b3LoanType('car')
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'claimedMonthlyRate', String(annuityMonthlyRate(200000, 6750, 36) * 100 / 2))
  assert.strictEqual(page.data.actualResult.claimedMultiple, '2.00 倍')
  assert.ok(page.data.actualResult.summaryText.includes('约为对外口径的 2.00 倍'))
  b3Tool('payment')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Tap('paymentForm', 'unit', 'wan')
  b3Type('paymentForm', 'carPrice', '12.3457')
  b3Tap('paymentForm', 'downRatio', '30')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 3.70 万')
  b3Tap('paymentForm', 'unit', 'yuan')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 37037.10 元')
  b3Tap('paymentForm', 'inputMode', 'loan')
  b3LoanType('home')
  b3Tool('lpr')
  page.fillSample()
  assert.ok(page.data.lprResult.summaryText.includes('LPR 变为 3.3%，月供'))
})

b3('#7 LPR 加点后执行利率为负时给出准确原因', () => {
  b3LoanType('home')
  b3Tool('lpr')
  page.fillSample()
  b3Type('lprForm', 'spreadBps', '-400')
  assert.strictEqual(page.data.lprResult.valid, false)
  assert.ok(page.data.lprResult.error.includes('加点后') && page.data.lprResult.error.includes('不能为负'))
  b3Type('lprForm', 'spreadBps', '-340')
  assert.ok(page.data.lprResult.error.includes('不能为负'))
  b3Type('lprForm', 'spreadBps', '-30')
  assert.strictEqual(page.data.lprResult.valid, true)
})

b3('#15 LPR 重定价当期变化只算利率带来的变化（与不重定价的同期月供比）', () => {
  b3LoanType('home')
  b3Tool('lpr')
  page.fillSample()
  b3Tap('lprForm', 'method', 'equalPrincipal')
  b3Type('lprForm', 'spreadBps', '0')
  b3Type('lprForm', 'scenarioLpr', '3.6')
  assert.strictEqual(page.data.lprResult.paymentChange, '0.00')
  b3Type('lprForm', 'scenarioLpr', '3.3')
  // 独立闭式：第 13 期前余额 = 本金 − 前 12 期本金（按累计目标到分）；变化 = 余额 × (3.3% − 3.6%) ÷ 12。
  const balance = 1000000 - Math.round(1000000 * 12 / 360 * 100) / 100
  assert.ok(Math.abs(Number(page.data.lprResult.paymentChange) - balance * -0.003 / 12) <= 0.01)
  b3Tap('lprForm', 'method', 'equalInstallment')
  b3Type('lprForm', 'scenarioLpr', '3.6')
  assert.strictEqual(page.data.lprResult.paymentChange, '0.00')
})

b3('#19 金额换算成元后不足 1 分时按“必须大于0”拦截，各工具口径一致', () => {
  const tooSmall = (result) => result.valid === false && result.error === '贷款本金必须大于0'
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  b3Tap('paymentForm', 'method', 'equalPrincipal')
  b3Type('paymentForm', 'principal', '0.004')
  assert.ok(tooSmall(page.data.paymentResult))
  b3Tap('paymentForm', 'method', 'interestOnly')
  assert.ok(tooSmall(page.data.paymentResult))
  b3Tap('paymentForm', 'unit', 'wan')
  b3Type('paymentForm', 'principal', '0.0000004')
  assert.ok(tooSmall(page.data.paymentResult))
  b3Type('paymentForm', 'principal', '0.000001')
  assert.strictEqual(page.data.paymentResult.valid, true)
  b3Tap('paymentForm', 'method', 'equalInstallment')
  b3Tap('paymentForm', 'unit', 'yuan')
  for (const tool of ['flat', 'balloon', 'actual']) {
    b3Tool(tool)
    page.fillSample()
    b3Type(tool + 'Form', 'principal', '0.004')
    assert.ok(tooSmall(page.data[tool + 'Result']), tool)
  }
  b3LoanType('home')
  b3Tool('lpr')
  page.fillSample()
  b3Type('lprForm', 'principal', '0.0000004')
  assert.ok(tooSmall(page.data.lprResult))
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Type('prepayForm', 'principal', '0.0000004')
  assert.ok(tooSmall(page.data.prepayResult))
  b3Tool('combo')
  page.fillSample()
  b3Tap('comboForm', 'unit', 'yuan')
  b3Type('comboForm', 'commercialPrincipal', '0.004')
  b3Type('comboForm', 'fundPrincipal', '')
  assert.strictEqual(page.data.comboResult.valid, false)
  assert.ok(page.data.comboResult.error.includes('商贷本金或公积金本金'))
})

b3('#11 全量明细不进 setData，只传页面要渲染的预览行；PDF 仍导出全量', () => {
  b3LoanType('home')
  b3Tool('payment')
  page.fillSample()
  const realSetData = page.setData
  let maxPayload = 0
  page.setData = function (patch, callback) {
    maxPayload = Math.max(maxPayload, JSON.stringify(patch).length)
    realSetData.call(this, patch, callback)
  }
  b3Type('paymentForm', 'annualRate', '3.2')
  page.setData = realSetData
  assert.ok(maxPayload < 10000, 'setData payload ' + maxPayload)
  assert.strictEqual(page.data.activeScheduleDisplay.length, 12)
  assert.strictEqual(page.data.scheduleTotalCount, 360)
  assert.strictEqual(page.data.paymentResult.schedulePreview, undefined)
  assert.strictEqual(page.data.activeSchedulePreview, undefined)
  const pdfModule = require('../utils/pdf')
  const originalPdf = pdfModule.createSchedulePdf
  let exported
  pdfModule.createSchedulePdf = function (options) {
    exported = options
    return originalPdf(options)
  }
  page.exportSchedulePdf()
  pdfModule.createSchedulePdf = originalPdf
  assert.strictEqual(exported.rows.length, 360)
  assert.strictEqual(exported.total, 360)
})

b3('#70 按键后直接重算，不等第一次 setData 的渲染回调', () => {
  b3LoanType('home')
  b3Tool('payment')
  page.fillSample()
  const realSetData = page.setData
  const pending = []
  page.setData = function (patch, callback) {
    realSetData.call(this, patch)
    if (callback) pending.push(callback)
  }
  b3Type('paymentForm', 'annualRate', '3.2')
  b3Tap('paymentForm', 'method', 'equalInstallment')
  page.setMonths({ currentTarget: { dataset: { form: 'paymentForm', value: '240' } } })
  page.setData = realSetData
  assert.strictEqual(pending.length, 0)
  // 独立闭式：100 万、240 期、年化 3.2% 的等额本息月供。
  const r = 0.032 / 12
  assert.strictEqual(page.data.paymentResult.primaryPayment, (Math.round(1000000 * r / (1 - Math.pow(1 + r, -240)) * 100) / 100).toFixed(2))
})

b3('#59 复制失败（隐私接口未声明或用户拒绝）时提示用户', () => {
  const realClipboard = wx.setClipboardData
  let copied
  wx.setClipboardData = function (options) {
    copied = options.data
    if (options.fail) options.fail({ errno: 112, errMsg: 'setClipboardData:fail api scope is not declared in the privacy agreement' })
  }
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  toastOptions = undefined
  page.copySummary()
  assert.strictEqual(copied, page.data.paymentResult.copyText)
  assert.ok(toastOptions && toastOptions.title.includes('复制失败'))
  page.data.quoteForm = quoteFixture()
  page.data.quoteResult = page.buildQuoteResult()
  toastOptions = undefined
  page.copyQuoteReport()
  assert.ok(toastOptions && toastOptions.title.includes('复制失败'))
  wx.setClipboardData = realClipboard
})

b3('#72 空值提示按界面从上到下的顺序', () => {
  const emptyForm = (name, fields) => {
    page.data[name] = Object.assign({}, page.data[name], fields)
    page.recalculate()
  }
  b3LoanType('car')
  b3Tool('payment')
  emptyForm('paymentForm', { inputMode: 'loan', rateMode: 'annual', unit: 'yuan', principal: '', months: '', annualRate: '' })
  assert.strictEqual(page.data.paymentResult.error, '请输入贷款本金')
  b3Type('paymentForm', 'principal', '200000')
  assert.strictEqual(page.data.paymentResult.error, '请输入还款期数')
  b3Type('paymentForm', 'months', '36')
  assert.strictEqual(page.data.paymentResult.error, '请输入年化')

  b3Tool('flat')
  emptyForm('flatForm', { principal: '', months: '', monthlyFlatRate: '' })
  b3Type('flatForm', 'principal', '200000')
  assert.strictEqual(page.data.flatResult.error, '请输入平息费率')

  b3Tool('actual')
  emptyForm('actualForm', {
    inputMode: 'payment', paymentStructure: 'equalPayment', principal: '', months: '', monthlyPayment: '',
    upfrontFee: '', claimedMonthlyRate: ''
  })
  b3Type('actualForm', 'principal', '200000')
  assert.strictEqual(page.data.actualResult.error, '请输入实际月供')
  b3Type('actualForm', 'monthlyPayment', '6750')
  assert.strictEqual(page.data.actualResult.error, '请输入还款期数')

  b3LoanType('home')
  b3Tool('combo')
  emptyForm('comboForm', { commercialPrincipal: '', commercialRate: '', fundPrincipal: '', fundRate: '', years: '' })
  assert.strictEqual(page.data.comboResult.error, '请输入商贷本金或公积金本金')
  b3Type('comboForm', 'commercialPrincipal', '80')
  assert.strictEqual(page.data.comboResult.error, '请输入商贷利率')
  b3Type('comboForm', 'commercialRate', '3.45')
  assert.strictEqual(page.data.comboResult.error, '请输入贷款年限')

  b3Tool('lpr')
  emptyForm('lprForm', { principal: '', months: '', initialLpr: '', spreadBps: '', repriceMonth: '', scenarioLpr: '' })
  b3Type('lprForm', 'principal', '100')
  b3Type('lprForm', 'months', '360')
  b3Type('lprForm', 'initialLpr', '3.6')
  assert.strictEqual(page.data.lprResult.error, '请输入合同加点')
  b3Type('lprForm', 'spreadBps', '-30')
  assert.strictEqual(page.data.lprResult.error, '请输入重定价起始期数')
  b3Type('lprForm', 'repriceMonth', '13')
  assert.strictEqual(page.data.lprResult.error, '请输入情景 LPR')

  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  emptyForm('prepayForm', { rateMode: 'annual', principal: '', months: '', annualRate: '', paidMonths: '', prepayAmount: '', currentBalance: '' })
  b3Type('prepayForm', 'principal', '100')
  assert.strictEqual(page.data.prepayResult.error, '请输入年化')
  b3Type('prepayForm', 'annualRate', '3.1')
  assert.strictEqual(page.data.prepayResult.error, '请输入总期数')
})

b3('#78 先息后本：结论和复制文本写出末期一次还本付息', () => {
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  b3Tap('paymentForm', 'method', 'interestOnly')
  const res = page.data.paymentResult
  // 闭式：每期利息 = 本金 × 年化 ÷ 12；末期 = 本金 + 当期利息。
  const interest = (Math.round(200000 * 0.1314 / 12 * 100) / 100).toFixed(2)
  const last = (200000 + Number(interest)).toFixed(2)
  assert.strictEqual(res.primaryLabel, '每月利息')
  assert.ok(res.summaryText.includes('每月利息 ' + interest + ' 元'))
  assert.ok(res.summaryText.includes('末期需一次还本付息 ' + last + ' 元'))
  assert.ok(res.copyText.includes('每月利息：' + interest + ' 元'))
  assert.ok(res.copyText.includes('末期还款：' + last + ' 元'))
})

b3('#82 组合贷等额本金：结论写“首月合计月供”并给出末期', () => {
  b3LoanType('home')
  b3Tool('combo')
  page.fillSample()
  b3Tap('comboForm', 'method', 'equalPrincipal')
  const res = page.data.comboResult
  // 闭式：末期 = 末期本金 × (1 + 月利率)，末期本金 = 本金 − 前 359 期累计本金（到分）。
  const lastPart = (P, annual) => (P - Math.round(P * 359 / 360 * 100) / 100) * (1 + annual / 1200)
  assert.ok(Math.abs(Number(res.lastPayment) - (lastPart(800000, 3.45) + lastPart(400000, 2.85))) <= 0.02)
  assert.strictEqual(res.primaryLabel, '首月合计月供')
  assert.ok(res.summaryText.includes('首月合计月供 ' + res.primaryPayment + ' 元'))
  assert.ok(res.summaryText.includes('逐月递减至末期 ' + res.lastPayment + ' 元'))
  assert.ok(res.copyText.includes('还款方式：等额本金'))
  assert.ok(res.copyText.includes('首月合计月供：' + res.primaryPayment + ' 元'))
  assert.ok(res.copyText.includes('末期还款：' + res.lastPayment + ' 元'))
  b3Tap('comboForm', 'method', 'equalInstallment')
  assert.ok(page.data.comboResult.summaryText.startsWith('合计月供 '))
  const wxml82 = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(wxml82.includes('<text>{{comboResult.primaryLabel}}</text>'))
})

b3('#84 尾款比例写明按贷款本金计算', () => {
  b3LoanType('car')
  b3Tool('balloon')
  page.fillSample()
  assert.strictEqual(page.data.balloonRatioAmountHint, '按贷款本金的 40% 约 80000.00 元')
  const wxml84 = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(wxml84.includes('尾款比例按贷款本金计算'))
})

b3('#76/#104 落地总价与提前还款的口径说明', () => {
  const wxmlNotes = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(wxmlNotes.includes('placeholder="全款方案要买的项目"'))
  assert.ok(wxmlNotes.includes('分期客户被要求多买的保险、装潢包、礼包，或拿到的优惠和全款不一样时填这里'))
  assert.ok(wxmlNotes.includes('车价已是优惠后的成交价时，优惠金额填 0'))
  assert.ok(wxmlNotes.includes('节省利息是剩余期内少付利息的名义合计，未折现'))
})

b3('#86 快速估算的提前还款明细接着原合同已还期数排月份', () => {
  const ymAfter = (ym, n) => {
    const parts = ym.split('-').map(Number)
    const total = parts[0] * 12 + parts[1] - 1 + n
    return Math.floor(total / 12) + '-' + String(total % 12 + 1).padStart(2, '0')
  }
  b3LoanType('home')
  b3Tool('payment')
  page.setScheduleStart({ detail: { value: '2024-01' } })
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Tap('prepayForm', 'reduceMode', 'payment')
  const rows = page.fullSchedule
  assert.strictEqual(rows.length, 324)
  assert.strictEqual(rows[0].label, ymAfter('2024-01', 36))
  assert.strictEqual(rows[rows.length - 1].label, ymAfter('2024-01', 359))
  assert.strictEqual(page.data.activeScheduleDisplay[0].label, '2027-01')
  const pdfModule = require('../utils/pdf')
  const originalPdf = pdfModule.createSchedulePdf
  let exported
  pdfModule.createSchedulePdf = function (options) {
    exported = options
    return originalPdf(options)
  }
  page.exportSchedulePdf()
  pdfModule.createSchedulePdf = originalPdf
  assert.strictEqual(exported.startMonth, '2027-01')
  page.setScheduleStart({ detail: { value: '' } })
  assert.strictEqual(page.fullSchedule[0].label, '37')
  const wxml86 = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  assert.ok(wxml86.includes('首期年月请选提前还款后的下一个还款月'))
  assert.ok(wxml86.includes('首期年月请选原贷款第 1 期'))
})

b3('#98 落地总价界面写的是元，计算也只按元，不受残留 unit 影响', () => {
  b3LoanType('car')
  b3Tool('carCost')
  page.fillSample()
  // 闭式：全款总支出 = 车价 − 优惠 + 税费 + 保险 + 上牌 + 必选装。
  assert.strictEqual(page.data.carCostResult.cashTotal, (200000 - 5000 + 10000 + 6000 + 1000 + 3000).toFixed(2))
  page.data.carCostForm = Object.assign({}, page.data.carCostForm, { unit: 'wan' })
  page.recalculate()
  assert.strictEqual(page.data.carCostResult.cashTotal, '215000.00')
})

b3('#85 房贷首付快捷档位含 15%/25%，车贷保持原档位', () => {
  b3LoanType('home')
  assert.deepStrictEqual(page.data.downRatioOptions, ['15', '20', '25', '30'])
  b3LoanType('car')
  assert.deepStrictEqual(page.data.downRatioOptions, ['20', '30', '40', '50'])
})

// ---- B4 PDF 导出与本机历史（全部走真实 handler） ----
const b4Failures = []
function b4(name, fn) {
  try {
    fn()
  } catch (error) {
    b4Failures.push(name + '：' + error.message)
  }
}
const historyModule = require('../utils/history')
const pdfModuleB4 = require('../utils/pdf')
const historyKey = 'yunxin-loan-history-v1'
function captureSchedulePdf() {
  const original = pdfModuleB4.createSchedulePdf
  let exported
  pdfModuleB4.createSchedulePdf = function (options) {
    exported = options
    return original(options)
  }
  try {
    page.exportSchedulePdf()
  } finally {
    pdfModuleB4.createSchedulePdf = original
  }
  return exported
}
function captureQuotePdf() {
  const original = pdfModuleB4.createQuoteReportPdf
  let exported
  pdfModuleB4.createQuoteReportPdf = function (report) {
    exported = report
    return original(report)
  }
  try {
    page.exportQuoteReport()
  } finally {
    pdfModuleB4.createQuoteReportPdf = original
  }
  return exported
}
function readyQuote(overrides) {
  page.startNewQuote()
  page.data.quoteForm = quoteFixture(overrides)
  page.data.quoteStep = 3
  page.nextQuoteStep()
  return page.data.quoteResult
}
const b4Wxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
page.data.screenMode = 'tools'
page.data.scheduleStartYm = ''

b4('#12/#88 明细 PDF 工具名取页面上的工具名', () => {
  b3LoanType('home')
  b3Tool('budget')
  page.fillSample()
  assert.strictEqual(captureSchedulePdf().toolLabel, '反推本金')
  b3Tool('lpr')
  page.fillSample()
  assert.strictEqual(captureSchedulePdf().toolLabel, 'LPR情景')
})

b4('#54 未设首期年月时 PDF 首期不写期序号', () => {
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  page.setScheduleStart({ detail: { value: '' } })
  const exported = captureSchedulePdf()
  assert.ok(!exported.startMonth)
  page.setScheduleStart({ detail: { value: '2026-11' } })
  assert.strictEqual(captureSchedulePdf().startMonth, '2026-11')
  page.setScheduleStart({ detail: { value: '' } })
})

b4('#57 明细 PDF 带当前工具的测算摘要；报价体检 PDF 带输入参数', () => {
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  const exported = captureSchedulePdf()
  const summary = exported.summary
  assert.ok(summary.includes('贷款本金：200000.00 元'))
  assert.ok(summary.includes('总利息：' + page.data.paymentResult.totalInterest + ' 元'))
  assert.ok(!summary.includes('贷款类型：车贷'))
  const quote = readyQuote({ monthlyPayment: '6750', feeStatus: 'known', upfrontFee: '5000', periodicFee: '50', claimedRate: '0.59', claimedRateMode: 'monthly' })
  assert.strictEqual(quote.valid, true)
  const report = captureQuotePdf()
  ;['贷款本金：200000.00 元', '还款期数：36 期', '还款结构：等额月供', '每期还款：6750.00 元', '前置费用：5000.00 元', '每期附加费用：50.00 元'].forEach((line) => {
    assert.ok(report.inputs.includes(line), line)
    assert.ok(quote.copyText.includes(line), line)
  })
})

b4('#83 费用未核对时 PDF 成本标签标“下限”', () => {
  readyQuote({ feeStatus: 'unknown', upfrontFee: '5000', periodicFee: '' })
  assert.strictEqual(page.data.quoteResult.comparable, false)
  const costs = captureQuotePdf().costs
  const cost = costs.find((item) => item.label.indexOf('已录入成本') === 0)
  assert.strictEqual(cost.label, '已录入成本合计（下限）')
  assert.strictEqual(cost.value, '≥' + page.data.quoteResult.totalFinancingCost + ' 元')
  assert.ok(costs[0].label.includes('下限'))
  assert.ok(costs.some((item) => item.label === '单利年化（月利率×12，下限）'))
  assert.ok(page.data.quoteResult.copyText.includes('已录入成本合计（下限）：≥'))
  readyQuote()
  const confirmed = captureQuotePdf().costs.find((item) => item.label.indexOf('已录入成本') === 0)
  assert.strictEqual(confirmed.label, '已录入成本合计')
  assert.ok(!confirmed.value.startsWith('≥'))
  assert.ok(b4Wxml.includes('<text>{{quoteResult.costLabel}}</text>'))
})

b4('#58 两个导出共用写文件/打开逻辑，空间不足时提示去记录页清理', () => {
  assert.strictEqual(typeof page.writeAndOpenPdf, 'function')
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  writeFileErrMsg = 'writeFile:fail the maximum size of the file storage limit is exceeded'
  page.exportSchedulePdf()
  assert.strictEqual(toastOptions.title, '本机空间不足，可在记录页清理导出PDF')
  readyQuote()
  page.exportQuoteReport()
  assert.strictEqual(toastOptions.title, '本机空间不足，可在记录页清理导出PDF')
  writeFileErrMsg = 'writeFile:fail permission denied'
  page.exportQuoteReport()
  assert.strictEqual(toastOptions.title, '导出失败')
  writeFileErrMsg = ''
  removedFilePaths.length = 0
  openDocumentShouldFail = true
  page.exportQuoteReport()
  assert.ok(/\/loan-quote-\d+\.pdf$/.test(writtenFile.filePath))
  assert.deepStrictEqual(removedFilePaths, [writtenFile.filePath])
  assert.strictEqual(toastOptions.title, '打开PDF失败')
  openDocumentShouldFail = false
})

b4('#55 本机历史读取失败时显示读取失败、不显示空状态、不能清空', () => {
  delete localStorage[historyKey]
  readyQuote()
  page.saveQuoteReport()
  const before = localStorage[historyKey]
  const realGet = wx.getStorageSync
  wx.getStorageSync = function () { throw new Error('busy') }
  try {
    page.openHistory()
    assert.strictEqual(page.data.quoteHistoryReadFailed, true)
    assert.strictEqual(page.data.quoteHistoryRecovery, false)
    page.clearQuoteHistory()
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
    page.data.quoteHistoryId = ''
    page.saveQuoteReport()
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
    page.removeQuoteHistory({ currentTarget: { dataset: { id: 'any' } } })
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
  } finally {
    wx.getStorageSync = realGet
  }
  assert.strictEqual(localStorage[historyKey], before)
  page.openHistory()
  assert.strictEqual(page.data.quoteHistoryReadFailed, false)
  assert.strictEqual(page.data.quoteHistory.length, 1)
  assert.ok(b4Wxml.includes('wx:if="{{quoteHistoryReadFailed}}"'))
  assert.ok(b4Wxml.includes('本机历史暂时无法读取，请稍后重试'))
  assert.ok(b4Wxml.includes('<view class="history-empty" wx:if="{{quoteHistory.length === 0 && !quoteHistoryRecovery && !quoteHistoryReadFailed}}">'))
})

b4('#56 复利年化超过 10000% 的报价不算有效结果，不会出现“已保存但历史显示未记录”', () => {
  delete localStorage[historyKey]
  const tooHigh = readyQuote({ principal: '20' })
  assert.strictEqual(tooHigh.valid, false)
  page.data.quoteResult = page.buildQuoteResult()
  page.saveQuoteReport()
  assert.strictEqual(localStorage[historyKey], undefined)
  // 独立闭式：年金反推月利率 → (1+r)^12−1。
  const r = annuityMonthlyRate(10000, 4400, 12)
  const expected = ((Math.pow(1 + r, 12) - 1) * 100).toFixed(2) + '%'
  const high = readyQuote({ principal: '10000', months: '12', monthlyPayment: '4400' })
  assert.strictEqual(high.valid, true)
  assert.strictEqual(high.annualEffectiveRate, expected)
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory[0].annualEffectiveRate, expected)
})

b4('#87 本机已满 30 份时保存新报告先确认会删除最早一份', () => {
  delete localStorage[historyKey]
  const start = Date.UTC(2026, 0, 1)
  for (let i = 0; i < historyModule.MAX_ITEMS; i += 1) {
    historyModule.save({ id: 'full-' + i, createdAt: start + i * 1000, loanType: 'car', tool: 'quote', title: '买车报价体检', summary: '第' + i + '份', form: {}, amounts: {} })
  }
  readyQuote()
  modalConfirm = false
  lastModalOptions = undefined
  page.saveQuoteReport()
  assert.ok(lastModalOptions && lastModalOptions.content.includes('30') && lastModalOptions.content.includes('最早'))
  assert.strictEqual(historyModule.load().length, 30)
  assert.ok(historyModule.load().some((item) => item.id === 'full-0'))
  modalConfirm = true
  page.saveQuoteReport()
  const after = historyModule.load()
  assert.strictEqual(after.length, 30)
  assert.ok(!after.some((item) => item.id === 'full-0'))
  assert.strictEqual(after[0].id, page.data.quoteHistoryId)
  assert.strictEqual(toastOptions.title, '已保存到本机')
  // 覆盖同一份报告不会挤掉别的记录，也不用再确认。
  lastModalOptions = undefined
  page.saveQuoteReport()
  assert.strictEqual(lastModalOptions, undefined)
  assert.ok(historyModule.load().some((item) => item.id === 'full-1'))
  assert.ok(b4Wxml.includes('最多保存 30 份'))
  delete localStorage[historyKey]
})

assert.deepStrictEqual(b4Failures, [])

// ---- B5 界面 WXML/WXSS 与 app.json ----
const b5Failures = []
function b5(name, fn) {
  try {
    fn()
  } catch (error) {
    b5Failures.push(name + '：' + error.message)
  }
}
const b5Read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
const b5Wxml = b5Read('pages/index/index.wxml')
const b5Wxss = b5Read('pages/index/index.wxss')
// 极简 WXSS 解析：按出现顺序返回 { selectors, decls }，跳过 @keyframes。
function b5Rules(css) {
  const rules = []
  css.replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')
    .replace(/([^{}]+)\{([^}]*)\}/g, (all, sel, body) => {
      const decls = {}
      body.split(';').forEach((d) => {
        const i = d.indexOf(':')
        if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim()
      })
      rules.push({ selectors: sel.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls })
      return ''
    })
  return rules
}
const b5CssRules = b5Rules(b5Wxss)
// 选择器文本完全相同的规则里最后生效的值（!important 优先）。
function b5Decl(selector, prop) {
  let value
  let important = false
  b5CssRules.forEach((rule) => {
    if (!rule.selectors.includes(selector) || !(prop in rule.decls)) return
    const v = rule.decls[prop]
    const imp = /!important/.test(v)
    if (important && !imp) return
    value = v
    important = imp
  })
  return value
}
const b5Rpx = (value) => Number(String(value || '').replace(/!important/, '').trim().replace(/rpx$/, ''))
const b5StandaloneCount = (selector) => b5CssRules.filter((rule) => rule.selectors.length === 1 && rule.selectors[0] === selector).length
// 取 class 恰好以 name 开头的 view 块（按 view 标签配对）。
function b5Blocks(source, openTag) {
  const blocks = []
  let from = 0
  for (;;) {
    const start = source.indexOf(openTag, from)
    if (start < 0) break
    let depth = 0
    const re = /<view\b|<\/view>/g
    re.lastIndex = start
    let m
    while ((m = re.exec(source))) {
      depth += m[0] === '</view>' ? -1 : 1
      if (depth === 0) break
    }
    blocks.push(source.slice(start, re.lastIndex))
    from = re.lastIndex
  }
  return blocks
}

b5('#13 明细表能横向滚动，金额字号不小于 22rpx、不省略', () => {
  // R1：列宽按各列内容计算、各行对齐（表格布局），不再四列强制等宽被最宽的余额列撑开；放不下时表格自动加宽可横向滑动。
  assert.strictEqual(b5Decl('.table-inner', 'display'), 'table')
  assert.strictEqual(b5Decl('.table-inner', 'width'), '100%')
  assert.strictEqual(b5Decl('.table-head', 'display'), 'table-row')
  assert.strictEqual(b5Decl('.table-row', 'display'), 'table-row')
  assert.strictEqual(b5Decl('.table-cell', 'display'), 'table-cell')
  assert.ok(!b5CssRules.some((rule) => rule.selectors.some((s) => s.startsWith('.table-')) && 'grid-template-columns' in rule.decls))
  assert.notStrictEqual(b5Decl('.table-scroll', 'overflow'), 'hidden')
  b5CssRules.filter((rule) => rule.selectors.some((s) => s.includes('.table-cell'))).forEach((rule) => {
    if ('font-size' in rule.decls) assert.ok(b5Rpx(rule.decls['font-size']) >= 22, rule.selectors.join(',') + ' ' + rule.decls['font-size'])
    assert.notStrictEqual(rule.decls['text-overflow'], 'ellipsis', rule.selectors.join(','))
  })
  assert.ok(b5Wxml.includes('<scroll-view class="table-scroll" scroll-x>'))
})

b5('#14 头部按胶囊位置留白，并继续预留安全区', () => {
  const realRect = wx.getMenuButtonBoundingClientRect
  try {
    delete wx.getMenuButtonBoundingClientRect
    page.onLoad()
    assert.strictEqual(page.data.headerStyle, '')
    wx.getMenuButtonBoundingClientRect = () => ({ top: 48, bottom: 80, left: 281, right: 368, width: 87, height: 32 })
    page.onLoad()
    assert.strictEqual(page.data.headerStyle, 'padding-top: max(calc(72rpx + env(safe-area-inset-top)), 88px);')
    wx.getMenuButtonBoundingClientRect = () => { throw new Error('not ready') }
    page.onLoad()
    assert.strictEqual(page.data.headerStyle, '')
  } finally {
    if (realRect) wx.getMenuButtonBoundingClientRect = realRect
    else delete wx.getMenuButtonBoundingClientRect
  }
  ;['home-hero', 'quote-hero', 'history-hero', 'hero'].forEach((name) => {
    assert.ok(b5Wxml.includes('<view class="' + name + ' screen-hero" style="{{headerStyle}}">'), name)
  })
  ;['.home-hero', '.quote-hero', '.tools-screen .hero'].forEach((selector) => {
    assert.ok(String(b5Decl(selector, 'padding')).includes('env(safe-area-inset-top)'), selector)
  })
})

b5('#16 期数、首付比例、尾款比例快捷按钮有选中态', () => {
  ;['paymentForm', 'budgetForm', 'balloonForm'].forEach((form) => {
    assert.ok(b5Wxml.includes(`data-form="${form}" data-value="{{item.value}}" bindtap="setMonths" class="{{${form}.months == item.value ? 'active' : ''}}"`), form)
  })
  assert.ok(b5Wxml.includes("class=\"{{paymentForm.downRatio == item ? 'active' : ''}}\""))
  assert.ok(b5Wxml.includes("class=\"{{balloonForm.balloonRatio == item ? 'active' : ''}}\""))
  assert.ok(b5Decl('.quick-row text.active', 'color'))
  assert.ok(b5Decl('.quick-row text.active', 'background'))
})

b5('#42 style v2 按钮默认 184px 宽和左右 auto 外边距被压回设计值', () => {
  ;['.home-history-btn', '.result-copy-btn', '.tools-hero-btn', '.quote-compare-remove'].forEach((selector) => {
    assert.strictEqual(b5Decl(selector, 'width'), 'auto !important', selector)
  })
  ;['.home-history-btn', '.result-copy-btn', '.tools-hero-btn', '.schedule-action'].forEach((selector) => {
    assert.strictEqual(b5Decl(selector, 'margin-left'), '0 !important', selector)
    assert.strictEqual(b5Decl(selector, 'margin-right'), '0 !important', selector)
  })
  ;['.primary-action', '.secondary-action', '.quote-home-action', '.quote-purpose-next', '.quote-text-action'].forEach((selector) => {
    assert.strictEqual(b5Decl(selector, 'width'), '100% !important', selector)
  })
  assert.ok(!b5Wxss.includes('100vw'))
})

b5('#43 结果网格主卡片前面的普通卡片是偶数，不留空格', () => {
  const grids = b5Blocks(b5Wxml, '<view class="result-grid">')
  assert.strictEqual(grids.length, 10)
  grids.forEach((grid, index) => {
    const metrics = grid.match(/<view class="metric[^"]*"[^>]*>/g) || []
    let plain = 0
    let conditional = 0
    metrics.forEach((tag) => {
      if (tag.includes('metric main')) {
        assert.strictEqual(plain % 2, 0, 'grid#' + index + ' 主卡片前普通卡片数 ' + plain)
        assert.strictEqual(conditional, 0, 'grid#' + index + ' 主卡片前有条件显示的卡片')
        plain = 0
        conditional = 0
      } else if (tag.includes('wx:if')) {
        conditional += 1
      } else {
        plain += 1
      }
    })
  })
  const carCost = grids.find((grid) => grid.includes('carCostResult'))
  assert.ok(carCost.indexOf('分期总支出') < carCost.indexOf('全款总支出'))
})

b5('#44 违约金未核对时格子写“未核对”，不和主卡片重复显示省息', () => {
  b3LoanType('home')
  b3Tool('prepay')
  page.fillSample()
  b3Tap('prepayForm', 'mode', 'quick')
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  b3Type('prepayForm', 'penaltyPercent', '')
  assert.strictEqual(page.data.prepayResult.valid, true)
  assert.strictEqual(page.data.prepayResult.penaltyKnown, false)
  assert.strictEqual(page.data.prepayResult.penalty, '未核对')
  b3Type('prepayForm', 'penaltyPercent', '0')
  assert.strictEqual(page.data.prepayResult.penalty, '0.00')
  b3Tap('prepayForm', 'mode', 'exact')
  b3Type('prepayForm', 'penaltyValue', '')
  assert.strictEqual(page.data.prepayResult.valid, true)
  assert.strictEqual(page.data.prepayResult.penalty, '未核对')
  b3Type('prepayForm', 'penaltyValue', '0')
  assert.strictEqual(page.data.prepayResult.penalty, '0.00')
  b3Tap('prepayForm', 'mode', 'quick')
  assert.ok(b5Wxml.includes('<view class="metric" wx:if="{{prepayResult.penaltyKnown}}"><text>预计省利息</text>'))
  assert.ok(b5Wxml.includes('<view class="metric" wx:if="{{prepayResult.penaltyKnown}}"><text>预计省后续利息</text>'))
})

b5('#46 没设首期年月时明细表头写“期数”', () => {
  assert.ok(b5Wxml.includes("<text class=\"table-cell first\">{{scheduleStartYm ? '月份' : '期数'}}</text>"))
})

b5('#47 状态栏：头部滚出后切黑字，回弹底色和头部、内容一致', () => {
  const appJson = JSON.parse(b5Read('app.json'))
  assert.strictEqual(appJson.window.navigationBarTextStyle, 'white')
  assert.strictEqual(appJson.window.backgroundColorTop, '#031132')
  assert.strictEqual(appJson.window.backgroundColorBottom, '#ffffff')
  assert.strictEqual(appJson.window.backgroundColor, '#ffffff')
  const colors = []
  const realSetColor = wx.setNavigationBarColor
  const realRect = wx.getMenuButtonBoundingClientRect
  const realQuery = page.createSelectorQuery
  let heroBottom = 150
  let queries = 0
  wx.setNavigationBarColor = (options) => colors.push(options.frontColor)
  wx.getMenuButtonBoundingClientRect = () => ({ top: 48, bottom: 80 })
  page.createSelectorQuery = () => {
    queries += 1
    const chain = {
      select() { return chain },
      boundingClientRect() { return chain },
      selectViewport() { return chain },
      scrollOffset() { return chain },
      exec(callback) { callback([{ bottom: heroBottom - chain.scrollTop }, { scrollTop: chain.scrollTop }]) },
      scrollTop: lastScrollTop
    }
    return chain
  }
  let lastScrollTop = 0
  const scroll = (scrollTop) => { lastScrollTop = scrollTop; page.onPageScroll({ scrollTop }) }
  try {
    page.onLoad()
    page.data.screenMode = 'tools'
    page.statusBarLimit = null
    scroll(50)
    assert.deepStrictEqual(colors, [])
    scroll(120)
    assert.deepStrictEqual(colors, ['#000000'])
    scroll(130)
    assert.deepStrictEqual(colors, ['#000000'])
    scroll(10)
    assert.deepStrictEqual(colors, ['#000000', '#ffffff'])
    assert.strictEqual(queries, 1)
    scroll(300)
    page.openHome()
    assert.deepStrictEqual(colors, ['#000000', '#ffffff', '#000000', '#ffffff'])
    heroBottom = 400
    scroll(300)
    assert.strictEqual(queries, 2)
    assert.deepStrictEqual(colors, ['#000000', '#ffffff', '#000000', '#ffffff'])
  } finally {
    wx.setNavigationBarColor = realSetColor
    if (realRect) wx.getMenuButtonBoundingClientRect = realRect
    else delete wx.getMenuButtonBoundingClientRect
    page.createSelectorQuery = realQuery
    page.statusBarLimit = null
    page.statusBarDark = false
    page.onLoad()
  }
})

b5('#48 主要点击区域高度提到 72rpx 以上', () => {
  assert.ok(b5Rpx(b5Decl('.schedule-action', 'height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.schedule-pill', 'height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.segmented text', 'min-height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.quick-row text', 'min-height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.sample-btn', 'min-height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.quote-back-home', 'min-height')) >= 72)
  assert.ok(b5Rpx(b5Decl('.history-heading-actions .history-export-clear', 'min-height')) >= 72)
})

b5('#49 并排按钮的间距不只靠 flex gap', () => {
  ;['.quote-inline-choice', '.quote-report-secondary-row', '.history-item-actions', '.home-asset-row', '.tools-hero-actions', '.history-top-actions', '.schedule-meta'].forEach((selector) => {
    assert.strictEqual(b5Decl(selector, 'gap'), undefined, selector)
  })
  assert.strictEqual(b5Decl('.quote-inline-button + .quote-inline-button', 'margin-left'), '12rpx')
  assert.strictEqual(b5Decl('.quote-report-secondary-row .report + .report', 'margin-left'), '12rpx')
  assert.strictEqual(b5Decl('.history-item-actions .history-delete', 'margin-left'), '12rpx !important')
  assert.strictEqual(b5Decl('.home-asset-card + .home-asset-card', 'margin-left'), '18rpx')
  assert.strictEqual(b5Decl('.tools-hero-btn + .tools-hero-btn', 'margin-left'), '10rpx !important')
  assert.strictEqual(b5Decl('.history-top-actions .quote-tools-btn + .quote-tools-btn', 'margin-left'), '10rpx')
  assert.strictEqual(b5Decl('.schedule-meta .schedule-count', 'margin-left'), '8rpx')
  assert.strictEqual(b5Decl('.schedule-meta .schedule-action', 'margin-left'), '8rpx !important')
})

b5('#50 可点的 view/text 带按钮角色，选项带选中状态', () => {
  const tags = b5Wxml.match(/<(?:view|text)\b[^>]*\bbindtap="[^"]*"[^>]*>/g) || []
  assert.ok(tags.length > 70)
  tags.forEach((tag) => {
    assert.ok(tag.includes('aria-role="button"'), tag)
    const active = tag.match(/\{\{([^{}]+?) \? 'active' : ''\}\}/)
    if (active) assert.ok(tag.includes('aria-selected="{{' + active[1] + '}}"'), tag)
  })
  ;(b5Wxml.match(/<button\b[^>]*'is-selected'[^>]*>/g) || []).forEach((tag) => {
    const selected = tag.match(/\{\{([^{}]+?) \? 'is-selected' : ''\}\}/)
    assert.ok(tag.includes('aria-selected="{{' + selected[1] + '}}"'), tag)
  })
})

b5('#71 每个工具结果区标明金额单位：元', () => {
  const actions = b5Wxml.match(/<view class="result-actions"[^>]*>[\s\S]*?<\/view>/g) || []
  assert.strictEqual(actions.length, 10)
  actions.forEach((block) => assert.ok(block.includes('<text class="result-unit-note">金额单位：元</text>'), block))
})

b5('#93 明细区分享按钮写明只转发小程序、不带数据', () => {
  assert.ok(b5Wxml.includes('分享只转发小程序，不带你的测算数据；明细请导出 PDF 后转发。'))
  const share = page.onShareAppMessage({ from: 'button', target: { dataset: {} } })
  assert.strictEqual(share.path, '/pages/index/index')
  assert.strictEqual(share.title, '云鑫真实贷款计算器')
})

b5('#95 删除没人用、被完全覆盖的样式，每组只留一处定义', () => {
  assert.ok(!b5Wxss.includes('.copy-btn'))
  assert.ok(!b5Wxss.includes('::before'))
  ;['.page', '.hero', '.metric text.negative'].forEach((selector) => {
    assert.ok(!b5CssRules.some((rule) => rule.selectors.includes(selector)), selector)
  })
  assert.strictEqual(b5Decl('.tool-grid', 'animation'), undefined)
  ;['.quote-report-actions', '.quote-compare-add', '.purpose-card-title', '.table-inner', '.table-scroll', '.table-cell', '.result-copy-btn::after', '.schedule-action::after'].forEach((selector) => {
    assert.ok(b5StandaloneCount(selector) <= 1, selector)
  })
  assert.strictEqual(b5CssRules.filter((rule) => rule.selectors.includes('.table-head') && 'display' in rule.decls).length, 1)
  assert.strictEqual(b5Decl('.quote-report-actions', 'display'), 'block')
  assert.strictEqual(b5Decl('.metric.main text.negative', 'color'), '#ffd7c2')
})

b5('#99 提前还款提示不写“银行”，统一用结清试算单', () => {
  assert.ok(!b5Wxml.includes('银行'))
  assert.ok(b5Wxml.includes('高利率、长期且本金偿还较少时，逐期四舍五入可能明显影响省息和期数，以最新还款计划和结清试算单为准。'))
})

assert.deepStrictEqual(b5Failures, [])

// ---- B6 配置、资源与测试加固 ----
const b6Failures = []
function b6(name, fn) {
  try {
    fn()
  } catch (error) {
    b6Failures.push(name + '：' + error.message)
  }
}
const b6Read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
// PNG 头：宽高在 IHDR 第 16–23 字节。
function b6Png(file) {
  const buffer = fs.readFileSync(path.join(__dirname, '..', file))
  return { size: buffer.length, width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

b6('#18 logo 压缩后尺寸不变，且所有图片低于 200K', () => {
  const logo = b6Png('assets/logo.png')
  assert.deepStrictEqual([logo.width, logo.height], [256, 256])
  // 原图 77.9K，压缩后约 27.7K；锁 50K，防止被未压缩的原图覆盖回去。
  assert.ok(logo.size < 50 * 1024, String(logo.size))
  fs.readdirSync(path.join(__dirname, '../assets')).filter((file) => file.endsWith('.png')).forEach((file) => {
    assert.ok(b6Png('assets/' + file).size < 200 * 1024, file)
  })
})

b6('#61/#102 公开配置和上传包排除项有测试锁', () => {
  const configText = b6Read('project.config.json')
  const config = JSON.parse(configText)
  assert.strictEqual(config.appid, 'touristappid')
  assert.ok(!/wx[0-9a-f]{16}/i.test(configText))
  assert.strictEqual(config.setting.uploadWithSourceMap, false)
  const ignore = config.packOptions.ignore
  ;[
    ['folder', 'tests'], ['folder', 'docs'], ['folder', '.git'], ['folder', '.cursor'], ['folder', '.claude'],
    ['folder', 'node_modules'], ['file', 'package.json'], ['file', 'project.private.config.json'],
    ['file', 'project.config.json'], ['file', 'README.md'], ['file', 'CLAUDE.md'], ['file', 'AGENTS.md'],
    ['file', 'design-qa.md'], ['file', 'LICENSE'], ['file', 'TRADEMARKS.md'], ['file', '.gitignore'], ['file', '.DS_Store'],
    ['glob', '**/.DS_Store'], ['glob', '**/CLAUDE.local.md']
  ].forEach(([type, value]) => {
    assert.ok(ignore.some((item) => item.type === type && item.value === value), type + ' ' + value)
  })
  // 开发者工具只认这几种类型，写错会被静默忽略。
  ignore.forEach((item) => assert.ok(['folder', 'file', 'suffix', 'prefix', 'regexp', 'glob'].includes(item.type), item.type))
})

b6('#67 聊天分享卡片用 5:4 封面，朋友圈继续用方形 logo', () => {
  const friend = page.onShareAppMessage()
  assert.strictEqual(friend.imageUrl, '/assets/share-cover.png')
  assert.strictEqual(friend.path, '/pages/index/index')
  const cover = b6Png('assets/share-cover.png')
  assert.strictEqual(cover.width * 4, cover.height * 5)
  assert.ok(cover.width >= 500, String(cover.width))
  assert.ok(cover.size < 100 * 1024, String(cover.size))
  const timeline = page.onShareTimeline()
  assert.strictEqual(timeline.imageUrl, '/assets/logo.png')
  assert.strictEqual(timeline.title, friend.title)
  assert.strictEqual(timeline.query, '')
})

b6('#68 小程序名称统一为“云鑫真实贷款计算器”', () => {
  const name = '云鑫真实贷款计算器'
  assert.strictEqual(JSON.parse(b6Read('app.json')).window.navigationBarTitleText, name)
  assert.strictEqual(JSON.parse(b6Read('pages/index/index.json')).navigationBarTitleText, name)
  assert.strictEqual(page.onShareAppMessage().title, name)
  assert.ok(b6Read('README.md').includes(name))
  assert.ok(!b6Read('app.js').includes('appName'))
})

b6('#94 新版本下载好后提示用户重启', () => {
  let appConfig
  const realApp = global.App
  global.App = (config) => { appConfig = config }
  try {
    delete require.cache[require.resolve('../app.js')]
    require('../app.js')
  } finally {
    global.App = realApp
  }
  assert.strictEqual(appConfig.globalData.version, packageMetadata.version)
  let readyHandler
  let applied = 0
  wx.getUpdateManager = () => ({
    onUpdateReady(fn) { readyHandler = fn },
    applyUpdate() { applied += 1 }
  })
  try {
    appConfig.onLaunch()
    modalConfirm = false
    readyHandler()
    assert.ok(lastModalOptions.content.includes('重启'))
    assert.strictEqual(applied, 0)
    modalConfirm = true
    readyHandler()
    assert.strictEqual(applied, 1)
    delete wx.getUpdateManager
    appConfig.onLaunch() // 低版本基础库没有这个 API 时不能报错
  } finally {
    delete wx.getUpdateManager
    modalConfirm = true
  }
})

b6('#89 报价结果页显示最高每期还款', () => {
  const grid = b5Blocks(b5Wxml, '<view class="quote-result-grid">')[0]
  assert.ok(grid.includes('<text>最高每期还款</text>') && grid.includes('{{quoteResult.maxPayment}}'), grid)
  // 等额本金首月最高，前置费用又更高时，“单项最高已录入支出”显示的是费用，看不到每期最高还款。
  page.data.quoteForm = quoteFixture({ structure: 'equalPrincipal', monthlyPayment: '6555.56', feeStatus: 'known', upfrontFee: '8000', periodicFee: '50' })
  const result = page.buildQuoteResult()
  assert.strictEqual(result.valid, true)
  assert.strictEqual(result.maxCashPressure, '8000.00')
  assert.strictEqual(result.maxPayment, '6605.56')
  assert.notStrictEqual(result.maxPayment, result.lastPayment)
})

b6('#90 样式断言限定到具体规则，不再整文件子串匹配', () => {
  assert.strictEqual(b5Decl('.schedule-action.share', 'width'), '76rpx')
  assert.strictEqual(b5Decl('.schedule-action.export', 'width'), '132rpx')
  assert.strictEqual(b5Decl('.schedule-meta .field-picker', 'width'), 'auto')
  assert.strictEqual(b5Decl('.schedule-head', 'flex-wrap'), 'nowrap')
  assert.strictEqual(b5Decl('.schedule-meta', 'flex-wrap'), 'nowrap')
  // 表头和数据行在同一张表格里，列宽天然对齐；首列 106rpx 放得下完整年月。
  assert.strictEqual(b5Decl('.table-cell.first', 'width'), '106rpx')
})

b6('#90 页面可达的引擎错误码按行为显示中文提示', () => {
  page.data.quoteForm = quoteFixture({ principal: '20', monthlyPayment: '6750' })
  assert.strictEqual(page.buildQuoteResult().error, '反推利率异常偏高，请核对本金、还款金额和单位')
  page.data.carCostForm = {
    cashVehiclePrice: '200000', installmentVehiclePrice: '205000', discount: '5000', purchaseTax: '10000',
    insurance: '6000', registrationFee: '1000', requiredOptions: '3000', purposeFunding: '150000',
    totalRepayment: '151000', upfrontFee: '3000', periodicFee: '0', upfrontFeePayment: 'deducted'
  }
  assert.strictEqual(page.buildCarCostResult().error, '从放款中代扣的前置费用未计入合同总还款，请核对合同总还款金额')
  b3ExactPrepay()
  b3Tap('prepayForm', 'settlementMode', 'daily')
  b3Type('prepayForm', 'lastSettledDate', '2026-01-01')
  b3Type('prepayForm', 'prepayDate', '2026-04-01')
  assert.strictEqual(page.data.prepayResult.error, '计息区间超过两个月，请核对最近结息日；有逾期或跳期时请以最新账单为准')
})

b6('#91 首付比例提示精确到金额和单位', () => {
  b3LoanType('car')
  b3Tool('payment')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Tap('paymentForm', 'unit', 'wan')
  b3Type('paymentForm', 'carPrice', '20')
  b3Tap('paymentForm', 'downRatio', '30')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 6.00 万')
  b3Tap('paymentForm', 'unit', 'yuan')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 60000.00 元')
  assert.strictEqual(page.data.paymentResult.loanAmount, '140000.00')
})

b6('#92 历史报告打开后结果与保存时完全一致', () => {
  ;[
    quoteFixture({ feeStatus: 'known', upfrontFee: '5000', periodicFee: '50', claimedRate: '0.59', claimedRateMode: 'monthly', prepayKnown: 'no' }),
    quoteFixture({ feeStatus: 'known', upfrontFee: '', periodicFee: '50' }),
    quoteFixture({ structure: 'balloon', monthlyPayment: '4000', balloonAmount: '60000', feeStatus: 'known', upfrontFee: '3000', periodicFee: '20' }),
    quoteFixture({ purpose: 'home', principal: '1000000', months: '120', structure: 'interestOnly', monthlyPayment: '3000', feeStatus: 'unknown', upfrontFee: '2000' }),
    quoteFixture({ structure: 'equalPrincipal', monthlyPayment: '6555.56', feeStatus: 'known', upfrontFee: '0', periodicFee: '10' })
  ].forEach((form) => {
    delete localStorage['yunxin-loan-history-v1']
    page.startNewQuote()
    page.data.quoteForm = form
    page.data.quoteStep = 3
    page.nextQuoteStep()
    assert.strictEqual(page.data.quoteStep, 4, form.structure)
    const saved = page.data.quoteResult
    page.saveQuoteReport()
    page.openHistory()
    page.restoreQuoteHistory({ currentTarget: { dataset: { id: page.data.quoteHistory[0].id } } })
    assert.strictEqual(page.data.quoteStep, 4)
    assert.deepStrictEqual(page.data.quoteResult.raw, saved.raw)
    assert.strictEqual(page.data.quoteResult.comparable, saved.comparable)
    assert.strictEqual(page.data.quoteResult.copyText, saved.copyText)
  })
  delete localStorage['yunxin-loan-history-v1']
})

b6('#31 报价体检含尾款、先息后本按独立闭式公式核对年化', () => {
  const P = 200000
  const n = 36
  const r = 0.01
  const B = 60000
  const balloonPay = (P - B * Math.pow(1 + r, -n)) * r / (1 - Math.pow(1 + r, -n))
  const effective = (rate) => ((Math.pow(1 + rate, 12) - 1) * 100).toFixed(2) + '%'
  page.data.quoteForm = quoteFixture({ structure: 'balloon', monthlyPayment: balloonPay.toFixed(2), balloonAmount: String(B) })
  let result = page.buildQuoteResult()
  assert.strictEqual(result.annualEffectiveRate, effective(r))
  assert.strictEqual(result.annualSimpleRate, '12.00%')
  assert.strictEqual(result.lastPayment, (Number(balloonPay.toFixed(2)) + B).toFixed(2))
  page.data.quoteForm = quoteFixture({ structure: 'interestOnly', monthlyPayment: String(P * 0.005) })
  result = page.buildQuoteResult()
  assert.strictEqual(result.annualEffectiveRate, effective(0.005))
  assert.strictEqual(result.annualSimpleRate, '6.00%')
  assert.strictEqual(result.lastPayment, '201000.00')
})

b6('#31 算月供先息后本：每月只付息，末期还本', () => {
  b3LoanType('car')
  b3Tool('payment')
  b3Tap('paymentForm', 'inputMode', 'loan')
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Tap('paymentForm', 'rateMode', 'annual')
  b3Tap('paymentForm', 'method', 'interestOnly')
  b3Type('paymentForm', 'principal', '200000')
  b3Type('paymentForm', 'months', '36')
  b3Type('paymentForm', 'annualRate', '12')
  const result = page.data.paymentResult
  assert.strictEqual(result.primaryLabel, '每月利息')
  assert.strictEqual(result.primaryPayment, '2000.00')
  assert.strictEqual(result.lastPayment, '202000.00')
  assert.strictEqual(result.totalInterest, (200000 * 0.01 * 36).toFixed(2))
})

b6('#31 按日估算按天数结息，剩余本金比例违约金按结清前余额计', () => {
  b3ExactPrepay()
  b3Tap('prepayForm', 'settlementMode', 'daily')
  b3Type('prepayForm', 'lastSettledDate', '2026-10-20')
  b3Type('prepayForm', 'prepayDate', '2026-11-04')
  b3Tap('prepayForm', 'penaltyType', 'percentOfBalance')
  b3Type('prepayForm', 'penaltyValue', '1')
  ;[['ACT_365F', 15, 365], ['ACT_360', 15, 360], ['30_360', 14, 360]].forEach(([dayCount, days, basis]) => {
    b3Tap('prepayForm', 'dayCount', dayCount)
    const result = page.data.prepayResult
    assert.strictEqual(result.valid, true, result.error)
    assert.strictEqual(result.accruedInterest, (500000 * 0.031 * days / basis).toFixed(2), dayCount)
    assert.ok(result.scopeText.includes(days + ' 天'), result.scopeText)
    assert.strictEqual(result.penalty, (500000 * 0.01).toFixed(2))
  })
})

b6('#31 落地总价：现金另付的前置费用计入首期现金，代扣不计', () => {
  const form = {
    cashVehiclePrice: '200000', installmentVehiclePrice: '205000', discount: '5000', purchaseTax: '10000',
    insurance: '6000', registrationFee: '1000', requiredOptions: '3000', purposeFunding: '150000',
    totalRepayment: '166000', upfrontFee: '3000', periodicFee: '0', upfrontFeePayment: 'cash'
  }
  const landed = 205000 - 5000 + 10000 + 6000 + 1000 + 3000
  page.data.carCostForm = form
  let result = page.buildCarCostResult()
  assert.strictEqual(result.cashAtPurchase, (landed - 150000 + 3000).toFixed(2))
  assert.strictEqual(result.financingCost, (166000 + 3000 - 150000).toFixed(2))
  page.data.carCostForm = Object.assign({}, form, { upfrontFeePayment: 'deducted' })
  result = page.buildCarCostResult()
  assert.strictEqual(result.cashAtPurchase, (landed - 150000).toFixed(2))
  assert.strictEqual(result.financingCost, (166000 - 150000).toFixed(2))
})

b6('#66/#69 公开文档不引用本机临时截图，并声明品牌不在 MIT 授权内', () => {
  const qa = b6Read('design-qa.md')
  assert.ok(!/\/var\/folders|\/private\/tmp|codex-clipboard/.test(qa))
  // R1：商标声明单独放 TRADEMARKS.md，README 链接过去；LICENSE 保持标准 MIT 原文，便于许可证识别工具判定为 MIT。
  ;['README.md', 'TRADEMARKS.md'].forEach((file) => {
    const text = b6Read(file)
    assert.ok(text.includes('云鑫') && text.includes('logo') && /商标|trademark/i.test(text), file)
  })
  assert.ok(b6Read('README.md').includes('](TRADEMARKS.md)'))
  const license = b6Read('LICENSE')
  assert.ok(license.startsWith('MIT License') && license.trim().endsWith('SOFTWARE.'), 'LICENSE 末尾不得追加其他声明')
  assert.ok(!/trademark|商标|云鑫|logo/i.test(license))
})

// ---- 复查修复批（R1）----
b6('R1 #27 金额按元换算后超过 1 万亿元时提示核对单位，不再给出合计对不上的“有效”结果', () => {
  const base = { months: '360', annualRate: '4.9', rateMode: 'annual', inputMode: 'loan', carPrice: '', downRatio: '', downPayment: '' }
  ;[['interestOnly', '100000000000000', 'yuan'], ['equalPrincipal', '10000000000000000', 'yuan'],
    ['equalPrincipal', '100000001', 'wan']].forEach(([method, principal, unit]) => {
    page.data.paymentForm = Object.assign({}, base, { method, principal, unit })
    const result = page.buildPaymentResult()
    assert.strictEqual(result.valid, false, method + principal)
    assert.ok(result.error.includes('过大') && result.error.includes('单位'), result.error)
    assert.strictEqual(result.errorLevel, 'error')
  })
  // 上限本身仍可计算，且合计与明细一致。
  page.data.paymentForm = Object.assign({}, base, { method: 'equalPrincipal', principal: '100000000', unit: 'wan' })
  const edge = page.buildPaymentResult()
  assert.strictEqual(edge.valid, true, edge.error)
  // 万元口径的组合贷本金（可选字段）同样按换算后的元判断上限。
  page.data.comboForm = { commercialPrincipal: '100000001', commercialRate: '3.45', fundPrincipal: '', fundRate: '2.85',
    years: '30', rateMode: 'annual', method: 'equalInstallment', unit: 'wan' }
  assert.ok(page.buildComboResult().error.includes('过大'), page.buildComboResult().error)
  // 月供预算不超限，但反推出的可贷本金超过上限，同样提示核对单位。
  page.data.budgetForm = { monthlyBudget: '10000000000', months: '600', annualRate: '0', rateMode: 'annual', method: 'equalPrincipal' }
  const budgetResult = page.buildBudgetResult()
  assert.strictEqual(budgetResult.valid, false)
  assert.ok(budgetResult.error.includes('过大') && budgetResult.error.includes('单位'), budgetResult.error)
})

b6('R1 #74 等额本金首期非整月时，提示改填第 2 期还款，不只说“小幅偏差”', () => {
  const P = 1000000, n = 360, r = 0.031 / 12
  // 首期按 45 天计息：首月还款 = 每期本金 + 本金 × 年利率 / 360 × 45。
  const first45 = Math.round((P / n + P * 0.031 / 360 * 45) * 100) / 100
  page.data.quoteForm = quoteFixture({ purpose: 'home', principal: String(P), months: String(n), structure: 'equalPrincipal',
    monthlyPayment: String(first45), claimedRate: '3.1', claimedRateMode: 'annual' })
  const result = page.buildQuoteResult()
  assert.strictEqual(result.valid, true)
  const hint = result.checklist.find((item) => item.includes('等额本金'))
  assert.ok(hint && hint.includes('第 2 期') && !hint.includes('小幅偏差'), hint)
  const wxml = b6Read('pages/index/index.wxml')
  const formHint = wxml.split('\n').find((line) => line.includes('quote-form-hint') && line.includes("'equalPrincipal'"))
  assert.ok(formHint && formHint.includes('第 2 期'), formHint)
  // 改填第 2 期还款：第 2 期 = 每期本金 + (本金 − 每期本金) × 月利率，按现有公式反推得 r × (1 − 1/n)，只略偏低。
  const second = Math.round((P / n + (P - P / n) * r) * 100) / 100
  page.data.quoteForm.monthlyPayment = String(second)
  assert.strictEqual(page.buildQuoteResult().annualSimpleRate, ((r * (1 - 1 / n) * 12) * 100).toFixed(2) + '%')
})

const r1Tap = (field, value) => page.setFormValue({ currentTarget: { dataset: { form: 'quoteForm', field, value } } })

b6('R1 #35 提前还款规则“未选”和“不清楚”结论相同，加入对比仍去重', () => {
  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []
  page.startNewQuote()
  page.data.quoteForm = quoteFixture({ prepayKnown: '' })
  page.data.quoteStep = 3
  page.nextQuoteStep()
  const before = page.data.quoteResult
  page.addQuoteComparison()
  page.previousQuoteStep()
  r1Tap('prepayKnown', 'no')
  page.nextQuoteStep()
  assert.deepStrictEqual(page.data.quoteResult.checklist, before.checklist)
  toastOptions = undefined
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 1)
  assert.strictEqual(toastOptions && toastOptions.title, '这份报价已在对比中')
  // 改成“已知”会改变清单，是另一份报价。
  page.previousQuoteStep()
  r1Tap('prepayKnown', 'yes')
  page.nextQuoteStep()
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 2)
  page.data.quoteComparisons = []
})

b6('R1 #41 打开历史报告后点已选中的选项、改了又改回，再保存都不产生重复记录', () => {
  delete localStorage['yunxin-loan-history-v1']
  page.startNewQuote()
  page.data.quoteForm = quoteFixture()
  page.data.quoteStep = 3
  page.nextQuoteStep()
  page.saveQuoteReport()
  page.openHistory()
  page.restoreQuoteHistory({ currentTarget: { dataset: { id: page.data.quoteHistory[0].id } } })
  page.previousQuoteStep()
  page.setQuoteStructure({ currentTarget: { dataset: { structure: 'equalPayment' } } })
  r1Tap('feeStatus', 'none')
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 1)
  page.previousQuoteStep()
  quoteInput('monthlyPayment', '6800')
  quoteInput('monthlyPayment', '6750.00')
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 1)
  // 真改了参数才新建一条。
  page.previousQuoteStep()
  quoteInput('monthlyPayment', '6800')
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 2)
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 2)
})

b6('R1 #85 车贷选了房贷没有的首付档位再切房贷：实际首付不变，且在首付金额框里看得见', () => {
  const tap = (form, field, value) => page.setFormValue({ currentTarget: { dataset: { form, field, value } } })
  const type = (form, field, value) => page.onInput({ currentTarget: { dataset: { form, field } }, detail: { value } })
  page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
  page.switchTool({ currentTarget: { dataset: { tool: 'payment' } } })
  tap('paymentForm', 'inputMode', 'price')
  tap('paymentForm', 'unit', 'yuan')
  type('paymentForm', 'carPrice', '1000000')
  tap('paymentForm', 'downRatio', '50')
  type('paymentForm', 'months', '36')
  type('paymentForm', 'annualRate', '3')
  assert.strictEqual(page.buildPaymentResult().loanAmount, '500000.00')
  page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
  const form = page.data.paymentForm
  assert.ok(form.downRatio === '' || page.data.downRatioOptions.indexOf(form.downRatio) >= 0, form.downRatio)
  assert.strictEqual(amountYuan(form.downPayment, form.unit), 500000)
  assert.strictEqual(page.buildPaymentResult().loanAmount, '500000.00')
  // 新类型里也有的档位（30%）保留选中，不改成金额。
  page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
  tap('paymentForm', 'downRatio', '30')
  page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
  assert.strictEqual(page.data.paymentForm.downRatio, '30')
  assert.strictEqual(page.data.paymentForm.downPayment, '')
  function amountYuan(value, unit) { return Math.round(Number(value) * (unit === 'wan' ? 10000 : 1) * 100) / 100 }
})

b6('R1 切换年化/月利率后实际利率不变：总利息、末期还款与年化口径完全相同，切回原样还原', () => {
  const tap = (form, field, value) => page.setFormValue({ currentTarget: { dataset: { form, field, value } } })
  page.setLoanType({ currentTarget: { dataset: { value: 'home' } } })
  page.switchTool({ currentTarget: { dataset: { tool: 'payment' } } })
  // 等额本金余额是整数，利息常正好落在半分上，换算后的利率哪怕差 1e-15 也会让某期舍入方向翻转（100000/3.1%/120 期第 4 期 251.875）。
  ;[['4.9', 360, 'equalInstallment', '1000000'], ['3.1', 600, 'equalInstallment', '1000000'],
    ['3.1', 120, 'equalPrincipal', '100000'], ['3.45', 12, 'equalPrincipal', '100000']].forEach(([rate, months, method, principal]) => {
    page.data.paymentForm = { principal, months: String(months), annualRate: rate, rateMode: 'annual',
      method, unit: 'yuan', inputMode: 'loan', carPrice: '', downRatio: '', downPayment: '' }
    const before = page.buildPaymentResult()
    tap('paymentForm', 'rateMode', 'monthly')
    const after = page.buildPaymentResult()
    assert.strictEqual(after.totalInterest, before.totalInterest, rate + '/' + months)
    assert.strictEqual(after.schedulePreview.slice(-1)[0].payment, before.schedulePreview.slice(-1)[0].payment)
    tap('paymentForm', 'rateMode', 'annual')
    assert.strictEqual(page.data.paymentForm.annualRate, rate)
  })
  // 直接按月利率填写（0.2875 × 12 在浮点里是 3.4499999999999997）也与年化 3.45 结果一致。
  page.data.paymentForm = Object.assign({}, page.data.paymentForm, { principal: '100000', months: '12', method: 'equalPrincipal', annualRate: '3.45', rateMode: 'annual' })
  const annual = page.buildPaymentResult().totalInterest
  page.data.paymentForm = Object.assign({}, page.data.paymentForm, { annualRate: '0.2875', rateMode: 'monthly' })
  assert.strictEqual(page.buildPaymentResult().totalInterest, annual)
  // 平息工具以月费率为准：年化 3.1 切到月费率后总利息不变。
  page.setLoanType({ currentTarget: { dataset: { value: 'car' } } })
  page.switchTool({ currentTarget: { dataset: { tool: 'flat' } } })
  page.fillSample()
  tap('flatForm', 'rateMode', 'annual')
  page.data.flatForm.monthlyFlatRate = '3.1'
  const flatAnnual = page.buildFlatResult()
  tap('flatForm', 'rateMode', 'monthly')
  const flatMonthly = page.buildFlatResult()
  assert.strictEqual(flatMonthly.valid, true, flatMonthly.error)
  assert.strictEqual(flatMonthly.totalInterest, flatAnnual.totalInterest)
})

b6('R1 首页用途卡片：同用途接着填未完成的报价，换用途先确认再清空', () => {
  const card = (purpose) => page.startQuoteForPurpose({ currentTarget: { dataset: { purpose } } })
  page.startNewQuote()
  card('car')
  page.nextQuoteStep()
  quoteInput('principal', '150000')
  page.nextQuoteStep()
  quoteInput('monthlyPayment', '4800')
  assert.strictEqual(page.data.quoteStep, 3)
  page.openHome()
  lastModalOptions = undefined
  card('car')
  assert.strictEqual(lastModalOptions, undefined)
  assert.strictEqual(page.data.screenMode, 'quote')
  assert.strictEqual(page.data.quoteStep, 3)
  assert.strictEqual(page.data.quoteForm.monthlyPayment, '4800')
  // 换用途：取消就回到原报价，不丢已填内容。
  page.openHome()
  modalConfirm = false
  card('home')
  assert.ok(lastModalOptions && lastModalOptions.content.includes('清空'), lastModalOptions && lastModalOptions.content)
  // 微信 showModal 按钮文字最多 4 个字。
  assert.ok(lastModalOptions.confirmText.length <= 4 && lastModalOptions.cancelText.length <= 4)
  assert.strictEqual(page.data.quoteForm.purpose, 'car')
  assert.strictEqual(page.data.quoteForm.principal, '150000')
  assert.strictEqual(page.data.screenMode, 'quote')
  // 确认后才新建另一用途的报价。
  page.openHome()
  modalConfirm = true
  card('home')
  assert.strictEqual(page.data.quoteForm.purpose, 'home')
  assert.strictEqual(page.data.quoteStep, 1)
  assert.strictEqual(page.data.quoteForm.principal, '')
})

assert.deepStrictEqual(b6Failures, [])

// 落地总价：优惠、保险、必选装可为分期单独填写；留空沿用全款口径（与旧版一致）。
{
  const base = {
    cashVehiclePrice: '200000', installmentVehiclePrice: '205000', discount: '5000', purchaseTax: '10000',
    insurance: '6000', registrationFee: '1000', requiredOptions: '3000', purposeFunding: '150000',
    totalRepayment: '166000', upfrontFee: '0', periodicFee: '0', upfrontFeePayment: 'deducted'
  }
  page.data.carCostForm = Object.assign({}, base)
  let result = page.buildCarCostResult()
  assert.strictEqual(result.valid, true)
  assert.strictEqual(result.installmentTotal, (205000 - 5000 + 10000 + 6000 + 1000 + 3000 - 150000 + 166000).toFixed(2))

  page.data.carCostForm = Object.assign({}, base, {
    installmentDiscount: '2000', installmentInsurance: '8000', installmentRequiredOptions: '6000'
  })
  result = page.buildCarCostResult()
  assert.strictEqual(result.valid, true)
  assert.strictEqual(result.cashTotal, (200000 - 5000 + 10000 + 6000 + 1000 + 3000).toFixed(2))
  const installmentLanded = 205000 - 2000 + 10000 + 8000 + 1000 + 6000
  assert.strictEqual(result.cashAtPurchase, (installmentLanded - 150000).toFixed(2))
  assert.strictEqual(result.installmentTotal, (installmentLanded - 150000 + 166000).toFixed(2))
  assert.ok(result.copyText.includes('分期优惠：2000.00 元'))
  assert.ok(result.copyText.includes('分期保险：8000.00 元'))
  assert.ok(result.copyText.includes('分期必选装/礼包：6000.00 元'))

  page.data.carCostForm = Object.assign({}, base, { installmentInsurance: '-1' })
  assert.strictEqual(page.buildCarCostResult().valid, false)

  const landedWxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
  ;['installmentDiscount', 'installmentInsurance', 'installmentRequiredOptions'].forEach((field) => {
    assert.ok(landedWxml.includes(`data-form="carCostForm" data-field="${field}"`), field)
  })
}

// 1.3.1 回归
{
  const ev = (d, value) => ({ currentTarget: { dataset: d }, detail: { value } })
  // 先息后本只还 1 期：每月利息是利息，不是本息合计
  page.setLoanType(ev({ value: 'car' }))
  page.switchTool(ev({ tool: 'payment' }))
  page.data.paymentForm = Object.assign({}, page.data.paymentForm, { inputMode: 'loan', principal: '100000', unit: 'yuan', months: '1', annualRate: '6', rateMode: 'annual', method: 'interestOnly' })
  const io = page.buildPaymentResult()
  assert.strictEqual(io.primaryPayment, (100000 * 0.06 / 12).toFixed(2))
  assert.ok(io.copyText.includes('每月利息：500.00 元'))
  assert.ok(io.copyText.includes('末期还款：100500.00 元'))

  // 首期年月的含义随提前还款模式变化：切换模式时清空，不能把原贷款首期套到账单模式
  page.setLoanType(ev({ value: 'home' }))
  page.switchTool(ev({ tool: 'prepay' }))
  page.setFormValue(ev({ form: 'prepayForm', field: 'mode', value: 'quick' }))
  page.fillSample()
  page.setScheduleStart(ev({}, '2024-01'))
  assert.strictEqual(page.data.activeScheduleDisplay[0].label, '2027-01')
  page.setFormValue(ev({ form: 'prepayForm', field: 'mode', value: 'exact' }))
  assert.strictEqual(page.data.scheduleStartYm, '')
  assert.strictEqual(page.data.activeScheduleDisplay[0].label, '1')
  page.setScheduleStart(ev({}, '2027-02'))
  assert.strictEqual(page.data.activeScheduleDisplay[0].label, '2027-02')
  page.setFormValue(ev({ form: 'prepayForm', field: 'mode', value: 'quick' }))
  assert.strictEqual(page.data.scheduleStartYm, '')
  page.setFormValue(ev({ form: 'prepayForm', field: 'mode', value: 'exact' }))

  // 0 息按抹零月供：成本按 0 计，报价、历史一致
  localStorage[historyKey] = undefined
  delete localStorage[historyKey]
  const zeroForm = { purpose: 'car', principal: '120000', months: '36', structure: 'equalPayment', monthlyPayment: '3333.33', balloonAmount: '', feeStatus: 'none', upfrontFee: '', periodicFee: '', claimedRate: '', claimedRateMode: 'annual', prepayKnown: '' }
  page.setData({ screenMode: 'quote', quoteStep: 4, quoteSelectedPurpose: 'car', quoteForm: Object.assign({}, zeroForm), quoteHistoryId: '' })
  const zero = page.buildQuoteResult()
  assert.strictEqual(zero.costText, '0.00 元')
  assert.strictEqual(zero.raw.totalFinancingCost, 0)
  page.setData({ quoteResult: zero })
  page.saveQuoteReport()
  assert.strictEqual(historyModule.load().length, 1)
  assert.strictEqual(page.data.quoteHistory[0].totalFinancingCost, '0.00 元')
  const savedId = historyModule.load()[0].id

  // 打开历史后回到第 1 步重选同一用途，参数没变，再保存不新增
  page.restoreQuoteHistory(ev({ id: savedId }))
  page.setData({ quoteStep: 1 })
  page.setQuotePurpose(ev({ purpose: 'car' }))
  page.refreshQuoteResult()
  page.setData({ quoteStep: 4 })
  page.saveQuoteReport()
  assert.strictEqual(historyModule.load().length, 1)

  // 有未完成的报价时打开历史报告，先确认；取消则保留已填内容
  page.setData({ screenMode: 'home', quoteStep: 3, quoteForm: Object.assign({}, zeroForm, { principal: '88888' }), quoteHistoryId: '' })
  modalConfirm = false
  lastModalOptions = null
  page.restoreQuoteHistory(ev({ id: savedId }))
  assert.ok(lastModalOptions && /未完成/.test(lastModalOptions.title + lastModalOptions.content))
  assert.strictEqual(page.data.quoteForm.principal, '88888')
  modalConfirm = true
  page.setData({ quoteStep: 3 })
  page.restoreQuoteHistory(ev({ id: savedId }))
  assert.strictEqual(page.data.quoteForm.principal, '120000')
}

// 1.3.1 复核
{
  const ev = (d, value) => ({ currentTarget: { dataset: d }, detail: { value } })
  // 每期附加费用使合同还款低于本金时，成本仍按全部现金流计算：108000 + 18000 − 120000 = 6000
  page.setData({ screenMode: 'quote', quoteStep: 4, quoteSelectedPurpose: 'car', quoteForm: { purpose: 'car', principal: '120000', months: '36', structure: 'equalPayment', monthlyPayment: '3000', balloonAmount: '', feeStatus: 'known', upfrontFee: '0', periodicFee: '500', claimedRate: '', claimedRateMode: 'annual', prepayKnown: '' } })
  assert.strictEqual(page.buildQuoteResult().costText, (3000 * 36 + 500 * 36 - 120000).toFixed(2) + ' 元')
  // 等额本息只还 1 期：月供取明细里实际要还的金额
  page.setLoanType(ev({ value: 'car' }))
  page.switchTool(ev({ tool: 'payment' }))
  page.data.paymentForm = Object.assign({}, page.data.paymentForm, { inputMode: 'loan', principal: '51000', unit: 'yuan', months: '1', annualRate: '3.07', rateMode: 'annual', method: 'equalInstallment' })
  const one = page.buildPaymentResult()
  assert.strictEqual(one.primaryPayment, one.schedulePreview[0].payment)
  assert.strictEqual(one.primaryPayment, (51000 + Math.round(5100000 * 307 / 120000) / 100).toFixed(2))
}

// 报价体检与折算利率同口径：0 息抹零 + 前置费用 3000，成本都是 3000.00
{
  page.setData({ screenMode: 'quote', quoteStep: 4, quoteSelectedPurpose: 'car', quoteForm: { purpose: 'car', principal: '120000', months: '36', structure: 'equalPayment', monthlyPayment: '3333.33', balloonAmount: '', feeStatus: 'known', upfrontFee: '3000', periodicFee: '0', claimedRate: '', claimedRateMode: 'annual', prepayKnown: '' } })
  assert.strictEqual(page.buildQuoteResult().costText, '3000.00 元')
  const engine = require('../utils/loan').calcActualRate(120000, 3333.33, 36, 0, 3000)
  assert.strictEqual(engine.totalFinancingCost, 3000)
}

console.log('page checks passed')
