const loan = require('../../utils/loan')
const pdf = require('../../utils/pdf')
const history = require('../../utils/history')

function money(value) {
  return loan.formatMoney(value)
}

function percent(value, digits) {
  return loan.formatPercent(value, digits || 2)
}

function monthLabel(startYm, monthIndex) {
  if (!startYm) return String(monthIndex)
  const parts = startYm.split('-')
  const total = Number(parts[0]) * 12 + (Number(parts[1]) - 1) + (monthIndex - 1)
  const y = Math.floor(total / 12)
  const m = (total % 12) + 1
  return y + '-' + (m < 10 ? '0' + m : m)
}

class ScheduleRow {
  constructor(source, startYm, shift) {
    this.month = source.month + shift
    this.label = monthLabel(startYm, this.month)
    this.source = source
  }

  get payment() {
    return money(this.source.payment)
  }

  get principal() {
    return money(this.source.principal)
  }

  get interest() {
    return money(this.source.interest)
  }

  get balance() {
    return money(this.source.balance)
  }
}

// offset：提前还款快速估算的新计划从第 1 期编号，传已还期数后按原合同期序和首期年月排月份。
function schedulePreview(schedule, startYm, offset) {
  const shift = offset || 0
  return (schedule || []).filter(function (row) {
    return row.payment || row.principal || row.interest || row.balance
  }).map(function (row) {
    return new ScheduleRow(row, startYm, shift)
  })
}

// 剪切板是隐私接口：后台未声明或用户拒绝授权时会失败，微信不会自己提示。
function copyToClipboard(data) {
  wx.setClipboardData({
    data: data || '',
    fail: function () {
      wx.showToast({ title: '复制失败，请检查隐私授权', icon: 'none' })
    }
  })
}

// 右上角胶囊按钮的位置（px）；读不到时返回 null，头部退回 CSS 里的 72rpx + 安全区留白。
function menuButtonRect() {
  if (typeof wx === 'undefined' || !wx || typeof wx.getMenuButtonBoundingClientRect !== 'function') return null
  try {
    const rect = wx.getMenuButtonBoundingClientRect()
    return rect && rect.bottom > 0 ? rect : null
  } catch (error) {
    return null
  }
}

// 自定义头部的内容至少落在胶囊下方 8px，同时不少于原来的 72rpx + 安全区。
function headerSafeStyle(rect) {
  return rect ? `padding-top: max(calc(72rpx + env(safe-area-inset-top)), ${Math.ceil(rect.bottom + 8)}px);` : ''
}

function isSinglePageMode() {
  if (typeof wx === 'undefined' || !wx || typeof wx.getLaunchOptionsSync !== 'function') return false
  try {
    const options = wx.getLaunchOptionsSync()
    return Boolean(options) && options.scene === 1154
  } catch (error) {
    return false
  }
}

function exportedPdfFiles(files) {
  return (files || []).filter(function (file) {
    return /^loan-(?:quote|schedule)-\d+\.pdf$/.test(file)
  })
}

function hasRecoverableQuoteHistory(state) {
  const result = state || history.inspect()
  return ['invalidData', 'incompatibleData', 'incompatibleItem'].indexOf(result.error) >= 0
}

const HISTORY_READ_FAILED_TEXT = '本机历史暂时无法读取，请稍后重试'

// 读取失败只是暂时读不到（原数据还在）；数据损坏或版本不兼容时已阻止覆盖。
function historyErrorText(error, fallback) {
  if (error === 'readFailed') return HISTORY_READ_FAILED_TEXT
  if (error === 'confirmationRequired') return '本机记录已变化，请重新保存'
  if (hasRecoverableQuoteHistory({ error })) return '本机历史数据异常，已阻止覆盖'
  return fallback
}

const SCHEDULE_PRECISION_ERROR = '当前金额、利率和期数组合无法可靠生成还款计划，请核对输入'

function methodName(method) {
  if (method === 'equalPrincipal') return '等额本金'
  if (method === 'interestOnly') return '先息后本'
  return '等额本息'
}

function actualStructureName(structure) {
  if (structure === 'equalPrincipal') return '等额本金'
  if (structure === 'balloon') return '尾款贷'
  if (structure === 'interestOnly') return '先息后本'
  return '等额月供'
}

function multipleText(value) {
  return loan.round(value, 2).toFixed(2) + ' 倍'
}

function rateLabel(mode) {
  return mode === 'monthly' ? '月利率' : '年化'
}

function rateUnit() {
  return '%'
}

// 口径换算与 rateModeSwitchPatch 同精度（年化 10 位、月 12 位），去掉浮点噪声（0.2875 × 12 = 3.4499999999999997）：
// 同一利率无论按年化还是按月填写，交给引擎的都是同一个数，逐期按分舍入的结果完全一致。
function asAnnualRate(value, mode) {
  const n = numberOrZero(value)
  return mode === 'monthly' ? loan.round(n * 12, 10) : n
}

function asMonthlyFlatRate(value, mode) {
  const n = numberOrZero(value)
  return mode === 'annual' ? loan.round(n / 12, 12) : n
}

function asMonthlyRatePercent(value, mode) {
  const n = numberOrZero(value)
  return mode === 'annual' ? n / 12 : n
}

function rateText(value, mode) {
  return `${rateLabel(mode)}：${numberText(value)}${rateUnit(mode)}`
}

function claimedRateText(value, mode) {
  return `对外${mode === 'monthly' ? '月息' : '年化'}：${numberText(value)}%`
}

function amount(value, unit) {
  const n = numberOrZero(value)
  if (unit !== 'wan') return loan.round(n, 2)
  const parts = String(n).split('e')
  return loan.round(Number(parts[0] + 'e' + (Number(parts[1] || 0) + 4)), 2)
}

function ratioAmount(base, ratioPercent) {
  return Math.round(Math.round(loan.round(base, 2) * 100) * ratioPercent / 100) / 100
}

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === ''
}

function rawNumber(value) {
  if (isBlank(value)) return NaN
  let text = String(value).trim()
  if (/^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text)) text = text.replace(/,/g, '')
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN
}

function numberOrZero(value) {
  const n = rawNumber(value)
  return Number.isFinite(n) ? n : 0
}

function plainNumber(n, digits) {
  const text = String(n)
  return text.indexOf('e') < 0 ? text : n.toFixed(digits).replace(/\.?0+$/, '')
}

function numberText(value) {
  const n = rawNumber(value)
  return Number.isFinite(n) ? plainNumber(n, 12) : '0'
}

function editableNumber(value) {
  if (!Number.isFinite(value)) return ''
  return plainNumber(loan.round(value, 8), 8)
}

function convertUnitValue(value, fromUnit, toUnit) {
  if (isBlank(value) || fromUnit === toUnit) return value
  const n = rawNumber(value)
  if (!Number.isFinite(n) || n < 0) return value
  if (n === 0) return '0'
  const [whole, fraction = ''] = String(value).trim().replace(/[+,]/g, '').split('.')
  const digits = '0000' + whole + fraction + '0000'
  const point = whole.length + (fromUnit === 'yuan' ? 0 : 8)
  const integer = digits.slice(0, point).replace(/^0+/, '') || '0'
  const decimal = digits.slice(point).replace(/0+$/, '')
  return decimal ? integer + '.' + decimal : integer
}

const UNIT_AMOUNT_FIELDS = {
  paymentForm: ['principal', 'carPrice', 'downPayment'],
  comboForm: ['commercialPrincipal', 'fundPrincipal'],
  actualForm: ['principal', 'totalInterest', 'upfrontFee', 'balloonAmount'],
  flatForm: ['principal'],
  balloonForm: ['principal', 'balloonAmount'],
  // 账单应计利息、账单模式的固定违约金只有几百到几千元、照结清试算单按元抄，永远按元，不随万/元切换。
  prepayForm: [
    'principal', 'prepayAmount', 'penaltyAmount', 'currentBalance',
    'remainingPrincipal', 'prepayPrincipal'
  ],
  lprForm: ['principal']
}

function unitSwitchPatch(formName, form, newUnit) {
  const oldUnit = form.unit || 'yuan'
  const patch = { [`${formName}.unit`]: newUnit }
  ;(UNIT_AMOUNT_FIELDS[formName] || []).forEach(function (field) {
    patch[`${formName}.${field}`] = convertUnitValue(form[field], oldUnit, newUnit)
  })
  return patch
}

// 切换“年化%/月利率%”时换算已填利率（年化 ÷12 ↔ 月 ×12），保持实际利率不变，思路同 unitSwitchPatch。
// 标注利率口径（claimedRateMode）是在声明合同写法，不在这里换算。
const RATE_MODE_FIELDS = {
  paymentForm: ['annualRate'],
  comboForm: ['commercialRate', 'fundRate'],
  budgetForm: ['annualRate'],
  flatForm: ['monthlyFlatRate'],
  balloonForm: ['annualRate'],
  prepayForm: ['annualRate']
}

function rateModeSwitchPatch(formName, form, newMode) {
  const patch = { [`${formName}.rateMode`]: newMode }
  // 原口径未知时只记新口径、不换算，避免按 12 倍误改。
  if (!form.rateMode || form.rateMode === newMode) return patch
  ;(RATE_MODE_FIELDS[formName] || []).forEach(function (field) {
    const rate = parseNumberField(form[field], '', { noGrouping: true, min: 0 })
    if (!rate.valid) return
    const n = rate.value
    const converted = newMode === 'monthly' ? n / 12 : n * 12
    // 月利率保留 12 位、年化保留 10 位：3.1 → 0.258333333333 → 3.1 原样往返，且按分计息的明细与原口径一致
    // （只留 8 位时 4.9% 切到月利率，100 万 360 期总利息会差几分钱）。
    patch[`${formName}.${field}`] = n > rateLimit(form.rateMode).max
      ? String(converted)
      : plainNumber(loan.round(converted, newMode === 'monthly' ? 12 : 10), 12)
  })
  return patch
}

// 页面金额上限（元），与 utils/history.js 金额白名单上限保持一致。
const MAX_AMOUNT_YUAN = 1e12
const MAX_MONTHLY_RATE_PERCENT = 100
const MAX_ANNUAL_EFFECTIVE_RATE = 100
const RATE_CHECK_NOTE = '，请核对是否漏了小数点，或把金额填到了这一格'

function rateLimit(mode) {
  return {
    min: 0,
    max: mode === 'monthly' ? MAX_MONTHLY_RATE_PERCENT : MAX_MONTHLY_RATE_PERCENT * 12,
    maxNote: '%' + RATE_CHECK_NOTE,
    noGrouping: true
  }
}

function parseNumberField(value, label, options) {
  options = options || {}
  if (isBlank(value)) {
    // 空着还没填：提示，不是报错
    return { valid: false, error: `请输入${label}`, level: 'hint' }
  }
  const subject = /[A-Za-z0-9]$/.test(label) ? label + ' ' : label
  const n = rawNumber(value)
  if (!Number.isFinite(n) || (options.noGrouping && String(value).indexOf(',') >= 0)) {
    return { valid: false, error: `${subject}格式不正确`, level: 'error' }
  }
  if (options.integer && !Number.isInteger(n)) {
    return { valid: false, error: `${subject}必须是整数`, level: 'error' }
  }
  if (options.min !== undefined && n < options.min) {
    return { valid: false, error: `${subject}不能小于${options.min}`, level: 'error' }
  }
  if (options.max !== undefined && n > options.max) {
    return { valid: false, error: `${subject}不能大于${options.max}${options.maxNote || ''}`, level: 'error' }
  }
  const yuan = n * (options.unit === 'wan' ? 10000 : 1)
  // 所有数字字段按元换算后不超过 1 万亿（与本机历史金额白名单上限一致），再大基本是单位填错，
  // 分币合计也会超出安全整数范围。利率、期数等字段远小于此，不受影响。
  if (yuan > MAX_AMOUNT_YUAN) {
    return { valid: false, error: `${subject}过大，请核对单位（上限 1 万亿元）`, level: 'error' }
  }
  // 金额按分入账：换成元后不足 1 分就是 0（按万填写的字段要传 unit）。
  if (options.positive && !(loan.round(yuan, 2) > 0)) {
    return { valid: false, error: `${subject}必须大于0`, level: 'error' }
  }
  return { valid: true, value: n }
}

function parseOptionalNumber(value, label, options) {
  if (isBlank(value)) return { valid: true, empty: true, value: 0 }
  return parseNumberField(value, label, options)
}

function invalidCopy(context, error) {
  return context.concat([`无法计算：${error}`]).join('\n')
}

function engineErrorText(error) {
  if (error === 'invalidNetPrincipal') return '前置费用必须小于贷款本金'
  if (error === 'insufficientCashflow') return '按填写的还款金额，全部还完还不到贷款本金，请核对本金、还款金额和期数'
  if (error === 'invalidPrincipal') return '贷款本金必须大于0'
  if (error === 'invalidCashflow') return '每期还款不能全是 0，请核对填写的还款金额'
  if (error === 'rateOutOfRange') return '当前现金流的利率超出可计算范围'
  if (error === 'rateTooHigh') return '反推利率异常偏高，请核对本金、还款金额和单位'
  if (error === 'invalidMonths') return '还款期数不正确'
  if (error === 'invalidAnnualRate') return '合同利率不正确'
  if (error === 'invalidPurposeFunding') return '实际用于购车的贷款金额不正确'
  if (error === 'fundingExceedsLandedCost') return '实际用于购车的贷款金额不能超过分期落地价（车价减优惠，加税费、保险、上牌和必选装）'
  if (error === 'invalidVehiclePrice') return '车辆价格必须大于0'
  if (error === 'invalidDiscount') return '优惠金额不能超过车辆价格'
  if (error === 'invalidTotalRepayment') return '合同总还款不能低于实际用于购车的贷款金额'
  if (error === 'invalidFinancingWithoutFunding') return '填写融资费用前，请先填写实际用于购车的贷款金额'
  if (error === 'invalidUpfrontFeePayment') return '请选择前置费用的支付方式'
  if (error === 'deductedFeeExceedsFundingGap') return '从放款中代扣的前置费用不能超过贷款金额与实际用途金额的差额'
  if (error === 'deductedFeeNotInContract') return '从放款中代扣的前置费用未计入合同总还款，请核对合同总还款金额'
  if (error === 'invalidRatePath') return 'LPR 情景参数不完整或顺序不正确'
  if (error === 'invalidSpreadBps') return 'LPR 加点数不正确'
  if (error === 'invalidRemainingPrincipal') return '当前剩余本金必须大于0'
  if (error === 'remainingBalanceExceedsPrincipal') return '当前剩余本金不能超过原贷款本金'
  if (error === 'invalidRemainingMonths') return '剩余期数不正确'
  if (error === 'invalidPrepayPrincipal') return '提前归还本金必须大于0'
  if (error === 'prepayExceedsBalance') return '提前归还本金不能超过剩余本金'
  if (error === 'missingAccrualDate') return '请输入最近结息日和提前还款日，或改填账单应计利息'
  if (error === 'invalidAccrualDate') return '提前还款日不能早于最近结息日'
  if (error === 'accrualPeriodTooLong') return '计息区间超过两个月，请核对最近结息日；有逾期或跳期时请以最新账单为准'
  if (error === 'invalidSettlementInterest') return '账单应计利息不正确'
  if (error === 'invalidPenalty' || error === 'invalidPenaltyType') return '违约金规则不正确'
  if (error === 'unsupportedLoanState') return '有逾期、欠款或跳期时，请以最新账单为准'
  if (error === 'unsupportedRatePath') return '浮动利率贷款请以最新还款计划为准，暂不能做账单/按日测算'
  if (error === 'unsupportedMethod') return '该还款结构暂不支持这项账单/按日测算'
  if (error === 'unreliableSchedule') return SCHEDULE_PRECISION_ERROR
  if (error === 'paymentInsufficient') return '当前月供不足以在剩余期数内还清，请核对账单'
  if (error === 'loanAlreadyPaidOff') return '贷款已按填写期数还清，无需提前还款'
  if (error === 'paymentTermMismatch') return '按当前自定义还款额会提前结清，与剩余期数不一致'
  if (error === 'unsupportedCustomPayment') return '当前还款方式不支持这类自定义还款额'
  return '当前输入无法完成计算'
}

const LOAN_TYPES = [
  { value: 'car', label: '车贷' },
  { value: 'home', label: '房贷' }
]

const TERM_OPTIONS = {
  car: [
    { value: '12', label: '12期' },
    { value: '24', label: '24期' },
    { value: '36', label: '36期' },
    { value: '48', label: '48期' },
    { value: '60', label: '60期' }
  ],
  home: [
    { value: '60', label: '5年' },
    { value: '120', label: '10年' },
    { value: '240', label: '20年' },
    { value: '360', label: '30年' }
  ]
}

const TOOL_OPTIONS = {
  car: [
    { value: 'payment', label: '算月供' },
    { value: 'actual', label: '折算利率' },
    { value: 'flat', label: '平息换算' },
    { value: 'balloon', label: '尾款贷' },
    { value: 'carCost', label: '落地总价' }
  ],
  home: [
    { value: 'payment', label: '算月供' },
    { value: 'combo', label: '组合贷' },
    { value: 'budget', label: '反推本金' },
    { value: 'prepay', label: '提前还款' },
    { value: 'lpr', label: 'LPR情景' }
  ]
}

// 房贷按现行首套/二套最低首付 15%/25% 给快捷档位；车贷保持原档位。
const DOWN_RATIO_OPTIONS = {
  car: ['20', '30', '40', '50'],
  home: ['15', '20', '25', '30']
}

function paymentMonthLimit(loanType) {
  return loanType === 'car' ? 120 : 600
}

// 与 utils/loan.js 的按日计息上限一致：单期计息最长 62 天。
const MAX_ACCRUAL_DAYS = 62

// 计息口径按按钮上的写法展示，不露出引擎内部值。
const DAY_COUNT_LABELS = { ACT_365F: 'ACT/365F', ACT_360: 'ACT/360', '30_360': '30/360' }

const SCHEDULE_PREVIEW_LIMIT = 12

const TOOL_HINTS = {
  payment: '算每月还多少、一共多少利息。',
  actual: '已有合同月供时，按还款现金流折算利率；销售报“月息”时也可用。',
  flat: '销售说“月息 0.xx%”且按原始本金全期计费时用这里。',
  balloon: '低月供加大尾款方案，可对比普通等额本息。',
  combo: '商贷+公积金一起算；两边默认同期限、同还款方式。',
  budget: '按每月最多能还多少，反推大概能贷多少；不等于审批额度。',
  prepay: '可先做快速估算；拿到剩余本金和账单应计利息后可做账单/按日估算。',
  carCost: '把全款价、分期价、税费、保险、必选装和融资费用一起摊开看。',
  lpr: '手动填合同加点和假设 LPR，查看重定价后的月供情景；不是实时利率查询。'
}

const FORM_CHOICE_FIELDS = [
  'unit', 'rateMode', 'method', 'inputMode', 'mode', 'reduceMode', 'penaltyMode', 'settlementMode',
  'dayCount', 'penaltyType', 'paymentStructure', 'claimedRateMode', 'upfrontFeePayment'
]

function buildSampleForms(loanType) {
  if (loanType === 'home') {
    return {
      paymentForm: {
        principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual',
        method: 'equalInstallment', unit: 'wan', inputMode: 'loan',
        carPrice: '', downRatio: '', downPayment: ''
      },
      comboForm: {
        commercialPrincipal: '80', commercialRate: '3.45', fundPrincipal: '40', fundRate: '2.85',
        years: '30', rateMode: 'annual', method: 'equalInstallment', unit: 'wan'
      },
      budgetForm: {
        monthlyBudget: '8000', months: '360', annualRate: '3.1',
        rateMode: 'annual', method: 'equalInstallment'
      },
      prepayForm: {
        principal: '100', months: '360', annualRate: '3.1', rateMode: 'annual',
        paidMonths: '36', prepayAmount: '10', method: 'equalInstallment',
        currentBalance: '', reduceMode: 'term', penaltyMode: 'percent',
        penaltyPercent: '', penaltyAmount: '', unit: 'wan', mode: 'quick',
        // 账单结息示例：同一笔贷款已还 36 期后的账单余额；应计利息按元。
        remainingPrincipal: '93.64', remainingMonths: '324', prepayPrincipal: '10',
        settlementMode: 'statement', settlementInterest: '1193', lastSettledDate: '2026-10-20',
        prepayDate: '2026-11-04', dayCount: 'ACT_365F', penaltyType: 'percentOfPrepay', penaltyValue: ''
      },
      lprForm: {
        principal: '100', months: '360', initialLpr: '3.6', spreadBps: '-30',
        repriceMonth: '13', scenarioLpr: '3.3', method: 'equalInstallment', unit: 'wan'
      }
    }
  }
  return {
    paymentForm: {
      principal: '200000', months: '36', annualRate: '13.14', rateMode: 'annual',
      method: 'equalInstallment', unit: 'yuan', inputMode: 'loan',
      carPrice: '', downRatio: '', downPayment: ''
    },
    actualForm: {
      principal: '200000', months: '36', monthlyPayment: '6750', totalInterest: '',
      inputMode: 'payment', paymentStructure: 'equalPayment', balloonAmount: '',
      upfrontFee: '', claimedMonthlyRate: '0.59', claimedRateMode: 'monthly', unit: 'yuan'
    },
    flatForm: {
      principal: '200000', months: '36', monthlyFlatRate: '0.59',
      rateMode: 'monthly', unit: 'yuan'
    },
    balloonForm: {
      principal: '200000', months: '36', annualRate: '13.14', rateMode: 'annual',
      balloonRatio: '40', balloonAmount: '', unit: 'yuan'
    },
    carCostForm: {
      cashVehiclePrice: '200000', installmentVehiclePrice: '205000',
      discount: '5000', purchaseTax: '10000', insurance: '6000', registrationFee: '1000',
      requiredOptions: '3000', purposeFunding: '150000', totalRepayment: '166000',
      upfrontFee: '3000', periodicFee: '0', upfrontFeePayment: 'deducted',
      installmentDiscount: '', installmentInsurance: '', installmentRequiredOptions: ''
    }
  }
}

function amountHintText(yuanValue, unit) {
  if (!Number.isFinite(yuanValue) || yuanValue < 0) return ''
  // 提示是“约”，万也固定两位小数，和元的显示精度风格一致。
  if (unit === 'wan') return loan.round(yuanValue / 10000, 2).toFixed(2) + ' 万'
  return money(yuanValue) + ' 元'
}

function downRatioAmountHint(form) {
  if (!form || form.inputMode !== 'price' || !form.downRatio || isBlank(form.carPrice)) return ''
  const price = amount(form.carPrice, form.unit)
  const ratio = rawNumber(form.downRatio)
  if (!(price > 0) || !Number.isFinite(ratio)) return ''
  const down = ratioAmount(price, ratio)
  return '按比例约 ' + amountHintText(down, form.unit)
}

function balloonRatioAmountHint(form) {
  if (!form || !form.balloonRatio || isBlank(form.principal)) return ''
  const principal = amount(form.principal, form.unit)
  const ratio = rawNumber(form.balloonRatio)
  if (!(principal > 0) || !Number.isFinite(ratio)) return ''
  const balloon = ratioAmount(principal, ratio)
  // 尾款比例的基数是贷款本金（不是车价），提示里写明。
  return '按贷款本金的 ' + form.balloonRatio + '% 约 ' + amountHintText(balloon, form.unit)
}

function sliceScheduleDisplay(rows) {
  const list = rows || []
  return {
    full: list,
    display: list.slice(0, SCHEDULE_PREVIEW_LIMIT).map(function (row) {
      return {
        month: row.month,
        label: row.label,
        payment: row.payment,
        principal: row.principal,
        interest: row.interest,
        balance: row.balance
      }
    }),
    total: list.length,
    truncated: list.length > SCHEDULE_PREVIEW_LIMIT
  }
}

// 聊天卡片封面按 5:4 显示；朋友圈封面用方形 logo。
const SHARE_INFO = {
  title: '云鑫真实贷款计算器',
  path: '/pages/index/index',
  imageUrl: '/assets/share-cover.png'
}
const SHARE_TIMELINE_IMAGE = '/assets/logo.png'

function optionLabel(list, value) {
  const hit = list.find(function (item) {
    return item.value === value
  })
  return hit ? hit.label : ''
}

const QUOTE_STRUCTURES = ['equalPayment', 'equalPrincipal', 'balloon', 'interestOnly']

function quotePaymentLabel(structure) {
  if (structure === 'interestOnly') return '每期利息'
  if (structure === 'equalPrincipal') return '首月还款'
  return '每期还款'
}

function quotePurposeLabel(value) {
  return value === 'home' ? '买房' : '买车'
}

function quoteOverviewText(form) {
  form = form || {}
  const amountPart = function (label, value) {
    const n = rawNumber(value)
    return Number.isFinite(n) ? `${label} ${money(n)} 元` : ''
  }
  const months = rawNumber(form.months)
  return [
    amountPart('本金', form.principal),
    Number.isFinite(months) ? `${months} 期` : '',
    amountPart(quotePaymentLabel(form.structure), form.monthlyPayment),
    form.structure === 'balloon' ? amountPart('尾款', form.balloonAmount) : ''
  ].filter(Boolean).join(' · ')
}

function formatHistoryTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '刚刚'
  const pad = function (n) { return n < 10 ? '0' + n : String(n) }
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

function defaultQuoteMonths(purpose) {
  if (purpose === 'home') return '360'
  if (purpose === 'car') return '36'
  return ''
}

function createQuoteForm(purpose) {
  const safePurpose = purpose === 'car' || purpose === 'home' ? purpose : ''
  return {
    purpose: safePurpose,
    principal: '',
    months: defaultQuoteMonths(safePurpose),
    structure: 'equalPayment',
    monthlyPayment: '',
    balloonAmount: '',
    feeStatus: 'unknown',
    upfrontFee: '',
    periodicFee: '',
    claimedRate: '',
    claimedRateMode: 'annual',
    prepayKnown: ''
  }
}

function signedNumberField(value, label, options) {
  options = options || {}
  if (isBlank(value)) return { valid: false, error: `请输入${label}`, level: 'hint' }
  const n = rawNumber(value)
  if (!Number.isFinite(n) || String(value).includes(',')) return { valid: false, error: `${label}格式不正确`, level: 'error' }
  if (options.integer && !Number.isInteger(n)) return { valid: false, error: `${label}必须是整数`, level: 'error' }
  if (options.min !== undefined && n < options.min) return { valid: false, error: `${label}不能小于${options.min}`, level: 'error' }
  if (options.max !== undefined && n > options.max) return { valid: false, error: `${label}不能大于${options.max}`, level: 'error' }
  return { valid: true, value: n }
}

Page({
  data: {
    appVersion: '',
    screenMode: 'home',
    headerStyle: '',
    singlePageMode: false,
    quoteStep: 1,
    quoteSelectedPurpose: '',
    quoteForm: createQuoteForm(),
    quoteResult: {},
    quoteError: '',
    quoteErrorStep: 0,
    quoteHistory: [],
    quoteHistoryId: '',
    // 打开或保存这份历史报告时的签名；当前表单签名相同才覆盖原记录，否则新建。
    quoteHistorySignature: '',
    quoteHistoryRecovery: false,
    quoteHistoryReadFailed: false,
    quoteComparisons: [],
    quoteComparisonStash: [],
    loanTypeList: LOAN_TYPES,
    loanType: 'car',
    termOptionList: TERM_OPTIONS.car,
    toolList: TOOL_OPTIONS.car,
    activeTool: 'payment',
    downRatioOptions: DOWN_RATIO_OPTIONS.car,
    balloonRatioOptions: ['30', '40', '50'],
    paymentForm: {
      principal: '',
      months: '',
      annualRate: '',
      rateMode: 'annual',
      method: 'equalInstallment',
      unit: 'yuan',
      inputMode: 'loan',
      carPrice: '',
      downRatio: '',
      downPayment: ''
    },
    comboForm: {
      commercialPrincipal: '',
      commercialRate: '',
      fundPrincipal: '',
      fundRate: '',
      years: '',
      rateMode: 'annual',
      method: 'equalInstallment',
      unit: 'wan'
    },
    budgetForm: {
      monthlyBudget: '',
      months: '',
      annualRate: '',
      rateMode: 'annual',
      method: 'equalInstallment'
    },
    actualForm: {
      principal: '',
      months: '',
      monthlyPayment: '',
      totalInterest: '',
      inputMode: 'payment',
      paymentStructure: 'equalPayment',
      balloonAmount: '',
      upfrontFee: '',
      claimedMonthlyRate: '',
      claimedRateMode: 'monthly',
      unit: 'yuan'
    },
    flatForm: {
      principal: '',
      months: '',
      monthlyFlatRate: '',
      rateMode: 'monthly',
      unit: 'yuan'
    },
    balloonForm: {
      principal: '',
      months: '',
      annualRate: '',
      rateMode: 'annual',
      balloonRatio: '',
      balloonAmount: '',
      unit: 'yuan'
    },
    prepayForm: {
      mode: 'quick',
      principal: '',
      months: '',
      annualRate: '',
      rateMode: 'annual',
      paidMonths: '',
      prepayAmount: '',
      method: 'equalInstallment',
      currentBalance: '',
      reduceMode: 'term',
      penaltyMode: 'percent',
      penaltyPercent: '',
      penaltyAmount: '',
      remainingPrincipal: '',
      remainingMonths: '',
      prepayPrincipal: '',
      settlementMode: 'statement',
      settlementInterest: '',
      lastSettledDate: '',
      prepayDate: '',
      dayCount: 'ACT_365F',
      penaltyType: 'percentOfPrepay',
      penaltyValue: '',
      unit: 'wan'
    },
    // 落地总价没有万/元切换，界面写死“元”，计算也只按元。
    carCostForm: {
      cashVehiclePrice: '',
      installmentVehiclePrice: '',
      discount: '',
      purchaseTax: '',
      insurance: '',
      registrationFee: '',
      requiredOptions: '',
      purposeFunding: '',
      totalRepayment: '',
      upfrontFee: '',
      periodicFee: '',
      upfrontFeePayment: 'deducted',
      installmentDiscount: '',
      installmentInsurance: '',
      installmentRequiredOptions: ''
    },
    lprForm: {
      principal: '',
      months: '',
      initialLpr: '',
      spreadBps: '',
      repriceMonth: '',
      scenarioLpr: '',
      method: 'equalInstallment',
      unit: 'wan'
    },
    paymentResult: {},
    comboResult: {},
    budgetResult: {},
    actualResult: {},
    flatResult: {},
    balloonResult: {},
    prepayResult: {},
    carCostResult: {},
    lprResult: {},
    scheduleStartYm: '',
    activeScheduleDisplay: [],
    scheduleTotalCount: 0,
    scheduleTruncated: false,
    toolHint: TOOL_HINTS.payment,
    downRatioAmountHint: '',
    balloonRatioAmountHint: ''
  },

  onLoad() {
    const app = typeof getApp === 'function' ? getApp() : null
    const appVersion = app && app.globalData && app.globalData.version
    if (appVersion) this.setData({ appVersion })
    const singlePageMode = isSinglePageMode()
    this.menuRect = singlePageMode ? null : menuButtonRect()
    this.setData({ singlePageMode, headerStyle: headerSafeStyle(this.menuRect) })
    if (!singlePageMode) this.enableShareMenus()
    this.setData(this.quoteHistoryData())
    this.recalculate()
  },

  enableShareMenus() {
    if (!wx.showShareMenu) return
    wx.showShareMenu({
      menus: ['shareAppMessage', 'shareTimeline']
    })
  },

  quoteHistoryRows(items) {
    return (items || []).map((item) => {
      let rate = rawNumber(item.form && item.form.annualEffectiveRate)
      if (item.tool === 'quote' && /\.\d{2}5$/.test(String(rate))) {
        const result = this.buildQuoteResult(Object.assign({}, item.form, { purpose: item.loanType }))
        if (result.valid) rate = result.raw.annualEffectiveRate * 100
      }
      const cost = item.amounts && Number(item.amounts.totalFinancingCost)
      const feeStatus = item.form && item.form.feeStatus
      const feeInputRecorded = item.form &&
        Object.prototype.hasOwnProperty.call(item.form, 'upfrontFee') &&
        Object.prototype.hasOwnProperty.call(item.form, 'periodicFee')
      const feesConfirmed = feeStatus === 'none' || (feeStatus === 'known' && feeInputRecorded)
      return {
        id: item.id,
        purpose: item.loanType,
        createdAt: formatHistoryTime(item.createdAt),
        overviewText: quoteOverviewText(item.form),
        summaryText: item.summary || '已保存的报价体检',
        rateLabel: feesConfirmed ? '复利年化' : '复利年化下限',
        costLabel: feesConfirmed ? '已录入成本' : '已录入成本下限',
        annualEffectiveRate: Number.isFinite(rate)
          ? (feesConfirmed ? '' : '≥') + percent(rate / 100, 2)
          : '未记录',
        totalFinancingCost: Number.isFinite(cost) ? (feesConfirmed ? '' : '≥') + money(cost) + ' 元' : '未记录'
      }
    })
  },

  quoteHistoryData() {
    const state = history.inspect()
    return {
      quoteHistory: this.quoteHistoryRows(state.items),
      quoteHistoryRecovery: hasRecoverableQuoteHistory(state),
      quoteHistoryReadFailed: state.error === 'readFailed'
    }
  },

  scrollToTop() {
    this.setStatusBarDark(false)
    if (typeof wx === 'undefined' || !wx || typeof wx.pageScrollTo !== 'function') return
    wx.pageScrollTo({ scrollTop: 0 })
  },

  // 自定义导航下状态栏是白字；深色头部滚出状态栏后改黑字，回到头部再改回白字。
  // 头部底边按屏幕各量一次（.screen-hero），之后滚动只比数字，状态不变时不调接口。
  onPageScroll(event) {
    const scrollTop = (event && event.scrollTop) || 0
    const limit = this.statusBarLimit
    if (limit && limit.screen === this.data.screenMode) {
      this.setStatusBarDark(scrollTop > limit.scrollTop)
      return
    }
    this.measureStatusBarLimit()
  },

  measureStatusBarLimit() {
    if (this.statusBarMeasuring || typeof this.createSelectorQuery !== 'function') return
    this.statusBarMeasuring = true
    const screen = this.data.screenMode
    this.createSelectorQuery().select('.screen-hero').boundingClientRect().selectViewport().scrollOffset().exec((res) => {
      this.statusBarMeasuring = false
      const hero = res && res[0]
      const viewport = res && res[1]
      if (!hero || !viewport || screen !== this.data.screenMode) return
      const scrollTop = viewport.scrollTop || 0
      // 胶囊顶边约等于状态栏底边；读不到胶囊时按头部完全滚出再切换。
      const statusBottom = this.menuRect ? this.menuRect.top : 0
      this.statusBarLimit = { screen, scrollTop: hero.bottom + scrollTop - statusBottom }
      this.setStatusBarDark(scrollTop > this.statusBarLimit.scrollTop)
    })
  },

  setStatusBarDark(dark) {
    if (this.data.singlePageMode || Boolean(this.statusBarDark) === dark) return
    this.statusBarDark = dark
    if (typeof wx === 'undefined' || !wx || typeof wx.setNavigationBarColor !== 'function') return
    wx.setNavigationBarColor({ frontColor: dark ? '#000000' : '#ffffff', backgroundColor: dark ? '#ffffff' : '#031132' })
  },

  transitionQuoteStep(quoteStep, patch) {
    this.setData(Object.assign({
      quoteStep,
      quoteError: '',
      quoteErrorStep: 0
    }, patch || {}), () => this.scrollToTop())
  },

  startNewQuote() {
    this.quoteFormMonthsEdited = false
    this.setData({
      screenMode: 'quote',
      quoteStep: 1,
      quoteSelectedPurpose: '',
      quoteForm: createQuoteForm(),
      quoteResult: {},
      quoteHistoryId: '',
      quoteError: '',
      quoteErrorStep: 0
    }, () => this.scrollToTop())
  },

  // 第 2、3 步离开的报价还没出结果，算“未完成”；第 1 步和已出结果的报价不算。
  unfinishedQuotePurpose() {
    const step = Number(this.data.quoteStep || 1)
    const purpose = (this.data.quoteForm || {}).purpose
    return (purpose === 'car' || purpose === 'home') && (step === 2 || step === 3) ? purpose : ''
  },

  // 未完成的报价回来时接着填；否则新建。
  startQuickCalc() {
    if (this.unfinishedQuotePurpose()) {
      this.continueQuote()
      return
    }
    this.startNewQuote()
  },

  // 用途卡片：同用途接着填未完成的报价；换用途会清空已填内容，先确认，取消则回到原报价。
  startQuoteForPurpose(event) {
    const purpose = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.purpose
    if (purpose !== 'car' && purpose !== 'home') {
      this.startNewQuote()
      return
    }
    const unfinished = this.unfinishedQuotePurpose()
    if (unfinished === purpose) {
      this.continueQuote()
      return
    }
    if (unfinished && wx.showModal) {
      wx.showModal({
        title: '放弃未完成的报价？',
        content: '你有一份未完成的' + quotePurposeLabel(unfinished) + '报价，新建' + quotePurposeLabel(purpose) + '报价会清空已填内容。',
        confirmText: '新建报价',
        cancelText: '继续填写',
        success: (res) => {
          if (res.confirm) this.resetQuoteForPurpose(purpose)
          else this.continueQuote()
        }
      })
      return
    }
    this.resetQuoteForPurpose(purpose)
  },

  resetQuoteForPurpose(purpose) {
    this.quoteFormMonthsEdited = false
    this.setData(Object.assign({
      screenMode: 'quote',
      quoteStep: 1,
      quoteSelectedPurpose: purpose,
      quoteForm: createQuoteForm(purpose),
      quoteResult: {},
      quoteHistoryId: '',
      quoteError: '',
      quoteErrorStep: 0
    }, this.quoteComparisonPatch(purpose)), () => this.scrollToTop())
  },

  continueQuote() {
    this.setData({ screenMode: 'quote' }, () => this.scrollToTop())
  },

  openHome() {
    this.setData({ screenMode: 'home' }, () => this.scrollToTop())
  },

  openTools() {
    // 从报价体检进来时按报价用途切换车贷/房贷，“快速算月供”仍落在算月供。
    const purpose = this.data.screenMode === 'quote' ? (this.data.quoteForm || {}).purpose : ''
    const loanTypeSync = (purpose === 'car' || purpose === 'home') && purpose !== this.data.loanType
      ? this.loanTypePatch(purpose)
      : {}
    this.setData(Object.assign(loanTypeSync, {
      screenMode: 'tools',
      activeTool: 'payment'
    }), () => {
      this.recalculate()
      this.scrollToTop()
    })
  },

  openHistory() {
    this.setData(Object.assign({ screenMode: 'history' }, this.quoteHistoryData()), () => this.scrollToTop())
  },

  setQuotePurpose(event) {
    const purpose = event.currentTarget.dataset.purpose
    if (purpose !== 'car' && purpose !== 'home') return
    const form = this.data.quoteForm || {}
    const previousPurpose = form.purpose
    const currentMonths = isBlank(form.months) ? '' : String(form.months).trim()
    const previousDefault = defaultQuoteMonths(previousPurpose)
    const useDefault = !currentMonths || (!this.quoteFormMonthsEdited && currentMonths === previousDefault) ||
      rawNumber(currentMonths) > paymentMonthLimit(purpose)
    if (useDefault) this.quoteFormMonthsEdited = false
    const months = useDefault ? defaultQuoteMonths(purpose) : form.months
    this.setData(Object.assign({
      quoteSelectedPurpose: purpose,
      'quoteForm.purpose': purpose,
      'quoteForm.months': months,
      quoteResult: {},
      quoteError: '',
      quoteErrorStep: 0
    }, this.quoteComparisonPatch(purpose)))
  },

  setQuoteStructure(event) {
    const structure = event.currentTarget.dataset.structure
    if (QUOTE_STRUCTURES.indexOf(structure) < 0) return
    this.setData({ 'quoteForm.structure': structure })
    this.refreshQuoteResult()
  },

  refreshQuoteResult() {
    const quoteResult = this.buildQuoteResult()
    const step = Number(this.data.quoteStep || 1)
    // 是否覆盖原历史记录由保存时比较签名决定，这里不按事件清空 id（点已选中的选项不算改过）。
    const patch = { quoteResult }
    if (this.data.quoteErrorStep === step) {
      const validation = this.validateQuoteStep(step, quoteResult)
      patch.quoteError = validation.valid ? '' : validation.error
      patch.quoteErrorStep = validation.valid ? 0 : step
    }
    this.setData(patch)
  },

  validateQuoteStep(step, quoteResult) {
    const form = this.data.quoteForm || {}
    if (step === 1) {
      return form.purpose === 'car' || form.purpose === 'home'
        ? { valid: true }
        : { valid: false, error: '请先选择用途' }
    }
    if (step === 2) {
      const purpose = form.purpose
      if (purpose !== 'car' && purpose !== 'home') {
        return { valid: false, error: '请先选择用途' }
      }
      const principal = parseNumberField(form.principal, '贷款本金', { positive: true })
      const monthLimit = purpose === 'car' ? 120 : 600
      const months = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: monthLimit })
      if (!principal.valid || !months.valid) {
        return { valid: false, error: !principal.valid ? principal.error : months.error }
      }
      return { valid: true }
    }
    if (step === 3) {
      const result = quoteResult || this.buildQuoteResult()
      return result.valid
        ? { valid: true, quoteResult: result }
        : { valid: false, error: result.error || '请补全报价信息', quoteResult: result }
    }
    return { valid: false, error: '报价步骤不正确' }
  },

  showQuoteStepError(step, validation) {
    const error = validation.error || '请补全报价信息'
    const patch = {
      quoteError: error,
      quoteErrorStep: step
    }
    if (validation.quoteResult) patch.quoteResult = validation.quoteResult
    this.setData(patch)
    wx.showToast({ title: error, icon: 'none' })
  },

  nextQuoteStep() {
    const step = Number(this.data.quoteStep || 1)
    const validation = this.validateQuoteStep(step)
    if (!validation.valid) {
      this.showQuoteStepError(step, validation)
      return
    }
    if (step === 1) {
      this.transitionQuoteStep(2)
      return
    }
    if (step === 2) {
      this.transitionQuoteStep(3)
      return
    }
    if (step === 3) this.transitionQuoteStep(4, { quoteResult: validation.quoteResult })
  },

  previousQuoteStep() {
    const currentStep = Number(this.data.quoteStep || 1)
    if (currentStep <= 1) {
      this.openHome()
      return
    }
    const quoteStep = currentStep - 1
    this.transitionQuoteStep(quoteStep)
  },

  quoteComparisonRows() {
    return this.data.quoteComparisons || []
  },

  // 对比只显示同用途；切换用途时另一种用途的对比暂存起来，切回来还在。
  quoteComparisonPatch(purpose) {
    const all = this.quoteComparisonRows().concat(this.data.quoteComparisonStash || [])
    return {
      quoteComparisons: all.filter(function (item) { return item.purpose === purpose }),
      quoteComparisonStash: all.filter(function (item) { return item.purpose !== purpose })
    }
  },

  // 只取参与计算或展示的字段：隐藏的尾款、已确认无费用时的费用残值不进签名；数字按数值比较（6750 与 6750.00 相同）。
  quoteComparisonSignature(result, form) {
    form = form || this.data.quoteForm || {}
    const noFee = form.feeStatus === 'none'
    const num = function (value, toCents) {
      const n = rawNumber(value)
      if (!Number.isFinite(n)) return ''
      return String(toCents ? loan.round(n, 2) : n)
    }
    return [
      result.purpose,
      num(form.principal, true),
      num(form.months),
      form.structure,
      num(form.monthlyPayment, true),
      form.structure === 'balloon' ? num(form.balloonAmount, true) : '',
      form.feeStatus,
      noFee ? '' : num(form.upfrontFee, true),
      noFee ? '' : num(form.periodicFee, true),
      num(form.claimedRate),
      isBlank(form.claimedRate) ? '' : form.claimedRateMode,
      // 结论只区分“已知”与否：未选和“不清楚”清单、复制文本完全相同。
      form.prepayKnown === 'yes' ? 'yes' : ''
    ].map(function (item) { return item === undefined || item === null ? '' : String(item).trim() }).join('|')
  },

  addQuoteComparison() {
    const result = this.data.quoteResult || this.buildQuoteResult()
    if (!result.valid) {
      wx.showToast({ title: result.error || '请先完成报价', icon: 'none' })
      return
    }
    if (!result.comparable) {
      wx.showToast({ title: '先确认费用后再做报价对比', icon: 'none' })
      return
    }
    const current = this.quoteComparisonRows()
    if (current.length && current.some(function (item) { return item.purpose !== result.purpose })) {
      wx.showToast({ title: '不同用途的报价不能直接对比', icon: 'none' })
      return
    }
    if (current.length >= 3) {
      wx.showToast({ title: '最多同时对比3份报价', icon: 'none' })
      return
    }
    const signature = this.quoteComparisonSignature(result)
    if (current.some(function (item) { return item.signature === signature })) {
      wx.showToast({ title: '这份报价已在对比中', icon: 'none' })
      return
    }
    const id = 'q' + Date.now() + '-' + Math.floor(Math.random() * 100000)
    const row = {
      id,
      signature,
      purpose: result.purpose,
      overviewText: quoteOverviewText(this.data.quoteForm),
      annualEffectiveRate: result.annualEffectiveRate,
      annualSimpleRate: result.annualSimpleRate,
      totalFinancingCost: result.totalFinancingCost,
      maxCashPressure: result.maxCashPressure,
      lastPayment: result.lastPayment,
      summaryText: result.summaryText
    }
    this.setData({ quoteComparisons: current.concat([row]) })
  },

  removeQuoteComparison(event) {
    const id = event.currentTarget.dataset.id
    this.setData({
      quoteComparisons: this.quoteComparisonRows().filter(function (item) { return item.id !== id })
    })
  },

  restoreQuoteHistory(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id
    const state = history.inspect()
    const item = state.items.find(function (entry) {
      return entry.id === id && entry.tool === 'quote'
    })
    if (!item) {
      wx.showToast({ title: state.error === 'readFailed' ? HISTORY_READ_FAILED_TEXT : '记录不存在或已损坏', icon: 'none' })
      return
    }
    const unfinished = this.unfinishedQuotePurpose()
    if (unfinished && wx.showModal) {
      wx.showModal({
        title: '放弃未完成的报价？',
        content: '你有一份未完成的' + quotePurposeLabel(unfinished) + '报价，打开历史报告会替换已填内容。',
        confirmText: '打开报告',
        cancelText: '继续填写',
        success: (res) => {
          if (res.confirm) this.applyQuoteHistory(item)
          else this.continueQuote()
        }
      })
      return
    }
    this.applyQuoteHistory(item)
  },

  applyQuoteHistory(item) {
    const quoteForm = Object.assign(createQuoteForm(), item.form || {}, { purpose: item.loanType })
    this.quoteFormMonthsEdited = true
    const quoteResult = this.buildQuoteResult(quoteForm)
    const cost = item.amounts && item.amounts.totalFinancingCost
    const changed = quoteResult.valid && Number.isFinite(cost) && cost !== quoteResult.raw.totalFinancingCost
    const error = changed ? '与保存时的成本不一致，请核对金额后重新计算' : quoteResult.error
    this.setData(Object.assign({
      screenMode: 'quote',
      quoteStep: error ? 3 : 4,
      quoteSelectedPurpose: item.loanType,
      quoteForm,
      quoteResult,
      quoteHistoryId: changed ? '' : item.id,
      quoteHistorySignature: this.quoteComparisonSignature({ purpose: item.loanType }, quoteForm),
      quoteError: error,
      quoteErrorStep: error ? 3 : 0
    }, this.quoteComparisonPatch(item.loanType)), () => this.scrollToTop())
  },

  removeQuoteHistory(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id
    const removed = history.removeResult(id)
    if (!removed.ok) {
      wx.showToast({ title: historyErrorText(removed.error, '删除失败，请重试'), icon: 'none' })
      return
    }
    this.setData({ quoteHistory: this.quoteHistoryRows(removed.items) })
    wx.showToast({ title: '已删除', icon: 'success' })
  },

  confirmRemoveQuoteHistory(event) {
    const self = this
    if (!wx.showModal) {
      this.removeQuoteHistory(event)
      return
    }
    wx.showModal({
      title: '删除这份报告？',
      content: '删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#c43d2f',
      success(res) {
        if (res.confirm) self.removeQuoteHistory(event)
      }
    })
  },

  clearQuoteHistory() {
    const before = this.quoteHistoryData()
    // 读取失败时不知道本机还有什么，不能清空。
    if (before.quoteHistoryReadFailed || !before.quoteHistory.length) {
      this.setData(before)
      wx.showToast({ title: before.quoteHistoryReadFailed ? HISTORY_READ_FAILED_TEXT : '暂无可清空记录', icon: 'none' })
      return
    }
    const cleared = history.clearResult()
    const data = this.quoteHistoryData()
    this.setData(data)
    wx.showToast({
      title: cleared.ok && !data.quoteHistory.length ? '已清空' : '清空失败，请重试',
      icon: cleared.ok && !data.quoteHistory.length ? 'success' : 'none'
    })
  },

  confirmClearQuoteHistory() {
    const self = this
    if (!wx.showModal) {
      this.clearQuoteHistory()
      return
    }
    wx.showModal({
      title: '清空全部报告？',
      content: '本机保存的报价报告会全部删除，且无法恢复。',
      confirmText: '清空',
      confirmColor: '#c43d2f',
      success(res) {
        if (res.confirm) self.clearQuoteHistory()
      }
    })
  },

  recoverQuoteHistory() {
    if (!hasRecoverableQuoteHistory()) {
      wx.showToast({ title: '未发现可清空的异常历史', icon: 'none' })
      return
    }
    const cleared = history.clearResult()
    const data = this.quoteHistoryData()
    this.setData(data)
    wx.showToast({
      title: cleared.ok && !data.quoteHistoryRecovery ? '异常历史已清空' : '清空失败，请重试',
      icon: cleared.ok && !data.quoteHistoryRecovery ? 'success' : 'none'
    })
  },

  confirmRecoverQuoteHistory() {
    const self = this
    if (!wx.showModal) {
      this.recoverQuoteHistory()
      return
    }
    wx.showModal({
      title: '清空异常历史？',
      content: '将删除全部本机历史（包括可能正常的记录），清空后无法恢复。',
      confirmText: '清空',
      confirmColor: '#c43d2f',
      success(res) {
        if (res.confirm) self.recoverQuoteHistory()
      }
    })
  },

  buildQuoteReportDocument() {
    const result = this.data.quoteResult || {}
    return {
      title: quotePurposeLabel(result.purpose) + '贷款报价体检报告',
      conclusion: result.summaryText,
      inputs: result.inputLines || [],
      // 标签与页面、复制文本同源：费用未核对时年化和成本都标“下限”。
      costs: [
        { label: result.rateLabel, value: result.annualEffectiveRate },
        { label: result.simpleRateLabel, value: result.annualSimpleRate },
        { label: result.costLabel, value: result.costText },
        { label: '最高每期还款', value: result.maxPayment + ' 元' },
        { label: '单项最高已录入支出', value: result.maxCashPressure + ' 元' },
        { label: '末期还款', value: result.lastPayment + ' 元' }
      ],
      checks: result.checklist || [],
      assumptions: [
        '费用只按已填写项目计算；未确认费用不能视为没有。',
        '本报告为本机离线估算，不构成审批、签约或结清依据。',
        '提前还款金额、违约金和最终应付金额以合同、账单和机构结清试算单为准。'
      ]
    }
  },

  copyQuoteReport() {
    const result = this.data.quoteResult || {}
    if (!result.valid) {
      wx.showToast({ title: result.error || '请先完成报价', icon: 'none' })
      return
    }
    copyToClipboard(result.copyText)
  },

  exportQuoteReport() {
    if (this.exportingPdf) return
    const result = this.data.quoteResult || {}
    if (!result.valid) {
      wx.showToast({ title: result.error || '请先完成报价', icon: 'none' })
      return
    }
    this.writeAndOpenPdf('loan-quote-', pdf.createQuoteReportPdf(this.buildQuoteReportDocument()))
  },

  // 两个导出共用：写入本机用户目录后打开；打开失败只删本次文件。
  // 文件名保持 loan-quote-/loan-schedule- + 时间戳，记录页“清理导出PDF”按这个规则识别。
  writeAndOpenPdf(prefix, data) {
    if (this.exportingPdf) return
    let pending = true
    let written = false
    const finish = () => {
      const first = pending
      pending = false
      if (first) this.exportingPdf = false
      return first
    }
    const filePath = wx.env.USER_DATA_PATH + '/' + prefix + Date.now() + '.pdf'
    const fileSystem = wx.getFileSystemManager()
    const openFailed = function () {
      if (!finish()) return
      if (typeof fileSystem.unlink === 'function') fileSystem.unlink({ filePath: filePath, fail: function () {} })
      wx.showToast({ title: '打开PDF失败', icon: 'none' })
    }
    const writeFailed = function (error) {
      if (!finish()) return
      const storageFull = /exceed|limit/i.test(String((error && error.errMsg) || ''))
      wx.showToast({ title: storageFull ? '本机空间不足，可在记录页清理导出PDF' : '导出失败', icon: 'none' })
    }
    this.exportingPdf = true
    try {
      fileSystem.writeFile({
        filePath,
        data,
        success: function () {
          written = true
          try {
            wx.openDocument({
              filePath,
              fileType: 'pdf',
              showMenu: true,
              success: finish,
              fail: openFailed,
              complete(res) {
                if (res && /:fail/.test(res.errMsg)) openFailed()
                else finish()
              }
            })
          } catch (error) {
            openFailed()
          }
        },
        fail: writeFailed,
        complete: function () {
          if (!written) writeFailed()
        }
      })
    } catch (error) {
      if (!written) writeFailed(error)
    }
  },

  confirmClearExportedPdfs() {
    const directory = wx.env && wx.env.USER_DATA_PATH
    const fileSystem = typeof wx.getFileSystemManager === 'function' && wx.getFileSystemManager()
    if (!directory || !fileSystem || typeof fileSystem.readdir !== 'function' || typeof fileSystem.unlink !== 'function') {
      wx.showToast({ title: '无法读取本机导出文件', icon: 'none' })
      return
    }
    fileSystem.readdir({
      dirPath: directory,
      success: function (result) {
        const files = exportedPdfFiles(result.files)
        if (!files.length) {
          wx.showToast({ title: '没有可清理的导出PDF', icon: 'none' })
          return
        }
        wx.showModal({
          title: '清理已导出PDF',
          content: '将删除 ' + files.length + ' 份本机导出文件。请先完成分享或保存，删除后无法恢复。',
          confirmText: '清理',
          success: function (modal) {
            if (!modal.confirm) return
            let finished = 0
            let failed = 0
            files.forEach(function (file) {
              fileSystem.unlink({
                filePath: directory + '/' + file,
                success: function () { finish(true) },
                fail: function () { finish(false) }
              })
            })
            function finish(ok) {
              finished += 1
              if (!ok) failed += 1
              if (finished !== files.length) return
              wx.showToast({
                title: failed ? '已清理 ' + (files.length - failed) + ' 份，' + failed + ' 份未清理' : '已清理 ' + files.length + ' 份导出PDF',
                icon: 'none'
              })
            }
          }
        })
      },
      fail: function () { wx.showToast({ title: '读取导出文件失败', icon: 'none' }) }
    })
  },

  saveQuoteReport() {
    if (this.quoteSaving) return
    const result = this.data.quoteResult || {}
    if (!result.valid) {
      wx.showToast({ title: result.error || '请先完成报价', icon: 'none' })
      return
    }
    // 打开的历史报告或刚保存过的同一份报告（签名相同），按原 id 覆盖并置顶，不产生重复记录；改过参数才新建。
    const signature = this.quoteComparisonSignature(result)
    const id = (this.data.quoteHistoryId && this.data.quoteHistorySignature === signature)
      ? this.data.quoteHistoryId
      : 'q' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 0xFFFFFF).toString(36)
    const state = history.inspect()
    if (!state.ok) {
      wx.showToast({ title: historyErrorText(state.error, '保存失败，请重试'), icon: 'none' })
      return
    }
    // 已满上限时再存新报告会挤掉最早一份，先说明并确认。
    if (state.items.length >= history.MAX_ITEMS && !state.items.some((item) => item.id === id)) {
      if (typeof wx.showModal !== 'function') {
        wx.showToast({ title: '无法确认删除，未保存', icon: 'none' })
        return
      }
      const self = this
      this.quoteSaving = true
      try {
        wx.showModal({
          title: '本机记录已满',
          content: '最多保存 ' + history.MAX_ITEMS + ' 份报告，继续保存会删除最早的一份，删除后无法恢复。',
          confirmText: '继续保存',
          success(res) {
            self.quoteSaving = false
            if (res.confirm) self.writeQuoteReport(result, id, signature, state.items[state.items.length - 1].id)
          },
          fail() {
            self.quoteSaving = false
          },
          complete() {
            self.quoteSaving = false
          }
        })
      } catch (error) {
        this.quoteSaving = false
        wx.showToast({ title: '保存失败，请重试', icon: 'none' })
      }
      return
    }
    this.writeQuoteReport(result, id, signature)
  },

  writeQuoteReport(result, id, signature, confirmedOldestId = '') {
    if (this.quoteComparisonSignature(this.data.quoteResult) !== signature) {
      wx.showToast({ title: '报价已变化，请重新保存', icon: 'none' })
      return
    }
    const form = Object.assign({}, this.data.quoteForm, {
      annualEffectiveRate: Number(percent(result.raw.annualEffectiveRate, 2).slice(0, -1))
    })
    ;['principal', 'monthlyPayment', 'balloonAmount', 'upfrontFee', 'periodicFee'].forEach((field) => {
      const value = rawNumber(form[field])
      if (Number.isFinite(value) && loan.round(value, 8) !== value) form[field] = loan.round(value, 2)
    })
    const saved = history.saveResult({
      id,
      loanType: result.purpose,
      tool: 'quote',
      title: quotePurposeLabel(result.purpose) + '报价体检',
      summary: result.summaryText,
      form,
      amounts: {
        totalFinancingCost: result.raw.totalFinancingCost
      }
    }, undefined, undefined, { confirmedOldestId })
    if (!saved.ok) {
      wx.showToast({ title: historyErrorText(saved.error, '保存失败，请检查本机存储空间'), icon: 'none' })
      return
    }
    this.setData({ quoteHistory: this.quoteHistoryRows(saved.items) })
    if (!saved.items.some(function (item) { return item.id === id })) {
      wx.showToast({ title: '保存失败，请检查本机存储空间', icon: 'none' })
      return
    }
    this.setData({ quoteHistoryId: id, quoteHistorySignature: signature })
    wx.showToast({ title: '已保存到本机', icon: 'success' })
  },

  onShareAppMessage() {
    return SHARE_INFO
  },

  onShareTimeline() {
    return {
      title: SHARE_INFO.title,
      query: '',
      imageUrl: SHARE_TIMELINE_IMAGE
    }
  },

  // 组合贷只在房贷工具列表里，切过去时贷款类型已经是房贷，不再改算月供的单位。
  switchTool(event) {
    this.setData({ activeTool: event.currentTarget.dataset.tool })
    this.recalculate()
  },

  onInput(event) {
    const form = event.currentTarget.dataset.form
    const field = event.currentTarget.dataset.field
    const patch = { [`${form}.${field}`]: event.detail.value }
    if (field === 'downPayment') patch[`${form}.downRatio`] = ''
    if (field === 'balloonAmount' && form === 'balloonForm') patch[`${form}.balloonRatio`] = ''
    this.applyFormPatch(form, patch)
  },

  // setData 会同步更新 this.data，直接重算，不等视图层渲染回调。
  applyFormPatch(form, patch) {
    if (`${form}.months` in patch) this[`${form}MonthsEdited`] = true
    this.setData(patch)
    if (form === 'quoteForm') this.refreshQuoteResult()
    else this.recalculate()
  },

  setFormValue(event) {
    const form = event.currentTarget.dataset.form
    const field = event.currentTarget.dataset.field
    const value = event.currentTarget.dataset.value
    let patch

    if (field === 'unit') {
      patch = unitSwitchPatch(form, this.data[form], value)
    } else if (field === 'rateMode' && RATE_MODE_FIELDS[form]) {
      patch = rateModeSwitchPatch(form, this.data[form], value)
    } else {
      patch = { [`${form}.${field}`]: value }
    }

    if (field === 'downRatio') patch[`${form}.downPayment`] = ''
    if (field === 'balloonRatio') patch[`${form}.balloonAmount`] = ''
    if (form === 'actualForm' && field === 'paymentStructure' && value !== 'equalPayment') {
      patch['actualForm.inputMode'] = 'payment'
    }
    if (form === 'actualForm' && field === 'inputMode' && value === 'interest') {
      patch['actualForm.paymentStructure'] = 'equalPayment'
    }
    // 账单模式违约金只有一个输入框：固定金额（元）与百分比互切时数值含义变了，清空重填。
    if (form === 'prepayForm' && field === 'penaltyType' &&
      (value === 'fixed') !== (this.data.prepayForm.penaltyType === 'fixed')) {
      patch['prepayForm.penaltyValue'] = ''
    }
    if (form === 'quoteForm' && field === 'feeStatus' && (value === 'none' || value === 'unknown')) {
      patch['quoteForm.upfrontFee'] = ''
      patch['quoteForm.periodicFee'] = ''
    }

    this.applyFormPatch(form, patch)
  },

  setMonths(event) {
    const form = event.currentTarget.dataset.form
    this.applyFormPatch(form, { [`${form}.months`]: String(event.currentTarget.dataset.value) })
  },

  setScheduleStart(event) {
    this.setData({ scheduleStartYm: event.detail.value })
    this.recalculate()
  },

  clearScheduleStart() {
    this.setData({ scheduleStartYm: '' })
    this.recalculate()
  },

  loanTypePatch(loanType) {
    const toolList = TOOL_OPTIONS[loanType] || TOOL_OPTIONS.car
    const activeTool = toolList.some(function (item) {
      return item.value === this.data.activeTool
    }, this) ? this.data.activeTool : toolList[0].value
    const desiredUnit = loanType === 'home' ? 'wan' : 'yuan'
    const patch = Object.assign({
      loanType,
      termOptionList: TERM_OPTIONS[loanType] || TERM_OPTIONS.car,
      toolList,
      activeTool,
      downRatioOptions: DOWN_RATIO_OPTIONS[loanType] || DOWN_RATIO_OPTIONS.car
    }, unitSwitchPatch('paymentForm', this.data.paymentForm, desiredUnit))
    // 已选的首付档位在新类型里没有按钮时，按“总价 × 比例”换成首付金额（新单位）写进金额框，实际首付不变且看得见。
    const downRatio = this.data.paymentForm.downRatio
    if (!isBlank(downRatio) && patch.downRatioOptions.indexOf(String(downRatio)) < 0) {
      const form = this.data.paymentForm
      const price = rawNumber(form.carPrice)
      const ratio = rawNumber(downRatio)
      patch['paymentForm.downRatio'] = ''
      patch['paymentForm.downPayment'] = Number.isFinite(price) && Number.isFinite(ratio)
        ? convertUnitValue(editableNumber(ratioAmount(amount(form.carPrice, form.unit), ratio)), 'yuan', desiredUnit)
        : ''
    }
    // 算月供期数是旧类型默认值或超出新类型上限时换成新类型默认期数（同 setQuotePurpose）；用户自填的有效期数保留。
    const months = isBlank(this.data.paymentForm.months) ? '' : String(this.data.paymentForm.months).trim()
    if (months && ((!this.paymentFormMonthsEdited && months === defaultQuoteMonths(this.data.loanType)) || rawNumber(months) > paymentMonthLimit(loanType))) {
      patch['paymentForm.months'] = defaultQuoteMonths(loanType)
      this.paymentFormMonthsEdited = false
    }
    return patch
  },

  setLoanType(event) {
    const loanType = event.currentTarget.dataset.value
    // 点已选中的类型不做任何事，避免重置用户选的单位和期数。
    if (loanType === this.data.loanType) return
    this.setData(this.loanTypePatch(loanType))
    this.recalculate()
  },

  loanContextLines() {
    return [
      `贷款类型：${optionLabel(LOAN_TYPES, this.data.loanType)}`
    ]
  },

  copySummary() {
    const activeTool = this.data.activeTool
    const results = {
      payment: this.data.paymentResult,
      combo: this.data.comboResult,
      budget: this.data.budgetResult,
      actual: this.data.actualResult,
      flat: this.data.flatResult,
      balloon: this.data.balloonResult,
      prepay: this.data.prepayResult,
      carCost: this.data.carCostResult,
      lpr: this.data.lprResult
    }
    const current = results[activeTool] || {}
    if (current.valid === false) {
      wx.showToast({ title: current.error || '请先完成输入', icon: 'none' })
      return
    }
    copyToClipboard(current.copyText)
  },

  exportSchedulePdf() {
    if (this.exportingPdf) return
    const rows = this.fullSchedule || []
    if (!rows.length) {
      wx.showToast({ title: '暂无明细', icon: 'none' })
      return
    }

    const activeTool = this.data.activeTool
    const current = this.data[activeTool + 'Result'] || {}
    const contextLines = this.loanContextLines()
    this.writeAndOpenPdf('loan-schedule-', pdf.createSchedulePdf({
      rows,
      loanType: this.data.loanType,
      tool: activeTool,
      toolLabel: optionLabel(this.data.toolList || [], activeTool),
      // 明细第一行的月份就是首期（提前还款按已还期数偏移过）；没设首期年月时第一行只是期序号，交给 PDF 显示“-”。
      startMonth: this.data.scheduleStartYm ? rows[0].label : '',
      total: rows.length,
      // 测算摘要沿用当前工具的复制文本（输入参数 + 结果）；贷款类型页眉已有。
      summary: String(current.copyText || '').split('\n').filter((line) => contextLines.indexOf(line) < 0)
    }))
  },

  fillSample() {
    const activeTool = this.data.activeTool
    const samples = buildSampleForms(this.data.loanType)
    const formMap = {
      payment: 'paymentForm',
      combo: 'comboForm',
      budget: 'budgetForm',
      actual: 'actualForm',
      flat: 'flatForm',
      balloon: 'balloonForm',
      prepay: 'prepayForm',
      carCost: 'carCostForm',
      lpr: 'lprForm'
    }
    const formName = formMap[activeTool]
    let sample = samples[formName]
    if (!formName || !sample) {
      wx.showToast({ title: '当前工具暂无示例', icon: 'none' })
      return
    }
    // 提前还款示例两种模式的字段都有，保留用户当前所在的测算方式和结息口径。
    if (formName === 'prepayForm') {
      sample = Object.assign({}, sample, {
        mode: this.data.prepayForm.mode || sample.mode,
        settlementMode: this.data.prepayForm.settlementMode || sample.settlementMode
      })
    }
    const apply = () => {
      if (formName === 'paymentForm') this.paymentFormMonthsEdited = false
      this.setData({ [formName]: sample })
      this.recalculate()
    }
    const current = this.data[formName] || {}
    const overwritesInput = Object.keys(current).some(function (key) {
      return FORM_CHOICE_FIELDS.indexOf(key) < 0 && !isBlank(current[key]) && current[key] !== sample[key]
    })
    if (overwritesInput && wx.showModal) {
      wx.showModal({
        title: '用示例覆盖已填内容？',
        content: '当前填写的内容会换成示例数字，无法恢复。',
        confirmText: '用示例',
        cancelText: '继续填写',
        success: (res) => {
          if (res.confirm) apply()
        }
      })
      return
    }
    apply()
  },

  recalculate() {
    const tools = {
      payment: { builder: 'buildPaymentResult', result: 'paymentResult' },
      combo: { builder: 'buildComboResult', result: 'comboResult' },
      budget: { builder: 'buildBudgetResult', result: 'budgetResult' },
      actual: { builder: 'buildActualResult', result: 'actualResult' },
      flat: { builder: 'buildFlatResult', result: 'flatResult' },
      balloon: { builder: 'buildBalloonResult', result: 'balloonResult' },
      prepay: { builder: 'buildPrepayResult', result: 'prepayResult' },
      carCost: { builder: 'buildCarCostResult', result: 'carCostResult' },
      lpr: { builder: 'buildLprResult', result: 'lprResult' }
    }
    const activeTool = this.data.activeTool
    const startBasis = activeTool === 'prepay' && this.data.prepayForm.mode === 'exact' ? 'next' : 'original'
    if (this.scheduleStartBasis && this.scheduleStartBasis !== startBasis && this.data.scheduleStartYm) {
      this.setData({ scheduleStartYm: '' })
    }
    this.scheduleStartBasis = startBasis
    const config = tools[activeTool] || tools.payment
    const result = this[config.builder]()
    const schedule = sliceScheduleDisplay(result.schedulePreview || [])
    // 全量明细（几百期）只给 PDF 导出用，挂在实例上不进 setData；页面只渲染前 12 行。
    this.fullSchedule = schedule.full
    const dataResult = Object.assign({}, result)
    delete dataResult.schedulePreview
    this.setData({
      [config.result]: dataResult,
      activeScheduleDisplay: schedule.display,
      scheduleTotalCount: schedule.total,
      scheduleTruncated: schedule.truncated,
      toolHint: TOOL_HINTS[activeTool] || '',
      downRatioAmountHint: downRatioAmountHint(this.data.paymentForm),
      balloonRatioAmountHint: balloonRatioAmountHint(this.data.balloonForm)
    })
  },

  buildQuoteResult(quoteForm) {
    const form = quoteForm || this.data.quoteForm || {}
    const purpose = form.purpose
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      purpose,
      rateLabel: '按已录入现金流的复利年化',
      annualEffectiveRate: '—',
      annualSimpleRate: '—',
      totalFinancingCost: '—',
      maxPayment: '—',
      maxCashPressure: '—',
      lastPayment: '—',
      checklist: [],
      copyText: '无法完成报价体检：' + error,
      raw: {}
    })

    if (purpose !== 'car' && purpose !== 'home') return invalid('请选择这笔贷款的用途', 'hint')
    if (QUOTE_STRUCTURES.indexOf(form.structure) < 0) return invalid('还款结构不正确')
    const feeStatus = form.feeStatus || ''
    if (feeStatus !== 'unknown' && feeStatus !== 'none' && feeStatus !== 'known') return invalid('费用状态不正确')
    const principalField = parseNumberField(form.principal, '贷款本金', { positive: true })
    if (!principalField.valid) return invalid(principalField.error, principalField.level)
    const principal = loan.round(principalField.value, 2)
    const monthLimit = purpose === 'car' ? 120 : 600
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: monthLimit })
    if (!term.valid) return invalid(term.error, term.level)
    const paymentLabel = quotePaymentLabel(form.structure)
    const monthly = parseNumberField(form.monthlyPayment, paymentLabel, { min: 0 })
    if (!monthly.valid) return invalid(monthly.error, monthly.level)
    const monthlyPayment = loan.round(monthly.value, 2)

    let balloonAmount = 0
    if (form.structure === 'balloon') {
      const balloon = parseNumberField(form.balloonAmount, '末期尾款', { min: 0 })
      if (!balloon.valid) return invalid(balloon.error, balloon.level)
      balloonAmount = loan.round(balloon.value, 2)
      if (balloonAmount > principal) return invalid('末期尾款不能超过贷款本金')
    }

    const upfront = parseOptionalNumber(form.upfrontFee, '前置费用', { min: 0 })
    if (!upfront.valid) return invalid(upfront.error, upfront.level)
    const periodic = parseOptionalNumber(form.periodicFee, '每期费用', { min: 0 })
    if (!periodic.valid) return invalid(periodic.error, periodic.level)
    const claimed = parseOptionalNumber(form.claimedRate, '合同或宣传标注利率', rateLimit(form.claimedRateMode))
    if (!claimed.valid) return invalid(claimed.error, claimed.level)
    if (!claimed.empty && ['annual', 'monthly'].indexOf(form.claimedRateMode) < 0) return invalid('标注利率口径不正确')

    const upfrontFee = feeStatus === 'none' ? 0 : (upfront.empty ? 0 : loan.round(upfront.value, 2))
    const periodicFee = feeStatus === 'none' ? 0 : (periodic.empty ? 0 : loan.round(periodic.value, 2))
    // 等额本金：每期本金 = 本金 ÷ 期数（按分分摊），月利率 = 首月利息 ÷ 本金，再逐期生成递减还款。
    let equalPrincipalPlan = null
    if (form.structure === 'equalPrincipal') {
      const zeroRatePlan = loan.calcEqualPrincipal(principal, 0, term.value)
      const firstPrincipal = zeroRatePlan.schedule[0].principal
      const firstInterest = loan.round(monthlyPayment - firstPrincipal, 2)
      if (!(firstInterest > 0)) return invalid(`首月还款必须大于每期本金 ${money(firstPrincipal)} 元（贷款本金 ÷ 期数）`)
      equalPrincipalPlan = loan.calcEqualPrincipal(principal, firstInterest / zeroRatePlan.principal * 12 * 100, term.value)
    }
    const cashflows = equalPrincipalPlan
      ? equalPrincipalPlan.schedule.map((row) => row.payment + periodicFee)
      : Array(term.value).fill(monthlyPayment + periodicFee)
    if (form.structure === 'balloon') cashflows[term.value - 1] += balloonAmount
    if (form.structure === 'interestOnly') cashflows[term.value - 1] += principal

    const actual = loan.calcActualRate(principal, monthlyPayment, term.value, 0, upfrontFee, { cashflows })
    if (!actual.valid) {
      if (actual.error === 'insufficientCashflow' && upfrontFee > 0 && actual.feeAdjustedMonthlyRate > 0) {
        return invalid('暂不支持此类现金流，请核对本金、还款和费用')
      }
      return invalid(engineErrorText(actual.error))
    }

    const contractRepayment = equalPrincipalPlan
      ? equalPrincipalPlan.totalPayment
      : monthlyPayment * term.value +
        (form.structure === 'balloon' ? balloonAmount : (form.structure === 'interestOnly' ? principal : 0))
    const totalPeriodicFee = periodicFee * term.value
    // 与折算利率同口径：引擎按全部现金流算利息（0 息抹零的分币尾差按 0 计）再加前置费用。
    const totalFinancingCost = actual.totalFinancingCost
    if (Math.max(actual.totalPayment, totalFinancingCost) * 100 > Number.MAX_SAFE_INTEGER) {
      return invalid('还款总额过大，请核对本金、还款金额和期数')
    }
    const lastPayment = cashflows[cashflows.length - 1]
    const maxPayment = Math.max.apply(null, cashflows)
    const maxCashPressure = Math.max(maxPayment, upfrontFee)
    // 有费用时两项都要填（没有填 0），留空的一项不能当作确认 0 元。
    const feeInputRecorded = !upfront.empty && !periodic.empty
    const feesConfirmed = feeStatus === 'none' || (feeStatus === 'known' && feeInputRecorded)
    const missingFees = [upfront.empty ? '前置费用' : '', periodic.empty ? '每期费用' : ''].filter(Boolean).join('和')
    const checklist = []

    if (!feesConfirmed) {
      checklist.push(feeStatus === 'known'
        ? `已选择有额外费用，但${missingFees}未填写（没有请填 0）：当前年化和总成本只代表已录入项目的最低口径，不能据此比较报价。`
        : '费用还未核对：当前年化和总成本只代表已录入项目的最低口径，不能据此比较报价。')
      checklist.push(purpose === 'home'
        ? '请问清服务费、担保费、评估费、保险和每期附加费用，分别由谁收、何时收。'
        : '请问清服务费、担保费、GPS、保险、续保押金和每期附加费用，分别由谁收、何时收。')
    } else if (feeStatus === 'none') {
      checklist.push(purpose === 'home'
        ? '你已标记为没有额外费用；签约前仍应确认服务费、评估费、保险是否被单列或强制购买。'
        : '你已标记为没有额外费用；签约前仍应确认服务费、GPS、保险是否被单列或强制购买。')
    } else if (upfrontFee === 0 && periodicFee === 0) {
      checklist.push('已选择有额外费用，但填写金额为 0；请核对是否遗漏了服务费或每期附加费用。')
    }

    checklist.push('服务费无论现金另付、从放款中代扣还是计入合同本金，都按金额填在前置费用（本金仍填合同本金）；已含在每期还款里的费用不要再填到每期费用，避免重复计算。')
    if (equalPrincipalPlan) checklist.push('等额本金按首月还款反推月利率，每期本金相同、还款逐期递减。第 1 期常按放款日到首个还款日的实际天数计息，不是整月时结果会明显偏高或偏低（如首期 45 天会高约一半）：请改填第 2 期还款重新测算（此时结果略偏低，期数越短偏差越大），并以合同还款计划表核对。')
    if (form.structure === 'balloon') checklist.push('末期还款含尾款，请确认届时资金来源和尾款处置安排。')
    if (form.structure === 'interestOnly') checklist.push('先息后本末期需一次归还本金，请确认不是只看到了前期利息。')
    // 只做中性提示，不拦截计算。
    if (purpose === 'home' && (form.structure === 'balloon' || form.structure === 'interestOnly')) {
      checklist.push('个人住房贷款通常为等额本息或等额本金；先息后本或含尾款结构请确认贷款类型和资金用途是否合规。')
    }
    const commonTermLimit = purpose === 'car' ? 60 : 360
    if (term.value > commonTermLimit) {
      checklist.push(`期限超过 ${commonTermLimit} 期，比常见${purpose === 'car' ? '车贷' : '个人住房贷款'}期限长，请核对合同的产品类型。`)
    }
    if (form.prepayKnown !== 'yes') checklist.push('提前还款规则未确认：请索取违约金、申请时间、是否缩期或降月供的书面说明。')
    if (!claimed.empty) checklist.push('宣传利率只能与同一计息口径比较；月息、平息和复利年化不能直接当成一回事。')

    let comparisonText = ''
    if (!claimed.empty && asMonthlyRatePercent(form.claimedRate, form.claimedRateMode) > 0) {
      const claimedMonthlyRate = asMonthlyRatePercent(form.claimedRate, form.claimedRateMode) / 100
      const actualComparableRate = actual.feeAdjustedMonthlyRate
      comparisonText = `；按单利口径（月利率×12）反推约为宣传口径的 ${multipleText(actualComparableRate / claimedMonthlyRate)}`
    }
    const summaryText = feesConfirmed
      ? `按已录入现金流，已录入成本合计 ${money(totalFinancingCost)} 元${comparisonText}`
      : `费用尚未核对；已录入成本合计 ${money(totalFinancingCost)} 元，仅代表当前下限，暂不适合横向比较`
    const rateLabel = feesConfirmed
      ? '按已录入现金流的复利年化'
      : '按已录入现金流的复利年化（下限）'
    const rateTextValue = (feesConfirmed ? '' : '≥') + percent(actual.feeAdjustedAnnualEffectiveRate, 2)
    // 合同常写单利年化（月利率×12）；与复利年化同屏展示并分别标注口径。
    const simpleRateLabel = feesConfirmed ? '单利年化（月利率×12）' : '单利年化（月利率×12，下限）'
    const simpleRateValue = (feesConfirmed ? '' : '≥') + percent(actual.feeAdjustedAnnualNominalRate, 2)
    const costLabel = feesConfirmed ? '已录入成本合计' : '已录入成本合计（下限）'
    const costValue = (feesConfirmed ? '' : '≥') + money(totalFinancingCost)
    const costText = costValue + ' 元'
    // 输入参数：复制文本和 PDF 共用，导出后可以独立复核。
    const inputLines = [
      `贷款本金：${money(principal)} 元`,
      `还款期数：${term.value} 期`,
      `还款结构：${actualStructureName(form.structure === 'equalPayment' ? 'equalPayment' : form.structure)}`,
      `${paymentLabel}：${money(monthlyPayment)} 元`,
      equalPrincipalPlan ? `每期本金：${money(equalPrincipalPlan.schedule[0].principal)} 元（还款逐期递减）` : '',
      form.structure === 'balloon' ? `末期尾款：${money(balloonAmount)} 元` : '',
      feeStatus !== 'none' && upfront.empty ? '前置费用：未核对' : `前置费用：${money(upfrontFee)} 元`,
      feeStatus !== 'none' && periodic.empty ? '每期附加费用：未核对' : `每期附加费用：${money(periodicFee)} 元`,
      `费用核对状态：${feesConfirmed ? (form.feeStatus === 'none' ? '已确认无额外费用' : '已填写费用') : '尚未确认'}`,
      !claimed.empty ? claimedRateText(form.claimedRate, form.claimedRateMode) : '合同或宣传标注利率：未填写'
    ].filter(Boolean)
    const copyText = [quotePurposeLabel(purpose) + '贷款报价体检', '关键结论：' + summaryText].concat(inputLines, [
      `${rateLabel}：${rateTextValue}`,
      `${simpleRateLabel}：${simpleRateValue}`,
      `${costLabel}：${costText}`,
      `最高每期还款：${money(maxPayment)} 元`,
      `单项最高已录入支出：${money(maxCashPressure)} 元`,
      `末期还款：${money(lastPayment)} 元`,
      '签约前核对：',
      checklist.map(function (item) { return '• ' + item }).join('\n')
    ]).join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      purpose,
      rateLabel,
      annualEffectiveRate: rateTextValue,
      annualNominalRate: percent(actual.feeAdjustedAnnualNominalRate, 2),
      simpleRateLabel,
      annualSimpleRate: simpleRateValue,
      costLabel,
      costValue,
      costText,
      inputLines,
      totalFinancingCost: money(totalFinancingCost),
      maxPayment: money(maxPayment),
      maxCashPressure: money(maxCashPressure),
      lastPayment: money(lastPayment),
      checklist,
      comparable: feesConfirmed,
      summaryText,
      copyText,
      raw: {
        annualEffectiveRate: actual.feeAdjustedAnnualEffectiveRate,
        totalFinancingCost,
        maxPayment,
        maxCashPressure,
        lastPayment,
        upfrontFee,
        periodicFee,
        totalPeriodicFee,
        contractRepayment
      }
    }
  },

  buildPaymentResult() {
    const form = this.data.paymentForm
    const context = this.loanContextLines()
    // 先息后本每月只还利息，末期一次还本，不能叫“每月月供”。
    const primaryLabel = form.method === 'equalPrincipal' ? '首月月供' : (form.method === 'interestOnly' ? '每月利息' : '每月月供')
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      primaryLabel,
      primaryPayment: '—',
      loanAmount: '—',
      lastPayment: '—',
      totalInterest: '—',
      totalPayment: '—',
      monthlyRate: '—',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    // 校验顺序与界面从上到下一致：本金（或总价、首付）→ 期数 → 利率。
    let principal
    let carPrice = 0
    let downPayment = 0
    if (form.inputMode === 'price') {
      const price = parseNumberField(form.carPrice, this.data.loanType === 'car' ? '车价' : '房价', { positive: true, unit: form.unit })
      if (!price.valid) return invalid(price.error, price.level)
      carPrice = amount(form.carPrice, form.unit)
      if (form.downRatio) {
        const ratio = parseNumberField(form.downRatio, '首付比例', { min: 0, max: 100 })
        if (!ratio.valid) return invalid(ratio.error, ratio.level)
        downPayment = ratioAmount(carPrice, ratio.value)
      } else {
        const customDown = parseOptionalNumber(form.downPayment, '首付金额', { min: 0, unit: form.unit })
        if (!customDown.valid) return invalid(customDown.error, customDown.level)
        downPayment = amount(customDown.empty ? 0 : form.downPayment, form.unit)
      }
      if (downPayment > carPrice) return invalid('首付不能超过总价')
      principal = carPrice - downPayment
      if (!(loan.round(principal, 2) > 0)) return invalid('贷款本金必须大于0')
    } else {
      const principalField = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
      if (!principalField.valid) return invalid(principalField.error, principalField.level)
      principal = amount(form.principal, form.unit)
    }
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: paymentMonthLimit(this.data.loanType) })
    if (!term.valid) return invalid(term.error, term.level)
    const rate = parseNumberField(form.annualRate, rateLabel(form.rateMode), rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)

    const annualRate = asAnnualRate(form.annualRate, form.rateMode)
    const result = loan.calculateByMethod(principal, annualRate, term.value, form.method)
    if (form.method === 'equalInstallment' && !loan.isReliableEqualInstallmentSchedule(result)) {
      return invalid(SCHEDULE_PRECISION_ERROR)
    }
    // 取明细第 1 期实际金额：只还 1 期时理论月供会和末期校正后的金额差 1 分。
    const primaryPayment = form.method === 'interestOnly' ? result.schedule[0].interest : result.schedule[0].payment
    const priceLines = form.inputMode === 'price'
      ? [`${this.data.loanType === 'car' ? '车价' : '房价'}：${money(carPrice)} 元`, `首付：${money(downPayment)} 元`]
      : []
    const copyText = context.concat(priceLines, [
      `贷款本金：${money(result.principal)} 元`,
      `还款期数：${term.value} 期`,
      `还款方式：${methodName(form.method)}`,
      rateText(form.annualRate, form.rateMode),
      `${primaryLabel}：${money(primaryPayment)} 元`,
      `末期还款：${money(result.lastPayment)} 元`,
      `总利息：${money(result.totalInterest)} 元`,
      `还款总额：${money(result.totalPayment)} 元`
    ]).join('\n')
    const lastPaymentText = form.method === 'interestOnly' ? '，末期需一次还本付息 ' + money(result.lastPayment) + ' 元' : ''

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: primaryLabel + ' ' + money(primaryPayment) + ' 元' + lastPaymentText + '，总利息 ' + money(result.totalInterest) + ' 元',
      primaryLabel,
      primaryPayment: money(primaryPayment),
      loanAmount: money(result.principal),
      lastPayment: money(result.lastPayment),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      monthlyRate: percent(result.monthlyRate, 4),
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildComboResult() {
    const form = this.data.comboForm
    const context = this.loanContextLines()
    const primaryLabel = form.method === 'equalPrincipal' ? '首月合计月供' : '合计月供'
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      primaryLabel,
      primaryPayment: '—',
      lastPayment: '—',
      totalInterest: '—',
      totalPayment: '—',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    // 校验顺序与界面一致：商贷本金 → 商贷利率 → 公积金本金 → 公积金利率 → 年限；不足 1 分的本金按分入账当 0。
    const commercial = parseOptionalNumber(form.commercialPrincipal, '商贷本金', { min: 0, unit: form.unit })
    if (!commercial.valid) return invalid(commercial.error, commercial.level)
    const commercialPrincipal = loan.round(amount(commercial.empty ? 0 : form.commercialPrincipal, form.unit), 2)
    if (commercialPrincipal > 0) {
      const commercialRateField = parseNumberField(form.commercialRate, '商贷' + rateLabel(form.rateMode), rateLimit(form.rateMode))
      if (!commercialRateField.valid) return invalid(commercialRateField.error, commercialRateField.level)
    }
    const fund = parseOptionalNumber(form.fundPrincipal, '公积金本金', { min: 0, unit: form.unit })
    if (!fund.valid) return invalid(fund.error, fund.level)
    const fundPrincipal = loan.round(amount(fund.empty ? 0 : form.fundPrincipal, form.unit), 2)
    if (fundPrincipal > 0) {
      const fundRateField = parseNumberField(form.fundRate, '公积金' + rateLabel(form.rateMode), rateLimit(form.rateMode))
      if (!fundRateField.valid) return invalid(fundRateField.error, fundRateField.level)
    }
    if (commercialPrincipal <= 0 && fundPrincipal <= 0) return invalid('请输入商贷本金或公积金本金', 'hint')
    const years = parseNumberField(form.years, '贷款年限', { integer: true, min: 1, max: 50 })
    if (!years.valid) return invalid(years.error, years.level)

    const months = years.value * 12
    const commercialRate = asAnnualRate(form.commercialRate, form.rateMode)
    const fundRate = asAnnualRate(form.fundRate, form.rateMode)
    if (form.method === 'equalInstallment' && (
      (commercialPrincipal > 0 && !loan.isReliableEqualInstallmentSchedule(loan.calcEqualInstallment(commercialPrincipal, commercialRate, months))) ||
      (fundPrincipal > 0 && !loan.isReliableEqualInstallmentSchedule(loan.calcEqualInstallment(fundPrincipal, fundRate, months)))
    )) return invalid(SCHEDULE_PRECISION_ERROR)
    const result = loan.calcCompositeLoan(
      commercialPrincipal,
      commercialRate,
      fundPrincipal,
      fundRate,
      months,
      form.method
    )
    const primaryPayment = form.method === 'equalPrincipal' ? result.firstPayment : result.monthlyPayment
    const copyText = context.concat([
      `组合贷本金：${money(result.principal)} 元`,
      `商贷：${money(commercialPrincipal)} 元` + (commercialPrincipal > 0 ? '，' + rateText(form.commercialRate, form.rateMode) : ''),
      `公积金：${money(fundPrincipal)} 元` + (fundPrincipal > 0 ? '，' + rateText(form.fundRate, form.rateMode) : ''),
      `贷款年限：${years.value} 年`,
      `还款方式：${methodName(form.method)}`,
      `${primaryLabel}：${money(primaryPayment)} 元`,
      `末期还款：${money(result.lastPayment)} 元`,
      `总利息：${money(result.totalInterest)} 元`
    ]).join('\n')
    // 等额本金逐月递减，结论写首月并给出末期，避免把首月当成每月。
    const decreasing = form.method === 'equalPrincipal' && result.schedule.every((row, i, rows) => !i || row.payment < rows[i - 1].payment)
    const decreasingText = form.method === 'equalPrincipal'
      ? (decreasing ? '，逐月递减至末期 ' : '，末期 ') + money(result.lastPayment) + ' 元'
      : ''

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: primaryLabel + ' ' + money(primaryPayment) + ' 元' + decreasingText + '，总利息 ' + money(result.totalInterest) + ' 元',
      primaryLabel,
      primaryPayment: money(primaryPayment),
      lastPayment: money(result.lastPayment),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildBudgetResult() {
    const form = this.data.budgetForm
    const context = this.loanContextLines()
    const primaryLabel = form.method === 'equalPrincipal' ? '首月最高月供' : '每月月供'
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      principal: '—',
      primaryLabel,
      primaryPayment: '—',
      totalInterest: '—',
      totalPayment: '—',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    const budget = parseNumberField(form.monthlyBudget, '月供预算', { positive: true })
    if (!budget.valid) return invalid(budget.error, budget.level)
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: 600 })
    if (!term.valid) return invalid(term.error, term.level)
    const rate = parseNumberField(form.annualRate, rateLabel(form.rateMode), rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)

    const annualRate = asAnnualRate(form.annualRate, form.rateMode)
    const result = loan.calcAffordableLoan(budget.value, annualRate, term.value, form.method)
    if (result.principal > MAX_AMOUNT_YUAN) return invalid('反推出的可贷本金过大，请核对月供预算和单位（上限 1 万亿元）')
    if (form.method === 'equalInstallment' && !loan.isReliableEqualInstallmentSchedule(result)) return invalid(SCHEDULE_PRECISION_ERROR)
    const primaryPayment = result.firstPayment
    const copyText = context.concat([
      `${primaryLabel}预算：${money(budget.value)} 元`,
      `可贷本金：${money(result.principal)} 元`,
      `还款期数：${term.value} 期`,
      `还款方式：${methodName(form.method)}`,
      rateText(form.annualRate, form.rateMode),
      `${primaryLabel}：${money(primaryPayment)} 元`,
      `总利息：${money(result.totalInterest)} 元`,
      `还款总额：${money(result.totalPayment)} 元`
    ]).join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: '大约可贷 ' + money(result.principal) + ' 元，' + primaryLabel + ' ' + money(primaryPayment) + ' 元',
      principal: money(result.principal),
      primaryLabel,
      primaryPayment: money(primaryPayment),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildActualResult() {
    const form = this.data.actualForm
    const paymentStructure = form.paymentStructure || 'equalPayment'
    const context = this.loanContextLines()
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      monthlyRate: '—',
      annualNominalRate: '—',
      annualEffectiveRate: '—',
      feeAdjustedMonthlyRate: '—',
      feeAdjustedAnnualNominalRate: '—',
      feeAdjustedAnnualEffectiveRate: '—',
      totalInterest: '—',
      totalPayment: '—',
      totalFinancingCost: '—',
      claimedMultiple: '—',
      claimedMonthlyGap: '—',
      comparisonLabelPrefix: '',
      copyText: invalidCopy(context, error)
    })

    // 校验顺序与界面一致：本金 → 月供/总利息 → 尾款 → 前置费用 → 期数 → 标注利率。
    const principalField = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
    if (!principalField.valid) return invalid(principalField.error, principalField.level)
    const principal = amount(form.principal, form.unit)
    const interestMode = form.inputMode === 'interest'
    if (interestMode && paymentStructure !== 'equalPayment') return invalid('只知总利息仅适用于等额月供')
    const paymentField = interestMode
      ? parseNumberField(form.totalInterest, '总利息', { min: 0, unit: form.unit })
      : parseNumberField(form.monthlyPayment, paymentStructure === 'interestOnly' ? '每期利息' : '实际月供',
        paymentStructure === 'equalPayment' ? { positive: true } : { min: 0 })
    if (!paymentField.valid) return invalid(paymentField.error, paymentField.level)
    let options = {}
    if (!interestMode && paymentStructure === 'balloon') {
      const balloon = parseNumberField(form.balloonAmount, '末期尾款', { min: 0, unit: form.unit })
      if (!balloon.valid) return invalid(balloon.error, balloon.level)
      const balloonAmount = amount(form.balloonAmount, form.unit)
      if (balloonAmount > principal) return invalid('末期尾款不能超过贷款本金')
      options.balloon = balloonAmount
    }
    const upfront = parseOptionalNumber(form.upfrontFee, '前置费用', { min: 0, unit: form.unit })
    if (!upfront.valid) return invalid(upfront.error, upfront.level)
    const upfrontFee = amount(upfront.empty ? 0 : form.upfrontFee, form.unit)
    if (upfrontFee >= principal && upfrontFee > 0) return invalid('前置费用必须小于贷款本金')
    // 折算利率只在车贷工具里，期数上限与车贷其他工具一致。
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: paymentMonthLimit(this.data.loanType) })
    if (!term.valid) return invalid(term.error, term.level)
    const claimed = parseOptionalNumber(
      form.claimedMonthlyRate,
      '标注' + (form.claimedRateMode === 'monthly' ? '月利率' : '年利率'),
      rateLimit(form.claimedRateMode)
    )
    if (!claimed.valid) return invalid(claimed.error, claimed.level)

    const monthlyPayment = interestMode
      ? (principal + amount(form.totalInterest, form.unit)) / term.value
      : loan.round(paymentField.value, 2)
    if (!interestMode && paymentStructure === 'interestOnly') {
      options.cashflows = Array(term.value).fill(monthlyPayment)
      options.cashflows[term.value - 1] += principal
    }

    const claimedMonthlyRate = claimed.empty
      ? 0
      : asMonthlyRatePercent(form.claimedMonthlyRate, form.claimedRateMode)
    const result = loan.calcActualRate(
      principal,
      monthlyPayment,
      term.value,
      claimedMonthlyRate,
      upfrontFee,
      options
    )
    if (!result.valid) return invalid(engineErrorText(result.error))

    const claimedFilled = !claimed.empty
    // 标注为 0 时倍数无意义；月息差就是（含费）折算月利率本身。
    const claimedPositive = claimedFilled && claimedMonthlyRate > 0
    const comparisonLabelPrefix = upfrontFee > 0 ? '含费' : ''
    const comparisonMonthlyRate = upfrontFee > 0 ? result.feeAdjustedMonthlyRate : result.monthlyRate
    const claimedMultiple = claimedPositive ? multipleText(result.claimedMultiple) : (claimedFilled ? '对外为 0，无法计算' : '未填写')
    const claimedMonthlyGap = claimedPositive
      ? percent(result.claimedMonthlyGap, 4)
      : (claimedFilled ? percent(comparisonMonthlyRate, 4) : '未填写')
    const paymentLine = paymentStructure === 'interestOnly'
      ? `每期利息：${money(monthlyPayment)} 元，末期另还本金 ${money(principal)} 元`
      : `${form.inputMode === 'interest' ? '折算月供' : '月供'}：${money(monthlyPayment)} 元`
    const structureLines = paymentStructure === 'balloon'
      ? [`末期尾款：${money(options.balloon)} 元`]
      : []
    const copyText = context.concat([
      `本金：${money(result.principal)} 元`,
      `还款期数：${term.value} 期`,
      `还款结构：${actualStructureName(paymentStructure)}`,
      paymentLine
    ], structureLines, [
      upfront.empty ? '前置费用：未核对（当前只按已录入项目折算）' : `前置费用：${money(result.upfrontFee)} 元`,
      claimedFilled ? claimedRateText(form.claimedMonthlyRate, form.claimedRateMode) : '合同或宣传标注利率：未填写',
      `按还款现金流折算月利率：${percent(result.monthlyRate, 4)}`,
      `含已录入费用月利率：${percent(result.feeAdjustedMonthlyRate, 4)}`,
      `名义年化：${percent(result.annualNominalRate, 2)}`,
      `复利年化：${percent(result.annualEffectiveRate, 2)}`,
      `含已录入费用名义年化：${percent(result.feeAdjustedAnnualNominalRate, 2)}`,
      `含已录入费用复利年化：${percent(result.feeAdjustedAnnualEffectiveRate, 2)}`
    ], claimedFilled ? [
      `${comparisonLabelPrefix}口径倍数：${claimedMultiple}`,
      `${comparisonLabelPrefix}月息差：${claimedMonthlyGap}`
    ] : [], [
      `总利息：${money(result.totalInterest)} 元`,
      `已录入总融资成本：${money(result.totalFinancingCost)} 元`
    ]).join('\n')

    const showAnnual = upfrontFee > 0 ? result.feeAdjustedAnnualNominalRate : result.annualNominalRate
    const showAnnualLabel = upfrontFee > 0 ? '含已录入费用名义年化' : '名义年化'
    // 有前置费用时倍数按含费月利率算，结论里同时给出含费月利率并标明含费口径。
    let actualSummary = '按还款现金流折算月利率 ' + percent(result.monthlyRate, 4) +
      (upfrontFee > 0 ? '，含已录入费用月利率 ' + percent(result.feeAdjustedMonthlyRate, 4) : '') +
      '，' + showAnnualLabel + ' ' + percent(showAnnual, 2)
    if (claimedPositive) {
      actualSummary += '，' + (upfrontFee > 0 ? '含费口径' : '') + '约为对外口径的 ' + multipleText(result.claimedMultiple)
    } else if (claimedFilled) {
      actualSummary += '，对外标注利率为 0，无法计算倍数'
    }
    actualSummary += '；已录入总融资成本 ' + money(result.totalFinancingCost) + ' 元'

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: actualSummary,
      monthlyRate: percent(result.monthlyRate, 4),
      annualNominalRate: percent(result.annualNominalRate, 2),
      annualEffectiveRate: percent(result.annualEffectiveRate, 2),
      feeAdjustedMonthlyRate: percent(result.feeAdjustedMonthlyRate, 4),
      feeAdjustedAnnualNominalRate: percent(result.feeAdjustedAnnualNominalRate, 2),
      feeAdjustedAnnualEffectiveRate: percent(result.feeAdjustedAnnualEffectiveRate, 2),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      totalFinancingCost: money(result.totalFinancingCost),
      claimedMultiple,
      claimedMonthlyGap,
      comparisonLabelPrefix,
      copyText
    }
  },

  buildFlatResult() {
    const form = this.data.flatForm
    const context = this.loanContextLines()
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      monthlyPayment: '—',
      totalInterest: '—',
      totalPayment: '—',
      actualMonthlyRate: '—',
      actualAnnualNominalRate: '—',
      actualAnnualEffectiveRate: '—',
      copyText: invalidCopy(context, error)
    })

    const principalField = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
    if (!principalField.valid) return invalid(principalField.error, principalField.level)
    // 界面上费率在期数前面。
    const flatRateLabel = form.rateMode === 'annual' ? '平息年化费率' : '平息月费率'
    const rate = parseNumberField(form.monthlyFlatRate, flatRateLabel, rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: 120 })
    if (!term.valid) return invalid(term.error, term.level)

    const monthlyFlatRate = asMonthlyFlatRate(form.monthlyFlatRate, form.rateMode)
    const result = loan.calcFlatMonthly(amount(form.principal, form.unit), monthlyFlatRate, term.value, {
      annualFlatRatePercent: asAnnualRate(form.monthlyFlatRate, form.rateMode)
    })
    if (!result.valid) return invalid(engineErrorText(result.error))
    if (result.actualAnnualEffectiveRate > MAX_ANNUAL_EFFECTIVE_RATE) {
      return invalid(flatRateLabel + '折算后的复利年化超过 10000%' + RATE_CHECK_NOTE)
    }
    const copyText = context.concat([
      `贷款本金：${money(result.principal)} 元`,
      `还款期数：${term.value} 期`,
      `${form.rateMode === 'annual' ? '平息年化' : '平息月费率'}：${numberText(form.monthlyFlatRate)}%`,
      `折算平息月费率：${percent(result.flatMonthlyRate, 4)}`,
      `月供：${money(result.monthlyPayment)} 元`,
      `折算月利率：${percent(result.actualMonthlyRate, 4)}`,
      `名义年化：${percent(result.actualAnnualNominalRate, 2)}`,
      `复利年化：${percent(result.actualAnnualEffectiveRate, 2)}`,
      `总利息：${money(result.totalInterest)} 元`
    ]).join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: '平息月供 ' + money(result.monthlyPayment) + ' 元，折算名义年化约 ' + percent(result.actualAnnualNominalRate, 2),
      monthlyPayment: money(result.monthlyPayment),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      actualMonthlyRate: percent(result.actualMonthlyRate, 4),
      actualAnnualNominalRate: percent(result.actualAnnualNominalRate, 2),
      actualAnnualEffectiveRate: percent(result.actualAnnualEffectiveRate, 2),
      copyText
    }
  },

  buildBalloonResult() {
    const form = this.data.balloonForm
    const context = this.loanContextLines()
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      monthlyPayment: '—',
      balloonAmount: '—',
      lastPayment: '—',
      totalInterest: '—',
      totalPayment: '—',
      normalMonthly: '—',
      normalInterest: '—',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    const principalField = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
    if (!principalField.valid) return invalid(principalField.error, principalField.level)
    const term = parseNumberField(form.months, '还款期数', { integer: true, min: 1, max: 120 })
    if (!term.valid) return invalid(term.error, term.level)
    const rate = parseNumberField(form.annualRate, rateLabel(form.rateMode), rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)

    const principal = amount(form.principal, form.unit)
    let balloonAmount
    if (form.balloonRatio) {
      const ratio = parseNumberField(form.balloonRatio, '尾款比例', { min: 0, max: 100 })
      if (!ratio.valid) return invalid(ratio.error, ratio.level)
      balloonAmount = ratioAmount(principal, ratio.value)
    } else {
      const balloon = parseOptionalNumber(form.balloonAmount, '尾款金额', { min: 0, unit: form.unit })
      if (!balloon.valid) return invalid(balloon.error, balloon.level)
      balloonAmount = amount(balloon.empty ? 0 : form.balloonAmount, form.unit)
    }
    if (balloonAmount > principal) return invalid('尾款不能超过贷款本金')

    const annualRate = asAnnualRate(form.annualRate, form.rateMode)
    const result = loan.calcBalloonLoan(principal, annualRate, term.value, balloonAmount)
    if (!loan.isReliableBalloonSchedule(result)) return invalid(SCHEDULE_PRECISION_ERROR)
    const normal = loan.calcEqualInstallment(principal, annualRate, term.value)
    const comparable = loan.isReliableEqualInstallmentSchedule(normal)
    if (!comparable && balloonAmount !== principal) return invalid(SCHEDULE_PRECISION_ERROR)
    const monthlyPayment = term.value > 1 ? result.schedule[0].payment : result.monthlyPayment
    const copyText = context.concat([
      `贷款本金：${money(result.principal)} 元`,
      `还款期数：${term.value} 期`,
      `尾款：${money(result.balloonAmount)} 元`,
      rateText(form.annualRate, form.rateMode),
      `月供：${money(monthlyPayment)} 元`,
      `末期还款(含尾款)：${money(result.lastPayment)} 元`,
      `总利息：${money(result.totalInterest)} 元`,
      comparable ? `对比等额本息：月供 ${money(normal.schedule[0].payment)} 元 / 总利息 ${money(normal.totalInterest)} 元` : '对比等额本息：无法可靠估算'
    ]).join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: '月供 ' + money(monthlyPayment) + ' 元，末期含尾款 ' + money(result.lastPayment) + ' 元',
      monthlyPayment: money(monthlyPayment),
      balloonAmount: money(result.balloonAmount),
      lastPayment: money(result.lastPayment),
      totalInterest: money(result.totalInterest),
      totalPayment: money(result.totalPayment),
      normalMonthly: comparable ? money(normal.schedule[0].payment) : '—',
      normalInterest: comparable ? money(normal.totalInterest) : '—',
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildCarCostResult() {
    const form = this.data.carCostForm
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      cashTotal: '—',
      installmentTotal: '—',
      pricePremium: '—',
      financingCost: '—',
      differenceFromCash: '—',
      cashAtPurchase: '—',
      copyText: invalidCopy(['车贷落地总价对比'], error)
    })
    const cashPrice = parseNumberField(form.cashVehiclePrice, '全款车价', { positive: true })
    if (!cashPrice.valid) return invalid(cashPrice.error, cashPrice.level)
    const installmentPrice = parseNumberField(form.installmentVehiclePrice, '分期车价', { positive: true })
    if (!installmentPrice.valid) return invalid(installmentPrice.error, installmentPrice.level)

    const values = {}
    const inputLines = [
      `全款车价：${money(amount(form.cashVehiclePrice))} 元`,
      `分期车价：${money(amount(form.installmentVehiclePrice))} 元`
    ]
    const optionalFailure = (fields) => {
      for (let i = 0; i < fields.length; i += 1) {
        const item = fields[i]
        const parsed = parseOptionalNumber(form[item[0]], item[1], { min: 0 })
        if (!parsed.valid) return parsed
        values[item[0]] = parsed.empty ? 0 : amount(form[item[0]])
        if (!parsed.empty) inputLines.push(`${item[1]}：${money(values[item[0]])} 元`)
      }
      return null
    }
    const commonFailure = optionalFailure([
      ['discount', '优惠金额'], ['purchaseTax', '购置相关税费'], ['insurance', '保险'],
      ['registrationFee', '上牌费用'], ['requiredOptions', '必选装/礼包']
    ])
    if (commonFailure) return invalid(commonFailure.error, commonFailure.level)
    // 分期方案与全款不同的优惠/保险/必选装：留空沿用全款口径。
    const installmentOverrides = [
      ['installmentDiscount', 'discount', '分期优惠'],
      ['installmentInsurance', 'insurance', '分期保险'],
      ['installmentRequiredOptions', 'requiredOptions', '分期必选装']
    ]
    const installmentValues = {}
    for (let i = 0; i < installmentOverrides.length; i += 1) {
      const [field, target, label] = installmentOverrides[i]
      const parsed = parseOptionalNumber(form[field], label, { min: 0 })
      if (!parsed.valid) return invalid(parsed.error, parsed.level)
      installmentValues[target] = parsed.empty ? values[target] : amount(form[field])
      if (!parsed.empty) inputLines.push(`${label}：${money(installmentValues[target])} 元`)
    }
    const funding = parseNumberField(form.purposeFunding, '实际用于购车的贷款金额', { positive: true })
    if (!funding.valid) return invalid(funding.error, funding.level)
    const repayment = parseNumberField(form.totalRepayment, '合同总还款', { positive: true })
    if (!repayment.valid) return invalid(repayment.error, repayment.level)
    inputLines.push(
      `实际用于购车的贷款金额：${money(amount(form.purposeFunding))} 元`,
      `合同总还款：${money(amount(form.totalRepayment))} 元`
    )
    const feeFailure = optionalFailure([['upfrontFee', '前置费用'], ['periodicFee', '周期费用合计']])
    if (feeFailure) return invalid(feeFailure.error, feeFailure.level)

    const common = {
      discount: values.discount,
      purchaseTax: values.purchaseTax,
      insurance: values.insurance,
      registrationFee: values.registrationFee,
      requiredOptions: values.requiredOptions
    }
    const cash = loan.calcCarLandedCost(Object.assign({}, common, {
      vehiclePrice: amount(form.cashVehiclePrice)
    }))
    if (!cash.valid) return invalid(engineErrorText(cash.error))
    const installment = loan.calcCarLandedCost(Object.assign({}, common, installmentValues, {
      vehiclePrice: amount(form.installmentVehiclePrice),
      purposeFunding: amount(form.purposeFunding),
      totalRepayment: amount(form.totalRepayment),
      upfrontFee: values.upfrontFee,
      totalPeriodicFee: values.periodicFee,
      upfrontFeePayment: form.upfrontFeePayment
    }))
    if (!installment.valid) return invalid(engineErrorText(installment.error))

    const pricePremium = installment.landedCost - cash.landedCost
    const differenceFromCash = installment.totalPaid - cash.totalPaid
    const summaryText = loan.round(differenceFromCash, 2) === 0
      ? '按已录入项目，分期总支出与全款持平'
      : (differenceFromCash > 0
          ? `按已录入项目，分期总支出比全款多 ${money(differenceFromCash)} 元`
          : `按已录入项目，分期总支出比全款少 ${money(Math.abs(differenceFromCash))} 元；请核对是否遗漏费用`)
    const copyText = [
      '车贷落地总价对比',
      ...inputLines,
      `全款总支出：${money(cash.totalPaid)} 元`,
      `分期总支出：${money(installment.totalPaid)} 元`,
      `分期落地价差：${money(pricePremium)} 元`,
      `融资成本：${money(installment.financingCost)} 元`,
      `分期首期现金：${money(installment.cashAtPurchase)} 元`,
      `相对全款差额：${money(differenceFromCash)} 元`,
      `前置费用支付方式：${form.upfrontFeePayment === 'deducted' ? '从放款中代扣' : '现金另付'}`,
      '购置相关税费、保险、上牌和必选装按录入金额计算；请以合同、发票和缴费单据为准。'
    ].join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText,
      cashTotal: money(cash.totalPaid),
      installmentTotal: money(installment.totalPaid),
      pricePremium: money(pricePremium),
      financingCost: money(installment.financingCost),
      differenceFromCash: money(differenceFromCash),
      cashAtPurchase: money(installment.cashAtPurchase),
      copyText
    }
  },

  buildLprResult() {
    const form = this.data.lprForm
    const context = ['房贷 LPR 情景测算']
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      initialRate: '—',
      scenarioRate: '—',
      firstPayment: '—',
      repricePayment: '—',
      totalInterest: '—',
      paymentChange: '—',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })
    const principal = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
    if (!principal.valid) return invalid(principal.error, principal.level)
    const months = parseNumberField(form.months, '还款期数', { integer: true, min: 2, max: 600 })
    if (!months.valid) return invalid(months.error, months.level)
    // 校验顺序与界面一致：当前 LPR → 加点 → 起始期数 → 情景 LPR。
    const initialLpr = parseNumberField(form.initialLpr, '合同当前 5 年期 LPR', { min: 0, max: 100, noGrouping: true })
    if (!initialLpr.valid) return invalid(initialLpr.error, initialLpr.level)
    const spread = signedNumberField(form.spreadBps, '合同加点', { min: -10000, max: 10000 })
    if (!spread.valid) return invalid(spread.error, spread.level)
    const reprice = parseNumberField(form.repriceMonth, '情景起始期数', { integer: true, min: 2, max: months.value })
    if (!reprice.valid) return invalid(reprice.error, reprice.level)
    const scenarioLpr = parseNumberField(form.scenarioLpr, '假设调整后 5 年期 LPR', { min: 0, max: 100, noGrouping: true })
    if (!scenarioLpr.valid) return invalid(scenarioLpr.error, scenarioLpr.level)
    // 引擎对负利率和期数顺序错误共用 invalidRatePath；期数页面已校验，这里先拦负利率给出准确原因。
    if (initialLpr.value + spread.value / 100 < 0 || scenarioLpr.value + spread.value / 100 < 0) {
      return invalid('LPR 加点后执行利率不能为负，请核对合同加点')
    }

    const pathOptions = {
      principal: amount(form.principal, form.unit),
      months: months.value,
      method: form.method,
      spreadBps: spread.value
    }
    const result = loan.calcRatePathSchedule(Object.assign({
      lprPath: [
        { effectiveMonth: 1, lpr: initialLpr.value },
        { effectiveMonth: reprice.value, lpr: scenarioLpr.value }
      ]
    }, pathOptions))
    if (!result.valid) return invalid(engineErrorText(result.error))
    // 与不重定价的同期月供比较，等额本金本来就有的逐月递减不算进利率变化。
    const baseline = loan.calcRatePathSchedule(Object.assign({
      lprPath: [{ effectiveMonth: 1, lpr: initialLpr.value }]
    }, pathOptions))

    if (form.method === 'equalInstallment' && !loan.isReliableEqualInstallmentSchedule(result)) return invalid(SCHEDULE_PRECISION_ERROR)

    const firstPayment = result.schedule[0].payment
    const repricePayment = result.schedule[reprice.value - 1].payment
    const baselinePayment = baseline.valid
      ? baseline.schedule[reprice.value - 1].payment
      : result.schedule[reprice.value - 2].payment
    const paymentChange = repricePayment - baselinePayment
    const showRate = (rate) => (loan.round(rate, 2) === rate ? rate.toFixed(2) : plainNumber(rate, 10)) + '%'
    const initialRate = showRate(result.ratePath[0].annualRate)
    const nextRate = showRate(result.ratePath[1].annualRate)
    const changeText = loan.round(paymentChange, 2) === 0
      ? '与原利率同期相同'
      : `比原利率同期${paymentChange > 0 ? '多' : '少'} ${money(Math.abs(paymentChange))} 元`
    const summaryText = `假设第 ${reprice.value} 期起 LPR 为 ${numberText(form.scenarioLpr)}%（执行利率 ${nextRate}），当期还款 ${money(repricePayment)} 元，${changeText}`
    const copyText = context.concat([
      `本金：${money(result.principal)} 元`,
      `还款期数：${months.value} 期`,
      `还款方式：${methodName(form.method)}`,
      `合同加点：${spread.value > 0 ? '+' : ''}${spread.value} bp`,
      `当前 LPR：${numberText(form.initialLpr)}%`,
      `调整后 LPR：${numberText(form.scenarioLpr)}%`,
      `当前情景利率：${initialRate}`,
      `第 ${reprice.value} 期起情景利率：${nextRate}`,
      `首期还款：${money(firstPayment)} 元`,
      `重定价后当期还款：${money(repricePayment)} 元`,
      `重定价当期变化（较原利率同期）：${money(paymentChange)} 元`,
      `总利息：${money(result.totalInterest)} 元`,
      '这是手动 LPR 情景测算；实际重定价日、计息天数和执行规则以合同及最新还款计划为准。'
    ]).join('\n')

    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText,
      initialRate,
      scenarioRate: nextRate,
      firstPayment: money(firstPayment),
      repricePayment: money(repricePayment),
      totalInterest: money(result.totalInterest),
      paymentChange: money(paymentChange),
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildExactPrepayResult() {
    const form = this.data.prepayForm
    const context = this.loanContextLines()
    const invalid = (error, level) => ({
      valid: false,
      exactMode: true,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      remainingBalance: '—',
      afterPrepayBalance: '—',
      accruedInterest: '—',
      settlementTotal: '—',
      futureInterestSaved: '—',
      netFutureInterestSaved: '—',
      penalty: '—',
      oldRemainingMonths: '—',
      newRemainingMonths: '—',
      oldMonthlyPayment: '—',
      newMonthlyPayment: '—',
      netSavedLabel: '预计省后续利息',
      penaltyKnown: false,
      netSavedNegative: false,
      scopeText: '',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    const balance = parseNumberField(form.remainingPrincipal, '当前剩余本金', { positive: true, unit: form.unit })
    if (!balance.valid) return invalid(balance.error, balance.level)
    const term = parseNumberField(form.remainingMonths, '剩余期数', { integer: true, min: 1, max: 600 })
    if (!term.valid) return invalid(term.error, term.level)
    const rate = parseNumberField(form.annualRate, rateLabel(form.rateMode), rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)
    const prepay = parseNumberField(form.prepayPrincipal, '提前归还本金', { positive: true, unit: form.unit })
    if (!prepay.valid) return invalid(prepay.error, prepay.level)

    const options = {
      remainingPrincipal: amount(form.remainingPrincipal, form.unit),
      remainingMonths: term.value,
      annualRate: asAnnualRate(form.annualRate, form.rateMode),
      method: form.method,
      prepayPrincipal: amount(form.prepayPrincipal, form.unit),
      reduceMode: form.reduceMode,
      penaltyType: form.penaltyType
    }

    if (form.settlementMode === 'statement') {
      const settlementInterest = parseNumberField(form.settlementInterest, '账单应计利息', { min: 0 })
      if (!settlementInterest.valid) return invalid(settlementInterest.error, settlementInterest.level)
      // 账单应计利息按元；单期计息最长 62 天（同引擎按日上限），超过“剩余本金 × 年利率 × 62/360”基本是单位或金额抄错。
      const settlementLimit = loan.dailyInterest(options.remainingPrincipal, options.annualRate, MAX_ACCRUAL_DAYS, 360)
      if (loan.round(settlementInterest.value, 2) > settlementLimit) {
        return invalid(`账单应计利息超过剩余本金按当前利率计 ${MAX_ACCRUAL_DAYS} 天的利息（${money(settlementLimit)} 元），请核对金额（按元填写）`)
      }
      options.settlementInterest = settlementInterest.value
    } else {
      if (isBlank(form.lastSettledDate) || isBlank(form.prepayDate)) {
        return invalid('请选择最近结息日和提前还款日，或改填账单应计利息', 'hint')
      }
      options.lastSettledDate = form.lastSettledDate
      options.prepayDate = form.prepayDate
      options.dayCount = form.dayCount
    }

    const fixedPenalty = form.penaltyType === 'fixed'
    const penalty = parseOptionalNumber(
      form.penaltyValue,
      fixedPenalty ? '违约金额' : '违约金比例',
      fixedPenalty ? { min: 0 } : { min: 0, max: 100 }
    )
    if (!penalty.valid) return invalid(penalty.error, penalty.level)
    // 固定违约金按元，超过提前归还本金基本是单位或金额填错。
    if (fixedPenalty && penalty.value > options.prepayPrincipal) {
      return invalid('违约金额不能超过提前归还本金，请核对金额（按元填写）')
    }
    options.penaltyValue = penalty.empty ? 0 : penalty.value

    if (form.method === 'equalInstallment' && !loan.isReliableEqualInstallmentSchedule(
      loan.calcEqualInstallment(options.remainingPrincipal, options.annualRate, options.remainingMonths)
    )) return invalid(SCHEDULE_PRECISION_ERROR)

    const result = loan.calcExactPrepayment(options)
    if (!result.valid) return invalid(engineErrorText(result.error))

    const penaltyKnown = !penalty.empty
    let scopeText = result.precisionMode === 'statement'
      ? '账单应计利息已录入；后续还款计划仍按固定利率和剩余期数估算，以结清试算单为准。'
      : `按 ${DAY_COUNT_LABELS[result.dayCount] || result.dayCount} 估算 ${result.accrualDays} 天应计利息；后续还款计划仍为估算。`
    if (!penaltyKnown) scopeText += ' 违约金尚未核对，当前按 0 暂估。'
    const nextPayment = result.schedule[0]
    if (nextPayment && nextPayment.payment !== result.newMonthlyPayment) {
      scopeText += ` 新月供按整期计算，下期扣除已结利息后应还 ${money(nextPayment.payment)} 元。`
    }
    const futureNet = result.netFutureInterestSaved
    const summaryText = !penaltyKnown
      ? (futureNet < 0 ? '后续利息预计多支出约 ' : '预计节省后续计划利息约 ') + money(Math.abs(futureNet)) + ' 元；违约金未核对'
      : (futureNet < 0
          ? '扣违约金后，预计后续计划利息反而多支出约 ' + money(Math.abs(futureNet)) + ' 元'
          : '扣违约金后，预计节省后续计划利息约 ' + money(futureNet) + ' 元')
    const copyText = context.concat([
      '提前还款口径：' + scopeText,
      `原还款方式：${methodName(form.method)}`,
      rateText(form.annualRate, form.rateMode),
      `剩余本金：${money(result.remainingBalance)} 元`,
      `提前归还本金：${money(result.prepayPrincipal)} 元`,
      `本次结算预计支付：${money(result.settlementTotal)} 元（含应计利息 ${money(result.accruedInterest)} 元、${penaltyKnown ? '违约金 ' + money(result.penalty) + ' 元' : '违约金未核对，当前按 0 暂估'}）`,
      `预计节省后续计划利息：${money(result.futureInterestSaved)} 元` + (penaltyKnown ? '' : '（未含未核对违约金）'),
      penaltyKnown ? `扣违约金后预计节省后续计划利息：${money(result.netFutureInterestSaved)} 元` : '',
      `原剩余期数：${result.oldRemainingMonths} 期`,
      `新剩余期数：${result.newRemainingMonths} 期`,
      `原月供：${money(result.oldMonthlyPayment)} 元`,
      `新月供：${money(result.newMonthlyPayment)} 元`
    ].filter(Boolean)).join('\n')

    return {
      valid: true,
      exactMode: true,
      error: '',
      errorLevel: '',
      summaryText,
      scopeText,
      penaltyKnown,
      netSavedLabel: penaltyKnown ? '扣违约金后省后续利息' : '预计省后续利息（未含违约金）',
      remainingBalance: money(result.remainingBalance),
      afterPrepayBalance: money(result.afterPrepayBalance),
      accruedInterest: money(result.accruedInterest),
      settlementTotal: money(result.settlementTotal),
      futureInterestSaved: money(result.futureInterestSaved),
      netFutureInterestSaved: money(result.netFutureInterestSaved),
      penalty: penaltyKnown ? money(result.penalty) : '未核对',
      netSavedNegative: result.netFutureInterestSaved < 0,
      oldRemainingMonths: result.oldRemainingMonths,
      newRemainingMonths: result.newRemainingMonths,
      oldMonthlyPayment: money(result.oldMonthlyPayment),
      newMonthlyPayment: money(result.newMonthlyPayment),
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm),
      copyText
    }
  },

  buildPrepayResult() {
    const form = this.data.prepayForm
    if (form.mode === 'exact') return this.buildExactPrepayResult()
    const context = this.loanContextLines()
    const invalid = (error, level) => ({
      valid: false,
      error,
      errorLevel: level || 'error',
      summaryText: '',
      remainingBalance: '—',
      afterPrepayBalance: '—',
      oldRemainingInterest: '—',
      newRemainingInterest: '—',
      interestSaved: '—',
      penalty: '—',
      netSaved: '—',
      netSavedNegative: false,
      oldRemainingMonths: '—',
      newRemainingMonths: '—',
      oldMonthlyPaymentLabel: '原月供',
      oldMonthlyPayment: '—',
      newMonthlyPayment: '—',
      netSavedLabel: '预计省利息',
      penaltyKnown: false,
      scopeText: '',
      schedulePreview: [],
      copyText: invalidCopy(context, error)
    })

    // 校验顺序与界面一致：本金 → 当前剩余本金 → 利率 → 总期数 → 已还期数 → 提前还款金额 → 违约金。
    const principalField = parseNumberField(form.principal, '贷款本金', { positive: true, unit: form.unit })
    if (!principalField.valid) return invalid(principalField.error, principalField.level)
    const currentBalanceField = parseOptionalNumber(form.currentBalance, '当前剩余本金', { positive: true, unit: form.unit })
    if (!currentBalanceField.valid) return invalid(currentBalanceField.error, currentBalanceField.level)
    const rate = parseNumberField(form.annualRate, rateLabel(form.rateMode), rateLimit(form.rateMode))
    if (!rate.valid) return invalid(rate.error, rate.level)
    const term = parseNumberField(form.months, '总期数', { integer: true, min: 1, max: 600 })
    if (!term.valid) return invalid(term.error, term.level)
    const paid = parseNumberField(form.paidMonths, '已还期数', { integer: true, min: 0, max: term.value })
    if (!paid.valid) return invalid(paid.error, paid.level)
    const prepay = parseNumberField(form.prepayAmount, '提前归还本金', { positive: true, unit: form.unit })
    if (!prepay.valid) return invalid(prepay.error, prepay.level)
    const penaltyField = form.penaltyMode === 'amount'
      ? parseOptionalNumber(form.penaltyAmount, '违约金额', { min: 0, unit: form.unit })
      : parseOptionalNumber(form.penaltyPercent, '违约金比例', { min: 0, max: 100 })
    if (!penaltyField.valid) return invalid(penaltyField.error, penaltyField.level)

    const penaltyKnown = !penaltyField.empty
    const principal = amount(form.principal, form.unit)
    const currentBalance = currentBalanceField.empty
      ? undefined
      : amount(form.currentBalance, form.unit)
    if (currentBalance !== undefined && currentBalance > principal) return invalid('当前剩余本金不能超过原贷款本金')

    const annualRate = asAnnualRate(form.annualRate, form.rateMode)
    const result = loan.calcPrepayment(
      principal,
      annualRate,
      term.value,
      paid.value,
      amount(form.prepayAmount, form.unit),
      form.reduceMode,
      form.penaltyMode === 'percent' ? numberOrZero(form.penaltyPercent) : 0,
      form.penaltyMode === 'amount' ? amount(form.penaltyAmount, form.unit) : 0,
      form.method,
      currentBalance,
      { strict: true }
    )
    if (!result.valid) return invalid(engineErrorText(result.error))
    if (form.penaltyMode === 'amount' && amount(form.penaltyAmount, form.unit) > amount(form.prepayAmount, form.unit)) {
      return invalid(`违约金额不能超过提前归还本金，请核对金额和单位（当前按${form.unit === 'wan' ? '万' : '元'}填写）`)
    }
    const rebuiltFromCurrentBalance = result.rebuiltFromCurrentBalance === true
    const scopeText = rebuiltFromCurrentBalance
      ? '已按填写的当前余额、当前利率和剩余期数重建后续估算计划；实际月供、利息以最新还款计划和结清试算单为准。'
      : ''
    const copyText = context.concat([
      `贷款本金：${money(principal)} 元`,
      `原还款方式：${methodName(form.method)}`,
      rateText(form.annualRate, form.rateMode),
      `总期数：${term.value} 期`,
      `已还期数：${paid.value} 期`,
      rebuiltFromCurrentBalance ? '后续计划口径：按账单余额重建后续计划估算' : '',
      `剩余本金：${money(result.remainingBalance)} 元`,
      `提前归还本金：${money(amount(form.prepayAmount, form.unit))} 元`,
      `提前还款后本金：${money(result.afterPrepayBalance)} 元`,
      penaltyKnown ? `节省利息：${money(result.interestSaved)} 元` : '',
      penaltyKnown ? `违约金：${money(result.penalty)} 元` : '违约金：未核对（当前按 0 暂估）',
      penaltyKnown
        ? `净省（扣违约金）：${money(result.netSaved)} 元`
        : `预计节省利息：${money(result.interestSaved)} 元（未含未核对违约金）`,
      `原剩余期数：${result.oldRemainingMonths} 期`,
      `新剩余期数：${result.newRemainingMonths} 期`,
      `新月供：${money(result.newMonthlyPayment)} 元`
    ].filter(Boolean)).join('\n')

    const prepaySummary = !penaltyKnown
      ? (result.interestSaved < 0 ? '利息预计多支出约 ' : '预计节省利息约 ') + money(Math.abs(result.interestSaved)) + ' 元；违约金未核对'
      : (result.netSaved < 0
          ? '扣违约金后不划算，净亏约 ' + money(Math.abs(result.netSaved)) + ' 元'
          : '扣违约金后净省约 ' + money(result.netSaved) + ' 元')
    return {
      valid: true,
      error: '',
      errorLevel: '',
      summaryText: prepaySummary,
      remainingBalance: money(result.remainingBalance),
      afterPrepayBalance: money(result.afterPrepayBalance),
      oldRemainingInterest: money(result.oldRemainingInterest),
      newRemainingInterest: money(result.newRemainingInterest),
      interestSaved: money(result.interestSaved),
      penalty: penaltyKnown ? money(result.penalty) : '未核对',
      penaltyKnown,
      netSaved: money(result.netSaved),
      netSavedLabel: penaltyKnown ? '净省（扣违约金）' : '预计省利息（未含违约金）',
      netSavedNegative: result.netSaved < 0,
      oldRemainingMonths: result.oldRemainingMonths,
      newRemainingMonths: result.newRemainingMonths,
      rebuiltFromCurrentBalance,
      oldMonthlyPaymentLabel: rebuiltFromCurrentBalance ? '按当前余额估算月供' : '原月供',
      oldMonthlyPayment: money(result.oldMonthlyPayment),
      newMonthlyPayment: money(result.newMonthlyPayment),
      scopeText,
      schedulePreview: schedulePreview(result.schedule, this.data.scheduleStartYm, paid.value),
      copyText
    }
  }
})
