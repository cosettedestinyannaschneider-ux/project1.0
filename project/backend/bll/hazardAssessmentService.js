const hazardRuleDal = require('../dal/hazardRuleDal')
const knowledgeClauseDal = require('../dal/knowledgeClauseDal')

const NON_REPORTABLE_SCENE_STATUSES = new Set(['unrelated', 'non_business', 'irrelevant'])
const STRICT_LEVELS = new Set(['重大隐患', '疑似重大隐患'])
const LOW_CONFIDENCE_PLACEHOLDER_BASIS = '未找到本地启用规则或已校验条文依据，以下内容仅作为低可信 AI 参考。'
const NON_DECISION_CLAUSE_PATTERNS = [
  /^\s*\d*(?:\.\d+)*\s*(范围|术语和定义|总则|前言|引言|目的|适用范围)(?:\s|$)/,
  /^(范围|术语和定义|总则|前言|引言|目的|适用范围)(?:\s|$)/,
]

/** 归一化文本，避免规则匹配时被空值和多余空白干扰 */
const normalizeText = (value) => String(value || '').replace(/\s+/g, ' ').trim()

/** 统一数组去重，保留原有顺序 */
const uniqueList = (list = []) => {
  const seen = new Set()
  return list.filter((item) => {
    const key = normalizeText(item)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }
  )
}

/** 范围、术语、总则等说明性条款不能直接作为现场隐患判定依据。 */
const isDecisionClause = (clause = {}) => {
  const content = normalizeText(clause.content)
  if (!content) return false
  return !NON_DECISION_CLAUSE_PATTERNS.some((pattern) => pattern.test(content))
}

/** 删除与已确认可见事实直接矛盾的不确定项，避免报告同时出现肯定和否定描述。 */
const filterContradictoryUncertainPoints = (visibleFacts = [], uncertainPoints = []) => {
  const factText = visibleFacts.join(' ')
  return uncertainPoints.filter((point) => {
    const text = normalizeText(point)
    if (!text) return false
    if (factText.includes('未佩戴安全帽') && /安全帽/.test(text) && /(无法确认|不能确认|是否佩戴|未完全入镜)/.test(text)) return false
    if (factText.includes('未设置防护罩') && /防护罩/.test(text) && /(无法确认|是否设置|未完全入镜)/.test(text)) return false
    if (factText.includes('皮带轮无防护罩') && /防护罩/.test(text) && /(无法确认|是否设置|未完全入镜)/.test(text)) return false
    return true
  })
}

/** 安全解析 JSON，兼容模型返回代码块 */
const parseJsonObject = (value) => {
  if (value && typeof value === 'object') return value
  let text = normalizeText(value)
  if (!text) return {}
  if (text.startsWith('```json')) text = text.slice(7).trim()
  else if (text.startsWith('```')) text = text.slice(3).trim()
  if (text.endsWith('```')) text = text.slice(0, -3).trim()
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

/** 将模型事实抽取结果整理为稳定结构 */
const normalizeFactExtraction = (raw, imageCount = 0) => {
  const data = parseJsonObject(raw)
  const sceneStatus = normalizeText(data.scene_status || data.sceneStatus || 'uncertain') || 'uncertain'
  const visibleFacts = Array.isArray(data.visible_facts)
    ? data.visible_facts.map((item) => normalizeText(item)).filter(Boolean)
    : []
  const uncertainPoints = Array.isArray(data.uncertain_points)
    ? data.uncertain_points.map((item) => normalizeText(item)).filter(Boolean)
    : []
  const stableUncertainPoints = filterContradictoryUncertainPoints(visibleFacts, uncertainPoints)
  const suggestedKeywords = Array.isArray(data.suggested_keywords)
    ? data.suggested_keywords.map((item) => normalizeText(item)).filter(Boolean)
    : []
  const imageFacts = Array.isArray(data.image_facts)
    ? data.image_facts
    : []

  return {
    scene_status: sceneStatus,
    scene_reason: normalizeText(data.scene_reason || data.sceneReason || ''),
    visible_facts: visibleFacts,
    uncertain_points: stableUncertainPoints,
    suggested_keywords: suggestedKeywords,
    can_continue_assessment: data.can_continue_assessment !== false && !NON_REPORTABLE_SCENE_STATUSES.has(sceneStatus),
    image_facts: Array.from({ length: Math.max(imageCount, imageFacts.length || 0) }).map((_, index) => {
      const item = imageFacts[index] || {}
      return {
        image_id: Number(item.image_id) || index + 1,
        visible_facts: Array.isArray(item.visible_facts)
          ? item.visible_facts.map((fact) => normalizeText(fact)).filter(Boolean)
          : visibleFacts,
        uncertain_points: filterContradictoryUncertainPoints(
          Array.isArray(item.visible_facts) ? item.visible_facts.map((fact) => normalizeText(fact)).filter(Boolean) : visibleFacts,
          Array.isArray(item.uncertain_points) ? item.uncertain_points.map((point) => normalizeText(point)).filter(Boolean) : stableUncertainPoints
        ),
        suggested_keywords: Array.isArray(item.suggested_keywords)
          ? item.suggested_keywords.map((keyword) => normalizeText(keyword)).filter(Boolean)
          : suggestedKeywords,
      }
    }),
  }
}

/** 将文本拆成可用于规则或条文检索的关键词 */
const splitSearchKeywords = (value) => {
  const text = normalizeText(value)
  if (!text) return []
  const coarse = text
    .split(/[\n,，、;；|/\\()（）【】《》“”'":：]/)
    .map((item) => normalizeText(item))
    .filter((item) => item.length >= 2 && item.length <= 24)
  if (text.length >= 2 && text.length <= 24) coarse.unshift(text)
  return uniqueList(coarse)
}

/** 将规则关键词拆分为概念组；逗号分隔必备概念，竖线分隔同一概念的同义表达。 */
const parseKeywordConceptGroups = (value) => normalizeText(value)
  .split(/[,，、;；\n]+/)
  .map((group) => uniqueList(
    group.split(/[|｜]+/).map((item) => normalizeText(item)).filter((item) => item.length >= 2)
  ))
  .filter((group) => group.length > 0)

/** 将概念组拍平成关键词列表，用于场景、异常和排除条件的任一命中判断。 */
const flattenConceptGroups = (groups = []) => uniqueList(groups.flat())

/**
 * 受控事实同义归一化。
 * 这里只补充可以从图片文字事实直接推出的标准术语，不使用 AI 建议关键词触发高可信。
 */
const FACT_TERM_INFERENCE_RULES = [
  { term: '施工现场', patterns: [/钢筋笼/, /建筑模板/, /未完工.{0,10}(?:混凝土|建筑主体)/, /临边防护栏杆/, /塔吊/] },
  { term: '作业区域', patterns: [/作业人员.{0,160}(?:防护栏杆|木方|扣件|钢筋|建筑模板)/, /(?:防护栏杆|木方|扣件|钢筋|建筑模板).{0,160}作业人员/] },
  { term: '消防设施', patterns: [/消火栓(?:箱)?/, /消防箱/, /灭火器(?:箱)?/] },
  { term: '遮挡', patterns: [/遮挡/, /(?:阻碍|妨碍).{0,12}(?:开启|操作|取用|使用)/, /(?:开启|操作|取用|使用).{0,8}(?:受阻|困难)/] },
  { term: '难以取用', patterns: [/(?:阻碍|妨碍).{0,12}(?:开启|操作|取用|使用)/, /操作空间.{0,8}(?:占用|不足)/] },
  { term: '占用', patterns: [/(?:正前方|前方|周围).{0,16}(?:堆放|放置|堆叠)/, /操作空间.{0,8}(?:占用|不足)/] },
  { term: '堵塞', patterns: [/(?:通道|出口).{0,10}(?:堆放|占用|堵塞|封闭)/] },
]

/** 生成只来源于图片可见事实的标准化文本和推导术语。 */
const buildNormalizedRuleFacts = (imageFact = {}) => {
  const visibleFacts = (imageFact.visible_facts || []).map((item) => normalizeText(item)).filter(Boolean)
  const sourceText = visibleFacts.join(' ')
  const inferredTerms = FACT_TERM_INFERENCE_RULES
    .filter((rule) => rule.patterns.some((pattern) => pattern.test(sourceText)))
    .map((rule) => rule.term)
  return {
    source_facts: visibleFacts,
    inferred_terms: uniqueList(inferredTerms),
    fact_text: [sourceText, ...inferredTerms].filter(Boolean).join(' '),
  }
}

/** 从图片事实扩展法规检索术语；只做可审计的对象/义务同义映射。 */
const CLAUSE_SEARCH_TERM_RULES = [
  { patterns: [/安全帽/, /头部防护/], terms: ['安全帽', '劳动防护用品', '佩戴', '使用'] },
  { patterns: [/消火栓/, /消防设施/], terms: ['消火栓', '消防设施', '遮挡', '圈占', '取用'] },
  { patterns: [/安全出口/, /疏散通道/], terms: ['安全出口', '疏散通道', '堵塞', '封闭', '保持畅通'] },
  { patterns: [/灭火器/], terms: ['灭火器', '配置', '工作压力', '完好有效'] },
  { patterns: [/防火门/], terms: ['防火门', '闭门器', '完好有效', '关闭'] },
  { patterns: [/有限空间/], terms: ['有限空间', '警示标志', '作业审批', '气体检测', '通风'] },
  { patterns: [/临时用电/, /配电箱/, /电缆/, /接地(?:线|端子|装置|保护)?/], terms: ['临时用电', '配电箱', '电缆', '接地', '现场安全管理'] },
]

const expandClauseSearchTerms = (...values) => {
  const text = values.flat(Infinity).map((item) => normalizeText(item)).filter(Boolean).join(' ')
  return uniqueList(CLAUSE_SEARCH_TERM_RULES
    .filter((rule) => rule.patterns.some((pattern) => pattern.test(text)))
    .flatMap((rule) => rule.terms))
}

/** 组装本地法规检索关键词 */
const buildSearchKeywords = ({ facts = null, imageFact = null, prompt = '', enterprise = null } = {}) => uniqueList([
  // 领域同义词优先，避免长中文描述被粗粒度分词过滤后挤出有效检索词。
  ...expandClauseSearchTerms(
    prompt,
    facts?.suggested_keywords,
    facts?.visible_facts,
    imageFact?.suggested_keywords,
    imageFact?.visible_facts
  ),
  ...splitSearchKeywords(prompt),
  ...(facts?.suggested_keywords || []).map((item) => normalizeText(item)),
  ...(facts?.visible_facts || []).flatMap((item) => splitSearchKeywords(item)),
  ...(imageFact?.suggested_keywords || []).map((item) => normalizeText(item)),
  ...(imageFact?.visible_facts || []).flatMap((item) => splitSearchKeywords(item)),
  ...splitSearchKeywords(enterprise?.industry || ''),
])

/** 读取结构化规则关键词组，新规则优先使用概念组，旧规则回退可见事实关键词。 */
const getRuleKeywordGroups = (rule = {}) => ({
  scene: parseKeywordConceptGroups(rule.scene_scope),
  abnormal: parseKeywordConceptGroups(rule.abnormal_state),
  required: parseKeywordConceptGroups(rule.required_keywords),
  optional: parseKeywordConceptGroups(rule.optional_keywords),
  excluded: parseKeywordConceptGroups(rule.excluded_keywords),
  legacy: parseKeywordConceptGroups(rule.visible_fact_keywords),
})

/** 返回概念组的命中和缺失情况。 */
const matchConceptGroups = (groups = [], factText = '') => {
  const matched = []
  const missing = []
  groups.forEach((options) => {
    const hits = options.filter((keyword) => factText.includes(keyword))
    const label = options.join(' / ')
    if (hits.length) matched.push({ label, hits })
    else missing.push(label)
  })
  return { matched, missing }
}

/** 评估一条规则并生成可向检查员解释的诊断结果。 */
const evaluateRuleMatch = (rule, factContext = {}) => {
  const factText = factContext.fact_text || ''
  const groups = getRuleKeywordGroups(rule)
  const sceneOptions = flattenConceptGroups(groups.scene)
  const abnormalOptions = flattenConceptGroups(groups.abnormal)
  const excludedOptions = flattenConceptGroups(groups.excluded)
  const sceneHits = sceneOptions.filter((keyword) => factText.includes(keyword))
  const abnormalHits = abnormalOptions.filter((keyword) => factText.includes(keyword))
  const excludedHits = excludedOptions.filter((keyword) => factText.includes(keyword))
  const requiredResult = matchConceptGroups(groups.required, factText)
  const optionalResult = matchConceptGroups(groups.optional, factText)
  const legacyHits = flattenConceptGroups(groups.legacy).filter((keyword) => factText.includes(keyword))
  const usesStructuredGroups = groups.required.length > 0
  const scenePassed = !sceneOptions.length || sceneHits.length > 0
  const abnormalPassed = !abnormalOptions.length || abnormalHits.length > 0
  const requiredPassed = !requiredResult.missing.length
  const legacyThreshold = Math.min(2, flattenConceptGroups(groups.legacy).length)
  const legacyPassed = legacyThreshold > 0 && legacyHits.length >= legacyThreshold
  const strong = !excludedHits.length && scenePassed && abnormalPassed && (
    usesStructuredGroups ? requiredPassed : legacyPassed
  )
  const score = excludedHits.length
    ? -100
    : (strong
      ? 20 + requiredResult.matched.length * 4 + sceneHits.length * 2 + abnormalHits.length * 2 + optionalResult.matched.length
      : legacyHits.length + requiredResult.matched.length * 3 + optionalResult.matched.length)

  let reason = '规则条件未满足'
  if (excludedHits.length) reason = '命中排除条件：' + excludedHits.join('、')
  else if (!scenePassed) reason = '缺少适用场景：' + sceneOptions.join(' / ')
  else if (!abnormalPassed) reason = '缺少异常状态：' + abnormalOptions.join(' / ')
  else if (usesStructuredGroups && !requiredPassed) reason = '缺少必备事实：' + requiredResult.missing.join('；')
  else if (!usesStructuredGroups && !legacyPassed) reason = '旧规则关键词仅命中 ' + legacyHits.length + '/' + (legacyThreshold || 0)
  else if (strong) reason = '必备事实、适用场景和异常状态均已满足'

  return {
    matched: strong,
    score,
    reason,
    uses_structured_groups: usesStructuredGroups,
    matched_terms: uniqueList([
      ...sceneHits,
      ...abnormalHits,
      ...requiredResult.matched.flatMap((item) => item.hits),
      ...optionalResult.matched.flatMap((item) => item.hits),
      ...legacyHits,
    ]),
    missing_required_groups: requiredResult.missing,
    excluded_terms: excludedHits,
    inferred_terms: factContext.inferred_terms || [],
  }
}

/** 根据规则证据模式生成检查员需要补充的证据清单。 */
const buildMissingEvidence = (rule = {}) => {
  const items = []
  const mode = rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review')
  if (mode === 'image_plus_context') items.push(rule.required_context || '补充行业、作业类型或设备用途等现场上下文')
  if (mode === 'image_plus_record' || rule.record_required) items.push('补充台账、审批、检测、维修或培训记录')
  if (mode === 'image_plus_measurement' || rule.measurement_required) items.push('补充现场量测、检测结果或带比例尺证据')
  if (mode === 'manual_review') items.push(rule.required_context || '该规则必须由检查员结合现场资料人工复核')
  return uniqueList(items)
}
/** 生成前端可展示的规则诊断快照。 */
const buildRuleDiagnostic = (rule, evaluation) => ({
  rule_id: Number(rule.id),
  rule_name: rule.name,
  matched: !!evaluation.matched,
  score: Number(evaluation.score || 0),
  reason: evaluation.reason,
  uses_structured_groups: !!evaluation.uses_structured_groups,
  matched_terms: evaluation.matched_terms || [],
  missing_required_groups: evaluation.missing_required_groups || [],
  excluded_terms: evaluation.excluded_terms || [],
  inferred_terms: evaluation.inferred_terms || [],
  evidence_mode: rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review'),
  required_context: rule.required_context || '',
  measurement_required: !!rule.measurement_required,
  record_required: !!rule.record_required,
  clause_type: rule.clause_type || '现场直接义务',
  missing_evidence: buildMissingEvidence(rule),
  clause_count: Array.isArray(rule.clause_refs) ? rule.clause_refs.length : 0,
})

/** 将规则关联条文转成报告可用引用格式 */
const buildLegalRefs = (rule) => (rule.clause_refs || []).map((ref) => ({
  rule_id: Number(rule.id),
  rule_name: rule.name,
  knowledge_clause_id: Number(ref.clause_id),
  knowledge_id: ref.knowledge_id ? Number(ref.knowledge_id) : null,
  source_title: ref.source_title || '',
  source_code: ref.source_code || '',
  clause_no: ref.clause_no || '',
  content: ref.content || '',
  match_keyword: rule.name,
  basis_type: ref.basis_type || 'primary',
  clause_type: ref.clause_type || rule.clause_type || '现场直接义务',
  source_page_no: ref.source_page_no ? Number(ref.source_page_no) : null,
  applicability_level: (ref.basis_type || 'primary') === 'primary' ? 'high' : 'supporting',
  applicability_notice: (ref.basis_type || 'primary') === 'primary'
    ? '该条文由正式隐患规则直接绑定并已校验。'
    : '该条文为正式规则的补充依据。',
}))

/** 将本地条文命中结果转成报告引用结构 */
const buildClauseRefs = (clauses = []) => clauses.map((clause, index) => ({
  knowledge_clause_id: Number(clause.id),
  knowledge_id: clause.knowledge_id ? Number(clause.knowledge_id) : null,
  source_title: clause.source_title || '',
  source_code: clause.source_code || '',
  clause_no: clause.clause_no || '',
  content: clause.content || '',
  match_keyword: clause.match_keyword || '',
  sort: Number(clause.sort ?? index) || 0,
  applicability_level: clause.applicability_level || 'medium',
  applicability_notice: clause.applicability_notice || '条文与现场关键词相关，但尚未通过正式规则确认适用性。',
  match_keywords: clause.match_keywords || [],
  match_score: Number(clause.match_score || 0),
}))

/** 把引用依据转换为旧报告生成兼容的 reference_standards */
const buildReferenceStandards = (legalRefs = []) => legalRefs.map((ref) => ({
  name: ref.source_title || '',
  code: ref.source_code || '',
  clause: ref.clause_no || '',
  content: ref.content || '',
}))

/** 检查图片事实与条文场景是否存在明确冲突。 */
const findClauseSceneConflict = (clause = {}, factText = '') => {
  const content = [clause.source_title, clause.source_code, clause.content].join(' ')
  if (/(室内|墙内|消火栓箱)/.test(factText) && /室外消火栓/.test(content)) {
    return '图片为室内消火栓箱，条文仅针对室外消火栓。'
  }
  if (/室外消火栓/.test(factText) && /室内消火栓/.test(content)) {
    return '图片为室外消火栓，条文仅针对室内消火栓。'
  }
  return ''
}

/** 产品材料、结构、试验和制造要求不能反向证明现场人员行为违法。 */
const isProductTechnicalClause = (clause = {}) => {
  const title = normalizeText(clause.source_title)
  const content = normalizeText(clause.content)
  const productContext = /(安全帽|灭火器|防火门|灯具|设备|产品)/.test(title)
  const technicalContent = /(分类|型号|材料|原料|部件|结构|尺寸|质量|性能|试验|检验规则|标识|包装|运输|制造|安装牢固|帽箍|帽壳)/.test(content)
  const fieldDuty = /(作业人员|从业人员|现场人员|进入.{0,12}(作业|现场|区域)|应佩戴|正确佩戴|未佩戴|检查应符合)/.test(content)
  return productContext && technicalContent && !fieldDuty
}

/** 评分法规条文，同时标记直接依据、一般参考、处罚补充或场景冲突。 */
const evaluateClauseCandidate = (clause, factText, keywords = []) => {
  const haystack = [
    clause.source_title,
    clause.source_code,
    clause.clause_no,
    clause.content,
    clause.keywords,
  ].join(' ')
  const matchKeywords = uniqueList(keywords.filter((keyword) => keyword.length <= 24 && haystack.includes(keyword)))
  const conflict = findClauseSceneConflict(clause, factText)
  if (conflict) {
    return { score: -100, applicability_level: 'conflict', applicability_notice: conflict, match_keywords: matchKeywords }
  }
  const content = normalizeText(clause.content)
  const isPenaltyClause = /(罚款|处罚|法律责任|处警告|追究责任)/.test(content)
  const isDirectDecisionClause = /(不得|应当|必须|严禁|禁止|应符合|检查应符合)/.test(content)
  const isProductRequirement = isProductTechnicalClause(clause)
  let score = Number(clause.match_score || 0) + matchKeywords.length * 3
  let applicabilityLevel = 'medium'
  let applicabilityNotice = '条文与现场事实关键词相关，但尚未通过正式规则确认适用性。'
  if (isProductRequirement) {
    score = -20
    applicabilityLevel = 'supporting'
    applicabilityNotice = '该条文规范产品材料、结构、试验或制造要求，不能直接证明现场人员行为违反安全义务。'
  } else if (isPenaltyClause) {
    score -= 5
    applicabilityLevel = 'supporting'
    applicabilityNotice = '该条文主要规定法律责任或处罚，只作为补充依据。'
  } else if (isDirectDecisionClause && matchKeywords.length) {
    score += 4
    applicabilityLevel = 'high'
    applicabilityNotice = '条文包含直接禁止或检查要求，且与现场对象关键词一致。'
  }
  return { score, applicability_level: applicabilityLevel, applicability_notice: applicabilityNotice, match_keywords: matchKeywords }
}

/** 选择与当前图片最相关的 1~3 条本地法规依据，并排除场景冲突条文。 */
const pickRelevantClauses = (clauseCandidates = [], { imageFact = null, facts = null, prompt = '' } = {}) => {
  const factText = [
    ...(imageFact?.visible_facts || []),
    ...(imageFact?.uncertain_points || []),
    ...(imageFact?.suggested_keywords || []),
  ].join(' ')
  const keywords = uniqueList([
    ...(imageFact?.suggested_keywords || []).map((item) => normalizeText(item)),
    ...(imageFact?.visible_facts || []).flatMap((item) => splitSearchKeywords(item)),
    ...splitSearchKeywords(prompt),
    ...expandClauseSearchTerms(prompt, imageFact?.suggested_keywords, imageFact?.visible_facts),
  ])
  return clauseCandidates
    .filter(isDecisionClause)
    .map((clause) => ({ clause, evaluation: evaluateClauseCandidate(clause, factText, keywords) }))
    .filter((item) => item.evaluation.score > 0 && item.evaluation.applicability_level === 'high')
    .sort((a, b) => (
      b.evaluation.score - a.evaluation.score
      || String(a.clause.content || '').length - String(b.clause.content || '').length
      || Number(a.clause.sort || 0) - Number(b.clause.sort || 0)
    ))
    .slice(0, 3)
    .map(({ clause, evaluation }) => ({
      ...clause,
      applicability_level: evaluation.applicability_level,
      applicability_notice: evaluation.applicability_notice,
      match_keywords: evaluation.match_keywords,
      match_score: evaluation.score,
    }))
}

/** 正文只展示最强依据，完整依据仍保存在报告引用快照中 */
const pickPrimaryLegalRefs = (legalRefs = [], limit = 2) => {
  const seen = new Set()
  const result = []
  const orderedRefs = [...legalRefs].sort((a, b) => {
    const weight = { primary: 0, major_judgement: 1, supporting: 2 }
    return (weight[a.basis_type || 'primary'] ?? 3) - (weight[b.basis_type || 'primary'] ?? 3)
  })
  for (const ref of orderedRefs) {
    const key = [
      ref.source_title,
      ref.source_code,
      ref.clause_no,
    ].map((item) => normalizeText(item)).join('|')
    if (!key.trim() || seen.has(key)) continue
    seen.add(key)
    result.push(ref)
    if (result.length >= limit) break
  }
  return result
}

/** 把法规依据格式化为报告正文说明 */
const formatLegalBasis = (legalRefs = []) => legalRefs.map((ref) => (
  `${ref.basis_type === 'supporting' ? '补充依据' : '主依据'}《${ref.source_title}》${ref.source_code ? `（${ref.source_code}）` : ''}${ref.clause_no || ''}：${ref.content}`
)).join('；')
/** 汇总规则评估结果中的风险等级 */
const summarizeHazardLevel = (items = []) => {
  if (items.some((item) => item.hazard_level === '重大隐患')) return '重大隐患'
  if (items.some((item) => item.hazard_level === '疑似重大隐患')) return '疑似重大隐患'
  if (items.some((item) => item.hazard_level === '一般隐患')) return '一般隐患'
  return items[0]?.hazard_level || '需人工复核'
}

/** 根据每张图片的结果推断整体可信度 */
const summarizeConfidence = (items = []) => {
  const counts = {
    high: items.filter((item) => item.confidence_level === 'high').length,
    medium: items.filter((item) => item.confidence_level === 'medium').length,
    low: items.filter((item) => item.confidence_level === 'low').length,
  }
  if (counts.low > 0) {
    return { confidence_level: 'low', analysis_basis_type: 'ai_fallback', counts }
  }
  if (counts.medium > 0) {
    return { confidence_level: 'medium', analysis_basis_type: 'local_clause', counts }
  }
  return { confidence_level: 'high', analysis_basis_type: 'local_rule', counts }
}

/** 生成整体依据说明，帮助前端和报告解释可信度 */
const buildBasisNotice = ({ confidence_level, counts }) => {
  if (confidence_level === 'high') {
    return '命中本地启用隐患规则，并关联已校验法规条文，可作为高可信判断依据。'
  }
  if (confidence_level === 'medium') {
    return counts.high > 0
      ? '部分图片命中本地启用规则，部分图片仅命中本地法规条文参考；整体按中可信结果处理，需人工复核。'
      : '未命中正式隐患规则，但已检索到本地正式法规条文；本次结果仅作为中可信参考，需人工复核。'
  }
  return counts.high > 0 || counts.medium > 0
    ? '部分图片已命中本地规则或条文，但仍有图片未找到本地依据，已补充低可信 AI 参考；整体需人工复核。'
    : '未命中本地规则或条文，以下为低可信 AI 参考，不得直接作为正式结论。'
}

/** 生成综合建议，避免不同可信度下的提示风格混乱 */
const buildComprehensiveOpinion = ({ confidence_level, hasFormalRuleMatch, hasClauseMatch }) => {
  if (confidence_level === 'high') {
    return {
      improvement_directions: [
        { title: '按命中规则落实整改', content: '请优先处理命中的隐患规则，明确整改责任人、整改时限和复查要求，形成整改闭环。' },
        { title: '保留法规依据追溯', content: '本次结果已绑定本地已校验法规条文，人工确认时请结合现场位置、作业状态和附加证据复核条文适用性。' },
      ],
      general_suggestions: '本次结果已命中本地启用规则，可作为高可信初判依据；正式报告仍需人工确认后生成。',
    }
  }
  if (confidence_level === 'medium') {
    return {
      improvement_directions: [
        { title: '补充正式规则', content: '当前图片已命中本地法规条文，但尚未命中正式隐患规则，建议管理员补充对应规则，提升后续自动判断稳定性。' },
        { title: '补强现场证据', content: '建议补充现场部位照片、作业状态、台账或检测资料，由安全管理人员结合条文进行人工复核。' },
      ],
      general_suggestions: hasFormalRuleMatch
        ? '本次结果同时包含规则命中和法规参考，未命中规则的部分需重点人工复核。'
        : '本次结果仅基于本地法规条文参考，尚未命中正式隐患规则，需人工复核后再形成正式结论。',
    }
  }
  return {
    improvement_directions: [
      { title: '优先人工复核', content: '当前未找到本地规则或条文依据，请由检查员补充现场描述、拍摄角度和相关资料后进行人工复核。' },
      { title: '完善知识库覆盖', content: hasClauseMatch || hasFormalRuleMatch ? '建议结合未覆盖场景补充规则颗粒度。' : '建议管理员补充对应行业法规条文和隐患规则，减少后续低可信结果。' },
    ],
    general_suggestions: '本次结果为低可信 AI 参考，不得直接作为重大隐患正式结论，请结合人工判断和补充证据后再确认。',
  }
}

/** 组装高可信规则命中结果 */
const buildHighConfidenceItem = ({ imageIndex, imageFact, scoredRules = [], ruleDiagnostics = [] }) => {
  const facts = imageFact.visible_facts || []
  const uncertainPoints = imageFact.uncertain_points || []
  const primaryRule = scoredRules[0]
  const legalRefs = scoredRules.flatMap(buildLegalRefs)
  const primaryLegalRefs = pickPrimaryLegalRefs(buildLegalRefs(primaryRule), 2)
  const evidenceSufficiency = primaryRule.image_evidence_supported ? 'sufficient' : 'partial'
  const hazardLevel = evidenceSufficiency === 'sufficient'
    ? primaryRule.hazard_level
    : (primaryRule.insufficient_evidence_level || '需人工复核')
  const reviewRequired = evidenceSufficiency !== 'sufficient' || STRICT_LEVELS.has(hazardLevel)

  return {
    image_id: imageIndex + 1,
    hazard_description: facts.length
      ? `图片可见事实：${facts.join('；')}。命中规则：${primaryRule.name}。`
      : `命中规则：${primaryRule.name}，但可见事实不足，需人工复核。`,
    hazard_level: hazardLevel,
    basis: legalRefs.length
      ? formatLegalBasis(primaryLegalRefs.length ? primaryLegalRefs : pickPrimaryLegalRefs(legalRefs, 2))
      : '规则已命中，但暂未读取到关联条文快照，需人工复核。',
    suggestion: primaryRule.rectification_template || '请根据命中规则要求完成整改并复查。',
    risk_analysis: '图片可见异常满足“' + primaryRule.name + '”规则，可能影响相关设施、作业或防护措施的正常安全功能。',
    possible_consequences: '如不及时整改，可能导致风险控制措施失效，并在事故或应急状态下扩大人员伤害和财产损失。',
    report_draft: facts.length
      ? '现场检查发现：' + facts.join('；') + '。经本地启用规则判定，命中“' + primaryRule.name + '”，建议按规则整改模板立即落实并复查。'
      : '现场检查疑似命中“' + primaryRule.name + '”，需补充可见事实后完善报告。',
    responsibility: '企业安全管理部门',
    visible_facts: facts,
    uncertain_points: uncertainPoints,
    matched_rules: scoredRules.map((rule) => ({
      id: Number(rule.id),
      name: rule.name,
      hazard_level: rule.hazard_level,
      image_evidence_supported: !!rule.image_evidence_supported,
      evidence_mode: rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review'),
      required_context: rule.required_context || '',
      measurement_required: !!rule.measurement_required,
      record_required: !!rule.record_required,
      clause_type: rule.clause_type || '现场直接义务',
      insufficient_evidence_level: rule.insufficient_evidence_level,
      match_reason: rule.match_diagnostic?.reason || '',
      matched_terms: rule.match_diagnostic?.matched_terms || [],
      inferred_terms: rule.match_diagnostic?.inferred_terms || [],
    })),
    legal_refs: legalRefs,
    evidence_sufficiency: evidenceSufficiency,
    missing_evidence: [],
    review_required: reviewRequired,
    confidence_level: 'high',
    analysis_basis_type: 'local_rule',
    conclusion_source: 'formal_rule',
    basis_source: 'verified_rule_clause',
    suggestion_source: 'approved_rule_template',
    ai_advisory_used: false,
    matching_explanation: '图片可见事实满足正式规则的必备概念组，且规则关联已校验现行条文。',
    rule_match_diagnostics: ruleDiagnostics,
  }
}

/** 组装中可信本地法规参考结果 */
const buildMediumConfidenceItem = ({ imageIndex, imageFact, clauseRefs = [], advisoryRules = [], ruleDiagnostics = [] }) => {
  const facts = imageFact.visible_facts || []
  const uncertainPoints = imageFact.uncertain_points || []
  const legalRefs = advisoryRules.length ? advisoryRules.flatMap(buildLegalRefs) : buildClauseRefs(clauseRefs)
  const primaryLegalRefs = pickPrimaryLegalRefs(legalRefs, 3)
  return {
    image_id: imageIndex + 1,
    hazard_description: facts.length
      ? `图片可见事实：${facts.join('；')}。未命中正式隐患规则，但检索到相关本地法规条文，需人工复核。`
      : '图片证据有限，已检索到相关本地法规条文，需人工复核。',
    hazard_level: '需人工复核',
    basis: legalRefs.length
      ? formatLegalBasis(primaryLegalRefs)
      : '已检索到本地法规条文，但当前条文快照不完整，需人工复核。',
    suggestion: '先对图片所示异常区域采取清理、隔离、恢复可用状态等现场措施，再按照命中的条文要求检查相关设施或作业条件，并记录整改前后照片。',
    risk_analysis: facts.length
      ? '图片显示：' + facts.join('；') + '。这些异常可能削弱现场设施可用性、通行条件或人员防护效果。'
      : '图片证据有限，但本地条文提示该场景存在需要处理的安全要求。',
    possible_consequences: '若异常持续存在，可能造成设施无法及时使用、人员通行或操作受阻，并增加事故发生后果。',
    report_draft: facts.length
      ? '现场检查发现：' + facts.join('；') + '。本次已检索到相关本地法规条文，建议结合现场位置和设施状态落实整改，并在报告结尾标注需人工复核条文适用性。'
      : '现场图片证据有限，已检索到相关本地法规条文，建议补充现场信息后完善检查报告。',
    responsibility: '企业安全管理部门',
    visible_facts: facts,
    uncertain_points: uncertainPoints,
    matched_rules: advisoryRules.map((rule) => ({
      id: Number(rule.id),
      name: rule.name,
      hazard_level: rule.hazard_level,
      evidence_mode: rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review'),
      required_context: rule.required_context || '',
      measurement_required: !!rule.measurement_required,
      record_required: !!rule.record_required,
      clause_type: rule.clause_type || '现场直接义务',
      missing_evidence: buildMissingEvidence(rule),
    })),
    legal_refs: legalRefs,
    missing_evidence: uniqueList(advisoryRules.flatMap(buildMissingEvidence)),
    evidence_sufficiency: facts.length ? 'partial' : 'insufficient',
    review_required: true,
    confidence_level: 'medium',
    analysis_basis_type: 'local_clause',
    conclusion_source: 'local_clause_reference',
    basis_source: 'retrieved_verified_clause',
    suggestion_source: 'system_advisory',
    ai_advisory_used: false,
    matching_explanation: '未满足正式规则的全部必备概念组，但检索到无场景冲突的本地现行条文。',
    rule_match_diagnostics: ruleDiagnostics,
  }
}

/** 组装低可信占位结果，后续可由 AI 兜底补充描述 */
const buildLowConfidenceItem = ({ imageIndex, imageFact, ruleDiagnostics = [] }) => {
  const facts = imageFact.visible_facts || []
  const uncertainPoints = imageFact.uncertain_points || []
  return {
    image_id: imageIndex + 1,
    hazard_description: facts.length
      ? `图片可见事实：${facts.join('；')}。当前未命中本地规则或条文依据，以下仅提供低可信 AI 参考。`
      : '未能提取到足够现场事实，且未找到本地规则或条文依据，以下仅提供低可信 AI 参考。',
    hazard_level: '需人工复核',
    basis: LOW_CONFIDENCE_PLACEHOLDER_BASIS,
    suggestion: '根据图片可见异常先采取不扩大风险的临时控制措施，补拍关键部位并核实设备、作业和现场管理状态，再选择是否采用 AI 生成的报告草稿。',
    risk_analysis: facts.length
      ? '图片显示：' + facts.join('；') + '。由于本地规则和条文尚未覆盖该场景，以下风险判断由 AI 基于可见事实补充。'
      : '图片可见事实不足，AI 只能提供低可信风险提示。',
    possible_consequences: '异常可能影响现场安全条件，但具体事故类型和严重程度需要结合现场用途、作业状态和补充证据确认。',
    report_draft: facts.length
      ? '现场检查发现：' + facts.join('；') + '。当前未找到本地规则或条文依据，建议将本段作为 AI 参考草稿，并在报告结尾注明依据待补充。'
      : '当前图片证据不足且未找到本地依据，建议补充资料后再形成报告。',
    responsibility: '企业安全管理部门',
    visible_facts: facts,
    uncertain_points: uncertainPoints,
    matched_rules: [],
    legal_refs: [],
    evidence_sufficiency: 'insufficient',
    review_required: true,
    confidence_level: 'low',
    analysis_basis_type: 'ai_fallback',
    conclusion_source: 'ai_visible_fact_analysis',
    basis_source: 'no_local_basis',
    suggestion_source: 'system_advisory',
    ai_advisory_used: false,
    matching_explanation: '未满足正式规则必备概念组，也未检索到可适用的本地现行条文。',
    rule_match_diagnostics: ruleDiagnostics,
  }
}

/** 将中、低可信图片与 AI 补充分析合并；可信度只表示依据权威程度，不阻断结果生成。 */
const mergeAdvisoryAnalysis = (assessment = {}, fallback = null) => {
  const fallbackItems = Array.isArray(fallback?.items) ? fallback.items : []
  const fallbackMap = new Map(
    fallbackItems.map((item) => [Number(item.image_id || 0), item])
  )
  const mergedItems = (Array.isArray(assessment.items) ? assessment.items : []).map((item) => {
    const extra = fallbackMap.get(Number(item.image_id || 0))
    if (!extra) return item
    return {
      ...item,
      hazard_description: normalizeText(extra.hazard_description) || item.hazard_description,
      risk_analysis: normalizeText(extra.risk_analysis) || item.risk_analysis,
      possible_consequences: normalizeText(extra.possible_consequences) || item.possible_consequences,
      suggestion: normalizeText(extra.suggestion) || item.suggestion,
      report_draft: normalizeText(extra.report_draft) || item.report_draft,
      suggestion_source: 'ai_advisory',
      uncertain_points: uniqueList([...(item.uncertain_points || []), ...((extra.uncertain_points || []).map((point) => normalizeText(point)).filter(Boolean))]),
      ai_advisory_used: true,
    }
  })
  return {
    ...assessment,
    items: mergedItems,
    pending_advisory_images: [],
    comprehensive_opinion: {
      ...(assessment.comprehensive_opinion || { improvement_directions: [], general_suggestions: '' }),
      general_suggestions: normalizeText(fallback?.general_suggestions) || assessment?.comprehensive_opinion?.general_suggestions || '',
    },
  }
}

/** 规则驱动隐患评估服务 */
const hazardAssessmentService = {
  /** 根据 AI 抽取事实和本地启用规则形成最终初判 */
  async assess({ factExtraction, imageCount = 0, enterprise = null, prompt = '' } = {}) {
    const facts = normalizeFactExtraction(factExtraction, imageCount)
    if (!facts.can_continue_assessment) {
      return {
        ...facts,
        items: [],
        matched_rules: [],
        legal_refs: [],
        reference_standards: [],
        hazard_level: '非业务图片',
        evidence_sufficiency: 'not_applicable',
        review_required: true,
        confidence_level: 'non_business',
        analysis_basis_type: 'non_business',
        fallback_used: false,
        basis_notice: facts.scene_reason || '图片内容与安全生产检查场景无关，系统不生成正式报告。',
        report_allowed: false,
        report_block_reason: facts.scene_reason || '图片内容与安全生产检查场景无关，系统不生成正式报告。',
        pending_advisory_images: [],
        comprehensive_opinion: {
          improvement_directions: [],
          general_suggestions: '当前图片不属于安全生产检查场景，请上传现场设备、作业环境、消防设施、施工区域等相关图片后重新分析。',
        },
      }
    }

    const categoryId = enterprise?.knowledge_category_id || null
    const rules = await hazardRuleDal.findActiveForAssessment({
      category_id: categoryId,
      limit: 200,
    })
    const items = []
    for (let index = 0; index < facts.image_facts.length; index += 1) {
      const imageFact = facts.image_facts[index]
      const factContext = buildNormalizedRuleFacts(imageFact)
      const evaluatedRules = rules.map((rule) => ({
        rule,
        evaluation: evaluateRuleMatch(rule, factContext),
      }))
      const ruleDiagnostics = evaluatedRules
        .map(({ rule, evaluation }) => buildRuleDiagnostic(rule, evaluation))
        .sort((a, b) => Number(b.matched) - Number(a.matched) || b.score - a.score || a.rule_id - b.rule_id)
        .slice(0, 5)
      const scoredRules = evaluatedRules
        .filter(({ rule, evaluation }) => (
          // 只有图片证据足以独立判断的规则，才允许进入高可信正式规则路径。
          // 需要标签、台账、量测或作业上下文的规则即使关键词命中，也只能进入中/低可信复核路径。
          evaluation.matched
          && rule.image_evidence_supported
          && (rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review')) === 'image_only'
          && (rule.clause_type || '现场直接义务') === '现场直接义务'
          && Array.isArray(rule.clause_refs)
          && rule.clause_refs.length > 0
        ))
        .sort((a, b) => b.evaluation.score - a.evaluation.score || Number(a.rule.id) - Number(b.rule.id))
        .slice(0, 3)
        .map(({ rule, evaluation }) => ({ ...rule, match_diagnostic: buildRuleDiagnostic(rule, evaluation) }))

      if (scoredRules.length) {
        items.push(buildHighConfidenceItem({ imageIndex: index, imageFact, scoredRules, ruleDiagnostics }))
        continue
      }

      const advisoryRules = evaluatedRules
        .filter(({ rule, evaluation }) => (
          evaluation.matched
          && (rule.evidence_mode || (rule.image_evidence_supported ? 'image_only' : 'manual_review')) !== 'image_only'
          && Array.isArray(rule.clause_refs)
          && rule.clause_refs.length > 0
        ))
        .sort((a, b) => b.evaluation.score - a.evaluation.score || Number(a.rule.id) - Number(b.rule.id))
        .slice(0, 3)
        .map(({ rule, evaluation }) => ({ ...rule, match_diagnostic: buildRuleDiagnostic(rule, evaluation) }))

      if (advisoryRules.length) {
        items.push(buildMediumConfidenceItem({ imageIndex: index, imageFact, advisoryRules, ruleDiagnostics }))
        continue
      }
      const clauseCandidates = await knowledgeClauseDal.searchVerifiedActiveByKeywords({
        keywords: buildSearchKeywords({ facts, imageFact, prompt, enterprise }),
        category_id: categoryId,
        limit: 20,
      })
      let clauses = pickRelevantClauses(clauseCandidates, { imageFact, facts, prompt })
      if (!clauses.length && categoryId) {
        const globalClauseCandidates = await knowledgeClauseDal.searchVerifiedActiveByKeywords({
          keywords: buildSearchKeywords({ facts, imageFact, prompt, enterprise }),
          category_id: null,
          limit: 20,
        })
        clauses = pickRelevantClauses(globalClauseCandidates, { imageFact, facts, prompt })
      }
      if (clauses.length) {
        items.push(buildMediumConfidenceItem({ imageIndex: index, imageFact, clauseRefs: clauses, ruleDiagnostics }))
        continue
      }

      items.push(buildLowConfidenceItem({ imageIndex: index, imageFact, ruleDiagnostics }))
    }

    const legalRefs = uniqueList(items.flatMap((item) => (
      (item.legal_refs || []).map((ref) => JSON.stringify(ref))
    ))).map((item) => JSON.parse(item))
    const matchedRules = uniqueList(items.flatMap((item) => (
      (item.matched_rules || []).map((rule) => JSON.stringify(rule))
    ))).map((item) => JSON.parse(item))
    const evidenceLevels = new Set(items.map((item) => item.evidence_sufficiency))
    const confidenceSummary = summarizeConfidence(items)
    const hasFormalRuleMatch = items.some((item) => item.analysis_basis_type === 'local_rule')
    const hasClauseMatch = items.some((item) => item.analysis_basis_type === 'local_clause')
    const pendingAdvisoryImages = items
      .filter((item) => item.analysis_basis_type !== 'local_rule')
      .map((item) => ({
        image_id: item.image_id,
        confidence_level: item.confidence_level,
        analysis_basis_type: item.analysis_basis_type,
        visible_facts: item.visible_facts || [],
        uncertain_points: item.uncertain_points || [],
        suggested_keywords: facts.image_facts.find((imageFact) => Number(imageFact.image_id) === Number(item.image_id))?.suggested_keywords || [],
        legal_refs: item.legal_refs || [],
      }))

    return {
      ...facts,
      items,
      matched_rules: matchedRules,
      rule_match_diagnostics: items.flatMap((item) => (item.rule_match_diagnostics || []).map((diagnostic) => ({
        ...diagnostic,
        image_id: item.image_id,
      }))),
      legal_refs: legalRefs,
      reference_standards: buildReferenceStandards(legalRefs),
      hazard_level: summarizeHazardLevel(items),
      evidence_sufficiency: evidenceLevels.has('insufficient')
        ? 'insufficient'
        : (evidenceLevels.has('partial') ? 'partial' : 'sufficient'),
      review_required: items.some((item) => item.review_required),
      confidence_level: confidenceSummary.confidence_level,
      analysis_basis_type: confidenceSummary.analysis_basis_type,
      confidence_counts: confidenceSummary.counts,
      fallback_used: confidenceSummary.confidence_level !== 'high',
      basis_notice: buildBasisNotice(confidenceSummary),
      source_trace: {
        conclusion_source: confidenceSummary.confidence_level === 'high' ? 'formal_rule' : (confidenceSummary.confidence_level === 'medium' ? 'local_clause_reference' : 'ai_visible_fact_analysis'),
        basis_source: confidenceSummary.confidence_level === 'high' ? 'verified_rule_clause' : (confidenceSummary.confidence_level === 'medium' ? 'retrieved_verified_clause' : 'no_local_basis'),
        suggestion_source: confidenceSummary.confidence_level === 'high' ? 'approved_rule_template' : 'ai_advisory',
      },
      report_allowed: true,
      report_block_reason: '',
      pending_advisory_images: pendingAdvisoryImages,
      comprehensive_opinion: buildComprehensiveOpinion({
        confidence_level: confidenceSummary.confidence_level,
        hasFormalRuleMatch,
        hasClauseMatch,
      }),
    }
  },
}

module.exports = {
  hazardAssessmentService,
  mergeAdvisoryAnalysis,
  mergeLowConfidenceFallback: mergeAdvisoryAnalysis,
  normalizeFactExtraction,
  evaluateRuleMatch,
  evaluateClauseCandidate,
  buildNormalizedRuleFacts,
}
