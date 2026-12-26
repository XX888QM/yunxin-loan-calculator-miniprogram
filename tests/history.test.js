const assert = require('assert')
const history = require('../utils/history')

function createMemoryStorage() {
  const data = {}
  return {
    data,
    getStorageSync(key) {
      return data[key]
    },
    setStorageSync(key, value) {
      data[key] = value
    },
    removeStorageSync(key) {
      delete data[key]
    }
  }
}

function entry(id, createdAt) {
  return {
    id,
    createdAt,
    loanType: 'car',
    tool: 'payment',
    title: '车贷月供方案',
    summary: '月供 6750 元，总利息 43000 元',
    form: {
      principal: '200000',
      months: '36',
      annualRate: '13.14',
      rateMode: 'annual',
      method: 'equalInstallment',
      unit: 'yuan',
      name: '张三',
      phone: '13800138000'
    },
    amounts: {
      principal: '200000',
      monthlyPayment: '6750',
      totalInterest: '43000',
      unknown: '999'
    }
  }
}

const storage = createMemoryStorage()
const key = history.DEFAULT_STORAGE_KEY

// 0 条：空存储和无 wx 环境都应安全返回空数组。
assert.deepStrictEqual(history.load(storage), [])
assert.deepStrictEqual(history.load(null), [])
assert.deepStrictEqual(history.save(entry('none', '2026-08-07T00:00:00.000Z'), null), [])

// 1 条：金额、日期和字段被规范化；个人身份字段不会进入存储。
const one = history.save(entry('one', '2026-08-07T00:00:00.000Z'), storage)
assert.strictEqual(one.length, 1)
assert.strictEqual(one[0].schemaVersion, history.SCHEMA_VERSION)
assert.strictEqual(one[0].createdAt, Date.parse('2026-08-07T00:00:00.000Z'))
assert.strictEqual(one[0].form.principal, '200000')
assert.strictEqual(one[0].form.months, '36')
assert.strictEqual(one[0].amounts.monthlyPayment, 6750)
assert.ok(!Object.prototype.hasOwnProperty.call(one[0].form, 'name'))
assert.ok(!Object.prototype.hasOwnProperty.call(one[0].form, 'phone'))
assert.ok(!Object.prototype.hasOwnProperty.call(one[0].amounts, 'unknown'))
assert.ok(!storage.data[key].includes('张三'))
assert.ok(!storage.data[key].includes('13800138000'))

const privateSummary = history.sanitizeEntry({
  id: 'private-summary',
  createdAt: '2026-08-07T00:00:00.000Z',
  loanType: 'home',
  tool: 'prepay',
  summary: '联系电话：13800138000',
  form: { principal: '1000000', months: '360' }
})
assert.strictEqual(privateSummary.summary, '')

const identityLikeId = history.sanitizeEntry({
  id: '11010519491231002X',
  createdAt: '2026-08-07T00:00:00.000Z',
  loanType: 'car',
  tool: 'payment'
})
assert.notStrictEqual(identityLikeId.id, '11010519491231002X')

const internalKeyId = history.sanitizeEntry({
  id: '__proto__',
  createdAt: '2026-08-07T00:00:00.000Z',
  loanType: 'car',
  tool: 'payment'
})
assert.notStrictEqual(internalKeyId.id, '__proto__')

const unknownFeeEntry = history.sanitizeEntry({
  id: 'unknown-fees',
  createdAt: '2026-08-07T00:00:00.000Z',
  loanType: 'car',
  tool: 'quote',
  form: { feeStatus: 'unknown' }
})
assert.strictEqual(unknownFeeEntry.form.feeStatus, 'unknown')

const inheritedNameStorage = createMemoryStorage()
history.save(entry('toString', '2026-08-07T00:00:00.000Z'), inheritedNameStorage)
assert.strictEqual(history.load(inheritedNameStorage)[0].id, 'toString')

// 坏 JSON、错误 schema、坏日期和坏记录不抛错；同一批中的有效记录仍可读。
storage.setStorageSync(key, 'not json')
assert.deepStrictEqual(history.load(storage), [])
assert.strictEqual(history.inspect(storage).error, 'invalidData')
assert.strictEqual(history.clearResult(storage).ok, true)
assert.strictEqual(storage.getStorageSync(key), undefined)
storage.setStorageSync(key, JSON.stringify({
  schemaVersion: history.SCHEMA_VERSION,
  items: [
    Object.assign({ schemaVersion: history.SCHEMA_VERSION }, entry('valid', '2026-08-07T00:00:00.000Z')),
    { schemaVersion: history.SCHEMA_VERSION, id: 'bad-date', createdAt: 'bad', loanType: 'car', tool: 'payment' },
    { schemaVersion: history.SCHEMA_VERSION, id: 'bad-tool', createdAt: '2026-08-07T00:00:00.000Z', loanType: 'car', tool: 'unknown' },
    { schemaVersion: 999, id: 'wrong-version', createdAt: '2026-08-07T00:00:00.000Z', loanType: 'car', tool: 'payment' }
  ]
}))
const repaired = history.load(storage)
assert.strictEqual(repaired.length, 1)
assert.strictEqual(repaired[0].id, 'valid')

// 读取失败、损坏或版本不兼容时，保存新报告不能覆盖原始字节；用户应得到明确失败结果。
const protectedStorage = createMemoryStorage()
history.save(entry('safe-old', '2026-08-07T00:00:00.000Z'), protectedStorage)
const validStoredRaw = protectedStorage.data[key]
protectedStorage.data[key] = 'not json'
const corruptedSave = history.saveResult(entry('blocked-corrupt', '2026-08-07T00:01:00.000Z'), protectedStorage)
assert.strictEqual(corruptedSave.ok, false)
assert.strictEqual(corruptedSave.error, 'invalidData')
assert.strictEqual(protectedStorage.data[key], 'not json')

protectedStorage.data[key] = JSON.stringify({ schemaVersion: 999, items: [] })
const incompatibleSave = history.saveResult(entry('blocked-schema', '2026-08-07T00:02:00.000Z'), protectedStorage)
assert.strictEqual(incompatibleSave.ok, false)
assert.strictEqual(incompatibleSave.error, 'incompatibleData')
assert.strictEqual(protectedStorage.data[key], JSON.stringify({ schemaVersion: 999, items: [] }))

protectedStorage.data[key] = JSON.stringify({
  schemaVersion: history.SCHEMA_VERSION,
  items: [Object.assign({ schemaVersion: 999 }, entry('future-row', '2026-08-07T00:00:00.000Z'))]
})
const incompatibleItemSave = history.saveResult(entry('blocked-row', '2026-08-07T00:03:00.000Z'), protectedStorage)
assert.strictEqual(incompatibleItemSave.ok, false)
assert.strictEqual(incompatibleItemSave.error, 'incompatibleItem')
assert.ok(protectedStorage.data[key].includes('future-row'))
const incompatibleItemRemove = history.removeResult('future-row', protectedStorage)
assert.strictEqual(incompatibleItemRemove.ok, false)
assert.strictEqual(incompatibleItemRemove.error, 'incompatibleItem')
assert.ok(protectedStorage.data[key].includes('future-row'))

protectedStorage.data[key] = validStoredRaw
protectedStorage.getStorageSync = function () { throw new Error('read failed') }
const readFailureSave = history.saveResult(entry('blocked-read', '2026-08-07T00:04:00.000Z'), protectedStorage)
assert.strictEqual(readFailureSave.ok, false)
assert.strictEqual(readFailureSave.error, 'readFailed')
assert.strictEqual(protectedStorage.data[key], validStoredRaw)
assert.strictEqual(history.inspect(protectedStorage).error, 'readFailed')
assert.strictEqual(history.clearResult(protectedStorage).ok, false)
assert.strictEqual(history.clearResult(protectedStorage).error, 'readFailed')

// 35 条：只留最新 30 条，重复 id 覆盖旧条目。
history.clear(storage)
const start = Date.UTC(2026, 0, 1)
for (let i = 0; i < 35; i += 1) {
  history.save(entry('row-' + i, start + i * 1000), storage)
}
const capped = history.load(storage)
assert.strictEqual(capped.length, history.MAX_ITEMS)
assert.strictEqual(capped[0].id, 'row-34')
assert.strictEqual(capped[capped.length - 1].id, 'row-5')

const guardedStorage = createMemoryStorage()
guardedStorage.data[key] = storage.data[key]
const newItem = entry('guarded', start + 35000)
const guardedWrite = (item, confirmedOldestId) => history.saveResult(item, guardedStorage, key, { confirmedOldestId })
assert.strictEqual(guardedWrite(newItem, '').error, 'confirmationRequired')
assert.strictEqual(guardedStorage.data[key], storage.data[key])
assert.ok(guardedWrite(entry('row-5', start + 35001), '').ok)
const reordered = guardedStorage.data[key]
assert.strictEqual(guardedWrite(newItem, 'row-5').error, 'confirmationRequired')
assert.strictEqual(guardedStorage.data[key], reordered)
assert.ok(guardedWrite(newItem, 'row-6').ok)
const guardedIds = history.load(guardedStorage).map((row) => row.id)
assert.strictEqual(guardedIds.length, history.MAX_ITEMS)
assert.deepStrictEqual(guardedIds.slice(0, 2), ['guarded', 'row-5'])
assert.ok(!guardedIds.includes('row-6'))

const replacement = entry('row-20', start + 999999)
replacement.summary = '更新后的结论'
const afterReplacement = history.save(replacement, storage)
assert.strictEqual(afterReplacement.filter((item) => item.id === 'row-20').length, 1)
assert.strictEqual(afterReplacement[0].id, 'row-20')

const afterRemove = history.remove('row-20', storage)
assert.strictEqual(afterRemove.length, history.MAX_ITEMS - 1)
assert.ok(!afterRemove.some((item) => item.id === 'row-20'))
assert.deepStrictEqual(history.clear(storage), [])
assert.deepStrictEqual(history.load(storage), [])

// 写入、删除或清空失败时，API 必须返回真实仍保留的本机记录，不能假装操作成功。
const failingStorage = createMemoryStorage()
history.save(entry('durable', '2026-08-07T00:00:00.000Z'), failingStorage)
const durableItems = history.load(failingStorage)
failingStorage.setStorageSync = function () { throw new Error('storage full') }
assert.deepStrictEqual(history.save(entry('not-written', '2026-08-07T00:01:00.000Z'), failingStorage), durableItems)
assert.deepStrictEqual(history.remove('durable', failingStorage), durableItems)
failingStorage.removeStorageSync = function () { throw new Error('storage full') }
assert.deepStrictEqual(history.clear(failingStorage), durableItems)

// B4 #100 自由文本里带分隔符的手机号、15/18 位身份证、不带冒号的住址也不能落盘；金额、利率数字不能被误伤。
function textEntry(summary, title) {
  return history.sanitizeEntry({
    id: 'text-check',
    createdAt: '2026-08-07T00:00:00.000Z',
    loanType: 'car',
    tool: 'quote',
    title,
    summary,
    form: { principal: '200000', months: '36' }
  })
}
;[
  '客户 138 0013 8000',
  '电话 138-0013-8000',
  '电话 +86 138 0013 8000',
  '身份证 110105491231002',
  '证件 110105491231002 已核对',
  '证件 110105 19491231 002X',
  '证件 11010519491231002x',
  '住址 西安市雁塔区',
  '联系电话 029-8888 8888 手机13800138000',
  '姓名：张三',
  '手机号 请回电',
  '地址:西安市雁塔区',
  '邮箱 见名片',
  '身份证：见附件',
  '联系电话：见合同',
  '联系 zhangsan@example.com',
  '证件 110105200101010020',
  '证件 11010520010101002X',
  '证件 110105 20010101 0020',
  '客户13800138000。请回电',
  '客户 13800138000.',
  '客户13800138000，报价 6750.00 元',
  '客户 13800138000 6750.00 元',
  '客户 138 0013 8000 6750.00 元',
  '客户 138-0013-8000 报价 13800138000.00 元'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, '', text)
  assert.strictEqual(textEntry('', text).title, '报价体检', text)
})
;[
  '按已录入现金流，已录入成本合计 243000.00 元；按单利口径（月利率×12）反推约为宣传口径的 3.21 倍',
  '费用尚未核对；已录入成本合计 1000000000000.00 元，仅代表当前下限，暂不适合横向比较',
  '月供 6750 元，总利息 43000 元，36 期，复利年化 13.14%',
  '月利率 0.123456789012345%，单利年化 7473.221822231115%',
  '本金 999999999999.99 元，期数 600 期',
  '按已录入现金流，已录入成本合计 13800138000.00 元',
  '费用尚未核对；已录入成本合计 113800238000.00 元，仅代表当前下限，暂不适合横向比较',
  '本金 19912345678.90 元，36 期，每期还款 15012345678.12 元'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, text, text)
})
;[
  ['1234567890.12', '1234567890.12'],
  ['150000000.55', '150000000.55'],
  ['99999999.99', '99999999.99'],
  ['35537573.09', '35537573.09'],
  ['77718144.60', '77718144.6'],
  ['999999999999.99', '999999999999.99'],
  ['999999999999', '999999999999'],
  ['1000000000000', '1000000000000'],
  ['200000.50', '200000.5'],
  ['0.123456789', '0.12345679'],
  ['0.00000001', '0.00000001'],
  ['-0', '0']
].forEach((pair) => {
  const saved = history.sanitizeEntry({
    id: 'number-check',
    createdAt: '2026-08-07T00:00:00.000Z',
    loanType: 'home',
    tool: 'quote',
    form: { principal: pair[0], monthlyPayment: pair[0] }
  })
  assert.strictEqual(saved.form.principal, pair[1], pair[0])
  assert.strictEqual(saved.form.monthlyPayment, pair[1], pair[0])
})
// 程序生成的 id 不受新规则影响，旧记录照常可读。
const generatedIdStorage = createMemoryStorage()
generatedIdStorage.data[key] = JSON.stringify({
  schemaVersion: history.SCHEMA_VERSION,
  items: [{
    schemaVersion: history.SCHEMA_VERSION,
    id: 'q1380013-80001',
    createdAt: Date.parse('2026-08-07T00:00:00.000Z'),
    loanType: 'car',
    tool: 'quote',
    title: '买车报价体检',
    summary: '',
    form: { principal: '200000', months: '36' },
    amounts: { totalFinancingCost: 43000 }
  }]
})
assert.strictEqual(history.inspect(generatedIdStorage).error, '')
assert.strictEqual(history.load(generatedIdStorage).length, 1)
assert.strictEqual(history.load(generatedIdStorage)[0].id, 'q1380013-80001')
const generatedIdSave = history.saveResult(Object.assign(entry('q-next', '2026-08-07T00:05:00.000Z'), { tool: 'quote' }), generatedIdStorage)
assert.strictEqual(generatedIdSave.ok, true)
assert.deepStrictEqual(generatedIdSave.items.map((item) => item.id), ['q-next', 'q1380013-80001'])

const quoteStorage = createMemoryStorage()
const quoteEntry = {
  id: 'balloon', createdAt: start, loanType: 'car', tool: 'quote',
  form: { principal: '200000', months: '36', monthlyPayment: '6750', structure: 'balloon', balloonAmount: '60000', feeStatus: 'known', upfrontFee: '500', periodicFee: '0' },
  amounts: { totalFinancingCost: 103500 }
}
assert.ok(history.saveResult(quoteEntry, quoteStorage).ok)
const savedQuote = history.load(quoteStorage)[0]
function withClaimedRate(claimedRate) {
  return { ...quoteEntry, form: { ...quoteEntry.form, claimedRate, claimedRateMode: 'annual', annualRate: '3.123456789' } }
}
;[
  ['0.000000001', '0.000000001'], ['3.123456789', '3.123456789'], ['0', '0'], [0, '0'],
  [1.25e-9, '0.00000000125'], ['+0003.1' + '0'.repeat(1000), '3.1'],
  [Number.MIN_VALUE, '0.' + '0'.repeat(323) + '5']
].forEach(([value, expected]) => {
  const saved = history.saveResult(withClaimedRate(value), quoteStorage)
  assert.ok(saved.ok)
  assert.strictEqual(saved.items[0].form.claimedRate, expected)
  assert.strictEqual(history.load(quoteStorage)[0].form.claimedRate, expected)
  assert.strictEqual(saved.items[0].form.annualRate, '3.12345679')
})
;['-0.000000001', '10001', '0x10', '1e-9', '1,125', NaN, Infinity, { toString: 0 }, '姓名=张三'].forEach((value) => {
  assert.strictEqual(history.sanitizeEntry(withClaimedRate(value)).form.claimedRate, undefined)
})
;[{ monthlyPayment: '6750' }, { claimedRate: '3.1' }, { structure: 'invalid' }].forEach((form) => {
  const before = quoteStorage.data[key]
  assert.strictEqual(history.saveResult({ ...quoteEntry, form }, quoteStorage).error, 'invalidEntry')
  assert.strictEqual(quoteStorage.data[key], before)
  assert.ok(history.inspect(quoteStorage).ok)
})
const invalidValue = { toString: 0 }
;[
  { structure: 'invalid' }, { structure: undefined }, { structure: ['balloon'] }, { structure: invalidValue },
  { upfrontFee: 'NaN' }, { periodicFee: invalidValue }, { feeStatus: 'broken' }, { feeStatus: undefined }
].forEach((patch) => {
  const broken = { ...savedQuote, form: { ...savedQuote.form, ...patch } }
  const raw = JSON.stringify({ schemaVersion: history.SCHEMA_VERSION, items: [broken] })
  quoteStorage.data[key] = raw
  assert.strictEqual(history.inspect(quoteStorage).error, 'incompatibleItem')
  assert.deepStrictEqual(history.load(quoteStorage), [])
  assert.strictEqual(history.saveResult(newItem, quoteStorage).error, 'incompatibleItem')
  assert.strictEqual(history.removeResult(savedQuote.id, quoteStorage).error, 'incompatibleItem')
  assert.strictEqual(quoteStorage.data[key], raw)
  assert.ok(history.clearResult(quoteStorage).ok)
})
;[
  { schemaVersion: invalidValue, items: [] },
  { schemaVersion: history.SCHEMA_VERSION, items: [savedQuote, savedQuote] },
  ...['schemaVersion', 'id', 'title', 'summary', 'form', 'amounts'].map((field) => ({
    schemaVersion: history.SCHEMA_VERSION, items: [{ ...savedQuote, [field]: invalidValue }]
  }))
].forEach((badData) => {
  const raw = JSON.stringify(badData)
  quoteStorage.data[key] = raw
  assert.strictEqual(history.inspect(quoteStorage).ok, false)
  assert.strictEqual(history.saveResult(newItem, quoteStorage).ok, false)
  assert.strictEqual(quoteStorage.data[key], raw)
  assert.ok(history.clearResult(quoteStorage).ok)
})
const largeQuote = {
  ...quoteEntry,
  form: { principal: '1000000000000', months: '36', monthlyPayment: '60000000000', structure: 'equalPayment', feeStatus: 'none' },
  amounts: { totalFinancingCost: 1160000000000 }
}
assert.ok(history.saveResult(largeQuote, quoteStorage).ok)
assert.strictEqual(history.load(quoteStorage)[0].amounts.totalFinancingCost, 1160000000000)
assert.strictEqual(history.sanitizeEntry({ ...largeQuote, amounts: { totalFinancingCost: 1e14 } }).amounts.totalFinancingCost, undefined)

;[
  '电话13800138000.36期方案',
  '证件 110105 20010101 0020.50 元',
  '客户 138 0013 8000.00 元',
  '客户 138 0013 8000.5',
  '客户138-0013-8000.2026年',
  '+8613800138000.5',
  '证件 110105 20010101 0020.5'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, '', text)
  assert.strictEqual(textEntry('', text).title, '报价体检', text)
})
;[
  '成本合计 13800138000.00 元',
  '138001380000.00 元',
  '13800138000.00 倍',
  '每期还款 13912345678.90元'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, text, text)
  assert.strictEqual(textEntry('', text).title, text, text)
})
;[
  '姓名=张三',
  '住址＝西安市雁塔区',
  '邮箱=见名片',
  '手机１３８００１３８０００',
  '电话 １３８ ００１３ ８０００',
  '手机138００１３8000',
  '客户１３８００１３８０００.5',
  '证件 １１０１０５２００１０１０１００２０',
  '证件 １１０１０５４９１２３１００２',
  '联系 zhangsan＠example.com'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, '', text)
  assert.strictEqual(textEntry('', text).title, '报价体检', text)
})
;[
  '成本合计 １３８００１３８０００.００ 元',
  '期数=36，月供＝6750.00 元',
  '本金＝１３８００１３８０００.００元，３６ 期'
].forEach((text) => {
  assert.strictEqual(textEntry(text).summary, text, text)
  assert.strictEqual(textEntry('', text).title, text, text)
})
assert.strictEqual(textEntry('证件 11010520010101002x').summary, '')
assert.strictEqual(textEntry('', '证件 11010520010101002x').title, '报价体检')
assert.strictEqual(
  textEntry('按已录入现金流，已录入成本合计 138001380000.00 元').summary,
  '按已录入现金流，已录入成本合计 138001380000.00 元'
)
assert.strictEqual(history.sanitizeEntry({
  id: 'number-check',
  createdAt: '2026-08-07T00:00:00.000Z',
  loanType: 'home',
  tool: 'quote',
  form: { principal: '258032536.25212458' }
}).form.principal, '258032536.25212458')

const branchStorage = createMemoryStorage()
history.save(entry('kept', '2026-08-07T00:00:00.000Z'), branchStorage)
const branchRaw = branchStorage.data[key]
const invalidEntrySave = history.saveResult({ loanType: 'x' }, branchStorage)
assert.strictEqual(invalidEntrySave.ok, false)
assert.strictEqual(invalidEntrySave.error, 'invalidEntry')
assert.deepStrictEqual(invalidEntrySave.items.map((item) => item.id), ['kept'])
assert.strictEqual(branchStorage.data[key], branchRaw)
const invalidIdRemove = history.removeResult('有 空格', branchStorage)
assert.strictEqual(invalidIdRemove.ok, false)
assert.strictEqual(invalidIdRemove.error, 'invalidId')
assert.strictEqual(branchStorage.data[key], branchRaw)
const missingRemove = history.removeResult('nope', branchStorage)
assert.strictEqual(missingRemove.ok, false)
assert.strictEqual(missingRemove.error, 'notFound')
assert.deepStrictEqual(missingRemove.items.map((item) => item.id), ['kept'])
assert.strictEqual(branchStorage.data[key], branchRaw)
branchStorage.removeStorageSync = function () {}
const ignoredClear = history.clearResult(branchStorage)
assert.strictEqual(ignoredClear.ok, false)
assert.strictEqual(ignoredClear.error, 'writeFailed')
assert.deepStrictEqual(ignoredClear.items.map((item) => item.id), ['kept'])
assert.strictEqual(branchStorage.data[key], branchRaw)
delete branchStorage.removeStorageSync
branchStorage.setStorageSync = function () { throw new Error('storage full') }
const unwritableClear = history.clearResult(branchStorage)
assert.strictEqual(unwritableClear.ok, false)
assert.strictEqual(unwritableClear.error, 'writeFailed')
assert.deepStrictEqual(unwritableClear.items.map((item) => item.id), ['kept'])
assert.strictEqual(branchStorage.data[key], branchRaw)

console.log('history checks passed')
