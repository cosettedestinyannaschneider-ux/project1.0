const test = require('node:test')
const assert = require('node:assert/strict')
const { SUPPLEMENTAL_RULES } = require('../scripts/import-supplemental-rules-2026-07-12')
const { OCR_VERIFIED_RULES } = require('../scripts/import-ocr-verified-rules-2026-07-13')
const { FIRE_PPE_RULES } = require('../scripts/import-fire-ppe-rules-2026-07-13')

const ALL_RULES = [...SUPPLEMENTAL_RULES, ...OCR_VERIFIED_RULES, ...FIRE_PPE_RULES]

test('强制标准补充规则的 seed_key 唯一且均有主依据', () => {
  const keys = ALL_RULES.map((rule) => rule.seed_key)
  assert.equal(new Set(keys).size, keys.length)
  ALL_RULES.forEach((rule) => {
    assert.ok(rule.seed_key)
    assert.ok(rule.name)
    assert.ok(rule.required_keywords)
    assert.ok(rule.clauses.some((clause) => clause.basis_type === 'primary'))
  })
})

test('需要标签、介质或粉尘性质确认的规则不能声明图片可独立判断', () => {
  const contextDependentKeys = new Set([
    'industrial_pipe_identification_missing',
    'construction_ppe_not_provided',
    'hazardous_chemical_incompatible_storage',
    'dust_explosion_warning_sign_missing',
    'dust_hot_work_control_missing',
  ])
  ALL_RULES
    .filter((rule) => contextDependentKeys.has(rule.seed_key))
    .forEach((rule) => assert.equal(rule.image_evidence_supported, false, rule.seed_key))
})

test('本批规则不直接输出重大或疑似重大隐患结论', () => {
  ALL_RULES.forEach((rule) => {
    assert.notEqual(rule.hazard_level, '重大隐患')
    assert.notEqual(rule.hazard_level, '疑似重大隐患')
  })
})

test('图片可判断规则仍要求对象、场景和异常状态组合命中', () => {
  ALL_RULES
    .filter((rule) => rule.image_evidence_supported)
    .forEach((rule) => {
      const groups = String(rule.required_keywords).split(',').filter(Boolean)
      assert.ok(groups.length >= 2, `${rule.seed_key} 缺少组合关键词组`)
      assert.ok(rule.required_evidence.includes('图片'), `${rule.seed_key} 缺少图片证据边界`)
    })
})

test('消防设施台账和 PPE 适配规则默认只能进入人工复核路径', () => {
  FIRE_PPE_RULES.forEach((rule) => {
    assert.equal(rule.image_evidence_supported, false, rule.seed_key)
    assert.equal(rule.hazard_level, '需人工复核', rule.seed_key)
  })
})
