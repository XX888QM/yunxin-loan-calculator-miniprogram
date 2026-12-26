var MAX_MONTHS = 600
var ZERO_RATE = 1e-10
var MONEY_SCALE = 100
var MAX_IRR_RATE = 1048576
var MAX_ACCRUAL_DAYS = 62
var MAX_ANNUAL_EFFECTIVE_RATE = 100
var AFFORDABLE_LINEAR_STEPS = 128

function toNumber(value, fallback) {
  if (fallback === undefined) fallback = 0
  if (value === null || value === undefined) return fallback
  var s = String(value).replace(/,/g, '').trim()
  if (s === '') return fallback
  var n = Number(s)
  return Number.isFinite(n) ? n : fallback
}

function nonNegative(value) {
  return Math.max(0, toNumber(value))
}

function isZeroRate(rate) {
  return Math.abs(rate) < ZERO_RATE
}

// 按十进制字符串移位（1.005 -> "1.005e2"），避免乘法的二进制误差让 x.xx5 少进位；
// 已是指数形式的数（如 1e-7、1e+21）把位移加到原指数上。
function shiftDecimal(value, digits) {
  var parts = String(value).split('e')
  return Number(parts[0] + 'e' + (Number(parts[1] || 0) + digits))
}

function round(value, digits) {
  if (digits === undefined) digits = 2
  value = toNumber(value)
  var scale = Math.pow(10, digits)
  var sign = value < 0 ? -1 : 1
  var rounded = sign * Math.round(shiftDecimal(Math.abs(value), digits)) / scale
  return rounded === 0 ? 0 : rounded
}

// 余额×月利率算利息分：浮点乘除的误差是相对的（约几倍 EPSILON），按 4 倍相对误差上调再四舍五入，
// 319.37499999（实为 319.375）能进位，真正的 x.4999999 不会被误进位。
// shortcut: 年化 5 位以上小数且单期利息上百万元时才可能误判 1 分，需要时改用整数精确运算。
function interestCentsOf(value) {
  return Math.round(value * (1 + 4 * Number.EPSILON))
}

function toCents(value) {
  return Math.round(shiftDecimal(nonNegative(value), 2))
}

function fromCents(value) {
  return value / MONEY_SCALE
}

function moneyFromCents(value) {
  return round(fromCents(value), 2)
}

function formatMoney(value) {
  // 金额只保留两位小数，不用千分位逗号（国内习惯看小数点）
  var rounded = round(toNumber(value), 2)
  if (rounded === 0) rounded = 0
  return rounded.toFixed(2)
}

function formatPercent(value, digits) {
  if (digits === undefined) digits = 2
  return round(round(toNumber(value) * 100, digits + 8), digits).toFixed(digits) + '%'
}

function monthlyRateFromAnnual(annualRatePercent) {
  return nonNegative(annualRatePercent) / 100 / 12
}

function annualEffectiveRate(monthlyRate) {
  var value = Math.pow(1 + monthlyRate, 12) - 1
  return Number.isFinite(value) ? value : Infinity
}

function normalizeMonths(months) {
  return Math.min(MAX_MONTHS, Math.max(1, Math.round(toNumber(months, 1))))
}

function sumScheduleCents(schedule, field) {
  return schedule.reduce(function (sum, row) {
    return sum + Math.round(toNumber(row[field]) * MONEY_SCALE)
  }, 0)
}

function baseResult(principal, annualRatePercent, months, method, schedule) {
  var principalCents = toCents(principal)
  var totalPaymentCents = sumScheduleCents(schedule, 'payment')
  var totalInterestCents = sumScheduleCents(schedule, 'interest')
  var lastRow = null
  for (var i = schedule.length - 1; i >= 0; i -= 1) {
    if (schedule[i].payment || schedule[i].principal || schedule[i].interest || schedule[i].balance) {
      lastRow = schedule[i]
      break
    }
  }
  return {
    principal: moneyFromCents(principalCents),
    annualRate: nonNegative(annualRatePercent),
    months: months,
    method: method,
    monthlyRate: monthlyRateFromAnnual(annualRatePercent),
    totalPayment: moneyFromCents(totalPaymentCents),
    totalInterest: moneyFromCents(totalInterestCents),
    firstPayment: schedule[0] ? schedule[0].payment : 0,
    lastPayment: lastRow ? lastRow.payment : 0,
    monthlyPayment: schedule[0] ? schedule[0].payment : 0,
    schedule: schedule
  }
}

function scheduleRow(month, paymentCents, principalCents, interestCents, balanceCents) {
  return {
    month: month,
    payment: moneyFromCents(paymentCents),
    principal: moneyFromCents(principalCents),
    interest: moneyFromCents(interestCents),
    balance: moneyFromCents(balanceCents)
  }
}

function annuityDiscount(rate, months) {
  return -Math.expm1(-months * Math.log1p(rate))
}

function calcEqualInstallment(principal, annualRatePercent, months) {
  var principalCents = toCents(principal)
  principal = moneyFromCents(principalCents)
  months = normalizeMonths(months)
  var r = monthlyRateFromAnnual(annualRatePercent)
  var theoreticalPayment = isZeroRate(r)
    ? fromCents(principalCents / months)
    : principal * r / annuityDiscount(r, months)
  var paymentCents = toCents(theoreticalPayment)
  var balanceCents = principalCents
  var schedule = []
  var hasForcedMinimumPrincipal = false

  for (var i = 1; i <= months; i += 1) {
    var interestCents = interestCentsOf(balanceCents * r)
    var principalPartCents
    var rowPaymentCents

    if (i === months) {
      principalPartCents = balanceCents
      rowPaymentCents = principalPartCents + interestCents
    } else if (balanceCents <= 0) {
      principalPartCents = 0
      interestCents = 0
      rowPaymentCents = 0
    } else {
      principalPartCents = paymentCents - interestCents
      if (principalPartCents <= 0) {
        hasForcedMinimumPrincipal = true
        principalPartCents = Math.min(balanceCents, 1)
      }
      principalPartCents = Math.min(balanceCents, principalPartCents)
      rowPaymentCents = principalPartCents + interestCents
    }

    balanceCents = Math.max(0, balanceCents - principalPartCents)
    schedule.push(scheduleRow(i, rowPaymentCents, principalPartCents, interestCents, balanceCents))
  }

  var result = baseResult(principal, annualRatePercent, months, 'equalInstallment', schedule)
  result.monthlyPayment = theoreticalPayment
  result.hasForcedMinimumPrincipal = hasForcedMinimumPrincipal
  return result
}

function calcEqualPrincipal(principal, annualRatePercent, months) {
  var principalCents = toCents(principal)
  principal = moneyFromCents(principalCents)
  months = normalizeMonths(months)
  var r = monthlyRateFromAnnual(annualRatePercent)
  var balanceCents = principalCents
  var repaidPrincipalCents = 0
  var schedule = []

  for (var i = 1; i <= months; i += 1) {
    var cumulativePrincipalCents = i === months
      ? principalCents
      : Math.round(principalCents * i / months)
    var currentPrincipalCents = cumulativePrincipalCents - repaidPrincipalCents
    var interestCents = interestCentsOf(balanceCents * r)
    var paymentCents = currentPrincipalCents + interestCents
    repaidPrincipalCents = cumulativePrincipalCents
    balanceCents = Math.max(0, principalCents - repaidPrincipalCents)
    schedule.push(scheduleRow(i, paymentCents, currentPrincipalCents, interestCents, balanceCents))
  }

  return baseResult(principal, annualRatePercent, months, 'equalPrincipal', schedule)
}

function calcInterestOnly(principal, annualRatePercent, months) {
  var principalCents = toCents(principal)
  principal = moneyFromCents(principalCents)
  months = normalizeMonths(months)
  var r = monthlyRateFromAnnual(annualRatePercent)
  var interestCents = interestCentsOf(principalCents * r)
  var schedule = []

  for (var i = 1; i <= months; i += 1) {
    var principalPartCents = i === months ? principalCents : 0
    var paymentCents = interestCents + principalPartCents
    var balanceCents = i === months ? 0 : principalCents
    schedule.push(scheduleRow(i, paymentCents, principalPartCents, interestCents, balanceCents))
  }

  return baseResult(principal, annualRatePercent, months, 'interestOnly', schedule)
}

function calculateByMethod(principal, annualRatePercent, months, method) {
  if (method === 'equalPrincipal') return calcEqualPrincipal(principal, annualRatePercent, months)
  if (method === 'interestOnly') return calcInterestOnly(principal, annualRatePercent, months)
  return calcEqualInstallment(principal, annualRatePercent, months)
}

function presentValueOfCashflows(cashflows, monthlyRate) {
  var pv = 0
  for (var i = 0; i < cashflows.length; i += 1) {
    pv += cashflows[i] / Math.pow(1 + monthlyRate, i + 1)
  }
  return pv
}

function normalizeCashflows(cashflows) {
  if (!Array.isArray(cashflows)) return []
  return cashflows.map(function (value) {
    return nonNegative(value)
  })
}

// 现金流里出现负数、非数字或无穷大时直接拒绝，不能静默夹成 0 后照常反推。
function hasInvalidCashflowItem(cashflows) {
  if (!Array.isArray(cashflows)) return false
  return cashflows.some(function (value) {
    var n = toNumber(value, NaN)
    return !Number.isFinite(n) || n < 0
  })
}

// options.roundingToleranceCents：总还款比本金少不超过该分数时，视为按分舍入的 0 息（缺省 0，与旧版一致）。
function solveMonthlyRateFromCashflows(principal, cashflows, options) {
  principal = nonNegative(principal)
  var hasInvalidItem = hasInvalidCashflowItem(cashflows)
  cashflows = normalizeCashflows(cashflows)
  var roundingToleranceCents = nonNegative(options && options.roundingToleranceCents)

  if (principal <= 0) {
    return { valid: false, rate: 0, zeroRate: false, error: 'invalidPrincipal' }
  }
  if (hasInvalidItem || !cashflows.length || !cashflows.some(function (value) { return value > 0 })) {
    return { valid: false, rate: 0, zeroRate: false, error: 'invalidCashflow' }
  }

  var total = cashflows.reduce(function (sum, value) { return sum + value }, 0)
  var zeroTolerance = Math.max(1e-8, principal * 1e-12)
  if (Math.abs(total - principal) <= zeroTolerance) {
    return { valid: true, rate: 0, zeroRate: true, error: '' }
  }
  // 只有调用方明确给了容差才进这个分支，并按原始差额比较，缺省时与旧版完全一致。
  if (roundingToleranceCents > 0 && total < principal &&
    principal - total <= roundingToleranceCents / MONEY_SCALE + zeroTolerance) {
    return { valid: true, rate: 0, zeroRate: true, roundingShortfall: true, error: '' }
  }
  if (total < principal) {
    return { valid: false, rate: 0, zeroRate: false, error: 'insufficientCashflow' }
  }

  var low = 0
  var high = 0.02
  var highPv = presentValueOfCashflows(cashflows, high)
  while (Number.isFinite(highPv) && highPv > principal && high < MAX_IRR_RATE) {
    high *= 2
    highPv = presentValueOfCashflows(cashflows, high)
  }

  if (!Number.isFinite(highPv) || highPv > principal) {
    return { valid: false, rate: 0, zeroRate: false, error: 'rateOutOfRange' }
  }

  for (var i = 0; i < 100; i += 1) {
    var mid = (low + high) / 2
    var pv = presentValueOfCashflows(cashflows, mid)
    if (!Number.isFinite(pv)) {
      return { valid: false, rate: 0, zeroRate: false, error: 'rateOutOfRange' }
    }
    if (pv > principal) {
      low = mid
    } else {
      high = mid
    }
  }

  return { valid: true, rate: (low + high) / 2, zeroRate: false, error: '' }
}

function paymentCashflows(monthlyPayment, months, balloon) {
  monthlyPayment = nonNegative(monthlyPayment)
  balloon = nonNegative(balloon)
  months = normalizeMonths(months)
  var cashflows = []
  for (var i = 0; i < months; i += 1) cashflows.push(monthlyPayment)
  cashflows[months - 1] += balloon
  return cashflows
}

function inferMonthlyRateFromPayment(principal, monthlyPayment, months, balloon) {
  var solved = solveMonthlyRateFromCashflows(
    principal,
    paymentCashflows(monthlyPayment, months, balloon)
  )
  return solved.valid ? solved.rate : 0
}

function calcActualRate(principal, monthlyPayment, months, claimedMonthlyRatePercent, upfrontFee, options) {
  principal = moneyFromCents(toCents(principal))
  monthlyPayment = nonNegative(monthlyPayment)
  months = normalizeMonths(months)
  upfrontFee = moneyFromCents(toCents(upfrontFee))
  options = options || {}

  var cashflows = Array.isArray(options.cashflows)
    ? (hasInvalidCashflowItem(options.cashflows) ? [] : normalizeCashflows(options.cashflows))
    : paymentCashflows(monthlyPayment, months, options.balloon)
  if (Array.isArray(options.cashflows) && cashflows.length) months = cashflows.length

  // 标注月供按分舍入（如 0 息 120000/36 = 3333.33），每期最多差 1 分，不能因此判成现金流不足。
  var solveOptions = { roundingToleranceCents: cashflows.length }
  var baseSolved = solveMonthlyRateFromCashflows(principal, cashflows, solveOptions)
  var invalidNetPrincipal = upfrontFee > 0 && upfrontFee >= principal
  var feeSolved = invalidNetPrincipal
    ? { valid: false, rate: 0, error: 'invalidNetPrincipal' }
    : (upfrontFee > 0
      ? solveMonthlyRateFromCashflows(principal - upfrontFee, cashflows, solveOptions)
      : baseSolved)

  var monthlyRate = baseSolved.valid ? baseSolved.rate : 0
  var feeAdjustedMonthlyRate = feeSolved.valid ? feeSolved.rate : 0
  var comparisonMonthlyRate = upfrontFee > 0 ? feeAdjustedMonthlyRate : monthlyRate
  var claimedMonthlyRate = nonNegative(claimedMonthlyRatePercent) / 100
  var totalPaymentCents = toCents(cashflows.reduce(function (sum, value) { return sum + value }, 0))
  var totalInterestCents = Math.max(0, totalPaymentCents - toCents(principal))
  // 复利年化超过 10000%（与本机历史白名单上限一致）基本是本金/还款单位填错，不给出离谱数值。
  var rateTooHigh = (baseSolved.valid && annualEffectiveRate(monthlyRate) > MAX_ANNUAL_EFFECTIVE_RATE) ||
    (feeSolved.valid && annualEffectiveRate(feeAdjustedMonthlyRate) > MAX_ANNUAL_EFFECTIVE_RATE)
  var valid = baseSolved.valid && feeSolved.valid && !invalidNetPrincipal && !rateTooHigh
  var error = invalidNetPrincipal
    ? 'invalidNetPrincipal'
    : (!baseSolved.valid ? baseSolved.error : (!feeSolved.valid ? feeSolved.error : (rateTooHigh ? 'rateTooHigh' : '')))

  return {
    valid: valid,
    error: error,
    principal: principal,
    months: months,
    monthlyPayment: monthlyPayment,
    monthlyRate: monthlyRate,
    annualNominalRate: monthlyRate * 12,
    annualEffectiveRate: annualEffectiveRate(monthlyRate),
    upfrontFee: upfrontFee,
    feeAdjustedMonthlyRate: feeAdjustedMonthlyRate,
    feeAdjustedAnnualNominalRate: feeAdjustedMonthlyRate * 12,
    feeAdjustedAnnualEffectiveRate: annualEffectiveRate(feeAdjustedMonthlyRate),
    totalPayment: moneyFromCents(totalPaymentCents),
    totalInterest: moneyFromCents(totalInterestCents),
    totalFinancingCost: moneyFromCents(totalInterestCents + toCents(upfrontFee)),
    claimedMonthlyRate: claimedMonthlyRate,
    claimedMultiple: valid && claimedMonthlyRate > 0 ? comparisonMonthlyRate / claimedMonthlyRate : 0,
    claimedMonthlyGap: valid && claimedMonthlyRate > 0 ? comparisonMonthlyRate - claimedMonthlyRate : 0,
    cashflows: cashflows
  }
}

function calcFlatMonthly(principal, monthlyFlatRatePercent, months, options) {
  var principalCents = toCents(principal)
  principal = moneyFromCents(principalCents)
  months = normalizeMonths(months)
  var flatMonthlyRate = nonNegative(monthlyFlatRatePercent) / 100
  var annualFlatRate = options ? explicitNumber(options.annualFlatRatePercent, NaN) : NaN
  var totalInterestCents = annualFlatRate >= 0 && Number.isFinite(annualFlatRate)
    ? interestCentsOf(principalCents * annualFlatRate * months / 1200)
    : interestCentsOf(principalCents * flatMonthlyRate * months)
  var totalPaymentCents = principalCents + totalInterestCents
  // 与等额本金同样按累计目标分摊：每期偏差不超过 1 分，末期不会被 (n-1) 期舍入误差压成负数。
  var monthlyPaymentCents = Math.round(totalPaymentCents / months)
  var cashflows = []
  for (var i = 1; i <= months; i += 1) {
    cashflows.push(moneyFromCents(
      Math.round(totalPaymentCents * i / months) - Math.round(totalPaymentCents * (i - 1) / months)
    ))
  }
  var solved = solveMonthlyRateFromCashflows(principal, cashflows)
  var actualMonthlyRate = solved.valid ? solved.rate : 0

  return {
    valid: solved.valid,
    error: solved.error,
    principal: principal,
    months: months,
    flatMonthlyRate: flatMonthlyRate,
    monthlyPayment: moneyFromCents(monthlyPaymentCents),
    lastPayment: cashflows[cashflows.length - 1],
    totalPayment: moneyFromCents(totalPaymentCents),
    totalInterest: moneyFromCents(totalInterestCents),
    actualMonthlyRate: actualMonthlyRate,
    actualAnnualNominalRate: actualMonthlyRate * 12,
    actualAnnualEffectiveRate: annualEffectiveRate(actualMonthlyRate)
  }
}

function calcCompositeLoan(commercialPrincipal, commercialRate, fundPrincipal, fundRate, months, method) {
  months = normalizeMonths(months)
  var commercial = calculateByMethod(commercialPrincipal, commercialRate, months, method)
  var fund = calculateByMethod(fundPrincipal, fundRate, months, method)
  var schedule = []

  for (var i = 0; i < months; i += 1) {
    var a = commercial.schedule[i]
    var b = fund.schedule[i]
    schedule.push(scheduleRow(
      i + 1,
      toCents(a.payment) + toCents(b.payment),
      toCents(a.principal) + toCents(b.principal),
      toCents(a.interest) + toCents(b.interest),
      toCents(a.balance) + toCents(b.balance)
    ))
  }

  return baseResult(
    moneyFromCents(toCents(commercialPrincipal) + toCents(fundPrincipal)),
    0,
    months,
    'composite',
    schedule
  )
}

function maxSchedulePaymentCents(result) {
  return result.schedule.reduce(function (max, row) {
    return Math.max(max, toCents(row.payment))
  }, 0)
}

function calcAffordableLoan(monthlyBudget, annualRatePercent, months, method) {
  monthlyBudget = moneyFromCents(toCents(monthlyBudget))
  months = normalizeMonths(months)
  var r = monthlyRateFromAnnual(annualRatePercent)
  var principal

  if (method === 'equalPrincipal') {
    principal = isZeroRate(r) ? monthlyBudget * months : monthlyBudget / (1 / months + r)
  } else {
    principal = isZeroRate(r)
      ? monthlyBudget * months
      : monthlyBudget * annuityDiscount(r, months) / r
  }

  // 0 利率有精确解，直接按整数分相乘；正利率闭式解加微小容差后向下取整到分（防浮点乘积偏小丢 1 分），
  // 再按整张明细的最大一期（含末期分币补差）回退，保证每期都不超过预算。
  var principalCents = isZeroRate(r)
    ? toCents(monthlyBudget) * months
    : Math.max(0, Math.floor(principal * MONEY_SCALE + 1e-6))
  var targetMethod = method === 'equalPrincipal' ? 'equalPrincipal' : 'equalInstallment'
  var budgetCents = toCents(monthlyBudget)
  var planFor = function (cents) {
    return calculateByMethod(moneyFromCents(cents), annualRatePercent, months, targetMethod)
  }
  var overBudget = function (plan) {
    return !plan.hasForcedMinimumPrincipal && maxSchedulePaymentCents(plan) > budgetCents
  }
  var adjustable = principalCents <= Number.MAX_SAFE_INTEGER
  var result = planFor(principalCents)
  var guard = 0

  // 月供只够付息的计划本身不可靠（页面会拦截），逐分回退无意义，直接停止。
  while (adjustable && principalCents > 0 && overBudget(result) && guard < AFFORDABLE_LINEAR_STEPS) {
    principalCents -= 1
    result = planFor(principalCents)
    guard += 1
  }
  if (adjustable && principalCents > 0 && overBudget(result)) {
    var failCents = principalCents
    var passCents = principalCents
    var step = AFFORDABLE_LINEAR_STEPS
    while (passCents > 0 && overBudget(result)) {
      failCents = passCents
      passCents = Math.max(0, failCents - step)
      result = planFor(passCents)
      step *= 2
    }
    while (failCents - passCents > 1) {
      var midCents = passCents + Math.floor((failCents - passCents) / 2)
      var midPlan = planFor(midCents)
      if (overBudget(midPlan)) {
        failCents = midCents
      } else {
        passCents = midCents
        result = midPlan
      }
    }
  }

  result.monthlyBudget = monthlyBudget
  return result
}

function calcBalloonLoan(principal, annualRatePercent, months, balloonAmount) {
  var principalCents = toCents(principal)
  principal = moneyFromCents(principalCents)
  months = normalizeMonths(months)
  var balloonCents = Math.min(toCents(balloonAmount), principalCents)
  var balloon = moneyFromCents(balloonCents)
  var r = monthlyRateFromAnnual(annualRatePercent)
  var theoreticalPayment = isZeroRate(r)
    ? fromCents((principalCents - balloonCents) / months)
    : fromCents(principalCents - balloonCents) * r / annuityDiscount(r, months) + balloon * r
  var paymentCents = toCents(theoreticalPayment)
  var balanceCents = principalCents
  var schedule = []

  for (var i = 1; i <= months; i += 1) {
    var interestCents = interestCentsOf(balanceCents * r)
    var principalPartCents
    var rowPaymentCents

    if (i === months) {
      principalPartCents = balanceCents
      rowPaymentCents = principalPartCents + interestCents
    } else {
      principalPartCents = Math.max(0, paymentCents - interestCents)
      principalPartCents = Math.min(balanceCents, principalPartCents)
      rowPaymentCents = principalPartCents + interestCents
    }

    balanceCents = Math.max(0, balanceCents - principalPartCents)
    schedule.push(scheduleRow(i, rowPaymentCents, principalPartCents, interestCents, balanceCents))
  }

  var result = baseResult(principal, annualRatePercent, months, 'balloon', schedule)
  result.balloonAmount = balloon
  result.monthlyPayment = months === 1 ? fromCents(toCents(result.lastPayment) - balloonCents) : theoreticalPayment
  return result
}

function reliableBalloonSchedule(result) {
  var rows = result.schedule || []
  if (!rows.length || !Number.isFinite(result.monthlyPayment)) return false
  var last = rows[rows.length - 1]
  if (!(last.principal > 0) || !Number.isSafeInteger(sumScheduleCents(rows, 'payment'))) return false
  var regularCents = toCents(rows.length === 1 ? result.monthlyPayment : rows[0].payment)
  var difference = toCents(last.payment) - regularCents - toCents(result.balloonAmount)
  var limit = rows[0].principal > 0 ? Math.max(rows.length * 3, toCents(result.principal) / 10000) : rows.length + 1
  return Math.abs(difference) <= limit
}

function calcFixedPaymentSchedule(balance, monthlyRate, payment, maxMonths, options) {
  options = options || {}
  var schedule = []
  var currentCents = toCents(balance)
  var paymentCents = toCents(payment)
  maxMonths = normalizeMonths(maxMonths || 600)
  var forceFinalBalance = options.forceFinalBalance !== false

  for (var i = 1; i <= maxMonths && currentCents > 0; i += 1) {
    var interestCents = interestCentsOf(currentCents * monthlyRate)
    // 默认路径保留旧接口的末期结清行为；精确提前还款会显式关闭它，
    // 从而不会把不足的自定义月供伪装成最后一期一次性结清。
    var principalCents = i === maxMonths && forceFinalBalance
      ? currentCents
      : paymentCents - interestCents
    if (principalCents <= 0) break
    principalCents = Math.min(currentCents, principalCents)
    var rowPaymentCents = principalCents + interestCents
    currentCents = Math.max(0, currentCents - principalCents)
    schedule.push(scheduleRow(i, rowPaymentCents, principalCents, interestCents, currentCents))
  }

  return schedule
}

function calcFixedPrincipalSchedule(balance, monthlyRate, principalPayment, maxMonths, options) {
  options = options || {}
  var schedule = []
  var currentCents = toCents(balance)
  var principalPaymentCents = Math.max(1, toCents(principalPayment))
  maxMonths = normalizeMonths(maxMonths || 600)
  var forceFinalBalance = options.forceFinalBalance !== false

  for (var i = 1; i <= maxMonths && currentCents > 0; i += 1) {
    var principalCents = Math.min(currentCents, principalPaymentCents)
    if (i === maxMonths && forceFinalBalance) principalCents = currentCents
    var interestCents = interestCentsOf(currentCents * monthlyRate)
    var paymentCents = principalCents + interestCents
    currentCents = Math.max(0, currentCents - principalCents)
    schedule.push(scheduleRow(i, paymentCents, principalCents, interestCents, currentCents))
  }

  return schedule
}

function calcScheduledPrincipalSchedule(balance, monthlyRate, principalRows) {
  var schedule = []
  var currentCents = toCents(balance)
  principalRows = principalRows || []

  for (var i = 0; i < principalRows.length && currentCents > 0; i += 1) {
    var principalCents = Math.min(currentCents, toCents(principalRows[i].principal))
    var interestCents = interestCentsOf(currentCents * monthlyRate)
    currentCents = Math.max(0, currentCents - principalCents)
    schedule.push(scheduleRow(i + 1, principalCents + interestCents, principalCents, interestCents, currentCents))
  }

  return schedule
}

function settleRoundingBalance(schedule, maxCents) {
  if (!schedule.length) return schedule
  var last = schedule[schedule.length - 1]
  var balanceCents = toCents(last.balance)
  if (balanceCents <= 0 || balanceCents > maxCents) return schedule
  last.principal = moneyFromCents(toCents(last.principal) + balanceCents)
  last.payment = moneyFromCents(toCents(last.payment) + balanceCents)
  last.balance = 0
  return schedule
}

function prepaymentRoundingTailLimit(base, remainingMonths, allowPlannedFinalAdjustment) {
  var regularPaymentCents = toCents(base.monthlyPayment)
  var plannedFinalExtraCents = allowPlannedFinalAdjustment
    ? Math.max(0, toCents(base.lastPayment) - regularPaymentCents)
    : 0
  return Math.max(remainingMonths + 1, plannedFinalExtraCents)
}

function hasExplicitValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== ''
}

function reliableEqualInstallmentSchedule(result) {
  var rows = result.schedule || []
  if (!Number.isFinite(result.monthlyPayment) || !rows.length || result.hasForcedMinimumPrincipal) return false
  // 分币合计超过 2^53 后整数入账不再精确，明细合计与本金对不上。
  if (!(sumScheduleCents(rows, 'payment') <= Number.MAX_SAFE_INTEGER)) return false
  for (var i = 0; i < rows.length - 1; i += 1) {
    if (!Number.isFinite(rows[i].payment) || rows[i].balance <= 0 || rows[i].principal <= 0) return false
  }
  return true
}

function calcPrepayment(principal, annualRatePercent, months, paidMonths, prepayAmount, reduceMode, penaltyPercent, penaltyAmount, method, currentBalance, options) {
  method = method === 'equalPrincipal' ? 'equalPrincipal' : 'equalInstallment'
  options = options || {}
  var strict = options.strict === true
  var base = calculateByMethod(principal, annualRatePercent, months, method)
  months = base.months
  paidMonths = Math.min(Math.max(0, Math.round(toNumber(paidMonths))), months)
  prepayAmount = moneyFromCents(toCents(prepayAmount))
  var usedCurrentBalance = hasExplicitValue(currentBalance)

  if (paidMonths >= months) {
    if (strict) return invalidCalculation('loanAlreadyPaidOff')
    return {
      valid: true,
      error: '',
      method: method,
      usedCurrentBalance: usedCurrentBalance,
      remainingBalance: 0,
      afterPrepayBalance: 0,
      oldRemainingInterest: 0,
      newRemainingInterest: 0,
      interestSaved: 0,
      oldRemainingMonths: 0,
      newRemainingMonths: 0,
      oldMonthlyPayment: base.monthlyPayment,
      newMonthlyPayment: 0,
      penalty: 0,
      netSaved: 0,
      schedule: []
    }
  }

  var remainingMonths = months - paidMonths
  var paidRow = paidMonths > 0 ? base.schedule[paidMonths - 1] : null
  var remainingBalance = usedCurrentBalance
    ? moneyFromCents(toCents(currentBalance))
    : (paidRow ? paidRow.balance : base.principal)
  if (strict && usedCurrentBalance && toCents(remainingBalance) > toCents(base.principal)) {
    return invalidCalculation('remainingBalanceExceedsPrincipal')
  }
  if (strict && toCents(prepayAmount) > toCents(remainingBalance)) return invalidCalculation('prepayExceedsBalance')
  var scheduledBalance = paidRow ? paidRow.balance : base.principal
  var balanceMatchesSchedule = strict && usedCurrentBalance && toCents(remainingBalance) === toCents(scheduledBalance)
  var rebuiltFromCurrentBalance = strict && usedCurrentBalance && !balanceMatchesSchedule
  var plan = rebuiltFromCurrentBalance
    ? calculateByMethod(remainingBalance, annualRatePercent, remainingMonths, method)
    : base
  if (strict && method === 'equalInstallment' && !reliableEqualInstallmentSchedule(plan)) {
    return invalidCalculation('unreliableSchedule')
  }
  var allowPlannedFinalAdjustment = !usedCurrentBalance || balanceMatchesSchedule || rebuiltFromCurrentBalance
  var nextBaseRow = base.schedule[paidMonths] || base.schedule[base.schedule.length - 1]
  var oldSchedule
  if (balanceMatchesSchedule) {
    oldSchedule = base.schedule.slice(paidMonths)
  } else if (rebuiltFromCurrentBalance) {
    oldSchedule = plan.schedule
  } else if (usedCurrentBalance && method === 'equalPrincipal') {
    oldSchedule = strict
      ? calcScheduledPrincipalSchedule(remainingBalance, base.monthlyRate, base.schedule.slice(paidMonths))
      : calcFixedPrincipalSchedule(remainingBalance, base.monthlyRate, nextBaseRow.principal, remainingMonths)
  } else if (usedCurrentBalance) {
    oldSchedule = calcFixedPaymentSchedule(remainingBalance, base.monthlyRate, base.monthlyPayment, remainingMonths, {
      forceFinalBalance: !strict
    })
  } else {
    oldSchedule = base.schedule.slice(paidMonths)
  }
  if (strict) settleRoundingBalance(oldSchedule, prepaymentRoundingTailLimit(plan, remainingMonths, allowPlannedFinalAdjustment))
  if (strict && !scheduleIsPaidOff(oldSchedule)) return invalidCalculation('paymentInsufficient')
  var afterPrepayBalance = moneyFromCents(Math.max(0, toCents(remainingBalance) - toCents(prepayAmount)))
  var effectivePrepayCents = Math.min(toCents(prepayAmount), toCents(remainingBalance))
  var penaltyCents = nonNegative(penaltyAmount) > 0
    ? toCents(penaltyAmount)
    : interestCentsOf(effectivePrepayCents * nonNegative(penaltyPercent) / 100)
  var oldRemainingInterestCents = sumScheduleCents(oldSchedule, 'interest')
  var newSchedule

  if (toCents(afterPrepayBalance) <= 0) {
    newSchedule = []
  } else if (method === 'equalPrincipal') {
    if (reduceMode === 'payment') {
      newSchedule = calcEqualPrincipal(afterPrepayBalance, annualRatePercent, remainingMonths).schedule
    } else {
      var nextPrincipal = base.schedule[paidMonths]
        ? base.schedule[paidMonths].principal
        : base.schedule[base.schedule.length - 1].principal
      var planPrincipalRows = rebuiltFromCurrentBalance
        ? plan.schedule
        : base.schedule.slice(paidMonths)
      newSchedule = strict
        ? calcScheduledPrincipalSchedule(afterPrepayBalance, plan.monthlyRate, planPrincipalRows)
        : calcFixedPrincipalSchedule(afterPrepayBalance, base.monthlyRate, nextPrincipal, remainingMonths)
    }
  } else if (reduceMode === 'payment') {
    var newPlan = calcEqualInstallment(afterPrepayBalance, annualRatePercent, remainingMonths)
    // 余额很小、期数很长时新月供只够付息，1 分本金钳制的计划会高估省息。
    if (strict && !reliableEqualInstallmentSchedule(newPlan)) return invalidCalculation('unreliableSchedule')
    newSchedule = newPlan.schedule
  } else {
    newSchedule = calcFixedPaymentSchedule(afterPrepayBalance, plan.monthlyRate, plan.monthlyPayment, remainingMonths, {
      forceFinalBalance: !strict
    })
  }
  // 原计划余额可信时，延续其末期分币校正；自填不一致余额只能吸收新表自身的小尾差。
  if (strict) settleRoundingBalance(newSchedule, prepaymentRoundingTailLimit(plan, remainingMonths, allowPlannedFinalAdjustment))
  if (strict && toCents(afterPrepayBalance) > 0 && !scheduleIsPaidOff(newSchedule)) {
    return invalidCalculation('paymentInsufficient')
  }

  var newRemainingInterestCents = sumScheduleCents(newSchedule, 'interest')
  var interestSavedCents = oldRemainingInterestCents - newRemainingInterestCents
  if (!strict) interestSavedCents = Math.max(0, interestSavedCents)
  var oldMonthlyPayment = oldSchedule[0] ? oldSchedule[0].payment : 0

  return {
    valid: true,
    error: '',
    method: method,
    usedCurrentBalance: usedCurrentBalance,
    rebuiltFromCurrentBalance: rebuiltFromCurrentBalance,
    remainingBalance: moneyFromCents(toCents(remainingBalance)),
    afterPrepayBalance: afterPrepayBalance,
    oldRemainingInterest: moneyFromCents(oldRemainingInterestCents),
    newRemainingInterest: moneyFromCents(newRemainingInterestCents),
    interestSaved: moneyFromCents(interestSavedCents),
    penalty: moneyFromCents(penaltyCents),
    netSaved: moneyFromCents(interestSavedCents - penaltyCents),
    oldRemainingMonths: remainingMonths,
    newRemainingMonths: newSchedule.length,
    oldMonthlyPayment: oldMonthlyPayment,
    newMonthlyPayment: newSchedule[0] ? newSchedule[0].payment : 0,
    schedule: newSchedule
  }
}

// 二期接口使用严格输入校验，避免把空值或错误文本静默当成金额 0。
function explicitNumber(value, fallback) {
  if (!hasExplicitValue(value)) return fallback
  return toNumber(value, NaN)
}

function validMonthsInput(value) {
  var months = explicitNumber(value, NaN)
  return Number.isFinite(months) && Math.round(months) === months && months >= 1 && months <= MAX_MONTHS
}

function invalidCalculation(error) {
  return { valid: false, error: error }
}

function calculateFinancingSchedule(principal, annualRate, months, method, balloonAmount) {
  if (method === 'balloon' || toCents(balloonAmount) > 0) {
    return calcBalloonLoan(principal, annualRate, months, balloonAmount)
  }
  return calculateByMethod(principal, annualRate, months, method)
}

// 综合融资成本：必须区分费用是现金另付还是从放款中代扣，避免把同一笔费用算两遍。
function calcComprehensiveFinancing(options) {
  options = options || {}
  var rawPrincipal = explicitNumber(options.principal, NaN)
  var rawAnnualRate = explicitNumber(options.annualRate, NaN)
  var method = options.method || 'equalInstallment'
  var rawUpfrontFee = explicitNumber(options.upfrontFee, 0)
  var rawPeriodicFee = explicitNumber(options.periodicFee, 0)
  var hasPurposeFunding = hasExplicitValue(options.purposeFunding)
  var rawPurposeFunding = hasPurposeFunding
    ? explicitNumber(options.purposeFunding, NaN)
    : rawPrincipal
  var rawBalloon = explicitNumber(options.balloonAmount, 0)
  var upfrontFeePayment = options.upfrontFeePayment || options.upfrontFeeMode ||
    (hasPurposeFunding && rawPurposeFunding < rawPrincipal ? 'deducted' : 'cash')

  if (!Number.isFinite(rawPrincipal) || rawPrincipal <= 0) return invalidCalculation('invalidPrincipal')
  if (!validMonthsInput(options.months)) return invalidCalculation('invalidMonths')
  if (!Number.isFinite(rawAnnualRate) || rawAnnualRate < 0) return invalidCalculation('invalidAnnualRate')
  if (!Number.isFinite(rawUpfrontFee) || rawUpfrontFee < 0) return invalidCalculation('invalidUpfrontFee')
  if (!Number.isFinite(rawPeriodicFee) || rawPeriodicFee < 0) return invalidCalculation('invalidPeriodicFee')
  if (method !== 'equalInstallment' && method !== 'equalPrincipal' &&
    method !== 'interestOnly' && method !== 'balloon') {
    return invalidCalculation('unsupportedMethod')
  }
  if (!Number.isFinite(rawPurposeFunding) || rawPurposeFunding <= 0 || rawPurposeFunding > rawPrincipal) {
    return invalidCalculation('invalidPurposeFunding')
  }
  if (upfrontFeePayment !== 'cash' && upfrontFeePayment !== 'deducted') {
    return invalidCalculation('invalidUpfrontFeePayment')
  }
  if (!Number.isFinite(rawBalloon) || rawBalloon < 0 || rawBalloon > rawPrincipal) {
    return invalidCalculation('invalidBalloonAmount')
  }
  // 尾款只能配等额本息（即尾款贷），不能把指定的等额本金/先息后本静默改成尾款贷。
  if (toCents(rawBalloon) > 0 && method !== 'balloon' && method !== 'equalInstallment') {
    return invalidCalculation('balloonMethodConflict')
  }

  var principalCents = toCents(rawPrincipal)
  var principal = moneyFromCents(principalCents)
  var annualRate = rawAnnualRate
  var months = Math.round(explicitNumber(options.months, NaN))
  var upfrontFeeCents = toCents(rawUpfrontFee)
  var periodicFeeCents = toCents(rawPeriodicFee)
  var purposeFundingCents = toCents(rawPurposeFunding)
  var balloonAmount = moneyFromCents(toCents(rawBalloon))
  var nonPurposePrincipalCents = principalCents - purposeFundingCents
  var deductedUpfrontFeeCents = upfrontFeePayment === 'deducted' ? upfrontFeeCents : 0
  var cashUpfrontFeeCents = upfrontFeePayment === 'cash' ? upfrontFeeCents : 0

  if (principalCents <= 0) return invalidCalculation('invalidPrincipal')
  if (purposeFundingCents <= 0) return invalidCalculation('invalidPurposeFunding')
  if (deductedUpfrontFeeCents > nonPurposePrincipalCents) {
    return invalidCalculation('deductedFeeExceedsFundingGap')
  }

  var netFundingCents = purposeFundingCents - cashUpfrontFeeCents

  if (netFundingCents <= 0) return invalidCalculation('invalidNetFunding')

  var contract = calculateFinancingSchedule(
    principal,
    annualRate,
    months,
    method,
    balloonAmount
  )
  var schedule = []
  var cashflows = []
  var totalPeriodicFeeCents = 0
  var maxPeriodicOutflowCents = 0

  for (var i = 0; i < contract.schedule.length; i += 1) {
    var row = contract.schedule[i]
    var cashflowCents = toCents(row.payment) + periodicFeeCents
    totalPeriodicFeeCents += periodicFeeCents
    maxPeriodicOutflowCents = Math.max(maxPeriodicOutflowCents, cashflowCents)
    cashflows.push(moneyFromCents(cashflowCents))
    schedule.push({
      month: row.month,
      payment: row.payment,
      principal: row.principal,
      interest: row.interest,
      balance: row.balance,
      periodicFee: moneyFromCents(periodicFeeCents),
      cashflow: moneyFromCents(cashflowCents)
    })
  }

  var solved = solveMonthlyRateFromCashflows(moneyFromCents(netFundingCents), cashflows)
  if (!solved.valid) return invalidCalculation(solved.error)

  var totalRepaymentCents = toCents(contract.totalPayment)
  var contractInterestCents = toCents(contract.totalInterest)
  var declaredFinancingFeesCents = upfrontFeeCents + totalPeriodicFeeCents
  // 合同本金与实际用途资金的差额不一定都是服务费（还可能是加融项目）。
  // 单独暴露该部分，避免把它从“综合成本”里漏掉或误标成已披露费用。
  var unallocatedFinancedAmountCents = nonPurposePrincipalCents - deductedUpfrontFeeCents
  var nonInterestFinancingCostCents = totalRepaymentCents + totalPeriodicFeeCents +
    cashUpfrontFeeCents - purposeFundingCents - contractInterestCents
  var totalFinancingCostCents = contractInterestCents + nonInterestFinancingCostCents
  var maxCashPressureCents = Math.max(maxPeriodicOutflowCents, cashUpfrontFeeCents)

  return {
    valid: true,
    error: '',
    method: contract.method,
    principal: principal,
    purposeFunding: moneyFromCents(purposeFundingCents),
    netFunding: moneyFromCents(netFundingCents),
    upfrontFee: moneyFromCents(upfrontFeeCents),
    upfrontFeePayment: upfrontFeePayment,
    deductedUpfrontFee: moneyFromCents(deductedUpfrontFeeCents),
    cashUpfrontFee: moneyFromCents(cashUpfrontFeeCents),
    periodicFee: moneyFromCents(periodicFeeCents),
    totalPeriodicFee: moneyFromCents(totalPeriodicFeeCents),
    financingFees: moneyFromCents(declaredFinancingFeesCents),
    totalFinancingFees: moneyFromCents(declaredFinancingFeesCents),
    declaredFinancingFees: moneyFromCents(declaredFinancingFeesCents),
    nonPurposePrincipal: moneyFromCents(nonPurposePrincipalCents),
    unallocatedFinancedAmount: moneyFromCents(unallocatedFinancedAmountCents),
    nonInterestFinancingCost: moneyFromCents(nonInterestFinancingCostCents),
    contractInterest: moneyFromCents(contractInterestCents),
    totalRepayment: moneyFromCents(totalRepaymentCents),
    contractTotalRepayment: moneyFromCents(totalRepaymentCents),
    totalFinancingCost: moneyFromCents(totalFinancingCostCents),
    monthlyIrr: solved.rate,
    annualNominalIrr: solved.rate * 12,
    annualEffectiveIrr: annualEffectiveRate(solved.rate),
    monthlyRate: solved.rate,
    annualNominalRate: solved.rate * 12,
    annualEffectiveRate: annualEffectiveRate(solved.rate),
    maxPeriodicOutflow: moneyFromCents(maxPeriodicOutflowCents),
    maxPayment: moneyFromCents(maxPeriodicOutflowCents),
    maxCashPressure: moneyFromCents(maxCashPressureCents),
    maxSingleCashOutflow: moneyFromCents(maxCashPressureCents),
    cashflows: cashflows,
    schedule: schedule
  }
}

function optionNumber(options, names, fallback) {
  for (var i = 0; i < names.length; i += 1) {
    if (hasExplicitValue(options[names[i]])) return explicitNumber(options[names[i]], NaN)
  }
  return fallback
}

// 车贷落地价：落地价与融资成本分开，避免把首付或贷款本金重复计入成本。
function calcCarLandedCost(options) {
  options = options || {}
  // 链式传入的融资结果本身无效时，不能把缺失字段当 0 静默按全款计算。
  if (options.financing && options.financing.valid === false) {
    return invalidCalculation(options.financing.error || 'invalidFinancing')
  }
  var financing = options.financing || {}
  var vehiclePrice = optionNumber(options, ['vehiclePrice', 'carPrice'], NaN)
  var discount = optionNumber(options, ['discount'], 0)
  var purchaseTax = optionNumber(options, ['purchaseTax'], 0)
  var insurance = optionNumber(options, ['insurance'], 0)
  var registration = optionNumber(options, ['registration', 'registrationFee'], 0)
  var requiredOptions = optionNumber(options, ['requiredOptions', 'mandatoryOptions'], 0)
  var purposeFunding = optionNumber(
    options,
    ['purposeFunding', 'purchaseFunding', 'actualPurchaseFunding', 'loanAppliedToPurchase'],
    optionNumber(financing, ['purposeFunding'], 0)
  )
  var upfrontFee = optionNumber(
    options,
    ['upfrontFee', 'upfrontFinancingFee'],
    optionNumber(financing, ['upfrontFee'], 0)
  )
  var totalRepayment = optionNumber(
    options,
    ['totalRepayment', 'contractTotalRepayment'],
    optionNumber(financing, ['totalRepayment', 'contractTotalRepayment'], 0)
  )
  var totalPeriodicFee = optionNumber(
    options,
    ['totalPeriodicFee', 'periodicFinancingFee'],
    optionNumber(financing, ['totalPeriodicFee'], 0)
  )
  var upfrontFeePayment = options.upfrontFeePayment || options.upfrontFeeMode ||
    financing.upfrontFeePayment || financing.upfrontFeeMode || 'cash'

  if (!Number.isFinite(vehiclePrice) || vehiclePrice <= 0) return invalidCalculation('invalidVehiclePrice')
  if (!Number.isFinite(discount) || discount < 0 || discount > vehiclePrice) return invalidCalculation('invalidDiscount')
  if (!Number.isFinite(purchaseTax) || purchaseTax < 0) return invalidCalculation('invalidPurchaseTax')
  if (!Number.isFinite(insurance) || insurance < 0) return invalidCalculation('invalidInsurance')
  if (!Number.isFinite(registration) || registration < 0) return invalidCalculation('invalidRegistration')
  if (!Number.isFinite(requiredOptions) || requiredOptions < 0) return invalidCalculation('invalidRequiredOptions')
  if (!Number.isFinite(purposeFunding) || purposeFunding < 0) return invalidCalculation('invalidPurposeFunding')
  if (!Number.isFinite(upfrontFee) || upfrontFee < 0) return invalidCalculation('invalidUpfrontFee')
  if (!Number.isFinite(totalRepayment) || totalRepayment < 0) return invalidCalculation('invalidTotalRepayment')
  if (!Number.isFinite(totalPeriodicFee) || totalPeriodicFee < 0) return invalidCalculation('invalidPeriodicFee')
  if (upfrontFeePayment !== 'cash' && upfrontFeePayment !== 'deducted') {
    return invalidCalculation('invalidUpfrontFeePayment')
  }

  var vehiclePriceCents = toCents(vehiclePrice)
  var discountCents = toCents(discount)
  var purchaseTaxCents = toCents(purchaseTax)
  var insuranceCents = toCents(insurance)
  var registrationCents = toCents(registration)
  var requiredOptionsCents = toCents(requiredOptions)
  var purposeFundingCents = toCents(purposeFunding)
  var upfrontFeeCents = toCents(upfrontFee)
  var totalRepaymentCents = toCents(totalRepayment)
  var totalPeriodicFeeCents = toCents(totalPeriodicFee)
  var landedCostCents = vehiclePriceCents - discountCents + purchaseTaxCents + insuranceCents + registrationCents + requiredOptionsCents

  if (vehiclePriceCents <= 0) return invalidCalculation('invalidVehiclePrice')
  if (purposeFunding > 0 && purposeFundingCents <= 0) return invalidCalculation('invalidPurposeFunding')
  if (purposeFundingCents > landedCostCents) return invalidCalculation('fundingExceedsLandedCost')
  if (purposeFundingCents > 0 && totalRepaymentCents + totalPeriodicFeeCents < purposeFundingCents) {
    return invalidCalculation('invalidTotalRepayment')
  }
  if (upfrontFeePayment === 'deducted' && upfrontFeeCents > 0 && purposeFundingCents > 0 &&
    totalRepaymentCents < purposeFundingCents + upfrontFeeCents) {
    return invalidCalculation('deductedFeeNotInContract')
  }
  if (purposeFundingCents === 0 && (upfrontFeeCents > 0 || totalRepaymentCents > 0 || totalPeriodicFeeCents > 0)) {
    return invalidCalculation('invalidFinancingWithoutFunding')
  }

  var cashUpfrontFeeCents = upfrontFeePayment === 'cash' ? upfrontFeeCents : 0
  var cashAtPurchaseCents = landedCostCents - purposeFundingCents + cashUpfrontFeeCents
  var financingCostCents = totalRepaymentCents + totalPeriodicFeeCents + cashUpfrontFeeCents - purposeFundingCents
  var totalPaidCents = cashAtPurchaseCents + totalRepaymentCents + totalPeriodicFeeCents

  return {
    valid: true,
    error: '',
    vehiclePrice: moneyFromCents(vehiclePriceCents),
    discount: moneyFromCents(discountCents),
    purchaseTax: moneyFromCents(purchaseTaxCents),
    insurance: moneyFromCents(insuranceCents),
    registration: moneyFromCents(registrationCents),
    requiredOptions: moneyFromCents(requiredOptionsCents),
    purposeFunding: moneyFromCents(purposeFundingCents),
    upfrontFee: moneyFromCents(upfrontFeeCents),
    upfrontFeePayment: upfrontFeePayment,
    cashUpfrontFee: moneyFromCents(cashUpfrontFeeCents),
    totalRepayment: moneyFromCents(totalRepaymentCents),
    totalPeriodicFee: moneyFromCents(totalPeriodicFeeCents),
    landedCost: moneyFromCents(landedCostCents),
    cashAtPurchase: moneyFromCents(cashAtPurchaseCents),
    financingCost: moneyFromCents(financingCostCents),
    totalPaid: moneyFromCents(totalPaidCents),
    equalityDifference: moneyFromCents(totalPaidCents - landedCostCents - financingCostCents)
  }
}

function ratePathValue(row, isLpr, spreadBps) {
  var rate
  if (isLpr) {
    if (hasExplicitValue(row.lprBps)) {
      rate = explicitNumber(row.lprBps, NaN) / 100
    } else {
      rate = optionNumber(row, ['lpr', 'lprRate'], NaN)
    }
    rate += spreadBps / 100
    return rate > 0 && Number.isFinite(rate) ? round(rate, 10) : rate
  }
  if (hasExplicitValue(row.annualRateBps)) return explicitNumber(row.annualRateBps, NaN) / 100
  return optionNumber(row, ['annualRate', 'rate'], NaN)
}

function ratePathMonth(row) {
  return optionNumber(row, ['effectiveMonth', 'month', 'startMonth'], NaN)
}

function normalizeRatePath(options, months) {
  var lprPath = Array.isArray(options.lprPath) ? options.lprPath : options.lprEvents
  var isLpr = Array.isArray(lprPath)
  var rawPath = isLpr
    ? lprPath
    : (Array.isArray(options.ratePath) ? options.ratePath : options.rateEvents)
  var spreadBps = explicitNumber(options.spreadBps, 0)

  if (!Number.isFinite(spreadBps)) return { valid: false, error: 'invalidSpreadBps' }
  if (!Array.isArray(rawPath) || !rawPath.length) {
    if (!isLpr && hasExplicitValue(options.annualRate)) {
      rawPath = [{ effectiveMonth: 1, annualRate: options.annualRate }]
    } else {
      return { valid: false, error: 'invalidRatePath' }
    }
  }

  var path = []
  var lastMonth = 0
  for (var i = 0; i < rawPath.length; i += 1) {
    var row = rawPath[i] || {}
    var month = ratePathMonth(row)
    var annualRate = ratePathValue(row, isLpr, spreadBps)
    if (!Number.isFinite(month) || Math.round(month) !== month || month < 1 || month > months || month <= lastMonth) {
      return { valid: false, error: 'invalidRatePath' }
    }
    if (!Number.isFinite(annualRate) || annualRate < 0) return { valid: false, error: 'invalidRatePath' }
    path.push({ effectiveMonth: month, annualRate: annualRate })
    lastMonth = month
  }

  if (path[0].effectiveMonth !== 1) return { valid: false, error: 'invalidRatePath' }
  return { valid: true, path: path, ratePathType: isLpr ? 'lpr' : 'annualRate' }
}

function ratePathAtMonth(path, month) {
  var current = path[0]
  for (var i = 1; i < path.length; i += 1) {
    if (path[i].effectiveMonth > month) break
    current = path[i]
  }
  return current
}

function isRateChange(path, month) {
  for (var i = 0; i < path.length; i += 1) {
    if (path[i].effectiveMonth === month) return true
  }
  return false
}

// 分段利率还款表。等额本息在改价期首按剩余本金和剩余期数重算月供。
function calcRatePathSchedule(options) {
  options = options || {}
  var rawPrincipal = explicitNumber(options.principal, NaN)
  var method = options.method || 'equalInstallment'

  if (!Number.isFinite(rawPrincipal) || rawPrincipal <= 0) return invalidCalculation('invalidPrincipal')
  if (!validMonthsInput(options.months)) return invalidCalculation('invalidMonths')
  if (method !== 'equalInstallment' && method !== 'equalPrincipal') {
    return invalidCalculation('unsupportedMethod')
  }

  var months = Math.round(explicitNumber(options.months, NaN))
  var principalCents = toCents(rawPrincipal)
  if (principalCents <= 0) return invalidCalculation('invalidPrincipal')
  var pathResult = normalizeRatePath(options, months)
  if (!pathResult.valid) return invalidCalculation(pathResult.error)

  var path = pathResult.path
  var principal = moneyFromCents(principalCents)
  var balanceCents = principalCents
  var schedule = []
  var paymentChanges = []
  var paymentCents = 0
  var repaidPrincipalCents = 0
  var hasForcedMinimumPrincipal = false

  for (var month = 1; month <= months; month += 1) {
    var rate = ratePathAtMonth(path, month)
    var monthlyRate = monthlyRateFromAnnual(rate.annualRate)
    var interestCents = interestCentsOf(balanceCents * monthlyRate)
    var principalPartCents
    var rowPaymentCents

    if (method === 'equalPrincipal') {
      var cumulativePrincipalCents = month === months
        ? principalCents
        : Math.round(principalCents * month / months)
      principalPartCents = cumulativePrincipalCents - repaidPrincipalCents
      rowPaymentCents = principalPartCents + interestCents
      repaidPrincipalCents = cumulativePrincipalCents
    } else {
      if (month === 1 ||
        (isRateChange(path, month) && ratePathAtMonth(path, month - 1).annualRate !== rate.annualRate)) {
        var remainingMonths = months - month + 1
        var theoreticalPayment = isZeroRate(monthlyRate)
          ? fromCents(balanceCents / remainingMonths)
          : moneyFromCents(balanceCents) * monthlyRate / annuityDiscount(monthlyRate, remainingMonths)
        paymentCents = toCents(theoreticalPayment)
      }

      if (month === months) {
        principalPartCents = balanceCents
        rowPaymentCents = principalPartCents + interestCents
      } else {
        principalPartCents = paymentCents - interestCents
        if (principalPartCents <= 0) {
          hasForcedMinimumPrincipal = true
          principalPartCents = Math.min(balanceCents, 1)
        }
        principalPartCents = Math.min(balanceCents, principalPartCents)
        rowPaymentCents = principalPartCents + interestCents
      }
    }

    balanceCents = Math.max(0, balanceCents - principalPartCents)
    schedule.push(scheduleRow(month, rowPaymentCents, principalPartCents, interestCents, balanceCents))
    if (isRateChange(path, month)) {
      paymentChanges.push({
        effectiveMonth: month,
        annualRate: rate.annualRate,
        monthlyPayment: moneyFromCents(rowPaymentCents)
      })
    }
  }

  var result = baseResult(principal, path[0].annualRate, months, method, schedule)
  result.valid = true
  result.error = ''
  result.ratePath = path
  // annualRate 保持首段利率，额外字段明确这是按月重定价的手工情景，不是实时 LPR 报价。
  result.initialAnnualRate = path[0].annualRate
  result.finalAnnualRate = path[path.length - 1].annualRate
  result.ratePathType = pathResult.ratePathType
  result.isRateScenario = true
  result.repricingUnit = 'month'
  result.paymentChanges = paymentChanges
  result.hasForcedMinimumPrincipal = hasForcedMinimumPrincipal
  return result
}

function parseYmdDate(value) {
  if (!hasExplicitValue(value)) return null
  var match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  var year = Number(match[1])
  var month = Number(match[2])
  var day = Number(match[3])
  var utc = Date.UTC(year, month - 1, day)
  var date = new Date(utc)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { year: year, month: month, day: day, utc: utc }
}

function isLastDayOfFebruary(date) {
  return date.month === 2 && date.day === new Date(Date.UTC(date.year, 2, 0)).getUTCDate()
}

function thirty360Days(start, end) {
  // 采用常见的 30/360 US（NASD）约定；合同若写明其他 30/360 变体，应以合同为准。
  var startIsFebruaryEnd = isLastDayOfFebruary(start)
  var endIsFebruaryEnd = isLastDayOfFebruary(end)
  var startDay = start.day === 31 || startIsFebruaryEnd ? 30 : start.day
  var endDay = end.day
  if (endIsFebruaryEnd && startIsFebruaryEnd) endDay = 30
  if (endDay === 31 && startDay === 30) endDay = 30
  return (end.year - start.year) * 360 + (end.month - start.month) * 30 + endDay - startDay
}

function dailyInterestCents(balanceCents, annualRate, days, denominator) {
  return interestCentsOf(balanceCents * annualRate * days / (100 * denominator))
}

function dailyInterest(principal, annualRate, days, denominator) {
  if (denominator !== 360 && denominator !== 365) return NaN
  return fromCents(dailyInterestCents(toCents(principal), nonNegative(annualRate), nonNegative(days), denominator))
}

function accrualInfo(balanceCents, annualRate, options) {
  var settlementInterest = explicitNumber(options.settlementInterest, NaN)
  if (Number.isFinite(settlementInterest)) {
    if (settlementInterest < 0) return { valid: false, error: 'invalidSettlementInterest' }
    return {
      valid: true,
      precisionMode: 'statement',
      dayCount: '',
      dayCountConvention: '',
      days: 0,
      interestCents: toCents(settlementInterest)
    }
  }
  if (hasExplicitValue(options.settlementInterest)) return { valid: false, error: 'invalidSettlementInterest' }

  var start = parseYmdDate(options.lastSettledDate)
  var end = parseYmdDate(options.prepayDate)
  var dayCount = options.dayCount || 'ACT_365F'
  if (!start || !end) return { valid: false, error: 'missingAccrualDate' }
  if (end.utc < start.utc) return { valid: false, error: 'invalidAccrualDate' }
  if (dayCount !== 'ACT_365F' && dayCount !== 'ACT_360' && dayCount !== '30_360') {
    return { valid: false, error: 'invalidDayCount' }
  }

  var days = dayCount === '30_360'
    ? thirty360Days(start, end)
    : Math.round((end.utc - start.utc) / 86400000)
  // 超过约两个月说明计息区间跨了多个还款周期（逾期/跳期或日期选错），不能按单期结息估算。
  // 上限取 62 天，给宽限期、节假日顺延留余量；如需精确到下一还款日，再按合同还款日判断。
  if (days > MAX_ACCRUAL_DAYS) return { valid: false, error: 'accrualPeriodTooLong' }
  var denominator = dayCount === 'ACT_360' || dayCount === '30_360' ? 360 : 365
  return {
    valid: true,
    precisionMode: 'dailyEstimate',
    dayCount: dayCount,
    dayCountConvention: dayCount === '30_360' ? '30_360_US' : dayCount,
    days: days,
    interestCents: dailyInterestCents(balanceCents, annualRate, days, denominator)
  }
}

function penaltyCentsForPrepayment(balanceCents, prepayCents, options) {
  var type = options.penaltyType || (options.penalty && options.penalty.type) || 'fixed'
  var value = hasExplicitValue(options.penaltyValue)
    ? explicitNumber(options.penaltyValue, NaN)
    : (options.penalty && hasExplicitValue(options.penalty.value)
      ? explicitNumber(options.penalty.value, NaN)
      : 0)
  if (!Number.isFinite(value) || value < 0) return { valid: false, error: 'invalidPenalty' }
  if (type === 'fixed') return { valid: true, cents: toCents(value) }
  if (type === 'percentOfPrepay') {
    return { valid: true, cents: interestCentsOf(prepayCents * value / 100) }
  }
  if (type === 'percentOfBalance') {
    return { valid: true, cents: interestCentsOf(balanceCents * value / 100) }
  }
  return { valid: false, error: 'invalidPenaltyType' }
}

// 本期剩余比例 = 1 − 已结应计利息 ÷（提前还款前余额 × 月利率），夹在 0..1；零利率时无需拆分。
function firstPeriodRemainingInterestCents(interestCents, accruedInterestCents, balanceCents, annualRate) {
  var scale = 0
  while (scale < 12 && shiftDecimal(annualRate, scale) % 1 !== 0) scale += 1
  var fullPeriodUnits = balanceCents * shiftDecimal(annualRate, scale)
  if (!(fullPeriodUnits > 0)) return interestCents
  var remainingUnits = Math.max(0, fullPeriodUnits - shiftDecimal(accruedInterestCents * 1200, scale))
  return interestCentsOf(interestCents * remainingUnits / fullPeriodUnits)
}

function scheduleIsPaidOff(schedule) {
  return schedule.length > 0 && toCents(schedule[schedule.length - 1].balance) === 0
}

function exactBaseSchedule(balance, annualRate, months, method, options) {
  var rate = monthlyRateFromAnnual(annualRate)
  var standard = method === 'equalPrincipal'
    ? calcEqualPrincipal(balance, annualRate, months)
    : calcEqualInstallment(balance, annualRate, months)
  // 按分标注的自定义月供/每期本金会留下几分尾差，与快速估算同一上限由末期吸收；超过上限才算月供不足。
  var tailLimit = prepaymentRoundingTailLimit(standard, months, true)
  if (method === 'equalPrincipal') {
    if (hasExplicitValue(options.principalPayment)) {
      var principalPayment = explicitNumber(options.principalPayment, NaN)
      if (!Number.isFinite(principalPayment) || principalPayment <= 0) return { valid: false, error: 'invalidPrincipalPayment' }
      var fixedPrincipal = calcFixedPrincipalSchedule(balance, rate, principalPayment, months, {
        forceFinalBalance: false
      })
      settleRoundingBalance(fixedPrincipal, tailLimit)
      if (!scheduleIsPaidOff(fixedPrincipal)) return { valid: false, error: 'paymentInsufficient' }
      if (fixedPrincipal.length !== months) return { valid: false, error: 'paymentTermMismatch' }
      return { valid: true, schedule: fixedPrincipal }
    }
    return { valid: true, schedule: standard.schedule }
  }

  if (hasExplicitValue(options.monthlyPayment)) {
    var payment = explicitNumber(options.monthlyPayment, NaN)
    if (!Number.isFinite(payment) || payment <= 0) return { valid: false, error: 'invalidMonthlyPayment' }
    var fixedPayment = calcFixedPaymentSchedule(balance, rate, payment, months, {
      forceFinalBalance: false
    })
    settleRoundingBalance(fixedPayment, tailLimit)
    if (!scheduleIsPaidOff(fixedPayment)) return { valid: false, error: 'paymentInsufficient' }
    if (fixedPayment.length !== months) return { valid: false, error: 'paymentTermMismatch' }
    return { valid: true, schedule: fixedPayment }
  }
  return { valid: true, schedule: standard.schedule }
}

// 账单结息 + 后续固定利率计划估算。首版只支持正常等额本息或等额本金。
function calcExactPrepayment(options) {
  options = options || {}
  var rawBalance = explicitNumber(options.remainingPrincipal, NaN)
  var rawMonths = hasExplicitValue(options.remainingMonths)
    ? explicitNumber(options.remainingMonths, NaN)
    : explicitNumber(options.months, NaN)
  var rawAnnualRate = explicitNumber(options.annualRate, NaN)
  var rawPrepay = hasExplicitValue(options.prepayPrincipal)
    ? explicitNumber(options.prepayPrincipal, NaN)
    : explicitNumber(options.prepayAmount, NaN)
  var rawBalloon = explicitNumber(options.balloonAmount, 0)
  var method = options.method || 'equalInstallment'
  var reduceMode = options.reduceMode || 'term'

  if (options.hasArrears || options.hasOverdue || options.hasSkippedPayment) {
    return invalidCalculation('unsupportedLoanState')
  }
  if (!Number.isFinite(rawBalloon) || rawBalloon < 0) return invalidCalculation('invalidBalloonAmount')
  if (options.method === 'balloon' || toCents(rawBalloon) > 0) {
    return invalidCalculation('unsupportedMethod')
  }
  if ((Array.isArray(options.ratePath) && options.ratePath.length) ||
    (Array.isArray(options.rateEvents) && options.rateEvents.length) ||
    (Array.isArray(options.lprPath) && options.lprPath.length) ||
    (Array.isArray(options.lprEvents) && options.lprEvents.length)) {
    return invalidCalculation('unsupportedRatePath')
  }
  if (method !== 'equalInstallment' && method !== 'equalPrincipal') {
    return invalidCalculation('unsupportedMethod')
  }
  if ((method === 'equalPrincipal' && hasExplicitValue(options.monthlyPayment)) ||
    (method === 'equalInstallment' && hasExplicitValue(options.principalPayment))) {
    return invalidCalculation('unsupportedCustomPayment')
  }
  if (reduceMode !== 'term' && reduceMode !== 'payment') return invalidCalculation('invalidReduceMode')
  if (!Number.isFinite(rawBalance) || rawBalance <= 0) return invalidCalculation('invalidRemainingPrincipal')
  if (!Number.isFinite(rawMonths) || Math.round(rawMonths) !== rawMonths || rawMonths < 1 || rawMonths > MAX_MONTHS) {
    return invalidCalculation('invalidRemainingMonths')
  }
  if (!Number.isFinite(rawAnnualRate) || rawAnnualRate < 0) return invalidCalculation('invalidAnnualRate')
  if (!Number.isFinite(rawPrepay) || rawPrepay <= 0) return invalidCalculation('invalidPrepayPrincipal')

  var balanceCents = toCents(rawBalance)
  var prepayCents = toCents(rawPrepay)
  if (balanceCents <= 0) return invalidCalculation('invalidRemainingPrincipal')
  if (prepayCents <= 0) return invalidCalculation('invalidPrepayPrincipal')
  if (prepayCents > balanceCents) return invalidCalculation('prepayExceedsBalance')

  var months = Math.round(rawMonths)
  var balance = moneyFromCents(balanceCents)
  var base = exactBaseSchedule(balance, rawAnnualRate, months, method, options)
  if (!base.valid) return invalidCalculation(base.error)

  var accrued = accrualInfo(balanceCents, rawAnnualRate, options)
  if (!accrued.valid) return invalidCalculation(accrued.error)
  var penalty = penaltyCentsForPrepayment(balanceCents, prepayCents, options)
  if (!penalty.valid) return invalidCalculation(penalty.error)

  var oldSchedule = base.schedule
  var oldRemainingMonths = oldSchedule.length
  // 应计利息已按全部余额结到提前还款日；新旧计划首期都只保留本期剩余部分，
  // 后续计划利息从提前还款日起比较，同一期不重复计息。
  var oldFirstInterestCents = toCents(oldSchedule[0].interest)
  var oldRemainingInterestCents = sumScheduleCents(oldSchedule, 'interest') - oldFirstInterestCents +
    firstPeriodRemainingInterestCents(oldFirstInterestCents, accrued.interestCents, balanceCents, rawAnnualRate)
  var afterPrepayCents = balanceCents - prepayCents
  var afterPrepayBalance = moneyFromCents(afterPrepayCents)
  var newSchedule = []

  if (afterPrepayCents > 0) {
    if (reduceMode === 'payment') {
      var newPlan = method === 'equalPrincipal'
        ? calcEqualPrincipal(afterPrepayBalance, rawAnnualRate, oldRemainingMonths)
        : calcEqualInstallment(afterPrepayBalance, rawAnnualRate, oldRemainingMonths)
      if (method === 'equalInstallment' && !reliableEqualInstallmentSchedule(newPlan)) {
        return invalidCalculation('unreliableSchedule')
      }
      newSchedule = newPlan.schedule
    } else if (method === 'equalPrincipal') {
      newSchedule = calcScheduledPrincipalSchedule(
        afterPrepayBalance,
        monthlyRateFromAnnual(rawAnnualRate),
        oldSchedule
      )
    } else {
      newSchedule = calcFixedPaymentSchedule(
        afterPrepayBalance,
        monthlyRateFromAnnual(rawAnnualRate),
        oldSchedule[0].payment,
        oldRemainingMonths,
        { forceFinalBalance: false }
      )
    }
    // 缩短期限沿用原计划首期月供/本金；原计划末期的分币补差同样由新计划末期吸收。
    settleRoundingBalance(newSchedule, prepaymentRoundingTailLimit({
      monthlyPayment: oldSchedule[0].payment,
      lastPayment: oldSchedule[oldSchedule.length - 1].payment
    }, oldRemainingMonths, true))
    if (!scheduleIsPaidOff(newSchedule)) return invalidCalculation('paymentInsufficient')
  }

  // 新月供按整期展示；明细首期只收提前还款日之后的剩余利息。
  var newMonthlyPayment = newSchedule[0] ? newSchedule[0].payment : 0
  if (newSchedule.length) {
    var newFirst = newSchedule[0]
    var newFirstInterestCents = firstPeriodRemainingInterestCents(
      toCents(newFirst.interest), accrued.interestCents, balanceCents, rawAnnualRate
    )
    newFirst.payment = moneyFromCents(toCents(newFirst.principal) + newFirstInterestCents)
    newFirst.interest = moneyFromCents(newFirstInterestCents)
  }
  var newRemainingInterestCents = sumScheduleCents(newSchedule, 'interest')
  var interestSavedCents = oldRemainingInterestCents - newRemainingInterestCents
  var settlementTotalCents = prepayCents + accrued.interestCents + penalty.cents

  return {
    valid: true,
    error: '',
    precisionMode: accrued.precisionMode,
    scope: accrued.precisionMode === 'statement'
      ? 'statementAccrualAndEstimatedFixedRateSchedule'
      : 'dailyAccrualEstimateAndEstimatedFixedRateSchedule',
    dayCount: accrued.dayCount,
    dayCountConvention: accrued.dayCountConvention,
    accrualDays: accrued.days,
    method: method,
    reduceMode: reduceMode,
    remainingPrincipal: moneyFromCents(balanceCents),
    remainingBalance: moneyFromCents(balanceCents),
    prepayPrincipal: moneyFromCents(prepayCents),
    afterPrepayPrincipal: afterPrepayBalance,
    afterPrepayBalance: afterPrepayBalance,
    accruedInterest: moneyFromCents(accrued.interestCents),
    penalty: moneyFromCents(penalty.cents),
    settlementTotal: moneyFromCents(settlementTotalCents),
    oldRemainingInterest: moneyFromCents(oldRemainingInterestCents),
    newRemainingInterest: moneyFromCents(newRemainingInterestCents),
    interestSaved: moneyFromCents(interestSavedCents),
    scheduledInterestSaved: moneyFromCents(interestSavedCents),
    futureInterestSaved: moneyFromCents(interestSavedCents),
    netFutureInterestSaved: moneyFromCents(interestSavedCents - penalty.cents),
    netSaved: moneyFromCents(interestSavedCents - penalty.cents),
    oldRemainingMonths: oldRemainingMonths,
    newRemainingMonths: newSchedule.length,
    oldMonthlyPayment: oldSchedule[0] ? oldSchedule[0].payment : 0,
    newMonthlyPayment: newMonthlyPayment,
    schedule: newSchedule
  }
}

module.exports = {
  toNumber: toNumber,
  round: round,
  formatMoney: formatMoney,
  formatPercent: formatPercent,
  normalizeMonths: normalizeMonths,
  calculateByMethod: calculateByMethod,
  calcEqualInstallment: calcEqualInstallment,
  isReliableEqualInstallmentSchedule: reliableEqualInstallmentSchedule,
  calcEqualPrincipal: calcEqualPrincipal,
  calcInterestOnly: calcInterestOnly,
  calcActualRate: calcActualRate,
  calcFlatMonthly: calcFlatMonthly,
  calcCompositeLoan: calcCompositeLoan,
  calcAffordableLoan: calcAffordableLoan,
  calcBalloonLoan: calcBalloonLoan,
  isReliableBalloonSchedule: reliableBalloonSchedule,
  calcPrepayment: calcPrepayment,
  calcComprehensiveFinancing: calcComprehensiveFinancing,
  calcCarLandedCost: calcCarLandedCost,
  calcRatePathSchedule: calcRatePathSchedule,
  calcExactPrepayment: calcExactPrepayment,
  dailyInterest: dailyInterest,
  inferMonthlyRateFromPayment: inferMonthlyRateFromPayment,
  solveMonthlyRateFromCashflows: solveMonthlyRateFromCashflows
}
