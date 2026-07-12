const db = require('../dal/db')
const hazardRuleDal = require('../dal/hazardRuleDal')

/**
 * 本批补充规则只使用已从官方 PDF 逐条核对的条文。
 * 危化品仓储、特殊作业和粉尘防爆文件虽然已经下载，但因字体映射异常，暂不在本批启用。
 */
const SUPPLEMENTAL_RULES = [
  {
    seed_key: 'industrial_guardrail_missing',
    category_name: '建筑施工安全',
    name: '工业平台防护栏杆缺失',
    hazard_level: '一般隐患',
    hazard_object: '工业平台或通道防护栏杆',
    abnormal_state: '防护栏杆缺失,扶手缺失,中间栏杆缺失,立柱缺失',
    scene_scope: '工业平台,工作平台,工业通道,作业场所,临边',
    visible_fact_keywords: '工业平台,工作平台,通道,作业场所,临边,防护栏杆,扶手,中间栏杆,立柱,缺失',
    required_keywords: '工业平台|工作平台|工业通道|作业场所|临边,防护栏杆|扶手|中间栏杆|立柱,缺失|无|未设置|断开',
    optional_keywords: '敞开边缘,高处,坠落风险',
    excluded_keywords: '防护完整,临时拆除并设有等效防护',
    trigger_condition: '现场可见工业平台、通道或作业场所的敞开边缘缺少扶手、中间栏杆、立柱等防护栏杆构件，且不存在已确认的等效防护。',
    required_evidence: '图片需要同时显示工业平台或通道场景、敞开边缘以及防护栏杆构件缺失；无法确认场景用途时不得高可信判定。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即停止临边区域非必要作业，按平台和通道要求补齐扶手、中间栏杆、立柱等防护，并复查连接牢固性。',
    clauses: [{ source_code: 'GB 4053.3-2009', clause_no: '5.1.1', basis_type: 'primary', note: '直接要求防护栏杆构成，支持可见缺失判断' }],
  },
  {
    seed_key: 'safety_sign_obscured_or_damaged',
    category_name: '工贸行业安全',
    name: '安全标志缺失、损毁或被遮挡',
    hazard_level: '一般隐患',
    hazard_object: '安全标志牌',
    abnormal_state: '缺失,损毁,褪色,变形,开裂,剥落,遮挡,不可辨识',
    scene_scope: '作业场所,施工现场,生产区域,危险区域',
    visible_fact_keywords: '安全标志,警告标志,禁止标志,指令标志,提示标志,褪色,损毁,遮挡,不可辨识',
    required_keywords: '安全标志|警告标志|禁止标志|指令标志|提示标志,缺失|损毁|褪色|变形|开裂|剥落|遮挡|不可辨识',
    optional_keywords: '醒目位置,照明不足,标志牌破损',
    excluded_keywords: '临时施工标志已设置,正常清晰,仅为宣传海报',
    trigger_condition: '现场可见安全标志牌缺失、损毁、褪色、变形、开裂、剥落或被遮挡，导致标志信息不能正常识别。',
    required_evidence: '图片需要显示具体安全标志牌及其异常状态；检查周期、照明亮度和管理记录需要补充现场资料。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即清除遮挡或更换损坏、褪色、不可辨识的安全标志牌，并按现场危险源重新核对标志位置和照明条件。',
    clauses: [
      { source_code: 'GB 2894-2025', clause_no: '7.4.1', basis_type: 'primary', note: '列明标志缺失、损毁、褪色和遮挡等异常' },
      { source_code: 'GB 2894-2025', clause_no: '7.3.1', basis_type: 'supporting', note: '补充醒目位置和照明要求' },
    ],
  },
  {
    seed_key: 'industrial_pipe_identification_missing',
    category_name: '工贸行业安全',
    name: '工业管道物质名称、流向或危险标识缺失',
    hazard_level: '需人工复核',
    hazard_object: '工业管道识别标识',
    abnormal_state: '缺少物质名称,缺少流向,缺少危险标识',
    scene_scope: '工业管道,生产区域,危化品区域',
    visible_fact_keywords: '工业管道,管道,物质名称,流向,箭头,危险标识,危险化学品',
    required_keywords: '工业管道|管道,无标识|缺少标识|无介质名称|无流向|无箭头|危险标识缺失',
    optional_keywords: '化学品,可燃液体,有毒介质,生产区域',
    excluded_keywords: '非工业管道,装饰管道,标识清晰',
    trigger_condition: '现场确认属于工业管道后，可见管道缺少物质名称、流向或危险化学品危险标识。',
    required_evidence: '照片只能提示标识缺失；需要确认管道用途、介质和危险化学品属性，默认需要人工复核。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '核对管道介质和流向，按标准补充物质名称、流向及危险标识，并对交叉点、起止点和穿墙处进行复查。',
    clauses: [
      { source_code: 'GB 2894-2025', clause_no: '8.2.1', basis_type: 'primary', note: '规定工业管道识别符号应包含物质名称和流向' },
      { source_code: 'GB 2894-2025', clause_no: '8.3.1', basis_type: 'supporting', note: '危险化学品管道的危险标识要求' },
    ],
  },
  {
    seed_key: 'construction_ppe_not_provided',
    category_name: '建筑施工安全',
    name: '施工现场人员个体防护装备配备不足',
    hazard_level: '需人工复核',
    hazard_object: '施工现场人员个体防护装备',
    abnormal_state: '未配备,未佩戴,缺少反光马甲,缺少安全帽,缺少安全鞋',
    scene_scope: '施工现场,建筑施工,施工通道',
    visible_fact_keywords: '施工现场,作业人员,反光马甲,安全帽,安全鞋,未佩戴,缺少',
    required_keywords: '施工现场|建筑施工,人员|作业人员,未佩戴|缺少|未配备',
    optional_keywords: '反光马甲,安全帽,安全鞋',
    excluded_keywords: '非施工人员,参观人员,手持安全帽但未作业',
    trigger_condition: '施工现场照片中可见作业人员未佩戴安全帽、反光马甲或安全鞋，但照片不能证明所有进入现场人员的整体配备情况。',
    required_evidence: '图片可提示个体防护装备缺失；人员身份、作业状态和全员配备情况需要现场核验，默认不输出高可信。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '核对施工现场人员身份和作业状态，补齐反光马甲、安全帽、安全鞋等装备，并留存班前检查和发放记录。',
    clauses: [{ source_code: 'GB 39800.12-2025', clause_no: '6.3', basis_type: 'primary', note: '规定施工现场人员的反光马甲、安全帽和安全鞋配备' }],
  },
]

/** 查询并校验一条已正式审核且现行的法规条文。 */
async function findVerifiedClause(sourceCode, clauseNo) {
  const [rows] = await db.execute(
    `SELECT id, source_code, clause_no, verification_status, current_status
       FROM knowledge_clauses
      WHERE source_code = ?
        AND clause_no = ?
        AND status = 'active'
        AND verification_status = 'verified'
        AND current_status IN ('现行', '现行有效')
      LIMIT 1`,
    [sourceCode, clauseNo],
  )
  return rows[0] || null
}

/** 以 seed_key 幂等导入补充规则，避免重复创建。 */
async function importSupplementalRules() {
  const summary = { created: 0, updated: 0, skipped: 0, items: [] }
  for (const item of SUPPLEMENTAL_RULES) {
    const [categoryRows] = await db.execute(
      'SELECT id FROM knowledge_categories WHERE name = ? LIMIT 1',
      [item.category_name],
    )
    if (!categoryRows[0]) throw new Error(`缺少知识分类：${item.category_name}`)

    const clauseRefs = []
    for (const selector of item.clauses) {
      const clause = await findVerifiedClause(selector.source_code, selector.clause_no)
      if (!clause) {
        summary.skipped += 1
        summary.items.push({ seed_key: item.seed_key, status: 'skipped', reason: `缺少已校验现行条文：${selector.source_code} ${selector.clause_no}` })
        clauseRefs.length = 0
        break
      }
      clauseRefs.push({ clause_id: clause.id, basis_type: selector.basis_type, note: selector.note })
    }
    if (!clauseRefs.length) continue

    const payload = { ...item, category_id: categoryRows[0].id, is_active: false, status: 'active' }
    delete payload.category_name
    delete payload.clauses
    const existing = await hazardRuleDal.findBySeedKey(item.seed_key)
    if (existing) {
      await hazardRuleDal.updateById(existing.id, payload, clauseRefs)
      summary.updated += 1
      summary.items.push({ seed_key: item.seed_key, status: 'updated', rule_id: existing.id })
    } else {
      const id = await hazardRuleDal.create(payload, clauseRefs)
      summary.created += 1
      summary.items.push({ seed_key: item.seed_key, status: 'created', rule_id: id })
    }
  }
  return summary
}

if (require.main === module) {
  importSupplementalRules()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2))
      return db.end()
    })
    .catch(async (error) => {
      console.error(error)
      await db.end()
      process.exitCode = 1
    })
}

module.exports = { SUPPLEMENTAL_RULES, importSupplementalRules }
