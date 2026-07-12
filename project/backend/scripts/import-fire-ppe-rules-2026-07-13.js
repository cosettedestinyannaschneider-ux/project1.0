const db = require('../dal/db')
const hazardRuleDal = require('../dal/hazardRuleDal')

/** GB 25201 与 GB 39800.1 的规则种子，默认停用，需管理员确认后启用。 */
const FIRE_PPE_RULES = [
  {
    seed_key: 'fire_facility_operating_state_abnormal', category_name: '消防安全', name: '建筑消防设施运行状态异常', hazard_level: '需人工复核',
    hazard_object: '建筑消防设施、电源开关和管道阀门', abnormal_state: '未处于正常运行位置,状态标识缺失,擅自关停,故障未修复', scene_scope: '消防控制室,消防泵房,建筑消防设施',
    visible_fact_keywords: '消防设施,消防泵房,阀门,开关,关停,故障,状态标识', required_keywords: '消防设施|消防泵房,状态异常|关停|故障|标识缺失', optional_keywords: '管道阀门,电源开关,铅封,开关状态', excluded_keywords: '状态正常,标识清晰,正常运行',
    trigger_condition: '图片显示消防设施、开关或阀门存在明显异常状态，但设施是否应常开常闭及故障处置情况仍需人工核验。', required_evidence: '需要现场照片、设备状态标识、控制室反馈以及维修或停用记录共同确认，单张图片不能独立形成高可信结论。', image_evidence_supported: false, insufficient_evidence_level: '需人工复核', rectification_template: '核对设施运行状态和阀门位置，恢复可用状态；如需停用，落实替代消防安全措施并补齐维修记录。',
    clauses: [{ source_code: 'GB 25201-2010', clause_no: '4.5', basis_type: 'primary', note: '设施及开关阀门应处于正常运行位置' }, { source_code: 'GB 25201-2010', clause_no: '4.6', basis_type: 'supporting', note: '不得擅自关停，故障应及时修复' }],
  },
  {
    seed_key: 'fire_facility_inspection_record_missing', category_name: '消防安全', name: '建筑消防设施巡查或检测记录缺失', hazard_level: '需人工复核',
    hazard_object: '建筑消防设施巡查、检测台账', abnormal_state: '巡查记录缺失,检测记录缺失,记录不完整', scene_scope: '消防控制室,消防设施管理,消防安全重点单位', visible_fact_keywords: '消防设施,巡查记录,检测记录,台账,记录表,故障维修记录', required_keywords: '消防设施,巡查记录|检测记录|维修记录缺失', optional_keywords: '消防控制室,年度检测,故障维修', excluded_keywords: '记录完整,台账齐全',
    trigger_condition: '检查资料中未提供建筑消防设施巡查、检测或故障维修记录，提示管理闭环可能缺失。', required_evidence: '必须查看纸质或电子台账、记录表和检测报告；图片只能提示资料缺失，不能独立证明未履行管理义务。', image_evidence_supported: false, insufficient_evidence_level: '需人工复核', rectification_template: '按设施类别建立巡查、检测和故障维修记录，补齐责任人、日期、结果和闭环处置信息。',
    clauses: [{ source_code: 'GB 25201-2010', clause_no: '6.1.3', basis_type: 'primary', note: '巡查应明确内容并填写巡查记录表' }, { source_code: 'GB 25201-2010', clause_no: '7.1.3', basis_type: 'supporting', note: '检测应如实填写检测记录表' }],
  },
  {
    seed_key: 'ppe_equipment_adaptation_not_verified', category_name: '职业健康与劳动安全', name: '个体防护装备配备适用性未核验', hazard_level: '需人工复核',
    hazard_object: '作业人员个体防护装备', abnormal_state: '未配备,不适配,使用前未检查,监督使用不足', scene_scope: '作业场所,施工现场,生产作业区域', visible_fact_keywords: '作业人员,安全帽,安全鞋,反光马甲,防护眼镜,防护装备,未佩戴', required_keywords: '作业人员|进入作业区域,未佩戴|装备不适配|使用前未检查', optional_keywords: '安全帽,安全鞋,防护眼镜,反光马甲,培训,监督', excluded_keywords: '正确佩戴,装备完好,非作业人员',
    trigger_condition: '图片显示作业人员可能未佩戴或使用不当的个体防护装备，但装备是否与危害因素和作业状况相适应需人工复核。', required_evidence: '需要确认作业岗位、危害因素、风险评估、装备型号和人员身份；照片只能证明可见佩戴事实。', image_evidence_supported: false, insufficient_evidence_level: '需人工复核', rectification_template: '根据危害因素和作业风险评估选择适配的个体防护装备，现场纠正佩戴方式并补充使用前检查和监督记录。',
    clauses: [{ source_code: 'GB 39800.1-2020', clause_no: '3.1', basis_type: 'primary', note: '存在职业危害风险时应配备符合标准的装备' }, { source_code: 'GB 39800.1-2020', clause_no: '3.2', basis_type: 'supporting', note: '装备应与环境、作业状况和危害程度相适应' }, { source_code: 'GB 39800.1-2020', clause_no: '5.4.5', basis_type: 'supporting', note: '应正确佩戴使用并监督' }],
  },
  {
    seed_key: 'ppe_pre_use_check_missing', category_name: '职业健康与劳动安全', name: '个体防护装备使用前检查未落实', hazard_level: '需人工复核',
    hazard_object: '个体防护装备使用前检查', abnormal_state: '外观损坏,适合性未检查,使用前未检查', scene_scope: '作业现场,个体防护装备使用', visible_fact_keywords: '安全帽,安全带,防护眼镜,防护装备,破损,开裂,未检查', required_keywords: '个体防护装备|安全帽|安全带,破损|开裂|未检查|无法正常使用', optional_keywords: '外观检查,适合性检查,日常维护', excluded_keywords: '装备完好,检查合格',
    trigger_condition: '图片显示防护装备存在明显破损或疑似无法正常使用，提示使用前检查未落实。', required_evidence: '图片可以提示明显外观缺陷，但装备是否满足适合性和正常使用要求需人工或专业检查确认。', image_evidence_supported: false, insufficient_evidence_level: '需人工复核', rectification_template: '停止使用疑似损坏装备，按使用说明书进行外观和适合性检查，合格后再使用并做好维护记录。',
    clauses: [{ source_code: 'GB 39800.1-2020', clause_no: '5.4.6', basis_type: 'primary', note: '装备使用前应检查并确保正常使用' }],
  },
]

/** 查询已校验且现行的正式条文，禁止绑定 OCR 草稿或失效条文。 */
async function findVerifiedClause(sourceCode, clauseNo) {
  const [rows] = await db.execute(`SELECT id FROM knowledge_clauses WHERE source_code = ? AND clause_no = ? AND status = 'active' AND verification_status = 'verified' AND current_status IN ('现行', '现行有效') LIMIT 1`, [sourceCode, clauseNo])
  return rows[0] || null
}

/** 幂等导入规则；缺少任一条文时跳过，所有规则初始停用。 */
async function importRules() {
  const summary = { created: 0, updated: 0, skipped: 0, items: [] }
  for (const item of FIRE_PPE_RULES) {
    const [categories] = await db.execute('SELECT id FROM knowledge_categories WHERE name = ? LIMIT 1', [item.category_name])
    if (!categories[0]) throw new Error(`缺少知识分类：${item.category_name}`)
    const refs = []
    for (const selector of item.clauses) {
      const clause = await findVerifiedClause(selector.source_code, selector.clause_no)
      if (!clause) { refs.length = 0; summary.skipped += 1; summary.items.push({ seed_key: item.seed_key, status: 'skipped', reason: `缺少已校验现行条文：${selector.source_code} ${selector.clause_no}` }); break }
      refs.push({ clause_id: clause.id, basis_type: selector.basis_type, note: selector.note })
    }
    if (!refs.length) continue
    const payload = { ...item, category_id: categories[0].id, is_active: false, status: 'active' }
    delete payload.category_name
    delete payload.clauses
    const existing = await hazardRuleDal.findBySeedKey(item.seed_key)
    if (existing) { await hazardRuleDal.updateById(existing.id, payload, refs); summary.updated += 1; summary.items.push({ seed_key: item.seed_key, status: 'updated', rule_id: existing.id, clause_count: refs.length }) }
    else { const ruleId = await hazardRuleDal.create(payload, refs); summary.created += 1; summary.items.push({ seed_key: item.seed_key, status: 'created', rule_id: ruleId, clause_count: refs.length }) }
  }
  return summary
}

if (require.main === module) importRules().then((summary) => console.log(JSON.stringify(summary, null, 2))).catch((error) => { console.error(error); process.exitCode = 1 }).finally(async () => db.end())

module.exports = { FIRE_PPE_RULES, importRules }
