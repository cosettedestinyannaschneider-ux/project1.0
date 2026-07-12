const test = require('node:test')
const assert = require('node:assert/strict')
const {
  REQUIRED_HEADERS,
  stringifyCsv,
  parseCsvRecords,
} = require('../bll/legalClauseImportService')
const {
  validateLegalClauseCsvText,
} = require('../bll/legalClauseValidationService')

test('法规条文 CSV 模板包含固定表头', () => {
  assert.deepEqual(REQUIRED_HEADERS, [
    '分类',
    '法规名称',
    '文号/标准号',
    '条款号',
    '条文内容',
    '关键词',
    '官方来源URL',
    '发布机关',
    '施行日期',
    '现行状态',
    '备注',
  ])
})

test('法规条文 CSV 解析支持逗号和双引号转义', () => {
  const csv = stringifyCsv([{
    分类: '消防安全',
    法规名称: '中华人民共和国消防法',
    '文号/标准号': '主席令第二十九号',
    条款号: '第二十八条',
    条文内容: '不得占用、堵塞、封闭疏散通道，安全出口。',
    关键词: '消防通道,安全出口',
    官方来源URL: 'https://www.gov.cn/example',
    发布机关: '全国人民代表大会常务委员会',
    施行日期: '2021-04-29',
    现行状态: '现行有效',
    备注: '包含逗号和“引号”的测试',
  }])

  const records = parseCsvRecords(csv)
  assert.equal(records.length, 1)
  assert.equal(records[0].分类, '消防安全')
  assert.equal(records[0].关键词, '消防通道,安全出口')
  assert.equal(records[0].备注, '包含逗号和“引号”的测试')
})

test('法规条文 CSV 缺少必填表头时拒绝解析', () => {
  assert.throws(
    () => parseCsvRecords('"分类","法规名称"\n"消防安全","中华人民共和国消防法"'),
    /CSV 缺少必填表头/
  )
})

test('法规条文 CSV 校验会阻断 local 来源和重复条款', () => {
  const row = {
    分类: '消防安全',
    法规名称: '中华人民共和国消防法',
    '文号/标准号': '主席令第二十九号',
    条款号: '第二十八条',
    条文内容: '任何单位、个人不得占用、堵塞、封闭疏散通道、安全出口。',
    关键词: '消防通道,安全出口',
    官方来源URL: 'local://fire-law',
    发布机关: '全国人民代表大会常务委员会',
    施行日期: '2021-04-29',
    现行状态: '现行有效',
    备注: '',
  }

  const summary = validateLegalClauseCsvText(stringifyCsv([row, row]))
  assert.equal(summary.passed, false)
  assert.ok(summary.issues.some((issue) => issue.field === '官方来源URL'))
  assert.ok(summary.issues.some((issue) => issue.field === '重复条款'))
})

test('法规条文 CSV 短条文只产生 warning', () => {
  const csv = stringifyCsv([{
    分类: '消防安全',
    法规名称: '中华人民共和国消防法',
    '文号/标准号': '主席令第二十九号',
    条款号: '目录',
    条文内容: '附录',
    关键词: '消防',
    官方来源URL: 'https://flk.npc.gov.cn/example',
    发布机关: '全国人民代表大会常务委员会',
    施行日期: '2021-04-29',
    现行状态: '现行有效',
    备注: '',
  }])

  const summary = validateLegalClauseCsvText(csv)
  assert.equal(summary.passed, true)
  assert.equal(summary.warning_count, 1)
})

test('国家标准现行状态与法律法规现行有效状态均可通过校验', () => {
  const base = {
    分类: '消防安全', 法规名称: '建筑消防设施的维护管理', '文号/标准号': 'GB 25201-2010',
    条款号: '4.5', 条文内容: '建筑消防设施投入使用后，应处于正常工作状态。', 关键词: '消防设施',
    官方来源URL: 'https://openstd.samr.gov.cn/example', 发布机关: '国家市场监督管理总局',
    施行日期: '2011-03-01', 备注: '',
  }
  assert.equal(validateLegalClauseCsvText(stringifyCsv([{ ...base, 现行状态: '现行' }])).passed, true)
  assert.equal(validateLegalClauseCsvText(stringifyCsv([{ ...base, 现行状态: '现行有效' }])).passed, true)
})

test('未知的现行状态会在导入前校验阶段被拒绝', () => {
  const csv = stringifyCsv([{
    分类: '消防安全', 法规名称: '测试标准', '文号/标准号': 'GB TEST-2026', 条款号: '1',
    条文内容: '消防设施应保持正常工作状态。', 关键词: '消防设施',
    官方来源URL: 'https://openstd.samr.gov.cn/example', 发布机关: '国家市场监督管理总局',
    施行日期: '2026-01-01', 现行状态: '仍然有效', 备注: '',
  }])
  const summary = validateLegalClauseCsvText(csv)
  assert.equal(summary.passed, false)
  assert.ok(summary.issues.some((issue) => issue.field === '现行状态'))
})
