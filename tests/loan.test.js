const assert = require('assert')
const loan = require('../utils/loan')

function closeTo(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`)
}

const m5 = loan.calcEqualInstallment(350000, 13.14, 36)
closeTo(m5.monthlyPayment, 11816.5, 0.2)
closeTo(m5.totalInterest, 75394, 5)

const zeroRate = loan.calcEqualInstallment(120000, 0, 12)
closeTo(zeroRate.monthlyPayment, 10000, 0.01)
closeTo(zeroRate.totalInterest, 0, 0.01)

const tinyRate = loan.calcEqualInstallment(120000, 0.000000000001, 12)
closeTo(tinyRate.monthlyPayment, 10000, 0.01)
assert.ok(Number.isFinite(tinyRate.monthlyPayment))

const equalPrincipal = loan.calcEqualPrincipal(120000, 12, 12)
closeTo(equalPrincipal.firstPayment, 11200, 0.01)
closeTo(equalPrincipal.lastPayment, 10100, 0.01)

const interestOnly = loan.calcInterestOnly(120000, 12, 12)
closeTo(interestOnly.firstPayment, 1200, 0.01)
closeTo(interestOnly.lastPayment, 121200, 0.01)

const negativeInput = loan.calcEqualInstallment(-100000, -12, 12)
closeTo(negativeInput.monthlyPayment, 0, 0.01)
closeTo(negativeInput.totalInterest, 0, 0.01)

const actual = loan.calcActualRate(350000, 11816.5, 36, 0.59)
closeTo(actual.monthlyRate, 0.01095, 0.000001)
closeTo(actual.annualNominalRate, 0.1314, 0.00001)
assert.ok(actual.claimedMultiple > 1.8)

const flat = loan.calcFlatMonthly(350000, 0.59, 36)
closeTo(flat.monthlyPayment, 11787.22, 0.01)
assert.ok(flat.actualAnnualEffectiveRate > 0.13)

const combo = loan.calcCompositeLoan(1000000, 3.45, 500000, 2.85, 360, 'equalInstallment')
assert.strictEqual(combo.schedule.length, 360)
assert.ok(combo.totalInterest > 0)

const affordable = loan.calcAffordableLoan(11816.5, 13.14, 36, 'equalInstallment')
closeTo(affordable.principal, 350000, 5)
closeTo(affordable.monthlyPayment, 11816.5, 0.2)

const prepay = loan.calcPrepayment(350000, 13.14, 36, 12, 50000, 'term')
assert.ok(prepay.interestSaved > 0)
assert.ok(prepay.newRemainingMonths < prepay.oldRemainingMonths)

const paidOff = loan.calcPrepayment(350000, 13.14, 36, 36, 50000, 'term')
closeTo(paidOff.remainingBalance, 0, 0.01)
assert.strictEqual(paidOff.newRemainingMonths, 0)
assert.strictEqual(paidOff.schedule.length, 0)

assert.strictEqual(loan.toNumber('', 30), 30)
assert.strictEqual(loan.toNumber('   ', 7), 7)
assert.strictEqual(loan.toNumber(',', 5), 5)
assert.strictEqual(loan.toNumber(''), 0)
assert.strictEqual(loan.toNumber('1,234.5'), 1234.5)
assert.strictEqual(loan.normalizeMonths(9999), 600)
assert.strictEqual(loan.normalizeMonths(''), 1)

// balloon=0 与旧行为一致
closeTo(loan.inferMonthlyRateFromPayment(350000, 11816.5, 36, 0), 0.01095, 0.000001)
// 尾款往返：闭式月供反推应还原利率
;(function () {
  const P = 200000, B = 80000, m = 36, r = 0.012
  const pay = (P - B / Math.pow(1 + r, m)) * r / (1 - Math.pow(1 + r, -m))
  closeTo(loan.inferMonthlyRateFromPayment(P, pay, m, B), r, 0.0000001)
})()
// 月供×期数+尾款 恰好等于本金 → 零利率
assert.strictEqual(loan.inferMonthlyRateFromPayment(120000, 3000, 12, 84000), 0)

;(function () {
  const P = 200000, B = 80000, m = 36, r = 0.012
  const res = loan.calcBalloonLoan(P, 14.4, m, B)
  const pay = (P - B / Math.pow(1 + r, m)) * r / (1 - Math.pow(1 + r, -m))
  closeTo(res.monthlyPayment, pay, 0.001)
  // 明细按分入账后，尾期用于吸收累计分币差；应与理论值保持在合理分币范围内
  closeTo(res.lastPayment, pay + B, 0.5)
  closeTo(res.totalInterest, pay * m + B - P, 0.5)
  closeTo(res.schedule[m - 1].balance, 0, 0.000001)
  assert.strictEqual(res.balloonAmount, B)
})()
// 尾款为0 退化成等额本息
closeTo(loan.calcBalloonLoan(350000, 13.14, 36, 0).monthlyPayment,
  loan.calcEqualInstallment(350000, 13.14, 36).monthlyPayment, 0.000001)
// 零利率
closeTo(loan.calcBalloonLoan(120000, 0, 12, 60000).monthlyPayment, 5000, 0.000001)
closeTo(loan.calcBalloonLoan(120000, 0, 12, 60000).lastPayment, 65000, 0.000001)
// 尾款超本金 → 夹到本金，月供=纯利息
closeTo(loan.calcBalloonLoan(100000, 12, 12, 999999).monthlyPayment, 1000, 0.01)

// fee=0：含费口径与名义口径一致（含 V1 兼容）
;(function () {
  const res = loan.calcActualRate(350000, 11816.5, 36, 0.59)
  assert.strictEqual(res.feeAdjustedMonthlyRate, res.monthlyRate)
  assert.strictEqual(res.upfrontFee, 0)
})()
// 收费 → 含费利率必然更高；且往返可还原
;(function () {
  const net = 340000, m = 36, r = 0.0125
  const pay = net * r * Math.pow(1 + r, m) / (Math.pow(1 + r, m) - 1)
  const res = loan.calcActualRate(350000, pay, m, 1, 10000)
  closeTo(res.feeAdjustedMonthlyRate, r, 0.0000001)
  assert.ok(res.feeAdjustedMonthlyRate > res.monthlyRate)
  closeTo(res.claimedMultiple, r / 0.01, 0.0000001)
  closeTo(res.claimedMonthlyGap, r - 0.01, 0.0000001)
  closeTo(res.totalInterest, pay * m - 350000, 0.01)
})()

// 比例违约金：3% × 50000 = 1500
;(function () {
  const res = loan.calcPrepayment(350000, 13.14, 36, 12, 50000, 'term', 3)
  closeTo(res.penalty, 1500, 0.000001)
  closeTo(res.netSaved, res.interestSaved - 1500, 0.000001)
})()
// 固定额优先于比例
closeTo(loan.calcPrepayment(350000, 13.14, 36, 12, 50000, 'term', 3, 2000).penalty, 2000, 0.000001)
// 违约金按实际还入的钱算（提前额超过剩余本金时）
;(function () {
  const res = loan.calcPrepayment(350000, 13.14, 36, 12, 9999999, 'term', 3)
  closeTo(res.penalty, res.remainingBalance * 0.03, 0.01)
})()
// 一次还清且选择降低月供：不应保留空的剩余期数
;(function () {
  const res = loan.calcPrepayment(350000, 13.14, 36, 12, 9999999, 'payment', 3)
  closeTo(res.afterPrepayBalance, 0, 0.01)
  assert.strictEqual(res.newRemainingMonths, 0)
  assert.strictEqual(res.newMonthlyPayment, 0)
  assert.strictEqual(res.schedule.length, 0)
})()
// 净省可为负：临近结清还大额+高违约金
assert.ok(loan.calcPrepayment(350000, 13.14, 36, 34, 20000, 'term', 10).netSaved < 0)
// 兼容：不传违约金参数 → penalty 0, netSaved = interestSaved
;(function () {
  const res = loan.calcPrepayment(350000, 13.14, 36, 12, 50000, 'term')
  assert.strictEqual(res.penalty, 0)
  closeTo(res.netSaved, res.interestSaved, 0.000001)
})()


// 精确分币：所有明细合计必须与汇总完全一致
function toCents(value) {
  return Math.round(Number(value) * 100)
}

function assertScheduleBalances(result) {
  const principalCents = result.schedule.reduce((sum, row) => sum + toCents(row.principal), 0)
  const interestCents = result.schedule.reduce((sum, row) => sum + toCents(row.interest), 0)
  const paymentCents = result.schedule.reduce((sum, row) => sum + toCents(row.payment), 0)
  result.schedule.forEach((row) => {
    assert.strictEqual(toCents(row.payment), toCents(row.principal) + toCents(row.interest))
  })
  assert.strictEqual(principalCents, toCents(result.principal))
  assert.strictEqual(interestCents, toCents(result.totalInterest))
  assert.strictEqual(paymentCents, toCents(result.totalPayment))
  assert.strictEqual(paymentCents, principalCents + interestCents)
  assert.strictEqual(toCents(result.schedule[result.schedule.length - 1].balance), 0)
}

assertScheduleBalances(loan.calcEqualInstallment(1000000, 3.1, 360))
assertScheduleBalances(loan.calcEqualPrincipal(1000000, 3.1, 360))
assertScheduleBalances(loan.calcInterestOnly(120000, 12, 12))
assertScheduleBalances(loan.calcBalloonLoan(200000, 14.4, 36, 80000))
assertScheduleBalances(loan.calcCompositeLoan(1000000, 3.45, 500000, 2.85, 360, 'equalInstallment'))

// 等额本息按分入账时，末期会吸收累计舍入；不能把正常小额长贷误判为计划失真。
;(function () {
  const smallLongTerm = loan.calcEqualInstallment(10000, 4.9, 360)
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(smallLongTerm), true)

  // 恰好能归还 1 分本金的计划不是“月供不足”的强制钳制，末期金额需保留给用户核对。
  const oneCentPrincipal = loan.calcEqualInstallment(100000, 24, 600)
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(oneCentPrincipal), true)

  const forcedOneCentPrincipal = loan.calcEqualInstallment(100000, 30, 600)
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(forcedOneCentPrincipal), false)
})()

// 通用现金流 IRR：尾款贷与先息后本均应往返回原利率
;(function () {
  const P = 200000, B = 80000, m = 36, r = 0.012
  const pay = (P - B / Math.pow(1 + r, m)) * r / (1 - Math.pow(1 + r, -m))
  const cashflows = Array(m).fill(pay)
  cashflows[m - 1] += B
  const solved = loan.solveMonthlyRateFromCashflows(P, cashflows)
  assert.strictEqual(solved.valid, true)
  closeTo(solved.rate, r, 0.0000001)

  const actual = loan.calcActualRate(P, pay, m, 0, 0, { balloon: B })
  assert.strictEqual(actual.valid, true)
  closeTo(actual.monthlyRate, r, 0.0000001)
})()

;(function () {
  const cashflows = Array(12).fill(1200)
  cashflows[11] += 120000
  const solved = loan.solveMonthlyRateFromCashflows(120000, cashflows)
  assert.strictEqual(solved.valid, true)
  closeTo(solved.rate, 0.01, 0.0000001)
})()

// 现金流不足不能伪装成 0% 利率
;(function () {
  const solved = loan.solveMonthlyRateFromCashflows(120000, Array(12).fill(1000))
  assert.strictEqual(solved.valid, false)
  assert.strictEqual(solved.error, 'insufficientCashflow')
})()

// 前置费用达到本金时必须判无效
;(function () {
  const res = loan.calcActualRate(350000, 11816.5, 36, 0.59, 350000)
  assert.strictEqual(res.valid, false)
  assert.strictEqual(res.error, 'invalidNetPrincipal')
})()

// 提前还款支持等额本金与当前余额覆盖
;(function () {
  const base = loan.calcEqualPrincipal(1000000, 3.1, 360)
  const res = loan.calcPrepayment(1000000, 3.1, 360, 120, 100000, 'payment', 0, 0, 'equalPrincipal')
  closeTo(res.remainingBalance, base.schedule[119].balance, 0.01)
  assert.strictEqual(res.method, 'equalPrincipal')
  assert.ok(res.interestSaved > 0)
  assert.ok(res.newMonthlyPayment < res.oldMonthlyPayment)
})()

;(function () {
  const res = loan.calcPrepayment(1000000, 3.1, 360, 120, 100000, 'term', 0, 0, 'equalInstallment', 700000)
  closeTo(res.remainingBalance, 700000, 0.01)
  assert.strictEqual(res.usedCurrentBalance, true)
  closeTo(res.oldMonthlyPayment, loan.calcEqualInstallment(1000000, 3.1, 360).monthlyPayment, 0.01)
})()

;(function () {
  const base = loan.calcEqualPrincipal(1000000, 3.1, 360)
  const res = loan.calcPrepayment(1000000, 3.1, 360, 120, 100000, 'term', 0, 0, 'equalPrincipal', 700000)
  const expectedInterest = Math.round(700000 * (3.1 / 100 / 12) * 100) / 100
  closeTo(res.oldMonthlyPayment, base.schedule[120].principal + expectedInterest, 0.01)
})()

// 页面快速估算启用严格校验；旧接口默认行为保持兼容。
;(function () {
  const paidOff = loan.calcPrepayment(100000, 5, 12, 12, 10000, 'term', 0, 0, 'equalInstallment', 50000, { strict: true })
  assert.strictEqual(paidOff.valid, false)
  assert.strictEqual(paidOff.error, 'loanAlreadyPaidOff')

  const exceedsBalance = loan.calcPrepayment(100000, 5, 12, 6, 90000, 'term', 0, 0, 'equalInstallment', undefined, { strict: true })
  assert.strictEqual(exceedsBalance.valid, false)
  assert.strictEqual(exceedsBalance.error, 'prepayExceedsBalance')

  const balanceExceedsOriginalPrincipal = loan.calcPrepayment(100000, 5, 12, 6, 1000, 'term', 0, 0, 'equalInstallment', 100000.01, { strict: true })
  assert.strictEqual(balanceExceedsOriginalPrincipal.valid, false)
  assert.strictEqual(balanceExceedsOriginalPrincipal.error, 'remainingBalanceExceedsPrincipal')
  // 缺省严格模式前的旧调用仍保持历史行为。
  assert.strictEqual(loan.calcPrepayment(100000, 5, 12, 6, 1000, 'term', 0, 0, 'equalInstallment', 100000.01).valid, true)

  // 账单余额与按当前利率从头推算值不一致时，应以账单余额、当前利率和剩余期数重建后续估算计划。
  const repricedBalance = 952638.97
  const remainingMonths = 324
  const rebuiltInstallment = loan.calcEqualInstallment(repricedBalance, 3.1, remainingMonths)
  const rebuiltPrincipal = loan.calcEqualPrincipal(repricedBalance, 3.1, remainingMonths)
  ;['term', 'payment'].forEach(function (mode) {
    const installment = loan.calcPrepayment(1000000, 3.1, 360, 36, 100000, mode, 0, 0, 'equalInstallment', repricedBalance, { strict: true })
    assert.strictEqual(installment.valid, true)
    assert.strictEqual(installment.rebuiltFromCurrentBalance, true)
    closeTo(installment.oldMonthlyPayment, rebuiltInstallment.schedule[0].payment, 0.01)
    assert.ok(installment.interestSaved > 0)

    const principal = loan.calcPrepayment(1000000, 3.1, 360, 36, 100000, mode, 0, 0, 'equalPrincipal', repricedBalance, { strict: true })
    assert.strictEqual(principal.valid, true)
    assert.strictEqual(principal.rebuiltFromCurrentBalance, true)
    closeTo(principal.oldMonthlyPayment, rebuiltPrincipal.schedule[0].payment, 0.01)
    assert.ok(principal.interestSaved > 0)
  })

  const inferredBalance = loan.calcEqualInstallment(1000000, 3.1, 360).schedule[35].balance
  ;[-1, 1].forEach(function (delta) {
    const repriced = loan.calcPrepayment(1000000, 3.1, 360, 36, 100000, 'term', 0, 0, 'equalInstallment', inferredBalance + delta, { strict: true })
    assert.strictEqual(repriced.valid, true)
    assert.strictEqual(repriced.rebuiltFromCurrentBalance, true)
  })
  const matchingBalance = loan.calcPrepayment(1000000, 3.1, 360, 36, 100000, 'term', 0, 0, 'equalInstallment', inferredBalance, { strict: true })
  assert.strictEqual(matchingBalance.valid, true)
  assert.strictEqual(matchingBalance.rebuiltFromCurrentBalance, false)

  const normalEqualPrincipal = loan.calcPrepayment(100000, 3.1, 12, 6, 1, 'payment', 0, 0, 'equalPrincipal', 50000, { strict: true })
  assert.strictEqual(normalEqualPrincipal.valid, true)
  assert.strictEqual(loan.calcPrepayment(100000, 3.1, 12, 6, 1, 'term', 0, 0, 'equalPrincipal', 50000, { strict: true }).valid, true)

  // 原等额本金计划的分币本金序列必须从“已还期数后的下一期”继续，不能从第一期重放。
  const unevenPrincipalBase = loan.calcEqualPrincipal(100001, 3.1, 12)
  const unevenPrincipalBalance = unevenPrincipalBase.schedule[3].balance
  ;[undefined, unevenPrincipalBalance].forEach(function (balance) {
    const term = loan.calcPrepayment(100001, 3.1, 12, 4, 1, 'term', 0, 0, 'equalPrincipal', balance, { strict: true })
    assert.strictEqual(term.valid, true)
    closeTo(term.schedule[0].principal, unevenPrincipalBase.schedule[4].principal, 0.001)
  })

  const normalEqualInstallment = loan.calcPrepayment(10000, 3.1, 12, 1, 1, 'payment', 0, 0, 'equalInstallment', 9178.44, { strict: true })
  assert.strictEqual(normalEqualInstallment.valid, true)
  assert.strictEqual(loan.calcPrepayment(10000, 3.1, 12, 1, 1, 'term', 0, 0, 'equalInstallment', 9178.44, { strict: true }).valid, true)

  const longEqualPrincipal = loan.calcPrepayment(100000, 3.1, 240, 1, 1, 'term', 0, 0, 'equalPrincipal', 99583.33, { strict: true })
  assert.strictEqual(longEqualPrincipal.valid, true)

  const longEqualInstallment = loan.calcPrepayment(1000000, 3.1, 360, 180, 1, 'term', 0, 0, 'equalInstallment', 614058.47, { strict: true })
  assert.strictEqual(longEqualInstallment.valid, true)

  const nearTermWithoutBalance = loan.calcPrepayment(100000, 0.1, 240, 224, 1, 'term', 0, 0, 'equalInstallment', undefined, { strict: true })
  assert.strictEqual(nearTermWithoutBalance.valid, true)
  const nearTermWithBalance = loan.calcPrepayment(100000, 0.1, 240, 224, 1, 'term', 0, 0, 'equalInstallment', 6730.13, { strict: true })
  assert.strictEqual(nearTermWithBalance.valid, true)

  // 高利率长周期对分币舍入敏感；严格路径应按同一逐期口径重算，而非误判为输入错误。
  const extremeRatePrepay = loan.calcPrepayment(100000, 24, 600, 1, 1, 'term', 0, 0, 'equalInstallment', undefined, { strict: true })
  assert.strictEqual(extremeRatePrepay.valid, true)
  assert.strictEqual(extremeRatePrepay.newRemainingMonths, 562)
  closeTo(extremeRatePrepay.interestSaved, 108832.61, 0.01)

  const longHighRatePrepay = loan.calcPrepayment(100000, 15, 600, 1, 1, 'term', 0, 0, 'equalInstallment', undefined, { strict: true })
  assert.strictEqual(longHighRatePrepay.valid, true)
  assert.strictEqual(longHighRatePrepay.newRemainingMonths, 599)

  // 账单余额与原计划不一致时，以账单余额重建后续估算计划，不沿用原计划的大额末期校正。
  const mismatchedExtremeBalance = loan.calcPrepayment(100000, 24, 600, 1, 1, 'term', 0, 0, 'equalInstallment', 100000, { strict: true })
  assert.strictEqual(mismatchedExtremeBalance.valid, true)
  assert.strictEqual(mismatchedExtremeBalance.rebuiltFromCurrentBalance, true)

})()

// 正负数四舍五入必须对称，且不输出负零
assert.strictEqual(loan.round(1.005, 2), 1.01)
assert.strictEqual(loan.round(-1.005, 2), -1.01)
assert.strictEqual(loan.round(2.675, 2), 2.68)
assert.strictEqual(loan.round(-2.675, 2), -2.68)
assert.strictEqual(loan.formatMoney(-0.0001), '0.00')
assert.strictEqual(loan.formatMoney(6752.28), '6752.28')
assert.strictEqual(loan.formatMoney(195437.72), '195437.72')
assert.ok(!loan.formatMoney(1000000).includes(','))

// 二期：综合融资成本。费用在放款日或还款日发生，不能混入合同利息。
;(function () {
  const contract = loan.calcEqualInstallment(150000, 6, 36)
  const noFee = loan.calcComprehensiveFinancing({
    principal: 150000,
    annualRate: 6,
    months: 36,
    purposeFunding: 150000
  })
  assert.strictEqual(noFee.valid, true)
  closeTo(noFee.totalFinancingCost, contract.totalInterest, 0.001)
  closeTo(noFee.monthlyIrr, 0.06 / 12, 0.0000001)

  const res = loan.calcComprehensiveFinancing({
    principal: 150000,
    annualRate: 6,
    months: 36,
    method: 'equalInstallment',
    purposeFunding: 145000,
    upfrontFee: 2000,
    periodicFee: 10
  })
  assert.strictEqual(res.valid, true)
  closeTo(res.contractInterest, contract.totalInterest, 0.001)
  closeTo(res.totalRepayment, contract.totalPayment, 0.001)
  closeTo(res.totalPeriodicFee, 360, 0.001)
  closeTo(res.financingFees, 2360, 0.001)
  closeTo(res.declaredFinancingFees, 2360, 0.001)
  // 已填写实际给车商的金额时，前置费默认视为从贷款中代扣，不能再扣第二次。
  assert.strictEqual(res.upfrontFeePayment, 'deducted')
  closeTo(res.netFunding, 145000, 0.001)
  closeTo(res.nonPurposePrincipal, 5000, 0.001)
  closeTo(res.deductedUpfrontFee, 2000, 0.001)
  closeTo(res.unallocatedFinancedAmount, 3000, 0.001)
  closeTo(res.nonInterestFinancingCost, 5360, 0.001)
  closeTo(res.totalFinancingCost, contract.totalPayment + 360 - 145000, 0.001)
  closeTo(res.totalFinancingCost, res.contractInterest + res.nonInterestFinancingCost, 0.001)
  assert.ok(res.monthlyIrr > 0.007)
  assert.ok(res.maxPeriodicOutflow > contract.monthlyPayment)
  assert.strictEqual(res.cashflows.length, 36)
  assert.strictEqual(res.schedule[0].periodicFee, 10)
})()

;(function () {
  const contract = loan.calcEqualInstallment(150000, 6, 36)
  const cashFee = loan.calcComprehensiveFinancing({
    principal: 150000,
    annualRate: 6,
    months: 36,
    purposeFunding: 145000,
    upfrontFee: 2000,
    upfrontFeePayment: 'cash'
  })
  assert.strictEqual(cashFee.valid, true)
  assert.strictEqual(cashFee.upfrontFeePayment, 'cash')
  closeTo(cashFee.netFunding, 143000, 0.001)
  closeTo(cashFee.totalFinancingCost, contract.totalPayment + 2000 - 145000, 0.001)
  closeTo(cashFee.nonPurposePrincipal, 5000, 0.001)
  closeTo(cashFee.unallocatedFinancedAmount, 5000, 0.001)
  closeTo(cashFee.nonInterestFinancingCost, 7000, 0.001)
  closeTo(cashFee.totalFinancingCost, cashFee.contractInterest + cashFee.nonInterestFinancingCost, 0.001)

  // 现金另付的服务费发生在放款日，最高单次现金压力不能只看月供。
  const pressure = loan.calcComprehensiveFinancing({
    principal: 1200,
    annualRate: 0,
    months: 12,
    purposeFunding: 1200,
    upfrontFee: 500,
    upfrontFeePayment: 'cash'
  })
  assert.strictEqual(pressure.valid, true)
  closeTo(pressure.maxPeriodicOutflow, 100, 0.001)
  closeTo(pressure.maxCashPressure, 500, 0.001)
  closeTo(pressure.maxSingleCashOutflow, 500, 0.001)
})()

;(function () {
  const balloon = loan.calcBalloonLoan(200000, 14.4, 36, 80000)
  const res = loan.calcComprehensiveFinancing({
    principal: 200000,
    annualRate: 14.4,
    months: 36,
    balloonAmount: 80000,
    purposeFunding: 200000
  })
  assert.strictEqual(res.valid, true)
  closeTo(res.totalRepayment, balloon.totalPayment, 0.001)
  closeTo(res.maxPeriodicOutflow, balloon.lastPayment, 0.001)
  assert.ok(res.maxPeriodicOutflow > res.schedule[0].cashflow)
})()

;(function () {
  const invalid = loan.calcComprehensiveFinancing({
    principal: 100000, annualRate: 6, months: 12, purposeFunding: 100001
  })
  assert.strictEqual(invalid.valid, false)
  assert.strictEqual(invalid.error, 'invalidPurposeFunding')

  const deductedFeeExceedsGap = loan.calcComprehensiveFinancing({
    principal: 150000,
    annualRate: 6,
    months: 36,
    purposeFunding: 149000,
    upfrontFee: 2000,
    upfrontFeePayment: 'deducted'
  })
  assert.strictEqual(deductedFeeExceedsGap.valid, false)
  assert.strictEqual(deductedFeeExceedsGap.error, 'deductedFeeExceedsFundingGap')
})()

// 车贷落地价：全部实际付出必须恒等于落地价加融资成本。
;(function () {
  const res = loan.calcCarLandedCost({
    vehiclePrice: 200000,
    discount: 10000,
    purchaseTax: 10000,
    insurance: 6000,
    registration: 1000,
    requiredOptions: 0,
    purposeFunding: 145000,
    upfrontFee: 2000,
    totalRepayment: 164278.44
  })
  assert.strictEqual(res.valid, true)
  closeTo(res.landedCost, 207000, 0.001)
  closeTo(res.cashAtPurchase, 64000, 0.001)
  closeTo(res.financingCost, 21278.44, 0.001)
  closeTo(res.totalPaid, 228278.44, 0.001)
  closeTo(res.totalPaid, res.landedCost + res.financingCost, 0.001)

  const financing = loan.calcComprehensiveFinancing({
    principal: 150000, annualRate: 6, months: 36,
    purposeFunding: 145000, upfrontFee: 2000, periodicFee: 10
  })
  const chained = loan.calcCarLandedCost({
    vehiclePrice: 200000,
    discount: 10000,
    purchaseTax: 10000,
    insurance: 6000,
    registration: 1000,
    financing
  })
  assert.strictEqual(chained.valid, true)
  closeTo(chained.financingCost, financing.totalFinancingCost, 0.001)
  closeTo(chained.totalPaid, chained.landedCost + chained.financingCost, 0.001)
})()

;(function () {
  // 服务费若直接从放款中代扣，首期现金与融资成本都不能再把它加第二遍。
  const deducted = loan.calcCarLandedCost({
    vehiclePrice: 200000,
    purposeFunding: 145000,
    upfrontFee: 5000,
    upfrontFeePayment: 'deducted',
    totalRepayment: 164278.44
  })
  assert.strictEqual(deducted.valid, true)
  closeTo(deducted.cashAtPurchase, 55000, 0.001)
  closeTo(deducted.financingCost, 19278.44, 0.001)
  closeTo(deducted.totalPaid, 219278.44, 0.001)
  closeTo(deducted.totalPaid, deducted.landedCost + deducted.financingCost, 0.001)

  const invalidDeducted = loan.calcCarLandedCost({
    vehiclePrice: 200000,
    purposeFunding: 145000,
    upfrontFee: 5000,
    upfrontFeePayment: 'deducted',
    totalRepayment: 149999.99
  })
  assert.strictEqual(invalidDeducted.valid, false)
  assert.strictEqual(invalidDeducted.error, 'deductedFeeNotInContract')
})()

;(function () {
  const invalid = loan.calcCarLandedCost({
    vehiclePrice: 200000,
    purposeFunding: 200001
  })
  assert.strictEqual(invalid.valid, false)
  assert.strictEqual(invalid.error, 'fundingExceedsLandedCost')

  const subCentVehiclePrice = loan.calcCarLandedCost({ vehiclePrice: 0.001 })
  assert.strictEqual(subCentVehiclePrice.valid, false)
  assert.strictEqual(subCentVehiclePrice.error, 'invalidVehiclePrice')
})()

// 分段利率：单段必须与原固定利率还款表一致；改价后等额本息重算剩余月供。
;(function () {
  const fixed = loan.calcRatePathSchedule({
    principal: 1000000,
    months: 360,
    method: 'equalInstallment',
    ratePath: [{ effectiveMonth: 1, annualRate: 3.1 }]
  })
  const original = loan.calcEqualInstallment(1000000, 3.1, 360)
  assert.strictEqual(fixed.valid, true)
  assertScheduleBalances(fixed)
  closeTo(fixed.totalPayment, original.totalPayment, 0.001)
  closeTo(fixed.totalInterest, original.totalInterest, 0.001)
  closeTo(fixed.schedule[0].payment, original.schedule[0].payment, 0.001)
  assert.deepStrictEqual(fixed.schedule, original.schedule)
  assert.strictEqual(fixed.isRateScenario, true)
  assert.strictEqual(fixed.repricingUnit, 'month')
})()

;(function () {
  const staged = loan.calcRatePathSchedule({
    principal: 100000,
    months: 24,
    method: 'equalInstallment',
    ratePath: [
      { effectiveMonth: 1, annualRate: 3.6 },
      { effectiveMonth: 13, annualRate: 4.2 }
    ]
  })
  assert.strictEqual(staged.valid, true)
  assert.strictEqual(staged.ratePath.length, 2)
  assert.ok(staged.schedule[12].payment > staged.schedule[11].payment)
  const firstMonthlyRate = 0.036 / 12
  const firstPayment = 100000 * firstMonthlyRate * Math.pow(1 + firstMonthlyRate, 24) /
    (Math.pow(1 + firstMonthlyRate, 24) - 1)
  const balanceAfter12 = 100000 * Math.pow(1 + firstMonthlyRate, 12) - firstPayment *
    (Math.pow(1 + firstMonthlyRate, 12) - 1) / firstMonthlyRate
  const secondMonthlyRate = 0.042 / 12
  const expectedRecastPayment = balanceAfter12 * secondMonthlyRate * Math.pow(1 + secondMonthlyRate, 12) /
    (Math.pow(1 + secondMonthlyRate, 12) - 1)
  closeTo(staged.paymentChanges[1].monthlyPayment, expectedRecastPayment, 0.5)
  assertScheduleBalances(staged)
})()

;(function () {
  const lpr = loan.calcRatePathSchedule({
    principal: 100000,
    months: 24,
    method: 'equalPrincipal',
    lprPath: [
      { effectiveMonth: 1, lprBps: 360 },
      { effectiveMonth: 13, lprBps: 330 }
    ],
    spreadBps: -30
  })
  assert.strictEqual(lpr.valid, true)
  closeTo(lpr.ratePath[0].annualRate, 3.3, 0.000001)
  closeTo(lpr.ratePath[1].annualRate, 3, 0.000001)
  assert.strictEqual(lpr.ratePathType, 'lpr')
  closeTo(lpr.initialAnnualRate, 3.3, 0.000001)
  closeTo(lpr.finalAnnualRate, 3, 0.000001)
  assertScheduleBalances(lpr)

  const smallLongLpr = loan.calcRatePathSchedule({
    principal: 10000,
    months: 360,
    method: 'equalInstallment',
    lprPath: [{ effectiveMonth: 1, lpr: 4.9 }]
  })
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(smallLongLpr), true)

  const forcedMinimumLpr = loan.calcRatePathSchedule({
    principal: 100000,
    months: 600,
    method: 'equalInstallment',
    ratePath: [
      { effectiveMonth: 1, annualRate: 30 },
      { effectiveMonth: 2, annualRate: 3.1 }
    ]
  })
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(forcedMinimumLpr), false)

  const invalid = loan.calcRatePathSchedule({
    principal: 100000,
    months: 24,
    method: 'equalInstallment',
    ratePath: [{ effectiveMonth: 2, annualRate: 3.1 }]
  })
  assert.strictEqual(invalid.valid, false)
  assert.strictEqual(invalid.error, 'invalidRatePath')

  const subCentPrincipal = loan.calcRatePathSchedule({
    principal: 0.001,
    months: 12,
    annualRate: 3.1
  })
  assert.strictEqual(subCentPrincipal.valid, false)
  assert.strictEqual(subCentPrincipal.error, 'invalidPrincipal')
})()

// 精确提前还款：账单利息优先；没有账单时才按日计息估算。
;(function () {
  const statement = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 20000,
    reduceMode: 'payment',
    settlementInterest: 321.23,
    penaltyType: 'percentOfPrepay',
    penaltyValue: 3
  })
  assert.strictEqual(statement.valid, true)
  assert.strictEqual(statement.precisionMode, 'statement')
  closeTo(statement.accruedInterest, 321.23, 0.001)
  closeTo(statement.penalty, 600, 0.001)
  closeTo(statement.settlementTotal, 20921.23, 0.001)
  assert.ok(statement.newMonthlyPayment < statement.oldMonthlyPayment)
})()

;(function () {
  const daily = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 20000,
    reduceMode: 'term',
    lastSettledDate: '2026-01-01',
    prepayDate: '2026-01-16',
    dayCount: 'ACT_365F',
    penaltyType: 'fixed',
    penaltyValue: 500
  })
  assert.strictEqual(daily.valid, true)
  assert.strictEqual(daily.precisionMode, 'dailyEstimate')
  assert.strictEqual(daily.accrualDays, 15)
  closeTo(daily.accruedInterest, 493.15, 0.001)
  closeTo(daily.penalty, 500, 0.001)
  assert.ok(daily.newRemainingMonths < daily.oldRemainingMonths)
  const principalCents = daily.schedule.reduce((sum, row) => sum + toCents(row.principal), 0)
  assert.strictEqual(principalCents, toCents(daily.afterPrepayBalance))
  assert.strictEqual(toCents(daily.schedule[daily.schedule.length - 1].balance), 0)
})()

;(function () {
  const day360 = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 10000,
    reduceMode: 'payment',
    lastSettledDate: '2026-01-01',
    prepayDate: '2026-02-01',
    dayCount: '30_360',
    penaltyType: 'percentOfBalance',
    penaltyValue: 3
  })
  assert.strictEqual(day360.valid, true)
  assert.strictEqual(day360.accrualDays, 30)
  assert.strictEqual(day360.dayCountConvention, '30_360_US')
  closeTo(day360.accruedInterest, 1000, 0.001)
  closeTo(day360.penalty, 3000, 0.001)

  const actual360 = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 10000,
    reduceMode: 'payment',
    lastSettledDate: '2026-01-01',
    prepayDate: '2026-02-01',
    dayCount: 'ACT_360'
  })
  assert.strictEqual(actual360.valid, true)
  assert.strictEqual(actual360.accrualDays, 31)
  closeTo(actual360.accruedInterest, 1033.33, 0.001)

  // 30/360 US 要把二月底视同第 30 天，不能按真实 31 天把利息多算成 33 天。
  const februaryEnd = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 1,
    reduceMode: 'term',
    lastSettledDate: '2026-02-28',
    prepayDate: '2026-03-31',
    dayCount: '30_360'
  })
  assert.strictEqual(februaryEnd.valid, true)
  assert.strictEqual(februaryEnd.accrualDays, 30)
  closeTo(februaryEnd.accruedInterest, 1000, 0.001)

  const equalPrincipal = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalPrincipal',
    prepayPrincipal: 20000,
    reduceMode: 'payment',
    settlementInterest: 0
  })
  assert.strictEqual(equalPrincipal.valid, true)
  assert.ok(equalPrincipal.newMonthlyPayment < equalPrincipal.oldMonthlyPayment)

  const paidOff = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 100000,
    reduceMode: 'term',
    settlementInterest: 0
  })
  assert.strictEqual(paidOff.valid, true)
  assert.strictEqual(paidOff.newRemainingMonths, 0)
  assert.strictEqual(paidOff.schedule.length, 0)

  const tooMuch = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12,
    method: 'equalInstallment', prepayPrincipal: 100001,
    settlementInterest: 0
  })
  assert.strictEqual(tooMuch.valid, false)
  assert.strictEqual(tooMuch.error, 'prepayExceedsBalance')

  const unsupported = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12,
    method: 'interestOnly', prepayPrincipal: 10000, settlementInterest: 0
  })
  assert.strictEqual(unsupported.valid, false)
  assert.strictEqual(unsupported.error, 'unsupportedMethod')

  const variableRate = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12,
    method: 'equalInstallment', prepayPrincipal: 10000, settlementInterest: 0,
    lprPath: [{ effectiveMonth: 1, lpr: 3.6 }]
  })
  assert.strictEqual(variableRate.valid, false)
  assert.strictEqual(variableRate.error, 'unsupportedRatePath')

  const rateEvents = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12,
    method: 'equalInstallment', prepayPrincipal: 10000, settlementInterest: 0,
    rateEvents: [{ effectiveMonth: 1, annualRate: 3.6 }]
  })
  assert.strictEqual(rateEvents.valid, false)
  assert.strictEqual(rateEvents.error, 'unsupportedRatePath')

  const insufficientCustomPayment = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    monthlyPayment: 1100,
    prepayPrincipal: 1,
    settlementInterest: 0
  })
  assert.strictEqual(insufficientCustomPayment.valid, false)
  assert.strictEqual(insufficientCustomPayment.error, 'paymentInsufficient')

  const mismatchedCustomPayment = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    monthlyPayment: 10000,
    prepayPrincipal: 1,
    settlementInterest: 0
  })
  assert.strictEqual(mismatchedCustomPayment.valid, false)
  assert.strictEqual(mismatchedCustomPayment.error, 'paymentTermMismatch')

  const incompatibleCustomPayment = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalPrincipal',
    monthlyPayment: 5000,
    prepayPrincipal: 1,
    settlementInterest: 0
  })
  assert.strictEqual(incompatibleCustomPayment.valid, false)
  assert.strictEqual(incompatibleCustomPayment.error, 'unsupportedCustomPayment')

  const invalidBalloon = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    balloonAmount: -1,
    prepayPrincipal: 1,
    settlementInterest: 0
  })
  assert.strictEqual(invalidBalloon.valid, false)
  assert.strictEqual(invalidBalloon.error, 'invalidBalloonAmount')

  const belowOneCent = loan.calcExactPrepayment({
    remainingPrincipal: 100000,
    remainingMonths: 24,
    annualRate: 12,
    method: 'equalInstallment',
    prepayPrincipal: 0.001,
    settlementInterest: 0
  })
  assert.strictEqual(belowOneCent.valid, false)
  assert.strictEqual(belowOneCent.error, 'invalidPrepayPrincipal')
})()

// 十进制输入的 x.xx5 必须四舍五入进位（含 2 以上的金额），正负对称。
assert.strictEqual(loan.round(10000.005, 2), 10000.01)
assert.strictEqual(loan.round(-10000.005, 2), -10000.01)
assert.strictEqual(loan.round(2.175, 2), 2.18)
assert.strictEqual(loan.round(2.135, 2), 2.14)
assert.strictEqual(loan.formatMoney(10000.005), '10000.01')
assert.strictEqual(loan.calcEqualInstallment(10000.005, 0, 1).principal, 10000.01)
for (let k = 0; k < 2000000; k += 7) {
  const text = Math.floor(k / 100) + '.' + String(k % 100).padStart(2, '0') + '5'
  assert.strictEqual(loan.round(Number(text), 2), (k + 1) / 100, text)
  assert.strictEqual(loan.round(-Number(text), 2), -(k + 1) / 100, '-' + text)
}

// 0 息贷款按分舍入的标注月供：总还款只比本金少几分钱时视为 0 息，含费口径照常反推。
;(function () {
  const P = 120000, n = 36, pay = 3333.33, fee = 3000
  const noFee = loan.calcActualRate(P, pay, n, 0, 0)
  assert.strictEqual(noFee.valid, true)
  assert.strictEqual(noFee.monthlyRate, 0)
  const withFee = loan.calcActualRate(P, pay, n, 0, fee)
  assert.strictEqual(withFee.valid, true)
  let lo = 0, hi = 1
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2
    if (pay * (1 - Math.pow(1 + mid, -n)) / mid > P - fee) lo = mid
    else hi = mid
  }
  closeTo(withFee.feeAdjustedMonthlyRate, (lo + hi) / 2, 1e-9)
  // 不传容差时求解器保持旧行为；超过每期 1 分的缺口仍是现金流不足。
  assert.strictEqual(loan.solveMonthlyRateFromCashflows(P, Array(n).fill(pay)).error, 'insufficientCashflow')
  const tolerated = loan.solveMonthlyRateFromCashflows(P, Array(n).fill(pay), { roundingToleranceCents: n })
  assert.strictEqual(tolerated.valid, true)
  assert.strictEqual(tolerated.zeroRate, true)
  assert.strictEqual(tolerated.roundingShortfall, true)
  assert.strictEqual(loan.calcActualRate(P, 3333.32, n, 0, 0).error, 'insufficientCashflow')
  // 不传容差时，总还款比本金少不到半分也仍按旧版判为现金流不足。
  ;[[1000, [999.996]], [1000, [333.333, 333.333, 333.333]], [100, [33.3333, 33.3333, 33.3333]]].forEach(([p, flows]) => {
    assert.strictEqual(loan.solveMonthlyRateFromCashflows(p, flows).error, 'insufficientCashflow')
  })
})()

// 负数、非数字、无穷大的现金流不能被静默夹成 0 后照常反推。
;(function () {
  ;[[600, -100, 600], [NaN, 'abc', 1200], [Infinity, 1200]].forEach((cashflows) => {
    const solved = loan.solveMonthlyRateFromCashflows(1000, cashflows)
    assert.strictEqual(solved.valid, false)
    assert.strictEqual(solved.error, 'invalidCashflow')
    const actualRate = loan.calcActualRate(1000, 0, 3, 0, 0, { cashflows })
    assert.strictEqual(actualRate.valid, false)
    assert.strictEqual(actualRate.error, 'invalidCashflow')
  })
  assert.strictEqual(loan.solveMonthlyRateFromCashflows(1200, ['600', '600']).valid, true)
})()

// 复利年化超过 10000% 基本是单位填错，不输出科学计数法式的离谱利率。
;(function () {
  const absurd = loan.calcActualRate(100, 1000000, 12, 0, 0)
  assert.strictEqual(absurd.valid, false)
  assert.strictEqual(absurd.error, 'rateTooHigh')
  assert.strictEqual(loan.calcActualRate(10000, 1000, 12, 0, 9990).error, 'rateTooHigh')
  const high = loan.calcActualRate(10000, 2000, 12, 0, 0)
  assert.strictEqual(high.valid, true)
  assert.ok(high.annualEffectiveRate < 100)
})()

// 月供预算反推：整张明细每一期（含末期分币补差）都不能超过预算。
;(function () {
  ;[[8000, 3.1, 360, 'equalInstallment'], [8000, 3.1, 600, 'equalInstallment'], [1000, 0, 600, 'equalInstallment'],
    [5000, 4.9, 360, 'equalInstallment'], [3000, 3.1, 600, 'equalInstallment'], [8000, 0, 600, 'equalPrincipal'],
    [5000, 4.9, 360, 'equalPrincipal'], [11816.5, 13.14, 36, 'equalInstallment']].forEach(([budget, rate, n, method]) => {
    const res = loan.calcAffordableLoan(budget, rate, n, method)
    const maxRow = Math.max(...res.schedule.map((row) => toCents(row.payment)))
    assert.ok(maxRow <= toCents(budget), `${budget}/${rate}/${n}/${method} max ${maxRow}`)
    const r = rate / 1200
    const pv = method === 'equalPrincipal'
      ? (r === 0 ? budget * n : budget / (1 / n + r))
      : (r === 0 ? budget * n : budget * (1 - Math.pow(1 + r, -n)) / r)
    closeTo(res.principal, pv, 10)
  })
  // 0 利率有精确解：可贷本金 = 预算（分）× 期数，浮点乘积偏小也不能丢 1 分。
  ;[[1000.05, 12], [99.99, 3], [4.35, 100]].forEach(([budget, n]) => {
    const exactCents = Math.round(budget * 100) * n
    ;['equalInstallment', 'equalPrincipal'].forEach((method) => {
      const res = loan.calcAffordableLoan(budget, 0, n, method)
      assert.strictEqual(toCents(res.principal), exactCents, `${budget}/${n}/${method}`)
      assert.ok(Math.max(...res.schedule.map((row) => toCents(row.payment))) <= Math.round(budget * 100))
    })
  })
})()

// 极高利率下 (1+r)^n 溢出不能让月供变 NaN、反推本金变成 100 元。
;(function () {
  const r = 3000 / 1200
  closeTo(loan.calcEqualInstallment(100000, 3000, 600).monthlyPayment, 100000 * r / (1 - Math.pow(1 + r, -600)), 0.01)
  const afford = loan.calcAffordableLoan(5000, 3000, 600)
  closeTo(afford.principal, 5000 * (1 - Math.pow(1 + r, -600)) / r, 0.02)
  assert.strictEqual(loan.isReliableEqualInstallmentSchedule(afford), false)
})()

// 分币合计超出安全整数范围时，等额本息计划不能再判为可靠。
assert.strictEqual(loan.isReliableEqualInstallmentSchedule(loan.calcEqualInstallment(1e14, 4.9, 360)), false)
assert.strictEqual(loan.isReliableEqualInstallmentSchedule(loan.calcEqualInstallment(1e10, 4.9, 360)), true)

// 平息换算按累计目标分摊：小额长期时末期不为负，0 费率不会反推出正利率。
;(function () {
  const tiny = loan.calcFlatMonthly(100, 0, 600)
  assert.ok(tiny.lastPayment >= 0)
  closeTo(tiny.lastPayment, 100 / 600, 0.01)
  assert.strictEqual(tiny.actualMonthlyRate, 0)
  closeTo(loan.calcFlatMonthly(1000, 0.5, 600).lastPayment, (1000 + 1000 * 0.005 * 600) / 600, 0.01)
  assert.strictEqual(loan.calcFlatMonthly(1, 0, 120).actualMonthlyRate, 0)
})()

// 降低月供后的新计划同样要做可靠性检查，不能用 1 分本金钳制的计划高估省息。
;(function () {
  const quick = loan.calcPrepayment(100000, 24, 600, 0, 99000, 'payment', 0, 0, 'equalInstallment', undefined, { strict: true })
  assert.strictEqual(quick.valid, false)
  assert.strictEqual(quick.error, 'unreliableSchedule')
  const exact = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 600, annualRate: 24, method: 'equalInstallment',
    prepayPrincipal: 99000, reduceMode: 'payment', settlementInterest: 0
  })
  assert.strictEqual(exact.valid, false)
  assert.strictEqual(exact.error, 'unreliableSchedule')
  assert.strictEqual(loan.calcPrepayment(100000, 24, 600, 0, 99000, 'payment').valid, true)
})()

// 账单/按日模式：按分标注的自定义月供或每期本金留下的分币尾差由末期吸收。
;(function () {
  const principalRes = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 7, annualRate: 0, method: 'equalPrincipal',
    principalPayment: 14285.71, prepayPrincipal: 1000, reduceMode: 'payment', settlementInterest: 0
  })
  assert.strictEqual(principalRes.valid, true)
  assert.strictEqual(principalRes.oldRemainingMonths, 7)
  ;[50000, 100000, 123456.78, 300000].forEach((P) => {
    ;[3.1, 4.2, 4.9, 6, 12].forEach((rate) => {
      ;[12, 36, 60, 120, 360].forEach((n) => {
        const r = rate / 1200
        const pay = Math.round(P * r / (1 - Math.pow(1 + r, -n)) * 100) / 100
        const res = loan.calcExactPrepayment({
          remainingPrincipal: P, remainingMonths: n, annualRate: rate, method: 'equalInstallment',
          monthlyPayment: pay, prepayPrincipal: 1000, reduceMode: 'term', settlementInterest: 0
        })
        assert.strictEqual(res.valid, true, `${P}/${rate}/${n} ${res.error}`)
        assert.strictEqual(res.oldRemainingMonths, n)
        const ep = loan.calcExactPrepayment({
          remainingPrincipal: P, remainingMonths: n, annualRate: rate, method: 'equalPrincipal',
          principalPayment: Math.round(P / n * 100) / 100, prepayPrincipal: 1000, reduceMode: 'payment', settlementInterest: 0
        })
        assert.strictEqual(ep.valid, true, `EP ${P}/${rate}/${n} ${ep.error}`)
      })
    })
  })

  // 提前还款额小于原计划末期分币补差时，缩短期限也不能误报月供不足。
  ;[0.01, 0.5, 0.92].forEach((prepay) => {
    ;[['equalInstallment', 360], ['equalPrincipal', 300]].forEach(([method, n]) => {
      const res = loan.calcExactPrepayment({
        remainingPrincipal: 1000000, remainingMonths: n, annualRate: 3.1, method,
        prepayPrincipal: prepay, reduceMode: 'term', settlementInterest: 0
      })
      assert.strictEqual(res.valid, true, `${method} ${prepay} ${res.error}`)
      const principalCents = res.schedule.reduce((sum, row) => sum + toCents(row.principal), 0)
      assert.strictEqual(principalCents, 100000000 - toCents(prepay))
      assert.strictEqual(toCents(res.schedule[res.schedule.length - 1].balance), 0)
    })
  })
})()

// 按日/账单模式：结算按全部余额结息到提前还款日；新旧计划首期都只保留本期剩余部分，同一期不重复计息。
;(function () {
  const r = 0.12 / 12
  const accrued = Math.round(100000 * 0.12 * 15 / 365 * 100) / 100
  const remainingRatio = 1 - accrued / (100000 * r)
  const pay = 100000 * r / (1 - Math.pow(1 + r, -24))
  const oldTotalInterest = { equalInstallment: pay * 24 - 100000, equalPrincipal: 100000 * r * 25 / 2 }
  ;['term', 'payment'].forEach(function (reduceMode) {
    ;['equalInstallment', 'equalPrincipal'].forEach(function (method) {
      const res = loan.calcExactPrepayment({
        remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method,
        prepayPrincipal: 20000, reduceMode,
        lastSettledDate: '2026-01-01', prepayDate: '2026-01-16', dayCount: 'ACT_365F'
      })
      assert.strictEqual(res.valid, true)
      closeTo(res.accruedInterest, accrued, 0.001)
      closeTo(res.schedule[0].interest, 80000 * r * remainingRatio, 0.011)
      assert.ok(res.accruedInterest + res.schedule[0].interest <= 100000 * r + 0.001)
      closeTo(res.oldRemainingInterest, oldTotalInterest[method] - 100000 * r * (1 - remainingRatio), 0.1)
      closeTo(res.interestSaved, res.oldRemainingInterest - res.newRemainingInterest, 0.001)
      const principalCents = res.schedule.reduce((sum, row) => sum + toCents(row.principal), 0)
      assert.strictEqual(principalCents, 8000000)
      res.schedule.forEach((row) => assert.strictEqual(toCents(row.payment), toCents(row.principal) + toCents(row.interest)))
    })
  })
  const statement = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method: 'equalInstallment',
    prepayPrincipal: 20000, reduceMode: 'payment', settlementInterest: 321.23
  })
  closeTo(statement.schedule[0].interest, 80000 * r * (1 - 321.23 / 1000), 0.011)
  closeTo(statement.newMonthlyPayment, 80000 * r / (1 - Math.pow(1 + r, -24)), 0.01)
})()

// 计息区间跨了多个还款周期（选错年份、逾期或跳期）不能按单期结息估算。
;(function () {
  const base = {
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method: 'equalInstallment',
    prepayPrincipal: 20000, reduceMode: 'term'
  }
  const withDates = (lastSettledDate, prepayDate, dayCount) =>
    loan.calcExactPrepayment(Object.assign({}, base, { lastSettledDate, prepayDate, dayCount }))
  assert.strictEqual(withDates('2024-01-01', '2026-01-01', 'ACT_365F').error, 'accrualPeriodTooLong')
  assert.strictEqual(withDates('2026-01-01', '2026-03-05', 'ACT_365F').error, 'accrualPeriodTooLong')
  assert.strictEqual(withDates('2026-01-01', '2026-03-04', '30_360').error, 'accrualPeriodTooLong')
  const grace = withDates('2026-01-01', '2026-03-04', 'ACT_365F')
  assert.strictEqual(grace.valid, true)
  assert.strictEqual(grace.accrualDays, 62)
})()

// 链式传入无效的融资结果时，落地价不能静默按全款计算。
;(function () {
  const failed = loan.calcComprehensiveFinancing({
    principal: 150000, annualRate: 6, months: 36, purposeFunding: 145000, upfrontFee: 8000, upfrontFeePayment: 'deducted'
  })
  assert.strictEqual(failed.valid, false)
  const landed = loan.calcCarLandedCost({ vehiclePrice: 200000, financing: failed })
  assert.strictEqual(landed.valid, false)
  assert.strictEqual(landed.error, failed.error)
})()

// 尾款只能配等额本息；指定等额本金或先息后本时不能静默改成尾款贷。
;(function () {
  ;['equalPrincipal', 'interestOnly'].forEach((method) => {
    const res = loan.calcComprehensiveFinancing({ principal: 120000, annualRate: 6, months: 12, method, balloonAmount: 20000, purposeFunding: 120000 })
    assert.strictEqual(res.valid, false)
    assert.strictEqual(res.error, 'balloonMethodConflict')
  })
  const balloon = loan.calcComprehensiveFinancing({ principal: 120000, annualRate: 6, months: 12, method: 'equalInstallment', balloonAmount: 20000, purposeFunding: 120000 })
  assert.strictEqual(balloon.valid, true)
  assert.strictEqual(balloon.method, 'balloon')
})()

// 期数校验与实际使用同一解析口径（逗号按千分位去掉）。
;(function () {
  const ratePath = loan.calcRatePathSchedule({ principal: 120000, months: '3,6', annualRate: 6 })
  assert.strictEqual(ratePath.valid, true)
  assert.strictEqual(ratePath.months, 36)
  assert.strictEqual(ratePath.schedule.length, 36)
  const financing = loan.calcComprehensiveFinancing({ principal: 120000, annualRate: 6, months: '3,6', purposeFunding: 120000 })
  assert.strictEqual(financing.valid, true)
  assert.strictEqual(financing.cashflows.length, 36)
})()

// 1.3.1：利息按整数"分"计算时要消掉浮点尾差，105000×3.65%÷12 = 319.375 元，应四舍五入为 319.38。
;(function () {
  const exactCents = 10500000 * 365 / 120000 // 31937.5，整数运算无误差
  assert.strictEqual(exactCents, 31937.5)
  const interestOnly = loan.calcInterestOnly(105000, 3.65, 60)
  assert.strictEqual(interestOnly.schedule[0].interest, 319.38)
  assert.strictEqual(interestOnly.totalInterest, 319.38 * 60)
  assert.strictEqual(loan.calcEqualPrincipal(105000, 3.65, 60).schedule[0].interest, 319.38)
  assert.strictEqual(loan.calcEqualInstallment(105000, 3.65, 60).schedule[0].interest, 319.38)
})()

// 1.3.1 复核：利息四舍五入要和"整数精确运算"逐分一致，不能把 x.4999999 误进位
;(function () {
  const io = loan.calcInterestOnly(110350.01, 3.4999, 60)
  assert.strictEqual(io.schedule[0].interest, 321.84) // 精确值 32184.49999991667 分
  assert.strictEqual(io.totalInterest, 19310.4)
  // 用 BigInt 精确计算"本金分 × 利率 ÷ 1200"再四舍五入，对照引擎（年化最多 4 位小数，本金到 1000 万）
  let seed = 7
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
  for (let i = 0; i < 20000; i += 1) {
    const cents = BigInt(next() % 1000000000 + 1)
    const rateInt = BigInt(next() % 240000 + 1) // 0.0001% ~ 24%
    const num = cents * rateInt
    const den = 12000000n
    const expected = Number((num * 2n + den) / (den * 2n))
    const got = Math.round(loan.calcInterestOnly(Number(cents) / 100, Number(rateInt) / 10000, 2).schedule[0].interest * 100)
    assert.strictEqual(got, expected, `${cents} 分 @ ${rateInt}`)
  }
})()

console.log('loan calculator checks passed')
