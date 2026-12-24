function pad10(value) {
  var s = String(value)
  while (s.length < 10) s = '0' + s
  return s
}

function toArrayBuffer(input) {
  var buffer = new ArrayBuffer(input.length)
  var view = new Uint8Array(buffer)
  for (var i = 0; i < input.length; i += 1) {
    view[i] = input.charCodeAt(i) & 255
  }
  return buffer
}

function escapePdfText(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function hex4(value) {
  var s = value.toString(16).toUpperCase()
  while (s.length < 4) s = '0' + s
  return s
}

function pdfText(value) {
  var s = String(value === undefined || value === null ? '' : value)
  var hex = ''
  for (var i = 0; i < s.length; i += 1) {
    hex += hex4(s.charCodeAt(i))
  }
  return '<' + hex + '>'
}

// 代理对（emoji、扩展区汉字）在 UniGB-UCS2-H 里没有映射，整体换成 '?'。
var SURROGATE_PATTERN = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g

// 一行文字拆成 ASCII 段和非 ASCII 段：ASCII（金额、百分号、页码、英文）用 Helvetica（F2），
// 其余用 STSong-Light（F1）。同一个 BT 里切换字体，前进宽度由阅读器按各自字体度量计算，不用手算 x。
function textLine(size, x, y, text) {
  var source = String(text === undefined || text === null ? '' : text).replace(SURROGATE_PATTERN, '?')
  var runs = source.match(/[\x20-\x7E]+|[^\x20-\x7E]+/g) || ['']
  var ops = ''
  for (var i = 0; i < runs.length; i += 1) {
    var ascii = /^[\x20-\x7E]*$/.test(runs[i])
    ops += (i ? ' ' : '') + '/F' + (ascii ? '2 ' : '1 ') + size + ' Tf ' + (i ? '' : x + ' ' + y + ' Td ') +
      (ascii ? '(' + escapePdfText(runs[i]) + ')' : pdfText(runs[i])) + ' Tj'
  }
  return 'BT ' + ops + ' ET\n'
}

function compactAmount(value) {
  return String(value === undefined || value === null ? '' : value).replace(/,/g, '')
}

function row(y, values) {
  return textLine(9, 40, y, values[0]) +
    textLine(9, 122, y, compactAmount(values[1])) +
    textLine(9, 222, y, compactAmount(values[2])) +
    textLine(9, 322, y, compactAmount(values[3])) +
    textLine(9, 422, y, compactAmount(values[4]))
}

function loanTypeLabel(value) {
  if (value === 'car') return '车贷'
  if (value === 'home') return '房贷'
  return value || '-'
}

function toolLabel(value) {
  var labels = {
    payment: '算月供',
    combo: '组合贷',
    budget: '反推本金',
    balloon: '尾款贷',
    prepay: '提前还款',
    lpr: 'LPR情景'
  }
  return labels[value] || value || '-'
}

function pageContent(options, rows, pageIndex, pageCount, summary, summaryOnly) {
  var content = ''
  content += textLine(16, 40, 800, '云鑫真实贷款计算器')
  content += textLine(10, 40, 780, '还款明细')
  content += textLine(9, 40, 760, '贷款类型：' + loanTypeLabel(options.loanType))
  content += textLine(9, 140, 760, '工具：' + (safeReportText(options.toolLabel, 20) || toolLabel(options.tool)))
  content += textLine(9, 250, 760, '合计：')
  content += textLine(9, 280, 760, options.total || rows.length)
  content += textLine(9, 306, 760, '期')
  content += textLine(9, 40, 744, '首期：')
  content += textLine(9, 68, 744, options.startMonth || '-')
  content += textLine(9, 140, 744, '页码：')
  content += textLine(9, 168, 744, (pageIndex + 1) + '/' + pageCount)
  // 首页先印测算摘要（本金、利率、总利息等），表格整体下移。
  var lines = summary || []
  for (var s = 0; s < lines.length; s += 1) {
    content += textLine(9, 40, 724 - s * SUMMARY_LINE_HEIGHT, lines[s])
  }
  var footer = textLine(8, 40, 36, '本文件由小程序本地生成，测算结果仅供参考。')
  if (summaryOnly) return content + footer
  var offset = lines.length * SUMMARY_LINE_HEIGHT
  // 没设首期年月时第一列是期序号 1、2、3，表头跟着写“期数”。
  content += textLine(9, 40, 716 - offset, options.startMonth ? '月份' : '期数')
  content += textLine(9, 122, 716 - offset, '还款')
  content += textLine(9, 222, 716 - offset, '本金')
  content += textLine(9, 322, 716 - offset, '利息')
  content += textLine(9, 422, 716 - offset, '余额')
  content += '0.82 w 40 ' + (706 - offset) + ' m 540 ' + (706 - offset) + ' l S\n'

  var y = 688 - offset
  for (var i = 0; i < rows.length; i += 1) {
    content += row(y, [
      rows[i].label,
      rows[i].payment,
      rows[i].principal,
      rows[i].interest,
      rows[i].balance
    ])
    y -= 18
  }

  return content + footer
}

function createPdfDocument(pageContents) {
  pageContents = Array.isArray(pageContents) && pageContents.length ? pageContents : ['']
  var objects = []
  var pageIds = []

  objects[1] = '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [2 0 R] >>'
  objects[2] = '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 5 >> /FontDescriptor 3 0 R >>'
  objects[3] = '<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 660 /StemV 80 >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  objects[5] = ''

  for (var p = 0; p < pageContents.length; p += 1) {
    var content = pageContents[p]
    var contentId = objects.length
    objects[contentId] = '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream'

    var pageId = objects.length
    objects[pageId] = '<< /Type /Page /Parent 5 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 1 0 R /F2 4 0 R >> >> /Contents ' + contentId + ' 0 R >>'
    pageIds.push(pageId)
  }

  objects[5] = '<< /Type /Pages /Kids [' + pageIds.map(function (id) { return id + ' 0 R' }).join(' ') + '] /Count ' + pageIds.length + ' >>'
  var catalogId = objects.length
  objects[catalogId] = '<< /Type /Catalog /Pages 5 0 R >>'

  var pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  var offsets = [0]
  for (var id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length
    pdf += id + ' 0 obj\n' + objects[id] + '\nendobj\n'
  }

  var xref = pdf.length
  pdf += 'xref\n0 ' + objects.length + '\n'
  pdf += '0000000000 65535 f \n'
  for (var x = 1; x < objects.length; x += 1) {
    pdf += pad10(offsets[x]) + ' 00000 n \n'
  }
  pdf += 'trailer\n<< /Size ' + objects.length + ' /Root ' + catalogId + ' 0 R >>\n'
  pdf += 'startxref\n' + xref + '\n%%EOF'

  return toArrayBuffer(pdf)
}

var SUMMARY_LINE_HEIGHT = 14
var SUMMARY_LINES_PER_PAGE = 42

function summaryLines(value) {
  var source = Array.isArray(value) ? value : String(value === undefined || value === null ? '' : value).split('\n')
  var lines = []
  for (var i = 0; i < source.length; i += 1) {
    lines = lines.concat(wrapReportText(source[i], 54))
  }
  return lines
}

function createSchedulePdf(options) {
  options = options || {}
  var rows = options.rows || []
  var rowsPerPage = 34
  var summary = summaryLines(options.summary)
  var layouts = []
  var summaryAt = 0
  var rowAt = 0

  do {
    var lines = summary.slice(summaryAt, summaryAt + SUMMARY_LINES_PER_PAGE)
    summaryAt += lines.length
    var summaryOnly = summaryAt < summary.length
    var capacity = summaryOnly ? 0 : rowsPerPage - Math.ceil(lines.length * SUMMARY_LINE_HEIGHT / 18)
    layouts.push({ summary: lines, rows: rows.slice(rowAt, rowAt + capacity), summaryOnly: summaryOnly })
    rowAt += capacity
  } while (summaryAt < summary.length || rowAt < rows.length)

  var pages = []
  for (var p = 0; p < layouts.length; p += 1) {
    pages.push(pageContent(options, layouts[p].rows, p, layouts.length, layouts[p].summary, layouts[p].summaryOnly))
  }

  return createPdfDocument(pages)
}

function safeReportText(value, maxLength) {
  if (value === undefined || value === null) return ''
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(SURROGATE_PATTERN, '?')
    .trim()
    .slice(0, maxLength)
}

// 换行宽度按“全角字 = 1、ASCII = 0.5”估算；切点落在数字/百分比/英文中间时退回到这一段开头。
var NO_BREAK_PATTERN = /[0-9A-Za-z.,%+\-\/≥≤]/
var LINE_START_FORBIDDEN = /[，。；：、！？）》」』】”’,.;:!?)%]/

function charWidth(char) {
  return char >= ' ' && char <= '~' ? 0.5 : 1
}

function wrapSourceLine(source, maxWidth, lines) {
  while (source) {
    var width = 0
    var cut = 0
    while (cut < source.length && width + charWidth(source.charAt(cut)) <= maxWidth) {
      width += charWidth(source.charAt(cut))
      cut += 1
    }
    if (cut >= source.length) {
      lines.push(source)
      return
    }
    var start = cut
    if (NO_BREAK_PATTERN.test(source.charAt(cut)) && NO_BREAK_PATTERN.test(source.charAt(cut - 1))) {
      while (start > 0 && NO_BREAK_PATTERN.test(source.charAt(start - 1))) start -= 1
    }
    // 整段比一行还长时只能硬切。
    if (start > 0) cut = start
    if (cut === 0) cut = 1
    for (var merged = 0; merged < 2 && LINE_START_FORBIDDEN.test(source.charAt(cut)); merged += 1) cut += 1
    lines.push(source.slice(0, cut).replace(/\s+$/, ''))
    source = source.slice(cut).replace(/^\s+/, '')
  }
}

function wrapReportText(value, maxWidth) {
  var text = safeReportText(value, 480)
  if (!text) return []
  var sourceLines = text.split('\n')
  var lines = []

  for (var i = 0; i < sourceLines.length; i += 1) {
    var source = sourceLines[i].trim()
    if (source) wrapSourceLine(source, maxWidth, lines)
  }
  return lines
}

function reportTextList(value, maxItems) {
  var source = Array.isArray(value) ? value : [value]
  var result = []
  for (var i = 0; i < source.length && result.length < maxItems; i += 1) {
    var text = safeReportText(source[i], 240)
    if (text) result.push(text)
  }
  return result
}

function reportCostList(value) {
  var result = []
  var i
  if (Array.isArray(value)) {
    for (i = 0; i < value.length && result.length < 60; i += 1) {
      var item = value[i]
      if (item && typeof item === 'object') {
        var label = safeReportText(item.label, 60)
        var amount = safeReportText(item.value, 80)
        if (label || amount) result.push((label || '成本') + '：' + (amount || '—'))
      } else {
        var text = safeReportText(item, 160)
        if (text) result.push(text)
      }
    }
    return result
  }

  if (value && typeof value === 'object') {
    var keys = Object.keys(value)
    for (i = 0; i < keys.length && result.length < 60; i += 1) {
      var key = safeReportText(keys[i], 60)
      var itemValue = safeReportText(value[keys[i]], 80)
      if (key || itemValue) result.push((key || '成本') + '：' + (itemValue || '—'))
    }
  }
  return result
}

function addReportSection(lines, title, values) {
  lines.push({ type: 'section', text: title })
  if (!values.length) {
    lines.push({ type: 'body', text: '未填写' })
    return
  }
  for (var i = 0; i < values.length; i += 1) {
    var wrapped = wrapReportText(values[i], 42)
    for (var j = 0; j < wrapped.length; j += 1) {
      // '●'（U+25CF）在 UniGB-UCS2-H 有映射；续行用全角空格占同样宽度，文字左对齐。
      lines.push({ type: 'body', text: (j === 0 ? '● ' : '\u3000 ') + wrapped[j] })
    }
  }
}

function buildReportLines(report) {
  report = report || {}
  var lines = []
  addReportSection(lines, '关键结论', reportTextList(report.conclusion || report.summary, 4))
  var inputs = reportTextList(report.inputs, 30)
  if (inputs.length) addReportSection(lines, '输入参数', inputs)
  addReportSection(lines, '成本', reportCostList(report.costs || report.amounts))
  addReportSection(lines, '核对项', reportTextList(report.checks, 60))
  addReportSection(lines, '假设说明', reportTextList(report.assumptions || report.assumption, 20))
  return lines
}

var REPORT_TOP_Y = 758
var REPORT_BOTTOM_Y = 60

function reportLineHeight(line) {
  return line.type === 'section' ? 22 : 18
}

function paginateReportLines(lines) {
  var pages = [[]]
  var y = REPORT_TOP_Y
  for (var i = 0; i < lines.length; i += 1) {
    var lowest = lines[i].type === 'section' ? y - reportLineHeight(lines[i]) : y
    if (pages[pages.length - 1].length && lowest < REPORT_BOTTOM_Y) {
      pages.push([])
      y = REPORT_TOP_Y
    }
    pages[pages.length - 1].push(lines[i])
    y -= reportLineHeight(lines[i])
  }
  return pages
}

function quoteReportPageContent(title, lines, pageIndex, pageCount) {
  var content = ''
  var pageTitle = title + (pageIndex > 0 ? '（续）' : '')
  content += textLine(16, 40, 800, pageTitle)
  content += textLine(8, 40, 782, '云鑫真实贷款计算器 | 本地测算报告')
  content += textLine(8, 450, 782, '页码：' + (pageIndex + 1) + '/' + pageCount)

  var y = REPORT_TOP_Y
  for (var i = 0; i < lines.length; i += 1) {
    var line = lines[i]
    var isSection = line.type === 'section'
    content += textLine(isSection ? 10 : 9, isSection ? 40 : 54, y, line.text)
    y -= reportLineHeight(line)
  }

  content += textLine(8, 40, 36, '本报告由小程序本地生成，测算结果仅供参考。')
  return content
}

function createQuoteReportPdf(report) {
  report = report || {}
  var title = safeReportText(report.title, 80) || '贷款测算报告'
  var pageLines = paginateReportLines(buildReportLines(report))
  var pages = []

  for (var i = 0; i < pageLines.length; i += 1) {
    pages.push(quoteReportPageContent(title, pageLines[i], i, pageLines.length))
  }

  return createPdfDocument(pages)
}

module.exports = {
  createSchedulePdf: createSchedulePdf,
  createQuoteReportPdf: createQuoteReportPdf
}
