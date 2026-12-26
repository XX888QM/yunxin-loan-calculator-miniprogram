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
const unlinkFailPaths = []
const pageScrollCalls = []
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
        if (unlinkFailPaths.includes(options.filePath)) {
          if (options.fail) options.fail()
          return
        }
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
    else if (options.success) options.success()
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
  pageScrollTo(options) {
    pageScrollCalls.push(options)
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
assert.strictEqual(insufficientRate.error, '按填写的还款金额，全部还完还不到贷款本金，请核对本金、还款金额和期数')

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
toastOptions = undefined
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
  assert.ok(page.data.lprResult.summaryText.includes('LPR 为 3.3%（执行利率 3.00%），当期还款'))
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
  assert.strictEqual(page.data.flatResult.error, '请输入平息月费率')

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
  assert.strictEqual(page.data.comboResult.error, '请输入商贷年化')
  b3Type('comboForm', 'commercialRate', '3.45')
  assert.strictEqual(page.data.comboResult.error, '请输入贷款年限')

  b3Tool('lpr')
  emptyForm('lprForm', { principal: '', months: '', initialLpr: '', spreadBps: '', repriceMonth: '', scenarioLpr: '' })
  b3Type('lprForm', 'principal', '100')
  b3Type('lprForm', 'months', '360')
  b3Type('lprForm', 'initialLpr', '3.6')
  assert.strictEqual(page.data.lprResult.error, '请输入合同加点')
  b3Type('lprForm', 'spreadBps', '-30')
  assert.strictEqual(page.data.lprResult.error, '请输入情景起始期数')
  b3Type('lprForm', 'repriceMonth', '13')
  assert.strictEqual(page.data.lprResult.error, '请输入假设调整后 5 年期 LPR')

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
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  b3Tool('payment')
  page.setScheduleStart({ detail: { value: '2024-01' } })
  b3Tool('prepay')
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
    toastOptions = undefined
    page.saveQuoteReport()
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
    toastOptions = undefined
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
    ['folder', 'tests'], ['folder', 'docs'], ['folder', '.git'],
    ['folder', 'node_modules'], ['file', 'package.json'], ['file', 'project.private.config.json'],
    ['file', 'project.config.json'], ['file', 'README.md'],
    ['file', 'design-qa.md'], ['file', 'LICENSE'], ['file', 'TRADEMARKS.md'], ['file', '.gitignore'], ['file', '.DS_Store'],
    ['glob', '**/.DS_Store'], ['suffix', '.md'], ['regexp', '(^|/)\\.[^/]']
  ].forEach(([type, value]) => {
    assert.ok(ignore.some((item) => item.type === type && item.value === value), type + ' ' + value)
  })
  const dotPath = new RegExp(ignore.filter((item) => item.type === 'regexp')[0].value, 'i')
  ;['.git/config', '.tmp/a.json', '.hidden.json', 'pages/index/.DS_Store', 'pages/.tmp/a.json', './.tmp/a.json', '/.tmp/a.json'].forEach((file) => {
    assert.ok(dotPath.test(file), file)
  })
  const packed = ['app.js', 'app.json', 'app.wxss', 'sitemap.json', './app.js', '/app.js']
  const walk = (dir) => fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true }).forEach((entry) => {
    if (entry.isDirectory()) walk(dir + '/' + entry.name)
    else if (/\.(?:js|json|wxml|wxss|png)$/.test(entry.name)) packed.push(dir + '/' + entry.name)
  })
  ;['pages', 'utils', 'assets'].forEach(walk)
  assert.ok(packed.length >= 20, String(packed.length))
  packed.forEach((file) => assert.ok(!dotPath.test(file) && !file.endsWith('.md'), file))
  assert.strictEqual(ignore.filter((item) => item.type === 'regexp').length, 1)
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

b6('#66/#69 许可为仅限非商业使用，并声明品牌不在授权内', () => {
  // R1：商标声明单独放 TRADEMARKS.md，README 链接过去；LICENSE 保持标准 MIT 原文，便于许可证识别工具判定为 MIT。
  ;['README.md', 'TRADEMARKS.md'].forEach((file) => {
    const text = b6Read(file)
    assert.ok(text.includes('云鑫') && text.includes('logo') && /商标|trademark/i.test(text), file)
  })
  assert.ok(b6Read('README.md').includes('](TRADEMARKS.md)'))
  const license = b6Read('LICENSE')
  assert.ok(/^Required Notice: Copyright \(c\) \d{4} /.test(license), 'LICENSE 首行为版权行')
  assert.ok(license.includes('\n# PolyForm Noncommercial License 1.0.0\n') && license.trim().endsWith('requiring one of your licenses.'), 'LICENSE 须为非商业许可原文且末尾不得追加其他声明')
  assert.ok(!/MIT License|Permission is hereby granted/.test(license))
  assert.strictEqual(JSON.parse(b6Read('package.json')).license, 'PolyForm-Noncommercial-1.0.0')
  assert.ok(b6Read('README.md').includes('只限非商业使用') && /noncommercial use only/.test(b6Read('README.md')))
  assert.ok(!/\bMIT\b/.test(b6Read('README.md') + b6Read('TRADEMARKS.md')))
  assert.ok(!/trademark|商标|云鑫|logo/i.test(license))
  ;['README.md', 'docs/开发文档.md'].forEach((file) => {
    assert.ok(!/\/var\/folders|\/private\/tmp/.test(b6Read(file)), file)
  })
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
  assert.ok(result.copyText.includes('分期必选装：6000.00 元'))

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

{
  ;[
    ['openHome', () => page.openHome()],
    ['startNewQuote', () => page.startNewQuote()],
    ['transitionQuoteStep', () => page.transitionQuoteStep(2)],
    ['continueQuote', () => page.continueQuote()],
    ['openHistory', () => page.openHistory()],
    ['openTools', () => page.openTools()]
  ].forEach(([name, step]) => {
    pageScrollCalls.length = 0
    step()
    assert.deepStrictEqual(pageScrollCalls, [{ scrollTop: 0 }], name)
  })
  assert.strictEqual(page.data.screenMode, 'tools')

  const clearPdfToast = (failPaths) => {
    unlinkFailPaths.length = 0
    failPaths.forEach((filePath) => unlinkFailPaths.push(filePath))
    removedFilePaths.length = 0
    toastOptions = undefined
    modalConfirm = true
    page.confirmClearExportedPdfs()
    unlinkFailPaths.length = 0
    return toastOptions.title
  }
  assert.strictEqual(clearPdfToast(['/tmp/loan-quote-111.pdf', '/tmp/loan-schedule-222.pdf']), '已清理 0 份，2 份未清理')
  assert.deepStrictEqual(removedFilePaths, [])
  assert.strictEqual(clearPdfToast(['/tmp/loan-schedule-222.pdf']), '已清理 1 份，1 份未清理')
  assert.deepStrictEqual(removedFilePaths, ['/tmp/loan-quote-111.pdf'])
  assert.strictEqual(clearPdfToast([]), '已清理 2 份导出PDF')
  assert.deepStrictEqual(removedFilePaths, ['/tmp/loan-quote-111.pdf', '/tmp/loan-schedule-222.pdf'])

  delete localStorage[historyKey]
  readyQuote()
  assert.strictEqual(page.data.quoteResult.valid, true)
  const realSetStorage = wx.setStorageSync
  wx.setStorageSync = function () { throw new Error('quota exceeded') }
  try {
    toastOptions = undefined
    page.saveQuoteReport()
    assert.strictEqual(toastOptions.title, '保存失败，请检查本机存储空间')
    assert.strictEqual(localStorage[historyKey], undefined)
    assert.strictEqual(page.data.quoteHistoryId, '')
  } finally {
    wx.setStorageSync = realSetStorage
  }
  page.saveQuoteReport()
  assert.strictEqual(toastOptions.title, '已保存到本机')
  assert.strictEqual(JSON.parse(localStorage[historyKey]).items.length, 1)
  assert.strictEqual(JSON.parse(localStorage[historyKey]).items[0].id, page.data.quoteHistoryId)
  delete localStorage[historyKey]

  const landedBase = {
    cashVehiclePrice: '200000', installmentVehiclePrice: '205000', discount: '5000', purchaseTax: '10000',
    insurance: '6000', registrationFee: '1000', requiredOptions: '3000', purposeFunding: '150000',
    totalRepayment: '166000', upfrontFee: '0', periodicFee: '0', upfrontFeePayment: 'cash'
  }
  const landedError = (patch) => {
    page.data.carCostForm = Object.assign({}, landedBase, patch)
    const result = page.buildCarCostResult()
    return result.valid ? '' : result.error
  }
  assert.strictEqual(landedError({}), '')
  assert.strictEqual(landedError({ discount: '200000.01' }), '优惠金额不能超过车辆价格')
  assert.strictEqual(landedError({ installmentDiscount: '205000.01' }), '优惠金额不能超过车辆价格')
  assert.strictEqual(landedError({ installmentDiscount: '205000', discount: '0', purposeFunding: '10000', totalRepayment: '11000' }), '')
  assert.strictEqual(landedError({ totalRepayment: '149999.99' }), '合同总还款不能低于实际用于购车的贷款金额')
  assert.strictEqual(landedError({ totalRepayment: '149000', periodicFee: '999.99' }), '合同总还款不能低于实际用于购车的贷款金额')
  assert.strictEqual(landedError({ totalRepayment: '149000', periodicFee: '1000' }), '')
}

const r3bFailures = []
function r3b(name, fn) {
  try {
    fn()
  } catch (error) {
    r3bFailures.push(name + '：' + error.message)
  }
}
const r3bEv = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } })
const r3bPurpose = (purpose) => page.setQuotePurpose(r3bEv({ purpose }))
const r3bWxml = fs.readFileSync(path.join(__dirname, '../pages/index/index.wxml'), 'utf8')
const r3bClipboard = () => {
  let copied
  const original = wx.setClipboardData
  wx.setClipboardData = (options) => { copied = options.data }
  try {
    page.copyQuoteReport()
  } finally {
    wx.setClipboardData = original
  }
  return copied
}

r3b('F11 报价体检手填的期数来回切换用途后保留', () => {
  page.startNewQuote()
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '360')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '360')
  page.nextQuoteStep()
  quoteInput('principal', '500000')
  quoteInput('months', '36')
  page.previousQuoteStep()
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '36')
  page.nextQuoteStep()
  page.nextQuoteStep()
  quoteInput('monthlyPayment', '15000')
  r1Tap('feeStatus', 'none')
  page.nextQuoteStep()
  assert.strictEqual(page.data.quoteStep, 4)
  assert.strictEqual(page.data.quoteResult.totalFinancingCost, (15000 * 36 - 500000).toFixed(2))

  page.startNewQuote()
  r3bPurpose('car')
  page.nextQuoteStep()
  quoteInput('months', '36')
  page.previousQuoteStep()
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '36')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')
  page.nextQuoteStep()
  quoteInput('months', '')
  page.previousQuoteStep()
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '360')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')

  delete localStorage[historyKey]
  readyQuote({ purpose: 'home', principal: '500000', months: '36', monthlyPayment: '15000' })
  page.saveQuoteReport()
  page.startNewQuote()
  page.openHistory()
  page.restoreQuoteHistory(r3bEv({ id: page.data.quoteHistory[0].id }))
  assert.strictEqual(page.data.quoteStep, 4)
  page.previousQuoteStep()
  page.previousQuoteStep()
  page.previousQuoteStep()
  assert.strictEqual(page.data.quoteStep, 1)
  r3bPurpose('car')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '36')
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('F11 算月供手填的期数来回切换贷款类型后保留', () => {
  page.data.screenMode = 'tools'
  b3LoanType('car')
  b3LoanType('home')
  b3Tool('payment')
  page.fillSample()
  assert.strictEqual(page.data.paymentForm.months, '360')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '36')
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '360')
  b3Type('paymentForm', 'principal', '50')
  b3Type('paymentForm', 'months', '36')
  const rate = 0.031 / 12
  const closed = (500000 * rate / (1 - Math.pow(1 + rate, -36))).toFixed(2)
  assert.strictEqual(page.data.paymentResult.primaryPayment, closed)
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '36')
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '36')
  assert.strictEqual(page.data.paymentForm.principal, '50')
  assert.strictEqual(page.data.paymentResult.primaryPayment, closed)

  b3LoanType('car')
  page.fillSample()
  page.setMonths(r3bEv({ form: 'paymentForm', value: '36' }))
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '36')
  b3Type('paymentForm', 'months', '240')
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.months, '36')
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.months, '360')
  b3LoanType('car')
  page.fillSample()
})

r3b('F13 报价体检每期还款、尾款、每期费用先归整到分再计算', () => {
  const yuan = (cents) => {
    const text = cents.toString().padStart(3, '0')
    return text.slice(0, -2) + '.' + text.slice(-2)
  }
  let result = readyQuote({ monthlyPayment: '6750.555', feeStatus: 'known', upfrontFee: '0', periodicFee: '33.335' })
  assert.strictEqual(result.valid, true)
  assert.ok(result.inputLines.includes('每期还款：6750.56 元'))
  assert.ok(result.inputLines.includes('每期附加费用：33.34 元'))
  assert.strictEqual(result.totalFinancingCost, yuan((675056n + 3334n) * 36n - 20000000n))
  assert.strictEqual(result.maxPayment, yuan(675056n + 3334n))
  assert.strictEqual(result.lastPayment, yuan(675056n + 3334n))
  const rounded = readyQuote({ monthlyPayment: '6750.56', feeStatus: 'known', upfrontFee: '0', periodicFee: '33.34' })
  assert.deepStrictEqual(result.raw, rounded.raw)
  assert.strictEqual(result.copyText, rounded.copyText)

  result = readyQuote({ structure: 'balloon', monthlyPayment: '4000.005', balloonAmount: '60000.005' })
  assert.strictEqual(result.valid, true)
  assert.ok(result.inputLines.includes('每期还款：4000.01 元'))
  assert.ok(result.inputLines.includes('末期尾款：60000.01 元'))
  assert.strictEqual(result.lastPayment, yuan(400001n + 6000001n))
  assert.strictEqual(result.totalFinancingCost, yuan(400001n * 36n + 6000001n - 20000000n))
  const balloonRounded = readyQuote({ structure: 'balloon', monthlyPayment: '4000.01', balloonAmount: '60000.01' })
  assert.deepStrictEqual(result.raw, balloonRounded.raw)
  assert.strictEqual(result.copyText, balloonRounded.copyText)
  assert.strictEqual(readyQuote({ structure: 'balloon', monthlyPayment: '100', balloonAmount: '200000.004' }).error, '')
  assert.strictEqual(readyQuote({ structure: 'balloon', monthlyPayment: '100', balloonAmount: '200000.005' }).error, '末期尾款不能超过贷款本金')

  result = readyQuote({ principal: '115170.415', structure: 'interestOnly', monthlyPayment: '500.004' })
  assert.strictEqual(result.valid, true)
  assert.ok(result.inputLines.includes('贷款本金：115170.42 元'))
  assert.ok(result.inputLines.includes('每期利息：500.00 元'))
  assert.strictEqual(result.lastPayment, yuan(50000n + 11517042n))
  assert.strictEqual(result.totalFinancingCost, yuan(50000n * 36n))

  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []
  readyQuote({ monthlyPayment: '6750', feeStatus: 'known', upfrontFee: '3000', periodicFee: '50' })
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 1)
  toastOptions = undefined
  readyQuote({ monthlyPayment: '6750.004', feeStatus: 'known', upfrontFee: '3000.004', periodicFee: '50.004' })
  assert.ok(!page.data.quoteResult.copyText.includes('6750.004'))
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 1)
  assert.strictEqual(toastOptions && toastOptions.title, '这份报价已在对比中')
  readyQuote({ monthlyPayment: '6750.005', feeStatus: 'known', upfrontFee: '3000', periodicFee: '50' })
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 2)
  page.data.quoteComparisons = []

  delete localStorage[historyKey]
  readyQuote({ monthlyPayment: '6750' })
  page.saveQuoteReport()
  page.previousQuoteStep()
  quoteInput('monthlyPayment', '6750.004')
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 1)
  page.previousQuoteStep()
  quoteInput('monthlyPayment', '6750.005')
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 2)
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('F12 复制结果带关键结论，与页面、PDF、历史同一句', () => {
  delete localStorage[historyKey]
  const result = readyQuote({ claimedRate: '0.35', claimedRateMode: 'monthly' })
  const multiple = (Math.round(annuityMonthlyRate(200000, 6750, 36) / 0.0035 * 100) / 100).toFixed(2)
  assert.strictEqual(multiple, '3.12')
  assert.ok(result.summaryText.endsWith('约为宣传口径的 ' + multiple + ' 倍'))
  let lines = r3bClipboard().split('\n')
  assert.strictEqual(lines[0], '买车贷款报价体检')
  assert.strictEqual(lines[1], '关键结论：' + result.summaryText)
  assert.strictEqual(lines.filter((line) => line.includes('倍')).length, 1)
  assert.strictEqual(captureQuotePdf().conclusion, result.summaryText)
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory[0].summaryText, result.summaryText)
  delete localStorage[historyKey]

  const unknown = readyQuote({ feeStatus: 'unknown', claimedRate: '0.35', claimedRateMode: 'monthly' })
  lines = r3bClipboard().split('\n')
  assert.strictEqual(lines[1], '关键结论：' + unknown.summaryText)
  assert.ok(!lines[1].includes('倍'))
  page.startNewQuote()
})

r3b('F33 费用未核对时成本数字在结果页、历史列表、复制文本、PDF 都带“≥”', () => {
  delete localStorage[historyKey]
  const expected = '≥' + (6750 * 36 - 200000).toFixed(2)
  const unknown = readyQuote({ feeStatus: 'unknown' })
  assert.strictEqual(unknown.comparable, false)
  assert.strictEqual(unknown.costValue, expected)
  assert.strictEqual(unknown.costText, expected + ' 元')
  const wxmlLines = r3bWxml.split('\n').map((line) => line.trim())
  const labelAt = wxmlLines.indexOf('<text>{{quoteResult.costLabel}}</text>')
  assert.ok(labelAt > 0)
  assert.strictEqual(wxmlLines[labelAt + 1], '<text>{{quoteResult.costValue}}</text>')
  assert.ok(r3bClipboard().split('\n').includes('已录入成本合计（下限）：' + expected + ' 元'))
  const pdfCost = captureQuotePdf().costs.find((item) => item.label === '已录入成本合计（下限）')
  assert.strictEqual(pdfCost.value, expected + ' 元')
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory[0].costLabel, '已录入成本下限')
  assert.strictEqual(page.data.quoteHistory[0].totalFinancingCost, expected + ' 元')
  assert.strictEqual(page.data.quoteHistory[0].annualEffectiveRate, unknown.annualEffectiveRate)

  const confirmed = readyQuote()
  assert.strictEqual(confirmed.costValue, expected.slice(1))
  assert.strictEqual(confirmed.costText, expected.slice(1) + ' 元')
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory[0].costLabel, '已录入成本')
  assert.strictEqual(page.data.quoteHistory[0].totalFinancingCost, expected.slice(1) + ' 元')
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('F14 本机存储暂时读不到时打开报告提示稍后重试，不说记录不存在', () => {
  delete localStorage[historyKey]
  readyQuote()
  page.saveQuoteReport()
  page.openHistory()
  const id = page.data.quoteHistory[0].id
  const realGetStorage = wx.getStorageSync
  wx.getStorageSync = function () { throw new Error('storage unavailable') }
  try {
    toastOptions = undefined
    page.restoreQuoteHistory(r3bEv({ id }))
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
    assert.strictEqual(page.data.screenMode, 'history')
  } finally {
    wx.getStorageSync = realGetStorage
  }
  toastOptions = undefined
  page.restoreQuoteHistory(r3bEv({ id: 'missing' }))
  assert.strictEqual(toastOptions.title, '记录不存在或已损坏')
  assert.strictEqual(page.data.screenMode, 'history')
  page.restoreQuoteHistory(r3bEv({ id }))
  assert.strictEqual(page.data.screenMode, 'quote')
  assert.strictEqual(page.data.quoteStep, 4)
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('F15 打开历史报告一次 setData 直接到结果页', () => {
  const restoreCalls = (id) => {
    const realSetData = page.setData
    const calls = []
    page.setData = function (patch, callback) {
      calls.push(Object.assign({}, patch))
      return realSetData.call(this, patch, callback)
    }
    pageScrollCalls.length = 0
    try {
      page.restoreQuoteHistory(r3bEv({ id }))
    } finally {
      page.setData = realSetData
    }
    return calls
  }
  delete localStorage[historyKey]
  const saved = readyQuote({ feeStatus: 'known', upfrontFee: '3000', periodicFee: '50', claimedRate: '0.35', claimedRateMode: 'monthly' })
  page.saveQuoteReport()
  page.startNewQuote()
  page.openHistory()
  const id = page.data.quoteHistory[0].id
  let calls = restoreCalls(id)
  assert.strictEqual(calls.length, 1)
  assert.strictEqual(calls[0].screenMode, 'quote')
  assert.strictEqual(calls[0].quoteStep, 4)
  assert.strictEqual(calls[0].quoteResult.valid, true)
  assert.deepStrictEqual(calls[0].quoteResult.raw, saved.raw)
  assert.strictEqual(calls[0].quoteResult.copyText, saved.copyText)
  assert.strictEqual(calls[0].quoteError, '')
  assert.strictEqual(calls[0].quoteErrorStep, 0)
  assert.deepStrictEqual(pageScrollCalls, [{ scrollTop: 0 }])
  assert.strictEqual(page.data.quoteHistoryId, id)
  assert.strictEqual(page.data.quoteForm.upfrontFee, '3000')
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory.length, 1)

  localStorage[historyKey] = JSON.stringify({ schemaVersion: 1, items: [{
    schemaVersion: 1, id: 'qpartial', createdAt: Date.now(), loanType: 'car', tool: 'quote', title: '买车报价体检', summary: '',
    form: { principal: '200000', months: '36', structure: 'equalPayment', feeStatus: 'none' }, amounts: {}
  }] })
  page.startNewQuote()
  page.openHistory()
  calls = restoreCalls('qpartial')
  assert.strictEqual(calls.length, 1)
  assert.strictEqual(calls[0].quoteStep, 3)
  assert.strictEqual(calls[0].quoteResult.valid, false)
  assert.strictEqual(calls[0].quoteError, '请输入每期还款')
  assert.strictEqual(calls[0].quoteErrorStep, 3)
  assert.deepStrictEqual(pageScrollCalls, [{ scrollTop: 0 }])
  assert.strictEqual(page.data.quoteForm.principal, '200000')
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('U1 记录已满时确认框还开着再点保存无效，结束后复位', () => {
  delete localStorage[historyKey]
  const start = Date.UTC(2026, 0, 1)
  for (let i = 0; i < historyModule.MAX_ITEMS; i += 1) {
    historyModule.save({ id: 'u1-' + i, createdAt: start + i * 1000, loanType: 'car', tool: 'quote', title: '买车报价体检', summary: '', form: quoteFixture({ monthlyPayment: String(6000 + i) }), amounts: {} })
  }
  const realShowModal = wx.showModal
  const pending = []
  wx.showModal = (options) => { pending.push(options) }
  const finish = (options, confirm) => {
    options.success({ confirm, cancel: !confirm })
    if (options.complete) options.complete()
  }
  const count = (payment) => historyModule.load().filter((item) => item.form.monthlyPayment === payment).length
  try {
    readyQuote({ monthlyPayment: '7000' })
    page.saveQuoteReport()
    page.saveQuoteReport()
    assert.strictEqual(pending.length, 1)
    finish(pending[0], true)
    assert.strictEqual(toastOptions.title, '已保存到本机')
    assert.strictEqual(historyModule.load().length, historyModule.MAX_ITEMS)
    assert.strictEqual(count('7000'), 1)
    assert.ok(!historyModule.load().some((item) => item.id === 'u1-0'))
    assert.ok(historyModule.load().some((item) => item.id === 'u1-1'))

    readyQuote({ monthlyPayment: '7100' })
    page.saveQuoteReport()
    assert.strictEqual(pending.length, 2)
    page.saveQuoteReport()
    assert.strictEqual(pending.length, 2)
    finish(pending[1], false)
    assert.strictEqual(count('7100'), 0)
    assert.ok(historyModule.load().some((item) => item.id === 'u1-1'))
    page.saveQuoteReport()
    assert.strictEqual(pending.length, 3)
    pending[2].fail({ errMsg: 'showModal:fail' })
    if (pending[2].complete) pending[2].complete()
    page.saveQuoteReport()
    assert.strictEqual(pending.length, 4)
    finish(pending[3], true)
    assert.strictEqual(count('7100'), 1)
    assert.ok(!historyModule.load().some((item) => item.id === 'u1-1'))
    assert.ok(historyModule.load().some((item) => item.id === 'u1-2'))
  } finally {
    wx.showModal = realShowModal
  }
  delete localStorage[historyKey]
  page.startNewQuote()
})

r3b('F35 签约核对清单按文本本身做 wx:key', () => {
  const line = r3bWxml.split('\n').find((item) => item.includes('wx:for="{{quoteResult.checklist}}"'))
  assert.ok(line && line.includes('wx:key="*this"'), line)
  ;[quoteFixture({ feeStatus: 'unknown' }), quoteFixture({ purpose: 'home', principal: '1000000', months: '480', structure: 'interestOnly', monthlyPayment: '3000', feeStatus: 'known', upfrontFee: '0', periodicFee: '0', claimedRate: '3.1', prepayKnown: '' })].forEach((form) => {
    const checklist = readyQuote(form).checklist
    assert.ok(checklist.length > 1)
    assert.strictEqual(new Set(checklist).size, checklist.length)
  })
})

r3b('F34 买房报价体检的页面、复制文本、PDF 用房贷措辞，买车文案不变', () => {
  const carWords = ['车价', 'GPS', '续保押金', '平息换算']
  const homeForm = (feeStatus) => quoteFixture({
    purpose: 'home', principal: '1000000', months: '360', monthlyPayment: '4270.16', feeStatus,
    upfrontFee: feeStatus === 'known' ? '0' : '', periodicFee: feeStatus === 'known' ? '0' : '', claimedRate: '3.1', prepayKnown: ''
  })
  ;['unknown', 'none', 'known'].forEach((feeStatus) => {
    const home = readyQuote(homeForm(feeStatus))
    assert.strictEqual(home.valid, true, feeStatus)
    const report = captureQuotePdf()
    const pdfText = [report.title, report.conclusion].concat(
      report.inputs, report.costs.map((item) => item.label + item.value), report.checks, report.assumptions
    ).join('\n')
    const copied = r3bClipboard()
    carWords.forEach((word) => {
      assert.ok(!home.checklist.join('\n').includes(word), feeStatus + ' 清单 ' + word)
      assert.ok(!copied.includes(word), feeStatus + ' 复制 ' + word)
      assert.ok(!pdfText.includes(word), feeStatus + ' PDF ' + word)
    })
    assert.deepStrictEqual(report.checks, home.checklist)
  })
  assert.ok(readyQuote(homeForm('unknown')).checklist.includes('请问清服务费、担保费、评估费、保险和每期附加费用，分别由谁收、何时收。'))
  assert.ok(readyQuote(homeForm('none')).checklist.includes('你已标记为没有额外费用；签约前仍应确认服务费、评估费、保险是否被单列或强制购买。'))
  assert.ok(readyQuote({ feeStatus: 'unknown' }).checklist.includes('请问清服务费、担保费、GPS、保险、续保押金和每期附加费用，分别由谁收、何时收。'))
  assert.ok(readyQuote().checklist.includes('你已标记为没有额外费用；签约前仍应确认服务费、GPS、保险是否被单列或强制购买。'))

  const lines = r3bWxml.split('\n').map((line) => line.trim())
  const lead = lines.find((line) => line.includes('quote-lead') && line.includes('填写合同贷款本金'))
  assert.strictEqual(lead, '<text class="quote-lead">填写合同贷款本金：不是{{quoteForm.purpose == \'home\' ? \'房价\' : \'车价\'}}、首付，也不是扣费后到账金额；代扣或计入本金的服务费在下一步填写。</text>')
  const flatAt = lines.findIndex((line) => line.includes('请到“平息换算”按合同口径核对'))
  assert.strictEqual(lines[flatAt], '<text class="quote-form-hint" wx:else>合同写“平息”或“月费率”时，不要当作月利率比较；请到“平息换算”按合同口径核对。</text>')
  assert.ok(lines[flatAt - 1].startsWith('<text class="quote-form-hint" wx:if="{{quoteForm.purpose == \'home\'}}">'), lines[flatAt - 1])
  assert.ok(!lines[flatAt - 1].includes('平息换算'))
  const quoteScreen = r3bWxml.slice(r3bWxml.indexOf("screenMode == 'quote'"), r3bWxml.indexOf("screenMode == 'history'"))
  assert.strictEqual(quoteScreen.split('平息换算').length - 1, 1)
  assert.strictEqual(quoteScreen.split('车价').length - 1, 1)
  assert.ok(!quoteScreen.includes('GPS') && !quoteScreen.includes('续保押金'))
  page.startNewQuote()
})

r3b('F31 报价对比和历史记录每行带本金、期数、每期还款概要', () => {
  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []
  delete localStorage[historyKey]
  const overview = (payment) => '本金 200000.00 元 · 36 期 · 每期还款 ' + payment + '.00 元'
  ;['6750', '6800', '6900'].forEach((monthlyPayment) => {
    readyQuote({ monthlyPayment })
    page.addQuoteComparison()
    page.saveQuoteReport()
  })
  assert.deepStrictEqual(page.data.quoteComparisons.map((row) => row.overviewText), ['6750', '6800', '6900'].map(overview))
  page.openHistory()
  assert.deepStrictEqual(page.data.quoteHistory.map((row) => row.overviewText), ['6900', '6800', '6750'].map(overview))
  const stored = JSON.parse(localStorage[historyKey]).items[0]
  assert.deepStrictEqual(Object.keys(stored).sort(), ['amounts', 'createdAt', 'form', 'id', 'loanType', 'schemaVersion', 'summary', 'title', 'tool'])
  assert.strictEqual(stored.title, '买车报价体检')
  assert.ok(!JSON.stringify(stored).includes('本金 '))
  page.removeQuoteComparison(r3bEv({ id: page.data.quoteComparisons[0].id }))
  readyQuote({ monthlyPayment: '6900.00' })
  toastOptions = undefined
  page.addQuoteComparison()
  assert.strictEqual(toastOptions && toastOptions.title, '这份报价已在对比中')
  assert.strictEqual(page.data.quoteComparisons.length, 2)

  page.data.quoteComparisons = []
  readyQuote({ structure: 'balloon', monthlyPayment: '4000', balloonAmount: '60000' })
  page.addQuoteComparison()
  readyQuote({ structure: 'equalPrincipal', monthlyPayment: '6555.56' })
  page.addQuoteComparison()
  assert.deepStrictEqual(page.data.quoteComparisons.map((row) => row.overviewText), [
    '本金 200000.00 元 · 36 期 · 每期还款 4000.00 元 · 尾款 60000.00 元',
    '本金 200000.00 元 · 36 期 · 首月还款 6555.56 元'
  ])
  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []

  delete localStorage[historyKey]
  const big = readyQuote({ purpose: 'home', principal: '13912345678', months: '10', structure: 'interestOnly', monthlyPayment: '1380013800' })
  assert.strictEqual(big.valid, true)
  const costCents = 138001380000n * 10n
  assert.strictEqual(big.totalFinancingCost, '13800138000.00')
  assert.strictEqual(BigInt(big.totalFinancingCost.replace('.', '')), costCents)
  page.saveQuoteReport()
  assert.strictEqual(page.data.quoteHistory[0].overviewText, '本金 13912345678.00 元 · 10 期 · 每期利息 1380013800.00 元')
  assert.strictEqual(page.data.quoteHistory[0].summaryText, big.summaryText)
  assert.ok(page.data.quoteHistory[0].summaryText.includes('13800138000.00 元'))
  assert.strictEqual(page.data.quoteHistory[0].totalFinancingCost, '13800138000.00 元')
  assert.strictEqual(page.quoteHistoryRows([{ id: 'h1', loanType: 'car', form: {}, amounts: {} }])[0].overviewText, '')
  assert.strictEqual(page.quoteHistoryRows([{ id: 'h2', loanType: 'car', amounts: {} }])[0].overviewText, '')

  const lines = r3bWxml.split('\n').map((line) => line.trim())
  const purposeAt = lines.findIndex((line) => line.startsWith('<text class="quote-compare-purpose">'))
  assert.strictEqual(lines[purposeAt + 1], '<text class="quote-compare-detail">{{item.overviewText}}</text>')
  const summaryAt = lines.indexOf('<text class="history-item-summary">{{item.summaryText}}</text>')
  assert.strictEqual(lines[summaryAt - 1], '<text class="history-item-summary" wx:if="{{item.overviewText}}">{{item.overviewText}}</text>')
  delete localStorage[historyKey]
  page.startNewQuote()
})

assert.deepStrictEqual(r3bFailures, [])

const c1Failures = []
function c1(name, fn) {
  try {
    fn()
  } catch (error) {
    c1Failures.push(name + '：' + error.message)
  }
}
const c1Copy = () => {
  let copied
  const original = wx.setClipboardData
  wx.setClipboardData = (options) => { copied = options.data }
  try {
    page.copySummary()
  } finally {
    wx.setClipboardData = original
  }
  return copied
}
const c1Cents = (text) => BigInt(String(text).replace('.', ''))
const c1HalfUp = (numerator, denominator) => (2n * numerator + denominator) / (2n * denominator)
const c1Money = (cents) => {
  const text = String(cents).padStart(3, '0')
  return text.slice(0, -2) + '.' + text.slice(-2)
}
const c1Label = (text) => r3bWxml.includes('<text class="label">' + text + '</text>')
const c1RateNote = '，请核对是否漏了小数点，或把金额填到了这一格'
page.data.screenMode = 'tools'
page.data.scheduleStartYm = ''

c1('F9 反推本金只还 1 期时月供取明细第 1 期', () => {
  b3LoanType('home')
  b3Tool('budget')
  page.fillSample()
  b3Type('budgetForm', 'monthlyBudget', '3200')
  b3Type('budgetForm', 'months', '1')
  b3Type('budgetForm', 'annualRate', '24')
  const result = page.data.budgetResult
  assert.strictEqual(result.valid, true)
  const principalCents = 313725n
  const paymentCents = principalCents + c1HalfUp(principalCents * 24n, 1200n)
  assert.strictEqual(paymentCents, 320000n)
  assert.ok(principalCents + 1n + c1HalfUp((principalCents + 1n) * 24n, 1200n) > 320000n)
  assert.strictEqual(result.principal, c1Money(principalCents))
  assert.strictEqual(result.primaryPayment, c1Money(paymentCents))
  assert.strictEqual(page.data.activeScheduleDisplay[0].payment, result.primaryPayment)
  assert.strictEqual(result.totalPayment, result.primaryPayment)
  assert.strictEqual(result.summaryText, '大约可贷 3137.25 元，每月月供 3200.00 元')
  assert.ok(c1Copy().includes('每月月供：3200.00 元'))
})

c1('F9 尾款等于本金时月供取明细第 1 期，只有 1 期时保留理论月供', () => {
  b3LoanType('car')
  b3Tool('balloon')
  page.fillSample()
  b3Tap('balloonForm', 'unit', 'yuan')
  b3Type('balloonForm', 'principal', '1564050')
  b3Type('balloonForm', 'annualRate', '15.24')
  b3Type('balloonForm', 'months', '18')
  b3Type('balloonForm', 'balloonAmount', '1564050')
  const result = page.data.balloonResult
  assert.strictEqual(result.valid, true)
  const interestCents = c1HalfUp(156405000n * 1524n, 120000n)
  assert.strictEqual(result.monthlyPayment, c1Money(interestCents))
  assert.strictEqual(result.monthlyPayment, '19863.44')
  assert.strictEqual(page.data.activeScheduleDisplay[0].payment, result.monthlyPayment)
  assert.strictEqual(c1Cents(result.monthlyPayment) * 17n + c1Cents(result.lastPayment), c1Cents(result.totalPayment))
  assert.strictEqual(result.summaryText, '月供 19863.44 元，末期含尾款 ' + result.lastPayment + ' 元')
  assert.ok(c1Copy().includes('月供：19863.44 元'))

  b3Type('balloonForm', 'principal', '100000')
  b3Type('balloonForm', 'annualRate', '12')
  b3Type('balloonForm', 'months', '1')
  b3Type('balloonForm', 'balloonAmount', '30000')
  assert.strictEqual(page.data.balloonResult.valid, true)
  assert.strictEqual(page.data.balloonResult.monthlyPayment, '71000.00')
  assert.strictEqual(page.data.balloonResult.lastPayment, '101000.00')
})

c1('F10 按日估算还没选日期是灰色提示，选错才报错', () => {
  b3ExactPrepay()
  b3Tap('prepayForm', 'settlementMode', 'daily')
  b3Type('prepayForm', 'lastSettledDate', '')
  b3Type('prepayForm', 'prepayDate', '')
  const hintText = '请选择最近结息日和提前还款日，或改填账单应计利息'
  assert.strictEqual(page.data.prepayResult.valid, false)
  assert.strictEqual(page.data.prepayResult.error, hintText)
  assert.strictEqual(page.data.prepayResult.errorLevel, 'hint')
  b3Type('prepayForm', 'lastSettledDate', '2026-10-20')
  assert.strictEqual(page.data.prepayResult.error, hintText)
  assert.strictEqual(page.data.prepayResult.errorLevel, 'hint')
  b3Type('prepayForm', 'prepayDate', '2026-10-01')
  assert.strictEqual(page.data.prepayResult.error, '提前还款日不能早于最近结息日')
  assert.strictEqual(page.data.prepayResult.errorLevel, 'error')
  b3Type('prepayForm', 'prepayDate', '2026-11-04')
  assert.strictEqual(page.data.prepayResult.valid, true)
  assert.strictEqual(page.data.prepayResult.errorLevel, '')
})

c1('F16 反推本金填 12 位月供预算不再卡住', () => {
  b3LoanType('home')
  b3Tool('budget')
  page.fillSample()
  ;[['360', '399999999999'], ['600', '999999999999']].forEach(([months, budget]) => {
    b3Type('budgetForm', 'months', months)
    const started = Date.now()
    b3Type('budgetForm', 'monthlyBudget', budget)
    assert.ok(Date.now() - started < 1000, months + ' 期 ' + budget + ' 用时 ' + (Date.now() - started) + 'ms')
    assert.strictEqual(page.data.budgetResult.valid, false)
    assert.strictEqual(page.data.budgetResult.error, '反推出的可贷本金过大，请核对月供预算和单位（上限 1 万亿元）')
  })
  b3Type('budgetForm', 'months', '60')
  b3Type('budgetForm', 'annualRate', '0.000001')
  const started = Date.now()
  b3Type('budgetForm', 'monthlyBudget', '20000000')
  assert.ok(Date.now() - started < 1000, '极小利率用时 ' + (Date.now() - started) + 'ms')
  assert.strictEqual(page.data.budgetResult.valid, true)
  const maxPaymentCents = page.fullSchedule.reduce((max, row) => (c1Cents(row.payment) > max ? c1Cents(row.payment) : max), 0n)
  assert.ok(maxPaymentCents <= 2000000000n, '最大一期 ' + maxPaymentCents)
  assert.ok(c1Cents(page.data.budgetResult.principal) <= 2000000000n * 60n)
  assert.ok(c1Cents(page.data.budgetResult.principal) >= 2000000000n * 60n * 9999n / 10000n)
})

c1('F16 反推本金每次重算的整表试算次数有上限，不看用时', () => {
  const engine = require('../utils/loan')
  const source = b5Read('utils/loan.js')
  const entry = 'function calcEqualInstallment(principal, annualRatePercent, months) {'
  assert.strictEqual(source.split(entry).length, 2)
  const counted = { exports: {} }
  let plans = 0
  new Function('module', 'countPlan', source.replace(entry, entry + '\n  countPlan()'))(counted, () => { plans += 1 })
  const planLimit = 1 + 128 + 53 + 53
  const realAffordable = engine.calcAffordableLoan
  engine.calcAffordableLoan = counted.exports.calcAffordableLoan
  try {
    b3LoanType('home')
    b3Tool('budget')
    page.fillSample()
    ;[['360', '3.1', '399999999999'], ['600', '3.1', '999999999999'], ['60', '0.000001', '20000000']].forEach(([months, rate, budget]) => {
      b3Type('budgetForm', 'months', months)
      b3Type('budgetForm', 'annualRate', rate)
      plans = 0
      b3Type('budgetForm', 'monthlyBudget', budget)
      assert.ok(plans >= 1 && plans <= planLimit, months + ' 期 ' + budget + ' 试算 ' + plans + ' 次')
    })
    assert.strictEqual(page.data.budgetResult.valid, true)
  } finally {
    engine.calcAffordableLoan = realAffordable
  }
})

c1('F17 按比例算首付先归整到分，首付 + 贷款本金 = 总价', () => {
  ;[['car', '199999.99', '50', '车价'], ['home', '1000000.1', '15', '房价'], ['car', '199999', '50', '车价']].forEach(([loanType, price, ratio, priceLabel]) => {
    b3LoanType(loanType)
    b3Tool('payment')
    page.fillSample()
    b3Tap('paymentForm', 'unit', 'yuan')
    b3Tap('paymentForm', 'inputMode', 'price')
    b3Type('paymentForm', 'carPrice', price)
    b3Tap('paymentForm', 'downRatio', ratio)
    const priceCents = c1Cents(Number(price).toFixed(2))
    const downCents = c1HalfUp(priceCents * BigInt(ratio), 100n)
    const result = page.data.paymentResult
    assert.strictEqual(result.valid, true, price)
    assert.strictEqual(result.loanAmount, c1Money(priceCents - downCents), price)
    const copied = c1Copy()
    assert.ok(copied.includes(priceLabel + '：' + c1Money(priceCents) + ' 元'), copied)
    assert.ok(copied.includes('首付：' + c1Money(downCents) + ' 元'), copied)
    assert.ok(copied.includes('贷款本金：' + c1Money(priceCents - downCents) + ' 元'), copied)
    assert.strictEqual(page.data.downRatioAmountHint, '按比例约 ' + c1Money(downCents) + ' 元', price)
  })
})

c1('F17 按比例算尾款先归整到分，按元和按万结果一致', () => {
  b3LoanType('car')
  b3Tool('balloon')
  page.fillSample()
  b3Tap('balloonForm', 'unit', 'yuan')
  b3Type('balloonForm', 'principal', '745957.39')
  b3Tap('balloonForm', 'balloonRatio', '50')
  const balloonCents = c1HalfUp(74595739n * 50n, 100n)
  assert.strictEqual(balloonCents, 37297870n)
  const yuanResult = clone(page.data.balloonResult)
  assert.strictEqual(yuanResult.valid, true)
  assert.strictEqual(yuanResult.balloonAmount, c1Money(balloonCents))
  assert.strictEqual(page.data.balloonRatioAmountHint, '按贷款本金的 50% 约 372978.70 元')
  b3Tap('balloonForm', 'unit', 'wan')
  assert.strictEqual(page.data.balloonForm.principal, '74.595739')
  assert.deepStrictEqual(page.data.balloonResult, yuanResult)
  b3Tap('balloonForm', 'unit', 'yuan')
  assert.deepStrictEqual(page.data.balloonResult, yuanResult)
})

c1('F18 落地总价校验顺序与界面从上到下一致', () => {
  b3LoanType('car')
  b3Tool('carCost')
  const fields = ['cashVehiclePrice', 'installmentVehiclePrice', 'discount', 'purchaseTax', 'insurance', 'registrationFee',
    'requiredOptions', 'installmentDiscount', 'installmentInsurance', 'installmentRequiredOptions', 'purposeFunding',
    'totalRepayment', 'upfrontFee', 'periodicFee']
  const order = []
  r3bWxml.replace(/data-form="carCostForm" data-field="([A-Za-z]+)" bindinput/g, (match, field) => { order.push(field); return match })
  assert.deepStrictEqual(order, fields)
  fields.forEach((field) => b3Type('carCostForm', field, ''))
  b3Tap('carCostForm', 'upfrontFeePayment', 'deducted')
  const expectError = (field, value, error, level) => {
    b3Type('carCostForm', field, value)
    assert.strictEqual(page.data.carCostResult.error, error, field + '=' + value)
    assert.strictEqual(page.data.carCostResult.errorLevel, level, field + '=' + value)
  }
  expectError('cashVehiclePrice', '200000', '请输入分期车价', 'hint')
  expectError('installmentVehiclePrice', '205000', '请输入实际用于购车的贷款金额', 'hint')
  expectError('discount', '.', '优惠金额格式不正确', 'error')
  expectError('discount', '5000', '请输入实际用于购车的贷款金额', 'hint')
  expectError('purchaseTax', '-1', '购置相关税费不能小于0', 'error')
  expectError('purchaseTax', '10000', '请输入实际用于购车的贷款金额', 'hint')
  expectError('installmentInsurance', 'abc', '分期保险格式不正确', 'error')
  expectError('requiredOptions', '.', '必选装/礼包格式不正确', 'error')
  expectError('requiredOptions', '3000', '分期保险格式不正确', 'error')
  expectError('installmentInsurance', '', '请输入实际用于购车的贷款金额', 'hint')
  expectError('upfrontFee', '.', '请输入实际用于购车的贷款金额', 'hint')
  expectError('purposeFunding', '150000', '请输入合同总还款', 'hint')
  expectError('totalRepayment', '166000', '前置费用格式不正确', 'error')
  expectError('periodicFee', '.', '前置费用格式不正确', 'error')
  expectError('upfrontFee', '3000', '周期费用合计格式不正确', 'error')
  expectError('periodicFee', '0', '', '')
  assert.strictEqual(page.data.carCostResult.valid, true)
  const cashTotal = 20000000n - 500000n + 1000000n + 300000n
  const installmentTotal = (20500000n - 500000n + 1000000n + 300000n - 15000000n) + 16600000n
  assert.strictEqual(page.data.carCostResult.cashTotal, c1Money(cashTotal))
  assert.strictEqual(page.data.carCostResult.installmentTotal, c1Money(installmentTotal))
  assert.strictEqual(page.data.carCostResult.differenceFromCash, c1Money(installmentTotal - cashTotal))
})

c1('F19 快速估算的违约金额不能超过提前归还本金', () => {
  b3LoanType('home')
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  assert.strictEqual(page.data.prepayForm.unit, 'wan')
  assert.strictEqual(page.data.prepayForm.prepayAmount, '10')
  b3Tap('prepayForm', 'penaltyMode', 'amount')
  b3Type('prepayForm', 'penaltyAmount', '3000')
  assert.strictEqual(page.data.prepayResult.valid, false)
  assert.strictEqual(page.data.prepayResult.error, '违约金额不能超过提前归还本金，请核对金额和单位（当前按万填写）')
  assert.strictEqual(page.data.prepayResult.errorLevel, 'error')
  b3Type('prepayForm', 'penaltyAmount', '10.0001')
  assert.strictEqual(page.data.prepayResult.valid, false)
  b3Type('prepayForm', 'penaltyAmount', '10')
  assert.strictEqual(page.data.prepayResult.valid, true)
  assert.strictEqual(page.data.prepayResult.penalty, '100000.00')
  b3Type('prepayForm', 'penaltyAmount', '0.3')
  const wanResult = clone(page.data.prepayResult)
  assert.strictEqual(wanResult.valid, true)
  assert.strictEqual(wanResult.penalty, '3000.00')
  assert.strictEqual(c1Cents(wanResult.interestSaved) - 300000n, c1Cents(wanResult.netSaved))
  b3Tap('prepayForm', 'unit', 'yuan')
  assert.strictEqual(page.data.prepayForm.penaltyAmount, '3000')
  assert.deepStrictEqual(page.data.prepayResult, wanResult)
  b3Type('prepayForm', 'penaltyAmount', '100000.01')
  assert.strictEqual(page.data.prepayResult.error, '违约金额不能超过提前归还本金，请核对金额和单位（当前按元填写）')
  b3Type('prepayForm', 'penaltyAmount', '')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  b3Tap('prepayForm', 'unit', 'wan')
})

c1('F21 落地总价的价差叫“分期落地价差”', () => {
  b3LoanType('car')
  b3Tool('carCost')
  page.fillSample()
  b3Type('carCostForm', 'installmentVehiclePrice', '200000')
  b3Type('carCostForm', 'discount', '0')
  b3Type('carCostForm', 'installmentDiscount', '')
  b3Type('carCostForm', 'installmentInsurance', '9000')
  b3Type('carCostForm', 'installmentRequiredOptions', '8000')
  assert.strictEqual(page.data.carCostResult.valid, true)
  const landedGap = (900000n + 800000n) - (600000n + 300000n)
  assert.strictEqual(page.data.carCostResult.pricePremium, c1Money(landedGap))
  assert.ok(c1Copy().includes('分期落地价差：8000.00 元'))
  assert.ok(!c1Copy().includes('分期车价差'))
  assert.ok(r3bWxml.includes('<view class="metric"><text>分期落地价差</text><text>{{carCostResult.pricePremium}}</text></view>'))
  assert.ok(!r3bWxml.includes('分期车价差'))
  b3Type('carCostForm', 'installmentInsurance', '')
  b3Type('carCostForm', 'installmentRequiredOptions', '')
})

c1('F22 报错用大白话，叫的名字和界面标签一致', () => {
  b3LoanType('car')
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'monthlyPayment', '675')
  assert.strictEqual(page.data.actualResult.error, '按填写的还款金额，全部还完还不到贷款本金，请核对本金、还款金额和期数')
  b3Type('actualForm', 'monthlyPayment', '0')
  assert.strictEqual(page.data.actualResult.error, '实际月供必须大于0')
  assert.ok(c1Label("{{actualForm.paymentStructure == 'interestOnly' ? '每期利息' : '实际月供'}}"))
  b3Tap('actualForm', 'paymentStructure', 'interestOnly')
  assert.strictEqual(page.data.actualResult.valid, true)
  b3Tap('actualForm', 'paymentStructure', 'balloon')
  b3Type('actualForm', 'balloonAmount', '0')
  assert.strictEqual(page.data.actualResult.error, '每期还款不能全是 0，请核对填写的还款金额')
  b3Type('actualForm', 'balloonAmount', '200000')
  assert.strictEqual(page.data.actualResult.valid, true)
  b3Tap('actualForm', 'paymentStructure', 'equalPayment')
  const quoteZero = page.buildQuoteResult(quoteFixture({ monthlyPayment: '0' }))
  assert.strictEqual(quoteZero.error, '每期还款不能全是 0，请核对填写的还款金额')
  const quoteShort = page.buildQuoteResult(quoteFixture({ monthlyPayment: '675' }))
  assert.strictEqual(quoteShort.error, '按填写的还款金额，全部还完还不到贷款本金，请核对本金、还款金额和期数')

  b3LoanType('home')
  b3Tool('lpr')
  page.fillSample()
  ;['合同当前 5 年期 LPR', '情景起始期数', '假设调整后 5 年期 LPR'].forEach((label) => assert.ok(c1Label(label), label))
  b3Type('lprForm', 'repriceMonth', '361')
  assert.strictEqual(page.data.lprResult.error, '情景起始期数不能大于360')
  b3Type('lprForm', 'repriceMonth', '')
  assert.strictEqual(page.data.lprResult.error, '请输入情景起始期数')
  b3Type('lprForm', 'repriceMonth', '13')
  b3Type('lprForm', 'scenarioLpr', '101')
  assert.strictEqual(page.data.lprResult.error, '假设调整后 5 年期 LPR 不能大于100')
  b3Type('lprForm', 'scenarioLpr', '')
  assert.strictEqual(page.data.lprResult.error, '请输入假设调整后 5 年期 LPR')
  b3Type('lprForm', 'scenarioLpr', '3.3')
  b3Type('lprForm', 'initialLpr', '')
  assert.strictEqual(page.data.lprResult.error, '请输入合同当前 5 年期 LPR')
  b3Type('lprForm', 'initialLpr', '101')
  assert.strictEqual(page.data.lprResult.error, '合同当前 5 年期 LPR 不能大于100')
  b3Type('lprForm', 'initialLpr', 'abc')
  assert.strictEqual(page.data.lprResult.error, '合同当前 5 年期 LPR 格式不正确')
  b3Type('lprForm', 'initialLpr', '3.6')
  ;[['0', '合同加点：0 bp'], ['30', '合同加点：+30 bp'], ['-30', '合同加点：-30 bp']].forEach(([spread, line]) => {
    b3Type('lprForm', 'spreadBps', spread)
    assert.strictEqual(page.data.lprResult.valid, true, spread)
    assert.ok(c1Copy().split('\n').includes(line), spread + ' ' + c1Copy())
  })

  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  assert.ok(c1Label('提前归还本金'))
  b3Type('prepayForm', 'prepayAmount', '')
  assert.strictEqual(page.data.prepayResult.error, '请输入提前归还本金')
  b3Type('prepayForm', 'prepayAmount', '0')
  assert.strictEqual(page.data.prepayResult.error, '提前归还本金必须大于0')

  b3LoanType('car')
  b3Tool('carCost')
  page.fillSample()
  assert.ok(c1Label('实际用于购车'))
  b3Type('carCostForm', 'purposeFunding', '220000.01')
  b3Type('carCostForm', 'totalRepayment', '240000')
  assert.strictEqual(page.data.carCostResult.error, '实际用于购车的贷款金额不能超过分期落地价（车价减优惠，加税费、保险、上牌和必选装）')
  b3Type('carCostForm', 'purposeFunding', '220000')
  assert.strictEqual(page.data.carCostResult.valid, true)
  ;[['installmentVehiclePrice', '200000'], ['discount', '0'], ['purchaseTax', '0'], ['insurance', '0'], ['registrationFee', '0'],
    ['requiredOptions', '0'], ['purposeFunding', '100000'], ['totalRepayment', '100000'], ['upfrontFee', '0'], ['periodicFee', '0']
  ].forEach(([field, value]) => b3Type('carCostForm', field, value))
  assert.strictEqual(page.data.carCostResult.valid, true)
  assert.strictEqual(page.data.carCostResult.differenceFromCash, '0.00')
  assert.strictEqual(page.data.carCostResult.summaryText, '按已录入项目，分期总支出与全款持平')
  b3Type('carCostForm', 'totalRepayment', '100000.01')
  assert.strictEqual(page.data.carCostResult.summaryText, '按已录入项目，分期总支出比全款多 0.01 元')
})

c1('F23 利率类输入有上限，报错点名界面上的格子，不写“万亿元”', () => {
  const expectRateLimit = (form, field, result, label, tooHigh, atLimit) => {
    b3Type(form, field, tooHigh)
    assert.strictEqual(page.data[result].valid, false, label)
    assert.strictEqual(page.data[result].error, label + '不能大于' + atLimit + '%' + c1RateNote, label)
    assert.strictEqual(page.data[result].errorLevel, 'error', label)
    b3Type(form, field, '10000000000000')
    assert.strictEqual(page.data[result].error, label + '不能大于' + atLimit + '%' + c1RateNote, label)
    assert.ok(!page.data[result].error.includes('万亿元'), label)
  }
  b3LoanType('car')
  b3Tool('flat')
  page.fillSample()
  assert.ok(c1Label("{{flatForm.rateMode == 'annual' ? '平息年化费率%' : '平息月费率%'}}"))
  ;['5900', '590', '100.01'].forEach((value) => {
    b3Type('flatForm', 'monthlyFlatRate', value)
    assert.strictEqual(page.data.flatResult.valid, false, value)
    assert.strictEqual(page.data.flatResult.error, '平息月费率不能大于100%' + c1RateNote, value)
    assert.strictEqual(page.data.flatResult.actualAnnualEffectiveRate, '—', value)
  })
  b3Type('flatForm', 'monthlyFlatRate', '60')
  assert.strictEqual(page.data.flatResult.valid, false)
  assert.strictEqual(page.data.flatResult.error, '平息月费率折算后的复利年化超过 10000%' + c1RateNote)
  b3Type('flatForm', 'monthlyFlatRate', '')
  assert.strictEqual(page.data.flatResult.error, '请输入平息月费率')
  b3Type('flatForm', 'monthlyFlatRate', '3')
  assert.strictEqual(page.data.flatResult.valid, true)
  assert.ok(!JSON.stringify(page.data.flatResult).includes('e+'))
  b3Tap('flatForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.flatForm.monthlyFlatRate, '36')
  assert.strictEqual(page.data.flatResult.valid, true)
  expectRateLimit('flatForm', 'monthlyFlatRate', 'flatResult', '平息年化费率', '1200.01', '1200')
  b3Tap('flatForm', 'rateMode', 'monthly')

  b3Tool('payment')
  page.fillSample()
  b3Tap('paymentForm', 'method', 'equalPrincipal')
  expectRateLimit('paymentForm', 'annualRate', 'paymentResult', '年化', '999999999999', '1200')
  b3Type('paymentForm', 'annualRate', '1200')
  assert.strictEqual(page.data.paymentResult.valid, true)
  const firstCents = c1HalfUp(20000000n, 36n) + 20000000n
  assert.strictEqual(page.data.paymentResult.primaryPayment, c1Money(firstCents))
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentForm.annualRate, '100')
  assert.strictEqual(page.data.paymentResult.valid, true)
  assert.strictEqual(page.data.paymentResult.primaryPayment, c1Money(firstCents))
  expectRateLimit('paymentForm', 'annualRate', 'paymentResult', '月利率', '100.01', '100')
  b3Tap('paymentForm', 'rateMode', 'annual')
  b3Tap('paymentForm', 'method', 'equalInstallment')

  b3Tool('balloon')
  page.fillSample()
  expectRateLimit('balloonForm', 'annualRate', 'balloonResult', '年化', '1201', '1200')
  b3Tool('actual')
  page.fillSample()
  assert.ok(c1Label("标注{{actualForm.claimedRateMode == 'monthly' ? '月利率%' : '年利率%'}}"))
  expectRateLimit('actualForm', 'claimedMonthlyRate', 'actualResult', '标注月利率', '100.5', '100')
  b3Tap('actualForm', 'claimedRateMode', 'annual')
  expectRateLimit('actualForm', 'claimedMonthlyRate', 'actualResult', '标注年利率', '1201', '1200')
  b3Tap('actualForm', 'claimedRateMode', 'monthly')

  b3LoanType('home')
  b3Tool('combo')
  page.fillSample()
  assert.ok(c1Label("商贷{{comboForm.rateMode == 'monthly' ? '月利率' : '年化'}}"))
  assert.ok(c1Label("公积金{{comboForm.rateMode == 'monthly' ? '月利率' : '年化'}}"))
  expectRateLimit('comboForm', 'commercialRate', 'comboResult', '商贷年化', '1201', '1200')
  b3Type('comboForm', 'commercialRate', '3.45')
  expectRateLimit('comboForm', 'fundRate', 'comboResult', '公积金年化', '1201', '1200')
  b3Type('comboForm', 'fundRate', '')
  assert.strictEqual(page.data.comboResult.error, '请输入公积金年化')
  b3Tap('comboForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.comboResult.error, '请输入公积金月利率')
  b3Tap('comboForm', 'rateMode', 'annual')
  b3Tool('budget')
  page.fillSample()
  expectRateLimit('budgetForm', 'annualRate', 'budgetResult', '年化', '1201', '1200')
  b3Tool('prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  expectRateLimit('prepayForm', 'annualRate', 'prepayResult', '年化', '1201', '1200')
  b3ExactPrepay()
  expectRateLimit('prepayForm', 'annualRate', 'prepayResult', '年化', '1201', '1200')
  b3Tap('prepayForm', 'mode', 'quick')

  const quoteHigh = page.buildQuoteResult(quoteFixture({ claimedRate: '1201', claimedRateMode: 'annual' }))
  assert.strictEqual(quoteHigh.error, '合同或宣传标注利率不能大于1200%' + c1RateNote)
  const quoteMonthlyHigh = page.buildQuoteResult(quoteFixture({ claimedRate: '10000000000000', claimedRateMode: 'monthly' }))
  assert.strictEqual(quoteMonthlyHigh.error, '合同或宣传标注利率不能大于100%' + c1RateNote)
  assert.strictEqual(page.buildQuoteResult(quoteFixture({ claimedRate: '1200', claimedRateMode: 'annual' })).valid, true)
})

c1('F27 带逗号的输入只认规范千分位，其余按格式不对报错', () => {
  b3LoanType('home')
  b3Tool('payment')
  page.fillSample()
  const monthlyRate = 0.031 / 12
  const expected = (Math.round(1000000 * monthlyRate / (1 - Math.pow(1 + monthlyRate, -360)) * 100) / 100).toFixed(2)
  assert.strictEqual(expected, '4270.16')
  assert.strictEqual(page.data.paymentResult.primaryPayment, expected)
  ;['3,1', ',', '，', '3，1', '3,10', '0,031', '1e1', '0x3', 'Infinity', '3..1', '.'].forEach((value) => {
    b3Type('paymentForm', 'annualRate', value)
    assert.strictEqual(page.data.paymentResult.valid, false, value)
    assert.strictEqual(page.data.paymentResult.error, '年化格式不正确', value)
    assert.strictEqual(page.data.paymentResult.errorLevel, 'error', value)
  })
  b3Type('paymentForm', 'annualRate', '3.1')
  ;['1,5', '1,00', '10,0', '1,0000', ',100', '100,'].forEach((value) => {
    b3Type('paymentForm', 'principal', value)
    assert.strictEqual(page.data.paymentResult.error, '贷款本金格式不正确', value)
  })
  b3Type('paymentForm', 'principal', '1,5')
  b3Tap('paymentForm', 'unit', 'yuan')
  assert.strictEqual(page.data.paymentForm.principal, '1,5')
  assert.strictEqual(page.data.paymentResult.error, '贷款本金格式不正确')
  ;[['1,000,000', '1000000.00'], ['1,000,000.', '1000000.00'], ['1000000', '1000000.00']].forEach(([value, loanAmount]) => {
    b3Type('paymentForm', 'principal', value)
    assert.strictEqual(page.data.paymentResult.valid, true, value)
    assert.strictEqual(page.data.paymentResult.loanAmount, loanAmount, value)
    assert.strictEqual(page.data.paymentResult.primaryPayment, expected, value)
  })
  b3Type('paymentForm', 'principal', '1,234,567.89')
  assert.strictEqual(page.data.paymentResult.loanAmount, '1234567.89')
  ;['1000,000', '1,000,00', '1,000.000,1'].forEach((value) => {
    b3Type('paymentForm', 'principal', value)
    assert.strictEqual(page.data.paymentResult.error, '贷款本金格式不正确', value)
  })
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '3,1')
  b3Tap('paymentForm', 'downRatio', '20')
  assert.strictEqual(page.data.paymentResult.error, '房价格式不正确')
  assert.strictEqual(page.data.downRatioAmountHint, '')
  b3Type('paymentForm', 'carPrice', '1,000,000')
  assert.strictEqual(page.data.paymentResult.loanAmount, '800000.00')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 200000.00 元')
  b3Tap('paymentForm', 'inputMode', 'loan')
  b3Tap('paymentForm', 'unit', 'wan')

  const unknownFees = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: '', periodicFee: '' }))
  assert.strictEqual(unknownFees.valid, true)
  assert.strictEqual(unknownFees.comparable, false)
  const commaFees = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: ',', periodicFee: ',' }))
  assert.strictEqual(commaFees.valid, false)
  assert.strictEqual(commaFees.error, '前置费用格式不正确')
  const commaPeriodic = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: '0', periodicFee: ',' }))
  assert.strictEqual(commaPeriodic.error, '每期费用格式不正确')
  const grouped = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: '1,234.5', periodicFee: '0' }))
  const plain = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: '1234.5', periodicFee: '0' }))
  assert.strictEqual(grouped.valid, true)
  assert.strictEqual(grouped.annualEffectiveRate, plain.annualEffectiveRate)
  assert.strictEqual(grouped.totalFinancingCost, plain.totalFinancingCost)

  b3Tap('paymentForm', 'method', 'equalPrincipal')
  b3Type('paymentForm', 'principal', '100')
  ;['1,125', '1,000', '1,200.5'].forEach((value) => {
    b3Type('paymentForm', 'annualRate', value)
    assert.strictEqual(page.data.paymentResult.valid, false, value)
    assert.strictEqual(page.data.paymentResult.error, '年化格式不正确', value)
  })
  assert.strictEqual(page.buildQuoteResult(quoteFixture({ claimedRate: '1,125' })).error, '合同或宣传标注利率格式不正确')
  b3Type('paymentForm', 'annualRate', '0.00001')
  const tinyRateResult = clone(page.data.paymentResult)
  assert.strictEqual(tinyRateResult.valid, true)
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentForm.annualRate, '0.000000833333')
  assert.strictEqual(page.data.paymentResult.valid, true)
  assert.strictEqual(page.data.paymentResult.primaryPayment, tinyRateResult.primaryPayment)
  assert.strictEqual(page.data.paymentResult.totalInterest, tinyRateResult.totalInterest)
  b3Tap('paymentForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.paymentForm.annualRate, '0.00001')
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Type('paymentForm', 'principal', '0.001')
  b3Tap('paymentForm', 'unit', 'wan')
  assert.strictEqual(page.data.paymentForm.principal, '0.0000001')
  assert.strictEqual(page.data.paymentResult.error, '贷款本金必须大于0')
  b3Tap('paymentForm', 'method', 'equalInstallment')
  page.fillSample()

  b3Tool('lpr')
  page.fillSample()
  b3Type('lprForm', 'spreadBps', '-3,0')
  assert.strictEqual(page.data.lprResult.error, '合同加点格式不正确')
  b3Type('lprForm', 'spreadBps', '+30')
  assert.strictEqual(page.data.lprResult.valid, true)
  b3Type('lprForm', 'spreadBps', '-30')
})

c1('F28 复制文本里的利率写解析后的数，不照抄输入', () => {
  b3LoanType('car')
  b3Tool('payment')
  page.fillSample()
  ;[['3.', '年化：3%'], ['.5', '年化：0.5%'], ['013.140', '年化：13.14%'], ['13.14', '年化：13.14%'], ['0', '年化：0%']].forEach(([value, line]) => {
    b3Type('paymentForm', 'annualRate', value)
    assert.strictEqual(page.data.paymentResult.valid, true, value)
    assert.ok(c1Copy().split('\n').includes(line), value + ' ' + c1Copy())
  })
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.ok(c1Copy().split('\n').includes('月利率：0%'))
  b3Type('paymentForm', 'annualRate', '0.258333333333')
  assert.ok(c1Copy().split('\n').includes('月利率：0.258333333333%'))
  b3Tap('paymentForm', 'rateMode', 'annual')

  b3Tool('flat')
  page.fillSample()
  b3Type('flatForm', 'monthlyFlatRate', '.3')
  assert.ok(c1Copy().split('\n').includes('平息月费率：0.3%'), c1Copy())
  b3Tool('actual')
  page.fillSample()
  b3Type('actualForm', 'claimedMonthlyRate', '.3')
  assert.ok(c1Copy().split('\n').includes('对外月息：0.3%'), c1Copy())
  b3Type('actualForm', 'claimedMonthlyRate', '0.59')
  assert.ok(c1Copy().split('\n').includes('对外月息：0.59%'), c1Copy())

  b3LoanType('home')
  b3Tool('combo')
  page.fillSample()
  b3Type('comboForm', 'commercialRate', '3.450')
  b3Type('comboForm', 'fundPrincipal', '0')
  b3Type('comboForm', 'fundRate', '.')
  assert.strictEqual(page.data.comboResult.valid, true)
  const lines = c1Copy().split('\n')
  assert.ok(lines.includes('商贷：800000.00 元，年化：3.45%'), lines.join('|'))
  assert.ok(lines.includes('公积金：0.00 元'), lines.join('|'))
  b3Type('comboForm', 'fundPrincipal', '40')
  b3Type('comboForm', 'fundRate', '2.85')
  assert.ok(c1Copy().split('\n').includes('公积金：400000.00 元，年化：2.85%'))
  const quoteCopy = page.buildQuoteResult(quoteFixture({ claimedRate: '.5', claimedRateMode: 'monthly' })).copyText
  assert.ok(quoteCopy.split('\n').includes('对外月息：0.5%'), quoteCopy)
})

assert.deepStrictEqual(c1Failures, [])

const c2Failures = []
function c2(name, fn) {
  try {
    fn()
  } catch (error) {
    c2Failures.push(name + '：' + error.message)
  }
}
const c2Pristine = (() => {
  const savedPage = global.Page
  const file = require.resolve('../pages/index/index.js')
  let fresh
  global.Page = (config) => { fresh = config }
  delete require.cache[file]
  require(file)
  global.Page = savedPage
  return clone(fresh.data)
})()
const c2Tools = [
  ['car', 'payment'], ['car', 'actual'], ['car', 'flat'], ['car', 'balloon'], ['car', 'carCost'],
  ['home', 'payment'], ['home', 'combo'], ['home', 'budget'], ['home', 'prepay'], ['home', 'lpr']
]
const c2Open = (loanType, tool) => {
  b3LoanType(loanType)
  b3Tool(tool)
}
const c2Lines = () => c1Copy().split('\n')
const c2PdfTexts = (buffer) => {
  const texts = []
  Buffer.from(new Uint8Array(buffer)).toString('latin1').replace(/BT ([\s\S]*?) ET\n/g, (all, block) => {
    let text = ''
    block.replace(/<([0-9A-F]*)> Tj|\(((?:\\[\s\S]|[^\\)])*)\) Tj/g, (run, hex, literal) => {
      if (hex === undefined) text += literal.replace(/\\([\s\S])/g, '$1')
      else for (let i = 0; i < hex.length; i += 4) text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16))
      return run
    })
    texts.push(text)
    return all
  })
  return texts
}
page.data.screenMode = 'tools'
page.setScheduleStart({ detail: { value: '' } })

c2('U2 一键示例填完后表单字段与初始一致', () => {
  c2Tools.forEach(([loanType, tool]) => {
    c2Open(loanType, tool)
    page.fillSample()
    const formName = tool + 'Form'
    assert.deepStrictEqual(Object.keys(page.data[formName]).sort(), Object.keys(c2Pristine[formName]).sort(), loanType + '/' + tool)
    Object.keys(page.data[formName]).forEach((key) => assert.strictEqual(typeof page.data[formName][key], 'string', formName + '.' + key))
  })
  c2Open('car', 'carCost')
  b3Type('carCostForm', 'installmentInsurance', '8000')
  assert.strictEqual(page.data.carCostResult.installmentTotal, (205000 - 5000 + 10000 + 8000 + 1000 + 3000 - 150000 + 166000).toFixed(2))
  page.fillSample()
  ;['installmentDiscount', 'installmentInsurance', 'installmentRequiredOptions'].forEach((field) => {
    assert.strictEqual(page.data.carCostForm[field], '', field)
  })
  assert.strictEqual(page.data.carCostResult.installmentTotal, (205000 - 5000 + 10000 + 6000 + 1000 + 3000 - 150000 + 166000).toFixed(2))
})

c2('F30 一键示例覆盖已填内容前先确认，空表单直接填', () => {
  const blank = (formName) => {
    page.setData({ [formName]: clone(c2Pristine[formName]) })
    page.recalculate()
  }
  c2Tools.forEach(([loanType, tool]) => {
    const formName = tool + 'Form'
    c2Open(loanType, tool)
    blank(formName)
    Object.keys(c2Pristine[formName]).forEach((key) => {
      if (c2Pristine[formName][key] !== '') page.data[formName][key] = '另一个选项'
    })
    lastModalOptions = undefined
    page.fillSample()
    assert.strictEqual(lastModalOptions, undefined, loanType + '/' + tool + ' 只改了选项不该弹窗')
    blank(formName)
    page.fillSample()
    assert.strictEqual(lastModalOptions, undefined, loanType + '/' + tool + ' 空表单不该弹窗')
    assert.strictEqual(page.data[tool + 'Result'].valid, true, loanType + '/' + tool)
    page.fillSample()
    assert.strictEqual(lastModalOptions, undefined, loanType + '/' + tool + ' 已是示例不该弹窗')
  })

  c2Open('car', 'carCost')
  b3Type('carCostForm', 'cashVehiclePrice', '123400')
  b3Type('carCostForm', 'installmentInsurance', '8000')
  modalConfirm = false
  try {
    page.fillSample()
  } finally {
    modalConfirm = true
  }
  assert.ok(lastModalOptions, '已填内容时要先弹确认')
  assert.strictEqual(lastModalOptions.title, '用示例覆盖已填内容？')
  assert.ok(lastModalOptions.confirmText.length <= 4 && lastModalOptions.cancelText.length <= 4)
  assert.strictEqual(page.data.carCostForm.cashVehiclePrice, '123400')
  assert.strictEqual(page.data.carCostForm.installmentInsurance, '8000')
  lastModalOptions = undefined
  page.fillSample()
  assert.ok(lastModalOptions)
  assert.strictEqual(page.data.carCostForm.cashVehiclePrice, '200000')
  assert.strictEqual(page.data.carCostForm.installmentInsurance, '')

  c2Open('home', 'prepay')
  blank('prepayForm')
  b3Type('prepayForm', 'lastSettledDate', '2026-01-05')
  lastModalOptions = undefined
  modalConfirm = false
  try {
    page.fillSample()
  } finally {
    modalConfirm = true
  }
  assert.ok(lastModalOptions, '只选了日期也算已填')
  assert.strictEqual(page.data.prepayForm.lastSettledDate, '2026-01-05')
  assert.strictEqual(page.data.prepayForm.principal, '')
  page.fillSample()
  assert.strictEqual(page.data.prepayForm.principal, '100')

  c2Open('car', 'payment')
  blank('paymentForm')
  b3Type('paymentForm', 'principal', '88888')
  const savedShowModal = wx.showModal
  wx.showModal = undefined
  try {
    page.fillSample()
  } finally {
    wx.showModal = savedShowModal
  }
  assert.strictEqual(page.data.paymentForm.principal, '200000')
})

c2('F25 首期年月可以清除，回到按期数显示，PDF 也不带月份', () => {
  c2Open('car', 'payment')
  page.fillSample()
  page.setScheduleStart({ detail: { value: '2026-01' } })
  assert.strictEqual(page.data.activeScheduleDisplay[0].label, '2026-01')
  assert.strictEqual(captureSchedulePdf().startMonth, '2026-01')
  assert.strictEqual(typeof page.clearScheduleStart, 'function')
  page.clearScheduleStart({ currentTarget: { dataset: {} }, detail: { x: 10, y: 20 } })
  assert.strictEqual(page.data.scheduleStartYm, '')
  assert.deepStrictEqual(page.data.activeScheduleDisplay.map((row) => row.label), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
  assert.strictEqual(page.fullSchedule[35].label, '36')
  const exported = captureSchedulePdf()
  assert.strictEqual(exported.startMonth, '')
  assert.strictEqual(exported.rows[0].label, '1')
  const texts = c2PdfTexts(writtenFile.data)
  assert.ok(texts.includes('期数') && !texts.includes('月份'))
  assert.ok(!texts.some((text) => /^20\d\d-\d\d$/.test(text)))

  const wxml = b5Read('pages/index/index.wxml')
  const entry = wxml.split('\n').find((line) => line.includes('bindtap="clearScheduleStart"'))
  assert.ok(entry, '明细区要有清除首期年月的入口')
  assert.ok(entry.includes('wx:if="{{scheduleStartYm}}"'), entry)
  assert.ok(entry.includes('aria-role="button"'), entry)
  assert.ok(/class="[^"]*\bschedule-pill\b[^"]*"/.test(entry), entry)
  assert.ok(entry.includes('按期数'), entry)
  assert.strictEqual(b5Decl('.schedule-reset', 'margin-bottom'), '14rpx')
  const schedule = b5Blocks(wxml, '<view class="schedule"')[0]
  assert.ok(schedule.includes(entry.trim()))
  assert.ok(schedule.indexOf('bindtap="clearScheduleStart"') > schedule.indexOf('class="schedule-head"'))
})

c2('F32 导出进行中不重复写文件，成功或失败后都能再导出', () => {
  c2Open('car', 'payment')
  page.fillSample()
  const savedFileSystem = wx.getFileSystemManager
  const savedOpen = wx.openDocument
  const writes = []
  const opens = []
  const removed = []
  wx.getFileSystemManager = () => ({
    writeFile(options) { writes.push(options) },
    unlink(options) { removed.push(options.filePath) }
  })
  wx.openDocument = (options) => { opens.push(options) }
  try {
    page.exportSchedulePdf()
    page.exportSchedulePdf()
    assert.strictEqual(writes.length, 1, '写文件期间再点不该重复写')
    writes[0].success()
    assert.strictEqual(opens.length, 1)
    page.exportSchedulePdf()
    assert.strictEqual(writes.length, 1, '打开预览期间再点不该重复写')
    opens[0].success()
    page.exportSchedulePdf()
    assert.strictEqual(writes.length, 2, '导出成功后可以再导出')
    toastOptions = undefined
    writes[1].fail({ errMsg: 'writeFile:fail' })
    assert.strictEqual(toastOptions.title, '导出失败')
    page.exportSchedulePdf()
    assert.strictEqual(writes.length, 3, '写文件失败后可以再导出')
    writes[2].success()
    toastOptions = undefined
    opens[1].fail()
    assert.strictEqual(toastOptions.title, '打开PDF失败')
    assert.deepStrictEqual(removed, [writes[2].filePath])
    page.exportSchedulePdf()
    assert.strictEqual(writes.length, 4, '打开失败后可以再导出')
    writes[3].success()
    opens[2].success()

    readyQuote({ monthlyPayment: '6750', feeStatus: 'none' })
    page.exportQuoteReport()
    page.exportSchedulePdf()
    page.exportQuoteReport()
    assert.strictEqual(writes.length, 5, '两个导出共用同一个进行中标记')
    assert.ok(/loan-quote-\d+\.pdf$/.test(writes[4].filePath))
    writes[4].success()
    opens[3].success()
  } finally {
    wx.getFileSystemManager = savedFileSystem
    wx.openDocument = savedOpen
    page.exportingPdf = false
    page.data.screenMode = 'tools'
  }
  writtenFile = undefined
  page.exportSchedulePdf()
  assert.ok(writtenFile && /loan-schedule-\d+\.pdf$/.test(writtenFile.filePath))
})

c2('F24 输入时只格式化页面显示的前 12 行，导出 PDF 时才格式化全量明细', () => {
  c2Open('home', 'payment')
  page.fillSample()
  b3Type('paymentForm', 'months', '600')
  const loanModule = require('../utils/loan')
  const realFormat = loanModule.formatMoney
  let calls = 0
  let exported
  loanModule.formatMoney = function () {
    calls += 1
    return realFormat.apply(this, arguments)
  }
  try {
    b3Type('paymentForm', 'annualRate', '3.2')
    assert.strictEqual(page.data.scheduleTotalCount, 600)
    assert.ok(calls <= 100, '按一次键格式化了 ' + calls + ' 次金额')
    calls = 0
    exported = captureSchedulePdf()
    assert.ok(calls >= 600 * 4, '导出时格式化了 ' + calls + ' 次金额')
  } finally {
    loanModule.formatMoney = realFormat
  }
  assert.strictEqual(page.fullSchedule.length, 600)
  assert.strictEqual(exported.rows, page.fullSchedule)
  assert.strictEqual(page.data.fullSchedule, undefined)
  const display = page.data.activeScheduleDisplay
  assert.strictEqual(display.length, 12)
  assert.deepStrictEqual(clone(display), display.map((row, index) => ({
    month: index + 1,
    label: String(index + 1),
    payment: page.fullSchedule[index].payment,
    principal: page.fullSchedule[index].principal,
    interest: page.fullSchedule[index].interest,
    balance: page.fullSchedule[index].balance
  })))

  const rate = 0.032 / 12
  const payment = BigInt(Math.round(1000000 * rate / (1 - Math.pow(1 + rate, -600)) * 100))
  let balance = 100000000n
  let paid = 0n
  exported.rows.forEach((row, index) => {
    const interest = c1HalfUp(balance * 32n, 12000n)
    const last = index === 599
    const principal = last ? balance : payment - interest
    balance -= principal
    paid += principal + interest
    assert.strictEqual(row.label, String(index + 1))
    assert.strictEqual(row.interest, c1Money(interest), '第 ' + (index + 1) + ' 期利息')
    assert.strictEqual(row.principal, c1Money(principal), '第 ' + (index + 1) + ' 期本金')
    assert.strictEqual(row.payment, c1Money(principal + interest), '第 ' + (index + 1) + ' 期还款')
    assert.strictEqual(row.balance, c1Money(balance), '第 ' + (index + 1) + ' 期余额')
  })
  assert.strictEqual(page.data.paymentResult.totalPayment, c1Money(paid))
  const texts = c2PdfTexts(writtenFile.data)
  assert.ok(texts.includes(exported.rows[599].payment))
  assert.ok(texts.includes('600'))
  b3Type('paymentForm', 'months', '360')
  b3Type('paymentForm', 'annualRate', '3.1')
})

c2('F29 LPR 一句话结论给出调整后的当期还款和差额', () => {
  c2Open('home', 'lpr')
  page.fillSample()
  const annuity = (cents, monthlyRate, months) => BigInt(Math.round(Number(cents) / 100 * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months)) * 100))
  const firstPayment = annuity(100000000n, 0.033 / 12, 360)
  let balance = 100000000n
  for (let i = 0; i < 12; i += 1) balance -= firstPayment - c1HalfUp(balance * 33n, 12000n)
  const downPayment = annuity(balance, 0.03 / 12, 348)
  assert.strictEqual(c1Money(downPayment), '4220.45')
  assert.strictEqual(page.data.lprResult.repricePayment, c1Money(downPayment))
  assert.strictEqual(page.data.lprResult.summaryText,
    '假设第 13 期起 LPR 为 3.3%（执行利率 3.00%），当期还款 ' + c1Money(downPayment) + ' 元，比原利率同期少 ' + c1Money(firstPayment - downPayment) + ' 元')

  b3Type('lprForm', 'scenarioLpr', '3.9')
  const upPayment = annuity(balance, 0.036 / 12, 348)
  assert.strictEqual(page.data.lprResult.summaryText,
    '假设第 13 期起 LPR 为 3.9%（执行利率 3.60%），当期还款 ' + c1Money(upPayment) + ' 元，比原利率同期多 ' + c1Money(upPayment - firstPayment) + ' 元')

  b3Type('lprForm', 'scenarioLpr', '3.60')
  assert.strictEqual(page.data.lprResult.paymentChange, '0.00')
  assert.strictEqual(page.data.lprResult.summaryText,
    '假设第 13 期起 LPR 为 3.6%（执行利率 3.30%），当期还款 ' + c1Money(firstPayment) + ' 元，与原利率同期相同')

  b3Tap('lprForm', 'method', 'equalPrincipal')
  b3Type('lprForm', 'scenarioLpr', '3.3')
  const remaining = 100000000n - c1HalfUp(100000000n * 12n, 360n)
  const interestGap = c1HalfUp(remaining * 33n, 12000n) - c1HalfUp(remaining * 30n, 12000n)
  assert.strictEqual(c1Money(interestGap), '241.66')
  assert.ok(page.data.lprResult.summaryText.endsWith('，比原利率同期少 ' + c1Money(interestGap) + ' 元'), page.data.lprResult.summaryText)
  b3Tap('lprForm', 'method', 'equalInstallment')
})

c2('F71 各工具复制文本带期数、本金等关键输入', () => {
  const expectLines = (loanType, tool, expected) => {
    c2Open(loanType, tool)
    page.fillSample()
    const lines = c2Lines()
    expected.forEach((line) => assert.ok(lines.includes(line), loanType + '/' + tool + ' 缺 ' + line + '\n' + lines.join('\n')))
    assert.strictEqual(new Set(lines).size, lines.length, loanType + '/' + tool + ' 有重复行')
    return lines
  }
  expectLines('car', 'payment', ['贷款本金：200000.00 元', '还款期数：36 期', '年化：13.14%'])
  expectLines('car', 'actual', ['本金：200000.00 元', '还款期数：36 期'])
  expectLines('car', 'flat', ['贷款本金：200000.00 元', '还款期数：36 期', '平息月费率：0.59%'])
  expectLines('car', 'balloon', ['贷款本金：200000.00 元', '还款期数：36 期', '年化：13.14%'])
  const carCost = expectLines('car', 'carCost', [
    '全款车价：200000.00 元', '分期车价：205000.00 元', '优惠金额：5000.00 元', '购置相关税费：10000.00 元',
    '保险：6000.00 元', '上牌费用：1000.00 元', '必选装/礼包：3000.00 元', '实际用于购车的贷款金额：150000.00 元',
    '合同总还款：166000.00 元', '前置费用：3000.00 元', '周期费用合计：0.00 元', '前置费用支付方式：从放款中代扣'
  ])
  assert.ok(carCost.indexOf('全款车价：200000.00 元') < carCost.indexOf('全款总支出：215000.00 元'))
  assert.ok(!carCost.some((line) => line.startsWith('分期保险')))
  b3Type('carCostForm', 'installmentInsurance', '8000')
  b3Type('carCostForm', 'registrationFee', '')
  const edited = c2Lines()
  assert.ok(edited.includes('分期保险：8000.00 元'))
  assert.ok(edited.indexOf('分期保险：8000.00 元') < edited.indexOf('实际用于购车的贷款金额：150000.00 元'))
  assert.ok(!edited.some((line) => line.startsWith('上牌费用')))
  page.fillSample()

  expectLines('home', 'payment', ['贷款本金：1000000.00 元', '还款期数：360 期', '年化：3.1%'])
  expectLines('home', 'combo', ['贷款年限：30 年', '商贷：800000.00 元，年化：3.45%'])
  expectLines('home', 'budget', ['还款期数：360 期', '年化：3.1%'])
  expectLines('home', 'lpr', ['本金：1000000.00 元', '还款期数：360 期', '还款方式：等额本息'])
  b3Tap('lprForm', 'method', 'equalPrincipal')
  assert.ok(c2Lines().includes('还款方式：等额本金'))
  assert.ok(captureSchedulePdf().summary.includes('还款方式：等额本金'))
  b3Tap('lprForm', 'method', 'equalInstallment')
  ;[['home', 'payment'], ['home', 'combo'], ['home', 'budget'], ['car', 'balloon']].forEach(([loanType, tool]) => {
    c2Open(loanType, tool)
    const summary = captureSchedulePdf().summary
    assert.ok(summary.some((line) => /^(还款期数：\d+ 期|贷款年限：\d+ 年)$/.test(line)), loanType + '/' + tool + ' ' + summary.join('|'))
  })
})

c2('F20/F26/F74 提前还款复制文本和 PDF 摘要带利率等输入，不重复，末行不丢', () => {
  const pdfKeepsSummary = (name) => {
    const exported = captureSchedulePdf()
    const lines = c2Lines()
    assert.deepStrictEqual(exported.summary, lines.slice(1), name)
    const printed = c2PdfTexts(writtenFile.data).join('').replace(/\s/g, '')
    exported.summary.forEach((line) => assert.ok(printed.includes(line.replace(/\s/g, '')), name + ' PDF 缺 ' + line))
    assert.ok(exported.summary[exported.summary.length - 1].startsWith('新月供：'), name)
    return lines
  }
  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  let lines = pdfKeepsSummary('快速估算')
  ;['贷款本金：1000000.00 元', '原还款方式：等额本息', '年化：3.1%', '总期数：360 期', '已还期数：36 期', '提前归还本金：100000.00 元'].forEach((line) => {
    assert.ok(lines.includes(line), '快速估算缺 ' + line + '\n' + lines.join('\n'))
  })
  assert.strictEqual(new Set(lines).size, lines.length)
  const quickSaved = page.data.prepayResult.interestSaved
  assert.strictEqual(page.data.prepayResult.penaltyKnown, false)
  assert.deepStrictEqual(lines.filter((line) => line.includes(quickSaved)), ['预计节省利息：' + quickSaved + ' 元（未含未核对违约金）'])
  assert.ok(lines.includes('违约金：未核对（当前按 0 暂估）'))
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  b3Type('prepayForm', 'penaltyPercent', '1')
  lines = pdfKeepsSummary('快速估算违约金已核对')
  assert.deepStrictEqual(lines.filter((line) => line.includes('省')), [
    '节省利息：' + quickSaved + ' 元',
    '净省（扣违约金）：' + c1Money(c1Cents(quickSaved) - 100000n) + ' 元'
  ])
  assert.ok(lines.includes('违约金：1000.00 元'))
  b3Type('prepayForm', 'penaltyPercent', '')
  b3Tap('prepayForm', 'rateMode', 'monthly')
  assert.ok(c2Lines().includes('月利率：0.258333333333%'))
  b3Tap('prepayForm', 'rateMode', 'annual')

  b3Tap('prepayForm', 'mode', 'exact')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  page.fillSample()
  assert.strictEqual(page.data.prepayResult.penaltyKnown, false)
  lines = pdfKeepsSummary('账单模式违约金未核对')
  const saved = page.data.prepayResult.futureInterestSaved
  assert.deepStrictEqual(lines.filter((line) => line.includes('预计节省后续计划利息')), ['预计节省后续计划利息：' + saved + ' 元（未含未核对违约金）'])
  ;['原还款方式：等额本息', '年化：3.1%', '剩余本金：936400.00 元', '提前归还本金：100000.00 元', '原剩余期数：324 期'].forEach((line) => {
    assert.ok(lines.includes(line), '账单模式缺 ' + line + '\n' + lines.join('\n'))
  })
  assert.strictEqual(new Set(lines).size, lines.length)

  b3Type('prepayForm', 'penaltyValue', '1')
  lines = pdfKeepsSummary('账单模式违约金已核对')
  assert.deepStrictEqual(lines.filter((line) => line.includes('预计节省后续计划利息')), [
    '预计节省后续计划利息：' + saved + ' 元',
    '扣违约金后预计节省后续计划利息：' + c1Money(c1Cents(saved) - 100000n) + ' 元'
  ])
  b3Tap('prepayForm', 'method', 'equalPrincipal')
  assert.ok(c2Lines().includes('原还款方式：等额本金'))
  b3Tap('prepayForm', 'method', 'equalInstallment')
  b3Type('prepayForm', 'annualRate', '3.')
  assert.ok(c2Lines().includes('年化：3%'), c2Lines().join('|'))
  b3Type('prepayForm', 'annualRate', '3.1')

  b3Tap('prepayForm', 'settlementMode', 'daily')
  assert.strictEqual(page.data.prepayResult.valid, true)
  lines = pdfKeepsSummary('按日模式')
  assert.ok(lines.includes('年化：3.1%') && lines.includes('原还款方式：等额本息'))
  b3Type('prepayForm', 'penaltyValue', '')
  pdfKeepsSummary('按日模式违约金未核对')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  b3Tap('prepayForm', 'mode', 'quick')
})

assert.deepStrictEqual(c2Failures, [])

const fFailures = []
function f(name, fn) {
  try {
    fn()
  } catch (error) {
    fFailures.push(name + '：' + error.message)
  }
}
const fAnnuity = (cents, monthlyRate, months, balloon) => BigInt(Math.round(
  (Number(cents) - Number(balloon || 0n) / Math.pow(1 + monthlyRate, months)) / 100 * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months)) * 100
))
const fPlan = (balance, rateNumerator, rateDenominator, months, payment) => {
  const rows = []
  for (let i = 1; i <= months && balance > 0n; i += 1) {
    const interest = c1HalfUp(balance * rateNumerator, rateDenominator)
    const principal = i === months || payment - interest > balance ? balance : payment - interest
    balance -= principal
    rows.push({ payment: principal + interest, interest, balance })
  }
  return rows
}
const fSum = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0n)
const fIrr = (principal, cashflows) => {
  let low = 0
  let high = 1
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2
    const presentValue = cashflows.reduce((sum, value, index) => sum + value / Math.pow(1 + mid, index + 1), 0)
    if (presentValue > principal) low = mid
    else high = mid
  }
  return (low + high) / 2
}
const fShown = (name, expected) => {
  const shown = {}
  Object.keys(expected).forEach((key) => { shown[key] = page.data[name][key] })
  assert.deepStrictEqual(shown, expected)
}
const fLines = r3bWxml.split('\n').map((line) => line.trim())
modalConfirm = true
openDocumentShouldFail = false
writeFileErrMsg = ''
page.data.screenMode = 'tools'
page.setScheduleStart({ detail: { value: '' } })

f('F48 算月供、组合贷、反推本金的结果格子按独立公式核对', () => {
  c2Open('car', 'payment')
  page.fillSample()
  let payment = fAnnuity(20000000n, 0.1314 / 12, 36)
  let rows = fPlan(20000000n, 1314n, 120000n, 36, payment)
  assert.strictEqual(fSum(rows, 'payment') - fSum(rows, 'interest'), 20000000n)
  const carPayment = {
    primaryPayment: c1Money(payment),
    lastPayment: c1Money(rows[35].payment),
    totalInterest: c1Money(fSum(rows, 'interest')),
    totalPayment: c1Money(fSum(rows, 'payment'))
  }
  assert.strictEqual(new Set(Object.keys(carPayment).map((key) => carPayment[key])).size, 4)
  fShown('paymentResult', carPayment)
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '250000')
  b3Tap('paymentForm', 'downRatio', '20')
  fShown('paymentResult', Object.assign({ loanAmount: '200000.00' }, carPayment))
  b3Tap('paymentForm', 'inputMode', 'loan')

  c2Open('home', 'combo')
  page.fillSample()
  const commercialPayment = fAnnuity(80000000n, 0.0345 / 12, 360)
  const commercial = fPlan(80000000n, 345n, 120000n, 360, commercialPayment)
  const fundPayment = fAnnuity(40000000n, 0.0285 / 12, 360)
  const fund = fPlan(40000000n, 285n, 120000n, 360, fundPayment)
  const comboInterest = fSum(commercial, 'interest') + fSum(fund, 'interest')
  fShown('comboResult', {
    primaryPayment: c1Money(commercialPayment + fundPayment),
    lastPayment: c1Money(commercial[359].payment + fund[359].payment),
    totalInterest: c1Money(comboInterest),
    totalPayment: c1Money(120000000n + comboInterest)
  })

  c2Open('home', 'budget')
  page.fillSample()
  const budgetRate = 0.031 / 12
  const affordable = BigInt(Math.floor(8000 * (1 - Math.pow(1 + budgetRate, -360)) / budgetRate * 100))
  payment = fAnnuity(affordable, budgetRate, 360)
  rows = fPlan(affordable, 31n, 12000n, 360, payment)
  assert.ok(payment <= 800000n && rows.every((row) => row.payment <= 800000n))
  fShown('budgetResult', {
    principal: c1Money(affordable),
    primaryPayment: c1Money(payment),
    totalInterest: c1Money(fSum(rows, 'interest')),
    totalPayment: c1Money(affordable + fSum(rows, 'interest'))
  })
})

f('F48 折算利率、平息换算、尾款贷、落地总价的结果格子按独立公式核对', () => {
  c2Open('car', 'actual')
  page.fillSample()
  b3Type('actualForm', 'upfrontFee', '6000')
  const cashflows = Array(36).fill(6750)
  const baseRate = fIrr(200000, cashflows)
  const feeRate = fIrr(200000 - 6000, cashflows)
  fShown('actualResult', {
    monthlyRate: b3Pct4(baseRate),
    feeAdjustedMonthlyRate: b3Pct4(feeRate),
    annualNominalRate: pct(baseRate * 12),
    annualEffectiveRate: pct(Math.pow(1 + baseRate, 12) - 1),
    feeAdjustedAnnualNominalRate: pct(feeRate * 12),
    feeAdjustedAnnualEffectiveRate: pct(Math.pow(1 + feeRate, 12) - 1),
    comparisonLabelPrefix: '含费',
    claimedMultiple: (Math.round(feeRate / 0.0059 * 100) / 100).toFixed(2) + ' 倍',
    claimedMonthlyGap: b3Pct4(feeRate - 0.0059),
    totalInterest: (6750 * 36 - 200000).toFixed(2),
    totalFinancingCost: (6750 * 36 - 200000 + 6000).toFixed(2)
  })
  b3Type('actualForm', 'upfrontFee', '')

  c2Open('car', 'flat')
  page.fillSample()
  const flatTotal = 20000000n + 20000000n * 59n * 36n / 10000n
  const flatFlows = Array.from({ length: 36 }, (unused, index) => {
    return Number(c1HalfUp(flatTotal * BigInt(index + 1), 36n) - c1HalfUp(flatTotal * BigInt(index), 36n)) / 100
  })
  const flatRate = fIrr(200000, flatFlows)
  fShown('flatResult', {
    monthlyPayment: c1Money(c1HalfUp(flatTotal, 36n)),
    actualMonthlyRate: b3Pct4(flatRate),
    actualAnnualNominalRate: pct(flatRate * 12),
    actualAnnualEffectiveRate: pct(Math.pow(1 + flatRate, 12) - 1),
    totalInterest: c1Money(flatTotal - 20000000n)
  })

  c2Open('car', 'balloon')
  page.fillSample()
  const balloonPayment = fAnnuity(20000000n, 0.1314 / 12, 36, 8000000n)
  const balloonRows = fPlan(20000000n, 1314n, 120000n, 36, balloonPayment)
  const normalPayment = fAnnuity(20000000n, 0.1314 / 12, 36)
  const normalRows = fPlan(20000000n, 1314n, 120000n, 36, normalPayment)
  fShown('balloonResult', {
    monthlyPayment: c1Money(balloonPayment),
    lastPayment: c1Money(balloonRows[35].payment),
    totalInterest: c1Money(fSum(balloonRows, 'interest')),
    totalPayment: c1Money(20000000n + fSum(balloonRows, 'interest')),
    normalMonthly: c1Money(normalPayment),
    normalInterest: c1Money(fSum(normalRows, 'interest'))
  })

  c2Open('car', 'carCost')
  page.fillSample()
  const cashLanded = 200000 - 5000 + 10000 + 6000 + 1000 + 3000
  const installmentLanded = 205000 - 5000 + 10000 + 6000 + 1000 + 3000
  fShown('carCostResult', {
    installmentTotal: (installmentLanded - 150000 + 166000).toFixed(2),
    cashTotal: cashLanded.toFixed(2),
    differenceFromCash: (installmentLanded - 150000 + 166000 - cashLanded).toFixed(2),
    pricePremium: (installmentLanded - cashLanded).toFixed(2),
    financingCost: (166000 - 150000).toFixed(2),
    cashAtPurchase: (installmentLanded - 150000).toFixed(2)
  })
})

f('F48 LPR 情景、提前还款两种模式的结果格子按独立公式核对', () => {
  c2Open('home', 'lpr')
  page.fillSample()
  const firstPayment = fAnnuity(100000000n, 0.033 / 12, 360)
  const beforeReprice = fPlan(100000000n, 33n, 12000n, 360, firstPayment).slice(0, 12)
  const repricePayment = fAnnuity(beforeReprice[11].balance, 0.03 / 12, 348)
  const afterReprice = fPlan(beforeReprice[11].balance, 30n, 12000n, 348, repricePayment)
  fShown('lprResult', {
    initialRate: (3.6 - 30 / 100).toFixed(2) + '%',
    scenarioRate: (3.3 - 30 / 100).toFixed(2) + '%',
    firstPayment: c1Money(firstPayment),
    repricePayment: c1Money(repricePayment),
    paymentChange: '-' + c1Money(firstPayment - repricePayment),
    totalInterest: c1Money(fSum(beforeReprice, 'interest') + fSum(afterReprice, 'interest'))
  })

  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Tap('prepayForm', 'reduceMode', 'term')
  b3Type('prepayForm', 'penaltyPercent', '1')
  const payment = fAnnuity(100000000n, 0.031 / 12, 360)
  const base = fPlan(100000000n, 31n, 12000n, 360, payment)
  const remaining = base[35].balance
  const oldInterest = fSum(base.slice(36), 'interest')
  const shorter = fPlan(remaining - 10000000n, 31n, 12000n, 324, payment)
  let saved = oldInterest - fSum(shorter, 'interest')
  assert.ok(shorter.length < 324)
  fShown('prepayResult', {
    netSavedLabel: '净省（扣违约金）',
    penaltyKnown: true,
    netSaved: c1Money(saved - 100000n),
    remainingBalance: c1Money(remaining),
    afterPrepayBalance: c1Money(remaining - 10000000n),
    interestSaved: c1Money(saved),
    penalty: '1000.00',
    newRemainingMonths: shorter.length,
    oldMonthlyPaymentLabel: '原月供',
    oldMonthlyPayment: c1Money(payment),
    newMonthlyPayment: c1Money(payment)
  })
  b3Tap('prepayForm', 'reduceMode', 'payment')
  const lowerPayment = fAnnuity(remaining - 10000000n, 0.031 / 12, 324)
  const lower = fPlan(remaining - 10000000n, 31n, 12000n, 324, lowerPayment)
  saved = oldInterest - fSum(lower, 'interest')
  assert.ok(lowerPayment < payment)
  fShown('prepayResult', {
    netSaved: c1Money(saved - 100000n),
    interestSaved: c1Money(saved),
    newRemainingMonths: 324,
    oldMonthlyPayment: c1Money(payment),
    newMonthlyPayment: c1Money(lowerPayment)
  })
  b3Type('prepayForm', 'penaltyPercent', '')
  fShown('prepayResult', {
    netSavedLabel: '预计省利息（未含违约金）',
    penaltyKnown: false,
    interestSaved: c1Money(saved),
    penalty: '未核对'
  })

  b3Tap('prepayForm', 'reduceMode', 'term')
  b3Tap('prepayForm', 'mode', 'exact')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  b3Tap('prepayForm', 'penaltyType', 'percentOfPrepay')
  b3Type('prepayForm', 'penaltyValue', '1')
  const balance = 93640000n
  const exactPayment = fAnnuity(balance, 0.031 / 12, 324)
  const oldRows = fPlan(balance, 31n, 12000n, 324, exactPayment)
  const restOfPeriod = (interest) => c1HalfUp(interest * (balance * 31n - 119300n * 12000n), balance * 31n)
  const futureInterest = (plan) => fSum(plan, 'interest') - plan[0].interest + restOfPeriod(plan[0].interest)
  const exactShorter = fPlan(balance - 10000000n, 31n, 12000n, 324, exactPayment)
  let futureSaved = futureInterest(oldRows) - futureInterest(exactShorter)
  fShown('prepayResult', {
    settlementTotal: c1Money(10000000n + 119300n + 100000n),
    remainingBalance: c1Money(balance),
    afterPrepayBalance: c1Money(balance - 10000000n),
    accruedInterest: '1193.00',
    penalty: '1000.00',
    netSavedLabel: '扣违约金后省后续利息',
    penaltyKnown: true,
    netFutureInterestSaved: c1Money(futureSaved - 100000n),
    futureInterestSaved: c1Money(futureSaved),
    newRemainingMonths: exactShorter.length,
    oldMonthlyPayment: c1Money(exactPayment),
    newMonthlyPayment: c1Money(exactPayment)
  })
  b3Tap('prepayForm', 'reduceMode', 'payment')
  const exactLowerPayment = fAnnuity(balance - 10000000n, 0.031 / 12, 324)
  const exactLower = fPlan(balance - 10000000n, 31n, 12000n, 324, exactLowerPayment)
  futureSaved = futureInterest(oldRows) - futureInterest(exactLower)
  assert.ok(exactLowerPayment < exactPayment)
  fShown('prepayResult', {
    netFutureInterestSaved: c1Money(futureSaved - 100000n),
    futureInterestSaved: c1Money(futureSaved),
    newRemainingMonths: 324,
    oldMonthlyPayment: c1Money(exactPayment),
    newMonthlyPayment: c1Money(exactLowerPayment)
  })
  b3Type('prepayForm', 'penaltyValue', '')
  fShown('prepayResult', {
    settlementTotal: c1Money(10000000n + 119300n),
    netSavedLabel: '预计省后续利息（未含违约金）',
    penaltyKnown: false,
    futureInterestSaved: c1Money(futureSaved),
    penalty: '未核对'
  })
  b3Tap('prepayForm', 'reduceMode', 'term')
  b3Tap('prepayForm', 'mode', 'quick')
})

f('F48 结果格子的标签和绑定字段逐行对应', () => {
  const metrics = []
  r3bWxml.replace(/<view class="metric[^>]*><text>(.*?)<\/text><text[^>]*>(.*?)<\/text><\/view>/g, (line, label, value) => {
    metrics.push([label, value])
    return line
  })
  assert.strictEqual(metrics.length, r3bWxml.split('class="metric').length - 1)
  assert.deepStrictEqual(metrics, [
    ['{{paymentResult.primaryLabel}}', '{{paymentResult.primaryPayment}}'],
    ['贷款额', '{{paymentResult.loanAmount}}'],
    ['末期还款', '{{paymentResult.lastPayment}}'],
    ['总利息', '{{paymentResult.totalInterest}}'],
    ['还款总额', '{{paymentResult.totalPayment}}'],
    ['{{comboResult.primaryLabel}}', '{{comboResult.primaryPayment}}'],
    ['末期还款', '{{comboResult.lastPayment}}'],
    ['总利息', '{{comboResult.totalInterest}}'],
    ['还款总额', '{{comboResult.totalPayment}}'],
    ['可贷本金', '{{budgetResult.principal}}'],
    ['{{budgetResult.primaryLabel}}', '{{budgetResult.primaryPayment}}'],
    ['总利息', '{{budgetResult.totalInterest}}'],
    ['还款总额', '{{budgetResult.totalPayment}}'],
    ['按现金流折算月利率', '{{actualResult.monthlyRate}}'],
    ['含已录入费用月利率', '{{actualResult.feeAdjustedMonthlyRate}}'],
    ['名义年化', '{{actualResult.annualNominalRate}}'],
    ['复利年化', '{{actualResult.annualEffectiveRate}}'],
    ['含已录入费用名义年化', '{{actualResult.feeAdjustedAnnualNominalRate}}'],
    ['含已录入费用复利年化', '{{actualResult.feeAdjustedAnnualEffectiveRate}}'],
    ['{{actualResult.comparisonLabelPrefix}}口径倍数', '{{actualResult.claimedMultiple}}'],
    ['{{actualResult.comparisonLabelPrefix}}月息差', '{{actualResult.claimedMonthlyGap}}'],
    ['总利息', '{{actualResult.totalInterest}}'],
    ['已录入总融资成本', '{{actualResult.totalFinancingCost}}'],
    ['平息月供', '{{flatResult.monthlyPayment}}'],
    ['折算月利率', '{{flatResult.actualMonthlyRate}}'],
    ['名义年化', '{{flatResult.actualAnnualNominalRate}}'],
    ['复利年化', '{{flatResult.actualAnnualEffectiveRate}}'],
    ['总利息', '{{flatResult.totalInterest}}'],
    ['月供', '{{balloonResult.monthlyPayment}}'],
    ['末期还款(含尾款)', '{{balloonResult.lastPayment}}'],
    ['总利息', '{{balloonResult.totalInterest}}'],
    ['还款总额', '{{balloonResult.totalPayment}}'],
    ['等额本息月供', '{{balloonResult.normalMonthly}}'],
    ['等额本息总利息', '{{balloonResult.normalInterest}}'],
    ['分期总支出', '{{carCostResult.installmentTotal}}'],
    ['全款总支出', '{{carCostResult.cashTotal}}'],
    ['相对全款差额', '{{carCostResult.differenceFromCash}}'],
    ['分期落地价差', '{{carCostResult.pricePremium}}'],
    ['融资成本', '{{carCostResult.financingCost}}'],
    ['分期首期现金', '{{carCostResult.cashAtPurchase}}'],
    ['{{prepayResult.netSavedLabel}}', '{{prepayResult.penaltyKnown ? prepayResult.netSaved : prepayResult.interestSaved}}'],
    ['当前剩余本金', '{{prepayResult.remainingBalance}}'],
    ['还后本金', '{{prepayResult.afterPrepayBalance}}'],
    ['预计省利息', '{{prepayResult.interestSaved}}'],
    ['违约金', '{{prepayResult.penalty}}'],
    ['新剩余期数', "{{prepayResult.newRemainingMonths}}{{prepayResult.valid ? '期' : ''}}"],
    ['{{prepayResult.oldMonthlyPaymentLabel}}', '{{prepayResult.oldMonthlyPayment}}'],
    ['新月供', '{{prepayResult.newMonthlyPayment}}'],
    ['本次结算预计支付', '{{prepayResult.settlementTotal}}'],
    ['当前剩余本金', '{{prepayResult.remainingBalance}}'],
    ['提前还后本金', '{{prepayResult.afterPrepayBalance}}'],
    ['本期应计利息', '{{prepayResult.accruedInterest}}'],
    ['违约金', '{{prepayResult.penalty}}'],
    ['{{prepayResult.netSavedLabel}}', '{{prepayResult.penaltyKnown ? prepayResult.netFutureInterestSaved : prepayResult.futureInterestSaved}}'],
    ['预计省后续利息', '{{prepayResult.futureInterestSaved}}'],
    ['新剩余期数', "{{prepayResult.newRemainingMonths}}{{prepayResult.valid ? '期' : ''}}"],
    ['原月供', '{{prepayResult.oldMonthlyPayment}}'],
    ['新月供', '{{prepayResult.newMonthlyPayment}}'],
    ['当前情景利率', '{{lprResult.initialRate}}'],
    ['重定价后利率', '{{lprResult.scenarioRate}}'],
    ['首期还款', '{{lprResult.firstPayment}}'],
    ['重定价当期还款', '{{lprResult.repricePayment}}'],
    ['重定价当期变化（较原利率）', '{{lprResult.paymentChange}}'],
    ['总利息', '{{lprResult.totalInterest}}']
  ])
  ;[
    '<view class="metric" wx:if="{{prepayResult.penaltyKnown}}"><text>预计省利息</text><text>{{prepayResult.interestSaved}}</text></view>',
    '<view class="metric" wx:if="{{prepayResult.penaltyKnown}}"><text>预计省后续利息</text><text>{{prepayResult.futureInterestSaved}}</text></view>',
    '<view class="metric" wx:if="{{paymentForm.inputMode == \'price\'}}"><text>贷款额</text><text>{{paymentResult.loanAmount}}</text></view>'
  ].forEach((line) => assert.ok(fLines.includes(line), line))
  ;['payment', 'combo', 'budget', 'actual', 'flat', 'balloon', 'carCost', 'prepay', 'lpr'].forEach((tool) => {
    assert.ok(fLines.includes('<text class="result-summary-text">{{' + tool + 'Result.summaryText}}</text>'), tool)
  })
})

f('F49 报价对比行、报价 PDF 成本、历史“下限”标记和 PDF 预览菜单', () => {
  delete localStorage[historyKey]
  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []
  const quote = readyQuote({
    principal: '120000', months: '12', structure: 'equalPrincipal', monthlyPayment: '11000',
    feeStatus: 'known', upfrontFee: '12000', periodicFee: '50'
  })
  assert.strictEqual(quote.valid, true)
  const flows = Array.from({ length: 12 }, (unused, index) => 1000000n + c1HalfUp(BigInt(12 - index) * 1000000n, 120n) + 5000n)
  const rate = fIrr(120000 - 12000, flows.map((cents) => Number(cents) / 100))
  const shown = {
    annualEffectiveRate: pct(Math.pow(1 + rate, 12) - 1),
    annualSimpleRate: pct(rate * 12),
    totalFinancingCost: c1Money(flows.reduce((sum, cents) => sum + cents, 0n) - 12000000n + 1200000n),
    maxCashPressure: '12000.00',
    lastPayment: c1Money(flows[11])
  }
  assert.strictEqual(new Set(Object.keys(shown).map((key) => shown[key]).concat(c1Money(flows[0]))).size, 6)
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 1)
  Object.keys(shown).forEach((key) => {
    assert.strictEqual(page.data.quoteComparisons[0][key], shown[key], key)
    assert.strictEqual(quote[key], shown[key], key)
  })
  assert.strictEqual(page.data.quoteComparisons[0].purpose, 'car')
  openedFile = undefined
  assert.deepStrictEqual(captureQuotePdf().costs, [
    { label: '按已录入现金流的复利年化', value: shown.annualEffectiveRate },
    { label: '单利年化（月利率×12）', value: shown.annualSimpleRate },
    { label: '已录入成本合计', value: shown.totalFinancingCost + ' 元' },
    { label: '最高每期还款', value: c1Money(flows[0]) + ' 元' },
    { label: '单项最高已录入支出', value: '12000.00 元' },
    { label: '末期还款', value: shown.lastPayment + ' 元' }
  ])
  assert.strictEqual(openedFile.fileType, 'pdf')
  assert.strictEqual(openedFile.showMenu, true)
  const pdfTexts = c2PdfTexts(writtenFile.data)
  ;['最高每期还款：' + c1Money(flows[0]) + ' 元', '单项最高已录入支出：12000.00 元', '末期还款：' + shown.lastPayment + ' 元'].forEach((line) => {
    assert.ok(pdfTexts.some((text) => text.endsWith(line)), line + '\n' + pdfTexts.join('\n'))
  })
  page.data.quoteComparisons = []

  c2Open('car', 'payment')
  page.fillSample()
  openedFile = undefined
  page.exportSchedulePdf()
  assert.strictEqual(openedFile.fileType, 'pdf')
  assert.strictEqual(openedFile.showMenu, true)

  const lowerBoundRate = fIrr(200000, Array(36).fill(6750))
  const historyRow = () => {
    const row = page.data.quoteHistory[0]
    return [row.rateLabel, row.annualEffectiveRate, row.costLabel, row.totalFinancingCost]
  }
  readyQuote({ feeStatus: 'unknown' })
  page.saveQuoteReport()
  assert.deepStrictEqual(historyRow(), [
    '复利年化下限', '≥' + pct(Math.pow(1 + lowerBoundRate, 12) - 1), '已录入成本下限', '≥' + (6750 * 36 - 200000).toFixed(2) + ' 元'
  ])
  readyQuote({ feeStatus: 'none' })
  page.saveQuoteReport()
  assert.deepStrictEqual(historyRow(), [
    '复利年化', pct(Math.pow(1 + lowerBoundRate, 12) - 1), '已录入成本', (6750 * 36 - 200000).toFixed(2) + ' 元'
  ])
  delete localStorage[historyKey]
  page.startNewQuote()

  ;[
    '<text class="quote-result-label">{{quoteResult.rateLabel}}</text>',
    '<text class="quote-result-value">{{quoteResult.annualEffectiveRate}}</text>',
    '<text class="quote-result-simple">{{quoteResult.simpleRateLabel}} {{quoteResult.annualSimpleRate}}</text>',
    '<text class="quote-result-summary">{{quoteResult.summaryText}}</text>',
    '<text class="quote-compare-detail">复利年化 {{item.annualEffectiveRate}} · 单利年化 {{item.annualSimpleRate}} · 总成本 {{item.totalFinancingCost}} 元</text>',
    '<text class="quote-compare-detail">单项最高已录入支出 {{item.maxCashPressure}} 元 · 末期 {{item.lastPayment}} 元</text>',
    '<text class="history-metric-text">{{item.rateLabel}} {{item.annualEffectiveRate}}</text>',
    '<text class="history-metric-text">{{item.costLabel}} {{item.totalFinancingCost}}</text>'
  ].forEach((line) => assert.ok(fLines.includes(line), line))
  const quoteMetrics = []
  r3bWxml.replace(/<view class="quote-metric">\s*<text>(.*?)<\/text>\s*<text>(.*?)<\/text>\s*<\/view>/g, (block, label, value) => {
    quoteMetrics.push([label, value])
    return block
  })
  assert.deepStrictEqual(quoteMetrics, [
    ['{{quoteResult.costLabel}}', '{{quoteResult.costValue}}'],
    ['单项最高已录入支出', '{{quoteResult.maxCashPressure}}'],
    ['最高每期还款', '{{quoteResult.maxPayment}}'],
    ['末期还款', '{{quoteResult.lastPayment}}']
  ])
  assert.strictEqual(quoteMetrics.length, r3bWxml.split('class="quote-metric"').length - 1)
})

f('F51 清空全部报告：取消不删，确认才删，清完再点提示暂无记录', () => {
  try {
    delete localStorage[historyKey]
    readyQuote()
    page.saveQuoteReport()
    readyQuote({ monthlyPayment: '6800' })
    page.saveQuoteReport()
    page.openHistory()
    assert.strictEqual(page.data.quoteHistory.length, 2)
    const stored = localStorage[historyKey]
    assert.strictEqual(JSON.parse(stored).items.length, 2)
    assert.ok(fLines.includes('<button class="history-clear" wx:if="{{quoteHistory.length}}" bindtap="confirmClearQuoteHistory">清空全部</button>'))

    modalConfirm = false
    lastModalOptions = undefined
    toastOptions = undefined
    page.confirmClearQuoteHistory()
    assert.strictEqual(lastModalOptions.title, '清空全部报告？')
    assert.ok(lastModalOptions.content.includes('全部删除') && lastModalOptions.content.includes('无法恢复'), lastModalOptions.content)
    assert.strictEqual(toastOptions, undefined)
    assert.strictEqual(localStorage[historyKey], stored)
    assert.strictEqual(page.data.quoteHistory.length, 2)

    modalConfirm = true
    lastModalOptions = undefined
    page.confirmClearQuoteHistory()
    assert.strictEqual(lastModalOptions.title, '清空全部报告？')
    assert.strictEqual(localStorage[historyKey], undefined)
    assert.strictEqual(page.data.quoteHistory.length, 0)
    assert.strictEqual(toastOptions.title, '已清空')
    page.openHistory()
    assert.strictEqual(page.data.quoteHistory.length, 0)

    toastOptions = undefined
    page.confirmClearQuoteHistory()
    assert.strictEqual(toastOptions.title, '暂无可清空记录')
    assert.strictEqual(localStorage[historyKey], undefined)
  } finally {
    modalConfirm = true
    delete localStorage[historyKey]
    page.startNewQuote()
  }
})

f('F52 费用未核对不能加入对比，无效结果不复制，没有明细不导出，尾款不能超过本金', () => {
  page.data.quoteComparisons = []
  page.data.quoteComparisonStash = []
  ;[{ feeStatus: 'unknown' }, { feeStatus: 'known', upfrontFee: '5000', periodicFee: '' }].forEach((overrides) => {
    const pending = readyQuote(overrides)
    assert.strictEqual(pending.valid, true)
    assert.strictEqual(pending.comparable, false)
    toastOptions = undefined
    page.addQuoteComparison()
    assert.strictEqual(page.data.quoteComparisons.length, 0)
    assert.strictEqual(toastOptions.title, '先确认费用后再做报价对比')
  })
  readyQuote({ feeStatus: 'known', upfrontFee: '5000', periodicFee: '0' })
  page.addQuoteComparison()
  assert.strictEqual(page.data.quoteComparisons.length, 1)
  page.data.quoteComparisons = []
  assert.ok(fLines.some((line) => line.startsWith('<button class="quote-compare-add ') && line.includes('disabled="{{!quoteResult.comparable}}" bindtap="addQuoteComparison"')))

  assert.strictEqual(readyQuote({ structure: 'balloon', monthlyPayment: '100', balloonAmount: '200000.01' }).error, '末期尾款不能超过贷款本金')
  assert.strictEqual(readyQuote({ structure: 'balloon', monthlyPayment: '100', balloonAmount: '200000' }).valid, true)
  page.startNewQuote()

  page.data.screenMode = 'tools'
  c2Open('car', 'actual')
  page.fillSample()
  b3Tap('actualForm', 'paymentStructure', 'balloon')
  b3Type('actualForm', 'balloonAmount', '200000.01')
  assert.strictEqual(page.data.actualResult.error, '末期尾款不能超过贷款本金')
  b3Type('actualForm', 'balloonAmount', '200000')
  assert.strictEqual(page.data.actualResult.valid, true)
  b3Type('actualForm', 'balloonAmount', '')
  b3Tap('actualForm', 'paymentStructure', 'equalPayment')

  c2Open('car', 'payment')
  page.fillSample()
  b3Type('paymentForm', 'principal', '')
  assert.strictEqual(page.data.paymentResult.valid, false)
  toastOptions = undefined
  assert.strictEqual(c1Copy(), undefined)
  assert.strictEqual(toastOptions.title, '请输入贷款本金')
  assert.strictEqual(page.data.scheduleTotalCount, 0)
  writtenFile = undefined
  toastOptions = undefined
  page.exportSchedulePdf()
  assert.strictEqual(writtenFile, undefined)
  assert.strictEqual(toastOptions.title, '暂无明细')
  b3Type('paymentForm', 'principal', '200000')
  assert.ok(c1Copy().split('\n').includes('贷款本金：200000.00 元'))
  page.exportSchedulePdf()
  assert.ok(writtenFile && /\/loan-schedule-\d+\.pdf$/.test(writtenFile.filePath))
})

f('F53 尾款比例和金额、折算利率的输入方式和结构、报价费用状态互斥清空', () => {
  c2Open('car', 'balloon')
  page.fillSample()
  assert.strictEqual(page.data.balloonForm.balloonRatio, '40')
  b3Type('balloonForm', 'balloonAmount', '50000')
  assert.deepStrictEqual([page.data.balloonForm.balloonRatio, page.data.balloonForm.balloonAmount], ['', '50000'])
  const payment = fAnnuity(20000000n, 0.1314 / 12, 36, 5000000n)
  const rows = fPlan(20000000n, 1314n, 120000n, 36, payment)
  assert.strictEqual(page.data.balloonResult.balloonAmount, '50000.00')
  assert.strictEqual(page.data.balloonResult.lastPayment, c1Money(rows[35].payment))
  b3Tap('balloonForm', 'balloonRatio', '30')
  assert.deepStrictEqual([page.data.balloonForm.balloonRatio, page.data.balloonForm.balloonAmount], ['30', ''])
  assert.strictEqual(page.data.balloonResult.balloonAmount, '60000.00')

  c2Open('car', 'actual')
  page.fillSample()
  const structure = () => [page.data.actualForm.inputMode, page.data.actualForm.paymentStructure]
  b3Tap('actualForm', 'inputMode', 'interest')
  assert.deepStrictEqual(structure(), ['interest', 'equalPayment'])
  b3Tap('actualForm', 'paymentStructure', 'balloon')
  assert.deepStrictEqual(structure(), ['payment', 'balloon'])
  b3Tap('actualForm', 'inputMode', 'interest')
  assert.deepStrictEqual(structure(), ['interest', 'equalPayment'])
  b3Tap('actualForm', 'paymentStructure', 'interestOnly')
  assert.deepStrictEqual(structure(), ['payment', 'interestOnly'])
  b3Tap('actualForm', 'inputMode', 'interest')
  assert.deepStrictEqual(structure(), ['interest', 'equalPayment'])
  b3Tap('actualForm', 'paymentStructure', 'equalPayment')
  assert.deepStrictEqual(structure(), ['interest', 'equalPayment'])
  b3Tap('actualForm', 'inputMode', 'payment')

  const fees = () => [page.data.quoteForm.feeStatus, page.data.quoteForm.upfrontFee, page.data.quoteForm.periodicFee]
  const noFeeCost = (6750 * 36 - 200000).toFixed(2)
  ;['none', 'unknown'].forEach((status) => {
    readyQuote({ feeStatus: 'known', upfrontFee: '3000', periodicFee: '50' })
    assert.strictEqual(page.data.quoteResult.totalFinancingCost, (6750 * 36 - 200000 + 3000 + 50 * 36).toFixed(2))
    r1Tap('feeStatus', status)
    assert.deepStrictEqual(fees(), [status, '', ''])
    r1Tap('feeStatus', 'known')
    assert.deepStrictEqual(fees(), ['known', '', ''])
    assert.strictEqual(page.data.quoteResult.totalFinancingCost, noFeeCost)
    assert.strictEqual(page.data.quoteResult.comparable, false)
  })
  page.startNewQuote()
  page.data.screenMode = 'tools'
})

f('F54 万/元切换：标着万/元的金额都跟着换算，按元的格子不动，结果不变', () => {
  const unitFields = []
  const otherFields = []
  r3bWxml.replace(/data-form="(\w+)" data-field="(\w+)" bindinput="onInput" \/>(\s*<text class="unit">\{\{(\w+)\.unit == 'wan' \? '万' : '元'\}\}<\/text>)?/g, (all, form, field, unitText, unitForm) => {
    if (!unitText) otherFields.push(form + '.' + field)
    else {
      assert.strictEqual(unitForm, form)
      unitFields.push(form + '.' + field)
    }
    return all
  })
  assert.deepStrictEqual(unitFields.slice().sort(), [
    'actualForm.balloonAmount', 'actualForm.principal', 'actualForm.totalInterest', 'actualForm.upfrontFee',
    'balloonForm.balloonAmount', 'balloonForm.principal',
    'comboForm.commercialPrincipal', 'comboForm.fundPrincipal',
    'flatForm.principal',
    'lprForm.principal',
    'paymentForm.carPrice', 'paymentForm.downPayment', 'paymentForm.principal',
    'prepayForm.currentBalance', 'prepayForm.penaltyAmount', 'prepayForm.prepayAmount', 'prepayForm.prepayPrincipal',
    'prepayForm.principal', 'prepayForm.remainingPrincipal'
  ])
  assert.strictEqual(unitFields.length, r3bWxml.split(".unit == 'wan' ? '万' : '元'}}").length - 1)
  ;['prepayForm.settlementInterest', 'prepayForm.penaltyValue', 'actualForm.monthlyPayment', 'budgetForm.monthlyBudget', 'carCostForm.cashVehiclePrice'].forEach((name) => {
    assert.ok(otherFields.includes(name), name)
  })
  const saved = clone(page.data)
  const monthsEdited = page.paymentFormMonthsEdited
  try {
    unitFields.concat(otherFields).forEach((name) => {
      const [form, field] = name.split('.')
      if (!('unit' in c2Pristine[form])) return
      const converts = unitFields.includes(name)
      page.setData({ [form]: Object.assign(clone(c2Pristine[form]), { unit: 'yuan' }) })
      b3Type(form, field, '12345')
      b3Tap(form, 'unit', 'wan')
      assert.strictEqual(page.data[form][field], converts ? '1.2345' : '12345', name)
      b3Tap(form, 'unit', 'yuan')
      assert.strictEqual(page.data[form][field], '12345', name)
    })
  } finally {
    page.setData(saved)
    page.paymentFormMonthsEdited = monthsEdited
    page.recalculate()
  }

  c2Open('home', 'lpr')
  page.fillSample()
  assert.deepStrictEqual([page.data.lprForm.unit, page.data.lprForm.principal], ['wan', '100'])
  const firstPayment = c1Money(fAnnuity(100000000n, 0.033 / 12, 360))
  assert.strictEqual(page.data.lprResult.firstPayment, firstPayment)
  b3Tap('lprForm', 'unit', 'yuan')
  assert.strictEqual(page.data.lprForm.principal, '1000000')
  assert.strictEqual(page.data.lprResult.firstPayment, firstPayment)
  b3Tap('lprForm', 'unit', 'wan')
  assert.strictEqual(page.data.lprForm.principal, '100')
  assert.strictEqual(page.data.lprResult.firstPayment, firstPayment)

  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'exact')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  page.fillSample()
  const amounts = () => [page.data.prepayForm.remainingPrincipal, page.data.prepayForm.prepayPrincipal, page.data.prepayForm.settlementInterest]
  const settlement = () => [page.data.prepayResult.settlementTotal, page.data.prepayResult.afterPrepayBalance]
  assert.strictEqual(page.data.prepayForm.unit, 'wan')
  assert.deepStrictEqual(amounts(), ['93.64', '10', '1193'])
  assert.deepStrictEqual(settlement(), [c1Money(10000000n + 119300n), c1Money(93640000n - 10000000n)])
  b3Tap('prepayForm', 'unit', 'yuan')
  assert.deepStrictEqual(amounts(), ['936400', '100000', '1193'])
  assert.deepStrictEqual(settlement(), [c1Money(10000000n + 119300n), c1Money(93640000n - 10000000n)])
  b3Tap('prepayForm', 'unit', 'wan')
  assert.deepStrictEqual(amounts(), ['93.64', '10', '1193'])
  assert.deepStrictEqual(settlement(), [c1Money(10000000n + 119300n), c1Money(93640000n - 10000000n)])
  b3Tap('prepayForm', 'mode', 'quick')
})

f('F55 一句话结论的多/少、净亏、第几期起和含费倍数', () => {
  c2Open('car', 'carCost')
  page.fillSample()
  assert.strictEqual(page.data.carCostResult.summaryText,
    '按已录入项目，分期总支出比全款多 ' + (205000 - 200000 + 166000 - 150000).toFixed(2) + ' 元')
  b3Type('carCostForm', 'installmentVehiclePrice', '180000')
  assert.strictEqual(page.data.carCostResult.summaryText,
    '按已录入项目，分期总支出比全款少 ' + (200000 - 180000 - (166000 - 150000)).toFixed(2) + ' 元；请核对是否遗漏费用')
  b3Type('carCostForm', 'installmentVehiclePrice', '205000')

  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Tap('prepayForm', 'reduceMode', 'term')
  b3Type('prepayForm', 'paidMonths', '354')
  b3Type('prepayForm', 'prepayAmount', '1')
  b3Type('prepayForm', 'penaltyPercent', '3')
  const payment = fAnnuity(100000000n, 0.031 / 12, 360)
  const base = fPlan(100000000n, 31n, 12000n, 360, payment)
  const saved = fSum(base.slice(354), 'interest') - fSum(fPlan(base[353].balance - 1000000n, 31n, 12000n, 6, payment), 'interest')
  assert.ok(saved > 0n && saved < 30000n)
  fShown('prepayResult', {
    summaryText: '扣违约金后不划算，净亏约 ' + c1Money(30000n - saved) + ' 元',
    netSaved: '-' + c1Money(30000n - saved),
    netSavedNegative: true,
    interestSaved: c1Money(saved),
    penalty: '300.00'
  })
  b3Type('prepayForm', 'penaltyPercent', '0.1')
  fShown('prepayResult', {
    summaryText: '扣违约金后净省约 ' + c1Money(saved - 1000n) + ' 元',
    netSaved: c1Money(saved - 1000n),
    netSavedNegative: false
  })
  page.fillSample()

  c2Open('home', 'lpr')
  page.fillSample()
  assert.ok(page.data.lprResult.summaryText.startsWith('假设第 13 期起 LPR 为 3.3%（执行利率 3.00%），当期还款 '), page.data.lprResult.summaryText)
  b3Type('lprForm', 'repriceMonth', '25')
  assert.ok(page.data.lprResult.summaryText.startsWith('假设第 25 期起 LPR 为 3.3%（执行利率 3.00%），当期还款 '), page.data.lprResult.summaryText)
  assert.ok(c2Lines().includes('第 25 期起情景利率：3.00%'))
  b3Type('lprForm', 'repriceMonth', '13')

  const multiple = (monthlyRate) => (Math.round(monthlyRate / 0.0059 * 100) / 100).toFixed(2)
  const withFee = multiple(fIrr(200000 - 6000, Array(36).fill(6750 + 50)))
  assert.notStrictEqual(withFee, multiple(fIrr(200000, Array(36).fill(6750))))
  assert.notStrictEqual(withFee, multiple(fIrr(200000, Array(36).fill(6750 + 50))))
  const quote = readyQuote({ feeStatus: 'known', upfrontFee: '6000', periodicFee: '50', claimedRate: '0.59', claimedRateMode: 'monthly' })
  assert.strictEqual(quote.summaryText,
    '按已录入现金流，已录入成本合计 ' + (6800 * 36 - 200000 + 6000).toFixed(2) + ' 元；按单利口径（月利率×12）反推约为宣传口径的 ' + withFee + ' 倍')
  page.startNewQuote()
  page.data.screenMode = 'tools'
})

f('F56 合规用词锁覆盖 JS 拼出的文案：页面数据、复制文本、提示、PDF 和源码里的字符串', () => {
  const banned = /厘|银行|央行|信用社|农信|支付宝|花呗|借呗|微粒贷|京东金融|京东白条|度小满|招联|平安普惠|工行|建行|农行|招行|邮储|融资租赁|以租代购/
  ;['月息 3 厘', '以某某银行结清试算单为准', '汽车融资租赁'].forEach((text) => assert.ok(banned.test(text), text))
  ;['提前还款金额、违约金和最终应付金额以合同、账单和机构结清试算单为准。', '服务费、GPS 等金融费用仍填到下方', '商贷+公积金一起算'].forEach((text) => {
    assert.ok(!banned.test(text), text)
  })
  const hits = []
  const seen = []
  const gather = (source, value) => {
    if (typeof value === 'string') {
      seen.push(value)
      if (banned.test(value)) hits.push(source + '：' + value)
    } else if (value && typeof value === 'object') {
      Object.keys(value).forEach((key) => gather(source, value[key]))
    }
  }

  ;['pages/index/index.wxml', 'app.json', 'pages/index/index.json'].forEach((file) => gather(file, b5Read(file).split('\n')))
  const literals = []
  ;['pages/index/index.js', 'utils/pdf.js', 'utils/history.js', 'utils/loan.js', 'app.js'].forEach((file) => {
    const found = []
    const rest = b5Read(file).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\\n])*'|"(?:\\[\s\S]|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`/g, (text) => {
      if (text[0] !== '/') found.push(text)
      return ''
    })
    gather(file + ' 字符串', found)
    if (file !== 'utils/history.js') gather(file + ' 代码', rest.split('\n'))
    literals.push.apply(literals, found)
  })
  ;["'提前还款金额、违约金和最终应付金额以合同、账单和机构结清试算单为准。'", "'本报告由小程序本地生成，测算结果仅供参考。'", "'新版本已就绪'", "'先确认费用后再做报价对比'"].forEach((text) => {
    assert.ok(literals.includes(text), text)
  })

  const realToast = wx.showToast
  const realModal = wx.showModal
  wx.showToast = (options) => {
    gather('提示', options.title)
    realToast(options)
  }
  wx.showModal = (options) => {
    gather('弹窗', [options.title, options.content, options.confirmText, options.cancelText])
    realModal(options)
  }
  const pdfTexts = []
  const exportSchedule = (source) => {
    writtenFile = undefined
    gather(source + ' PDF 内容', captureSchedulePdf())
    if (!writtenFile) return
    const texts = c2PdfTexts(writtenFile.data)
    pdfTexts.push.apply(pdfTexts, texts)
    gather(source + ' PDF', texts)
  }
  const toolState = (source) => {
    gather(source, page.data)
    gather(source + ' 复制', c1Copy())
    exportSchedule(source)
  }
  try {
    c2Tools.forEach(([loanType, tool]) => {
      const formName = tool + 'Form'
      c2Open(loanType, tool)
      page.setData({ [formName]: clone(c2Pristine[formName]) })
      page.recalculate()
      toolState(loanType + '/' + tool + ' 空表单')
      page.fillSample()
      assert.strictEqual(page.data[tool + 'Result'].valid, true, tool)
      toolState(loanType + '/' + tool + ' 示例')
    })
    b3Type('lprForm', 'principal', '123')
    page.fillSample()
    assert.strictEqual(page.data.lprForm.principal, '100')
    c2Open('home', 'prepay')
    b3Tap('prepayForm', 'mode', 'exact')
    ;['statement', 'daily'].forEach((settlementMode) => {
      b3Tap('prepayForm', 'settlementMode', settlementMode)
      assert.strictEqual(page.data.prepayResult.valid, true, settlementMode)
      toolState('提前还款 ' + settlementMode)
    })
    b3Tap('prepayForm', 'settlementMode', 'statement')
    b3Tap('prepayForm', 'mode', 'quick')

    ;['car', 'home'].forEach((purpose) => {
      ['equalPayment', 'equalPrincipal', 'balloon', 'interestOnly'].forEach((structure) => {
        ['unknown', 'none', 'known'].forEach((feeStatus) => {
          const source = '报价体检 ' + purpose + '/' + structure + '/' + feeStatus
          const quote = readyQuote({
            purpose, structure, feeStatus, months: purpose === 'car' ? '72' : '372', monthlyPayment: '4000', balloonAmount: '60000',
            upfrontFee: feeStatus === 'known' ? '0' : '', periodicFee: '', claimedRate: '0.35', claimedRateMode: 'monthly', prepayKnown: ''
          })
          assert.strictEqual(quote.valid, true, source)
          gather(source, page.data)
          gather(source + ' 复制', r3bClipboard())
          gather(source + ' PDF 内容', captureQuotePdf())
          const texts = c2PdfTexts(writtenFile.data)
          pdfTexts.push.apply(pdfTexts, texts)
          gather(source + ' PDF', texts)
        })
      })
    })
    gather('报价体检无效', page.buildQuoteResult(quoteFixture({ principal: '' })))
    page.openHistory()
    gather('记录页', page.data)
  } finally {
    wx.showToast = realToast
    wx.showModal = realModal
    page.startNewQuote()
    page.data.screenMode = 'tools'
  }
  ;['云鑫真实贷款计算器 | 本地测算报告', '本报告由小程序本地生成，测算结果仅供参考。', '本文件由小程序本地生成，测算结果仅供参考。'].forEach((text) => {
    assert.ok(pdfTexts.includes(text), text)
  })
  ;['暂无明细', '请输入贷款本金', '用示例覆盖已填内容？', '当前填写的内容会换成示例数字，无法恢复。', '费用还未核对：当前年化和总成本只代表已录入项目的最低口径，不能据此比较报价。', '这是手动 LPR 情景测算；实际重定价日、计息天数和执行规则以合同及最新还款计划为准。'].forEach((text) => {
    assert.ok(seen.some((value) => value.split('\n').includes(text)), text)
  })
  assert.deepStrictEqual(hits, [])
})

f('F3/F72 朋友圈单页模式做降级：不开分享菜单、不改状态栏、头部不按胶囊留白，隐藏用不了的入口并在顶部提示', () => {
  assert.deepStrictEqual(JSON.parse(b5Read('app.json')).singlePage, { navigationBarFit: 'squeezed' })
  const real = {
    launch: wx.getLaunchOptionsSync,
    rect: wx.getMenuButtonBoundingClientRect,
    color: wx.setNavigationBarColor,
    share: wx.showShareMenu,
    query: page.createSelectorQuery
  }
  const restore = (key, value) => {
    if (value) wx[key] = value
    else delete wx[key]
  }
  const calls = { share: [], color: [] }
  wx.showShareMenu = (options) => calls.share.push(options.menus)
  wx.setNavigationBarColor = (options) => calls.color.push(options.frontColor)
  wx.getMenuButtonBoundingClientRect = () => ({ top: 48, bottom: 80 })
  page.createSelectorQuery = () => {
    const chain = {
      select() { return chain },
      boundingClientRect() { return chain },
      selectViewport() { return chain },
      scrollOffset() { return chain },
      exec(callback) { callback([{ bottom: 150 }, { scrollTop: 0 }]) }
    }
    return chain
  }
  const load = (launch) => {
    restore('getLaunchOptionsSync', launch)
    calls.share.length = 0
    calls.color.length = 0
    page.statusBarLimit = null
    page.statusBarDark = false
    page.onLoad()
    page.data.screenMode = 'tools'
    page.onPageScroll({ scrollTop: 0 })
    page.onPageScroll({ scrollTop: 400 })
    page.scrollToTop()
  }
  try {
    load(() => ({ scene: 1154 }))
    assert.strictEqual(page.data.singlePageMode, true)
    assert.strictEqual(page.data.headerStyle, '')
    assert.deepStrictEqual(calls, { share: [], color: [] })
    ;[() => ({ scene: 1001 }), () => ({ scene: '1154' }), () => ({}), () => null, () => { throw new Error('not ready') }, null].forEach((launch, index) => {
      load(launch)
      assert.strictEqual(page.data.singlePageMode, false, String(index))
      assert.strictEqual(page.data.headerStyle, 'padding-top: max(calc(72rpx + env(safe-area-inset-top)), 88px);', String(index))
      assert.deepStrictEqual(calls, { share: [['shareAppMessage', 'shareTimeline']], color: ['#000000', '#ffffff'] }, String(index))
    })
  } finally {
    restore('getLaunchOptionsSync', real.launch)
    restore('getMenuButtonBoundingClientRect', real.rect)
    restore('setNavigationBarColor', real.color)
    restore('showShareMenu', real.share)
    page.createSelectorQuery = real.query
    page.statusBarLimit = null
    page.statusBarDark = false
    page.onLoad()
    page.data.screenMode = 'tools'
  }
  assert.strictEqual(page.data.singlePageMode, false)

  const wxml = b5Read('pages/index/index.wxml')
  const tip = '<text class="single-page-tip" wx:if="{{singlePageMode}}">当前为朋友圈预览，可直接试算；复制、导出和保存需在完整小程序中使用。</text>'
  assert.strictEqual(wxml.split(tip).length, 2)
  assert.ok(wxml.indexOf(tip) < wxml.indexOf('screen-hero'))
  assert.strictEqual(b5Decl('.single-page-tip', 'display'), 'block')
  assert.ok(b5Rpx(b5Decl('.single-page-tip', 'font-size')) >= 24)
  const guard = 'wx:if="{{!singlePageMode}}"'
  const reportActions = b5Blocks(wxml, '<view class="quote-report-actions" ' + guard + '>')
  assert.strictEqual(reportActions.length, 1)
  ;['copyQuoteReport', 'exportQuoteReport', 'saveQuoteReport'].forEach((handler) => {
    assert.ok(reportActions[0].includes('bindtap="' + handler + '"'), handler)
  })
  const entries = wxml.replace(reportActions[0], '').match(/<button\b[^>]*(?:bindtap="(?:copySummary|copyQuoteReport|exportQuoteReport|saveQuoteReport|exportSchedulePdf|openHistory)"|open-type="share")[^>]*>/g) || []
  assert.strictEqual(entries.length, 14)
  entries.forEach((tag) => assert.ok(tag.includes(guard), tag))
  assert.ok(wxml.includes('<text class="schedule-truncate-note" ' + guard + '>分享只转发小程序，不带你的测算数据；明细请导出 PDF 后转发。</text>'))
})

f('F4 报价体检图标压成调色板 PNG，像素尺寸不变', () => {
  const expected = {
    'quote-arrow.png': [64, 54],
    'quote-car.png': [180, 180],
    'quote-clock.png': [66, 64],
    'quote-home.png': [180, 180],
    'quote-selected-check.png': [58, 58],
    'quote-shield.png': [160, 160],
    'quote-tip-check.png': [58, 62]
  }
  const files = fs.readdirSync(path.join(__dirname, '../assets')).filter((file) => /^quote-.*\.png$/.test(file)).sort()
  assert.deepStrictEqual(files, Object.keys(expected))
  let total = 0
  files.forEach((file) => {
    const buffer = fs.readFileSync(path.join(__dirname, '../assets', file))
    assert.deepStrictEqual([buffer.readUInt32BE(16), buffer.readUInt32BE(20)], expected[file], file)
    assert.strictEqual(buffer[25], 3, file)
    total += buffer.length
  })
  assert.ok(total < 40 * 1024, String(total))
})

assert.deepStrictEqual(fFailures, [])

const gFailures = []
function g(name, fn) {
  try {
    fn()
  } catch (error) {
    gFailures.push(name + '：' + error.message)
  }
}
const gCopyLines = () => c1Copy().split('\n')
modalConfirm = true
page.startNewQuote()
page.data.screenMode = 'tools'
page.setScheduleStart({ detail: { value: '' } })

g('P1 按万填写的金额按十进制换算到分：29.3309465 万 = 293309.47 元', () => {
  c2Open('home', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'inputMode', 'loan')
  b3Tap('paymentForm', 'unit', 'wan')
  b3Type('paymentForm', 'principal', '29.3309465')
  const cents = c1HalfUp(293309465n, 10n)
  assert.strictEqual(cents, 29330947n)
  assert.strictEqual(page.data.paymentResult.valid, true, page.data.paymentResult.error)
  assert.strictEqual(page.data.paymentResult.loanAmount, c1Money(cents))
  assert.ok(gCopyLines().includes('贷款本金：' + c1Money(cents) + ' 元'))
})

g('P1 车贷/房贷来回切换：档位首付按“总价 × 比例”算到分再写进金额框，首付和贷款本金不变', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '586618.93')
  b3Tap('paymentForm', 'downRatio', '50')
  const priceCents = 58661893n
  const downCents = c1HalfUp(priceCents * 50n, 100n)
  assert.strictEqual(downCents, 29330947n)
  const expected = ['首付：' + c1Money(downCents) + ' 元', '贷款本金：' + c1Money(priceCents - downCents) + ' 元']
  const shown = () => gCopyLines().filter((line) => /^(首付|贷款本金)：/.test(line))
  assert.deepStrictEqual(shown(), expected)
  b3LoanType('home')
  assert.strictEqual(page.data.paymentForm.downRatio, '')
  assert.strictEqual(page.data.paymentForm.carPrice, '58.661893')
  assert.strictEqual(page.data.paymentForm.downPayment, '29.330947')
  assert.deepStrictEqual(shown(), expected)
  b3LoanType('car')
  assert.strictEqual(page.data.paymentForm.downPayment, '293309.47')
  assert.deepStrictEqual(shown(), expected)
})

g('P1 总价、首付填到分以下时先各自归整到分，首付 + 贷款本金 = 总价', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'inputMode', 'price')
  const check = (unit, price, down, scale) => {
    b3Tap('paymentForm', 'unit', unit)
    b3Type('paymentForm', 'carPrice', price)
    b3Type('paymentForm', 'downPayment', down)
    const priceCents = c1HalfUp(BigInt(price.replace('.', '')), scale)
    const downCents = c1HalfUp(BigInt(down.replace('.', '')), scale)
    const lines = gCopyLines()
    assert.strictEqual(page.data.paymentResult.valid, true, price + ' ' + page.data.paymentResult.error)
    assert.ok(lines.includes('车价：' + c1Money(priceCents) + ' 元'), price + '\n' + lines.join('\n'))
    assert.ok(lines.includes('首付：' + c1Money(downCents) + ' 元'), price + '\n' + lines.join('\n'))
    assert.ok(lines.includes('贷款本金：' + c1Money(priceCents - downCents) + ' 元'), price + '\n' + lines.join('\n'))
  }
  check('yuan', '100000.005', '30000.004', 10n)
  check('yuan', '200000.125', '60000.135', 10n)
  check('yuan', '149999.994', '10000.005', 10n)
  check('wan', '58.6618935', '10.0000049', 10n)
  check('wan', '20.0000125', '6.0000135', 10n)
  b3Tap('paymentForm', 'unit', 'yuan')
})

g('P5 折算利率的月供、前置费用填到分以下时先归整到分，总利息与显示的月供对得上', () => {
  c2Open('car', 'actual')
  page.fillSample()
  b3Type('actualForm', 'claimedMonthlyRate', '')
  b3Type('actualForm', 'monthlyPayment', '6750.555')
  const paymentCents = c1HalfUp(6750555n, 10n)
  assert.strictEqual(paymentCents, 675056n)
  const interestCents = paymentCents * 36n - 20000000n
  assert.strictEqual(c1Money(interestCents), '43020.16')
  let lines = gCopyLines()
  assert.ok(lines.includes('月供：' + c1Money(paymentCents) + ' 元'), lines.join('\n'))
  assert.ok(lines.includes('总利息：' + c1Money(interestCents) + ' 元'), lines.join('\n'))
  assert.strictEqual(page.data.actualResult.totalInterest, c1Money(interestCents))
  assert.strictEqual(page.data.actualResult.totalPayment, c1Money(paymentCents * 36n))
  b3Type('actualForm', 'upfrontFee', '0.004')
  lines = gCopyLines()
  assert.ok(lines.includes('前置费用：0.00 元'), lines.join('\n'))
  assert.strictEqual(page.data.actualResult.comparisonLabelPrefix, '')
  assert.strictEqual(page.data.actualResult.totalFinancingCost, c1Money(interestCents))
  page.fillSample()
})

g('P2 报价体检切换用途：手填期数超过新用途上限时换成默认期数，没超的保留', () => {
  page.startNewQuote()
  r3bPurpose('home')
  quoteInput('months', '360')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '360')
  quoteInput('months', '121')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '36')
  quoteInput('months', '120')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '120')
  r3bPurpose('car')
  assert.strictEqual(page.data.quoteForm.months, '120')
  page.nextQuoteStep()
  quoteInput('principal', '200000')
  page.nextQuoteStep()
  assert.strictEqual(page.data.quoteStep, 3)
  page.startNewQuote()
  page.data.screenMode = 'tools'
})

g('P3 尾款贷对比的等额本息月供取明细第 1 期实际金额：3137.25 元、1 期、年化 24% 是 3200.00 元', () => {
  c2Open('car', 'balloon')
  page.fillSample()
  b3Tap('balloonForm', 'unit', 'yuan')
  b3Type('balloonForm', 'principal', '3137.25')
  b3Type('balloonForm', 'months', '1')
  b3Type('balloonForm', 'annualRate', '24')
  b3Type('balloonForm', 'balloonAmount', '0')
  const interestCents = c1HalfUp(313725n * 2n, 100n)
  const paymentCents = 313725n + interestCents
  assert.strictEqual(paymentCents, 320000n)
  assert.strictEqual(page.data.balloonResult.valid, true, page.data.balloonResult.error)
  assert.strictEqual(page.data.balloonResult.normalMonthly, c1Money(paymentCents))
  assert.strictEqual(page.data.balloonResult.normalInterest, c1Money(interestCents))
  const lines = gCopyLines()
  assert.ok(lines.includes('对比等额本息：月供 ' + c1Money(paymentCents) + ' 元 / 总利息 ' + c1Money(interestCents) + ' 元'), lines.join('\n'))
  page.fillSample()
})

g('P4 折算利率填了标注利率时，复制文本带口径倍数和月息差，叫法与结果格一致', () => {
  ;['口径倍数', '月息差'].forEach((label) => {
    assert.ok(fLines.some((line) => line.includes('<text>{{actualResult.comparisonLabelPrefix}}' + label + '</text>')), label)
  })
  c2Open('car', 'actual')
  page.fillSample()
  const irr = annuityMonthlyRate(200000, 6750, 36)
  let lines = gCopyLines()
  assert.ok(lines.includes('口径倍数：' + (Math.round(irr / 0.0059 * 100) / 100).toFixed(2) + ' 倍'), lines.join('\n'))
  assert.ok(lines.includes('月息差：' + b3Pct4(irr - 0.0059)), lines.join('\n'))
  assert.ok(lines.indexOf('月息差：' + b3Pct4(irr - 0.0059)) < lines.findIndex((line) => line.startsWith('总利息：')))
  b3Type('actualForm', 'upfrontFee', '6000')
  const feeIrr = annuityMonthlyRate(200000 - 6000, 6750, 36)
  lines = gCopyLines()
  assert.ok(lines.includes('含费口径倍数：' + (Math.round(feeIrr / 0.0059 * 100) / 100).toFixed(2) + ' 倍'), lines.join('\n'))
  assert.ok(lines.includes('含费月息差：' + b3Pct4(feeIrr - 0.0059)), lines.join('\n'))
  assert.ok(lines.includes('含费口径倍数：' + page.data.actualResult.claimedMultiple))
  assert.ok(lines.includes('含费月息差：' + page.data.actualResult.claimedMonthlyGap))
  b3Type('actualForm', 'claimedMonthlyRate', '0')
  lines = gCopyLines()
  assert.ok(lines.includes('含费口径倍数：对外为 0，无法计算'), lines.join('\n'))
  assert.ok(lines.includes('含费月息差：' + b3Pct4(feeIrr)), lines.join('\n'))
  b3Type('actualForm', 'claimedMonthlyRate', '')
  lines = gCopyLines()
  assert.ok(!lines.some((line) => /口径倍数|月息差/.test(line)), lines.join('\n'))
  page.fillSample()
})

g('P6 报价结果页的现金提示按用途写：买房写定金，买车写押金', () => {
  const hints = fLines.filter((line) => line.includes('这不是签约当天总现金'))
  assert.deepStrictEqual(hints, [
    '<text class="quote-form-hint">这不是签约当天总现金；首付、{{quoteResult.purpose == \'home\' ? \'定金\' : \'押金\'}}和同日多笔费用请按实际相加。</text>'
  ])
})

g('P7 落地总价复制文本和报错里的必选装叫法与界面一致', () => {
  assert.ok(c1Label('必选装/礼包') && c1Label('分期必选装'))
  c2Open('car', 'carCost')
  page.fillSample()
  b3Type('carCostForm', 'installmentRequiredOptions', '6000')
  const lines = gCopyLines()
  assert.ok(lines.includes('必选装/礼包：3000.00 元'), lines.join('\n'))
  assert.ok(lines.includes('分期必选装：6000.00 元'), lines.join('\n'))
  b3Type('carCostForm', 'installmentRequiredOptions', '.')
  assert.strictEqual(page.data.carCostResult.error, '分期必选装格式不正确')
  b3Type('carCostForm', 'installmentRequiredOptions', '')
  b3Type('carCostForm', 'requiredOptions', '.')
  assert.strictEqual(page.data.carCostResult.error, '必选装/礼包格式不正确')
  page.fillSample()
})

g('P8 尾款、首付按比例正好半分时进位：553548.45 元 × 30% = 166064.54 元', () => {
  c2Open('car', 'balloon')
  page.fillSample()
  b3Tap('balloonForm', 'unit', 'yuan')
  b3Type('balloonForm', 'principal', '553548.45')
  b3Tap('balloonForm', 'balloonRatio', '30')
  const cents = c1HalfUp(55354845n * 30n, 100n)
  assert.strictEqual(cents, 16606454n)
  assert.strictEqual(page.data.balloonResult.valid, true, page.data.balloonResult.error)
  assert.strictEqual(page.data.balloonResult.balloonAmount, c1Money(cents))
  assert.ok(gCopyLines().includes('尾款：' + c1Money(cents) + ' 元'))
  assert.strictEqual(page.data.balloonRatioAmountHint, '按贷款本金的 30% 约 ' + c1Money(cents) + ' 元')
  page.fillSample()
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '553548.45')
  b3Tap('paymentForm', 'downRatio', '30')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 ' + c1Money(cents) + ' 元')
  assert.ok(gCopyLines().includes('首付：' + c1Money(cents) + ' 元'))
  page.fillSample()
})

g('P9/T3 手填期数后点一键示例，再切贷款类型，期数跟新类型默认值走', () => {
  ;['36', '24'].forEach((months) => {
    c2Open('car', 'payment')
    b3Type('paymentForm', 'months', months)
    page.fillSample()
    b3LoanType('home')
    assert.strictEqual(page.data.paymentForm.months, '360', '手填 ' + months)
  })
})

g('T3 从用途卡片新建报价后期数标记复位：手填 48 期后新建买车报价，改选买房是 360 期', () => {
  page.startNewQuote()
  r3bPurpose('car')
  quoteInput('months', '48')
  page.resetQuoteForPurpose('car')
  r3bPurpose('home')
  assert.strictEqual(page.data.quoteForm.months, '360')
  page.startNewQuote()
  page.data.screenMode = 'tools'
})

g('T4 对比签名：本金、尾款填 3 位小数与归整到分的写法是同一份', () => {
  const signature = (overrides) => {
    const form = quoteFixture(overrides)
    return page.quoteComparisonSignature({ purpose: form.purpose }, form)
  }
  assert.strictEqual(signature({ principal: '158543.212' }), signature({ principal: '158543.21' }))
  assert.strictEqual(
    signature({ structure: 'balloon', monthlyPayment: '4000', balloonAmount: '54992.289' }),
    signature({ structure: 'balloon', monthlyPayment: '4000', balloonAmount: '54992.29' })
  )
  assert.notStrictEqual(signature({ principal: '158543.21' }), signature({ principal: '158543.22' }))
})

g('T4 等额本金首月还款填 3 位小数：结果与归整到分后的写法相同', () => {
  const quote = (monthlyPayment) => page.buildQuoteResult(quoteFixture({
    purpose: 'home', principal: '230815.38', months: '2', structure: 'equalPrincipal', monthlyPayment, feeStatus: 'none'
  }))
  const typed = quote('116370.635')
  assert.strictEqual(typed.valid, true, typed.error)
  assert.strictEqual(typed.totalFinancingCost, quote('116370.64').totalFinancingCost)
  const principalCents = 23081538n
  const firstPrincipal = principalCents / 2n
  const firstInterest = c1HalfUp(116370635n, 10n) - firstPrincipal
  const secondInterest = c1HalfUp((principalCents - firstPrincipal) * firstInterest, principalCents)
  assert.strictEqual(typed.totalFinancingCost, c1Money(firstInterest + secondInterest))
})

g('T4 报价体检前置费用 0.004 元归整后是 0：提示填写金额为 0', () => {
  const result = page.buildQuoteResult(quoteFixture({ feeStatus: 'known', upfrontFee: '0.004', periodicFee: '0' }))
  assert.strictEqual(result.valid, true, result.error)
  assert.ok(result.checklist.some((line) => line.includes('填写金额为 0')), result.checklist.join('\n'))
})

g('T5 尾款比例的基数先归整到分：本金 537129.628 元 × 50% = 268564.82 元', () => {
  c2Open('car', 'balloon')
  page.setData({ balloonForm: { principal: '537129.628', months: '60', annualRate: '15.24', rateMode: 'annual', balloonRatio: '', balloonAmount: '', unit: 'yuan' } })
  b3Tap('balloonForm', 'balloonRatio', '50')
  const cents = c1HalfUp(c1HalfUp(537129628n, 10n) * 50n, 100n)
  assert.strictEqual(cents, 26856482n)
  assert.strictEqual(page.data.balloonResult.valid, true, page.data.balloonResult.error)
  assert.strictEqual(page.data.balloonResult.balloonAmount, c1Money(cents))
  assert.strictEqual(page.data.balloonRatioAmountHint, '按贷款本金的 50% 约 ' + c1Money(cents) + ' 元')
  page.fillSample()
})

g('T5 首付比例的基数先归整到分：车价 1543960.914 元 × 40% = 617584.36 元', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'months', '12')
  b3Type('paymentForm', 'annualRate', '15.24')
  b3Type('paymentForm', 'carPrice', '1543960.914')
  b3Tap('paymentForm', 'downRatio', '40')
  const priceCents = c1HalfUp(1543960914n, 10n)
  const downCents = c1HalfUp(priceCents * 40n, 100n)
  assert.strictEqual(downCents, 61758436n)
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 ' + c1Money(downCents) + ' 元')
  const lines = gCopyLines()
  assert.ok(lines.includes('首付：' + c1Money(downCents) + ' 元'), lines.join('\n'))
  assert.ok(lines.includes('贷款本金：' + c1Money(priceCents - downCents) + ' 元'), lines.join('\n'))
  page.fillSample()
})

g('T6 落地总价两个选填项同时填错，报界面上最靠上的那个', () => {
  c2Open('car', 'carCost')
  const bothWrong = (upper, lower) => {
    page.fillSample()
    b3Type('carCostForm', lower, '.')
    b3Type('carCostForm', upper, '.')
    return page.data.carCostResult.error
  }
  assert.strictEqual(bothWrong('discount', 'purchaseTax'), '优惠金额格式不正确')
  assert.strictEqual(bothWrong('insurance', 'registrationFee'), '保险格式不正确')
  assert.strictEqual(bothWrong('registrationFee', 'requiredOptions'), '上牌费用格式不正确')
  assert.strictEqual(bothWrong('installmentDiscount', 'installmentInsurance'), '分期优惠格式不正确')
  page.fillSample()
})

g('T7 金额格：首组以 0 开头的千分位按格式不正确报错', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'unit', 'yuan')
  ;['0,031', '000,031', '0,000', '01,000'].forEach((value) => {
    b3Type('paymentForm', 'principal', value)
    assert.strictEqual(page.data.paymentResult.error, '贷款本金格式不正确', value)
  })
  b3Type('paymentForm', 'principal', '1,000')
  assert.strictEqual(page.data.paymentResult.loanAmount, '1000.00')
  page.fillSample()
})

g('T7/T11 比例解析不出数时不显示“按比例约”提示，也不按旧规则当成 30% / 10% / 40% 去算', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Tap('paymentForm', 'unit', 'yuan')
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '200000')
  b3Type('paymentForm', 'downRatio', '30')
  assert.strictEqual(page.data.downRatioAmountHint, '按比例约 ' + c1Money(20000000n * 30n / 100n) + ' 元')
  ;['3,0', '1e1', 'abc', '，', '.'].forEach((value) => {
    b3Type('paymentForm', 'downRatio', value)
    assert.strictEqual(page.data.paymentResult.error, '首付比例格式不正确', value)
    assert.strictEqual(page.data.downRatioAmountHint, '', value)
  })
  b3Type('paymentForm', 'downRatio', '')
  page.fillSample()
  c2Open('car', 'balloon')
  page.fillSample()
  b3Tap('balloonForm', 'unit', 'yuan')
  b3Type('balloonForm', 'principal', '200000')
  b3Type('balloonForm', 'balloonRatio', '40')
  assert.strictEqual(page.data.balloonRatioAmountHint, '按贷款本金的 40% 约 ' + c1Money(20000000n * 40n / 100n) + ' 元')
  ;['4,0', '1e1', 'abc'].forEach((value) => {
    b3Type('balloonForm', 'balloonRatio', value)
    assert.strictEqual(page.data.balloonResult.error, '尾款比例格式不正确', value)
    assert.strictEqual(page.data.balloonRatioAmountHint, '', value)
  })
  page.fillSample()
})

g('T8 组合贷商贷本金为 0 时复制文本不写商贷利率', () => {
  c2Open('home', 'combo')
  page.fillSample()
  b3Type('comboForm', 'commercialPrincipal', '0')
  b3Type('comboForm', 'commercialRate', '.')
  assert.strictEqual(page.data.comboResult.valid, true, page.data.comboResult.error)
  const lines = gCopyLines()
  assert.ok(lines.includes('商贷：0.00 元'), lines.join('\n'))
  page.fillSample()
})

g('T8 一键示例确认框：确认键写“用示例”，取消键写“继续填写”', () => {
  c2Open('car', 'payment')
  page.fillSample()
  b3Type('paymentForm', 'principal', '123456')
  lastModalOptions = undefined
  page.fillSample()
  assert.ok(lastModalOptions, '已填内容时要先弹确认')
  assert.strictEqual(lastModalOptions.confirmText, '用示例')
  assert.strictEqual(lastModalOptions.cancelText, '继续填写')
})

g('T8 快速估算：剩余本金超限和违约金超限同时出现时，先报靠上的剩余本金', () => {
  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Tap('prepayForm', 'penaltyMode', 'amount')
  b3Type('prepayForm', 'penaltyAmount', '99999')
  b3Type('prepayForm', 'currentBalance', '99999')
  assert.strictEqual(page.data.prepayResult.error, '当前剩余本金不能超过原贷款本金')
  b3Type('prepayForm', 'currentBalance', '')
  assert.strictEqual(page.data.prepayResult.error, '违约金额不能超过提前归还本金，请核对金额和单位（当前按万填写）')
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  page.fillSample()
})

g('T8 “改回按期数显示”有按下反馈', () => {
  assert.strictEqual(b5Decl('.schedule-reset:active', 'transform'), 'scale(0.98)')
})

g('PD3 导出时接口同步抛异常或只回调 complete，“导出中”标记都会复位，再点能照常导出', () => {
  c2Open('car', 'payment')
  page.fillSample()
  readyQuote({ monthlyPayment: '6750', feeStatus: 'none' })
  page.data.screenMode = 'tools'
  const savedFileSystem = wx.getFileSystemManager
  const savedOpen = wx.openDocument
  const writes = []
  const removed = []
  const expectedRemoved = []
  const pendingOpens = []
  let writeMode = 'success'
  let openMode = 'success'
  wx.getFileSystemManager = () => ({
    writeFile(options) {
      writes.push(options)
      if (writeMode === 'throw') throw new Error('writeFile exploded')
      if (writeMode !== 'completeOnly') options.success()
      if (options.complete) options.complete()
    },
    unlink(options) { removed.push(options.filePath) }
  })
  wx.openDocument = (options) => {
    if (openMode === 'pending') {
      pendingOpens.push(options)
      return
    }
    if (openMode === 'throw') {
      expectedRemoved.push(options.filePath)
      throw new Error('openDocument exploded')
    }
    if (openMode !== 'completeOnly') options.success()
    if (options.complete) options.complete()
  }
  const attempt = (method) => {
    const before = writes.length
    toastOptions = undefined
    page[method]()
    return { wrote: writes.length - before, toast: toastOptions ? toastOptions.title : '', busy: Boolean(page.exportingPdf) }
  }
  try {
    ;[
      ['openDocument 只回调 complete', () => { openMode = 'completeOnly' }, ''],
      ['openDocument 同步抛异常', () => { openMode = 'throw' }, '打开PDF失败'],
      ['writeFile 同步抛异常', () => { writeMode = 'throw' }, '导出失败'],
      ['writeFile 只回调 complete', () => { writeMode = 'completeOnly' }, '导出失败']
    ].forEach(([name, breakIt, toast]) => {
      ;[['exportSchedulePdf', 'exportQuoteReport'], ['exportQuoteReport', 'exportSchedulePdf']].forEach(([first, other]) => {
        writeMode = 'success'
        openMode = 'success'
        breakIt()
        assert.deepStrictEqual(attempt(first), { wrote: 1, toast, busy: false }, name + ' / ' + first)
        writeMode = 'success'
        openMode = 'success'
        assert.deepStrictEqual(attempt(other), { wrote: 1, toast: '', busy: false }, name + ' 之后换另一个导出')
        assert.deepStrictEqual(attempt(first), { wrote: 1, toast: '', busy: false }, name + ' 之后再点原导出')
      })
    })
    assert.strictEqual(expectedRemoved.length, 2)
    assert.deepStrictEqual(removed, expectedRemoved)

    openMode = 'pending'
    assert.deepStrictEqual(attempt('exportSchedulePdf'), { wrote: 1, toast: '', busy: true })
    assert.deepStrictEqual(attempt('exportQuoteReport'), { wrote: 0, toast: '', busy: true })
    pendingOpens[0].success()
    if (pendingOpens[0].complete) pendingOpens[0].complete()
    assert.strictEqual(Boolean(page.exportingPdf), false)
    assert.deepStrictEqual(attempt('exportQuoteReport'), { wrote: 1, toast: '', busy: true })
    if (pendingOpens[0].complete) pendingOpens[0].complete()
    assert.strictEqual(Boolean(page.exportingPdf), true, '上一次导出迟到的 complete 不能把这一次的标记复位')
    assert.deepStrictEqual(attempt('exportSchedulePdf'), { wrote: 0, toast: '', busy: true })
    pendingOpens[1].fail()
    assert.strictEqual(toastOptions.title, '打开PDF失败')
    if (pendingOpens[1].complete) pendingOpens[1].complete()
    assert.strictEqual(Boolean(page.exportingPdf), false)
    assert.deepStrictEqual(removed, expectedRemoved.concat([writes[writes.length - 1].filePath]))
  } finally {
    wx.getFileSystemManager = savedFileSystem
    wx.openDocument = savedOpen
    page.exportingPdf = false
    page.startNewQuote()
    page.data.screenMode = 'tools'
  }
  writtenFile = undefined
  page.exportSchedulePdf()
  assert.ok(writtenFile && /loan-schedule-\d+\.pdf$/.test(writtenFile.filePath))
})

g('PD3 记录已满时确认框接口同步抛异常或只回调 complete，“保存中”标记都会复位，再点能照常保存', () => {
  delete localStorage[historyKey]
  const start = Date.UTC(2026, 0, 1)
  for (let i = 0; i < historyModule.MAX_ITEMS; i += 1) {
    historyModule.save({ id: 'pd3-' + i, createdAt: start + i * 1000, loanType: 'car', tool: 'quote', title: '买车报价体检', summary: '', form: quoteFixture({ monthlyPayment: String(6000 + i) }), amounts: {} })
  }
  const realShowModal = wx.showModal
  const count = (payment) => historyModule.load().filter((item) => item.form.monthlyPayment === payment).length
  let shown = 0
  try {
    readyQuote({ monthlyPayment: '7000' })
    wx.showModal = () => {
      shown += 1
      throw new Error('showModal exploded')
    }
    toastOptions = undefined
    page.saveQuoteReport()
    assert.strictEqual(shown, 1)
    assert.strictEqual(toastOptions && toastOptions.title, '保存失败，请重试')
    assert.strictEqual(Boolean(page.quoteSaving), false)
    assert.strictEqual(count('7000'), 0)
    wx.showModal = (options) => {
      shown += 1
      if (options.complete) options.complete()
    }
    page.saveQuoteReport()
    assert.strictEqual(shown, 2)
    assert.strictEqual(Boolean(page.quoteSaving), false, '只回调 complete 也要复位')
    assert.strictEqual(count('7000'), 0)
    wx.showModal = (options) => {
      shown += 1
      options.success({ confirm: true, cancel: false })
      if (options.complete) options.complete()
    }
    page.saveQuoteReport()
    assert.strictEqual(shown, 3)
    assert.strictEqual(toastOptions.title, '已保存到本机')
    assert.strictEqual(count('7000'), 1)
    assert.strictEqual(historyModule.load().length, historyModule.MAX_ITEMS)
    assert.ok(!historyModule.load().some((item) => item.id === 'pd3-0'))
    assert.ok(historyModule.load().some((item) => item.id === 'pd3-1'))
  } finally {
    wx.showModal = realShowModal
    page.quoteSaving = false
  }
  delete localStorage[historyKey]
  page.startNewQuote()
  page.data.screenMode = 'tools'
})

g('PD4 快速估算：提前归还本金和违约金额同时超限时，先报界面上靠上的提前归还本金', () => {
  assert.ok(r3bWxml.indexOf('data-form="prepayForm" data-field="prepayAmount"') > 0)
  assert.ok(r3bWxml.indexOf('data-form="prepayForm" data-field="prepayAmount"') < r3bWxml.indexOf('data-form="prepayForm" data-field="penaltyAmount"'))
  c2Open('home', 'prepay')
  b3Tap('prepayForm', 'mode', 'quick')
  page.fillSample()
  b3Tap('prepayForm', 'penaltyMode', 'amount')
  b3Type('prepayForm', 'prepayAmount', '120')
  b3Type('prepayForm', 'penaltyAmount', '3000')
  assert.strictEqual(page.data.prepayResult.error, '提前归还本金不能超过剩余本金')
  b3Type('prepayForm', 'prepayAmount', '10')
  assert.strictEqual(page.data.prepayResult.error, '违约金额不能超过提前归还本金，请核对金额和单位（当前按万填写）')
  b3Type('prepayForm', 'penaltyAmount', '0.3')
  assert.strictEqual(page.data.prepayResult.valid, true, page.data.prepayResult.error)
  b3Tap('prepayForm', 'penaltyMode', 'percent')
  page.fillSample()
})

g('PD5 按万填写的金额先归整到分：只知总利息，本金 78.2605 万、总利息 15.9002 万、24 期，折算月供 39233.63 元', () => {
  c2Open('car', 'actual')
  page.fillSample()
  b3Tap('actualForm', 'unit', 'wan')
  b3Tap('actualForm', 'inputMode', 'interest')
  b3Type('actualForm', 'principal', '78.2605')
  b3Type('actualForm', 'totalInterest', '15.9002')
  b3Type('actualForm', 'months', '24')
  const principalCents = c1HalfUp(782605n * 1000000n, 10000n)
  const interestCents = c1HalfUp(159002n * 1000000n, 10000n)
  const paymentCents = c1HalfUp(principalCents + interestCents, 24n)
  assert.strictEqual(paymentCents, 3923363n)
  assert.strictEqual(page.data.actualResult.valid, true, page.data.actualResult.error)
  const lines = gCopyLines()
  assert.ok(lines.includes('本金：' + c1Money(principalCents) + ' 元'), lines.join('\n'))
  assert.ok(lines.includes('折算月供：' + c1Money(paymentCents) + ' 元'), lines.join('\n'))
  assert.ok(lines.includes('总利息：' + c1Money(interestCents) + ' 元'), lines.join('\n'))
  b3Tap('actualForm', 'inputMode', 'payment')
  b3Tap('actualForm', 'unit', 'yuan')
  page.fillSample()
})

g('平息换算按年化费率填写时总利息正好半分进位，来回切换年化和月费率结果不变', () => {
  const samples = [[10001, 700, 6], [12347, 550, 12], [10001, 420, 6], [350000, 708, 36]]
  let seed = 20261223n
  const next = (max) => {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffffn
    return Number((seed >> 33n) % BigInt(max))
  }
  for (let i = 0; i < 800; i += 1) samples.push([1000 + next(499000), 100 + next(1400), [6, 12, 18, 24, 36, 48, 60][next(7)]])
  let halves = 0
  samples.forEach(([principal, rateBp, months]) => {
    const numerator = BigInt(principal) * 100n * BigInt(rateBp) * BigInt(months)
    const divisor = 120000n
    if (numerator % divisor * 2n === divisor) halves += 1
    const interestCents = (numerator * 2n + divisor) / (divisor * 2n)
    const text = (cents) => (cents / 100n) + '.' + String(cents % 100n).padStart(2, '0')
    page.setData({ flatForm: { principal: String(principal), months: String(months), monthlyFlatRate: String(rateBp / 100), rateMode: 'annual', unit: 'yuan' } })
    const label = principal + '/' + rateBp + '/' + months
    ;['annual', 'monthly', 'annual'].forEach((mode) => {
      if (page.data.flatForm.rateMode !== mode) page.setFormValue({ currentTarget: { dataset: { form: 'flatForm', field: 'rateMode', value: mode } } })
      const result = page.buildFlatResult()
      assert.strictEqual(result.valid, true, label + ' ' + mode)
      assert.strictEqual(result.totalInterest, text(interestCents), label + ' ' + mode)
    })
  })
  assert.ok(halves >= 20, String(halves))
})

g('满额保存遇到短暂读失败、确认不可用或确认对象变更时保留原记录', () => {
  delete localStorage[historyKey]
  const add = (id) => historyModule.save({ id, loanType: 'car', tool: 'quote', form: quoteFixture() })
  for (let i = 0; i < historyModule.MAX_ITEMS; i++) add('saved-' + i)
  const before = localStorage[historyKey]
  const get = wx.getStorageSync
  const modal = wx.showModal
  try {
    readyQuote({ monthlyPayment: '7000' })
    let reads = 0
    wx.getStorageSync = (key) => {
      if (++reads === 1) throw new Error('busy')
      return get(key)
    }
    page.saveQuoteReport()
    assert.strictEqual(reads, 1)
    assert.strictEqual(toastOptions.title, '本机历史暂时无法读取，请稍后重试')
    assert.strictEqual(localStorage[historyKey], before)
    wx.getStorageSync = get
    wx.showModal = undefined
    page.saveQuoteReport()
    assert.strictEqual(localStorage[historyKey], before)
    let pending
    wx.showModal = (o) => { pending = o }
    page.saveQuoteReport()
    add('other')
    const changed = localStorage[historyKey]
    pending.success({ confirm: true })
    assert.strictEqual(localStorage[historyKey], changed)
    assert.ok(toastOptions.title.includes('重新保存'))
  } finally {
    wx.getStorageSync = get
    wx.showModal = modal
    delete localStorage[historyKey]
    page.startNewQuote()
  }
})

g('历史报告结构损坏时不按等额月供重算，不覆盖原数据', () => {
  delete localStorage[historyKey]
  readyQuote({ structure: 'balloon', balloonAmount: '60000' })
  page.saveQuoteReport()
  const stored = JSON.parse(localStorage[historyKey])
  stored.items[0].form.structure = 'invalid'
  const before = JSON.stringify(stored)
  localStorage[historyKey] = before
  page.openHistory()
  assert.strictEqual(page.data.quoteHistoryRecovery, true)
  page.restoreQuoteHistory(r3bEv({ id: stored.items[0].id }))
  assert.strictEqual(page.data.screenMode, 'history')
  readyQuote()
  page.saveQuoteReport()
  assert.strictEqual(localStorage[historyKey], before)
  delete localStorage[historyKey]
})

g('保存、历史列表和重新打开只按同一精度舍入一次', () => {
  delete localStorage[historyKey]
  ;[
    { principal: '250000', structure: 'interestOnly', monthlyPayment: '1043.42' },
    { monthlyPayment: '6750.004999999' },
    { claimedRate: '0.000000001' },
    { claimedRate: '3.123456789' },
    { structure: 'balloon', monthlyPayment: '1000', balloonAmount: '200000.004999999' },
    { principal: '1000000000000', monthlyPayment: '60000000000' }
  ].forEach((form) => {
    const result = readyQuote(form)
    assert.ok(result.valid, result.error)
    page.saveQuoteReport()
    page.openHistory()
    const row = page.data.quoteHistory[0]
    assert.strictEqual(row.annualEffectiveRate, result.annualEffectiveRate)
    assert.strictEqual(row.totalFinancingCost, result.costText)
    page.restoreQuoteHistory(r3bEv({ id: row.id }))
    assert.strictEqual(page.data.quoteResult.copyText, result.copyText)
  })
  delete localStorage[historyKey]
})

g('旧报告年化在舍入边界时展示与重开一致，成本不符需核对且不覆盖旧记录', () => {
  const old = (form, totalFinancingCost) => JSON.stringify({ schemaVersion: 1, items: [{
    id: 'old', schemaVersion: 1, createdAt: Date.now(), loanType: 'car', tool: 'quote',
    form: quoteFixture(form), amounts: { totalFinancingCost }
  }] })
  const before = old({ principal: '250000', structure: 'interestOnly', monthlyPayment: '1043.42', annualEffectiveRate: '5.125' }, 37563.12)
  localStorage[historyKey] = before
  page.startNewQuote()
  page.openHistory()
  assert.strictEqual(page.data.quoteHistory[0].annualEffectiveRate, '5.12%')
  page.restoreQuoteHistory(r3bEv({ id: 'old' }))
  assert.strictEqual(page.data.quoteResult.annualEffectiveRate, '5.12%')
  assert.strictEqual(localStorage[historyKey], before)
  const changed = old({ monthlyPayment: '6750.005' }, 43000)
  localStorage[historyKey] = changed
  page.openHistory()
  page.restoreQuoteHistory(r3bEv({ id: 'old' }))
  assert.strictEqual(page.data.quoteStep, 3)
  assert.ok(page.data.quoteError.includes('核对'))
  assert.strictEqual(localStorage[historyKey], changed)
  page.nextQuoteStep()
  page.saveQuoteReport()
  assert.strictEqual(historyModule.load().length, 2)
  assert.strictEqual(historyModule.load()[1].amounts.totalFinancingCost, 43000)
  delete localStorage[historyKey]
})

g('元万切换保留分币金额和有效性，利率中的逗号不能因切换而生效', () => {
  c2Open('car', 'payment')
  page.fillSample()
  ;['200000.00495', '200000.005', '200000.01499'].forEach((value) => {
    b3Type('paymentForm', 'principal', value)
    const before = c1Copy()
    b3Tap('paymentForm', 'unit', 'wan')
    assert.strictEqual(c1Copy(), before)
    b3Tap('paymentForm', 'unit', 'yuan')
    assert.strictEqual(c1Copy(), before)
  })
  b3Type('paymentForm', 'annualRate', '1,125')
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentForm.annualRate, '1,125')
  assert.strictEqual(page.data.paymentResult.error, '月利率格式不正确')
  assert.strictEqual(page.fullSchedule.length, 0)
  b3Tap('paymentForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.paymentResult.valid, false)
  page.fillSample()
  b3Type('paymentForm', 'annualRate', '1200.000000000001')
  b3Tap('paymentForm', 'rateMode', 'monthly')
  assert.strictEqual(page.data.paymentResult.valid, false)
  b3Type('paymentForm', 'annualRate', '100.00000000000001')
  b3Tap('paymentForm', 'rateMode', 'annual')
  assert.strictEqual(page.data.paymentResult.valid, false)
  b3Type('paymentForm', 'annualRate', '3')
  b3Type('paymentForm', 'principal', '1000000000000.0001')
  b3Tap('paymentForm', 'unit', 'wan')
  assert.ok(page.data.paymentResult.error.includes('过大'))
  b3Tap('paymentForm', 'unit', 'yuan')
  assert.ok(page.data.paymentResult.error.includes('过大'))
  b3Tap('paymentForm', 'inputMode', 'price')
  b3Type('paymentForm', 'carPrice', '200000')
  b3Type('paymentForm', 'downPayment', '-0.00499')
  b3Tap('paymentForm', 'unit', 'wan')
  assert.strictEqual(page.data.paymentResult.error, '首付金额不能小于0')
  b3Tap('paymentForm', 'unit', 'yuan')
  assert.strictEqual(page.data.paymentResult.error, '首付金额不能小于0')
  b3Type('paymentForm', 'downPayment', '-0')
  b3Tap('paymentForm', 'unit', 'wan')
  assert.strictEqual(page.data.paymentForm.downPayment, '0')
  assert.strictEqual(page.data.paymentResult.valid, true)
  page.fillSample()
})

g('尾款还款计划失真不出结果，全额尾款不受普通对照表影响', () => {
  c2Open('car', 'balloon')
  page.setData({ balloonForm: { ...c2Pristine.balloonForm, principal: '100000', months: '120', balloonRatio: '50' } })
  ;['120', '150'].forEach((value) => {
    b3Type('balloonForm', 'annualRate', value)
    assert.ok(page.data.balloonResult.error.includes('无法可靠生成还款计划'))
    assert.strictEqual(page.fullSchedule.length, 0)
  })
  b3Type('balloonForm', 'balloonAmount', '100000')
  b3Type('balloonForm', 'annualRate', '240')
  assert.strictEqual(page.data.balloonResult.valid, true)
  assert.strictEqual(page.data.balloonResult.lastPayment, '120000.00')
  assert.strictEqual(page.data.balloonResult.normalMonthly, '—')
  assert.ok(c1Copy().includes('无法可靠'))
  Object.assign(page.data.balloonForm, { principal: '5100', months: '1', annualRate: '3.1' })
  b3Tap('balloonForm', 'balloonRatio', '30')
  assert.strictEqual(page.data.balloonResult.monthlyPayment, '3583.18')
  assert.strictEqual(page.data.balloonResult.lastPayment, '5113.18')
})

g('提前还款利息增加也保留负差额，违约金已知和未知都给出提示', () => {
  c2Open('home', 'prepay')
  page.setData({ prepayForm: {
    ...c2Pristine.prepayForm, unit: 'yuan', annualRate: '4.9', reduceMode: 'payment',
    principal: '1000000', months: '360', paidMonths: '0', prepayAmount: '1',
    remainingPrincipal: '1000000', remainingMonths: '360', prepayPrincipal: '1', settlementInterest: '0'
  } })
  ;['quick', 'exact'].forEach((mode) => {
    b3Tap('prepayForm', 'mode', mode)
    assert.ok(page.data.prepayResult.summaryText.includes('多支出约 0.89 元'))
    assert.strictEqual(page.data.prepayResult.netSavedNegative, true)
    b3Type('prepayForm', mode === 'quick' ? 'penaltyPercent' : 'penaltyValue', '0')
    assert.ok(c1Copy().includes('-0.89 元'))
    assert.ok(captureSchedulePdf().summary.some((line) => line.includes('-0.89 元')))
  })
})

g('62 天的账单上限和按日计息一致，首期应还按剩余计息展示', () => {
  c2Open('home', 'prepay')
  page.setData({ prepayForm: {
    ...c2Pristine.prepayForm, mode: 'exact', unit: 'yuan', annualRate: '2.51', remainingPrincipal: '153000',
    remainingMonths: '240', prepayPrincipal: '10000', settlementMode: 'daily', lastSettledDate: '2026-05-01',
    prepayDate: '2026-07-02', dayCount: 'ACT_360', penaltyValue: '0'
  } })
  page.recalculate()
  assert.strictEqual(page.data.prepayResult.accruedInterest, '661.39')
  b3Tap('prepayForm', 'settlementMode', 'statement')
  b3Type('prepayForm', 'settlementInterest', '661.39')
  assert.strictEqual(page.data.prepayResult.valid, true)
  b3Type('prepayForm', 'settlementInterest', '661.40')
  assert.ok(page.data.prepayResult.error.includes('661.39 元'))
  Object.assign(page.data.prepayForm, { annualRate: '3.6', remainingPrincipal: '100000', remainingMonths: '2', prepayPrincipal: '60000', settlementInterest: '150' })
  page.recalculate()
  const r = page.data.prepayResult
  assert.strictEqual(r.newMonthlyPayment, '40120.00')
  assert.strictEqual(page.fullSchedule[0].payment, '40060.00')
  assert.ok(r.scopeText.includes('整期') && r.scopeText.includes('40060.00 元'))
  assert.ok(captureSchedulePdf().summary.join('').includes(r.scopeText))
})

g('零息组合贷不宣称递减，LPR 原始利率和执行利率在复制和导出时可核对', () => {
  c2Open('home', 'combo')
  page.fillSample()
  b3Tap('comboForm', 'method', 'equalPrincipal')
  b3Type('comboForm', 'commercialRate', '0')
  b3Type('comboForm', 'fundRate', '0')
  assert.ok(!page.data.comboResult.summaryText.includes('递减'))
  b3Type('comboForm', 'commercialPrincipal', '99.9999')
  assert.strictEqual(page.data.comboResult.primaryPayment, '3888.89')
  assert.strictEqual(page.data.comboResult.lastPayment, '3888.88')
  assert.ok(!page.data.comboResult.summaryText.includes('递减'))
  c2Open('home', 'lpr')
  page.fillSample()
  b3Type('lprForm', 'initialLpr', '3.1')
  b3Type('lprForm', 'spreadBps', '0')
  b3Type('lprForm', 'scenarioLpr', '3.104')
  assert.strictEqual(page.data.lprResult.scenarioRate, '3.104%')
  const summary = captureSchedulePdf().summary
  ;['当前 LPR：3.1%', '调整后 LPR：3.104%', '第 13 期起情景利率：3.104%'].forEach((line) => {
    assert.ok(c1Copy().includes(line))
    assert.ok(summary.includes(line))
  })
  b3Type('lprForm', 'spreadBps', '1,125')
  assert.strictEqual(page.data.lprResult.error, '合同加点格式不正确')
})

g('导出锁生效后不再生成两类 PDF', () => {
  c2Open('home', 'payment')
  page.fillSample()
  readyQuote()
  page.exportingPdf = true
  try {
    assert.strictEqual(Boolean(captureSchedulePdf()), false)
    assert.strictEqual(Boolean(captureQuotePdf()), false)
  } finally {
    page.exportingPdf = false
  }
})

g('打开 PDF 仅通过 complete 报告失败时，提示并清理本次文件', () => {
  const original = wx.openDocument
  const count = removedFilePaths.length
  try {
    wx.openDocument = (options) => options.complete({ errMsg: 'openDocument:fail' })
    page.exportQuoteReport()
    assert.strictEqual(toastOptions.title, '打开PDF失败')
    assert.deepStrictEqual(removedFilePaths.slice(count), [writtenFile.filePath])
    assert.strictEqual(page.exportingPdf, false)
  } finally {
    wx.openDocument = original
  }
})

assert.deepStrictEqual(gFailures, [])

console.log('page checks passed')
