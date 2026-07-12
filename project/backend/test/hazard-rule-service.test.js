const test = require('node:test')
const assert = require('node:assert/strict')

const hazardRuleDal = require('../dal/hazardRuleDal')
const knowledgeCategoryDal = require('../dal/knowledgeCategoryDal')
const {
  hazardRuleService,
  HAZARD_RULE_SEED_PACK,
} = require('../bll/hazardRuleService')

const originalMethods = []
const patch = (target, method, implementation) => {
  originalMethods.push([target, method, target[method]])
  target[method] = implementation
}

const restorePatches = () => {
  while (originalMethods.length) {
    const [target, method, original] = originalMethods.pop()
    target[method] = original
  }
}

const createRulePayload = (overrides = {}) => ({
  name: '高处作业未采取防坠措施',
  category_id: 4,
  hazard_level: '疑似重大隐患',
  visible_fact_keywords: '高处作业,安全带,临边',
  trigger_condition: '现场可见高处作业人员未使用安全带或临边缺少防护。',
  required_evidence: '图片能显示作业高度、临边位置和防坠措施缺失。',
  image_evidence_supported: true,
  insufficient_evidence_level: '疑似重大隐患',
  rectification_template: '暂停高处作业，补齐防坠措施并复核。',
  is_active: true,
  clause_ids: [11],
  ...overrides,
})

const createRuleRecord = (overrides = {}) => ({
  id: 9,
  name: '高处作业未采取防坠措施',
  category_id: 4,
  category_name: '建筑施工安全',
  hazard_level: '疑似重大隐患',
  visible_fact_keywords: '高处作业,安全带,临边',
  trigger_condition: '现场可见高处作业人员未使用安全带或临边缺少防护。',
  required_evidence: '图片能显示作业高度、临边位置和防坠措施缺失。',
  image_evidence_supported: true,
  insufficient_evidence_level: '疑似重大隐患',
  rectification_template: '暂停高处作业，补齐防坠措施并复核。',
  is_active: true,
  status: 'active',
  clause_ref_count: 1,
  clause_refs: [{ clause_id: 11, source_title: '建筑施工高处作业安全技术规范' }],
  ...overrides,
})

test('重大和疑似重大隐患规则启用时必须关联已校验条文', async () => {
  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 4, name: '建筑施工安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [])

  try {
    await assert.rejects(
      () => hazardRuleService.create(createRulePayload({ clause_ids: [] })),
      /必须关联已校验法规条文/
    )
  } finally {
    restorePatches()
  }
})

test('规则只能关联 verified 且现行有效的正式条文', async () => {
  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 4, name: '建筑施工安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [{ id: 11 }])

  try {
    await assert.rejects(
      () => hazardRuleService.create(createRulePayload({ clause_ids: [11, 12] })),
      /异常条款 ID：12/
    )
  } finally {
    restorePatches()
  }
})

test('未启用的重大规则允许先保存为草稿，后续补充依据后再启用', async () => {
  let createdPayload = null
  let createdClauseIds = null

  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 4, name: '建筑施工安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [])
  patch(hazardRuleDal, 'create', async (payload, clauseIds) => {
    createdPayload = payload
    createdClauseIds = clauseIds
    return 3
  })
  patch(hazardRuleDal, 'findById', async () => createRuleRecord({
    id: 3,
    category_id: 4,
    hazard_level: '疑似重大隐患',
    is_active: false,
    clause_refs: [],
  }))

  try {
    const created = await hazardRuleService.create(createRulePayload({
      category_id: 4,
      hazard_level: '疑似重大隐患',
      is_active: false,
      insufficient_evidence_level: '需人工复核',
      clause_ids: [],
    }))
    assert.equal(created.id, 3)
    assert.equal(createdPayload.is_active, false)
    assert.deepEqual(createdClauseIds, [])
    assert.deepEqual(created.clause_ids, [])
  } finally {
    restorePatches()
  }
})
test('启用既有重大规则时会再次校验条文依据', async () => {
  patch(hazardRuleDal, 'findById', async () => createRuleRecord({ clause_refs: [] }))

  try {
    await assert.rejects(
      () => hazardRuleService.setActive({ id: 9, is_active: true }),
      /必须关联已校验法规条文/
    )
  } finally {
    restorePatches()
  }
})

test('规则种子重复导入时按 seed_key 更新而不是重复创建', async () => {
  const categories = [
    { id: 5, name: '消防安全' },
    { id: 4, name: '建筑施工安全' },
    { id: 8, name: '工贸行业安全' },
    { id: 6, name: '特种设备安全' },
  ]
  let createCount = 0
  let updateCount = 0
  const exactSeedClauses = [
    { id: 31, source_title: '中华人民共和国消防法', source_code: '中华人民共和国主席令第八十一号', clause_no: '第二十八条' },
    { id: 32, source_title: '中华人民共和国消防法', source_code: '中华人民共和国主席令第八十一号', clause_no: '第六十条' },
    { id: 33, source_title: '中华人民共和国消防法', source_code: '中华人民共和国主席令第八十一号', clause_no: '第十六条' },
    { id: 44, source_title: '中华人民共和国安全生产法', source_code: '中华人民共和国主席令第八十八号', clause_no: '第四十五条' },
    { id: 45, source_title: '中华人民共和国安全生产法', source_code: '中华人民共和国主席令第八十八号', clause_no: '第五十七条' },
    { id: 34, source_code: 'GB 46034-2025', clause_no: '6.2.3.16' },
    { id: 35, source_code: 'GB 46034-2025', clause_no: '6.2.3.13.1' },
    { id: 36, source_code: 'GB 46034-2025', clause_no: '6.2.3.13.2' },
    { id: 37, source_code: 'GB 46034-2025', clause_no: '6.2.3.12.1' },
    { id: 38, source_code: 'GB 46034-2025', clause_no: '6.2.3.12.2' },
    { id: 39, source_code: 'GB 46768-2025', clause_no: '4.2.1' },
    { id: 40, source_code: 'GB 46768-2025', clause_no: '5.2.1' },
    { id: 41, source_code: 'GB 46768-2025', clause_no: '5.8.2' },
    { id: 42, source_code: 'GB 46768-2025', clause_no: '5.10.1' },
    { id: 43, source_code: 'GB 45067-2024', clause_no: '4.1' },
  ]
  const expectedActiveSeeds = HAZARD_RULE_SEED_PACK.filter((seed) => seed.primary_clause_selectors.length > 0).length

  patch(knowledgeCategoryDal, 'findAll', async () => categories)
  patch(hazardRuleDal, 'findVerifiedClausesBySelectors', async () => exactSeedClauses)
  patch(hazardRuleDal, 'findBySeedKey', async () => null)
  patch(hazardRuleDal, 'create', async () => {
    createCount += 1
    return createCount
  })

  try {
    const first = await hazardRuleService.importSeedPack()
    assert.equal(first.created_rules, expectedActiveSeeds)
    assert.equal(first.skipped_without_clause, first.total_rules - expectedActiveSeeds)
    assert.equal(createCount, expectedActiveSeeds)
  } finally {
    restorePatches()
  }

  patch(knowledgeCategoryDal, 'findAll', async () => categories)
  patch(hazardRuleDal, 'findVerifiedClausesBySelectors', async () => exactSeedClauses)
  patch(hazardRuleDal, 'findBySeedKey', async (seedKey) => createRuleRecord({ id: seedKey.length, seed_key: seedKey }))
  patch(hazardRuleDal, 'updateById', async () => { updateCount += 1 })
  patch(hazardRuleDal, 'setActive', async () => {})
  patch(hazardRuleDal, 'create', async () => { createCount += 1 })

  try {
    const second = await hazardRuleService.importSeedPack()
    assert.equal(second.updated_rules, expectedActiveSeeds)
    assert.equal(second.skipped_without_clause, second.total_rules - expectedActiveSeeds)
    assert.equal(second.created_rules, 0)
    assert.equal(updateCount, expectedActiveSeeds)
  } finally {
    restorePatches()
  }
})

test('规则保存时保留条文主依据和补充依据类型', async () => {
  let createdClauseRefs = null
  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 5, name: '消防安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [{ id: 101 }, { id: 102 }])
  patch(hazardRuleDal, 'create', async (payload, clauseRefs) => {
    createdClauseRefs = clauseRefs
    return 88
  })
  patch(hazardRuleDal, 'findById', async () => createRuleRecord({
    id: 88,
    category_id: 5,
    clause_refs: [
      { clause_id: 101, basis_type: 'primary', note: '直接判定条款', source_title: '测试标准' },
      { clause_id: 102, basis_type: 'supporting', note: '管理依据', source_title: '测试法律' },
    ],
  }))

  try {
    const created = await hazardRuleService.create(createRulePayload({
      category_id: 5,
      hazard_level: '一般隐患',
      clause_refs: [
        { clause_id: 101, basis_type: 'primary', note: '直接判定条款' },
        { clause_id: 102, basis_type: 'supporting', note: '管理依据' },
      ],
    }))

    assert.equal(created.id, 88)
    assert.deepEqual(createdClauseRefs, [
      { clause_id: 101, basis_type: 'primary', note: '直接判定条款' },
      { clause_id: 102, basis_type: 'supporting', note: '管理依据' },
    ])
    assert.equal(created.clause_refs[0].basis_type, 'primary')
    assert.equal(created.clause_refs[1].basis_type, 'supporting')
  } finally {
    restorePatches()
  }
})
test('图片独立判断规则不能绑定产品技术或定义条款类型', async () => {
  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 4, name: '建筑施工安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [{ id: 11 }])
  try {
    await assert.rejects(
      () => hazardRuleService.create(createRulePayload({
        evidence_mode: 'image_only',
        clause_type: '产品技术要求',
      })),
      /只有现场直接义务条款|必须使用现场直接义务条款/
    )
  } finally {
    restorePatches()
  }
})

test('需要量测或台账的规则不能配置为图片独立判断', async () => {
  patch(knowledgeCategoryDal, 'findById', async () => ({ id: 4, name: '建筑施工安全' }))
  patch(hazardRuleDal, 'findVerifiedClausesByIds', async () => [{ id: 11 }])
  try {
    await assert.rejects(
      () => hazardRuleService.create(createRulePayload({
        evidence_mode: 'image_only',
        measurement_required: true,
      })),
      /需要量测或台账的规则不能配置为图片独立判断/
    )
  } finally {
    restorePatches()
  }
})