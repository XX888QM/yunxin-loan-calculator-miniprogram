var SCHEMA_VERSION = 1
var MAX_ITEMS = 30
var DEFAULT_STORAGE_KEY = 'yunxin-loan-history-v1'

var TOOL_LABELS = {
  payment: '算月供',
  combo: '组合贷',
  budget: '能贷多少',
  actual: '折算利率',
  flat: '平息换算',
  balloon: '尾款贷',
  prepay: '提前还款',
  carCost: '车贷落地成本',
  lpr: 'LPR 情景',
  quote: '报价体检'
}

var MONEY_FIELDS = {
  principal: true,
  carPrice: true,
  downPayment: true,
  commercialPrincipal: true,
  fundPrincipal: true,
  monthlyBudget: true,
  monthlyPayment: true,
  totalInterest: true,
  balloonAmount: true,
  upfrontFee: true,
  prepayAmount: true,
  penaltyAmount: true,
  currentBalance: true,
  vehiclePrice: true,
  purchaseTax: true,
  insurance: true,
  registrationFee: true,
  serviceFee: true,
  gpsFee: true,
  discountAmount: true,
  loanAmount: true,
  periodicFee: true,
  cashVehiclePrice: true,
  installmentVehiclePrice: true,
  discount: true,
  requiredOptions: true,
  purposeFunding: true,
  totalRepayment: true,
  remainingPrincipal: true,
  prepayPrincipal: true,
  settlementInterest: true,
  penaltyValue: true
}

var RATE_FIELDS = {
  annualRate: true,
  commercialRate: true,
  fundRate: true,
  monthlyFlatRate: true,
  claimedMonthlyRate: true,
  claimedRate: true,
  annualEffectiveRate: true,
  initialLpr: true,
  scenarioLpr: true,
  penaltyPercent: true,
  downRatio: true,
  balloonRatio: true
}

var INTEGER_FIELDS = {
  months: { min: 1, max: 600 },
  years: { min: 1, max: 50 },
  paidMonths: { min: 0, max: 600 },
  remainingMonths: { min: 1, max: 600 },
  repriceMonth: { min: 1, max: 600 }
}

var SIGNED_NUMBER_FIELDS = {
  spreadBps: { min: -10000, max: 10000 }
}

var ENUM_FIELDS = {
  unit: ['yuan', 'wan'],
  rateMode: ['annual', 'monthly'],
  method: ['equalInstallment', 'equalPrincipal', 'interestOnly'],
  inputMode: ['loan', 'price', 'payment', 'interest'],
  paymentStructure: ['equalPayment', 'balloon', 'interestOnly'],
  reduceMode: ['term', 'payment'],
  penaltyMode: ['percent', 'amount'],
  purpose: ['car', 'home'],
  structure: ['equalPayment', 'equalPrincipal', 'balloon', 'interestOnly'],
  feeStatus: ['unknown', 'none', 'known'],
  claimedRateMode: ['annual', 'monthly'],
  prepayKnown: ['yes', 'no'],
  upfrontFeePayment: ['cash', 'deducted'],
  mode: ['quick', 'exact'],
  settlementMode: ['statement', 'daily'],
  dayCount: ['ACT_365F', 'ACT_360', '30_360'],
  penaltyType: ['fixed', 'percentOfPrepay', 'percentOfBalance']
}

var RESULT_AMOUNT_FIELDS = {
  principal: { min: 0 },
  loanAmount: { min: 0 },
  monthlyPayment: { min: 0 },
  firstPayment: { min: 0 },
  lastPayment: { min: 0 },
  totalInterest: { min: 0 },
  totalPayment: { min: 0 },
  totalFinancingCost: { min: 0, max: Number.MAX_SAFE_INTEGER / 100 },
  remainingBalance: { min: 0 },
  afterPrepayBalance: { min: 0 },
  interestSaved: { min: 0 },
  penalty: { min: 0 },
  netSaved: { min: -1000000000000 },
  landingCost: { min: 0 },
  downPayment: { min: 0 }
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeStorageKey(value) {
  var key = value === undefined || value === null ? '' : String(value)
  return /^[A-Za-z0-9_.-]{1,80}$/.test(key) ? key : DEFAULT_STORAGE_KEY
}

function resolveStorage(storage) {
  if (storage && typeof storage.getStorageSync === 'function') return storage
  if (typeof wx !== 'undefined' && wx && typeof wx.getStorageSync === 'function') return wx
  return null
}

function isFiniteNumber(value) {
  return typeof value === 'number' && isFinite(value)
}

function toFiniteNumber(value) {
  if (isFiniteNumber(value)) return value
  if (typeof value !== 'string') return null
  var text = value.trim()
  if (/^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text)) text = text.replace(/,/g, '')
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null
  var number = Number(text)
  return isFiniteNumber(number) ? number : null
}

function numberText(value, min, max, digits) {
  var number = toFiniteNumber(value)
  if (number === null || number < min || number > max) return ''
  var plain = /^-?[0-9]+(?:\.([0-9]+))?$/.exec(String(number))
  if (plain && (plain[1] || '').length <= digits) return plain[0]
  var scale = Math.pow(10, digits)
  var rounded = Math.round((number + 1e-12) * scale) / scale
  var text = rounded.toFixed(digits).replace(/\.?0+$/, '')
  return text === '-0' ? '0' : text
}

function claimedRateText(value) {
  if (typeof value === 'string' && value.indexOf(',') >= 0) return ''
  var number = toFiniteNumber(value)
  if (number === null || number < 0 || number > 10000) return ''
  var parts = String(number).split('e-')
  if (parts.length === 1) return parts[0]
  return '0.' + '0'.repeat(Number(parts[1]) - 1) + parts[0].replace('.', '')
}

function hasSensitivePattern(text) {
  return /1[3-9][0-9]{9}(?![0-9]*\.[0-9]{2} ?[元倍])/.test(text) ||
    /[0-9]{17}[0-9Xx]/.test(text) ||
    // 15 位身份证：前后不能紧挨数字或小数点，避免把金额、利率的小数位当成证件号。
    /(^|[^0-9.])[1-9][0-9]{14}(?![0-9.Xx])/.test(text) ||
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text) ||
    /(姓名|身份证|手机号|联系电话|住址|地址|邮箱)(\s*[:：=＝]|\s+\S)/.test(text)
}

// 自由文本先去掉数字之间的空格和连字符再匹配（138 0013 8000、138-0013-8000、110105 19491231 002X）。
function hasSensitiveText(value) {
  var text = String(value || '').replace(/[０-９＠]/g, function (wide) {
    return String.fromCharCode(wide.charCodeAt(0) - 0xFEE0)
  })
  var joined = text.replace(/([0-9])[\s-]+(?=[0-9])/g, '$1')
  return hasSensitivePattern(text) || hasSensitivePattern(text.replace(/([0-9])[\s-]+(?=[0-9]+(?![0-9]*\.[0-9]{2} ?[元倍]))/g, '$1')) ||
    (joined !== text && (/1[3-9][0-9]{9}/.test(joined) || hasSensitivePattern(joined))) ||
    hasSensitivePattern(text.replace(/([0-9])[\s-]+(?=[0-9]+(?![0-9]*\.[0-9]))/g, '$1'))
}

function safeText(value, maxLength) {
  if (value === null || value === undefined) return ''
  var text = String(value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (hasSensitiveText(text)) return ''
  return text.slice(0, maxLength)
}

function safeId(value) {
  var id = typeof value === 'string' || isFiniteNumber(value) ? String(value) : ''
  // id 由程序生成，连字符是分段符，不做去分隔符拼接，避免旧记录 id 被误判后整份历史变成不兼容。
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || hasSensitivePattern(id)) return ''
  if (id === '__proto__' || id === 'constructor' || id === 'prototype') return ''
  return id
}

function createId(createdAt) {
  return 'h' + createdAt.toString(36) + '-' + Math.floor(Math.random() * 0xFFFFFF).toString(36)
}

function normalizeCreatedAt(value, useCurrentTime) {
  var timestamp = null
  if (isFiniteNumber(value)) {
    timestamp = value
  } else if (typeof value === 'string' && value.trim() !== '') {
    var parsed = Date.parse(value)
    if (isFiniteNumber(parsed)) timestamp = parsed
  }
  if (timestamp === null && useCurrentTime) timestamp = Date.now()
  if (!isFiniteNumber(timestamp)) return 0
  timestamp = Math.round(timestamp)
  return timestamp >= 946684800000 && timestamp <= 4102444800000 ? timestamp : 0
}

function includes(list, value) {
  return list.indexOf(value) >= 0
}

function sanitizeForm(input) {
  var form = {}
  if (!isPlainObject(input)) return form
  var key

  for (key in MONEY_FIELDS) {
    if (hasOwn(MONEY_FIELDS, key) && hasOwn(input, key)) {
      var money = numberText(input[key], 0, 1000000000000, 8)
      if (money !== '') form[key] = money
    }
  }

  for (key in RATE_FIELDS) {
    if (hasOwn(RATE_FIELDS, key) && hasOwn(input, key)) {
      var rate = key === 'claimedRate' ? claimedRateText(input[key]) : numberText(input[key], 0, 10000, 8)
      if (rate !== '') form[key] = rate
    }
  }

  for (key in INTEGER_FIELDS) {
    if (hasOwn(INTEGER_FIELDS, key) && hasOwn(input, key)) {
      var rule = INTEGER_FIELDS[key]
      var integer = toFiniteNumber(input[key])
      if (integer !== null && Math.floor(integer) === integer && integer >= rule.min && integer <= rule.max) {
        form[key] = String(integer)
      }
    }
  }

  for (key in SIGNED_NUMBER_FIELDS) {
    if (hasOwn(SIGNED_NUMBER_FIELDS, key) && hasOwn(input, key)) {
      var signedRule = SIGNED_NUMBER_FIELDS[key]
      var signed = numberText(input[key], signedRule.min, signedRule.max, 8)
      if (signed !== '') form[key] = signed
    }
  }

  for (key in ENUM_FIELDS) {
    if (hasOwn(ENUM_FIELDS, key) && hasOwn(input, key)) {
      var value = input[key]
      if (includes(ENUM_FIELDS[key], value)) form[key] = value
    }
  }

  return form
}

function sanitizeAmounts(input) {
  var amounts = {}
  if (!isPlainObject(input)) return amounts

  for (var key in RESULT_AMOUNT_FIELDS) {
    if (!hasOwn(RESULT_AMOUNT_FIELDS, key) || !hasOwn(input, key)) continue
    var rule = RESULT_AMOUNT_FIELDS[key]
    var text = numberText(input[key], rule.min, rule.max || 1000000000000, 2)
    if (text !== '') amounts[key] = Number(text)
  }

  return amounts
}

function supportedVersion(value) {
  return value === SCHEMA_VERSION || value === String(SCHEMA_VERSION)
}

function storedFieldsValid(source, fields) {
  return source === undefined || (isPlainObject(source) && Object.keys(source).every(function (key) {
    return source[key] === '' || hasOwn(fields, key)
  }))
}

function sanitizeEntry(input, forSave) {
  if (!isPlainObject(input)) return null
  if (!forSave && !supportedVersion(input.schemaVersion)) return null
  if (input.title !== undefined && typeof input.title !== 'string') return null
  if (input.summary !== undefined && typeof input.summary !== 'string') return null

  var loanType = input.loanType === 'car' || input.loanType === 'home' ? input.loanType : ''
  var tool = typeof input.tool === 'string' && hasOwn(TOOL_LABELS, input.tool) ? input.tool : ''
  if (!loanType || !tool) return null

  var createdAt = normalizeCreatedAt(input.createdAt, forSave)
  if (!createdAt) return null

  var id = safeId(input.id)
  if (!id && !forSave) return null
  if (!id) id = createId(createdAt)

  var title = safeText(input.title, 60) || TOOL_LABELS[tool]
  var summary = safeText(input.summary, 240)
  var source = hasOwn(input, 'form') ? input.form : input.fields
  var form = sanitizeForm(source)
  var amounts = sanitizeAmounts(input.amounts)
  if (tool === 'quote' && source && hasOwn(source, 'structure') && !form.structure) return null
  if (!forSave && tool === 'quote') {
    if (!storedFieldsValid(source, form) || !storedFieldsValid(input.amounts, amounts)) return null
    if (form.monthlyPayment && (!form.structure || !form.feeStatus)) return null
    if (form.claimedRate && !form.claimedRateMode) return null
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    id: id,
    createdAt: createdAt,
    loanType: loanType,
    tool: tool,
    title: title,
    summary: summary,
    form: form,
    amounts: amounts
  }
}

function readStoredItems(storage, key) {
  if (!storage) return { items: [], error: 'storageUnavailable' }
  var raw
  try {
    raw = storage.getStorageSync(key)
  } catch (error) {
    return { items: [], error: 'readFailed' }
  }
  if (raw === undefined || raw === null || raw === '') return { items: [], error: '' }

  var value = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch (error) {
      return { items: [], error: 'invalidData' }
    }
  }
  if (!isPlainObject(value) || !supportedVersion(value.schemaVersion) || !Array.isArray(value.items)) {
    return { items: [], error: 'incompatibleData' }
  }
  return { items: value.items, error: '' }
}

function sanitizeStoredItems(items) {
  var result = []
  var seen = {}

  for (var i = 0; i < items.length && result.length < MAX_ITEMS; i += 1) {
    var item = sanitizeEntry(items[i], false)
    if (item && !hasOwn(seen, item.id)) {
      seen[item.id] = true
      result.push(item)
    }
  }
  return result
}

function load(storage, key) {
  return inspect(storage, key).items
}

function inspect(storage, key) {
  var api = resolveStorage(storage)
  var stored = readStoredItems(api, normalizeStorageKey(key))
  if (stored.error) return { ok: false, items: [], error: stored.error }
  var items = sanitizeStoredItems(stored.items)
  if (items.length !== stored.items.length) return { ok: false, items: items, error: 'incompatibleItem' }
  return { ok: true, items: items, error: '' }
}

function write(storage, key, items) {
  if (!storage || typeof storage.setStorageSync !== 'function') return false
  try {
    storage.setStorageSync(key, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      items: items
    }))
    return true
  } catch (error) {
    return false
  }
}

function saveResult(entry, storage, key, options) {
  var api = resolveStorage(storage)
  var item = sanitizeEntry(entry, true)
  if (!api) return { ok: false, items: [], error: 'storageUnavailable' }
  var storageKey = normalizeStorageKey(key)
  var stored = inspect(api, storageKey)
  if (!stored.ok) return stored
  var items = stored.items
  if (!item || !sanitizeEntry(item, false)) return { ok: false, items: items, error: 'invalidEntry' }
  if (options && items.length === MAX_ITEMS && options.confirmedOldestId !== items[MAX_ITEMS - 1].id &&
    !items.some(function (row) { return row.id === item.id })) {
    return { ok: false, items: items, error: 'confirmationRequired' }
  }

  var next = [item]
  for (var i = 0; i < items.length && next.length < MAX_ITEMS; i += 1) {
    if (items[i].id !== item.id) next.push(items[i])
  }
  if (!write(api, storageKey, next)) return { ok: false, items: items, error: 'writeFailed' }
  return { ok: true, items: next, error: '' }
}

function save(entry, storage, key) {
  return saveResult(entry, storage, key).items
}

function removeResult(id, storage, key) {
  var api = resolveStorage(storage)
  var safe = safeId(id)
  if (!api) return { ok: false, items: [], error: 'storageUnavailable' }
  var storageKey = normalizeStorageKey(key)
  var stored = inspect(api, storageKey)
  if (!stored.ok) return stored
  var items = stored.items
  if (!safe) return { ok: false, items: items, error: 'invalidId' }
  var next = items.filter(function (item) { return item.id !== safe })
  if (next.length === items.length) return { ok: false, items: items, error: 'notFound' }
  if (!write(api, storageKey, next)) return { ok: false, items: items, error: 'writeFailed' }
  return { ok: true, items: next, error: '' }
}

function remove(id, storage, key) {
  return removeResult(id, storage, key).items
}

function clear(storage, key) {
  return clearResult(storage, key).items
}

function clearResult(storage, key) {
  var api = resolveStorage(storage)
  var storageKey = normalizeStorageKey(key)
  var before = inspect(api, storageKey)
  if (!api || before.error === 'storageUnavailable' || before.error === 'readFailed') {
    return { ok: false, items: before.items, error: before.error || 'storageUnavailable' }
  }
  try {
    if (typeof api.removeStorageSync === 'function') {
      api.removeStorageSync(storageKey)
    } else if (!write(api, storageKey, [])) {
      return { ok: false, items: load(api, storageKey), error: 'writeFailed' }
    }
  } catch (error) {
    return { ok: false, items: load(api, storageKey), error: 'writeFailed' }
  }
  var after = readStoredItems(api, storageKey)
  if (after.error || after.items.length) {
    return { ok: false, items: after.error ? [] : sanitizeStoredItems(after.items), error: after.error || 'writeFailed' }
  }
  return { ok: true, items: [], error: '' }
}

module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  MAX_ITEMS: MAX_ITEMS,
  DEFAULT_STORAGE_KEY: DEFAULT_STORAGE_KEY,
  load: load,
  inspect: inspect,
  save: save,
  saveResult: saveResult,
  remove: remove,
  removeResult: removeResult,
  clear: clear,
  clearResult: clearResult,
  sanitizeEntry: function (entry) { return sanitizeEntry(entry, true) }
}
