<template>
  <AdminShell active-key="knowledge" title="知识库管理" wide @ready="handleAdminReady">
    <view class="page-heading">
      <view class="heading-copy">
        <text class="heading-title">知识库管理</text>
        <text class="heading-description">维护安全生产法规、标准规范和知识分类，管理员侧统一走真实接口。</text>
      </view>
      <view class="page-action-row">
        <view class="secondary-btn" @click="openCategoryModal">分类管理</view>
        <view class="secondary-btn" @click="openDraftModal()">抽取草稿</view>
        <view class="secondary-btn" @click="openOcrUpload">扫描 PDF OCR</view>
        <view class="secondary-btn" @click="pickClauseCsv">导入条文CSV</view>
        <view class="primary-btn" @click="openAdd">上传文档</view>
      </view>
    </view>

    <view class="guide-board">
      <view class="guide-panel">
        <text class="guide-panel-title">法规导入说明</text>
        <text class="guide-panel-text">正式依据优先走 CSV 导入，字段至少要包含分类、法规名称、文号/标准号、条款号、条文内容、关键词、官方来源 URL、发布机关、施行日期和现行状态。</text>
        <text class="guide-panel-text">同一部法规要按“可独立引用的条款”拆分入库。总则、目的、适用范围可保留，但不宜直接做图片隐患规则主依据。</text>
      </view>
      <view class="guide-panel">
        <text class="guide-panel-title">抽取审核说明</text>
        <text class="guide-panel-text">PDF/DOCX 自动抽取结果只进入草稿池，不会直接成为正式依据。管理员审核通过后，条文才会写入正式知识库并标记为已校验。</text>
        <text class="guide-panel-text">正式报告、高可信规则和本地法规参考都只使用“已校验 + 现行/现行有效”的条文。</text>
      </view>
    </view>
    <view class="summary-grid">
      <view class="summary-card">
        <text class="summary-value">{{ list.length }}</text>
        <text class="summary-label">知识文档</text>
      </view>
      <view class="summary-card">
        <text class="summary-value green">{{ categories.length }}</text>
        <text class="summary-label">知识分类</text>
      </view>
      <view class="summary-card">
        <text class="summary-value purple">{{ selectedIds.length }}</text>
        <text class="summary-label">已选文档</text>
      </view>
      <view class="summary-card">
        <text class="summary-value orange">{{ totalClauseCount }}</text>
        <text class="summary-label">结构化条款</text>
      </view>
    </view>

    <view v-if="coverage.message" class="coverage-alert" :class="{ warning: !coverage.can_support_formal_assessment }">
      <text class="coverage-alert-title">{{ coverage.can_support_formal_assessment ? '知识库依据可用' : '知识库依据不足' }}</text>
      <text class="coverage-alert-text">{{ coverage.message }}</text>
    </view>

    <view class="coverage-card">
      <view class="coverage-header">
        <view>
          <text class="coverage-title">法规覆盖率</text>
          <text class="coverage-subtitle">
            {{ coverage.summary.covered_category_count || 0 }}/{{ coverage.summary.category_count || 0 }} 类已有条文，
            {{ coverage.summary.usable_category_count || 0 }} 类已有校验条文
          </text>
        </view>
        <text class="coverage-total">全库已校验 {{ coverage.summary.verified_clause_count || 0 }}/{{ coverage.summary.clause_count || 0 }}</text>
      </view>
      <view class="coverage-grid">
        <view
          v-for="item in coverage.categories"
          :key="item.category_id"
          class="coverage-item"
          :class="coverageStatusClass(item.coverage_status)"
          @click="activeCategoryId = item.category_id"
        >
          <view class="coverage-item-top">
            <text class="coverage-name">{{ item.category_name }}</text>
            <text class="coverage-status">{{ coverageStatusText(item.coverage_status) }}</text>
          </view>
          <view class="coverage-meta">
            <text>{{ item.knowledge_count }} 文件</text>
            <text>{{ item.clause_count }} 条文</text>
            <text>{{ item.verified_clause_count }} 校验</text>
          </view>
        </view>
      </view>
    </view>

    <view class="toolbar-card">
      <view class="search-box">
        <text class="search-icon">⌕</text>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索文档标题、说明、文件名或分类"
        />
      </view>
      <picker :range="categoryOptions" range-key="name" @change="changeCategoryFilter">
        <view class="filter-picker">{{ currentCategoryName }} ▾</view>
      </picker>
      <view v-if="selectedIds.length" class="batch-button" @click="batchDelete">
        批量归档（{{ selectedIds.length }}）
      </view>
    </view>

    <scroll-view scroll-x class="category-tabs">
      <view class="category-tab-row">
        <view
          v-for="category in categoryOptions"
          :key="category.id"
          class="category-tab"
          :class="{ active: String(activeCategoryId) === String(category.id) }"
          @click="activeCategoryId = category.id"
        >
          {{ category.name }} {{ categoryCount(category.id) }}
        </view>
      </view>
    </scroll-view>

    <view v-if="filteredList.length > 0" class="knowledge-list">
      <view
        v-for="item in filteredList"
        :key="item.id"
        class="knowledge-card"
        :class="{ selected: isSelected(item.id) }"
      >
        <view class="select-box" :class="{ checked: isSelected(item.id) }" @click="toggleSelected(item.id)">
          <text v-if="isSelected(item.id)">✓</text>
        </view>
        <view class="file-icon" :class="item.file_type === 'DOCX' || item.file_type === 'DOC' ? 'word-icon' : 'pdf-icon'">
          {{ item.file_type || 'PDF' }}
        </view>
        <view class="card-content">
          <view class="title-row">
            <text class="item-title">{{ item.title }}</text>
            <text class="category-tag">{{ getCategoryName(item.category_id) }}</text>
            <text class="verify-tag" :class="verificationClass(item.verification_status)">
              {{ verificationText(item.verification_status) }}
            </text>
          </view>
          <text class="item-description">{{ item.description || '暂无文档说明' }}</text>
          <view class="source-row">
            <text>{{ item.document_type || '未标注文类' }}</text>
            <text>{{ item.issuing_authority || '未标注发布机关' }}</text>
            <text>{{ item.source_code || '未标注文号' }}</text>
          </view>
          <text v-if="item.applicable_category_names" class="applicable-line">
            适用分类：{{ item.applicable_category_names }}
          </text>
          <view class="meta-row">
            <text>{{ item.file_name || '未上传文件' }}</text>
            <text>{{ item.updated_at || item.created_at || '待更新' }}</text>
          </view>
          <view class="clause-row">
            <text class="parse-tag" :class="parseStatusClass(item.parse_status)">
              {{ parseStatusText(item.parse_status) }}
            </text>
            <text class="clause-count">{{ Number(item.clause_count || 0) }} 正式条款</text>
            <text v-if="item.pending_draft_count" class="draft-count" @click="openDraftModal(item)">{{ item.pending_draft_count }} 待审草稿</text>
          </view>
          <text v-if="item.parse_message" class="parse-message">{{ item.parse_message }}</text>
        </view>
        <view class="card-actions">
          <text class="action-link" @click="openDraftModal(item)">草稿</text>
          <text class="action-link" @click="openEdit(item)">编辑</text>
          <text class="action-link dangerous" @click="deleteKnowledge(item)">归档</text>
        </view>
      </view>
    </view>

    <view v-else class="empty-card">
      <text class="empty-title">没有符合条件的知识文档</text>
      <text class="empty-description">请调整筛选条件，或上传新的安全生产法规和规范文档。</text>
    </view>

    <view v-if="showKnowledgeModal" class="modal-mask" @click="closeKnowledgeModal">
      <view class="modal-panel wide-modal" @click.stop="">
        <view class="modal-header">
          <view>
            <text class="modal-title">{{ isEdit ? '编辑知识文档' : (uploadMode === 'ocr' ? '上传扫描标准 PDF' : '上传知识文档') }}</text>
            <text class="modal-description">{{ uploadMode === 'ocr' ? 'OCR 结果只进入草稿池，必须查看原页并人工审核。' : '支持 PDF、DOC 和 DOCX，单个文件不超过 20MB。' }}</text>
          </view>
          <text class="modal-close" @click="closeKnowledgeModal">×</text>
        </view>
        <scroll-view scroll-y class="modal-body">
          <view class="form-grid">
            <view class="form-item full">
              <text class="form-label">文档标题</text>
              <input v-model="form.title" class="form-input" maxlength="300" placeholder="请输入法规或规范名称" />
            </view>
            <view class="form-item full">
              <text class="form-label">文档说明</text>
              <textarea v-model="form.description" class="form-textarea" maxlength="500" placeholder="请输入版本、编号或内容说明" />
            </view>
            <view class="form-item">
              <text class="form-label">知识分类</text>
              <picker :range="categoryPickerOptions" range-key="name" @change="changeFormCategory">
                <view class="form-picker">{{ formCategoryName }} ▾</view>
              </picker>
            </view>
            <view class="form-item">
              <text class="form-label">文档文件</text>
              <view class="file-picker" @click="pickFile">
                <text class="file-name">{{ currentFileLabel }}</text>
                <text class="file-action">{{ form.selectedFileName ? '重新选择' : (isEdit ? '替换文件' : '选择文件') }}</text>
              </view>
              <text v-if="isEdit && form.existingFileName && !form.selectedFileName" class="file-hint">
                当前文件：{{ form.existingFileName }}
              </text>
            </view>
            <view class="form-section full">
              <text class="section-title">官方来源信息</text>
              <text class="section-description">用于后续报告依据追溯；未校验条文后续不会直接用于正式法规结论。</text>
            </view>
            <view class="form-item">
              <text class="form-label">文号/标准号</text>
              <input v-model="form.source_code" class="form-input" maxlength="100" placeholder="如 GB 50016-2014" />
            </view>
            <view class="form-item">
              <text class="form-label">发布机关</text>
              <input v-model="form.issuing_authority" class="form-input" maxlength="200" placeholder="如 应急管理部" />
            </view>
            <view class="form-item full">
              <text class="form-label">官方来源 URL</text>
              <input v-model="form.source_url" class="form-input" maxlength="1000" placeholder="请输入官方公开页面或数据库链接" />
            </view>
            <view class="form-item">
              <text class="form-label">文件类型</text>
              <picker :range="documentTypeOptions" @change="changeDocumentType">
                <view class="form-picker">{{ form.document_type || '未选择' }} ▾</view>
              </picker>
            </view>
            <view class="form-item">
              <text class="form-label">现行状态</text>
              <picker :range="currentStatusOptions" @change="changeCurrentStatus">
                <view class="form-picker">{{ form.current_status || '现行有效' }} ▾</view>
              </picker>
            </view>
            <view class="form-item">
              <text class="form-label">发布日期</text>
              <input v-model="form.publish_date" class="form-input" maxlength="10" placeholder="YYYY-MM-DD" />
            </view>
            <view class="form-item">
              <text class="form-label">施行日期</text>
              <input v-model="form.effective_date" class="form-input" maxlength="10" placeholder="YYYY-MM-DD" />
            </view>
            <view class="form-item">
              <text class="form-label">人工校验状态</text>
              <picker :range="verificationOptions" range-key="name" @change="changeVerificationStatus">
                <view class="form-picker">{{ formVerificationText }} ▾</view>
              </picker>
            </view>
            <view class="form-item full">
              <text class="form-label">适用分类</text>
              <view class="category-chip-grid">
                <view
                  v-for="category in categories"
                  :key="category.id"
                  class="category-chip"
                  :class="{ active: isApplicableCategory(category.id), primary: Number(form.category_id) === Number(category.id) }"
                  @click="toggleApplicableCategory(category.id)"
                >
                  {{ category.name }}
                </view>
              </view>
            </view>
          </view>
        </scroll-view>
        <view class="modal-footer">
          <view class="secondary-btn" @click="closeKnowledgeModal">取消</view>
          <view class="save-btn" @click="saveKnowledge">{{ isEdit ? '保存修改' : (uploadMode === 'ocr' ? '上传并 OCR' : '上传文档') }}</view>
        </view>
      </view>
    </view>

    <view v-if="showDraftModal" class="modal-mask" @click="closeDraftModal">
      <view class="modal-panel draft-modal" @click.stop="">
        <view class="modal-header">
          <view>
            <text class="modal-title">抽取草稿审核</text>
            <text class="modal-description">PDF/DOCX 自动抽取结果只进入草稿池，通过后才写入正式法规条文库。</text>
          </view>
          <text class="modal-close" @click="closeDraftModal">×</text>
        </view>
        <view class="draft-toolbar">
          <picker :range="draftKnowledgeOptions" range-key="name" @change="changeDraftKnowledge">
            <view class="form-picker">{{ currentDraftKnowledgeName }} ▾</view>
          </picker>
          <picker :range="draftStatusOptions" range-key="name" @change="changeDraftStatus">
            <view class="form-picker">{{ currentDraftStatusName }} ▾</view>
          </picker>
          <view class="secondary-btn" @click="fetchDrafts">刷新</view>
        </view>
        <scroll-view scroll-y class="modal-body draft-body">
          <view v-if="drafts.length" class="draft-list">
            <view v-for="draft in drafts" :key="draft.id" class="draft-card">
              <view class="draft-card-head">
                <view>
                  <text class="draft-title">{{ draft.clause_no || '未识别条款号' }}</text>
                  <text class="draft-source">{{ draft.knowledge_title || draft.source_title }}</text>
                </view>
                <text class="draft-status" :class="draftStatusClass(draft.review_status)">{{ draftStatusText(draft.review_status) }}</text>
              </view>
              <textarea
                v-model="draft.content"
                class="draft-textarea"
                maxlength="4000"
                :disabled="draft.review_status !== 'pending'"
              />
              <view class="draft-quality-row">
                <text v-if="draft.source_page_no">原始页码：第 {{ draft.source_page_no }} 页</text>
                <text v-if="draft.ocr_confidence !== null">OCR 质量：{{ formatOcrConfidence(draft.ocr_confidence) }}</text>
                <text v-if="draft.quality_flags" class="quality-warning">风险：{{ draft.quality_flags }}</text>
              </view>
              <view class="draft-meta-row">
                <input v-model="draft.clause_no" class="draft-input" maxlength="100" placeholder="条款号" :disabled="draft.review_status !== 'pending'" />
                <input v-model="draft.keywords" class="draft-input" maxlength="500" placeholder="关键词" :disabled="draft.review_status !== 'pending'" />
              </view>
              <view class="draft-meta-row">
                <picker :range="clauseTypeOptions" :disabled="draft.review_status !== 'pending'" @change="changeDraftClauseType(draft, $event)"><view class="form-picker">{{ draft.clause_type || '现场直接义务' }} ▾</view></picker>
                <view v-if="draft.extraction_method === 'ocr'" class="review-confirm"><text>已对照原页</text><switch :checked="draft.original_page_confirmed" :disabled="draft.review_status !== 'pending'" @change="draft.original_page_confirmed = $event.detail.value" /></view>
              </view>
              <input v-model="draft.review_note" class="draft-note" maxlength="500" placeholder="审核备注" :disabled="draft.review_status !== 'pending'" />
              <view class="draft-actions" v-if="draft.review_status === 'pending'">
                <view v-if="draft.source_page_no" class="secondary-btn" @click="previewSourcePage(draft)">查看原页</view>
                <view class="secondary-btn" @click="saveDraft(draft)">保存草稿</view>
                <view class="save-btn" @click="approveDraft(draft)">通过入库</view>
                <view class="danger-btn" @click="rejectDraft(draft)">驳回</view>
              </view>
            </view>
          </view>
          <view v-else class="empty-card small-empty">
            <text class="empty-title">暂无抽取草稿</text>
            <text class="empty-description">上传 PDF/DOCX 后会生成待审核草稿；DOC 旧格式只保留文件级管理。</text>
          </view>
        </scroll-view>
      </view>
    </view>
    <view v-if="showSourcePageModal" class="modal-mask" @click="closeSourcePagePreview">
      <view class="modal-panel source-page-modal" @click.stop="">
        <view class="modal-header"><view><text class="modal-title">OCR 原页对照</text><text class="modal-description">请逐字核对条款号、数字、单位、距离、周期和表格内容。</text></view><text class="modal-close" @click="closeSourcePagePreview">×</text></view>
        <scroll-view scroll-y class="source-page-body"><image v-if="sourcePageUrl" :src="sourcePageUrl" mode="widthFix" class="source-page-image" /><view v-else class="empty-card small-empty"><text class="empty-description">原页加载中...</text></view></scroll-view>
      </view>
    </view>

    <view v-if="showCategoryModal" class="modal-mask" @click="closeCategoryModal">
      <view class="modal-panel" @click.stop="">
        <view class="modal-header">
          <view>
            <text class="modal-title">知识分类管理</text>
            <text class="modal-description">分类删除前必须确认该分类下已没有可用文档。</text>
          </view>
          <text class="modal-close" @click="closeCategoryModal">×</text>
        </view>
        <scroll-view scroll-y class="modal-body">
          <view class="category-form">
            <input v-model="categoryForm.name" class="form-input" maxlength="100" placeholder="请输入分类名称" />
            <input v-model.number="categoryForm.sort" type="number" class="sort-input" placeholder="排序" />
            <view class="mini-save-btn" @click="saveCategory">{{ categoryForm.id ? '更新' : '新增' }}</view>
          </view>
          <view class="category-manage-list">
            <view v-for="category in categories" :key="category.id" class="category-row">
              <view class="category-copy" @click="editCategory(category)">
                <text class="category-name">{{ category.name }}</text>
                <text class="category-meta">排序 {{ category.sort }} · {{ categoryCount(category.id) }} 个文档</text>
              </view>
              <text class="action-link dangerous" @click="deleteCategory(category)">删除</text>
            </view>
          </view>
        </scroll-view>
        <view class="modal-footer">
          <view class="save-btn" @click="closeCategoryModal">完成</view>
        </view>
      </view>
    </view>
  </AdminShell>
</template>

<script setup>
import { computed, ref } from 'vue'
import AdminShell from '../../components/admin/AdminShell.vue'
import { apiUrl, getAccessToken, request, unwrapResponse, uploadFile } from '../../common/api-config'

const user = ref({})
const list = ref([])
const categories = ref([])
const coverage = ref({
  summary: {},
  categories: [],
  is_empty: true,
  can_support_formal_assessment: false,
  message: '',
})
const keyword = ref('')
const activeCategoryId = ref('all')
const selectedIds = ref([])
const loading = ref(false)
const submitting = ref(false)
const categorySubmitting = ref(false)
const drafts = ref([])
const draftFilter = ref({ knowledge_id: 'all', review_status: 'pending' })
const showKnowledgeModal = ref(false)
const showCategoryModal = ref(false)
const showDraftModal = ref(false)
const showSourcePageModal = ref(false)
const sourcePageUrl = ref('')
const uploadMode = ref('normal')
const isEdit = ref(false)

const clauseTypeOptions = ['现场直接义务', '管理要求', '产品技术要求', '定义说明', '处罚补充']
const documentTypeOptions = ['法律', '行政法规', '部门规章', '规范性文件', '国家标准', '行业标准', '地方标准', '团体标准', '其他']
const currentStatusOptions = ['现行有效', '现行', '已废止', '已修订', '征求意见', '未知']
const verificationOptions = [
  { key: 'pending', name: '待校验' },
  { key: 'verified', name: '已校验' },
  { key: 'rejected', name: '不采用' },
]

const createKnowledgeForm = () => ({
  id: null,
  title: '',
  description: '',
  category_id: null,
  applicable_category_ids: [],
  source_code: '',
  source_url: '',
  issuing_authority: '',
  document_type: '',
  publish_date: '',
  effective_date: '',
  current_status: '现行有效',
  verification_status: 'pending',
  existingFileName: '',
  selectedFile: null,
  selectedFileName: '',
})

const createCategoryForm = () => ({
  id: null,
  name: '',
  sort: '',
})

const form = ref(createKnowledgeForm())
const categoryForm = ref(createCategoryForm())

const categoryOptions = computed(() => [
  { id: 'all', name: '全部分类' },
  { id: 0, name: '未分类' },
  ...categories.value,
])

const categoryPickerOptions = computed(() => [
  { id: 0, name: '未分类' },
  ...categories.value,
])

const currentCategoryName = computed(() => (
  categoryOptions.value.find((item) => String(item.id) === String(activeCategoryId.value))?.name || '全部分类'
))

const formCategoryName = computed(() => (
  categoryPickerOptions.value.find((item) => Number(item.id) === Number(form.value.category_id || 0))?.name || '未分类'
))

const formVerificationText = computed(() => (
  verificationOptions.find((item) => item.key === form.value.verification_status)?.name || '待校验'
))

const currentFileLabel = computed(() => {
  if (form.value.selectedFileName) return form.value.selectedFileName
  if (form.value.existingFileName) return form.value.existingFileName
  return isEdit.value ? '点击替换知识文档' : '点击选择知识文档'
})

const filteredList = computed(() => {
  const searchText = keyword.value.trim().toLowerCase()
  return list.value.filter((item) => {
    const targetCategoryId = Number(activeCategoryId.value)
    const categoryMatched = activeCategoryId.value === 'all'
      || Number(item.category_id || 0) === targetCategoryId
      || item.applicable_category_ids.includes(targetCategoryId)
    const keywordMatched = !searchText || [
      item.title,
      item.description,
      item.file_name,
      item.category_name,
      item.applicable_category_names,
      item.source_code,
      item.source_url,
      item.issuing_authority,
      item.document_type,
    ].some((value) => String(value || '').toLowerCase().includes(searchText))
    return categoryMatched && keywordMatched
  })
})

const totalClauseCount = computed(() => (
  list.value.reduce((total, item) => total + Number(item.clause_count || 0), 0)
))

const showMessage = (title, icon = 'none') => {
  uni.showToast({ title, icon })
}

const ensureResponse = (response, fallbackMessage) => {
  const result = unwrapResponse(response)
  if (!result.ok) throw new Error(result.msg || fallbackMessage)
  return result
}

const postAdmin = async (path, payload = {}) => {
  const response = await request({
    url: apiUrl(path),
    method: 'POST',
    data: payload,
  })
  return ensureResponse(response, '请求失败')
}

const parseUploadResponse = (response) => {
  const payload = typeof response?.data === 'string' ? JSON.parse(response.data) : (response?.data ?? response)
  return ensureResponse({ data: payload }, '上传失败')
}

const normalizeKnowledgeItem = (item = {}) => ({
  ...item,
  category_id: item.category_id ? Number(item.category_id) : null,
  applicable_category_ids: normalizeCategoryIds(item.applicable_category_ids),
  applicable_category_names: String(item.applicable_category_names || '').trim(),
  source_code: String(item.source_code || '').trim(),
  source_url: String(item.source_url || '').trim(),
  issuing_authority: String(item.issuing_authority || '').trim(),
  document_type: String(item.document_type || '').trim(),
  publish_date: normalizeDateText(item.publish_date),
  effective_date: normalizeDateText(item.effective_date),
  current_status: String(item.current_status || '现行有效').trim(),
  verification_status: String(item.verification_status || 'pending').trim(),
  file_name: String(item.file_name || item.file_path || '').trim(),
  file_type: String(item.file_type || '').toUpperCase(),
  clause_count: Number(item.clause_count || 0) || 0,
  parse_status: String(item.parse_status || 'pending'),
  parse_message: String(item.parse_message || '').trim(),
})

const normalizeCategory = (item = {}) => ({
  ...item,
  id: Number(item.id),
  sort: Number(item.sort || 0) || 0,
})

const isDocFileName = (name) => /\.(pdf|doc|docx)$/i.test(String(name || '').trim())

const normalizeCategoryIds = (value) => {
  const raw = Array.isArray(value) ? value : String(value || '').split(',')
  return Array.from(new Set(
    raw.map((item) => Number(item || 0)).filter((item) => item > 0)
  ))
}

const normalizeDateText = (value) => {
  if (!value) return ''
  return String(value).slice(0, 10)
}

const applySelectedFile = (file, customName = '') => {
  const fileName = String(customName || file?.name || file?.originalFile?.name || '').trim()
  if (!fileName || !isDocFileName(fileName) || (uploadMode.value === 'ocr' && !/\.pdf$/i.test(fileName))) {
    showMessage(uploadMode.value === 'ocr' ? 'OCR 仅支持 PDF 文件' : '仅支持选择 PDF、DOC 或 DOCX 文件')
    return
  }
  form.value.selectedFile = file
  form.value.selectedFileName = fileName
}

const handleAdminReady = async (admin) => {
  user.value = admin
  await Promise.all([fetchKnowledge(), fetchCategories(), fetchCoverage()])
}

const fetchKnowledge = async () => {
  if (loading.value) return
  loading.value = true
  try {
    const result = await postAdmin('/api/admin/knowledge/list')
    list.value = Array.isArray(result.data) ? result.data.map(normalizeKnowledgeItem) : []
    selectedIds.value = selectedIds.value.filter((id) => list.value.some((item) => item.id === id))
  } catch (error) {
    list.value = []
    showMessage(error?.message || '知识库列表加载失败')
  } finally {
    loading.value = false
  }
}

const fetchCategories = async () => {
  try {
    const result = await postAdmin('/api/admin/knowledge/categories/list')
    categories.value = Array.isArray(result.data) ? result.data.map(normalizeCategory) : []
  } catch (error) {
    categories.value = []
    showMessage(error?.message || '知识分类加载失败')
  }
}

const fetchCoverage = async () => {
  try {
    const result = await postAdmin('/api/admin/knowledge/coverage')
    coverage.value = normalizeCoverage(result.data || {})
  } catch (error) {
    coverage.value = normalizeCoverage({})
    showMessage(error?.message || '知识覆盖率加载失败')
  }
}

const normalizeCoverage = (data = {}) => ({
  summary: data.summary || {},
  categories: Array.isArray(data.categories) ? data.categories.map((item) => ({
    ...item,
    category_id: Number(item.category_id),
    sort: Number(item.sort || 0) || 0,
    knowledge_count: Number(item.knowledge_count || 0) || 0,
    clause_count: Number(item.clause_count || 0) || 0,
    verified_clause_count: Number(item.verified_clause_count || 0) || 0,
    pending_clause_count: Number(item.pending_clause_count || 0) || 0,
    rejected_clause_count: Number(item.rejected_clause_count || 0) || 0,
    coverage_status: String(item.coverage_status || 'empty'),
  })) : [],
  is_empty: !!data.is_empty,
  can_support_formal_assessment: !!data.can_support_formal_assessment,
  message: String(data.message || '').trim(),
})

const getCategoryName = (categoryId) => (
  categories.value.find((item) => Number(item.id) === Number(categoryId))?.name || '未分类'
)

const verificationText = (status) => {
  const map = {
    pending: '待校验',
    verified: '已校验',
    rejected: '不采用',
  }
  return map[String(status || 'pending')] || '待校验'
}

const verificationClass = (status) => `verify-${String(status || 'pending')}`

const coverageStatusText = (status) => {
  const map = {
    usable: '可用',
    unverified: '待校验',
    empty: '空',
  }
  return map[String(status || 'empty')] || '空'
}

const coverageStatusClass = (status) => `coverage-${String(status || 'empty')}`

const parseStatusText = (status) => {
  const map = {
    parsed: '已解析',
    skipped: '未抽取',
    failed: '解析失败',
    pending: '待解析',
  }
  return map[String(status || 'pending')] || '待解析'
}

const parseStatusClass = (status) => `status-${String(status || 'pending')}`

const categoryCount = (categoryId) => (
  categoryId === 'all'
    ? list.value.length
    : list.value.filter((item) => (
      Number(item.category_id || 0) === Number(categoryId)
      || item.applicable_category_ids.includes(Number(categoryId))
    )).length
)

const isSelected = (id) => selectedIds.value.includes(id)

const changeCategoryFilter = (event) => {
  const option = categoryOptions.value[event.detail.value]
  activeCategoryId.value = option ? option.id : 'all'
}

const toggleSelected = (id) => {
  const index = selectedIds.value.indexOf(id)
  if (index >= 0) selectedIds.value.splice(index, 1)
  else selectedIds.value.push(id)
}

const openAdd = () => {
  uploadMode.value = 'normal'
  isEdit.value = false
  form.value = createKnowledgeForm()
  showKnowledgeModal.value = true
}

const openOcrUpload = () => {
  uploadMode.value = 'ocr'
  isEdit.value = false
  form.value = createKnowledgeForm()
  form.value.document_type = '国家标准'
  form.value.verification_status = 'pending'
  showKnowledgeModal.value = true
}

const openCategoryModal = () => {
  showCategoryModal.value = true
}

const openEdit = (item) => {
  isEdit.value = true
  form.value = {
    id: item.id,
    title: item.title,
    description: item.description || '',
    category_id: item.category_id || null,
    applicable_category_ids: normalizeCategoryIds(item.applicable_category_ids),
    source_code: item.source_code || '',
    source_url: item.source_url || '',
    issuing_authority: item.issuing_authority || '',
    document_type: item.document_type || '',
    publish_date: item.publish_date || '',
    effective_date: item.effective_date || '',
    current_status: item.current_status || '现行有效',
    verification_status: item.verification_status || 'pending',
    existingFileName: item.file_name || '',
    selectedFile: null,
    selectedFileName: '',
  }
  showKnowledgeModal.value = true
}

const closeKnowledgeModal = () => {
  if (submitting.value) return
  showKnowledgeModal.value = false
  form.value = createKnowledgeForm()
  uploadMode.value = 'normal'
}

const closeCategoryModal = () => {
  if (categorySubmitting.value) return
  showCategoryModal.value = false
  categoryForm.value = createCategoryForm()
}

const changeFormCategory = (event) => {
  const option = categoryPickerOptions.value[event.detail.value]
  form.value.category_id = option && Number(option.id) > 0 ? Number(option.id) : null
  if (form.value.category_id && !form.value.applicable_category_ids.includes(Number(form.value.category_id))) {
    form.value.applicable_category_ids.push(Number(form.value.category_id))
  }
}

const changeDocumentType = (event) => {
  form.value.document_type = documentTypeOptions[event.detail.value] || ''
}

const changeCurrentStatus = (event) => {
  form.value.current_status = currentStatusOptions[event.detail.value] || '现行有效'
}

const changeVerificationStatus = (event) => {
  form.value.verification_status = verificationOptions[event.detail.value]?.key || 'pending'
}

const isApplicableCategory = (categoryId) => (
  form.value.applicable_category_ids.includes(Number(categoryId))
)

const toggleApplicableCategory = (categoryId) => {
  const id = Number(categoryId)
  if (!id) return
  const index = form.value.applicable_category_ids.indexOf(id)
  if (index >= 0) {
    if (Number(form.value.category_id) === id) {
      showMessage('主分类必须保留为适用分类')
      return
    }
    form.value.applicable_category_ids.splice(index, 1)
  } else {
    form.value.applicable_category_ids.push(id)
  }
}

const pickFile = () => {
  // #ifdef H5
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = uploadMode.value === 'ocr' ? '.pdf' : '.pdf,.doc,.docx'
  input.onchange = (event) => {
    const file = event?.target?.files?.[0]
    if (file) applySelectedFile(file, file.name)
  }
  input.click()
  // #endif

  // #ifdef MP-WEIXIN
  wx.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: uploadMode.value === 'ocr' ? ['pdf'] : ['pdf', 'doc', 'docx'],
    success: (result) => {
      const file = result?.tempFiles?.[0]
      if (file) applySelectedFile(file, file.name)
    },
    fail: () => {
      showMessage('知识文档选择失败')
    },
  })
  // #endif
}

const normalizeDraft = (item = {}) => ({
  ...item,
  id: Number(item.id),
  knowledge_id: Number(item.knowledge_id || 0),
  category_id: item.category_id ? Number(item.category_id) : null,
  clause_no: String(item.clause_no || '').trim(),
  content: String(item.content || ''),
  keywords: String(item.keywords || '').trim(),
  review_status: String(item.review_status || 'pending'),
  review_note: String(item.review_note || '').trim(),
  clause_type: String(item.clause_type || '现场直接义务'),
  source_page_no: Number(item.source_page_no || 0) || null,
  ocr_confidence: item.ocr_confidence === null || item.ocr_confidence === undefined ? null : Number(item.ocr_confidence),
  quality_flags: String(item.quality_flags || ''),
  manual_review_required: !!item.manual_review_required,
  extraction_method: String(item.extraction_method || ''),
  original_page_confirmed: false,
})

const draftStatusText = (status) => {
  const map = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
  return map[String(status || 'pending')] || '待审核'
}

const draftStatusClass = (status) => `draft-${String(status || 'pending')}`

const openDraftModal = async (item = null) => {
  draftFilter.value = {
    knowledge_id: item?.id ? String(item.id) : 'all',
    review_status: 'pending',
  }
  showDraftModal.value = true
  await fetchDrafts()
}

const closeDraftModal = () => {
  showDraftModal.value = false
  drafts.value = []
}

const changeDraftKnowledge = async (event) => {
  const option = draftKnowledgeOptions.value[event.detail.value]
  draftFilter.value.knowledge_id = option ? String(option.id) : 'all'
  await fetchDrafts()
}

const changeDraftStatus = async (event) => {
  const option = draftStatusOptions[event.detail.value]
  draftFilter.value.review_status = option ? option.key : 'pending'
  await fetchDrafts()
}

const fetchDrafts = async () => {
  try {
    const payload = {}
    if (draftFilter.value.knowledge_id !== 'all') payload.knowledge_id = Number(draftFilter.value.knowledge_id)
    if (draftFilter.value.review_status !== 'all') payload.review_status = draftFilter.value.review_status
    const result = await postAdmin('/api/admin/knowledge/drafts/list', payload)
    drafts.value = Array.isArray(result.data) ? result.data.map(normalizeDraft) : []
  } catch (error) {
    drafts.value = []
    showMessage(error?.message || '草稿加载失败')
  }
}


const formatOcrConfidence = (value) => value === null || value === undefined ? '未提供' : `${Math.round(Number(value) * 100)}%`
const changeDraftClauseType = (draft, event) => { draft.clause_type = clauseTypeOptions[event.detail.value] || '现场直接义务' }
const arrayBufferToBase64 = (buffer) => {
  // #ifdef H5
  let binary = ''; const bytes = new Uint8Array(buffer); bytes.forEach((byte) => { binary += String.fromCharCode(byte) }); return window.btoa(binary)
  // #endif
  // #ifdef MP-WEIXIN
  return wx.arrayBufferToBase64(buffer)
  // #endif
  return ''
}
const previewSourcePage = async (draft) => {
  showSourcePageModal.value = true; sourcePageUrl.value = ''
  try {
    const response = await new Promise((resolve, reject) => uni.request({ url: apiUrl(`/api/admin/knowledge/drafts/${draft.id}/source-page`), method: 'GET', responseType: 'arraybuffer', header: { Authorization: `Bearer ${getAccessToken()}` }, success: resolve, fail: reject }))
    if (Number(response.statusCode || 0) !== 200) throw new Error('原页预览加载失败')
    sourcePageUrl.value = `data:image/png;base64,${arrayBufferToBase64(response.data)}`
  } catch (error) { closeSourcePagePreview(); showMessage(error?.message || '原页预览加载失败') }
}
const closeSourcePagePreview = () => { showSourcePageModal.value = false; sourcePageUrl.value = '' }
const saveDraft = async (draft) => {
  try {
    const originalPageConfirmed = !!draft.original_page_confirmed
    const result = await postAdmin('/api/admin/knowledge/drafts/update', {
      id: draft.id,
      category_id: draft.category_id,
      clause_no: draft.clause_no,
      content: draft.content,
      keywords: draft.keywords,
      clause_type: draft.clause_type,
      source_page_no: draft.source_page_no,
      manual_review_required: draft.manual_review_required,
      review_note: draft.review_note,
    })
    Object.assign(draft, normalizeDraft(result.data || result))
    draft.original_page_confirmed = originalPageConfirmed
    showMessage('草稿已保存', 'success')
  } catch (error) {
    showMessage(error?.message || '草稿保存失败')
  }
}

const approveDraft = async (draft) => {
  try {
    await saveDraft(draft)
    const result = await postAdmin('/api/admin/knowledge/drafts/approve', {
      id: draft.id,
      review_note: draft.review_note,
      confirm_original_page: !!draft.original_page_confirmed,
    })
    Object.assign(draft, normalizeDraft(result.data || result))
    showMessage('已写入正式条文', 'success')
    await fetchKnowledge()
    await fetchCoverage()
  } catch (error) {
    showMessage(error?.message || '草稿通过失败')
  }
}

const rejectDraft = async (draft) => {
  try {
    const result = await postAdmin('/api/admin/knowledge/drafts/reject', {
      id: draft.id,
      review_note: draft.review_note,
      confirm_original_page: !!draft.original_page_confirmed,
    })
    Object.assign(draft, normalizeDraft(result.data || result))
    showMessage('草稿已驳回', 'success')
    await fetchKnowledge()
  } catch (error) {
    showMessage(error?.message || '草稿驳回失败')
  }
}
const pickClauseCsv = () => {
  // #ifdef H5
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.csv'
  input.onchange = async (event) => {
    const file = event?.target?.files?.[0]
    if (file) await importClauseCsv(file)
  }
  input.click()
  // #endif

  // #ifdef MP-WEIXIN
  wx.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: ['csv'],
    success: async (result) => {
      const file = result?.tempFiles?.[0]
      if (file) await importClauseCsv(file)
    },
    fail: () => {
      showMessage('CSV 文件选择失败')
    },
  })
  // #endif
}

const importClauseCsv = async (file) => {
  const fileName = String(file?.name || '').trim()
  if (fileName && !/\.csv$/i.test(fileName)) {
    showMessage('仅支持导入 CSV 文件')
    return
  }

  submitting.value = true
  try {
    let result
    // #ifdef H5
    const body = new FormData()
    body.append('file', file)
    const headers = {}
    const accessToken = getAccessToken()
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`
    const response = await fetch(apiUrl('/api/admin/knowledge/clauses/import-csv'), {
      method: 'POST',
      headers,
      body,
    })
    const payloadData = await response.json().catch(() => null)
    result = parseUploadResponse({ data: payloadData })
    // #endif

    // #ifdef MP-WEIXIN
    result = await uploadKnowledgeForWechat('/api/admin/knowledge/clauses/import-csv', {}, file)
    // #endif

    const summary = result?.data || {}
    uni.showModal({
      title: '导入完成',
      content: `新增条款 ${summary.imported_clauses || 0} 条，新增文档 ${summary.created_knowledge || 0} 个，跳过重复 ${summary.skipped_duplicates || 0} 条，失败 ${summary.failed_rows?.length || 0} 行。`,
      showCancel: false,
    })
    await fetchKnowledge()
    await fetchCategories()
    await fetchCoverage()
  } catch (error) {
    showMessage(error?.message || '法规条文导入失败')
  } finally {
    submitting.value = false
  }
}

const buildKnowledgePayload = () => {
  const payload = {
    title: String(form.value.title || '').trim(),
    description: String(form.value.description || '').trim(),
    source_code: String(form.value.source_code || '').trim(),
    source_url: String(form.value.source_url || '').trim(),
    issuing_authority: String(form.value.issuing_authority || '').trim(),
    document_type: String(form.value.document_type || '').trim(),
    publish_date: String(form.value.publish_date || '').trim(),
    effective_date: String(form.value.effective_date || '').trim(),
    current_status: String(form.value.current_status || '现行有效').trim(),
    verification_status: String(form.value.verification_status || 'pending').trim(),
  }
  if (form.value.category_id) payload.category_id = String(form.value.category_id)
  const applicableCategoryIds = Array.from(new Set([
    form.value.category_id,
    ...form.value.applicable_category_ids,
  ].filter(Boolean).map(Number)))
  if (applicableCategoryIds.length) payload.applicable_category_ids = JSON.stringify(applicableCategoryIds)
  if (isEdit.value && form.value.id) payload.id = String(form.value.id)
  return payload
}

const uploadKnowledgeForH5 = async (path, payload, file) => {
  const body = new FormData()
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null) body.append(key, value)
  })
  body.append('file', file)

  const headers = {}
  const accessToken = getAccessToken()
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`

  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers,
    body,
  })
  const payloadData = await response.json().catch(() => null)
  return parseUploadResponse({ data: payloadData })
}

const uploadKnowledgeForWechat = (path, payload, file) => new Promise((resolve, reject) => {
  const filePath = String(file?.path || file?.tempFilePath || '').trim()
  if (!filePath) {
    reject(new Error('未找到可上传的知识文档'))
    return
  }
  uploadFile({
    url: apiUrl(path),
    filePath,
    name: 'file',
    formData: payload,
    success: (response) => {
      try {
        resolve(parseUploadResponse(response))
      } catch (error) {
        reject(error)
      }
    },
    fail: () => reject(new Error('知识文档上传失败，请检查网络后重试')),
  })
})

const submitKnowledgeUpload = async (path) => {
  const payload = buildKnowledgePayload()
  const file = form.value.selectedFile
  if (!file) throw new Error('请先选择知识文档')

  // #ifdef H5
  return await uploadKnowledgeForH5(path, payload, file)
  // #endif

  // #ifdef MP-WEIXIN
  return await uploadKnowledgeForWechat(path, payload, file)
  // #endif

  throw new Error('当前平台暂不支持知识文档上传')
}

const saveKnowledge = async () => {
  const title = String(form.value.title || '').trim()
  if (!title) {
    showMessage('请输入文档标题')
    return
  }
  if (!isEdit.value && !form.value.selectedFile) {
    showMessage('请先选择知识文档')
    return
  }

  submitting.value = true
  try {
    if (isEdit.value) {
      if (form.value.selectedFile) {
        await submitKnowledgeUpload('/api/admin/knowledge/save')
      } else {
        await postAdmin('/api/admin/knowledge/update', buildKnowledgePayload())
      }
      showMessage('知识文档已更新', 'success')
    } else {
      const result = await submitKnowledgeUpload(uploadMode.value === 'ocr' ? '/api/admin/knowledge/ocr/upload' : '/api/admin/knowledge/add')
      if (uploadMode.value === 'ocr') {
        const summary = result?.data || {}
        uni.showModal({ title: 'OCR 草稿已生成', content: `共 ${summary.page_count || 0} 页，生成 ${summary.draft_count || 0} 条草稿，低质量页面 ${summary.low_confidence_page_count || 0} 页。请进入草稿池逐页审核。`, showCancel: false })
      } else showMessage('知识文档已上传', 'success')
    }

    showKnowledgeModal.value = false
    form.value = createKnowledgeForm()
    await fetchKnowledge()
    await fetchCategories()
    await fetchCoverage()
  } catch (error) {
    showMessage(error?.message || '知识文档保存失败')
  } finally {
    submitting.value = false
  }
}

const deleteKnowledge = (item) => {
  uni.showModal({
    title: '确认归档',
    content: `确定将“${item.title}”归档吗？归档后不会直接物理删除文件。`,
    success: async (result) => {
      if (!result.confirm) return
      try {
        await postAdmin('/api/admin/knowledge/delete', { id: item.id })
        selectedIds.value = selectedIds.value.filter((id) => id !== item.id)
        showMessage('知识文档已归档', 'success')
        await fetchKnowledge()
        await fetchCategories()
        await fetchCoverage()
      } catch (error) {
        showMessage(error?.message || '知识文档归档失败')
      }
    },
  })
}

const batchDelete = () => {
  if (!selectedIds.value.length) return
  uni.showModal({
    title: '批量归档',
    content: `确定将已选的 ${selectedIds.value.length} 个知识文档归档吗？`,
    success: async (result) => {
      if (!result.confirm) return
      try {
        await postAdmin('/api/admin/knowledge/batch-delete', { ids: selectedIds.value })
        selectedIds.value = []
        showMessage('知识文档已批量归档', 'success')
        await fetchKnowledge()
        await fetchCategories()
        await fetchCoverage()
      } catch (error) {
        showMessage(error?.message || '批量归档失败')
      }
    },
  })
}

const editCategory = (category) => {
  categoryForm.value = {
    id: category.id,
    name: category.name,
    sort: Number(category.sort || 0) || 0,
  }
}

const saveCategory = async () => {
  const name = String(categoryForm.value.name || '').trim()
  if (!name) {
    showMessage('请输入分类名称')
    return
  }

  categorySubmitting.value = true
  try {
    if (categoryForm.value.id) {
      await postAdmin('/api/admin/knowledge/categories/update', {
        id: categoryForm.value.id,
        name,
        sort: Number(categoryForm.value.sort || 0) || 0,
      })
      showMessage('知识分类已更新', 'success')
    } else {
      await postAdmin('/api/admin/knowledge/categories/add', {
        name,
        sort: Number(categoryForm.value.sort || 0) || 0,
      })
      showMessage('知识分类已新增', 'success')
    }
    categoryForm.value = createCategoryForm()
    await fetchCategories()
    await fetchKnowledge()
    await fetchCoverage()
  } catch (error) {
    showMessage(error?.message || '知识分类保存失败')
  } finally {
    categorySubmitting.value = false
  }
}

const deleteCategory = (category) => {
  uni.showModal({
    title: '确认删除',
    content: `确定删除分类“${category.name}”吗？若该分类下仍有文档，后端会拒绝删除。`,
    success: async (result) => {
      if (!result.confirm) return
      try {
        await postAdmin('/api/admin/knowledge/categories/delete', { id: category.id })
        if (Number(activeCategoryId.value) === Number(category.id)) {
          activeCategoryId.value = 'all'
        }
        showMessage('知识分类已删除', 'success')
        await fetchCategories()
        await fetchKnowledge()
        await fetchCoverage()
      } catch (error) {
        showMessage(error?.message || '知识分类删除失败')
      }
    },
  })
}
</script>

<style scoped>
.page-heading {
  margin-bottom: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.heading-title {
  display: block;
  color: #172541;
  font-size: 28px;
  font-weight: 700;
}

.heading-description {
  display: block;
  margin-top: 6px;
  color: #8b98aa;
  font-size: 14px;
}

.page-action-row {
  display: flex;
  gap: 10px;
}

.primary-btn,
.secondary-btn,
.save-btn,
.mini-save-btn,
.batch-button,
.danger-btn {
  height: 40px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  font-size: 13px;
  box-sizing: border-box;
}

.primary-btn,
.save-btn,
.mini-save-btn {
  background: #1677ff;
  color: #fff;
}

.secondary-btn {
  background: #f1f4f8;
  color: #69778c;
}

.batch-button {
  background: #fff1f0;
  color: #e54848;
}

.summary-grid {
  margin-bottom: 18px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.summary-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid #edf1f7;
  border-radius: 14px;
}

.summary-value {
  color: #1677ff;
  font-size: 25px;
  font-weight: 700;
}

.summary-value.green {
  color: #18a66c;
}

.summary-value.purple {
  color: #7650e8;
}

.summary-value.orange {
  color: #d97706;
}

.summary-label {
  margin-top: 5px;
  color: #8b98aa;
  font-size: 12px;
}

.coverage-alert {
  margin-bottom: 14px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid #cce8d9;
  border-radius: 12px;
  background: #f1fbf6;
}

.coverage-alert.warning {
  border-color: #ffe0a6;
  background: #fff9eb;
}

.coverage-alert-title {
  color: #22324c;
  font-size: 13px;
  font-weight: 700;
}

.coverage-alert-text {
  color: #657287;
  font-size: 12px;
  line-height: 1.6;
}

.coverage-card {
  margin-bottom: 14px;
  padding: 16px;
  background: #fff;
  border: 1px solid #edf1f7;
  border-radius: 14px;
}

.coverage-header {
  margin-bottom: 12px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.coverage-title {
  display: block;
  color: #24334e;
  font-size: 15px;
  font-weight: 700;
}

.coverage-subtitle {
  display: block;
  margin-top: 4px;
  color: #8b98aa;
  font-size: 12px;
}

.coverage-total {
  flex-shrink: 0;
  padding: 5px 9px;
  border-radius: 10px;
  background: #eef6ff;
  color: #1677ff;
  font-size: 11px;
  font-weight: 700;
}

.coverage-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.coverage-item {
  padding: 11px 12px;
  border: 1px solid #edf1f7;
  border-radius: 10px;
  background: #f9fbfd;
}

.coverage-item.coverage-usable {
  border-color: #cce8d9;
  background: #f5fcf8;
}

.coverage-item.coverage-unverified {
  border-color: #ffe0a6;
  background: #fffaf0;
}

.coverage-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.coverage-name {
  overflow: hidden;
  color: #2c3a55;
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.coverage-status {
  flex-shrink: 0;
  color: #7f8ca0;
  font-size: 10px;
}

.coverage-meta {
  margin-top: 7px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  color: #8b98aa;
  font-size: 10px;
}

.toolbar-card {
  margin-bottom: 14px;
  padding: 14px;
  display: flex;
  gap: 12px;
  background: #fff;
  border: 1px solid #edf1f7;
  border-radius: 14px;
}

.search-box {
  flex: 1;
  height: 40px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  background: #f7f9fc;
  border-radius: 9px;
}

.search-icon {
  margin-right: 8px;
  color: #8f9bad;
}

.search-input {
  flex: 1;
  font-size: 13px;
}

.filter-picker {
  height: 40px;
  min-width: 125px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: 1px solid #e2e9f2;
  border-radius: 9px;
  color: #59677d;
  font-size: 12px;
  box-sizing: border-box;
}

.category-tabs {
  margin-bottom: 14px;
  white-space: nowrap;
}

.category-tab-row {
  display: flex;
  gap: 8px;
}

.category-tab {
  padding: 8px 13px;
  border: 1px solid #e7edf5;
  border-radius: 20px;
  background: #fff;
  color: #7d899a;
  font-size: 11px;
}

.category-tab.active {
  border-color: #b9d8ff;
  background: #eaf4ff;
  color: #1677ff;
}

.knowledge-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.knowledge-card {
  padding: 18px;
  display: flex;
  align-items: center;
  gap: 15px;
  background: #fff;
  border: 1px solid #edf1f7;
  border-radius: 14px;
}

.knowledge-card.selected {
  border-color: #9bc6ff;
}

.select-box {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #d5deea;
  border-radius: 5px;
  color: #fff;
  font-size: 11px;
}

.select-box.checked {
  border-color: #1677ff;
  background: #1677ff;
}

.file-icon {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}

.pdf-icon {
  background: linear-gradient(135deg, #ff6b6b, #f04444);
}

.word-icon {
  background: linear-gradient(135deg, #45a4ff, #1677ff);
}

.card-content {
  flex: 1;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.item-title {
  overflow: hidden;
  color: #24334e;
  font-size: 14px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.category-tag {
  flex-shrink: 0;
  padding: 3px 8px;
  border-radius: 20px;
  background: #eef6ff;
  color: #1677ff;
  font-size: 10px;
}

.verify-tag {
  flex-shrink: 0;
  padding: 3px 8px;
  border-radius: 20px;
  font-size: 10px;
}

.verify-pending {
  background: #fff7e8;
  color: #b86b00;
}

.verify-verified {
  background: #e8f8f1;
  color: #188b5b;
}

.verify-rejected {
  background: #fff1f0;
  color: #d94b4b;
}

.item-description {
  display: block;
  margin-top: 6px;
  color: #79879a;
  font-size: 12px;
  line-height: 1.6;
}

.source-row {
  margin-top: 7px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: #657287;
  font-size: 10px;
}

.source-row text {
  padding: 3px 7px;
  border-radius: 8px;
  background: #f4f7fb;
}

.applicable-line {
  display: block;
  margin-top: 6px;
  color: #7f8ca0;
  font-size: 10px;
  line-height: 1.5;
}

.meta-row {
  margin-top: 7px;
  display: flex;
  gap: 14px;
  color: #a0acbb;
  font-size: 10px;
}

.clause-row {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.parse-tag {
  padding: 3px 8px;
  border-radius: 20px;
  font-size: 10px;
}

.status-parsed {
  background: #e8f8f1;
  color: #188b5b;
}

.status-skipped {
  background: #f3f5f8;
  color: #6f7d90;
}

.status-failed {
  background: #fff1f0;
  color: #d94b4b;
}

.status-pending {
  background: #fff7e8;
  color: #b86b00;
}

.clause-count {
  color: #7f8ca0;
  font-size: 10px;
}

.parse-message {
  display: block;
  margin-top: 5px;
  color: #a26800;
  font-size: 10px;
  line-height: 1.5;
}

.card-actions {
  display: flex;
  gap: 14px;
}

.action-link {
  color: #1677ff;
  font-size: 12px;
}

.action-link.dangerous {
  color: #f05252;
}

.empty-card {
  padding: 65px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #fff;
  border: 1px dashed #dce5f0;
  border-radius: 14px;
}

.empty-title {
  color: #526078;
  font-size: 15px;
  font-weight: 700;
}

.empty-description {
  margin-top: 7px;
  color: #9aa6b6;
  font-size: 12px;
}

.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 5000;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 28, 50, 0.46);
  box-sizing: border-box;
}

.modal-panel {
  width: 560px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
  border-radius: 18px;
}

.wide-modal {
  width: 760px;
}

.modal-header {
  padding: 22px 26px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  border-bottom: 1px solid #edf1f7;
}

.modal-title {
  display: block;
  color: #172541;
  font-size: 21px;
  font-weight: 700;
}

.modal-description {
  display: block;
  margin-top: 5px;
  color: #909daf;
  font-size: 13px;
  line-height: 1.6;
}

.modal-close {
  color: #91a0b5;
  font-size: 26px;
  line-height: 1;
}

.modal-body {
  flex: 1;
  max-height: 66vh;
  padding: 24px 26px;
  box-sizing: border-box;
}

.modal-footer {
  padding: 16px 26px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  border-top: 1px solid #edf1f7;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}

.form-item.full {
  grid-column: 1 / -1;
}

.form-section {
  padding-top: 6px;
  border-top: 1px solid #edf1f7;
}

.form-section.full {
  grid-column: 1 / -1;
}

.section-title {
  display: block;
  color: #25344f;
  font-size: 14px;
  font-weight: 700;
}

.section-description {
  display: block;
  margin-top: 5px;
  color: #8d99aa;
  font-size: 12px;
  line-height: 1.5;
}

.form-label {
  display: block;
  margin-bottom: 8px;
  color: #536179;
  font-size: 13px;
  font-weight: 600;
}

.form-input,
.sort-input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid #e2e9f2;
  border-radius: 9px;
  background: #f9fbfd;
  box-sizing: border-box;
  font-size: 13px;
}

.form-textarea {
  width: 100%;
  height: 95px;
  padding: 12px;
  border: 1px solid #e2e9f2;
  border-radius: 9px;
  background: #f9fbfd;
  box-sizing: border-box;
  font-size: 13px;
}

.form-picker,
.file-picker {
  height: 42px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid #e2e9f2;
  border-radius: 9px;
  background: #f9fbfd;
  color: #647288;
  font-size: 12px;
  box-sizing: border-box;
}

.file-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-action {
  color: #1677ff;
  flex-shrink: 0;
}

.file-hint {
  display: block;
  margin-top: 8px;
  color: #8f9caf;
  font-size: 12px;
}

.category-chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.category-chip {
  padding: 7px 10px;
  border: 1px solid #e2e9f2;
  border-radius: 18px;
  background: #f9fbfd;
  color: #69778c;
  font-size: 11px;
}

.category-chip.active {
  border-color: #b9d8ff;
  background: #eaf4ff;
  color: #1677ff;
}

.category-chip.primary {
  border-color: #18a66c;
  background: #e8f8f1;
  color: #188b5b;
}

.category-form {
  margin-bottom: 16px;
  display: grid;
  grid-template-columns: 1fr 85px 72px;
  gap: 9px;
}

.category-manage-list {
  border-top: 1px solid #edf1f7;
}

.category-row {
  padding: 13px 2px;
  display: flex;
  align-items: center;
  border-bottom: 1px solid #edf1f7;
}

.category-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.category-name {
  color: #31405a;
  font-size: 13px;
  font-weight: 700;
}

.category-meta {
  margin-top: 4px;
  color: #9ba7b6;
  font-size: 10px;
}

@media screen and (max-width: 900px) {
  .page-heading {
    margin-bottom: 20rpx;
    display: block;
  }

  .heading-copy {
    display: none;
  }

  .page-action-row {
    width: 100%;
    gap: 12rpx;
  }

  .page-action-row .primary-btn,
  .page-action-row .secondary-btn,
  .modal-footer .secondary-btn,
  .modal-footer .save-btn {
    flex: 1;
  }

  .primary-btn,
  .secondary-btn,
  .save-btn,
  .mini-save-btn,
  .batch-button {
    height: 70rpx;
    padding: 0 22rpx;
    border-radius: 13rpx;
    font-size: 23rpx;
  }

  .summary-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 12rpx;
  }

  .summary-card {
    padding: 20rpx 14rpx;
    border-radius: 18rpx;
  }

  .summary-value {
    font-size: 34rpx;
  }

  .summary-label {
    font-size: 20rpx;
  }

  .toolbar-card {
    padding: 18rpx;
    flex-wrap: wrap;
    gap: 14rpx;
    border-radius: 19rpx;
  }

  .search-box {
    width: 100%;
    flex-basis: 100%;
    height: 70rpx;
    padding: 0 18rpx;
  }

  .search-input {
    font-size: 23rpx;
  }

  .filter-picker {
    height: 70rpx;
    min-width: 210rpx;
    padding: 0 20rpx;
    border-radius: 13rpx;
    font-size: 22rpx;
  }

  .category-tabs {
    margin-bottom: 18rpx;
  }

  .category-tab-row {
    gap: 12rpx;
  }

  .category-tab {
    padding: 12rpx 20rpx;
    font-size: 20rpx;
  }

  .knowledge-list {
    grid-template-columns: 1fr;
    gap: 16rpx;
  }

  .knowledge-card {
    position: relative;
    padding: 24rpx 24rpx 66rpx;
    align-items: flex-start;
    gap: 18rpx;
    border-radius: 20rpx;
  }

  .select-box {
    width: 30rpx;
    height: 30rpx;
    border-radius: 7rpx;
    font-size: 18rpx;
  }

  .file-icon {
    width: 68rpx;
    height: 68rpx;
    border-radius: 17rpx;
    font-size: 17rpx;
  }

  .title-row {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 10rpx;
  }

  .item-title {
    max-width: 100%;
    font-size: 27rpx;
    white-space: normal;
  }

  .category-tag {
    padding: 5rpx 12rpx;
    font-size: 18rpx;
  }

  .item-description {
    margin-top: 10rpx;
    font-size: 22rpx;
  }

  .meta-row {
    margin-top: 12rpx;
    flex-direction: column;
    gap: 4rpx;
    font-size: 19rpx;
  }

  .clause-row {
    margin-top: 12rpx;
    gap: 10rpx;
  }

  .parse-tag,
  .clause-count,
  .parse-message {
    font-size: 18rpx;
  }

  .card-actions {
    position: absolute;
    right: 24rpx;
    bottom: 22rpx;
    gap: 22rpx;
  }

  .action-link {
    font-size: 22rpx;
  }

  .empty-card {
    padding: 90rpx 24rpx;
    border-radius: 20rpx;
  }

  .empty-title {
    font-size: 27rpx;
  }

  .empty-description {
    font-size: 21rpx;
  }

  .form-grid {
    grid-template-columns: 1fr;
    gap: 24rpx;
  }

  .form-label {
    font-size: 24rpx;
  }

  .form-input,
  .sort-input {
    height: 76rpx;
    padding: 0 20rpx;
    border-radius: 13rpx;
    font-size: 24rpx;
  }

  .form-textarea {
    height: 160rpx;
    padding: 20rpx;
    border-radius: 13rpx;
    font-size: 24rpx;
  }

  .form-picker,
  .file-picker {
    height: 76rpx;
    padding: 0 20rpx;
    border-radius: 13rpx;
    font-size: 22rpx;
  }

  .file-name,
  .file-action,
  .file-hint {
    font-size: 22rpx;
  }

  .category-form {
    grid-template-columns: 1fr 130rpx;
    gap: 12rpx;
  }

  .category-form .mini-save-btn {
    grid-column: 1 / -1;
  }

  .category-row {
    padding: 22rpx 2rpx;
  }

  .category-name {
    font-size: 25rpx;
  }

  .category-meta {
    font-size: 19rpx;
  }

  .modal-mask {
    padding: 0;
    align-items: flex-end;
  }

  .modal-panel,
  .wide-modal {
    width: 100%;
    max-height: 86vh;
    border-radius: 28rpx 28rpx 0 0;
  }

  .modal-header {
    padding: 26rpx 32rpx;
  }

  .modal-title {
    font-size: 32rpx;
  }

  .modal-description {
    margin-top: 5rpx;
    font-size: 21rpx;
  }

  .modal-close {
    font-size: 44rpx;
  }

  .modal-body {
    max-height: 62vh;
    padding: 24rpx 32rpx;
  }

  .modal-footer {
    padding: 20rpx 32rpx 28rpx;
    gap: 14rpx;
  }
}
.guide-board { margin-bottom: 16px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.guide-panel { padding: 18px; background: #f8fbff; border: 1px solid #d7e7ff; border-radius: 12px; }
.guide-panel-title { display: block; margin-bottom: 8px; font-size: 16px; font-weight: 700; color: #1d4ed8; }
.guide-panel-text { display: block; color: #42526b; font-size: 13px; line-height: 1.7; }
@media screen and (max-width: 900px) { .guide-board { grid-template-columns: 1fr; } }
.draft-quality-row { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px 14px; color: #718096; font-size: 12px; }
.quality-warning { color: #d97706; }
.review-confirm { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: #526176; font-size: 12px; }
.source-page-modal { width: min(1000px, 94vw); }
.source-page-body { max-height: calc(90vh - 82px); padding: 18px; background: #eef1f5; box-sizing: border-box; }
.source-page-image { display: block; width: 100%; background: #fff; }
</style>

