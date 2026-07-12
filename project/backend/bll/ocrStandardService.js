const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const OCR_SCRIPT = path.resolve(__dirname, '../scripts/ocr-standard-draft.py')

/** 创建 OCR 系统异常，禁止被当成业务低可信兜底。 */
const ocrError = (message) => {
  const error = new Error(message)
  error.isOcrError = true
  return error
}

/** 优先使用显式配置，其次使用本地隔离环境，最后回退系统 Python。 */
const resolvePythonExecutable = () => {
  if (process.env.OCR_PYTHON_PATH) return process.env.OCR_PYTHON_PATH
  const localVenv = process.platform === 'win32'
    ? path.join(os.tmpdir(), 'smart-inspection-ocr-venv', 'Scripts', 'python.exe')
    : path.join(os.tmpdir(), 'smart-inspection-ocr-venv', 'bin', 'python')
  return fs.existsSync(localVenv) ? localVenv : (process.platform === 'win32' ? 'python.exe' : 'python3')
}

/** 执行 OCR 脚本并收集 UTF-8 输出。 */
const runPython = (args = []) => new Promise((resolve, reject) => {
  const child = spawn(resolvePythonExecutable(), [OCR_SCRIPT, ...args], {
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  child.on('error', (error) => reject(ocrError(`OCR 环境启动失败：${error.message}`)))
  child.on('close', (code) => {
    if (code !== 0) return reject(ocrError(`OCR 处理失败：${stderr.trim() || `退出码 ${code}`}`))
    resolve(stdout.trim())
  })
})

/** 根据条文内容标记条款类型，最终结果仍需管理员审核。 */
const inferClauseType = (content = '') => {
  const text = String(content)
  if (/(术语和定义|是指|定义为)/.test(text)) return '定义说明'
  if (/(罚款|处罚|法律责任|追究责任)/.test(text)) return '处罚补充'
  if (/(材料|型号|结构|尺寸|试验方法|检验规则|产品标志)/.test(text)) return '产品技术要求'
  if (/(制度|台账|记录|审批|培训|档案|巡查频次)/.test(text)) return '管理要求'
  return '现场直接义务'
}

/** 读取 JSONL 草稿并转换为数据库字段。 */
const readDraftFile = (filePath) => {
  if (!fs.existsSync(filePath)) throw ocrError('OCR 未生成条款草稿文件')
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((item) => item.clause_no && String(item.content || '').trim())
    .map((item, index) => ({
      clause_no: String(item.clause_no),
      content: String(item.content || '').trim(),
      keywords: null,
      clause_type: inferClauseType(item.content),
      source_page_no: Number(item.page_no || 0) || null,
      ocr_confidence: Number(item.ocr_confidence || 0) || null,
      quality_flags: JSON.stringify(Array.isArray(item.quality_flags) ? item.quality_flags : []),
      manual_review_required: true,
      extraction_method: 'ocr',
      confidence_level: Number(item.ocr_confidence || 0) >= 0.92 ? 'medium' : 'low',
      review_status: 'pending',
      sort: index + 1,
      status: 'active',
    }))
}

const documentKey = (pdfPath) => path.basename(pdfPath, path.extname(pdfPath)).replace(/\+/g, '_')

const ocrStandardService = {
  /** 逐页 OCR 扫描标准，返回待审核条款草稿。 */
  async extractDrafts({ pdfPath, outputDir }) {
    if (!fs.existsSync(OCR_SCRIPT)) throw ocrError('OCR 脚本不存在')
    if (!fs.existsSync(pdfPath)) throw ocrError('待识别 PDF 不存在')
    fs.mkdirSync(outputDir, { recursive: true })
    await runPython([pdfPath, '--output', outputDir])
    const draftPath = path.join(outputDir, `${documentKey(pdfPath)}_clause_drafts.jsonl`)
    const drafts = readDraftFile(draftPath)
    const summaryPath = path.join(outputDir, 'summary.json')
    const summary = fs.existsSync(summaryPath) ? JSON.parse(fs.readFileSync(summaryPath, 'utf8'))[0] || {} : {}
    return {
      drafts,
      page_count: Number(summary.pages || 0),
      low_confidence_page_count: Number(summary.low_confidence_pages || 0),
    }
  },

  /** 将指定 PDF 页渲染为 PNG，供管理员原页对照。 */
  async renderPage({ pdfPath, pageNo, outputPath }) {
    if (!Number.isInteger(Number(pageNo)) || Number(pageNo) <= 0) throw ocrError('原页页码无效')
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    await runPython([pdfPath, '--render-page', String(pageNo), '--render-output', outputPath])
    if (!fs.existsSync(outputPath)) throw ocrError('原页预览生成失败')
    return outputPath
  },
}

module.exports = { ocrStandardService, ocrError }
