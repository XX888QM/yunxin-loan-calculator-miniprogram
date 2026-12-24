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

const CLOSING_PUNCTUATION = /^[，。；：、！？）》」』】”’,.;:!?)%]/
const SECTION_TITLES = ['关键结论', '输入参数', '成本', '核对项', '假设说明']

;(function () {
  ;[[quoteText, 1], [multiPageText, 2], [emptyReportText, 1]].forEach((item) => {
    const blocks = pdfBlocks(item[0])
    for (let pageIndex = 0; pageIndex < item[1]; pageIndex += 1) {
      const header = blocks.filter((block) => block.page === pageIndex && block.y >= 780)
      const brand = header.filter((block) => block.text.includes('云鑫真实贷款计算器'))
      assert.strictEqual(brand.length, 1, '报价体检 PDF 第 ' + (pageIndex + 1) + ' 页抬头')
      assert.strictEqual(brand[0].text, '云鑫真实贷款计算器 | 本地测算报告')
      assert.strictEqual(brand[0].x, 40)
      assert.ok(header.some((block) => block.text === '页码：' + (pageIndex + 1) + '/' + item[1]))
    }
    assert.strictEqual(cjkCodes(item[0]).indexOf(0x00B7), -1)
  })
})()

;(function () {
  const summaryOf = (summary) => pdfBlocks(pdfString(pdf.createSchedulePdf({ loanType: 'home', tool: 'prepay', rows: [sampleRow], summary })))
    .filter((block) => block.page === 0 && block.x === 40 && block.y <= 724 && block.y > 100)
    .map((block) => block.text)
    .filter((line) => line !== '期数' && line !== '2026-07')
  const reportOf = (conclusion) => pdfLines(pdfString(pdf.createQuoteReportPdf({ conclusion })))
    .filter((line) => /^[●　] /.test(line))
    .map((line) => line.slice(2))
    .filter((line) => line !== '未填写')
  const sentence = '提前还款口径：账单应计利息已录入；后续还款计划仍按固定利率和剩余期数估算，以结清试算单为准。 违约金尚未核对，当前按 0 暂估。'
  assert.deepStrictEqual(summaryOf([sentence, '剩余本金：936400.00 元']), [
    '提前还款口径：账单应计利息已录入；后续还款计划仍按固定利率和剩余期数估算，以结清试算单为准。 违约金尚未核对，',
    '当前按 0 暂估。',
    '剩余本金：936400.00 元'
  ])
  const tails = ['，后续按合同为准。', '。”后续', '；后续', '：后续', '、后续', '）后续', '！后续', '？后续', '》后续', '，，后续', ',next', '.next', ')后续', '%后续']
  for (let n = 30; n <= 60; n += 1) {
    tails.forEach((tail) => {
      ;['按'.repeat(n) + tail, '（' + '按'.repeat(n) + tail, '第 12 期' + '按'.repeat(n) + tail].forEach((source) => {
        ;[summaryOf([source]), reportOf(source)].forEach((lines) => {
          assert.ok(lines.length >= 1, source)
          lines.forEach((line) => assert.ok(!CLOSING_PUNCTUATION.test(line), source + ' -> ' + line))
          assert.strictEqual(lines.join('').replace(/\s/g, ''), source.replace(/\s/g, ''), source)
        })
      })
    })
  }
})()

;(function () {
  const items = (prefix, count) => {
    const list = []
    for (let i = 1; i <= count; i += 1) list.push(prefix + i)
    return list
  }
  const layout = (report) => {
    const source = pdfString(pdf.createQuoteReportPdf(report))
    const pageCount = (source.match(/\/Type \/Page \/Parent/g) || []).length
    const pages = []
    for (let i = 0; i < pageCount; i += 1) pages.push([])
    pdfBlocks(source).forEach((block) => {
      if (block.y < 780 && block.y > 36) pages[block.page].push(block)
    })
    return { source, pageCount, pages }
  }
  const expectedPageCount = (lines) => {
    let count = 1
    let y = 758
    lines.forEach((line, index) => {
      const section = SECTION_TITLES.indexOf(line) >= 0
      const lowest = section ? y - 22 : y
      if (index > 0 && lowest < 60) {
        count += 1
        y = 758
      }
      y -= section ? 22 : 18
    })
    return count
  }

  const onePage = layout({
    title: '买房贷款报价体检报告',
    conclusion: '结论一',
    inputs: items('输入', 8),
    costs: items('成本项', 6).map((label) => ({ label, value: '1.00 元' })),
    checks: items('核对', 10),
    assumptions: items('假设', 3)
  })
  assert.strictEqual(onePage.pages[0].length, 33)
  assert.strictEqual(onePage.pages[0][29].text, '假设说明')
  assert.strictEqual(onePage.pageCount, 1)
  assert.strictEqual(onePage.pages[0][32].text, '● 假设3')
  assert.strictEqual(onePage.pages[0][32].y, 758 - 5 * 22 - 27 * 18)

  let maxPages = 0
  for (let checks = 0; checks <= 84; checks += 1) {
    const report = {
      conclusion: '结论一',
      inputs: items('输入', 6 + Math.max(0, checks - 60)),
      costs: items('成本项', 6).map((label) => ({ label, value: '1.00 元' })),
      checks: items('核对', Math.min(checks, 60)),
      assumptions: items('假设', 3)
    }
    const result = layout(report)
    const flat = []
    result.pages.forEach((blocks, pageIndex) => {
      assert.ok(blocks.length > 0, 'checks=' + checks + ' 第 ' + (pageIndex + 1) + ' 页为空')
      assert.ok(SECTION_TITLES.indexOf(blocks[blocks.length - 1].text) < 0, 'checks=' + checks + ' 标题留在页尾')
      blocks.forEach((block, index) => {
        assert.ok(block.y >= 60 && block.y <= 758, 'checks=' + checks + ' y=' + block.y)
        if (index > 0) assert.ok(block.y < blocks[index - 1].y, 'checks=' + checks)
        flat.push(block.text)
      })
      assert.strictEqual(blocks[0].y, 758)
    })
    const expected = ['关键结论', '● 结论一', '输入参数'].concat(report.inputs.map((line) => '● ' + line))
      .concat(['成本'], report.costs.map((item) => '● ' + item.label + '：' + item.value))
      .concat(['核对项'], report.checks.length ? report.checks.map((line) => '● ' + line) : ['未填写'])
      .concat(['假设说明'], report.assumptions.map((line) => '● ' + line))
    assert.deepStrictEqual(flat, expected, 'checks=' + checks)
    assert.strictEqual(result.pageCount, expectedPageCount(expected), 'checks=' + checks)
    assertPdfStructure(result.source, result.pageCount, 'checks=' + checks)
    maxPages = Math.max(maxPages, result.pageCount)
  }
  assert.strictEqual(maxPages, 3)
})()

;(function () {
  const rows = []
  for (let i = 1; i <= 100; i += 1) rows.push(Object.assign({}, sampleRow, { label: 'R' + i }))
  const check = (summary, expectedLines, name) => {
    const source = pdfString(pdf.createSchedulePdf({ loanType: 'home', tool: 'prepay', total: rows.length, rows, summary }))
    const pageCount = (source.match(/\/Type \/Page \/Parent/g) || []).length
    assertPdfStructure(source, pageCount, name)
    const blocks = pdfBlocks(source)
    const body = blocks.filter((block) => block.x === 40 && block.y <= 724 && block.y > 36)
    const kind = (block) => (/^R\d+$/.test(block.text) ? 'row' : (block.text === '期数' ? 'header' : 'summary'))
    assert.deepStrictEqual(body.filter((block) => kind(block) === 'summary').map((block) => block.text), expectedLines, name)
    assert.deepStrictEqual(body.filter((block) => kind(block) === 'row').map((block) => block.text), rows.map((row) => row.label), name)
    const sequence = body.map(kind).filter((item, index, list) => item !== list[index - 1]).join(' ')
    assert.ok(/^(summary )?header row( header row)*$/.test(sequence), name + ' ' + sequence)
    let rowsOnFirstTablePage = -1
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      const page = body.filter((block) => block.page === pageIndex)
      assert.ok(page.length > 0, name + ' 第 ' + (pageIndex + 1) + ' 页为空')
      page.forEach((block, index) => {
        assert.ok(block.y >= 90, name + ' y=' + block.y)
        if (index > 0) assert.ok(block.y <= page[index - 1].y - 10, name + ' 行距 ' + block.text)
      })
      const pageRows = page.filter((block) => kind(block) === 'row')
      const headers = page.filter((block) => kind(block) === 'header')
      assert.strictEqual(headers.length, pageRows.length ? 1 : 0, name + ' 表头')
      if (pageRows.length && rowsOnFirstTablePage < 0) rowsOnFirstTablePage = pageRows.length
      assert.ok(blocks.some((block) => block.page === pageIndex && block.text === (pageIndex + 1) + '/' + pageCount), name + ' 页码')
      assert.ok(blocks.some((block) => block.page === pageIndex && block.y === 36), name + ' 页脚')
    }
    return { pageCount, rowsOnFirstTablePage, firstPageSummary: body.filter((block) => block.page === 0 && kind(block) === 'summary').length }
  }
  ;[0, 1, 4, 11, 16, 17, 18, 24, 30, 41, 42, 43, 44, 60, 84, 85, 130].forEach((count) => {
    const summary = []
    for (let i = 1; i <= count; i += 1) summary.push('摘要' + i + '：' + i + '.00 元')
    const result = check(summary, summary, '摘要 ' + count + ' 行')
    if (count <= 42) {
      const firstRows = 34 - Math.ceil(count * 14 / 18)
      assert.strictEqual(result.firstPageSummary, count)
      assert.strictEqual(result.rowsOnFirstTablePage, firstRows)
      assert.strictEqual(result.pageCount, 1 + Math.ceil((rows.length - firstRows) / 34))
    }
  })
  const longLine = '提前还款口径：账单应计利息已录入；后续还款计划仍按固定利率和剩余期数估算，以结清试算单为准。 违约金尚未核对，当前按 0 暂估。'
  const wrapped = []
  const wrappedExpected = []
  for (let i = 1; i <= 12; i += 1) {
    wrapped.push(longLine, '新月供' + i + '：4269.95 元')
    wrappedExpected.push(
      '提前还款口径：账单应计利息已录入；后续还款计划仍按固定利率和剩余期数估算，以结清试算单为准。 违约金尚未核对，',
      '当前按 0 暂估。',
      '新月供' + i + '：4269.95 元'
    )
  }
  check(wrapped, wrappedExpected, '折行摘要 36 行')
  check(wrapped.join('\n'), wrappedExpected, '折行摘要字符串')
})()

function assertPdfStructure(source, expectedPages, name) {
  assert.ok(source.startsWith('%PDF-1.4\n'), name)
  const tail = source.match(/\nstartxref\n(\d+)\n%%EOF$/)
  assert.ok(tail, name + ' startxref')
  const xrefAt = Number(tail[1])
  const head = source.slice(xrefAt, xrefAt + 40).match(/^xref\n0 (\d+)\n/)
  assert.ok(head, name + ' startxref -> xref')
  const size = Number(head[1])
  const entriesAt = xrefAt + head[0].length
  const offsets = []
  for (let i = 0; i < size; i += 1) {
    const entry = source.substr(entriesAt + i * 20, 20)
    assert.ok(/^\d{10} \d{5} [nf] \n$/.test(entry), name + ' xref entry ' + i)
    offsets.push(Number(entry.slice(0, 10)))
  }
  assert.strictEqual(source.substr(entriesAt, 20), '0000000000 65535 f \n', name)
  const trailer = source.slice(entriesAt + size * 20).match(/^trailer\n<< \/Size (\d+) \/Root (\d+) 0 R >>\nstartxref\n\d+\n%%EOF$/)
  assert.ok(trailer, name + ' trailer')
  assert.strictEqual(Number(trailer[1]), size, name + ' /Size')

  const bodies = []
  let cursor = source.indexOf('1 0 obj\n')
  assert.ok(cursor > 0 && cursor < 20, name)
  for (let id = 1; id < size; id += 1) {
    const header = id + ' 0 obj\n'
    assert.strictEqual(offsets[id], cursor, name + ' offset of object ' + id)
    assert.strictEqual(source.substr(cursor, header.length), header, name + ' object ' + id)
    const start = cursor + header.length
    let end
    const stream = source.slice(start, start + 40).match(/^<< \/Length (\d+) >>\nstream\n/)
    if (stream) {
      end = start + stream[0].length + Number(stream[1])
      assert.strictEqual(source.substr(end, 9), 'endstream', name + ' /Length of object ' + id)
      bodies[id] = { stream: source.slice(start + stream[0].length, end) }
      end += 9
    } else {
      end = source.indexOf('\nendobj\n', start)
      bodies[id] = { dict: source.slice(start, end) }
    }
    assert.strictEqual(source.substr(end, 8), '\nendobj\n', name + ' end of object ' + id)
    cursor = end + 8
  }
  assert.strictEqual(cursor, xrefAt, name + ' xref follows last object')

  const dict = (id) => {
    assert.ok(bodies[id] && bodies[id].dict !== undefined, name + ' dict object ' + id)
    return bodies[id].dict
  }
  const catalog = dict(Number(trailer[2]))
  assert.ok(/\/Type \/Catalog\b/.test(catalog), name + ' /Root')
  const pagesId = Number(catalog.match(/\/Pages (\d+) 0 R/)[1])
  const pages = dict(pagesId).match(/^<< \/Type \/Pages \/Kids \[([0-9 R]*)\] \/Count (\d+) >>$/)
  assert.ok(pages, name + ' /Pages')
  const kids = pages[1].split(' 0 R').map((item) => item.trim()).filter(Boolean).map(Number)
  assert.strictEqual(Number(pages[2]), kids.length, name + ' /Count')
  assert.strictEqual(kids.length, expectedPages, name + ' pages')
  const contentIds = {}
  kids.forEach((kid, index) => {
    const page = dict(kid)
    assert.ok(/\/Type \/Page\b/.test(page), name + ' page ' + index)
    assert.strictEqual(Number(page.match(/\/Parent (\d+) 0 R/)[1]), pagesId, name + ' /Parent ' + index)
    ;['F1', 'F2'].forEach((font) => {
      const fontId = Number(page.match(new RegExp('/' + font + ' (\\d+) 0 R'))[1])
      assert.ok(/\/Type \/Font\b/.test(dict(fontId)), name + ' ' + font)
    })
    const contentId = Number(page.match(/\/Contents (\d+) 0 R/)[1])
    assert.ok(bodies[contentId] && bodies[contentId].stream !== undefined, name + ' /Contents ' + index)
    assert.ok(!contentIds[contentId], name + ' /Contents reused ' + index)
    contentIds[contentId] = true
    assert.ok(bodies[contentId].stream.includes('(' + (index + 1) + '/' + kids.length + ') Tj'), name + ' /Contents order ' + index)
  })
  const descendant = Number(dict(1).match(/\/DescendantFonts \[(\d+) 0 R\]/)[1])
  const descriptor = Number(dict(descendant).match(/\/FontDescriptor (\d+) 0 R/)[1])
  assert.ok(/\/Type \/FontDescriptor\b/.test(dict(descriptor)), name + ' font descriptor')
}

;(function () {
  const rows = []
  for (let i = 1; i <= 360; i += 1) rows.push(Object.assign({}, sampleRow, { label: 'R' + i }))
  assertPdfStructure(text, 1, '单页明细')
  assertPdfStructure(pdfString(pdf.createSchedulePdf({ loanType: 'home', tool: 'payment', rows })), 11, '多页明细')
  assertPdfStructure(pdfString(pdf.createSchedulePdf({
    loanType: 'home',
    tool: 'prepay',
    startMonth: '2026-07',
    rows,
    summary: ['贷款本金：1000000.00 元', '特殊字符：()\\&<> endobj endstream', '备注😀结束']
  })), 11, '带摘要明细')
  assertPdfStructure(pdfString(pdf.createSchedulePdf({})), 1, '空明细')
  assertPdfStructure(quoteText, 1, '单页报告')
  assertPdfStructure(multiPageText, 2, '多页报告')
  assertPdfStructure(emptyReportText, 1, '空报告')
})()

console.log('pdf checks passed')
