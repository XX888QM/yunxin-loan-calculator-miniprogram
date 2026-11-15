const assert = require('assert')
const pdf = require('../utils/pdf')

function hexText(value) {
  return String(value).split('').map((char) => {
    return char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
  }).join('')
}

function pdfString(buffer) {
  return Buffer.from(new Uint8Array(buffer)).toString('latin1')
}

// 按页面内容流解出每个 BT…ET 文本块：中文段是 UCS-2BE 十六进制串，ASCII 段是 Helvetica 字面串。
function pdfBlocks(source) {
  const blocks = []
  let pageIndex = -1
  source.replace(/stream\n([\s\S]*?)endstream/g, (match, stream) => {
    pageIndex += 1
    stream.replace(/BT ([\s\S]*?) ET\n/g, (blockMatch, block) => {
      const position = block.match(/ (-?[\d.]+) (-?[\d.]+) Td /)
      const fonts = []
      let text = ''
      block.replace(/\/(F\d) [\d.]+ Tf [^<(]*(?:<([0-9A-F]*)>|\(((?:\\[\s\S]|[^\\)])*)\)) Tj/g, (run, font, hex, literal) => {
        fonts.push(font)
        if (hex !== undefined) {
          for (let i = 0; i < hex.length; i += 4) text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16))
        } else {
          text += literal.replace(/\\([\s\S])/g, '$1')
        }
        return run
      })
      blocks.push({ page: pageIndex, x: Number(position[1]), y: Number(position[2]), text, fonts })
      return blockMatch
    })
    return match
  })
  return blocks
}

function pdfLines(source) {
  return pdfBlocks(source).map((block) => block.text)
}

// 中文字体（F1）里出现的全部 UTF-16 码元。
function cjkCodes(source) {
  const codes = []
  ;(source.match(/<[0-9A-F]*> Tj/g) || []).forEach((run) => {
    const hex = run.slice(1, run.indexOf('>'))
    for (let i = 0; i < hex.length; i += 4) codes.push(parseInt(hex.slice(i, i + 4), 16))
  })
  return codes
}

const buffer = pdf.createSchedulePdf({
  loanType: 'car',
  tool: 'payment',
  startMonth: '2026-07',
  rows: [
    { label: '2026-07', payment: '10,819.79', principal: '8,754.79', interest: '2,065.00', balance: '341,245.21' }
  ]
})

const text = Buffer.from(new Uint8Array(buffer)).toString('latin1')
assert.ok(text.startsWith('%PDF-1.4'))
assert.ok(text.includes('/STSong-Light'))
assert.ok(text.includes('/Helvetica'))
assert.ok(text.includes(hexText('云鑫真实贷款计算器')))
assert.ok(text.includes('(2026-07)'))
assert.ok(text.includes('(10819.79)'))
assert.ok(!text.includes('(10,819.79)'))
assert.ok(text.includes('xref'))
assert.ok(text.endsWith('%%EOF'))

const quoteBuffer = pdf.createQuoteReportPdf({
  title: '车贷测算报告（本地）()\\&',
  conclusion: '月供 6750.00 元；先核对合同中的月供、期数和费用。',
  costs: [
    { label: '贷款本金', value: '200,000.00 元' },
    { label: '总融资成本', value: '43,000.00 元' }
  ],
  checks: ['已核对还款期数', '特殊字符：()\\&<> 不应破坏 PDF'],
  assumptions: '按固定利率、等间隔月度还款测算；实际以合同为准。'
})
const quoteText = Buffer.from(new Uint8Array(quoteBuffer)).toString('latin1')
assert.ok(quoteText.startsWith('%PDF-1.4'))
assert.ok(pdfLines(quoteText).includes('车贷测算报告（本地）()\\&'))
assert.ok(quoteText.includes(hexText('关键结论')))
assert.ok(quoteText.includes(hexText('成本')))
assert.ok(quoteText.includes(hexText('核对项')))
assert.ok(quoteText.includes(hexText('假设说明')))
assert.ok(pdfLines(quoteText).some((line) => line.endsWith('特殊字符：()\\&<> 不应破坏 PDF')))
assert.ok(quoteText.includes('/Count 1'))
assert.ok(quoteText.endsWith('%%EOF'))

const longCosts = []
for (let i = 0; i < 35; i += 1) {
  longCosts.push({ label: '成本项' + i, value: String(i * 100) + '.00 元' })
}
const multiPageBuffer = pdf.createQuoteReportPdf({
  title: '多页本地报告',
  conclusion: '用于核对长成本清单。',
  costs: longCosts,
  checks: ['核对长列表'],
  assumptions: ['固定利率假设']
})
const multiPageText = Buffer.from(new Uint8Array(multiPageBuffer)).toString('latin1')
assert.ok(multiPageText.includes('/Count 2'))
assert.strictEqual((multiPageText.match(/\/Type \/Page \/Parent/g) || []).length, 2)
assert.ok(pdfLines(multiPageText).some((line) => line.includes('成本项34')))

const emptyReportText = Buffer.from(new Uint8Array(pdf.createQuoteReportPdf({}))).toString('latin1')
assert.ok(emptyReportText.includes(hexText('贷款测算报告')))
assert.ok(emptyReportText.includes(hexText('未填写')))

// ---- B4 PDF 导出 ----
const b4Failures = []
function b4(name, fn) {
  try {
    fn()
  } catch (error) {
    b4Failures.push(name + '：' + error.message)
  }
}
const sampleRow = { label: '2026-07', payment: '100.00', principal: '90.00', interest: '10.00', balance: '0.00' }

b4('#51 报价体检报告的数字、百分号、页码用 Helvetica，中文字体里不出现 ASCII', () => {
  const source = pdfString(pdf.createQuoteReportPdf({
    title: '买车贷款报价体检报告',
    conclusion: '费用尚未核对；已录入成本合计 43000.00 元，仅代表当前下限',
    costs: [
      { label: '按已录入现金流的复利年化（下限）', value: '≥13.14%' },
      { label: '已录入成本合计（下限）', value: '≥43000.00 元' }
    ],
    checks: ['期限超过 60 期，请核对 LPR 加点'],
    assumptions: ['说明']
  }))
  assert.deepStrictEqual(cjkCodes(source).filter((code) => code >= 0x20 && code <= 0x7E), [])
  assert.ok(source.includes('(13.14%) Tj'))
  assert.ok(source.includes('(43000.00 ) Tj'))
  assert.ok(source.includes('(1/1) Tj'))
  const blocks = pdfBlocks(source)
  const pageNumber = blocks.find((block) => block.text === '页码：1/1')
  assert.deepStrictEqual(pageNumber.fonts, ['F1', 'F2'])
  assert.ok(blocks.some((block) => block.text === '● 已录入成本合计（下限）：≥43000.00 元'))
  assert.ok(blocks.some((block) => block.text === '● 按已录入现金流的复利年化（下限）：≥13.14%'))
  // 明细 PDF 的纯 ASCII 和纯中文输出格式保持不变。
  const schedule = pdfString(pdf.createSchedulePdf({ loanType: 'car', tool: 'payment', rows: [sampleRow] }))
  assert.ok(schedule.includes('BT /F2 9 Tf 40 688 Td (2026-07) Tj ET\n'))
  assert.ok(schedule.includes('BT /F1 16 Tf 40 800 Td ' + '<' + hexText('云鑫真实贷款计算器') + '> Tj ET\n'))
})

b4('#52 报告换行不切断数字和英文', () => {
  const cases = [
    '按'.repeat(39) + '3.21 倍',
    '按'.repeat(41) + '3.21 倍',
    '按'.repeat(40) + '≥13.14% 年化',
    '按已录入现金流，已录入成本合计 440.00 元；按同口径反推约为宣传口径的 3.21 倍'
  ]
  cases.forEach((text) => {
    const lines = pdfLines(pdfString(pdf.createQuoteReportPdf({ conclusion: text })))
    const number = text.match(/≥?[0-9.]+%?(?= [倍年])/)[0]
    assert.ok(lines.some((line) => line.includes(number)), text)
  })
  // 整段数字比一行还长时才硬切，不能死循环，也不能丢字。
  const digits = '1234567890'.repeat(12)
  const longLines = pdfLines(pdfString(pdf.createQuoteReportPdf({ conclusion: '合计 ' + digits + ' 元' })))
  const body = longLines.filter((line) => /^[●　] /.test(line)).map((line) => line.slice(2))
  assert.ok(body.length >= 2)
  assert.strictEqual(body.join('').replace(/\s/g, ''), ('合计' + digits + '元'))
})

b4('#53 项目符号用 UniGB-UCS2-H 能映射的字符，续行缩进对齐', () => {
  const source = pdfString(pdf.createQuoteReportPdf({ conclusion: '按'.repeat(60), checks: ['核对一'] }))
  const codes = cjkCodes(source)
  assert.strictEqual(codes.indexOf(0x2022), -1)
  assert.strictEqual(codes.indexOf(0x00B7), -1)
  assert.ok(codes.indexOf(0x25CF) >= 0)
  const lines = pdfLines(source)
  assert.ok(lines.includes('● ' + '按'.repeat(42)))
  assert.ok(lines.includes('　 ' + '按'.repeat(18)))
  assert.ok(lines.includes('● 核对一'))
})

b4('#12/#88 明细 PDF 工具名与页面一致，页面传入的名称优先', () => {
  const name = (options) => pdfLines(pdfString(pdf.createSchedulePdf(Object.assign({ loanType: 'home', rows: [sampleRow] }, options))))
    .find((line) => line.startsWith('工具：'))
  assert.strictEqual(name({ tool: 'lpr' }), '工具：LPR情景')
  assert.strictEqual(name({ tool: 'budget' }), '工具：反推本金')
  assert.strictEqual(name({ tool: 'payment' }), '工具：算月供')
  assert.strictEqual(name({ tool: 'budget', toolLabel: '页面工具名' }), '工具：页面工具名')
})

b4('#57 报价体检 PDF 带输入参数；明细 PDF 首页带测算摘要且不丢行', () => {
  const quoteLines = pdfLines(pdfString(pdf.createQuoteReportPdf({
    conclusion: '结论',
    inputs: ['贷款本金：200000.00 元', '还款期数：36 期', '每期还款：6750.00 元'],
    costs: [{ label: '已录入成本合计', value: '43000.00 元' }]
  })))
  const inputsAt = quoteLines.indexOf('输入参数')
  assert.ok(inputsAt > quoteLines.indexOf('关键结论'))
  assert.ok(inputsAt < quoteLines.indexOf('成本'))
  assert.ok(quoteLines.includes('● 贷款本金：200000.00 元'))
  assert.ok(quoteLines.includes('● 还款期数：36 期'))
  // 没传 inputs 的调用方不多出一节。
  assert.ok(!pdfLines(pdfString(pdf.createQuoteReportPdf({ conclusion: '结论' }))).includes('输入参数'))

  const rows = []
  for (let i = 1; i <= 100; i += 1) rows.push(Object.assign({}, sampleRow, { label: 'R' + i }))
  const summary = ['贷款本金：200000.00 元', '还款方式：等额本息', '年化：13.14%', '总利息：43082.28 元']
  const source = pdfString(pdf.createSchedulePdf({ loanType: 'car', tool: 'payment', rows, summary: summary.join('\n') }))
  const blocks = pdfBlocks(source)
  summary.forEach((line) => {
    const hit = blocks.filter((block) => block.text === line)
    assert.strictEqual(hit.length, 1, line)
    assert.strictEqual(hit[0].page, 0)
  })
  rows.forEach((row) => assert.strictEqual(blocks.filter((block) => block.text === row.label).length, 1, row.label))
  const firstHeader = blocks.find((block) => block.page === 0 && block.text === '期数')
  const lastSummary = blocks.find((block) => block.text === summary[summary.length - 1])
  assert.ok(firstHeader.y < lastSummary.y - 10)
  const rowYs = blocks.filter((block) => /^R\d+$/.test(block.text)).map((block) => block.y)
  assert.ok(Math.min.apply(null, rowYs) >= 90)
  assert.ok(blocks.filter((block) => block.page === 0 && /^R\d+$/.test(block.text)).every((block) => block.y < firstHeader.y))
  // 页码与实际页数一致。
  const pageCount = (source.match(/\/Type \/Page \/Parent/g) || []).length
  assert.ok(blocks.some((block) => block.text === '1/' + pageCount))
  // 不传摘要时版式不变：首页 34 行。
  const plain = pdfBlocks(pdfString(pdf.createSchedulePdf({ loanType: 'car', tool: 'payment', rows })))
  assert.strictEqual(plain.filter((block) => block.page === 0 && /^R\d+$/.test(block.text)).length, 34)
})

b4('#101 BMP 之外的字符替换成 ?，明细列里的非 ASCII 不再按低 8 位截断', () => {
  const source = pdfString(pdf.createQuoteReportPdf({ conclusion: '备注😀𠮷结束' }))
  assert.ok(!cjkCodes(source).some((code) => code >= 0xD800 && code <= 0xDFFF))
  assert.ok(pdfLines(source).includes('● 备注??结束'))
  const schedule = pdfString(pdf.createSchedulePdf({ loanType: 'car', tool: 'payment', rows: [Object.assign({}, sampleRow, { label: '第1期' })] }))
  assert.ok(pdfLines(schedule).includes('第1期'))
  assert.ok(!schedule.includes('(,1'))
})

assert.deepStrictEqual(b4Failures, [])

// ---- B5 #46 明细表头：没设首期年月时第一列是期序号，表头写“期数” ----
;(function () {
  const headers = (options) => pdfBlocks(pdfString(pdf.createSchedulePdf(Object.assign({ loanType: 'car', tool: 'payment' }, options))))
    .filter((block) => block.text === '月份' || block.text === '期数')
    .map((block) => block.text)
  assert.deepStrictEqual(headers({ rows: [Object.assign({}, sampleRow, { label: '1' })] }), ['期数'])
  assert.deepStrictEqual(headers({ startMonth: '2026-07', rows: [sampleRow] }), ['月份'])
})()

console.log('pdf checks passed')
