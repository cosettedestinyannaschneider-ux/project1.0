const db = require('../dal/db')

const SEED_KEYS = [
  'industrial_guardrail_missing',
  'safety_sign_obscured_or_damaged',
  'industrial_pipe_identification_missing',
  'construction_ppe_not_provided',
]

/** 核对补充规则、启用状态和主/补充依据是否正确写入。 */
async function verify() {
  const placeholders = SEED_KEYS.map(() => '?').join(', ')
  const [rows] = await db.execute(
    `SELECT
       r.seed_key,
       r.is_active,
       r.hazard_level,
       c.source_code,
       c.clause_no,
       ref.basis_type
     FROM hazard_rules r
     INNER JOIN hazard_rule_clause_refs ref ON ref.rule_id = r.id
     INNER JOIN knowledge_clauses c ON c.id = ref.clause_id
     WHERE r.seed_key IN (${placeholders})
     ORDER BY r.id ASC, ref.sort ASC`,
    SEED_KEYS,
  )

  const actualKeys = new Set(rows.map((row) => row.seed_key))
  const missing = SEED_KEYS.filter((key) => !actualKeys.has(key))
  const active = rows.filter((row) => Number(row.is_active) === 1).map((row) => row.seed_key)
  const result = { passed: missing.length === 0 && active.length === 0, missing, unexpectedly_active: active, rows }
  console.log(JSON.stringify(result, null, 2))
  if (!result.passed) process.exitCode = 1
}

verify()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await db.end()
  })
