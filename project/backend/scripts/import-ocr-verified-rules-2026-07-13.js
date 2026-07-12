const db = require('../dal/db')
const hazardRuleDal = require('../dal/hazardRuleDal')

/** 经 OCR 草稿和官方 PDF 原页双重核验的补充规则，首次导入一律停用。 */
const OCR_VERIFIED_RULES = [
  {
    seed_key: 'hazardous_chemical_stack_blocks_safety',
    category_name: '危险化学品与化工安全',
    name: '危化品堆码倒置或遮挡安全设施通道',
    hazard_level: '一般隐患',
    hazard_object: '危险化学品堆码',
    abnormal_state: '倒置,不牢固,遮挡消防设备,遮挡安全设施,遮挡安全标志,堵塞通道',
    scene_scope: '危险化学品仓库,危化品储存区,仓库通道',
    visible_fact_keywords: '危险化学品,包装桶,包装箱,堆码,倒置,倾斜,遮挡,消防设备,安全标志,通道',
    required_keywords: '危险化学品仓库|危化品储存区|危险化学品,堆码|包装桶|包装箱,倒置|不牢固|遮挡|堵塞通道',
    optional_keywords: '消防设备,安全设施,安全标志,仓库通道',
    excluded_keywords: '普通货物仓库,堆码整齐牢固,通道畅通',
    trigger_condition: '危险化学品仓库内可见堆码倒置、明显不牢固，或遮挡消防设备、安全设施、安全标志和通道。',
    required_evidence: '图片需要同时显示危化品储存场景、危险化学品包装或标签、堆码异常或被遮挡对象。无法确认货物性质时需人工复核。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '立即调整危化品堆码，恢复整齐、牢固、无倒置状态，清除消防设备、安全设施、安全标志和通道前的遮挡物。',
    clauses: [{ source_code: 'GB 15603-2022', clause_no: '6.2.1', basis_type: 'primary', note: '直接规定堆码状态和不得遮挡的对象' }],
  },
  {
    seed_key: 'hazardous_chemical_incompatible_storage',
    category_name: '危险化学品与化工安全',
    name: '危险化学品疑似禁忌混存',
    hazard_level: '需人工复核',
    hazard_object: '危险化学品储存分区',
    abnormal_state: '混存,未隔离,未分离储存',
    scene_scope: '危险化学品仓库,危化品储存区',
    visible_fact_keywords: '危险化学品,剧毒化学品,易燃气体,氧化性气体,标签,混存,同一区域',
    required_keywords: '危险化学品仓库|危化品储存区,危险化学品|化学品标签,混存|未隔离|未分离',
    optional_keywords: '剧毒化学品,易燃气体,氧化性气体,遇水放出易燃气体',
    excluded_keywords: '隔离储存,隔开储存,分离储存,无法识别标签',
    trigger_condition: '同一储存区域可见不同危险类别化学品疑似混存，且未见可靠隔离或分离措施。',
    required_evidence: '必须结合清晰标签、SDS或库存信息确认化学品类别和禁忌关系，照片不能单独形成高可信结论。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '核对化学品标签、SDS和安全相容矩阵，按隔离、隔开或分离储存要求重新分区并完善标识。',
    clauses: [
      { source_code: 'GB 15603-2022', clause_no: '5.9', basis_type: 'primary', note: '列明需要分离储存的危险化学品类别' },
      { source_code: 'GB 15603-2022', clause_no: '5.1', basis_type: 'supporting', note: '危险化学品隔离、隔开和分离储存通用要求' },
    ],
  },
  {
    seed_key: 'hot_work_combustible_control_missing',
    category_name: '危险化学品与化工安全',
    name: '动火现场易燃物未清理或防火措施不足',
    hazard_level: '一般隐患',
    hazard_object: '动火作业现场',
    abnormal_state: '易燃物未清理,开口未封盖,消防器材缺失,无专人监护',
    scene_scope: '危险化学品企业,动火作业,焊接,气割',
    visible_fact_keywords: '动火,焊接,气割,火花,易燃物,可燃物,孔洞,地沟,消防器材,监护人',
    required_keywords: '动火作业|焊接|气割|火花,易燃物未清理|可燃物未清理|开口未封盖|消防器材缺失',
    optional_keywords: '电缆桥架,孔洞,窨井,地沟,污水井,无监护人',
    excluded_keywords: '非动火作业,易燃物已清理,已封盖,消防器材已配置',
    trigger_condition: '正在进行动火、焊接或气割作业，现场或下方可见易燃物未清理、孔洞地沟未封盖，或明确缺少必要消防器材。',
    required_evidence: '图片需要显示正在进行的动火作业以及同一现场的可燃物、未封盖开口或消防器材状态；监护资格和距离要求需现场核验。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '暂停动火作业，清除周围和下方易燃物，对孔洞、地沟等采取封盖或隔离措施，配齐消防器材并落实专人监护。',
    clauses: [
      { source_code: 'GB 30871-2022', clause_no: '5.2.1', basis_type: 'primary', note: '规定监护、易燃物清理、防火措施和消防器材' },
      { source_code: 'GB 30871-2022', clause_no: '5.2.4', basis_type: 'supporting', note: '补充动火点周围和下方开口、可燃物的清理封盖要求' },
    ],
  },
  {
    seed_key: 'hot_work_gas_cylinder_unsafe',
    category_name: '危险化学品与化工安全',
    name: '气焊气割气瓶卧放或防倾倒措施缺失',
    hazard_level: '一般隐患',
    hazard_object: '氧气瓶和乙炔瓶',
    abnormal_state: '乙炔瓶卧放,未直立,无防倾倒,无防晒,无防回火装置',
    scene_scope: '气焊,气割,动火作业',
    visible_fact_keywords: '氧气瓶,乙炔瓶,气瓶,气焊,气割,卧放,倾倒,固定链,防倾倒',
    required_keywords: '气焊|气割|动火作业,乙炔瓶|氧气瓶|气瓶,卧放|未直立|无防倾倒|倾倒',
    optional_keywords: '无防晒,无防回火装置,间距不足',
    excluded_keywords: '直立固定,防倾倒措施完整,非作业状态规范存放',
    trigger_condition: '气焊或气割作业现场可见乙炔瓶卧放、气瓶未固定或明显缺少防倾倒措施。',
    required_evidence: '图片可判断卧放、倾倒和固定状态；5 m、10 m距离以及防回火装置需要量测或近景核验。',
    image_evidence_supported: true,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '停止使用并将乙炔瓶直立可靠固定，补充防倾倒、防晒和防回火措施，现场量测氧气瓶、乙炔瓶及动火点间距。',
    clauses: [{ source_code: 'GB 30871-2022', clause_no: '5.2.13', basis_type: 'primary', note: '气瓶直立、间距、防晒、防倾倒和防回火要求' }],
  },
  {
    seed_key: 'dust_explosion_warning_sign_missing',
    category_name: '工贸行业安全',
    name: '粉尘爆炸危险场所警示标识缺失',
    hazard_level: '需人工复核',
    hazard_object: '粉尘爆炸危险场所警示标识',
    abnormal_state: '警示标识缺失,标识不显著,标识被遮挡',
    scene_scope: '粉尘爆炸危险场所,涉粉生产区域,除尘设备区域',
    visible_fact_keywords: '粉尘,除尘系统,涉粉设备,出入口,警示标识,防爆标识,缺失',
    required_keywords: '粉尘爆炸危险场所|涉粉生产区域|除尘设备区域,警示标识缺失|无警示标识|标识被遮挡',
    optional_keywords: '粉尘积聚,重点危险设备,出入口',
    excluded_keywords: '非可燃性粉尘,标识清晰显著,普通灰尘',
    trigger_condition: '能够确认属于粉尘爆炸危险场所的出入口、生产区域或重点设备附近未见显著安全警示标识。',
    required_evidence: '必须先确认粉尘具有可燃爆炸危险；单张图片难以确认粉尘性质，规则默认需要人工复核。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '确认粉尘爆炸危险区域范围，在出入口、生产区域和重点危险设备处设置清晰显著的安全警示标识。',
    clauses: [{ source_code: 'GB 15577-2018', clause_no: '4.7', basis_type: 'primary', note: '粉尘爆炸危险场所警示标识的直接要求' }],
  },
  {
    seed_key: 'dust_hot_work_control_missing',
    category_name: '工贸行业安全',
    name: '粉尘爆炸危险场所动火控制不足',
    hazard_level: '需人工复核',
    hazard_object: '粉尘爆炸危险场所动火作业',
    abnormal_state: '存在明火,可燃粉尘未清理,涉粉设备未停机,区段未隔断,灭火器材不足',
    scene_scope: '粉尘爆炸危险场所,涉粉生产区域,动火作业',
    visible_fact_keywords: '粉尘,明火,焊接,动火,可燃粉尘,灭火器材,设备运行,隔断',
    required_keywords: '粉尘爆炸危险场所|涉粉生产区域,明火|动火|焊接,粉尘未清理|设备未停机|未隔断|灭火器材不足',
    optional_keywords: '粉尘积聚,焊渣,除尘设备',
    excluded_keywords: '非可燃性粉尘,已停机隔断,粉尘已清理,审批措施完整',
    trigger_condition: '粉尘爆炸危险场所正在动火，且可见可燃粉尘未清理、涉粉设备未停机、作业区段未隔断或灭火器材不足。',
    required_evidence: '需结合粉尘性质、动火审批、现场距离和设备状态复核，图片只作为风险提示。',
    image_evidence_supported: false,
    insufficient_evidence_level: '需人工复核',
    rectification_template: '暂停动火，清除可燃粉尘，停止涉粉设备并有效隔断作业区段，配齐灭火器材，完成审批和检查后再作业。',
    clauses: [{ source_code: 'GB 15577-2018', clause_no: '6.2.1', basis_type: 'primary', note: '粉尘危险场所明火和动火作业控制要求' }],
  },
]

/** 查询并校验已正式审核且现行的条文。 */
async function findVerifiedClause(sourceCode, clauseNo) {
  const [rows] = await db.execute(
    `SELECT id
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

/** 规则导入采用 seed_key 幂等更新，缺少主依据时整条跳过。 */
async function importRules() {
  const summary = { created: 0, updated: 0, skipped: 0, items: [] }
  for (const item of OCR_VERIFIED_RULES) {
    const [categories] = await db.execute('SELECT id FROM knowledge_categories WHERE name = ? LIMIT 1', [item.category_name])
    if (!categories[0]) throw new Error(`缺少知识分类：${item.category_name}`)
    const refs = []
    for (const selector of item.clauses) {
      const clause = await findVerifiedClause(selector.source_code, selector.clause_no)
      if (!clause) {
        refs.length = 0
        summary.skipped += 1
        summary.items.push({ seed_key: item.seed_key, status: 'skipped', reason: `缺少已校验现行条文：${selector.source_code} ${selector.clause_no}` })
        break
      }
      refs.push({ clause_id: clause.id, basis_type: selector.basis_type, note: selector.note })
    }
    if (!refs.length) continue

    const payload = { ...item, category_id: categories[0].id, is_active: false, status: 'active' }
    delete payload.category_name
    delete payload.clauses
    const existing = await hazardRuleDal.findBySeedKey(item.seed_key)
    if (existing) {
      await hazardRuleDal.updateById(existing.id, payload, refs)
      summary.updated += 1
      summary.items.push({ seed_key: item.seed_key, status: 'updated', rule_id: existing.id })
    } else {
      const id = await hazardRuleDal.create(payload, refs)
      summary.created += 1
      summary.items.push({ seed_key: item.seed_key, status: 'created', rule_id: id })
    }
  }
  return summary
}

if (require.main === module) {
  importRules()
    .then((summary) => console.log(JSON.stringify(summary, null, 2)))
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
    .finally(async () => db.end())
}

module.exports = { OCR_VERIFIED_RULES, importRules }
