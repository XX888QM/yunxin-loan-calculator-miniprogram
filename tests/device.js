// 真机自动测试：npm run test:device
// 通过微信开发者工具自动化端口驱动手机微信里的开发版，把同一组场景在真机和 Node 各跑一遍逐项对比，
// 并实测导出 PDF（只把 openDocument 换成假成功，不在手机上弹出）、复制、分享封面、本机历史和运行时报错。
// 前提：开发者工具已登录、设置里开启服务端口；手机微信与开发者工具同一账号，测试时手机解锁、微信在前台。
// 自动连接失败时会在电脑上打开真机调试二维码，用手机微信扫一次即可。
// 截图和差异文件写到系统临时目录，不进仓库。
const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync, execFile } = require('child_process')

const ROOT = path.join(__dirname, '..')
const CLI = '/Applications/wechatwebdevtools.app/Contents/MacOS/cli'
const PORT = 9420
let OUT

// ---------- 场景（真机与 Node 共用） ----------
const ev = (d, value) => ({ currentTarget: { dataset: d }, detail: { value } })
const SCENARIOS = []
const TOOLS = { car: ['payment', 'actual', 'flat', 'balloon', 'carCost'], home: ['payment', 'combo', 'budget', 'prepay', 'lpr'] }
Object.keys(TOOLS).forEach((loanType) => TOOLS[loanType].forEach((tool) => {
  const modes = tool === 'prepay' ? ['quick', 'statement', 'daily'] : ['']
  modes.forEach((mode) => {
    const setData = { scheduleStartYm: '' }
    if (mode) {
      setData['prepayForm.mode'] = mode === 'quick' ? 'quick' : 'exact'
      setData['prepayForm.settlementMode'] = mode === 'daily' ? 'daily' : 'statement'
    }
    SCENARIOS.push({
      name: `${loanType}/${tool} 一键示例` + (mode ? ' ' + mode : ''),
      setData,
      steps: [['setLoanType', ev({ value: loanType })], ['switchTool', ev({ tool })], ['fillSample']],
      capture: [`${tool}Result`, 'activeScheduleDisplay'],
      fullSchedule: true
    })
  })
}))
SCENARIOS.push({
  name: 'home/payment 年化↔月利率来回切换',
  steps: [['setLoanType', ev({ value: 'home' })], ['switchTool', ev({ tool: 'payment' })], ['fillSample'],
    ['setFormValue', ev({ form: 'paymentForm', field: 'rateMode', value: 'monthly' })],
    ['setFormValue', ev({ form: 'paymentForm', field: 'rateMode', value: 'annual' })]],
  capture: ['paymentForm', 'paymentResult']
})
SCENARIOS.push({
  name: 'home/payment 万↔元来回切换',
  steps: [['setLoanType', ev({ value: 'home' })], ['switchTool', ev({ tool: 'payment' })], ['fillSample'],
    ['setFormValue', ev({ form: 'paymentForm', field: 'unit', value: 'yuan' })],
    ['setFormValue', ev({ form: 'paymentForm', field: 'unit', value: 'wan' })]],
  capture: ['paymentForm', 'paymentResult']
})
const QUOTE_BASE = { purpose: 'home', principal: '1000000', months: '360', structure: 'equalPayment', monthlyPayment: '', balloonAmount: '', feeStatus: 'none', upfrontFee: '', periodicFee: '', claimedRate: '3.1', claimedRateMode: 'annual', prepayKnown: '' }
const scheduleRows = function (pg) {
  return (pg.fullSchedule || []).map(function (row) {
    return [row.label, row.payment, row.principal, row.interest, row.balance].join(' ')
  })
}
const quote = (name, form) => SCENARIOS.push({ name, setData: { quoteForm: Object.assign({}, QUOTE_BASE, form) }, call: 'buildQuoteResult' })
quote('报价体检 房贷等额本金', { structure: 'equalPrincipal', monthlyPayment: '5361.11' })
quote('报价体检 车贷0息+服务费', { purpose: 'car', principal: '120000', months: '36', monthlyPayment: '3333.33', feeStatus: 'known', upfrontFee: '3000', periodicFee: '0', claimedRate: '0' })
quote('报价体检 车贷含尾款', { purpose: 'car', principal: '200000', months: '36', structure: 'balloon', monthlyPayment: '4000', balloonAmount: '80000', claimedRate: '4.5' })

// ---------- Node 对照（与 tests/page.test.js 同样的 mock） ----------
function nodeReference() {
  let page
  const store = {}
  global.wx = {
    env: { USER_DATA_PATH: os.tmpdir() }, setClipboardData() {}, showShareMenu() {}, openDocument() {}, showToast() {},
    showModal(o) { o.success({ confirm: true }) }, setNavigationBarColor() {}, pageScrollTo() {},
    getFileSystemManager: () => ({ writeFile(o) { if (o.success) o.success() }, unlink() {}, readdir(o) { o.success({ files: [] }) } }),
    getStorageSync: (k) => store[k], setStorageSync: (k, v) => { store[k] = v }, removeStorageSync: (k) => { delete store[k] },
    getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, height: 32, width: 87, left: 280, right: 367 }),
    getWindowInfo: () => ({ statusBarHeight: 44, windowWidth: 375 })
  }
  global.Page = (config) => { page = config }
  global.getApp = () => ({ globalData: { version: require(path.join(ROOT, 'package.json')).version } })
  require(path.join(ROOT, 'pages/index/index.js'))
  page.data = JSON.parse(JSON.stringify(page.data))
  page.setData = function (patch, cb) {
    Object.keys(patch).forEach((p) => {
      const parts = p.split('.')
      let target = this.data
      while (parts.length > 1) target = target[parts.shift()]
      target[parts[0]] = patch[p]
    })
    if (cb) cb()
  }
  page.onLoad()
  const get = (p) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), page.data)
  return SCENARIOS.map((s) => {
    if (s.setData) page.setData(s.setData)
    ;(s.steps || []).forEach(([m, a]) => page[m](a))
    return s.call ? page[s.call]() : s.capture.map(get).concat(s.fullSchedule ? [scheduleRows(page)] : [])
  })
}

// 只比较界面会显示的内容：raw 里的浮点在手机(JavaScriptCore)和 Node(V8)的乘方实现下可能差在第 14 位。
const comparable = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'raw' ? undefined : x)))

// ---------- 自动化协议 ----------
let ws
let seq = 0
const pending = {}
const events = []
const send = (method, params = {}, ms = 30000) => new Promise((resolve, reject) => {
  const id = String(++seq)
  pending[id] = { resolve, reject }
  ws.send(JSON.stringify({ id, method, params }))
  setTimeout(() => { if (pending[id]) { delete pending[id]; reject(new Error('timeout ' + method)) } }, ms)
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitEvent = async (name, ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (events.some((e) => e.method === name)) return true
    await sleep(500)
  }
  return false
}
// 真机上 Page.callMethod/getData 的 this 绑定不可靠，统一在小程序里取当前页执行。
const fn = async (src, args = [], ms) => (await send('App.callFunction', { functionDeclaration: src, args }, ms)).result
const CUR = 'var ps = getCurrentPages(); var pg = ps[ps.length - 1];'
const call = (m, ...a) => fn(`function (m, a) { ${CUR} return pg[m].apply(pg, a) }`, [m, a])
const data = (p) => fn(`function (p) { ${CUR} return p.split('.').reduce(function (o, k) { return o == null ? o : o[k] }, pg.data) }`, [p])
const setPageData = (d) => fn(`function (d) { ${CUR} pg.setData(d) }`, [d])
const mocked = new Set()
const mock = (method, result) => {
  mocked.add(method)
  return send('App.mockWxMethod', { method, result })
}
const unmock = (method) => send('App.mockWxMethod', { method }, 5000).then(
  () => { mocked.delete(method) },
  (e) => log(false, '还原手机接口 ' + method, e.message)
)
const testPdfs = []
function testPdfName(files, prefix) {
  const found = files.filter((name) => name.startsWith(prefix) && /^\d+\.pdf$/.test(name.slice(prefix.length)))
  if (found.length > 1) throw new Error('测试 PDF 重名，已保留文件')
  return found[0] || ''
}
function startExport(pg, kind, prefix) {
  const write = pg.writeAndOpenPdf
  pg.writeAndOpenPdf = function (name, bytes) {
    if (name !== 'loan-' + kind + '-') throw new Error('导出 PDF 类型不符')
    return write.call(pg, prefix, bytes)
  }
  try {
    if (pg.writeAndOpenPdf === write) throw new Error('无法隔离测试 PDF')
    if (kind === 'schedule') pg.exportSchedulePdf()
    else pg.exportQuoteReport()
  } finally {
    pg.writeAndOpenPdf = write
  }
}
const findPdf = (prefix) => fn(`function (prefix) { return (${testPdfName})(wx.getFileSystemManager().readdirSync(wx.env.USER_DATA_PATH), prefix) }`, [prefix], 5000)
async function checkExport(kind) {
  const prefix = 'loan-' + kind + '-' + require('crypto').randomBytes(8).readBigUInt64BE().toString().padStart(20, '0')
  assert.strictEqual(await findPdf(prefix), '', '测试 PDF 文件名已占用')
  const item = { prefix }
  testPdfs.push(item)
  await fn(`function (kind, prefix) { ${CUR} (${startExport})(pg, kind, prefix) }`, [kind, prefix])
  const end = Date.now() + 10000
  while (await fn(`function () { ${CUR} return !!pg.exportingPdf }`)) {
    if (Date.now() > end) throw new Error('导出 PDF 超时')
    await sleep(300)
  }
  const file = await findPdf(prefix)
  item.file = file
  const label = kind === 'quote' ? '报价报告' : '还款明细'
  assert.ok(file, label + ' PDF 未生成')
  const info = await fn('function (n) { var fs = wx.getFileSystemManager(); var b = new Uint8Array(fs.readFileSync(wx.env.USER_DATA_PATH + "/" + n)); return { size: b.length, head: String.fromCharCode.apply(null, b.slice(0, 8)), tail: String.fromCharCode.apply(null, b.slice(b.length - 8)) } }', [file])
  log(info.head.startsWith('%PDF') && info.tail.includes('%%EOF'), `导出 PDF ${label}`, `${(info.size / 1024).toFixed(1)}KB`)
}
async function cleanupPhone() {
  const connected = ws && ws.readyState === 1
  if (connected) for (const method of Array.from(mocked)) await unmock(method)
  if (mocked.size) console.log(`手机上的 ${Array.from(mocked).join('、')} 还没还原，请在手机上重新进入小程序`)
  if (!connected) {
    if (testPdfs.length) log(false, '手机连接已断开，无法清理测试 PDF')
    return
  }
  for (const item of testPdfs) {
    try {
      const file = await findPdf(item.prefix)
      if (file && item.file && file !== item.file) throw new Error('测试 PDF 文件名已变化，已保留文件')
      if (file) await fn('function (n) { wx.getFileSystemManager().unlinkSync(wx.env.USER_DATA_PATH + "/" + n) }', [file], 5000)
    } catch (e) {
      log(false, '清理测试 PDF 失败', e.message)
    }
  }
}

const report = []
const log = (ok, name, info = '') => {
  report.push({ ok, name, info })
  console.log(`${ok === true ? '✅' : ok === false ? '❌' : 'ℹ️ '} ${name}${info ? '  ' + info : ''}`)
}

async function connectPhone() {
  const idle = Date.now() + 60000
  while (!(await fn('function () { return getCurrentPages().length }', [], 6000).catch(() => 0)) && Date.now() < idle) await sleep(1000)
  const asked = await send('Tool.enableRemoteDebug', { auto: true }, 60000).then(() => true, () => false)
  if (asked && await waitEvent('Tool.onRemoteDebugConnected', 20000)) return
  const platform = await fn('function () { return wx.getDeviceInfo().platform }').catch(() => '')
  if (platform && platform !== 'devtools') return
  const { qrCode } = await send('Tool.enableRemoteDebug', { auto: false }, 60000)
  const qrFile = path.join(OUT, 'remote-qr.jpg')
  fs.writeFileSync(qrFile, Buffer.from(String(qrCode).replace(/^data:image\/\w+;base64,/, ''), 'base64'))
  execFile('open', [qrFile])
  console.log(`自动连接没成功，请用手机微信扫一扫电脑上打开的二维码（${qrFile}）`)
  if (!(await waitEvent('Tool.onRemoteDebugConnected', 300000))) throw new Error('5 分钟内没等到手机连接')
}

async function main() {
  if (typeof WebSocket !== 'function') throw new Error('当前 Node 没有内置 WebSocket，请用 Node 22 以上运行')
  OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'loan-device-'))
  const cliLog = path.join(OUT, 'cli.log')
  const cliOut = fs.openSync(cliLog, 'w')
  try {
    execFileSync(CLI, ['auto', '--project', ROOT, '--auto-port', String(PORT)], { stdio: ['ignore', cliOut, cliOut], timeout: 120000 })
  } catch (e) {
    const detail = fs.readFileSync(cliLog, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trim().slice(-300)
    throw new Error('开发者工具没能打开自动化端口，请确认已登录并在设置里开启服务端口' + (detail ? '：' + detail : e.code === 'ETIMEDOUT' ? '（等了 2 分钟没有响应）' : '：' + e.message))
  } finally {
    fs.closeSync(cliOut)
  }
  ws = new WebSocket(`ws://127.0.0.1:${PORT}`)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('连不上开发者工具自动化端口')) })
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending[m.id]) {
      const p = pending[m.id]
      delete pending[m.id]
      if (m.error) p.reject(new Error(m.error.message || JSON.stringify(m.error)))
      else p.resolve(m.result)
    } else if (m.method) events.push(m)
  }

  await connectPhone()
  // 手机连上后会重新加载开发版，等首页真正就绪再开始。
  const ready = `function () { ${CUR} return !!(pg && pg.route === 'pages/index/index' && typeof pg.setLoanType === 'function' && pg.data.headerStyle) }`
  const end = Date.now() + 60000
  while (!(await fn(ready).catch(() => false))) {
    if (Date.now() > end) throw new Error('手机上的首页 60 秒内没加载好')
    await sleep(1000)
  }
  await send('App.enableLog')
  const s = await fn('function () { var d = wx.getDeviceInfo(), w = wx.getWindowInfo(), a = wx.getAppBaseInfo(); return { model: d.model, system: d.system, platform: d.platform, version: a.version, SDKVersion: a.SDKVersion, windowWidth: w.windowWidth } }')
  if (s.platform === 'devtools') throw new Error('当前运行在模拟器里，没连上真机')
  log(null, '真机', `${s.model} / ${s.system} / 微信 ${s.version} / 基础库 ${s.SDKVersion} / 屏宽 ${s.windowWidth}px`)

  const menu = await fn('function () { return wx.getMenuButtonBoundingClientRect() }')
  const headerStyle = await data('headerStyle')
  const pad = Number((String(headerStyle).match(/,\s*([\d.]+)px\)/) || [])[1])
  log(pad >= menu.bottom + 8 - 0.5, '自定义头部避开胶囊', `胶囊底边 ${menu.bottom}px，头部留白 ${pad}px`)
  const heroTop = await fn(`function () { ${CUR} return new Promise(function (r) { pg.createSelectorQuery().select('.home-topbar, .quote-topbar, .history-topbar, .masthead').boundingClientRect().selectViewport().scrollOffset().exec(function (res) { r(res && res[0] && res[1] ? res[0].top + res[1].scrollTop : null) }) }) }`)
  log(typeof heroTop === 'number' && heroTop >= menu.bottom + 8 - 0.5, '头部第一行实际落在胶囊下方', `胶囊底边 ${menu.bottom}px，头部第一行顶边 ${heroTop}px`)

  await mock('showModal', { confirm: true, cancel: false, errMsg: 'showModal:ok' })
  const reference = nodeReference()
  for (let i = 0; i < SCENARIOS.length; i += 1) {
    const sc = SCENARIOS[i]
    if (sc.setData) await setPageData(sc.setData)
    for (const [m, a] of sc.steps || []) await call(m, a)
    const value = sc.call ? await call(sc.call) : await Promise.all(sc.capture.map(data))
    if (sc.fullSchedule) value.push(await fn(`function () { ${CUR} return (${scheduleRows})(pg) }`))
    try {
      assert.deepStrictEqual(comparable(value), comparable(reference[i]))
      log(true, sc.name, '与电脑结果一致')
    } catch (e) {
      const diffFile = path.join(OUT, `diff-${i}.json`)
      fs.writeFileSync(diffFile, JSON.stringify({ device: value, node: reference[i] }, null, 1))
      log(false, sc.name, `与电脑结果不一致，见 ${diffFile}`)
    }
  }

  const share = await call('onShareAppMessage')
  const img = await fn('function (src) { return new Promise(function (r) { wx.getImageInfo({ src: src, success: function (i) { r({ width: i.width, height: i.height }) }, fail: function (e) { r({ error: e.errMsg }) } }) }) }', [share.imageUrl])
  log(!!(img.width && Math.abs(img.width / img.height - 1.25) < 0.01), '聊天分享卡片', `「${share.title}」 ${share.path} 封面 ${img.width}x${img.height}`)
  const timeline = await call('onShareTimeline')
  log(!!(timeline && timeline.title), '朋友圈分享', `「${timeline && timeline.title}」`)

  await mock('openDocument', { errMsg: 'openDocument:ok' })
  await call('setLoanType', ev({ value: 'home' }))
  await call('switchTool', ev({ tool: 'payment' }))
  await call('fillSample')
  await unmock('showModal')
  await checkExport('schedule')
  await setPageData(SCENARIOS.find((x) => x.name === '报价体检 房贷等额本金').setData)
  await setPageData({ quoteResult: await call('buildQuoteResult') })
  await checkExport('quote')

  const copyText = (await data('paymentResult')).copyText
  const clip = await fn('function (t) { return new Promise(function (r) { wx.setClipboardData({ data: t, success: function () { r("ok") }, fail: function (e) { r(e.errMsg) } }) }) }', [copyText])
  log(clip === 'ok', '复制结果到剪贴板', clip === 'ok' ? '成功（手机剪贴板里现在是房贷算月供结果）' : String(clip))

  log(!(await data('quoteHistoryReadFailed')), '本机历史读取')

  try {
    const shot = await send('App.captureScreenshot', {}, 20000)
    const shotFile = path.join(OUT, 'device.png')
    fs.writeFileSync(shotFile, Buffer.from(shot.data, 'base64'))
    log(null, '真机截图', shotFile)
  } catch (e) {
    log(null, '真机截图', '不支持：' + e.message)
  }

  await sleep(1500)
  const bad = events.filter((e) => e.method === 'App.exceptionThrown' || (e.method === 'App.logAdded' && /error|warn/.test(e.params.type)))
  log(bad.length === 0, '运行时报错/警告', bad.length ? JSON.stringify(bad.slice(0, 5)).slice(0, 600) : '无')
}

if (process.argv.includes('--check-pdf')) {
  const files = ['loan-quote-100.pdf']
  const prefix = 'loan-schedule-12345678901234567890'
  const write = (name) => files.push(name + '101.pdf')
  const pg = { writeAndOpenPdf: write, exportSchedulePdf() { this.writeAndOpenPdf('loan-schedule-') } }
  startExport(pg, 'schedule', prefix)
  pg.exportSchedulePdf()
  assert.strictEqual(testPdfName(files, prefix), prefix + '101.pdf')
  assert.strictEqual(testPdfName(files, 'loan-quote-12345678901234567890'), '')
  assert.throws(() => testPdfName(files.concat(prefix + '102.pdf'), prefix), /重名/)
  pg.exportQuoteReport = pg.exportSchedulePdf
  assert.throws(() => startExport(pg, 'quote', prefix), /类型不符/)
  assert.strictEqual(pg.writeAndOpenPdf, write)
  process.exit(0)
}

main()
  .catch((e) => log(false, '测试中断', e.message))
  .then(cleanupPhone)
  .then(() => {
    if (ws) ws.close()
    const failed = report.filter((r) => r.ok === false).length
    console.log(failed ? `\n${failed} 项失败` : '\n真机检查全部通过')
    process.exit(failed ? 1 : 0)
  })
