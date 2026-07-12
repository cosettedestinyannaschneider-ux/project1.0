const test = require('node:test')
const assert = require('node:assert/strict')
const db = require('../dal/db')
const inspectionTaskDal = require('../dal/inspectionTaskDal')

test('检查任务编号使用检查日期而不是 UTC 当前日期', async () => {
  const originalExecute = db.execute
  db.execute = async () => [[], []]
  try {
    const taskNo = await inspectionTaskDal.generateTaskNo('2026-07-13')
    assert.match(taskNo, /^IT-20260713-\d{6}$/)
  } finally {
    db.execute = originalExecute
  }
})
