const hazardRuleDal = require('../dal/hazardRuleDal')
const knowledgeCategoryDal = require('../dal/knowledgeCategoryDal')

const HAZARD_LEVELS = new Set(['未发现明显隐患', '一般隐患', '疑似重大隐患', '重大隐患', '需人工复核'])
const INSUFFICIENT_LEVELS = new Set(['疑似隐患', '疑似重大隐患', '需人工复核'])
const STRICT_LEVELS = new Set(['重大隐患', '疑似重大隐患'])
const EVIDENCE_MODES = new Set(['image_only', 'image_plus_context', 'image_plus_record', 'image_plus_measurement', 'manual_review'])
const CLAUSE_TYPES = new Set(['现场直接义务', '管理要求', '产品技术要求', '定义说明', '处罚补充'])

/** 创建规则库业务异常，供路由层统一转换错误码 */
const ruleError = (message) => {
  const error = new Error(message)
  error.isHazardRuleError = true
  return error
}

/** 统一裁剪可选文本 */
const normalizeOptionalText = (value, maxLength = 1000) => {
  const text = String(value || '').trim()
  return text ? text.slice(0, maxLength) : null
}

/** 统一解析布尔值，兼容表单字符串 */
const normalizeBoolean = (value) => (
  value === true || value === 1 || value === '1' || value === 'true'
)

/** 统一解析条款 ID 数组 */
const normalizeClauseIds = (value) => {
  if (value === undefined || value === null || value === '') return []
  let raw = value
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return []
    try {
      raw = JSON.parse(text)
    } catch {
      raw = text.split(',')
    }
  }
  const items = Array.isArray(raw) ? raw : [raw]
  return Array.from(new Set(
    items.map((item) => Number((item && typeof item === 'object') ? (item.clause_id || item.id || 0) : (item || 0))).filter((item) => item > 0)
  ))
}

/** 统一解析规则 ID */
const normalizeRuleId = (value) => {
  const id = Number(value || 0)
  if (!id) throw ruleError('缺少规则 ID')
  return id
}

/** 校验规则分类是否存在 */
const ensureCategoryExists = async (categoryId) => {
  if (!categoryId) throw ruleError('请选择规则所属分类')
  const category = await knowledgeCategoryDal.findById(categoryId)
  if (!category) throw ruleError('规则所属分类不存在')
  return category
}

/** 校验规则关联条款均为已校验、现行有效的正式条文 */
const ensureVerifiedClauses = async (clauseIds = []) => {
  const ids = normalizeClauseIds(clauseIds)
  if (!ids.length) return []

  const clauses = await hazardRuleDal.findVerifiedClausesByIds(ids)
  const foundIds = new Set(clauses.map((item) => Number(item.id)))
  const missingIds = ids.filter((id) => !foundIds.has(id))
  if (missingIds.length) {
    throw ruleError(`规则只能关联已校验且现行有效的正式条文，异常条款 ID：${missingIds.join(', ')}`)
  }
  return ids
}

/** 归一化规则载荷并执行业务校验 */
const normalizeRulePayload = async (payload = {}, { partial = false } = {}) => {
  const normalized = {}

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'name')) {
    normalized.name = String(payload.name || '').trim()
    if (!normalized.name) throw ruleError('请输入规则名称')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'category_id')) {
    normalized.category_id = Number(payload.category_id || 0)
    await ensureCategoryExists(normalized.category_id)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'hazard_level')) {
    normalized.hazard_level = String(payload.hazard_level || '').trim()
    if (!HAZARD_LEVELS.has(normalized.hazard_level)) throw ruleError('隐患等级无效')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'hazard_object') || Object.prototype.hasOwnProperty.call(payload, 'hazardObject')) {
    normalized.hazard_object = normalizeOptionalText(payload.hazard_object || payload.hazardObject, 100)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'abnormal_state') || Object.prototype.hasOwnProperty.call(payload, 'abnormalState')) {
    normalized.abnormal_state = normalizeOptionalText(payload.abnormal_state || payload.abnormalState, 100)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'scene_scope') || Object.prototype.hasOwnProperty.call(payload, 'sceneScope')) {
    normalized.scene_scope = normalizeOptionalText(payload.scene_scope || payload.sceneScope, 300)
  }
  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'visible_fact_keywords')) {
    normalized.visible_fact_keywords = normalizeOptionalText(payload.visible_fact_keywords, 500)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'required_keywords') || Object.prototype.hasOwnProperty.call(payload, 'requiredKeywords')) {
    normalized.required_keywords = normalizeOptionalText(payload.required_keywords || payload.requiredKeywords, 500)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'optional_keywords') || Object.prototype.hasOwnProperty.call(payload, 'optionalKeywords')) {
    normalized.optional_keywords = normalizeOptionalText(payload.optional_keywords || payload.optionalKeywords, 500)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'excluded_keywords') || Object.prototype.hasOwnProperty.call(payload, 'excludedKeywords')) {
    normalized.excluded_keywords = normalizeOptionalText(payload.excluded_keywords || payload.excludedKeywords, 500)
  }
if (!partial || Object.prototype.hasOwnProperty.call(payload, 'trigger_condition')) {
    normalized.trigger_condition = String(payload.trigger_condition || '').trim()
    if (!normalized.trigger_condition) throw ruleError('请输入触发条件')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'required_evidence')) {
    normalized.required_evidence = String(payload.required_evidence || '').trim()
    if (!normalized.required_evidence) throw ruleError('请输入所需证据')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'image_evidence_supported')) {
    normalized.image_evidence_supported = normalizeBoolean(payload.image_evidence_supported)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'evidence_mode')) {
    const requestedMode = String(payload.evidence_mode || '').trim()
    normalized.evidence_mode = requestedMode || (normalized.image_evidence_supported ? 'image_only' : 'manual_review')
    if (!EVIDENCE_MODES.has(normalized.evidence_mode)) throw ruleError('证据模式无效')
    normalized.image_evidence_supported = normalized.evidence_mode === 'image_only'
  }

  if (partial && Object.prototype.hasOwnProperty.call(payload, 'image_evidence_supported') && !Object.prototype.hasOwnProperty.call(payload, 'evidence_mode')) {
    normalized.evidence_mode = normalized.image_evidence_supported ? 'image_only' : 'manual_review'
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'required_context')) {
    normalized.required_context = normalizeOptionalText(payload.required_context, 500)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'measurement_required')) {
    normalized.measurement_required = normalizeBoolean(payload.measurement_required)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'record_required')) {
    normalized.record_required = normalizeBoolean(payload.record_required)
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'clause_type')) {
    normalized.clause_type = String(payload.clause_type || '现场直接义务').trim()
    if (!CLAUSE_TYPES.has(normalized.clause_type)) throw ruleError('条款类型无效')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'insufficient_evidence_level')) {
    normalized.insufficient_evidence_level = String(payload.insufficient_evidence_level || '需人工复核').trim()
    if (!INSUFFICIENT_LEVELS.has(normalized.insufficient_evidence_level)) throw ruleError('证据不足默认结论无效')
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'rectification_template')) {
    normalized.rectification_template = String(payload.rectification_template || '').trim()
    if (!normalized.rectification_template) throw ruleError('请输入整改建议模板')
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'is_active')) {
    normalized.is_active = normalizeBoolean(payload.is_active)
  } else if (!partial) {
    normalized.is_active = false
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'seed_key')) {
    normalized.seed_key = normalizeOptionalText(payload.seed_key, 100)
  }

  if (!partial) {
    if (normalized.evidence_mode === 'image_only' && normalized.clause_type !== '现场直接义务') throw ruleError('只有现场直接义务条款可以配置为图片独立判断')
    if (normalized.evidence_mode === 'image_only' && (normalized.measurement_required || normalized.record_required)) throw ruleError('需要量测或台账的规则不能配置为图片独立判断')
    if (normalized.evidence_mode === 'image_plus_context' && !normalized.required_context) throw ruleError('上下文证据模式必须填写所需上下文')
  }

  return normalized
}

/** 启用前强校验：参与正式判定的规则必须关联正式依据 */
const assertCanBeActive = (rule, clauseRefs = []) => {
  if (!rule.is_active) return
  const refs = Array.isArray(clauseRefs) ? clauseRefs : []
  if (!refs.length) {
    const prefix = STRICT_LEVELS.has(rule.hazard_level) ? '重大隐患和疑似重大隐患规则' : '启用规则'
    throw ruleError(`${prefix}必须关联已校验法规条文后才能启用`)
  }
  const hasPrimary = refs.some((item) => (
    !item || typeof item !== 'object' || (item.basis_type || item.basisType || 'primary') === 'primary'
  ))
  if (STRICT_LEVELS.has(rule.hazard_level) && !hasPrimary) throw ruleError('重大隐患和疑似重大隐患规则必须关联直接主依据')
  if (rule.evidence_mode === 'image_only' && rule.clause_type !== '现场直接义务') throw ruleError('图片独立判断规则必须使用现场直接义务条款')
}

/** 将规则转换为前端展示结构 */
const toClientRule = (rule = {}) => ({
  ...rule,
  clause_ids: Array.isArray(rule.clause_refs)
    ? rule.clause_refs.map((item) => Number(item.clause_id)).filter(Boolean)
    : [],
})

/** 判断正式条文是否满足种子规则声明的精确选择器。 */
const matchesClauseSelector = (clause = {}, selector = {}) => {
  const equalsFields = ['source_title', 'source_code', 'clause_no']
  if (equalsFields.some((field) => selector[field] && String(clause[field] || '').trim() !== String(selector[field]).trim())) return false
  const content = String(clause.content || '')
  const allTerms = Array.isArray(selector.content_all) ? selector.content_all : []
  const anyTerms = Array.isArray(selector.content_any) ? selector.content_any : []
  const excludedTerms = Array.isArray(selector.content_excludes) ? selector.content_excludes : []
  if (allTerms.some((term) => !content.includes(term))) return false
  if (anyTerms.length && !anyTerms.some((term) => content.includes(term))) return false
  if (excludedTerms.some((term) => content.includes(term))) return false
  return true
}

/** 按显式条款选择器生成主依据和补充依据，禁止宽泛关键词自动成为主依据。 */
const selectSeedClauseRefs = (seed = {}, clauses = []) => {
  const seen = new Set()
  const select = (selectors = [], basisType, limit) => selectors
    .flatMap((selector) => clauses.filter((clause) => matchesClauseSelector(clause, selector)))
    .filter((clause) => Number(clause.id) > 0 && !seen.has(Number(clause.id)) && seen.add(Number(clause.id)))
    .slice(0, limit)
    .map((clause) => ({
      clause_id: Number(clause.id),
      basis_type: basisType,
      note: basisType === 'primary' ? '种子规则精确主依据' : '种子规则精确补充依据',
    }))

  return [
    ...select(seed.primary_clause_selectors, 'primary', 2),
    ...select(seed.supporting_clause_selectors, 'supporting', 2),
  ]
}

const hazardRuleService = {
  /** 查询规则列表 */
  async list(payload = {}) {
    const rules = await hazardRuleDal.findAll({
      keyword: payload.keyword,
      category_id: Number(payload.category_id || 0) || null,
      hazard_level: String(payload.hazard_level || '').trim(),
      status: payload.status || 'active',
      limit: payload.limit,
    })
    return rules.map(toClientRule)
  },

  /** 新增规则 */
  async create(payload = {}) {
    const normalized = await normalizeRulePayload(payload)
    const rawClauseRefs = payload.clause_refs || payload.clauseRefs || payload.clause_ids || payload.clauseIds
    const clauseIds = await ensureVerifiedClauses(rawClauseRefs)
    assertCanBeActive(normalized, rawClauseRefs || clauseIds)
    const id = await hazardRuleDal.create({ ...normalized, status: 'active' }, rawClauseRefs || clauseIds)
    return toClientRule(await hazardRuleDal.findById(id))
  },

  /** 编辑规则 */
  async update(payload = {}) {
    const id = normalizeRuleId(payload.id)
    const existing = await hazardRuleDal.findById(id)
    if (!existing) throw ruleError('规则不存在')

    const normalized = await normalizeRulePayload(payload, { partial: true })
    const hasClauseRefs = Object.prototype.hasOwnProperty.call(payload, 'clause_refs') || Object.prototype.hasOwnProperty.call(payload, 'clauseRefs') || Object.prototype.hasOwnProperty.call(payload, 'clause_ids') || Object.prototype.hasOwnProperty.call(payload, 'clauseIds')
    const rawClauseRefs = payload.clause_refs || payload.clauseRefs || payload.clause_ids || payload.clauseIds
    const clauseIds = hasClauseRefs
      ? await ensureVerifiedClauses(rawClauseRefs)
      : existing.clause_refs.map((item) => Number(item.clause_id))
    const nextRule = { ...existing, ...normalized }
    assertCanBeActive(nextRule, hasClauseRefs ? (rawClauseRefs || clauseIds) : existing.clause_refs)
    await hazardRuleDal.updateById(id, normalized, hasClauseRefs ? (rawClauseRefs || clauseIds) : clauseIds)
    return toClientRule(await hazardRuleDal.findById(id))
  },

  /** 启用或停用规则 */
  async setActive(payload = {}) {
    const id = normalizeRuleId(payload.id)
    const existing = await hazardRuleDal.findById(id)
    if (!existing) throw ruleError('规则不存在')
    const isActive = normalizeBoolean(payload.is_active)
    if (isActive) {
      assertCanBeActive(existing, existing.clause_refs)
    }
    await hazardRuleDal.setActive(id, isActive)
    return toClientRule(await hazardRuleDal.findById(id))
  },

  /** 归档规则 */
  async archive(payload = {}) {
    const id = normalizeRuleId(payload.id)
    const existing = await hazardRuleDal.findById(id)
    if (!existing) throw ruleError('规则不存在')
    await hazardRuleDal.archiveById(id)
    return { id }
  },

  /** 搜索可用于规则引用的正式条文 */
  async searchClauses(payload = {}) {
    return await hazardRuleDal.searchVerifiedClauses({
      keyword: payload.keyword,
      category_id: Number(payload.category_id || 0) || null,
      limit: payload.limit,
    })
  },

  /** 导入或刷新内置高频隐患规则种子包 */
  async importSeedPack() {
    const categories = await knowledgeCategoryDal.findAll()
    const categoryMap = new Map(categories.map((item) => [item.name, Number(item.id)]))
    const summary = {
      total_rules: HAZARD_RULE_SEED_PACK.length,
      created_rules: 0,
      updated_rules: 0,
      activated_rules: 0,
      skipped_without_clause: 0,
      items: [],
    }

    for (const seed of HAZARD_RULE_SEED_PACK) {
      const categoryId = categoryMap.get(seed.category_name)
      if (!categoryId) {
        summary.skipped_without_clause += 1
        summary.items.push({ seed_key: seed.seed_key, status: 'skipped', message: '分类不存在' })
        continue
      }

      const declaredSelectors = [
        ...(seed.primary_clause_selectors || []),
        ...(seed.supporting_clause_selectors || []),
      ]
      const matchedClauses = await hazardRuleDal.findVerifiedClausesBySelectors(declaredSelectors)
      const clauseRefs = selectSeedClauseRefs(seed, matchedClauses)
      const clauseIds = clauseRefs.map((item) => item.clause_id)
      const primaryClauseCount = clauseRefs.filter((item) => item.basis_type === 'primary').length
      const canActivate = primaryClauseCount > 0
      if (!canActivate) {
        const existing = await hazardRuleDal.findBySeedKey(seed.seed_key)
        if (existing?.is_active) await hazardRuleDal.setActive(existing.id, false)
        summary.skipped_without_clause += 1
        summary.items.push({ seed_key: seed.seed_key, status: 'skipped', message: '未找到种子规则声明的精确主依据，规则已保持或调整为未启用' })
        continue
      }

      const rulePayload = {
        seed_key: seed.seed_key,
        name: seed.name,
        category_id: categoryId,
        hazard_level: seed.hazard_level,
        hazard_object: seed.hazard_object || null,
        abnormal_state: seed.abnormal_state || null,
        scene_scope: Array.isArray(seed.scene_scope) ? seed.scene_scope.join(',') : (seed.scene_scope || null),
        visible_fact_keywords: seed.visible_fact_keywords.join(','),
        required_keywords: (seed.required_keywords || seed.visible_fact_keywords || []).join(','),
        optional_keywords: (seed.optional_keywords || []).join(','),
        excluded_keywords: (seed.excluded_keywords || []).join(','),
        trigger_condition: seed.trigger_condition,
        required_evidence: seed.required_evidence,
        image_evidence_supported: seed.image_evidence_supported,
        evidence_mode: seed.evidence_mode || (seed.image_evidence_supported ? 'image_only' : 'manual_review'),
        required_context: seed.required_context || null,
        measurement_required: !!seed.measurement_required,
        record_required: !!seed.record_required,
        clause_type: seed.clause_type || '现场直接义务',
        insufficient_evidence_level: seed.insufficient_evidence_level,
        rectification_template: seed.rectification_template,
        is_active: true,
        status: 'active',
      }

      const existing = await hazardRuleDal.findBySeedKey(seed.seed_key)
      if (existing) {
        await hazardRuleDal.updateById(existing.id, rulePayload, clauseRefs)
        summary.updated_rules += 1
        summary.items.push({ seed_key: seed.seed_key, status: 'updated', clause_count: clauseIds.length, primary_clause_count: primaryClauseCount })
      } else {
        await hazardRuleDal.create(rulePayload, clauseRefs)
        summary.created_rules += 1
        summary.items.push({ seed_key: seed.seed_key, status: 'created', clause_count: clauseIds.length, primary_clause_count: primaryClauseCount })
      }
      summary.activated_rules += 1
    }

    return summary
  },
}

const HAZARD_RULE_SEED_PACK = [
  {
    seed_key: 'fire_access_blocked',
    hazard_object: '消防车通道或疏散通道',
    abnormal_state: '占用,堵塞,封闭',
    scene_scope: ['消防通道', '疏散通道', '消防车通道'],
    name: '消防通道堵塞',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['消防通道', '疏散通道', '消防车通道', '占用', '堵塞', '堆放'],
    required_keywords: ['消防通道|疏散通道|消防车通道', '占用|堵塞|封闭|堆放'],
    optional_keywords: ['杂物堆放|车辆占用|货物占用', '通行空间不足'],
    excluded_keywords: ['普通道路', '非消防通道'],
    clause_keywords: ['疏散通道', '消防车通道', '占用', '堵塞'],
    primary_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第二十八条' }],
    supporting_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第六十条' }],
    trigger_condition: '现场可见疏散通道、消防车通道被货物、车辆、杂物等占用或堵塞。',
    required_evidence: '图片能看到通道标识或通道空间被明显占用；无法确认通道性质时需人工复核。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即清理占用物，保持消防通道和疏散通道畅通，并建立日常巡查记录。',
  },
  {
    seed_key: 'safety_exit_blocked',
    hazard_object: '安全出口',
    abnormal_state: '堵塞,锁闭,封闭',
    scene_scope: ['安全出口', '疏散门'],
    name: '安全出口堵塞',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['安全出口', '疏散门', '堵塞', '锁闭', '封闭', '堆物'],
    required_keywords: ['安全出口|疏散门', '堵塞|锁闭|封闭|堆物|无法开启'],
    optional_keywords: ['出口前方堆放|门扇开启受阻'],
    excluded_keywords: ['普通门', '非疏散门'],
    clause_keywords: ['安全出口', '疏散通道', '锁闭', '封闭', '堵塞'],
    primary_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第二十八条' }],
    supporting_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第六十条' }],
    trigger_condition: '现场可见安全出口被物品堵塞、封闭、锁闭或影响正常开启。',
    required_evidence: '图片能显示安全出口标识、门体或出口位置及其被阻挡状态。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '清除安全出口障碍物，确保出口可随时开启，并对责任区域开展复查。',
  },
  {
    seed_key: 'fire_equipment_blocked_or_misused',
    hazard_object: '消防设施器材',
    abnormal_state: '遮挡,阻碍开启,妨碍开启,挪用,圈占,难以取用,操作空间被占用',
    scene_scope: ['消防设施', '消火栓', '灭火器'],
    name: '消防设施器材被遮挡或妨碍取用',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['消防设施', '消火栓', '灭火器', '遮挡', '阻碍开启', '妨碍开启', '挪用', '圈占', '难以取用', '操作空间被占用'],
    required_keywords: ['消防设施|消火栓|灭火器', '遮挡|阻碍开启|妨碍开启|难以取用|操作空间被占用|圈占|挪用'],
    optional_keywords: ['杂物堆放|木柜堆放|物品堆叠', '箱门无法开启|操作空间不足'],
    excluded_keywords: ['消防演练', '正常摆放'],
    clause_keywords: ['消防设施', '器材', '遮挡', '挪用', '消火栓'],
    primary_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第二十八条' }],
    supporting_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第六十条' }],
    trigger_condition: '现场可见消火栓、灭火器等消防设施被杂物遮挡，箱门开启或操作空间受阻，或者设施被圈占、挪用。',
    required_evidence: '图片能同时显示消防设施对象及遮挡、阻碍开启、圈占、挪用或难以取用状态。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即移除消防设施前方及周边杂物，恢复箱门完整开启和人员操作空间；检查器材是否完好有效，保留整改前后照片并纳入日常巡查。',
  },
  {
    seed_key: 'extinguisher_missing_or_abnormal',
    hazard_object: '灭火器',
    abnormal_state: '缺失,压力异常,压力不足,过期,配置不足',
    scene_scope: ['灭火器', '灭火器配置点'],
    name: '灭火器缺失或配置异常',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['灭火器', '缺失', '压力不足', '过期', '配置不足'],
    required_keywords: ['灭火器'],
    optional_keywords: ['缺失', '压力不足', '压力异常', '过期', '配置不足', '空置'],
    excluded_keywords: ['灭火器箱关闭且无法判断', '标识图片'],
    clause_keywords: ['灭火器', '消防器材', '配置', '完好有效'],
    primary_clause_selectors: [{ source_code: 'GB 46034-2025', clause_no: '6.2.3.16' }],
    supporting_clause_selectors: [{ source_title: '中华人民共和国消防法', clause_no: '第十六条' }],
    trigger_condition: '现场可见灭火器缺失、压力异常、明显过期、配置数量不足或摆放位置不符合取用要求。',
    required_evidence: '图片能显示灭火器位置、压力表、有效期或配置状态；有效期无法辨认时需人工复核。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '按场所火灾类别和保护距离补齐灭火器，及时更换失效器材并建立月度检查记录。',
  },
  {
    seed_key: 'emergency_lighting_sign_abnormal',
    hazard_object: '应急照明或疏散指示标志',
    abnormal_state: '损坏,遮挡,缺失,未点亮',
    scene_scope: ['疏散通道', '安全出口', '消防设施'],
    name: '应急照明和疏散指示异常',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['应急照明', '疏散指示', '损坏', '遮挡', '未点亮'],
    optional_keywords: ['应急照明', '疏散指示', '损坏', '遮挡', '缺失', '未点亮'],
    excluded_keywords: ['正常点亮', '指示清晰'],
    clause_keywords: ['应急照明', '疏散指示', '消防设施', '完好有效'],
    primary_clause_selectors: [
      { source_code: 'GB 46034-2025', clause_no: '6.2.3.13.1' },
      { source_code: 'GB 46034-2025', clause_no: '6.2.3.13.2' },
    ],
    trigger_condition: '现场可见应急照明灯、疏散指示标志损坏、遮挡、缺失或疑似无法正常工作。',
    required_evidence: '图片能显示应急照明或疏散指示设施及异常状态；是否通电需结合现场测试。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '修复或更换异常设施，组织功能测试，确保疏散方向和应急照明连续可靠。',
  },
  {
    seed_key: 'fire_door_abnormal',
    hazard_object: '防火门',
    abnormal_state: '损坏,常开,封堵,无法闭合',
    scene_scope: ['防火门', '疏散通道', '防火分区'],
    name: '防火门损坏或异常',
    category_name: '消防安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['防火门', '常开', '闭门器', '损坏', '封堵'],
    required_keywords: ['防火门'],
    optional_keywords: ['常开', '闭门器损坏', '损坏', '封堵', '无法闭合'],
    excluded_keywords: ['正常关闭', '自动闭合'],
    clause_keywords: ['防火门', '消防设施', '完好有效', '损坏'],
    primary_clause_selectors: [
      { source_code: 'GB 46034-2025', clause_no: '6.2.3.12.1' },
      { source_code: 'GB 46034-2025', clause_no: '6.2.3.12.2' },
    ],
    trigger_condition: '现场可见防火门门体、闭门器、顺序器损坏，或常闭防火门异常开启、被阻挡。',
    required_evidence: '图片能显示防火门及损坏、阻挡或异常开启状态；防火分区性质无法确认时需人工复核。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '修复防火门及闭门装置，清除阻挡物，恢复常闭功能并纳入消防巡查。',
  },
  {
    seed_key: 'helmet_not_worn',
    hazard_object: '作业人员安全帽',
    abnormal_state: '未佩戴',
    scene_scope: ['施工现场', '作业区域', '作业区', '生产作业'],
    name: '未佩戴安全帽',
    category_name: '建筑施工安全',
    hazard_level: '一般隐患',
    visible_fact_keywords: ['安全帽', '未佩戴', '施工现场', '作业人员'],
    required_keywords: ['作业人员', '未佩戴'],
    optional_keywords: ['安全帽', '头部裸露', '施工现场', '作业区域'],
    excluded_keywords: ['手持安全帽但未作业', '非作业人员', '参观人员'],
    clause_keywords: ['安全帽', '劳动防护用品', '施工现场', '佩戴'],
    primary_clause_selectors: [{ source_title: '中华人民共和国安全生产法', clause_no: '第五十七条' }],
    supporting_clause_selectors: [{ source_title: '中华人民共和国安全生产法', clause_no: '第四十五条' }],
    trigger_condition: '施工或生产作业场景中可见作业人员未按要求佩戴安全帽。',
    required_evidence: '图片能显示人员处于需佩戴安全帽的作业区域，且头部防护缺失。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即停止相关人员作业并按要求佩戴安全帽，对班组开展劳动防护用品使用教育。',
  },
  {
    seed_key: 'work_at_height_protection',
    hazard_object: '高处作业防坠措施',
    abnormal_state: '未系安全带,临边无防护,洞口无防护,防护栏杆缺失',
    scene_scope: ['高处作业', '临边', '洞口', '脚手架'],
    name: '高处作业分级与防护',
    category_name: '建筑施工安全',
    hazard_level: '疑似重大隐患',
    visible_fact_keywords: ['高处作业', '安全带', '临边', '洞口', '防护栏杆'],
    optional_keywords: ['未系安全带', '安全带', '临边', '洞口', '无防护', '防护栏杆缺失'],
    excluded_keywords: ['防护完整', '安全带已系挂'],
    clause_keywords: ['高处作业', '安全带', '临边', '洞口', '防护'],
    primary_clause_selectors: [], // 当前 GB 3608 仅规定高处作业定义和分级，不能单独证明防护措施缺失。
    trigger_condition: '现场可见高处作业人员未使用安全带，或临边、洞口缺少可靠防护。',
    required_evidence: '图片能显示作业高度、临边洞口位置或人员防坠措施；高度和作业条件无法确认时需补充现场资料。',
    image_evidence_supported: true,
    insufficient_evidence_level: '疑似重大隐患',
    rectification_template: '暂停高处作业，补齐临边洞口防护和个人防坠措施，经现场复核确认后恢复作业。',
  },
  {
    seed_key: 'confined_space_risk',
    hazard_object: '有限空间作业入口及现场措施',
    abnormal_state: '警示标识缺失,通风不足,未检测,未审批,监护不足',
    scene_scope: ['有限空间', '池', '罐', '井', '沟', '地下'],
    name: '有限空间作业风险',
    category_name: '工贸行业安全',
    hazard_level: '疑似重大隐患',
    visible_fact_keywords: ['有限空间', '警示标识', '通风', '检测', '审批'],
    required_keywords: ['有限空间'],
    optional_keywords: ['警示标识缺失', '通风不足', '未检测', '未审批', '监护不足'],
    excluded_keywords: ['已审批', '已检测', '通风正常'],
    clause_keywords: ['有限空间', '辨识', '警示', '审批', '通风', '检测'],
    primary_clause_selectors: [
      { source_code: 'GB 46768-2025', clause_no: '4.2.1' },
      { source_code: 'GB 46768-2025', clause_no: '5.2.1' },
    ],
    supporting_clause_selectors: [
      { source_code: 'GB 46768-2025', clause_no: '5.8.2' },
      { source_code: 'GB 46768-2025', clause_no: '5.10.1' },
    ],
    trigger_condition: '现场可见有限空间入口缺少警示标识、通风检测措施或作业审批信息不足。',
    required_evidence: '图片通常只能证明入口标识和现场措施，是否完成审批、检测、监护需补充台账或现场记录。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '补充有限空间辨识、警示标识、审批、通风、检测和监护措施，未确认前不得进入作业。',
  },
  {
    seed_key: 'special_equipment_major_risk',
    hazard_object: '特种设备检验登记和安全附件',
    abnormal_state: '超期,缺失,异常,失效',
    scene_scope: ['特种设备', '压力容器', '起重机械', '电梯', '叉车'],
    name: '特种设备重大事故隐患判定',
    category_name: '特种设备安全',
    hazard_level: '疑似重大隐患',
    visible_fact_keywords: ['特种设备', '检验标志', '超期', '压力容器', '起重机械', '电梯'],
    optional_keywords: ['检验标志缺失', '超期', '未登记', '安全附件异常', '保护装置失效'],
    excluded_keywords: ['检验合格', '标志清晰', '正常运行'],
    clause_keywords: ['特种设备', '重大事故隐患', '检验', '登记', '安全附件'],
    primary_clause_selectors: [{ source_code: 'GB 45067-2024', clause_no: '4.1' }],
    trigger_condition: '现场可见特种设备缺少检验合格标志、登记标识，或安全附件、保护装置明显异常。',
    required_evidence: '图片可提示标识缺失或异常，重大隐患定性通常还需核验设备登记、检验报告和运行记录。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '暂停疑似异常设备使用，核验登记、检验、维保和安全附件状态，按特种设备管理要求整改。',
  },
]

module.exports = {
  HAZARD_LEVELS,
  EVIDENCE_MODES,
  CLAUSE_TYPES,
  HAZARD_RULE_SEED_PACK,
  hazardRuleService,
  ruleError,
}
