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

;(function () {
  const quick = (strict) => loan.calcPrepayment(1000000, 4.9, 360, 0, 1, 'payment', 0, 0.1, 'equalInstallment', undefined, { strict })
  const exact = (accrual) => loan.calcExactPrepayment(Object.assign({
    remainingPrincipal: 1000000, annualRate: 4.9, remainingMonths: 360,
    prepayPrincipal: 1, reduceMode: 'payment', penaltyValue: 0.1
  }, accrual))
  const statement = exact({ settlementInterest: 0 })
  const daily = exact({ lastSettledDate: '2026-05-01', prepayDate: '2026-05-02', dayCount: 'ACT_360' })
  ;[quick(true), statement, daily].forEach((plan) => {
    assert.strictEqual(plan.valid, true)
    const delta = toCents(plan.oldRemainingInterest) - toCents(plan.newRemainingInterest)
    assert.strictEqual(delta, -89)
    assert.strictEqual(toCents(plan.interestSaved), delta)
    assert.strictEqual(toCents(plan.netSaved), delta - 10)
  })
  assert.strictEqual(statement.futureInterestSaved, -0.89)
  assert.strictEqual(statement.netFutureInterestSaved, -0.99)
  assert.strictEqual(quick(false).interestSaved, 0)
})()

;(function () {
  const reliable = (...args) => loan.isReliableBalloonSchedule(loan.calcBalloonLoan(...args))
  assert.strictEqual(reliable(100000, 150, 120, 50000), false)
  assert.strictEqual(reliable(100000, 120, 120, 50000), false)
  assert.strictEqual(reliable(1000000, 150, 120, 999950), false)
  assert.strictEqual(reliable(200000, 13.14, 36, 80000), true)
  assert.strictEqual(reliable(10000, 15.24, 120, 3000), true)
  assert.strictEqual(reliable(10000, 24, 84, 4000), true)
  assert.strictEqual(reliable(100000, 13.14, 36, 0.01), true)
  assert.strictEqual(reliable(100000, 0, 120, 99999.99), true)
  assert.strictEqual(reliable(100000, 0, 120, 100000), true)
  assert.strictEqual(reliable(100000, 150, 120, 100000), true)
  assert.strictEqual(reliable(100000, 12, 1, 30000), true)
  assert.strictEqual(reliable(100000, 12, 1, 100000), true)
  assert.strictEqual(reliable(100000, 0, 12, 0), true)
  ;[
    [5100, 3.1, 1530, 3583.18],
    [5100, 3.1, 5100, 13.18],
    [5100, 3.1, 0, 5113.18],
    [5100, 0, 5100, 0],
    [1000000000, 0.00000006, 1000000000, 0.05]
  ].forEach(([principal, rate, balloon, expected]) => {
    const plan = loan.calcBalloonLoan(principal, rate, 1, balloon)
    assert.strictEqual(plan.monthlyPayment, expected)
    assert.strictEqual(toCents(plan.monthlyPayment) + toCents(balloon), toCents(plan.lastPayment))
  })
})()

;(function () {
  const car = { vehiclePrice: 150000, purposeFunding: 100000, totalRepayment: 99000, totalPeriodicFee: 1000 }
  ;['cash', 'deducted'].forEach((upfrontFeePayment) => {
    const result = loan.calcCarLandedCost({ ...car, upfrontFeePayment, upfrontFee: 0 })
    assert.strictEqual(result.valid, true)
    assert.strictEqual(result.financingCost, 0)
  })
  assert.strictEqual(loan.calcCarLandedCost({ ...car, upfrontFeePayment: 'deducted', upfrontFee: 0.01 }).error, 'deductedFeeNotInContract')
})()

;(function () {
  const daily = loan.calcExactPrepayment({
    remainingPrincipal: 153000, remainingMonths: 240, annualRate: 2.51, prepayPrincipal: 10000,
    lastSettledDate: '2026-05-01', prepayDate: '2026-07-02', dayCount: 'ACT_360'
  })
  assert.strictEqual(daily.accruedInterest, 661.39)
  assert.strictEqual(loan.dailyInterest(153000, 2.51, 62, 360), daily.accruedInterest)
  assert.strictEqual(loan.dailyInterest(100000, 3.65, 15, 365), 150)
  assert.ok(Number.isNaN(loan.dailyInterest(100000, 3.65, 15, 0)))
})()

;(function () {
  const annualRate = 0.0000001205
  const fixed = loan.calcEqualInstallment(1000000, annualRate, 2)
  const path = loan.calcRatePathSchedule({ principal: 1000000, annualRate, months: 2 })
  const balloon = loan.calcBalloonLoan(1000000, annualRate, 2, 500000)
  assert.deepStrictEqual(fixed.schedule.map(row => row.payment), [500000, 500000])
  assert.deepStrictEqual(path.schedule, fixed.schedule)
  assert.deepStrictEqual(balloon.schedule.map(row => row.payment), [250000, 750000])
  assert.strictEqual(loan.calcAffordableLoan(500000, annualRate, 2).principal, 999999.99)
})()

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

;(function () {
  const cpuMs = (since) => {
    const used = process.cpuUsage(since)
    return (used.user + used.system) / 1000
  }
  const started = process.cpuUsage()
  const huge = loan.calcAffordableLoan(399999999999, 3.1, 360, 'equalInstallment')
  assert.ok(cpuMs(started) < 1000, '12 位月供预算用时 ' + cpuMs(started) + 'ms')
  assert.strictEqual(huge.principal, Number(annuityPrincipalCents(39999999999900n, 3.1, 360)) / 100)
  ;[[20000000, 0.000001, 60, 'equalInstallment'], [453600097.21, 0.001469, 240, 'equalInstallment'],
    [35011846.38, 0.000687, 600, 'equalInstallment'], [3082.32, 0.000199, 600, 'equalPrincipal'],
    [20000000, 0.000001, 60, 'equalPrincipal']].forEach(([budget, rate, n, method]) => {
    const caseStarted = process.cpuUsage()
    const res = loan.calcAffordableLoan(budget, rate, n, method)
    const label = [budget, rate, n, method].join('/')
    assert.ok(cpuMs(caseStarted) < 1000, label + ' 用时 ' + cpuMs(caseStarted) + 'ms')
    const maxRow = Math.max(...res.schedule.map((row) => toCents(row.payment)))
    assert.ok(maxRow <= toCents(budget), label + ' max ' + maxRow)
    const r = rate / 1200
    let annuityFactor = 0
    for (let k = 1; k <= n; k += 1) annuityFactor += Math.pow(1 + r, -k)
    const pv = method === 'equalPrincipal' ? budget / (1 / n + r) : budget * annuityFactor
    assert.ok(res.principal <= pv + 0.01, label + ' principal ' + res.principal)
    assert.ok(res.principal >= pv * (1 - 1e-4), label + ' principal ' + res.principal)
    assert.strictEqual(res.schedule.reduce((sum, row) => sum + toCents(row.principal), 0), toCents(res.principal), label)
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
  let seed = 7n
  const next = () => Number(seed = (seed * 1103515245n + 12345n) % 2147483648n)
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

function halfUpDiv(numerator, denominator) {
  return (numerator * 2n + denominator) / (denominator * 2n)
}

function exactMonthlyInterestCents(balanceCents, rateTimes10000) {
  return halfUpDiv(balanceCents * rateTimes10000, 12000000n)
}

function exactEqualPrincipalRows(principalCents, months) {
  const rows = []
  let repaid = 0n
  for (let i = 1n; i <= months; i += 1n) {
    const cumulative = i === months ? principalCents : halfUpDiv(principalCents * i, months)
    rows.push(cumulative - repaid)
    repaid = cumulative
  }
  return rows
}

function exactEqualPrincipalTermPrepay(principalCents, months, rateTimes10000, paidMonths, prepayCents) {
  const rows = exactEqualPrincipalRows(principalCents, months).slice(paidMonths)
  const startCents = principalCents - exactEqualPrincipalRows(principalCents, months).slice(0, paidMonths).reduce((sum, value) => sum + value, 0n)
  const run = (balance) => {
    let interest = 0n
    let count = 0
    let lastPrincipal = 0n
    for (let i = 0; i < rows.length && balance > 0n; i += 1) {
      lastPrincipal = balance < rows[i] ? balance : rows[i]
      interest += exactMonthlyInterestCents(balance, rateTimes10000)
      balance -= lastPrincipal
      count += 1
    }
    assert.strictEqual(balance, 0n)
    return { interest, count, lastPrincipal }
  }
  const before = run(startCents)
  const after = run(startCents - prepayCents)
  return {
    months: after.count,
    savedCents: Number(before.interest - after.interest),
    lastPrincipalCents: Number(after.lastPrincipal)
  }
}

;(function () {
  ;[[1000000, 300, 3.05, 100000, 270], [1200000, 360, 3.1, 200000, 300], [500000, 240, 3.1, 50000, 216]].forEach(([P, n, rate, prepay, idealMonths]) => {
    const label = `${P}/${n}/${rate}/${prepay}`
    assert.strictEqual(Math.ceil((P - prepay) * n / P), idealMonths, label)
    const expected = exactEqualPrincipalTermPrepay(BigInt(P * 100), BigInt(n), BigInt(Math.round(rate * 10000)), 0, BigInt(prepay * 100))
    assert.strictEqual(expected.months, idealMonths, label)
    const exact = loan.calcExactPrepayment({
      remainingPrincipal: P, remainingMonths: n, annualRate: rate, method: 'equalPrincipal',
      prepayPrincipal: prepay, reduceMode: 'term', settlementInterest: 0
    })
    const quick = loan.calcPrepayment(P, rate, n, 0, prepay, 'term', 0, 0, 'equalPrincipal', undefined, { strict: true })
    assert.strictEqual(exact.valid, true, label)
    assert.strictEqual(quick.valid, true, label)
    assert.strictEqual(quick.newRemainingMonths, expected.months, label)
    assert.strictEqual(toCents(quick.interestSaved), expected.savedCents, label)
    assert.strictEqual(exact.newRemainingMonths, expected.months, label)
    assert.strictEqual(toCents(exact.interestSaved), expected.savedCents, label)
    assert.strictEqual(exact.newRemainingMonths, quick.newRemainingMonths, label)
    assert.strictEqual(toCents(exact.interestSaved), toCents(quick.interestSaved), label)
    assert.strictEqual(toCents(exact.schedule[exact.schedule.length - 1].principal), expected.lastPrincipalCents, label)
    assert.deepStrictEqual(exact.schedule, quick.schedule, label)
  })

  ;[500000, 1000000, 1200000, 922260.84].forEach((P) => {
    ;[24, 120, 300, 360].forEach((n) => {
      ;[0, 3.05, 3.1, 4.9].forEach((rate) => {
        ;[50000, 200000].forEach((prepay) => {
          ;['equalInstallment', 'equalPrincipal'].forEach((method) => {
            ;['term', 'payment'].forEach((reduceMode) => {
              const label = `${P}/${n}/${rate}/${prepay}/${method}/${reduceMode}`
              const exact = loan.calcExactPrepayment({
                remainingPrincipal: P, remainingMonths: n, annualRate: rate, method,
                prepayPrincipal: prepay, reduceMode, settlementInterest: 0
              })
              const quick = loan.calcPrepayment(P, rate, n, 0, prepay, reduceMode, 0, 0, method, undefined, { strict: true })
              assert.strictEqual(exact.valid, true, label)
              assert.strictEqual(quick.valid, true, label)
              assert.strictEqual(exact.newRemainingMonths, quick.newRemainingMonths, label)
              assert.strictEqual(exact.interestSaved, quick.interestSaved, label)
              assert.strictEqual(exact.oldRemainingInterest, quick.oldRemainingInterest, label)
              assert.strictEqual(exact.newMonthlyPayment, quick.newMonthlyPayment, label)
              assert.deepStrictEqual(exact.schedule, quick.schedule, label)
            })
          })
        })
      })
    })
  })
})()

;(function () {
  ;[[10005, 0.35, 18, 63032], [12835, 0.25, 18, 57758], [10125, 0.59, 18, 107528]].forEach(([P, flat, n, expectedCents]) => {
    const label = `${P}/${flat}/${n}`
    const exactCents = Number(halfUpDiv(BigInt(P * 100) * BigInt(Math.round(flat * 100)) * BigInt(n), 10000n))
    assert.strictEqual(exactCents, expectedCents, label)
    const res = loan.calcFlatMonthly(P, flat, n)
    assert.strictEqual(toCents(res.totalInterest), expectedCents, label)
    assert.strictEqual(toCents(res.totalPayment), P * 100 + expectedCents, label)
  })
  let seed = 20261n
  const next = (limit) => {
    seed = (seed * 1103515245n + 12345n) % 2147483648n
    return seed % limit
  }
  let ties = 0
  for (let i = 0; i < 20000; i += 1) {
    const cents = next(300000000n) + 100n
    const rateInt = next(300n) + 1n
    const months = next(120n) + 1n
    const numerator = cents * rateInt * months
    if ((numerator * 2n) % 20000n === 10000n) ties += 1
    const res = loan.calcFlatMonthly(Number(cents) / 100, Number(rateInt) / 100, Number(months))
    assert.strictEqual(toCents(res.totalInterest), Number(halfUpDiv(numerator, 10000n)), `${cents}/${rateInt}/${months}`)
  }
  assert.ok(ties >= 50, `ties ${ties}`)
})()

;(function () {
  assert.strictEqual(loan.formatPercent(0.03625, 2), '3.63%')
  assert.strictEqual(loan.formatPercent(0.03165, 2), '3.17%')
  assert.strictEqual(loan.formatPercent(-0.03625, 2), '-3.63%')
  assert.strictEqual(loan.formatPercent((3.5 + 12.5 / 100) / 100, 2), '3.63%')
  assert.strictEqual(loan.formatPercent((3.04 + 12.5 / 100) / 100, 2), '3.17%')
  assert.strictEqual(loan.formatPercent(0.1314, 2), '13.14%')
  assert.strictEqual(loan.formatPercent(0.01095, 4), '1.0950%')
  assert.strictEqual(loan.formatPercent(0), '0.00%')
  const fixed = (scaled, digits) => {
    const text = String(scaled).padStart(digits + 1, '0')
    return text.slice(0, text.length - digits) + '.' + text.slice(text.length - digits) + '%'
  }
  for (let k = 0; k <= 100000; k += 1) {
    assert.strictEqual(loan.formatPercent(k / 1000 / 100, 2), fixed(Math.floor((k + 5) / 10), 2), `${k}/1000`)
  }
  for (let lprInt = 0; lprInt <= 1000; lprInt += 3) {
    for (let halfBps = -600; halfBps <= 600; halfBps += 7) {
      const thousandths = lprInt * 10 + halfBps * 5
      if (thousandths < 0) continue
      const rate = lprInt / 100 + halfBps / 2 / 100
      assert.strictEqual(loan.formatPercent(rate / 100, 2), fixed(Math.floor((thousandths + 5) / 10), 2), `${lprInt}/${halfBps}`)
    }
  }
  for (let m = 0; m <= 2000; m += 1) {
    assert.strictEqual(loan.formatPercent((12 * m + 6) / 10000 / 100 / 12, 4), fixed(m + 1, 4), `monthly ${m}`)
  }
})()

function exactAccruedInterestCents(balanceCents, rateTimes100, days, denominator) {
  return halfUpDiv(balanceCents * rateTimes100 * days, 10000n * denominator)
}

function exactFirstPeriodRemainingCents(interestCents, accruedCents, balanceCents, rateTimes100) {
  const full = balanceCents * rateTimes100
  const remaining = full - accruedCents * 120000n
  return remaining > 0n ? halfUpDiv(interestCents * remaining, full) : 0n
}

function exactEqualPrincipalInterest(principalCents, months, rateTimes100) {
  let balance = principalCents
  return exactEqualPrincipalRows(principalCents, months).map((principal) => {
    const interest = exactMonthlyInterestCents(balance, rateTimes100 * 100n)
    balance -= principal
    return interest
  })
}

;(function () {
  const accrual = loan.calcExactPrepayment({
    remainingPrincipal: 330000, remainingMonths: 24, annualRate: 3.05, method: 'equalInstallment',
    prepayPrincipal: 50000, reduceMode: 'term',
    lastSettledDate: '2026-10-20', prepayDate: '2026-11-04', dayCount: 'ACT_360'
  })
  assert.strictEqual(accrual.valid, true)
  assert.strictEqual(accrual.accrualDays, 15)
  assert.strictEqual(exactAccruedInterestCents(33000000n, 305n, 15n, 360n), 41938n)
  assert.strictEqual(accrual.accruedInterest, 419.38)
  assert.strictEqual(accrual.settlementTotal, 50419.38)

  const remaining = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 2.85, method: 'equalPrincipal',
    prepayPrincipal: 50000, reduceMode: 'payment',
    lastSettledDate: '2026-03-01', prepayDate: '2026-03-28', dayCount: 'ACT_360'
  })
  assert.strictEqual(remaining.valid, true)
  assert.strictEqual(remaining.accruedInterest, 213.75)
  assert.strictEqual(exactFirstPeriodRemainingCents(11875n, 21375n, 10000000n, 285n), 1188n)
  assert.strictEqual(remaining.schedule[0].interest, 11.88)
  assert.strictEqual(remaining.interestSaved, 1377.5)

  const nearHalfAccrual = loan.calcExactPrepayment({
    remainingPrincipal: 1545103.01, remainingMonths: 24, annualRate: 3.83, method: 'equalInstallment',
    prepayPrincipal: 10000, reduceMode: 'term',
    lastSettledDate: '2026-03-01', prepayDate: '2026-04-23', dayCount: 'ACT_360'
  })
  assert.strictEqual(nearHalfAccrual.accrualDays, 53)
  assert.strictEqual(154510301n * 383n * 53n * 1000000n / 3600000n % 1000000n, 499999n)
  assert.strictEqual(exactAccruedInterestCents(154510301n, 383n, 53n, 360n), 871223n)
  assert.strictEqual(nearHalfAccrual.accruedInterest, 8712.23)

  const nearHalfRemaining = loan.calcExactPrepayment({
    remainingPrincipal: 2030000, remainingMonths: 24, annualRate: 3.85, method: 'equalPrincipal',
    prepayPrincipal: 203000, reduceMode: 'payment', settlementInterest: 2605.17
  })
  assert.strictEqual(exactMonthlyInterestCents(182700000n, 38500n), 586163n)
  assert.strictEqual(586163n * (203000000n * 385n - 260517n * 120000n) * 1000000n / (203000000n * 385n) % 1000000n, 499999n)
  assert.strictEqual(exactFirstPeriodRemainingCents(586163n, 260517n, 203000000n, 385n), 351697n)
  assert.strictEqual(nearHalfRemaining.schedule[0].interest, 3516.97)

  const overAccrued = loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method: 'equalPrincipal',
    prepayPrincipal: 20000, reduceMode: 'payment', settlementInterest: 1500
  })
  const laterInterestCents = (principalCents) =>
    Number(exactEqualPrincipalInterest(principalCents, 24n, 1200n).slice(1).reduce((sum, value) => sum + value, 0n))
  assert.strictEqual(overAccrued.valid, true)
  assert.strictEqual(exactFirstPeriodRemainingCents(80000n, 150000n, 10000000n, 1200n), 0n)
  assert.strictEqual(overAccrued.schedule[0].interest, 0)
  assert.strictEqual(toCents(overAccrued.oldRemainingInterest), laterInterestCents(10000000n))
  assert.strictEqual(toCents(overAccrued.newRemainingInterest), laterInterestCents(8000000n))

  const conventions = [['ACT_360', 360n], ['ACT_365F', 365n], ['30_360', 360n]]
  const rates = [285, 305, 310, 345, 360, 365, 385, 420, 490]
  let accrualTies = 0
  let remainingTies = 0
  let checked = 0
  for (let wan = 1; wan <= 300; wan += 1) {
    const balanceCents = BigInt(wan) * 1000000n
    const prepayYuan = wan * [1000, 2500, 5000][wan % 3]
    const afterCents = balanceCents - BigInt(prepayYuan * 100)
    rates.forEach((rateInt, rateIndex) => {
      const rateTimes100 = BigInt(rateInt)
      const fullCents = balanceCents * rateTimes100
      const oldInterest = exactEqualPrincipalInterest(balanceCents, 2n, rateTimes100)
      const newInterest = exactEqualPrincipalInterest(afterCents, 2n, rateTimes100)
      for (let days = 1; days <= 30; days += 1) {
        conventions.forEach(([dayCount, denominator], conventionIndex) => {
          const accruedCents = exactAccruedInterestCents(balanceCents, rateTimes100, BigInt(days), denominator)
          const accrualTie = (balanceCents * rateTimes100 * BigInt(days) * 2n) % (20000n * denominator) === 10000n * denominator
          const remainingUnits = fullCents - accruedCents * 120000n
          const remainingTie = remainingUnits > 0n && (newInterest[0] * remainingUnits * 2n) % (fullCents * 2n) === fullCents
          if (!accrualTie && !remainingTie && (wan + rateIndex + days + conventionIndex) % 23 !== 0) return
          if (accrualTie) accrualTies += 1
          if (remainingTie) remainingTies += 1
          checked += 1
          const label = `${wan}万/${rateInt}/${days}/${dayCount}`
          const res = loan.calcExactPrepayment({
            remainingPrincipal: wan * 10000, remainingMonths: 2, annualRate: rateInt / 100, method: 'equalPrincipal',
            prepayPrincipal: prepayYuan, reduceMode: 'payment',
            lastSettledDate: '2026-03-01', prepayDate: `2026-03-${String(days + 1).padStart(2, '0')}`, dayCount
          })
          assert.strictEqual(res.valid, true, label)
          assert.strictEqual(res.accrualDays, days, label)
          assert.strictEqual(toCents(res.accruedInterest), Number(accruedCents), label)
          const oldFirst = exactFirstPeriodRemainingCents(oldInterest[0], accruedCents, balanceCents, rateTimes100)
          const newFirst = exactFirstPeriodRemainingCents(newInterest[0], accruedCents, balanceCents, rateTimes100)
          assert.strictEqual(toCents(res.schedule[0].interest), Number(newFirst), label)
          assert.strictEqual(toCents(res.oldRemainingInterest), Number(oldFirst + oldInterest[1]), label)
          assert.strictEqual(toCents(res.newRemainingInterest), Number(newFirst + newInterest[1]), label)
          assert.strictEqual(toCents(res.interestSaved), Number(oldFirst + oldInterest[1] - newFirst - newInterest[1]), label)
        })
      }
    })
  }
  assert.ok(accrualTies >= 1000, `accrual ties ${accrualTies}`)
  assert.ok(remainingTies >= 1000, `remaining ties ${remainingTies}`)
  assert.ok(checked >= 10000, `checked ${checked}`)
})()

function annuityRatio(annualRatePercent, months) {
  const rate = BigInt(Math.round(annualRatePercent * 1000000))
  const scale = 1200000000n
  const growth = (scale + rate) ** BigInt(months)
  return [rate * growth, scale * (growth - scale ** BigInt(months))]
}

function annuityPaymentCents(balanceCents, annualRatePercent, months) {
  const [top, bottom] = annuityRatio(annualRatePercent, months)
  return halfUpDiv(balanceCents * top, bottom)
}

function annuityPrincipalCents(paymentCents, annualRatePercent, months) {
  const [top, bottom] = annuityRatio(annualRatePercent, months)
  return paymentCents * bottom / top
}

function exactFixedPaymentRows(balanceCents, rateTimes10000, paymentCents, maxMonths) {
  const rows = []
  let balance = balanceCents
  for (let i = 1; i <= maxMonths && balance > 0n; i += 1) {
    const interest = exactMonthlyInterestCents(balance, rateTimes10000)
    let principal = paymentCents - interest
    assert.ok(principal > 0n)
    if (i === maxMonths || principal > balance) principal = balance
    balance -= principal
    rows.push({ principal, interest, balance })
  }
  return rows
}

function sumCents(rows, field) {
  return Number(rows.reduce((sum, row) => sum + row[field], 0n))
}

;(function () {
  const lprPlan = (P, n, method, spreadBps, events) => loan.calcRatePathSchedule({
    principal: P, months: n, method, spreadBps, lprPath: events.map(([effectiveMonth, lpr]) => ({ effectiveMonth, lpr }))
  })
  ;[[2900000, 360, 3.6, 0, 13], [1000000, 360, 3.6, -30, 359], [1230000, 240, 3.85, 55, 25], [880000, 300, 3.5, 12.5, 61]].forEach(([P, n, lpr, spreadBps, month]) => {
    ;['equalInstallment', 'equalPrincipal'].forEach((method) => {
      const label = `${P}/${n}/${lpr}/${spreadBps}/${month}/${method}`
      const scenario = lprPlan(P, n, method, spreadBps, [[1, lpr], [month, lpr]])
      const unchanged = lprPlan(P, n, method, spreadBps, [[1, lpr]])
      assert.strictEqual(scenario.valid, true, label)
      assert.deepStrictEqual(scenario.schedule, unchanged.schedule, label)
      assert.strictEqual(scenario.totalInterest, unchanged.totalInterest, label)
      assert.strictEqual(scenario.totalPayment, unchanged.totalPayment, label)
      assert.strictEqual(toCents(scenario.schedule[month - 1].payment) - toCents(unchanged.schedule[month - 1].payment), 0, label)
      assert.strictEqual(scenario.paymentChanges.length, 2, label)
      assert.strictEqual(scenario.paymentChanges[1].effectiveMonth, month, label)
      assert.strictEqual(scenario.paymentChanges[1].monthlyPayment, unchanged.schedule[month - 1].payment, label)
    })
  })

  const paymentCents = annuityPaymentCents(290000000n, 3.6, 360)
  assert.strictEqual(paymentCents, 1318472n)
  const fixedRows = exactFixedPaymentRows(290000000n, 36000n, paymentCents, 360)
  assert.strictEqual(fixedRows.length, 360)
  const same = lprPlan(2900000, 360, 'equalInstallment', 0, [[1, 3.6], [13, 3.6]])
  assert.strictEqual(toCents(same.schedule[12].payment), Number(paymentCents))
  assert.strictEqual(toCents(same.totalInterest), sumCents(fixedRows, 'interest'))
  assert.strictEqual(same.totalInterest, 1846495.97)
  assert.strictEqual(same.totalInterest, loan.calcEqualInstallment(2900000, 3.6, 360).totalInterest)

  const balanceAfter12 = fixedRows[11].balance
  const recastCents = annuityPaymentCents(balanceAfter12, 3.3, 348)
  assert.notStrictEqual(recastCents, paymentCents)
  const lowered = lprPlan(2900000, 360, 'equalInstallment', 0, [[1, 3.6], [13, 3.3]])
  assert.strictEqual(toCents(lowered.schedule[11].payment), Number(paymentCents))
  assert.strictEqual(toCents(lowered.schedule[12].payment), Number(recastCents))
  const loweredRows = fixedRows.slice(0, 12).concat(exactFixedPaymentRows(balanceAfter12, 33000n, recastCents, 348))
  assert.strictEqual(toCents(lowered.totalInterest), sumCents(loweredRows, 'interest'))

  const repeated = lprPlan(2900000, 360, 'equalInstallment', 0, [[1, 3.6], [13, 3.3], [25, 3.3]])
  assert.deepStrictEqual(repeated.schedule, lowered.schedule)
  const delayed = lprPlan(2900000, 360, 'equalInstallment', 0, [[1, 3.6], [7, 3.6], [13, 3.3]])
  assert.deepStrictEqual(delayed.schedule, lowered.schedule)
})()

;(function () {
  const check = (cents, n) => {
    const label = `${cents}/${n}`
    const expectedCents = Number(halfUpDiv(BigInt(cents), BigInt(n)))
    const lastCents = cents - (n - 1) * expectedCents
    const installment = loan.calcEqualInstallment(cents / 100, 0, n)
    assert.strictEqual(toCents(installment.schedule[0].payment), expectedCents, label)
    assert.strictEqual(toCents(installment.schedule[n - 2].payment), expectedCents, label)
    assert.strictEqual(toCents(installment.lastPayment), lastCents, label)
    assert.strictEqual(toCents(installment.totalPayment), cents, label)
    assert.strictEqual(installment.totalInterest, 0, label)
    const path = loan.calcRatePathSchedule({
      principal: cents / 100, months: n, method: 'equalInstallment', ratePath: [{ effectiveMonth: 1, annualRate: 0 }]
    })
    assert.deepStrictEqual(path.schedule, installment.schedule, label)
    const balloon = loan.calcBalloonLoan((cents + 1234500) / 100, 0, n, 12345)
    assert.strictEqual(toCents(balloon.schedule[0].payment), expectedCents, label)
    assert.strictEqual(toCents(balloon.lastPayment), lastCents + 1234500, label)
    assert.strictEqual(toCents(balloon.totalPayment), cents + 1234500, label)
    assert.strictEqual(loan.formatMoney(installment.monthlyPayment), (expectedCents / 100).toFixed(2), label)
    assert.strictEqual(loan.formatMoney(balloon.monthlyPayment), (expectedCents / 100).toFixed(2), label)
  }
  ;[[5000010, 60, 83334], [5000220, 24, 208343], [5000070, 12, 416673]].forEach(([cents, n, expectedCents]) => {
    assert.strictEqual(cents % n, n / 2)
    assert.strictEqual((cents + n / 2) / n, expectedCents)
    check(cents, n)
  })
  let ties = 0
  for (let cents = 5000000; cents <= 5020000; cents += 1) {
    ;[12, 24, 36, 60].forEach((n) => {
      if (cents % n === n / 2) {
        ties += 1
        check(cents, n)
      } else if ((cents + n) % 97 === 0) {
        check(cents, n)
      }
    })
  }
  assert.ok(ties >= 3000, `ties ${ties}`)

  assert.strictEqual(92226084 % 24, 12)
  const zeroRateQuick = loan.calcPrepayment(922260.84, 0, 24, 0, 360000, 'term', 0, 0, 'equalInstallment', undefined, { strict: true })
  const zeroRateStatement = loan.calcExactPrepayment({
    remainingPrincipal: 922260.84, remainingMonths: 24, annualRate: 0, method: 'equalInstallment',
    prepayPrincipal: 360000, reduceMode: 'term', settlementInterest: 0
  })
  assert.strictEqual(zeroRateQuick.valid, true)
  assert.strictEqual(zeroRateQuick.oldMonthlyPayment, 38427.54)
  assert.strictEqual(zeroRateQuick.newMonthlyPayment, 38427.54)
  assert.strictEqual(zeroRateStatement.oldMonthlyPayment, 38427.54)
  assert.strictEqual(zeroRateStatement.newMonthlyPayment, 38427.54)
  assert.deepStrictEqual(zeroRateQuick.schedule, zeroRateStatement.schedule)
})()

function bigGcd(a, b) {
  while (b !== 0n) {
    const rest = a % b
    a = b
    b = rest
  }
  return a
}

function modInverse(value, modulus) {
  let previous = modulus
  let current = ((value % modulus) + modulus) % modulus
  let previousCoefficient = 0n
  let coefficient = 1n
  while (current !== 0n) {
    const quotient = previous / current
    const rest = previous - quotient * current
    const nextCoefficient = previousCoefficient - quotient * coefficient
    previous = current
    current = rest
    previousCoefficient = coefficient
    coefficient = nextCoefficient
  }
  assert.strictEqual(previous, 1n)
  return ((previousCoefficient % modulus) + modulus) % modulus
}

;(function () {
  const pairs = new Set()
  const rates = new Set()
  let seed = 7n
  const next = () => Number(seed = (seed * 1103515245n + 12345n) % 2147483648n)
  for (let i = 0; i < 20000; i += 1) {
    const cents = next() % 1000000000 + 1
    const rateInt = next() % 240000 + 1
    pairs.add(cents + '@' + rateInt)
    rates.add(rateInt)
  }
  assert.strictEqual(pairs.size, 20000)
  assert.ok(rates.size > 15000, `rates ${rates.size}`)

  const denominator = 12000000n
  const maxCents = 1000000000n
  const firstInterest = {
    interestOnly: (principal, rate) => loan.calcInterestOnly(principal, rate, 2).schedule[0].interest,
    equalPrincipal: (principal, rate) => loan.calcEqualPrincipal(principal, rate, 2).schedule[0].interest,
    equalInstallment: (principal, rate) => loan.calcEqualInstallment(principal, rate, 2).schedule[0].interest
  }
  let nearSeed = 11n
  const nextRate = () => {
    nearSeed = (nearSeed * 1103515245n + 12345n) % 2147483648n
    return nearSeed % 240000n + 1n
  }
  const counts = { '0': 0, '1': 0, '-1': 0, '2': 0, '-2': 0 }
  for (let i = 0; i < 4000; i += 1) {
    const rateInt = nextRate()
    const divisor = bigGcd(rateInt, denominator)
    const step = denominator / divisor
    ;[0n, 1n, -1n, 2n, -2n].forEach((offset) => {
      const target = denominator / 2n + offset
      if (target % divisor !== 0n) return
      const smallest = (target / divisor) * modInverse(rateInt / divisor, step) % step
      const cents = smallest + (maxCents - smallest) / step * step
      if (cents <= 0n) return
      assert.strictEqual(cents * rateInt % denominator, target)
      const expected = Number(halfUpDiv(cents * rateInt, denominator))
      assert.strictEqual(expected, Number((cents * rateInt - target) / denominator) + (offset >= 0n ? 1 : 0))
      Object.keys(firstInterest).forEach((method) => {
        assert.strictEqual(
          toCents(firstInterest[method](Number(cents) / 100, Number(rateInt) / 10000)),
          expected,
          `${method} ${cents} 分 @ ${rateInt} 距半分 ${offset}/12000000`
        )
      })
      counts[String(offset)] += 1
    })
  }
  Object.keys(counts).forEach((offset) => assert.ok(counts[offset] >= 800, `offset ${offset}: ${counts[offset]}`))
})()

function exactScheduledPrincipalRows(balanceCents, principalRows, rateTimes10000) {
  const rows = []
  let balance = balanceCents
  for (let i = 0; i < principalRows.length && balance > 0n; i += 1) {
    const principal = balance < principalRows[i] ? balance : principalRows[i]
    const interest = exactMonthlyInterestCents(balance, rateTimes10000)
    balance -= principal
    rows.push({ principal, interest, balance })
  }
  assert.strictEqual(balance, 0n)
  return rows
}

;(function () {
  const principalCents = 100000000n
  const prepayCents = 10000000n
  const rateTimes10000 = 31000n
  const quick = (method, mode) => loan.calcPrepayment(1000000, 3.1, 360, 36, 100000, mode, 0, 0, method, undefined, { strict: true })
  const assertQuick = (res, balanceCents, oldInterestCents, newRows, literal) => {
    const label = literal.join('/')
    assert.strictEqual(res.valid, true, label)
    assert.strictEqual(toCents(res.remainingBalance), Number(balanceCents), label)
    assert.strictEqual(toCents(res.afterPrepayBalance), Number(balanceCents - prepayCents), label)
    assert.strictEqual(res.oldRemainingMonths, 324, label)
    assert.strictEqual(toCents(res.oldRemainingInterest), oldInterestCents, label)
    assert.strictEqual(toCents(res.newRemainingInterest), sumCents(newRows, 'interest'), label)
    assert.strictEqual(toCents(res.interestSaved), oldInterestCents - sumCents(newRows, 'interest'), label)
    assert.strictEqual(toCents(res.netSaved), oldInterestCents - sumCents(newRows, 'interest'), label)
    assert.strictEqual(res.newRemainingMonths, newRows.length, label)
    assert.strictEqual(toCents(res.newMonthlyPayment), Number(newRows[0].principal + newRows[0].interest), label)
    assert.strictEqual(toCents(res.schedule[res.schedule.length - 1].payment),
      Number(newRows[newRows.length - 1].principal + newRows[newRows.length - 1].interest), label)
    assert.deepStrictEqual([res.interestSaved, res.newRemainingMonths, res.newMonthlyPayment], literal)
  }

  const paymentCents = annuityPaymentCents(principalCents, 3.1, 360)
  assert.strictEqual(paymentCents, 427016n)
  const installmentRows = exactFixedPaymentRows(principalCents, rateTimes10000, paymentCents, 360)
  const installmentBalance = installmentRows[35].balance
  const installmentOldInterest = sumCents(installmentRows.slice(36), 'interest')
  assertQuick(quick('equalInstallment', 'term'), installmentBalance, installmentOldInterest,
    exactFixedPaymentRows(installmentBalance - prepayCents, rateTimes10000, paymentCents, 324), [116230.18, 274, 4270.16])
  assertQuick(quick('equalInstallment', 'payment'), installmentBalance, installmentOldInterest,
    exactFixedPaymentRows(installmentBalance - prepayCents, rateTimes10000,
      annuityPaymentCents(installmentBalance - prepayCents, 3.1, 324), 324), [47744.11, 324, 3814.17])

  const principalRows = exactEqualPrincipalRows(principalCents, 360n)
  const principalBalance = principalCents - principalRows.slice(0, 36).reduce((sum, value) => sum + value, 0n)
  const principalOldInterest = sumCents(exactScheduledPrincipalRows(principalBalance, principalRows.slice(36), rateTimes10000), 'interest')
  assertQuick(quick('equalPrincipal', 'term'), principalBalance, principalOldInterest,
    exactScheduledPrincipalRows(principalBalance - prepayCents, principalRows.slice(36), rateTimes10000), [79179.16, 288, 4844.45])
  assertQuick(quick('equalPrincipal', 'payment'), principalBalance, principalOldInterest,
    exactScheduledPrincipalRows(principalBalance - prepayCents,
      exactEqualPrincipalRows(principalBalance - prepayCents, 324n), rateTimes10000), [41979.16, 324, 4535.81])

  const statement = (method) => loan.calcExactPrepayment({
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method,
    prepayPrincipal: 20000, reduceMode: 'term', settlementInterest: 1000
  })
  const assertStatement = (res, oldRows, newRows, literal) => {
    const label = literal.join('/')
    const remaining = (rows) => sumCents(rows, 'interest') - Number(rows[0].interest) +
      Number(exactFirstPeriodRemainingCents(rows[0].interest, 100000n, 10000000n, 1200n))
    assert.strictEqual(res.valid, true, label)
    assert.strictEqual(res.settlementTotal, 21000, label)
    assert.strictEqual(res.oldRemainingMonths, 24, label)
    assert.strictEqual(toCents(res.oldRemainingInterest), remaining(oldRows), label)
    assert.strictEqual(toCents(res.newRemainingInterest), remaining(newRows), label)
    assert.strictEqual(toCents(res.interestSaved), remaining(oldRows) - remaining(newRows), label)
    assert.strictEqual(res.newRemainingMonths, newRows.length, label)
    assert.strictEqual(toCents(res.newMonthlyPayment), Number(newRows[0].principal + newRows[0].interest), label)
    assert.strictEqual(toCents(res.schedule[0].interest), 0, label)
    assert.strictEqual(toCents(res.schedule[res.schedule.length - 1].payment),
      Number(newRows[newRows.length - 1].principal + newRows[newRows.length - 1].interest), label)
    assert.deepStrictEqual([res.interestSaved, res.newRemainingMonths, res.newMonthlyPayment], literal)
  }
  const statementPaymentCents = annuityPaymentCents(10000000n, 12, 24)
  assert.strictEqual(statementPaymentCents, 470735n)
  assertStatement(statement('equalInstallment'),
    exactFixedPaymentRows(10000000n, 120000n, statementPaymentCents, 24),
    exactFixedPaymentRows(8000000n, 120000n, statementPaymentCents, 24), [4652.15, 19, 4707.35])
  const statementPrincipalRows = exactEqualPrincipalRows(10000000n, 24n)
  assertStatement(statement('equalPrincipal'),
    exactScheduledPrincipalRows(10000000n, statementPrincipalRows, 120000n),
    exactScheduledPrincipalRows(8000000n, statementPrincipalRows, 120000n), [4216.67, 20, 4966.67])
})()

function bisectMonthlyRate(principal, cashflows) {
  let low = 0
  let high = 1
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2
    let presentValue = 0
    for (let k = 0; k < cashflows.length; k += 1) presentValue += cashflows[k] / Math.pow(1 + mid, k + 1)
    if (presentValue > principal) low = mid
    else high = mid
  }
  return (low + high) / 2
}

;(function () {
  const flatTotalCents = 35000000 + 35000000 * 59 * 36 / 10000
  assert.strictEqual(flatTotalCents, 42434000)
  const flatCashflows = []
  for (let i = 1; i <= 36; i += 1) {
    flatCashflows.push((Math.round(flatTotalCents * i / 36) - Math.round(flatTotalCents * (i - 1) / 36)) / 100)
  }
  const flatRate = bisectMonthlyRate(350000, flatCashflows)
  closeTo(flatRate, 0.0108053, 1e-7)
  closeTo(bisectMonthlyRate(350000, Array(36).fill(flatTotalCents / 3600)), flatRate, 1e-8)
  const flatResult = loan.calcFlatMonthly(350000, 0.59, 36)
  assert.strictEqual(flatResult.valid, true)
  assert.strictEqual(flatResult.totalInterest, 74340)
  assert.strictEqual(flatResult.totalPayment, 424340)
  closeTo(flatResult.flatMonthlyRate, 0.0059, 1e-15)
  closeTo(flatResult.actualMonthlyRate, flatRate, 1e-10)
  closeTo(flatResult.actualAnnualNominalRate, flatRate * 12, 1e-9)
  closeTo(flatResult.actualAnnualEffectiveRate, Math.pow(1 + flatRate, 12) - 1, 1e-9)

  const commercialCents = annuityPaymentCents(80000000n, 3.45, 360)
  const fundCents = annuityPaymentCents(40000000n, 2.85, 360)
  const commercialRows = exactFixedPaymentRows(80000000n, 34500n, commercialCents, 360)
  const fundRows = exactFixedPaymentRows(40000000n, 28500n, fundCents, 360)
  const composite = loan.calcCompositeLoan(800000, 3.45, 400000, 2.85, 360, 'equalInstallment')
  assert.strictEqual(composite.principal, 1200000)
  assert.strictEqual(toCents(composite.firstPayment), Number(commercialCents + fundCents))
  assert.strictEqual(composite.firstPayment, 5224.3)
  assert.strictEqual(toCents(composite.totalInterest), sumCents(commercialRows, 'interest') + sumCents(fundRows, 'interest'))
  assert.strictEqual(composite.totalInterest, 680745.27)
  assert.strictEqual(toCents(composite.totalPayment), 120000000 + sumCents(commercialRows, 'interest') + sumCents(fundRows, 'interest'))
  ;[0, 1, 119, 358, 359].forEach((index) => {
    const row = composite.schedule[index]
    assert.strictEqual(toCents(row.interest), Number(commercialRows[index].interest + fundRows[index].interest), `interest ${index}`)
    assert.strictEqual(toCents(row.principal), Number(commercialRows[index].principal + fundRows[index].principal), `principal ${index}`)
    assert.strictEqual(toCents(row.balance), Number(commercialRows[index].balance + fundRows[index].balance), `balance ${index}`)
  })
  const compositePrincipal = loan.calcCompositeLoan(800000, 3.45, 400000, 2.85, 360, 'equalPrincipal')
  const commercialPrincipalRows = exactScheduledPrincipalRows(80000000n, exactEqualPrincipalRows(80000000n, 360n), 34500n)
  const fundPrincipalRows = exactScheduledPrincipalRows(40000000n, exactEqualPrincipalRows(40000000n, 360n), 28500n)
  assert.strictEqual(toCents(compositePrincipal.totalInterest),
    sumCents(commercialPrincipalRows, 'interest') + sumCents(fundPrincipalRows, 'interest'))
  assert.strictEqual(toCents(compositePrincipal.firstPayment), Number(
    commercialPrincipalRows[0].principal + commercialPrincipalRows[0].interest +
    fundPrincipalRows[0].principal + fundPrincipalRows[0].interest
  ))

  const actualRate = bisectMonthlyRate(200000, Array(36).fill(6750))
  closeTo(6750 * (1 - Math.pow(1 + actualRate, -36)) / actualRate, 200000, 1e-6)
  const actualResult = loan.calcActualRate(200000, 6750, 36, 0.59, 0)
  assert.strictEqual(actualResult.valid, true)
  closeTo(actualResult.monthlyRate, actualRate, 1e-10)
  closeTo(actualResult.annualNominalRate, actualRate * 12, 1e-9)
  closeTo(actualResult.annualEffectiveRate, Math.pow(1 + actualRate, 12) - 1, 1e-9)
  closeTo(actualResult.feeAdjustedAnnualEffectiveRate, Math.pow(1 + actualRate, 12) - 1, 1e-9)
  closeTo(actualResult.claimedMultiple, actualRate / 0.0059, 1e-7)
  assert.strictEqual(actualResult.totalInterest, 43000)
  const feeRate = bisectMonthlyRate(200000 - 3000, Array(36).fill(6750))
  const withFee = loan.calcActualRate(200000, 6750, 36, 0.59, 3000)
  closeTo(withFee.annualEffectiveRate, Math.pow(1 + actualRate, 12) - 1, 1e-9)
  closeTo(withFee.feeAdjustedMonthlyRate, feeRate, 1e-10)
  closeTo(withFee.feeAdjustedAnnualNominalRate, feeRate * 12, 1e-9)
  closeTo(withFee.feeAdjustedAnnualEffectiveRate, Math.pow(1 + feeRate, 12) - 1, 1e-9)
  assert.strictEqual(withFee.totalFinancingCost, 46000)
})()

;(function () {
  const base = {
    remainingPrincipal: 100000, remainingMonths: 24, annualRate: 12, method: 'equalInstallment',
    prepayPrincipal: 20000, reduceMode: 'term'
  }
  const withDates = (lastSettledDate, prepayDate, dayCount) =>
    loan.calcExactPrepayment(Object.assign({}, base, { lastSettledDate, prepayDate, dayCount }))
  ;[
    ['2026-01-31', '2026-02-15', 15],
    ['2026-01-30', '2026-02-15', 15],
    ['2026-01-31', '2026-03-01', 31],
    ['2026-01-31', '2026-03-31', 60],
    ['2026-01-30', '2026-03-31', 60],
    ['2026-01-29', '2026-03-31', 62],
    ['2026-02-28', '2026-02-28', 0],
    ['2028-02-29', '2028-02-29', 0],
    ['2026-02-27', '2026-02-28', 1],
    ['2028-02-28', '2028-03-31', 33],
    ['2028-02-29', '2028-03-31', 30],
    ['2026-12-31', '2027-01-31', 30],
    ['2026-12-15', '2027-01-15', 30]
  ].forEach(([start, end, days]) => {
    const res = withDates(start, end, '30_360')
    assert.strictEqual(res.valid, true, `${start} ${end} ${res.error}`)
    assert.strictEqual(res.accrualDays, days, `${start} ${end}`)
    assert.strictEqual(toCents(res.accruedInterest), Number(exactAccruedInterestCents(10000000n, 1200n, BigInt(days), 360n)), `${start} ${end}`)
  })
  assert.strictEqual(withDates('2026-01-31', '2026-02-15', '30_360').accruedInterest, 500)
  assert.strictEqual(withDates('2026-01-31', '2026-02-15', 'ACT_360').accrualDays, 15)
  assert.strictEqual(withDates('2026-02-28', '2026-02-28', '30_360').settlementTotal, 20000)

  assert.strictEqual(withDates(undefined, undefined, 'ACT_365F').error, 'missingAccrualDate')
  assert.strictEqual(withDates('2026-01-01', '', 'ACT_365F').error, 'missingAccrualDate')
  assert.strictEqual(withDates('', '2026-01-16', 'ACT_365F').error, 'missingAccrualDate')
  assert.strictEqual(withDates('2026-02-30', '2026-03-05', 'ACT_365F').error, 'missingAccrualDate')
  assert.strictEqual(withDates('2026/01/01', '2026-01-16', 'ACT_365F').error, 'missingAccrualDate')
  assert.strictEqual(withDates('2026-03-05', '2026-03-01', 'ACT_365F').error, 'invalidAccrualDate')
  assert.strictEqual(withDates('2026-01-01', '2026-01-16', 'ACT_366').error, 'invalidDayCount')
  assert.strictEqual(withDates('2026-01-01', '2026-01-16', undefined).dayCount, 'ACT_365F')
  assert.strictEqual(loan.calcExactPrepayment(Object.assign({}, base, { settlementInterest: -1 })).error, 'invalidSettlementInterest')
  assert.strictEqual(loan.calcExactPrepayment(Object.assign({}, base, { settlementInterest: 'abc' })).error, 'invalidSettlementInterest')

  const landed = (patch) => loan.calcCarLandedCost(Object.assign({
    vehiclePrice: 200000, purposeFunding: 145000, totalRepayment: 164278.44
  }, patch))
  assert.strictEqual(landed({}).valid, true)
  assert.strictEqual(landed({ discount: 200000.01 }).error, 'invalidDiscount')
  assert.strictEqual(landed({ discount: -1 }).error, 'invalidDiscount')
  assert.strictEqual(landed({ discount: 'abc' }).error, 'invalidDiscount')
  const fullDiscount = landed({ discount: 200000, purposeFunding: 0, totalRepayment: 0, purchaseTax: 5000 })
  assert.strictEqual(fullDiscount.valid, true)
  assert.strictEqual(fullDiscount.landedCost, 5000)
  assert.strictEqual(landed({ totalRepayment: 144999.99 }).error, 'invalidTotalRepayment')
  assert.strictEqual(landed({ totalRepayment: -1 }).error, 'invalidTotalRepayment')
  assert.strictEqual(landed({ totalRepayment: 144000, totalPeriodicFee: 999.99 }).error, 'invalidTotalRepayment')
  const zeroCost = landed({ totalRepayment: 144000, totalPeriodicFee: 1000 })
  assert.strictEqual(zeroCost.valid, true)
  assert.strictEqual(zeroCost.financingCost, 0)

  const outOfRange = loan.solveMonthlyRateFromCashflows(1, [1e12])
  assert.strictEqual(outOfRange.valid, false)
  assert.strictEqual(outOfRange.error, 'rateOutOfRange')
  const outOfRangeActual = loan.calcActualRate(1, 1e12, 1, 0, 0)
  assert.strictEqual(outOfRangeActual.valid, false)
  assert.strictEqual(outOfRangeActual.error, 'rateOutOfRange')
})()

;(function () {
  const exactPenaltyCents = (baseCents, rateTimes100) => Number(halfUpDiv(BigInt(baseCents) * BigInt(rateTimes100), 10000n))
  const check = (baseCents, rateTimes100) => {
    const label = `${baseCents}/${rateTimes100}`
    const base = baseCents / 100
    const rate = rateTimes100 / 100
    const expected = exactPenaltyCents(baseCents, rateTimes100)
    const quick = loan.calcPrepayment(base + 100000, 3.6, 6, 0, base, 'term', rate)
    assert.strictEqual(toCents(quick.penalty), expected, label)
    assert.strictEqual(toCents(quick.netSaved), toCents(quick.interestSaved) - expected, label)
    const byPrepay = loan.calcExactPrepayment({
      remainingPrincipal: base + 100000, remainingMonths: 6, annualRate: 3.6, method: 'equalPrincipal',
      prepayPrincipal: base, reduceMode: 'payment', settlementInterest: 0, penaltyType: 'percentOfPrepay', penaltyValue: rate
    })
    assert.strictEqual(byPrepay.valid, true, label)
    assert.strictEqual(toCents(byPrepay.penalty), expected, label)
    assert.strictEqual(toCents(byPrepay.settlementTotal), baseCents + expected, label)
    assert.strictEqual(toCents(byPrepay.netSaved), toCents(byPrepay.interestSaved) - expected, label)
    const byBalance = loan.calcExactPrepayment({
      remainingPrincipal: base, remainingMonths: 2, annualRate: 3.6, method: 'equalPrincipal',
      prepayPrincipal: 0.01, reduceMode: 'payment', settlementInterest: 0, penaltyType: 'percentOfBalance', penaltyValue: rate
    })
    assert.strictEqual(byBalance.valid, true, label)
    assert.strictEqual(toCents(byBalance.penalty), expected, label)
    assert.strictEqual(toCents(byBalance.settlementTotal), 1 + expected, label)
  }
  ;[[1025000, 205, 21013], [1025000, 305, 31263], [1035000, 435, 45023], [18295000, 481, 879990], [8500, 230, 196],
    [5000000, 300, 150000], [1000000, 205, 20500], [1234567, 205, 25309], [1025000, 0, 0]].forEach(([baseCents, rateTimes100, expectedCents]) => {
    assert.strictEqual(exactPenaltyCents(baseCents, rateTimes100), expectedCents, `${baseCents}/${rateTimes100}`)
    check(baseCents, rateTimes100)
  })
  assert.strictEqual(loan.calcPrepayment(110250, 3.6, 6, 0, 10250, 'term', 2.05).penalty, 210.13)
  assert.strictEqual(loan.calcPrepayment(110250, 3.6, 6, 0, 10250, 'term', 3.05).penalty, 312.63)
  assert.strictEqual(loan.calcPrepayment(110350, 3.6, 6, 0, 10350, 'term', 4.35).penalty, 450.23)
  assert.strictEqual(loan.calcPrepayment(110250, 3.6, 6, 0, 10250, 'term', 2.05, 88.8).penalty, 88.8)
  assert.strictEqual(loan.calcPrepayment(110250, 3.6, 6, 0, 10250, 'term').penalty, 0)
  let seed = 20263n
  const next = (limit) => {
    seed = (seed * 1103515245n + 12345n) % 2147483648n
    return Number((seed >> 8n) % BigInt(limit))
  }
  let ties = 0
  for (let i = 0; i < 6000; i += 1) {
    const baseCents = i % 2 === 0 ? 5000 * (next(40000) + 1) : next(8000000) * 25 + 1
    const rateTimes100 = i % 2 === 0 ? next(500) + 1 : next(1000) + 1
    if ((baseCents * rateTimes100) % 10000 === 5000) ties += 1
    check(baseCents, rateTimes100)
  }
  assert.ok(ties >= 500, `ties ${ties}`)
})()

;(function () {
  const lprRows = (principalCents, months, spreadBps, events) => {
    const plan = loan.calcRatePathSchedule({
      principal: Number(principalCents) / 100, months, method: 'equalPrincipal', spreadBps,
      lprPath: events.map(([effectiveMonth, lprTimes100]) => ({ effectiveMonth, lpr: lprTimes100 / 100 }))
    })
    let balance = principalCents
    let ties = 0
    const expected = exactEqualPrincipalRows(principalCents, BigInt(months)).map((principal, index) => {
      let lprTimes100 = events[0][1]
      events.forEach(([effectiveMonth, value]) => {
        if (effectiveMonth <= index + 1) lprTimes100 = value
      })
      const rateTimes10000 = BigInt((lprTimes100 + spreadBps) * 100)
      if ((balance * rateTimes10000) % 12000000n === 6000000n) ties += 1
      const interest = exactMonthlyInterestCents(balance, rateTimes10000)
      balance -= principal
      return Number(interest)
    })
    return { plan, expected, ties }
  }
  const halfCent = lprRows(789400000n, 360, -360, [[1, 360], [13, 369]])
  assert.strictEqual(halfCent.plan.valid, true)
  assert.strictEqual(710460000n * 900n % 12000000n, 6000000n)
  assert.strictEqual(exactMonthlyInterestCents(710460000n, 900n), 53285n)
  assert.strictEqual(halfCent.expected[36], 53285)
  assert.strictEqual(halfCent.plan.schedule[35].balance, 7104600)
  assert.strictEqual(halfCent.plan.schedule[36].interest, 532.85)
  assert.deepStrictEqual(halfCent.plan.schedule.map((row) => toCents(row.interest)), halfCent.expected)
  assert.strictEqual(toCents(halfCent.plan.totalInterest), halfCent.expected.reduce((sum, value) => sum + value, 0))
  assert.strictEqual(halfCent.plan.finalAnnualRate, 0.09)
  assert.strictEqual(loan.calcRatePathSchedule({
    principal: 100000, months: 12, method: 'equalPrincipal', spreadBps: -30, lprPath: [{ effectiveMonth: 1, lpr: 'abc' }]
  }).error, 'invalidRatePath')
  assert.strictEqual(loan.calcRatePathSchedule({
    principal: 100000, months: 12, method: 'equalPrincipal', spreadBps: -361, lprPath: [{ effectiveMonth: 1, lpr: 3.6 }]
  }).error, 'invalidRatePath')
  assert.strictEqual(loan.calcRatePathSchedule({
    principal: 100000, months: 12, method: 'equalPrincipal', spreadBps: 0, lprPath: [{ effectiveMonth: 1, lpr: Infinity }]
  }).error, 'invalidRatePath')
  let seed = 20264n
  const next = (limit) => {
    seed = (seed * 1103515245n + 12345n) % 2147483648n
    return Number((seed >> 8n) % BigInt(limit))
  }
  let ties = 0
  for (let i = 0; i < 3000; i += 1) {
    const principalCents = BigInt(next(30000) + 1) * 10000n
    const months = [12, 24, 36, 60][next(4)]
    const firstLpr = 300 + next(200)
    const secondLpr = 300 + next(200)
    const spreadBps = i % 2 === 0 ? next(30) - Math.min(firstLpr, secondLpr) : next(201) - 100
    const label = `${principalCents}/${months}/${firstLpr}/${secondLpr}/${spreadBps}`
    const scenario = lprRows(principalCents, months, spreadBps, [[1, firstLpr], [2 + next(months - 1), secondLpr]])
    assert.strictEqual(scenario.plan.valid, true, label)
    assert.deepStrictEqual(scenario.plan.schedule.map((row) => toCents(row.interest)), scenario.expected, label)
    ties += scenario.ties
  }
  assert.ok(ties >= 300, `ties ${ties}`)
})()

;(function () {
  const exactAnnualFlatCents = (principalCents, rateTimes100, months) =>
    Number(halfUpDiv(BigInt(principalCents) * BigInt(rateTimes100) * BigInt(months), 120000n))
  const annualFlat = (principal, rateTimes100, months) =>
    loan.calcFlatMonthly(principal, loan.round(rateTimes100 / 100 / 12, 12), months, { annualFlatRatePercent: rateTimes100 / 100 })
  ;[[12347, 550, 12, 67909], [10001, 700, 6, 35004], [20001, 700, 6, 70004], [10005, 420, 18, 63032]].forEach(([P, rateTimes100, n, expectedCents]) => {
    const label = `${P}/${rateTimes100}/${n}`
    assert.strictEqual(exactAnnualFlatCents(P * 100, rateTimes100, n), expectedCents, label)
    const res = annualFlat(P, rateTimes100, n)
    assert.strictEqual(res.valid, true, label)
    assert.strictEqual(toCents(res.totalInterest), expectedCents, label)
    assert.strictEqual(toCents(res.totalPayment), P * 100 + expectedCents, label)
    assert.strictEqual(res.flatMonthlyRate, loan.round(rateTimes100 / 100 / 12, 12) / 100, label)
    assert.strictEqual(toCents(res.monthlyPayment), Math.round((P * 100 + expectedCents) / n), label)
  })
  assert.strictEqual(annualFlat(12347, 550, 12).totalInterest, 679.09)
  assert.strictEqual(annualFlat(10001, 700, 6).totalInterest, 350.04)
  assert.strictEqual(annualFlat(10001, 700, 6).totalPayment, 10351.04)
  const monthlyOnly = loan.calcFlatMonthly(10001, loan.round(7 / 12, 12), 6)
  ;[undefined, null, {}, { annualFlatRatePercent: '' }, { annualFlatRatePercent: null }, { annualFlatRatePercent: 'abc' },
    { annualFlatRatePercent: -7 }, { annualFlatRatePercent: Infinity }].forEach((options) => {
    assert.deepStrictEqual(loan.calcFlatMonthly(10001, loan.round(7 / 12, 12), 6, options), monthlyOnly)
  })
  assert.strictEqual(loan.calcFlatMonthly(10001, 0.5, 6, { annualFlatRatePercent: 0 }).totalInterest, 0)
  assert.strictEqual(loan.calcFlatMonthly(10001, loan.round(7 / 12, 12), 6, { annualFlatRatePercent: '7' }).totalInterest, 350.04)
  let seed = 20265n
  const next = (limit) => {
    seed = (seed * 1103515245n + 12345n) % 2147483648n
    return Number((seed >> 8n) % BigInt(limit))
  }
  let ties = 0
  for (let i = 0; i < 20000; i += 1) {
    const P = 1000 + next(499001)
    const rateTimes100 = 100 + next(1401)
    const n = [3, 6, 9, 12, 18, 24, 36, 48, 60][next(9)]
    if ((P * 100 * rateTimes100 * n) % 120000 === 60000) ties += 1
    assert.strictEqual(toCents(annualFlat(P, rateTimes100, n).totalInterest), exactAnnualFlatCents(P * 100, rateTimes100, n), `${P}/${rateTimes100}/${n}`)
  }
  assert.ok(ties >= 300, `ties ${ties}`)
})()

;(function () {
  assert.strictEqual(loan.formatPercent(0.036249, 2), '3.62%')
  assert.strictEqual(loan.formatPercent(0.1299499, 2), '12.99%')
  assert.strictEqual(loan.formatPercent(0.03624996, 2), '3.62%')
  assert.strictEqual(loan.formatPercent(0.0025834996, 4), '0.2583%')
})()

;(function () {
  const firstPayment = annuityPaymentCents(290000000n, 3.6, 360)
  const firstRows = exactFixedPaymentRows(290000000n, 36000n, firstPayment, 360).slice(0, 12)
  const secondPayment = annuityPaymentCents(firstRows[11].balance, 3.3, 348)
  const secondRows = exactFixedPaymentRows(firstRows[11].balance, 33000n, secondPayment, 348).slice(0, 12)
  const thirdPayment = annuityPaymentCents(secondRows[11].balance, 3.6, 336)
  const thirdRows = exactFixedPaymentRows(secondRows[11].balance, 36000n, thirdPayment, 336)
  const rows = firstRows.concat(secondRows, thirdRows)
  assert.strictEqual(rows.length, 360)
  assert.strictEqual(thirdPayment, 1317125n)
  assert.notStrictEqual(thirdPayment, secondPayment)
  assert.notStrictEqual(thirdPayment, firstPayment)
  const backAgain = loan.calcRatePathSchedule({
    principal: 2900000, months: 360, method: 'equalInstallment',
    ratePath: [{ effectiveMonth: 1, annualRate: 3.6 }, { effectiveMonth: 13, annualRate: 3.3 }, { effectiveMonth: 25, annualRate: 3.6 }]
  })
  assert.strictEqual(backAgain.valid, true)
  assert.strictEqual(toCents(backAgain.schedule[11].payment), Number(firstPayment))
  assert.strictEqual(toCents(backAgain.schedule[12].payment), Number(secondPayment))
  assert.strictEqual(toCents(backAgain.schedule[24].payment), Number(thirdPayment))
  assert.strictEqual(backAgain.schedule[24].payment, 13171.25)
  assert.deepStrictEqual(backAgain.schedule.map((row) => toCents(row.interest)), rows.map((row) => Number(row.interest)))
  assert.strictEqual(toCents(backAgain.lastPayment), Number(rows[359].principal + rows[359].interest))
  assert.strictEqual(backAgain.lastPayment, 13173.96)
  assert.strictEqual(toCents(backAgain.totalInterest), sumCents(rows, 'interest'))
  assert.strictEqual(backAgain.totalInterest, 1836321.11)
})()

;(function () {
  const exactMaxRowCents = (principalCents, annualRate, rateTimes1000000, months) => {
    const paymentCents = annuityPaymentCents(principalCents, annualRate, months)
    let balance = principalCents
    let max = 0n
    for (let i = 1; i <= months; i += 1) {
      const interest = halfUpDiv(balance * rateTimes1000000, 1200000000n)
      const principal = i === months || paymentCents - interest > balance ? balance : paymentCents - interest
      assert.ok(principal > 0n)
      if (principal + interest > max) max = principal + interest
      balance -= principal
    }
    return max
  }
  ;[[20000000, 0.000001, 1n, 60], [453600097.21, 0.001469, 1469n, 240], [35011846.38, 0.000687, 687n, 600]].forEach(([budget, rate, rateTimes1000000, n]) => {
    const label = [budget, rate, n].join('/')
    const budgetCents = toCents(budget)
    const principalCents = toCents(loan.calcAffordableLoan(budget, rate, n, 'equalInstallment').principal)
    const engineMaxRowCents = (cents) =>
      Math.max(...loan.calcEqualInstallment(cents / 100, rate, n).schedule.map((row) => toCents(row.payment)))
    const ceiling = annuityPrincipalCents(BigInt(budgetCents), rate, n)
    let expected = ceiling
    while (exactMaxRowCents(expected, rate, rateTimes1000000, n) > BigInt(budgetCents)) expected -= 1n
    assert.strictEqual(BigInt(principalCents), expected, label)
    assert.ok(engineMaxRowCents(principalCents) <= budgetCents, label)
    const next = exactMaxRowCents(expected + 1n, rate, rateTimes1000000, n)
    assert.strictEqual(engineMaxRowCents(principalCents + 1), Number(next), label)
    if (expected < ceiling) assert.ok(next > BigInt(budgetCents), label)
  })
})()

;(function () {
  const sample = loan.calcExactPrepayment({
    remainingPrincipal: 20000, remainingMonths: 2, annualRate: 3.33, method: 'equalPrincipal',
    prepayPrincipal: 2000, reduceMode: 'payment', settlementInterest: 49.95
  })
  assert.strictEqual(exactMonthlyInterestCents(1800000n, 33300n), 4995n)
  assert.strictEqual(4995n * (2000000n * 333n - 4995n * 120000n) * 10n % (2000000n * 333n), 0n)
  assert.strictEqual(4995n * (2000000n * 333n - 4995n * 120000n) * 10n / (2000000n * 333n), 4995n)
  assert.strictEqual(exactFirstPeriodRemainingCents(4995n, 4995n, 2000000n, 333n), 500n)
  assert.strictEqual(sample.valid, true)
  assert.strictEqual(sample.schedule[0].interest, 5)

  const fourDigits = loan.calcExactPrepayment({
    remainingPrincipal: 160000, remainingMonths: 2, annualRate: 4.1234, method: 'equalPrincipal',
    prepayPrincipal: 40000, reduceMode: 'payment', settlementInterest: 536.38
  })
  assert.strictEqual(exactMonthlyInterestCents(12000000n, 41234n), 41234n)
  assert.strictEqual(41234n * (16000000n * 41234n - 53638n * 12000000n) * 2n % (16000000n * 41234n), 0n)
  assert.strictEqual(halfUpDiv(41234n * (16000000n * 41234n - 53638n * 12000000n), 16000000n * 41234n), 1006n)
  assert.strictEqual(fourDigits.valid, true)
  assert.strictEqual(fourDigits.schedule[0].interest, 10.06)

  const rates = [287, 333, 347, 361, 399, 413, 441, 457, 489]
  let remainingTies = 0
  let checked = 0
  for (let wan = 1; wan <= 300; wan += 1) {
    const balanceCents = BigInt(wan) * 1000000n
    const prepayYuan = wan * [1000, 2500, 5000][wan % 3]
    const afterCents = balanceCents - BigInt(prepayYuan * 100)
    rates.forEach((rateInt, rateIndex) => {
      const rateTimes100 = BigInt(rateInt)
      const fullCents = balanceCents * rateTimes100
      const oldInterest = exactEqualPrincipalInterest(balanceCents, 2n, rateTimes100)
      const newInterest = exactEqualPrincipalInterest(afterCents, 2n, rateTimes100)
      for (let days = 1; days <= 30; days += 1) {
        const accruedCents = exactAccruedInterestCents(balanceCents, rateTimes100, BigInt(days), 360n)
        const remainingUnits = fullCents - accruedCents * 120000n
        const remainingTie = remainingUnits > 0n && (newInterest[0] * remainingUnits * 2n) % (fullCents * 2n) === fullCents
        if (!remainingTie && (wan + rateIndex + days) % 29 !== 0) continue
        if (remainingTie) remainingTies += 1
        checked += 1
        const label = `${wan}万/${rateInt}/${days}`
        const res = loan.calcExactPrepayment({
          remainingPrincipal: wan * 10000, remainingMonths: 2, annualRate: rateInt / 100, method: 'equalPrincipal',
          prepayPrincipal: prepayYuan, reduceMode: 'payment', settlementInterest: Number(accruedCents) / 100
        })
        assert.strictEqual(res.valid, true, label)
        const oldFirst = exactFirstPeriodRemainingCents(oldInterest[0], accruedCents, balanceCents, rateTimes100)
        const newFirst = exactFirstPeriodRemainingCents(newInterest[0], accruedCents, balanceCents, rateTimes100)
        assert.strictEqual(toCents(res.schedule[0].interest), Number(newFirst), label)
        assert.strictEqual(toCents(res.oldRemainingInterest), Number(oldFirst + oldInterest[1]), label)
        assert.strictEqual(toCents(res.newRemainingInterest), Number(newFirst + newInterest[1]), label)
      }
    })
  }
  assert.ok(remainingTies >= 300, `remaining ties ${remainingTies}`)
  assert.ok(checked >= 2000, `checked ${checked}`)
})()

console.log('loan calculator checks passed')
