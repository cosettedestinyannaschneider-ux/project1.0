const test = require('node:test')
const assert = require('node:assert/strict')

const hazardRuleDal = require('../dal/hazardRuleDal')
const knowledgeClauseDal = require('../dal/knowledgeClauseDal')
const {
  hazardAssessmentService,
  normalizeFactExtraction,
  mergeAdvisoryAnalysis,
  evaluateClauseCandidate,
} = require('../bll/hazardAssessmentService')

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

test.afterEach(() => {
  restorePatches()
})

test('无关图片会被场景门控拒绝并禁止生成正式报告', async () => {
  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'unrelated',
      scene_reason: '图片为动漫角色，与安全生产检查无关',
      can_continue_assessment: false,
      visible_facts: ['动漫人物'],
      image_facts: [{ image_id: 1, visible_facts: ['动漫人物'] }],
    }),
  })

  assert.equal(result.report_allowed, false)
  assert.equal(result.hazard_level, '非业务图片')
  assert.equal(result.confidence_level, 'non_business')
  assert.equal(result.analysis_basis_type, 'non_business')
  assert.equal(result.report_block_reason, '图片为动漫角色，与安全生产检查无关')
})

test('没有启用规则但命中本地条文时返回中可信结果', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => ([{
    id: 101,
    knowledge_id: 201,
    source_title: '测试法规',
    source_code: 'GB TEST-2026',
    clause_no: '第1条',
    content: '配电箱周围不得堆放影响操作和散热的杂物。',
    match_keyword: '配电箱',
    keywords: '配电箱 杂物',
  }]))

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    prompt: '请分析配电箱旁堆放杂物是否存在风险',
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      visible_facts: ['现场配电箱旁堆放杂物'],
      image_facts: [{ image_id: 1, visible_facts: ['现场配电箱旁堆放杂物'], suggested_keywords: ['配电箱'] }],
    }),
  })

  assert.equal(result.report_allowed, true)
  assert.equal(result.confidence_level, 'medium')
  assert.equal(result.analysis_basis_type, 'local_clause')
  assert.equal(result.items[0].confidence_level, 'medium')
  assert.equal(result.items[0].analysis_basis_type, 'local_clause')
  assert.equal(result.items[0].matched_rules.length, 0)
  assert.equal(result.legal_refs[0].knowledge_clause_id, 101)
})

test('命中启用规则且图片证据充分时返回高可信结果', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 7,
    name: '消防通道堵塞',
    hazard_level: '一般隐患',
    visible_fact_keywords: '消防通道,堵塞,堆放',
    trigger_condition: '现场可见消防通道被物品堵塞。',
    required_evidence: '图片可见消防通道标识和堵塞状态。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即清理占用物，保持消防通道畅通。',
    clause_refs: [{
      clause_id: 11,
      knowledge_id: 3,
      source_title: '中华人民共和国消防法',
      source_code: '主席令第二十九号',
      clause_no: '第二十八条',
      content: '任何单位、个人不得占用、堵塞、封闭疏散通道、安全出口、消防车通道。',
    }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      visible_facts: ['消防通道堆放纸箱造成堵塞'],
      image_facts: [{ image_id: 1, visible_facts: ['消防通道堆放纸箱造成堵塞'], suggested_keywords: ['消防通道', '堵塞'] }],
    }),
  })

  assert.equal(result.report_allowed, true)
  assert.equal(result.confidence_level, 'high')
  assert.equal(result.analysis_basis_type, 'local_rule')
  assert.equal(result.items[0].hazard_level, '一般隐患')
  assert.equal(result.items[0].matched_rules[0].id, 7)
  assert.equal(result.legal_refs[0].knowledge_clause_id, 11)
})

test('无规则且无本地条文时返回低可信 AI 兜底占位', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    prompt: '请分析现场杂乱堆放问题',
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      visible_facts: ['现场存在杂乱堆放，但无法识别具体设施类型'],
      image_facts: [{ image_id: 1, visible_facts: ['现场存在杂乱堆放，但无法识别具体设施类型'], suggested_keywords: ['堆放'] }],
    }),
  })

  assert.equal(result.report_allowed, true)
  assert.equal(result.confidence_level, 'low')
  assert.equal(result.analysis_basis_type, 'ai_fallback')
  assert.equal(result.items[0].confidence_level, 'low')
  assert.equal(result.items[0].analysis_basis_type, 'ai_fallback')
  assert.match(result.items[0].basis, /低可信 AI 参考|未找到本地启用规则/)
})

test('AI 建议关键词不能单独触发高可信正式规则', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 4,
    name: '灭火器缺失或配置异常',
    hazard_level: '一般隐患',
    visible_fact_keywords: '灭火器,缺失,压力不足,过期,配置不足',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '补齐灭火器并检查压力。',
    clause_refs: [{
      clause_id: 44,
      source_title: '公众聚集场所投入使用营业消防安全检查规则',
      source_code: 'GB 46034-2025',
      clause_no: '6.2.3.16',
      content: '灭火器配置应符合要求。',
    }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['蓝色电机皮带轮裸露且设备底部存在积水'],
        suggested_keywords: ['灭火器缺失或配置异常'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'low')
  assert.equal(result.analysis_basis_type, 'ai_fallback')
  assert.equal(result.items[0].matched_rules.length, 0)
})

test('说明性范围和术语条款不能作为中可信现场判定依据', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [{
    id: 9001,
    source_title: '特种设备重大事故隐患判定准则',
    source_code: 'GB 45067-2024',
    clause_no: '1',
    content: '1 范围 本文件规定了特种设备重大事故隐患的术语和定义、判定准则。',
    match_keyword: '特种设备安全',
  }])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    enterprise: { industry: '特种设备安全' },
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['皮带传动装置未设置防护罩'],
        suggested_keywords: ['机械防护'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'low')
  assert.equal(result.items[0].legal_refs.length, 0)
})

test('确定可见事实会移除同一对象的相反不确定描述', () => {
  const result = normalizeFactExtraction(JSON.stringify({
    scene_status: 'related',
    can_continue_assessment: true,
    image_facts: [{
      image_id: 1,
      visible_facts: ['施工人员未佩戴安全帽'],
      uncertain_points: ['无法确认该人员是否佩戴安全帽', '无法确认其具体作业内容'],
    }],
  }), 1)

  assert.deepEqual(result.image_facts[0].uncertain_points, ['无法确认其具体作业内容'])
})

test('单张图片建议关键词会参与本地条文兜底检索', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async ({ keywords }) => {
    assert.ok(keywords.includes('头部防护'))
    return [{
      id: 2811,
      knowledge_id: 2001,
      source_title: '中华人民共和国安全生产法',
      source_code: '中华人民共和国主席令第八十八号',
      clause_no: '第五十七条',
      content: '从业人员在作业过程中应当正确佩戴和使用劳动防护用品。',
      match_keyword: '佩戴',
      keywords: '劳动防护用品 佩戴 使用',
    }]
  })

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['作业区域存在头部防护用品管理问题'],
        suggested_keywords: ['头部防护'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'medium')
  assert.equal(result.analysis_basis_type, 'local_clause')
  assert.equal(result.items[0].legal_refs[0].knowledge_clause_id, 2811)
})

test('长中文现场描述会优先提取领域词并进入本地条文兜底', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async ({ keywords }) => {
    assert.ok(keywords.includes('临时用电'))
    assert.ok(keywords.includes('配电箱'))
    return [{
      id: 4301,
      knowledge_id: 88,
      source_title: '中华人民共和国安全生产法',
      source_code: '中华人民共和国主席令第八十八号',
      clause_no: '第四十三条',
      content: '生产经营单位进行临时用电等危险作业，应当安排专门人员进行现场安全管理，确保安全措施落实。',
      match_keyword: '临时用电',
      match_score: 12,
    }]
  })

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    prompt: '施工现场临时用电配电箱和电缆敷设存在安全问题，请分析现场风险和整改建议。',
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['配电箱周围电缆直接沿地面敷设，接地连接状态需要复核'],
        suggested_keywords: ['临时用电安全'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'medium')
  assert.equal(result.analysis_basis_type, 'local_clause')
  assert.equal(result.items[0].legal_refs[0].knowledge_clause_id, 4301)
})

test('安全帽产品分类和部件条款不能作为现场佩戴义务的中可信依据', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [{
    id: 2007,
    source_title: '头部防护 安全帽',
    source_code: 'GB 2811-2019',
    clause_no: '4.2.1',
    content: '安全帽的分类标记由产品名称、性能标记组成。',
    match_keyword: '安全帽',
    match_score: 11,
  }, {
    id: 2020,
    source_title: '头部防护 安全帽',
    source_code: 'GB 2811-2019',
    clause_no: '5.2.5',
    content: '安全帽各部件的安装应牢固，无松脱、滑落现象。',
    match_keyword: '安全帽',
    match_score: 11,
  }])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{ image_id: 1, visible_facts: ['施工人员未佩戴安全帽'], suggested_keywords: ['未佩戴安全帽'] }],
    }),
  })

  assert.equal(result.confidence_level, 'low')
  assert.equal(result.items[0].legal_refs.length, 0)
})

test('事实抽取 JSON 解析失败时进入不充分证据兜底', () => {
  const result = normalizeFactExtraction('不是 JSON', 1)
  assert.equal(result.scene_status, 'uncertain')
  assert.equal(result.can_continue_assessment, true)
  assert.equal(result.image_facts.length, 1)
})

test('结构化规则必须满足场景和全部必备事实后才返回高可信', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 71,
    name: '作业人员未佩戴安全帽',
    hazard_level: '一般隐患',
    hazard_object: '作业人员安全帽',
    abnormal_state: '未佩戴',
    scene_scope: '施工现场,作业区域',
    visible_fact_keywords: '安全帽,未佩戴,作业人员',
    required_keywords: '作业人员,未佩戴',
    optional_keywords: '安全帽,头部裸露',
    excluded_keywords: '参观人员,非作业人员',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即停止相关人员作业并按要求佩戴安全帽。',
    clause_refs: [{
      clause_id: 2811,
      source_title: '头部防护 安全帽',
      source_code: 'GB 2811-2019',
      clause_no: '4.1',
      content: '进入作业区域应按要求佩戴安全帽。',
      basis_type: 'primary',
    }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['施工现场作业区域内可见作业人员未佩戴安全帽'],
        suggested_keywords: ['安全帽'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'high')
  assert.equal(result.analysis_basis_type, 'local_rule')
  assert.equal(result.items[0].matched_rules[0].id, 71)
  assert.equal(result.legal_refs[0].basis_type, 'primary')
})

test('结构化规则缺少必备事实时不能只靠可选关键词高可信命中', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 72,
    name: '作业人员未佩戴安全帽',
    hazard_level: '一般隐患',
    scene_scope: '施工现场,作业区域',
    visible_fact_keywords: '安全帽,未佩戴,作业人员',
    required_keywords: '作业人员,未佩戴',
    optional_keywords: '安全帽,头部裸露',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即停止相关人员作业并按要求佩戴安全帽。',
    clause_refs: [{ clause_id: 2811, source_title: '头部防护 安全帽', clause_no: '4.1', content: '作业区域应佩戴安全帽。' }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['施工现场作业区域旁摆放安全帽'],
        suggested_keywords: ['安全帽'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'low')
  assert.equal(result.analysis_basis_type, 'ai_fallback')
  assert.equal(result.items[0].matched_rules.length, 0)
})

test('结构化规则命中排除关键词时阻断高可信误报', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 73,
    name: '作业人员未佩戴安全帽',
    hazard_level: '一般隐患',
    scene_scope: '施工现场,作业区域',
    visible_fact_keywords: '安全帽,未佩戴,作业人员',
    required_keywords: '作业人员,未佩戴',
    optional_keywords: '安全帽',
    excluded_keywords: '参观人员',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即停止相关人员作业并按要求佩戴安全帽。',
    clause_refs: [{ clause_id: 2811, source_title: '头部防护 安全帽', clause_no: '4.1', content: '作业区域应佩戴安全帽。' }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['施工现场作业区域内参观人员未佩戴安全帽'],
        suggested_keywords: ['安全帽'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'low')
  assert.equal(result.analysis_basis_type, 'ai_fallback')
  assert.equal(result.items[0].matched_rules.length, 0)
})

test('钢筋笼和临边防护等明确施工构件可受控推导施工现场并命中安全帽规则', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 10,
    name: '未佩戴安全帽',
    hazard_level: '一般隐患',
    scene_scope: '施工现场,作业区域,作业区',
    abnormal_state: '未佩戴',
    required_keywords: '作业人员,未佩戴',
    optional_keywords: '安全帽',
    image_evidence_supported: true,
    rectification_template: '立即停止作业并正确佩戴安全帽。',
    clause_refs: [{ clause_id: 57, source_title: '中华人民共和国安全生产法', clause_no: '第五十七条', content: '从业人员应当正确佩戴和使用劳动防护用品。', basis_type: 'primary' }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['男性作业人员头部清晰可见，未佩戴安全帽', '背景可见钢筋笼、建筑模板和临边防护栏杆'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'high')
  assert.equal(result.items[0].matched_rules[0].id, 10)
  assert.ok(result.items[0].matched_rules[0].inferred_terms.includes('施工现场'))
  assert.ok(result.items[0].matched_rules[0].inferred_terms.includes('作业区域'))
})

test('消火栓箱被杂物阻碍开启可通过受控同义事实命中高可信规则', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 88,
    name: '消防设施器材被遮挡或妨碍取用',
    hazard_level: '一般隐患',
    scene_scope: '消防设施,消火栓,灭火器',
    abnormal_state: '遮挡,阻碍开启,妨碍开启,难以取用',
    required_keywords: '消防设施|消火栓|灭火器,遮挡|阻碍开启|妨碍开启|难以取用',
    optional_keywords: '杂物堆放|木柜堆放|物品堆叠',
    image_evidence_supported: true,
    rectification_template: '清除消火栓箱周边杂物，恢复箱门开启和操作空间。',
    clause_refs: [{
      clause_id: 555,
      source_title: '中华人民共和国消防法',
      clause_no: '第二十八条',
      content: '不得遮挡消火栓。',
      basis_type: 'primary',
    }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: [
          '画面中心为墙内消火栓箱',
          '消火栓箱正前方紧贴放置木柜并堆叠多个编织袋',
          '堆积物严重阻碍了箱门的开启和操作空间',
        ],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'high')
  assert.equal(result.items[0].matched_rules[0].id, 88)
  assert.ok(result.items[0].matched_rules[0].inferred_terms.includes('遮挡'))
  assert.match(result.items[0].suggestion, /清除|恢复/)
})

test('室内消火栓图片会排除仅适用于室外消火栓的条文', () => {
  const evaluation = evaluateClauseCandidate({
    source_title: '消防安全检查规则',
    source_code: 'GB TEST',
    content: '检查室外消火栓是否被埋压、圈占、遮挡。',
  }, '墙内消火栓箱前方堆放杂物', ['消火栓'])

  assert.equal(evaluation.applicability_level, 'conflict')
  assert.ok(evaluation.score < 0)
})

test('中低可信 AI 补充分析会保留依据等级并补齐风险和整改内容', () => {
  const assessment = {
    items: [{
      image_id: 1,
      confidence_level: 'medium',
      analysis_basis_type: 'local_clause',
      hazard_description: '原始事实描述',
      risk_analysis: '本地风险分析',
      possible_consequences: '本地后果说明',
      suggestion: '本地整改建议',
      report_draft: '本地报告草稿',
      uncertain_points: [],
    }],
    comprehensive_opinion: { general_suggestions: '需人工确认条文适用性' },
  }
  const merged = mergeAdvisoryAnalysis(assessment, {
    items: [{
      image_id: 1,
      hazard_description: '完整现场问题描述',
      risk_analysis: '设施无法正常取用的风险分析',
      possible_consequences: '可能延误初期火灾处置',
      suggestion: '立即清除杂物，检查箱门并拍照复查',
      report_draft: '现场发现消火栓箱被杂物阻挡。',
      uncertain_points: ['需确认箱内器材状态'],
    }],
  })

  assert.equal(merged.items[0].confidence_level, 'medium')
  assert.match(merged.items[0].risk_analysis, /无法正常取用/)
  assert.match(merged.items[0].suggestion, /立即清除/)
  assert.equal(merged.items[0].ai_advisory_used, true)
})

test('图片不能独立判断的规则不得进入高可信路径', async () => {
  patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
    id: 99,
    name: '消防设施巡查记录缺失',
    hazard_level: '一般隐患',
    scene_scope: '消防设施,消防控制室',
    abnormal_state: '未巡查,记录缺失',
    required_keywords: '消防设施,巡查记录缺失',
    image_evidence_supported: false,
    evidence_mode: 'image_plus_record',
    record_required: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '补齐消防设施巡查记录并核对设施状态。',
    clause_refs: [{
      clause_id: 25201,
      source_title: '建筑消防设施的维护管理',
      source_code: 'GB 25201-2010',
      clause_no: '6.1.3',
      content: '建筑消防设施巡查时应填写巡查记录表。',
    }],
  }])
  patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])

  const result = await hazardAssessmentService.assess({
    imageCount: 1,
    factExtraction: JSON.stringify({
      scene_status: 'related',
      can_continue_assessment: true,
      image_facts: [{
        image_id: 1,
        visible_facts: ['消防控制室内消防设施巡查记录缺失'],
      }],
    }),
  })

  assert.equal(result.confidence_level, 'medium')
  assert.equal(result.items[0].matched_rules.length, 1)
  assert.equal(result.items[0].matched_rules[0].evidence_mode, 'image_plus_record')
  assert.match(result.items[0].missing_evidence.join('；'), /台账|记录/)
})

test('需要上下文或量测的正式规则命中后只能进入中可信并说明缺失证据', async () => {
  for (const rule of [
    {
      id: 201,
      name: '特定作业场景防护要求',
      evidence_mode: 'image_plus_context',
      required_context: '补充是否属于高处作业及作业高度',
      measurement_required: false,
      record_required: false,
    },
    {
      id: 202,
      name: '安全距离不足',
      evidence_mode: 'image_plus_measurement',
      required_context: '',
      measurement_required: true,
      record_required: false,
    },
  ]) {
    patch(hazardRuleDal, 'findActiveForAssessment', async () => [{
      ...rule,
      hazard_level: '一般隐患',
      scene_scope: '施工现场',
      abnormal_state: '防护不足',
      required_keywords: '施工现场,防护不足',
      image_evidence_supported: false,
      clause_type: '现场直接义务',
      insufficient_evidence_level: '需人工复核',
      rectification_template: '补充证据后按标准整改。',
      clause_refs: [{
        clause_id: rule.id,
        source_title: '测试标准',
        source_code: 'GB TEST',
        clause_no: String(rule.id),
        content: '现场防护应符合规定。',
        basis_type: 'primary',
      }],
    }])
    patch(knowledgeClauseDal, 'searchVerifiedActiveByKeywords', async () => [])
    const result = await hazardAssessmentService.assess({
      imageCount: 1,
      factExtraction: JSON.stringify({
        scene_status: 'related',
        can_continue_assessment: true,
        image_facts: [{ image_id: 1, visible_facts: ['施工现场防护不足'] }],
      }),
    })
    assert.equal(result.confidence_level, 'medium')
    assert.equal(result.items[0].analysis_basis_type, 'local_clause')
    assert.ok(result.items[0].missing_evidence.length > 0)
  }
})
