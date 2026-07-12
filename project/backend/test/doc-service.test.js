const test = require('node:test')
const assert = require('node:assert/strict')

const docService = require('../bll/docService')

const { buildReportData } = docService.__test__

test('buildReportData prefers explicit report snapshots', () => {
  const reportData = buildReportData({
    prompt: 'check blocked fire exit',
    result: JSON.stringify({
      scene_status: 'matched',
      hazard_level: 'general',
      report_allowed: true,
      items: [
        {
          hazard_description: 'boxes blocking fire exit',
          hazard_level: 'general',
          suggestion: 'clear the exit immediately',
          responsibility: 'property team',
        },
      ],
    }),
    enterprise: {
      name: 'Mall A',
      industry: 'fire safety',
      inspection_date: '2026-07-11',
      inspector_name: 'Alice',
    },
    reportMeta: {
      task_no: 'TASK-001',
      task_location: 'B1 east corridor',
      task_requirement: 'check whether exits stay clear',
      inspector_name: 'Bob',
      rule_refs: [
        {
          id: 7,
          name: 'Fire Exit Blocked',
          hazard_level: 'general',
        },
      ],
      knowledge_refs: [
        {
          source_title: 'Fire Law',
          clause_no: 'Article 28',
          content: 'Do not occupy or block evacuation passages and exits.',
        },
      ],
    },
  })

  assert.equal(reportData.reportMeta.task_location, 'B1 east corridor')
  assert.equal(reportData.reportMeta.task_requirement, 'check whether exits stay clear')
  assert.match(reportData.reportMeta.matched_rule_summary, /Fire Exit Blocked/)
  assert.match(reportData.reportMeta.legal_ref_summary, /Fire Law/)
  assert.match(reportData.reportMeta.legal_ref_summary, /Article 28/)
})

test('buildReportData falls back to analysis refs when snapshots are absent', () => {
  const reportData = buildReportData({
    prompt: 'check electrical panel access',
    result: JSON.stringify({
      scene_status: 'matched',
      hazard_level: 'general',
      report_allowed: true,
      items: [
        {
          hazard_description: 'objects placed in front of electrical panel',
          hazard_level: 'general',
          suggestion: 'clear the access path',
          responsibility: 'equipment team',
          matched_rules: [
            {
              rule_name: 'Electrical Panel Access Blocked',
              hazard_level: 'general',
            },
          ],
          legal_refs: [
            {
              source_title: 'Low Voltage Distribution Code',
              source_code: 'GB 50054-2011',
              clause_no: '3.1.4',
              content: 'Operation and maintenance passages shall be reserved.',
            },
          ],
        },
      ],
    }),
    enterprise: {
      name: 'Factory B',
      industry: 'manufacturing',
      inspection_date: '2026-07-11',
      inspector_name: 'Carol',
    },
    reportMeta: {
      task_no: 'TASK-002',
    },
  })

  assert.match(reportData.reportMeta.matched_rule_summary, /Electrical Panel Access Blocked/)
  assert.match(reportData.reportMeta.legal_ref_summary, /GB 50054-2011/)
  assert.match(reportData.reportMeta.legal_ref_summary, /3\.1\.4/)
})

test('buildReportData preserves confidence snapshot and limits formal references', () => {
  const reportData = buildReportData({
    prompt: '检查多项隐患依据',
    result: JSON.stringify({
      scene_status: 'related',
      confidence_level: 'medium',
      analysis_basis_type: 'local_clause',
      fallback_used: true,
      basis_notice: '本地法规参考，需人工复核。',
      report_allowed: true,
      items: [{
        hazard_description: '图片可见多项待复核问题',
        hazard_level: '需人工复核',
        basis: '《主依据》（GB MAIN-2026）第1条：主依据内容',
        suggestion: '人工复核。',
        responsibility: '安全管理部门',
        legal_refs: Array.from({ length: 8 }).map((_, index) => ({
          source_title: `补充依据${index + 1}`,
          source_code: `GB EXTRA-${index + 1}`,
          clause_no: `${index + 1}`,
          content: `补充依据内容${index + 1}`,
        })),
      }],
      legal_refs: Array.from({ length: 8 }).map((_, index) => ({
        source_title: `补充依据${index + 1}`,
        source_code: `GB EXTRA-${index + 1}`,
        clause_no: `${index + 1}`,
        content: `补充依据内容${index + 1}`,
      })),
      reference_standards: Array.from({ length: 8 }).map((_, index) => ({
        name: `补充依据${index + 1}`,
        code: `GB EXTRA-${index + 1}`,
        clause: `${index + 1}`,
        content: `补充依据内容${index + 1}`,
      })),
    }),
    enterprise: {
      name: '测试企业',
      industry: '工贸行业安全',
    },
  })

  assert.equal(reportData.reportMeta.confidence_level, 'medium')
  assert.equal(reportData.reportMeta.analysis_basis_type, 'local_clause')
  assert.equal(reportData.reportMeta.fallback_used, true)
  assert.equal(reportData.reportMeta.basis_notice, '本地法规参考，需人工复核。')
  assert.equal(reportData.referenceStandards.length, 1)
  assert.match(reportData.referenceStandards[0], /主依据/)
  assert.doesNotMatch(reportData.referenceStandards.join(''), /补充依据8/)
  assert.doesNotMatch(reportData.reportMeta.legal_ref_summary, /补充依据7/)
})