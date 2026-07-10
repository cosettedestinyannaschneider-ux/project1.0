<template>
  <AdminShell active-key="inspection-tasks" title="检查任务归档" wide @ready="handleAdminReady">
    <view class="page-heading">
      <view>
        <text class="heading-title">检查任务归档</text>
        <text class="heading-description">任务是企业下的一次排查归档。管理员可按企业、检查员、可信度和复核状态追溯图片、AI 分析与正式报告。</text>
      </view>
      <view class="page-action-row">
        <view class="secondary-btn" @click="loadTasks">刷新列表</view>
      </view>
    </view>

    <view class="guide-card">
      <text class="guide-title">归档说明</text>
      <text class="guide-text">1. 企业是被检查客户档案，任务是该企业下一次独立排查。</text>
      <text class="guide-text">2. 图片、AI 分析、报告都必须绑定任务，切换任务后不会串记录。</text>
      <text class="guide-text">3. 高/中/低可信与人工复核状态会固定保存在任务和报告快照中，便于后续回查。</text>
    </view>

    <view class="summary-grid">
      <view class="summary-card">
        <text class="summary-value">{{ taskSummary.total }}</text>
        <text class="summary-label">任务总数</text>
      </view>
      <view class="summary-card">
        <text class="summary-value green">{{ taskSummary.active }}</text>
        <text class="summary-label">进行中</text>
      </view>
      <view class="summary-card">
        <text class="summary-value orange">{{ taskSummary.archived }}</text>
        <text class="summary-label">已归档</text>
      </view>
      <view class="summary-card">
        <text class="summary-value red">{{ taskSummary.needsReview }}</text>
        <text class="summary-label">需复核报告</text>
      </view>
      <view class="summary-card">
        <text class="summary-value blue">{{ taskSummary.highConfidence }}</text>
        <text class="summary-label">高可信报告</text>
      </view>
    </view>

    <view class="toolbar-card">
      <input v-model="filters.keyword" class="search-input" placeholder="搜索任务编号、企业、检查员、地点或要求" @confirm="loadTasks" />
      <picker :range="statusOptions" range-key="name" @change="changeStatus">
        <view class="filter-picker">{{ currentStatusName }} ▾</view>
      </picker>
      <picker :range="confidenceOptions" range-key="name" @change="changeConfidence">
        <view class="filter-picker">{{ currentConfidenceName }} ▾</view>
      </picker>
      <picker :range="reviewOptions" range-key="name" @change="changeReview">
        <view class="filter-picker">{{ currentReviewName }} ▾</view>
      </picker>
      <picker mode="date" :value="filters.date_from" @change="changeDateFrom">
        <view class="filter-picker">{{ filters.date_from || '开始日期' }} ▾</view>
      </picker>
      <picker mode="date" :value="filters.date_to" @change="changeDateTo">
        <view class="filter-picker">{{ filters.date_to || '结束日期' }} ▾</view>
      </picker>
      <view class="secondary-btn" @click="resetFilters">重置</view>
    </view>

    <view v-if="tasks.length" class="task-list">
      <view v-for="task in tasks" :key="task.id" class="task-card">
        <view class="task-main">
          <view class="task-title-row">
            <text class="task-title">{{ task.task_no || '未编号任务' }}</text>
            <text class="status-tag" :class="task.status === 'archived' ? 'archived' : 'active'">{{ task.status === 'archived' ? '已归档' : '进行中' }}</text>
            <text v-if="task.latest_confidence_level" class="confidence-tag" :class="confidenceClass(task.latest_confidence_level)">{{ confidenceText(task.latest_confidence_level) }}</text>
            <text v-if="task.latest_review_status" class="review-tag" :class="reviewClass(task.latest_review_status)">{{ reviewText(task.latest_review_status) }}</text>
          </view>
          <view class="task-meta-row">
            <text>{{ task.enterprise_name || '未绑定企业' }}</text>
            <text>{{ task.inspector_name || '未知检查员' }}</text>
            <text>{{ task.inspection_date || '未填写日期' }}</text>
          </view>
          <text class="task-location">{{ task.location || task.requirement || '未填写检查地点或要求' }}</text>
          <view class="task-stats">
            <text>图片 {{ Number(task.image_count || 0) }}</text>
            <text>报告 {{ Number(task.report_count || 0) }}</text>
            <text>已确认 {{ Number(task.confirmed_report_count || 0) }}</text>
            <text>需复核 {{ Number(task.needs_review_count || 0) }}</text>
          </view>
          <text v-if="task.latest_basis_notice" class="task-notice">{{ task.latest_basis_notice }}</text>
        </view>
        <view class="task-actions">
          <text class="action-link" @click="openDetail(task)">查看详情</text>
        </view>
      </view>
    </view>
    <view v-else class="empty-card">
      <text class="empty-title">暂无检查任务</text>
      <text class="empty-description">可先调整筛选条件，或等待检查员在企业下创建新的排查任务。</text>
    </view>

    <view v-if="showDetailModal" class="modal-mask" @click="closeDetail">
      <view class="modal-panel detail-panel" @click.stop="">
        <view class="modal-header">
          <view>
            <text class="modal-title">任务详情</text>
            <text class="modal-description">查看该任务下的企业信息、现场图片、分析结果和报告归档。</text>
          </view>
          <text class="modal-close" @click="closeDetail">×</text>
        </view>
        <scroll-view scroll-y class="modal-body">
          <view v-if="detail.task" class="detail-section">
            <text class="section-title">任务概览</text>
            <view class="detail-grid">
              <view><text class="detail-label">任务编号</text><text>{{ detail.task.task_no || '未编号任务' }}</text></view>
              <view><text class="detail-label">状态</text><text>{{ detail.task.status === 'archived' ? '已归档' : '进行中' }}</text></view>
              <view><text class="detail-label">检查员</text><text>{{ detail.task.inspector_name || '未知检查员' }}</text></view>
              <view><text class="detail-label">检查日期</text><text>{{ detail.task.inspection_date || '未填写' }}</text></view>
              <view class="full-row"><text class="detail-label">检查地点</text><text>{{ detail.task.location || '未填写' }}</text></view>
              <view class="full-row"><text class="detail-label">检查要求</text><text>{{ detail.task.requirement || '未填写' }}</text></view>
            </view>
          </view>

          <view v-if="detail.enterprise" class="detail-section">
            <text class="section-title">被检查企业</text>
            <view class="detail-grid">
              <view><text class="detail-label">企业名称</text><text>{{ detail.enterprise.name || '未填写' }}</text></view>
              <view><text class="detail-label">所属行业</text><text>{{ detail.enterprise.industry || '未填写' }}</text></view>
              <view><text class="detail-label">企业类型</text><text>{{ detail.enterprise.enterprise_type || '未填写' }}</text></view>
              <view><text class="detail-label">企业规模</text><text>{{ detail.enterprise.scale || '未填写' }}</text></view>
              <view class="full-row"><text class="detail-label">地区与地址</text><text>{{ [detail.enterprise.region, detail.enterprise.address].filter(Boolean).join(' · ') || '未填写' }}</text></view>
              <view><text class="detail-label">联系人</text><text>{{ detail.enterprise.contact || '未填写' }}</text></view>
              <view><text class="detail-label">联系电话</text><text>{{ detail.enterprise.phone || '未填写' }}</text></view>
            </view>
          </view>

          <view class="detail-section">
            <text class="section-title">现场图片</text>
            <view v-if="detail.images.length" class="image-grid">
              <view v-for="image in detail.images" :key="image.id" class="image-card">
                <image class="image-thumb" :src="image.file_path" mode="aspectFill" @click="previewImage(image.file_path)" />
                <text class="image-name">{{ image.original_name || ('图片 #' + image.id) }}</text>
              </view>
            </view>
            <view v-else class="empty-inline">暂无图片记录</view>
          </view>

          <view class="detail-section">
            <text class="section-title">报告归档</text>
            <view v-if="detail.reports.length" class="report-list">
              <view v-for="report in detail.reports" :key="report.id" class="report-card">
                <view class="report-title-row">
                  <text class="report-title">{{ report.title || '未命名报告' }}</text>
                  <text class="confidence-tag" :class="confidenceClass(report.confidence_level)">{{ confidenceText(report.confidence_level) }}</text>
                  <text class="review-tag" :class="reviewClass(report.review_status)">{{ reviewText(report.review_status) }}</text>
                </view>
                <view class="report-meta-row">
                  <text>{{ basisTypeText(report.analysis_basis_type) }}</text>
                  <text>{{ report.created_at || '时间未知' }}</text>
                  <text>{{ report.report_allowed === false ? '报告受限' : '可下载报告' }}</text>
                </view>
                <text v-if="report.basis_notice" class="report-notice">{{ report.basis_notice }}</text>
                <text v-if="report.report_block_reason" class="report-block">{{ report.report_block_reason }}</text>
                <view class="report-actions">
                  <text v-if="report.wordPath || report.word_path" class="download-link" @click="downloadReport(report.wordPath || report.word_path)">Word</text>
                  <text v-if="report.pdfPath || report.pdf_path" class="download-link" @click="downloadReport(report.pdfPath || report.pdf_path)">PDF</text>
                </view>
              </view>
            </view>
            <view v-else class="empty-inline">暂无报告记录</view>
          </view>
        </scroll-view>
      </view>
    </view>
  </AdminShell>
</template>

<script setup>
import { computed, ref } from 'vue'
import AdminShell from '../../components/admin/AdminShell.vue'
import { request, apiUrl, unwrapResponse, downloadFile } from '../../common/api-config'

const tasks = ref([])
const showDetailModal = ref(false)
const detailLoading = ref(false)
const detail = ref({ task: null, enterprise: null, images: [], reports: [] })
const filters = ref({
  keyword: '',
  status: 'all',
  confidence_level: 'all',
  review_status: 'all',
  date_from: '',
  date_to: '',
})

const statusOptions = [
  { key: 'all', name: '全部状态' },
  { key: 'active', name: '进行中' },
  { key: 'archived', name: '已归档' },
]
const confidenceOptions = [
  { key: 'all', name: '全部可信度' },
  { key: 'high', name: '高可信' },
  { key: 'medium', name: '中可信' },
  { key: 'low', name: '低可信' },
  { key: 'non_business', name: '非业务图片' },
]
const reviewOptions = [
  { key: 'all', name: '全部复核状态' },
  { key: 'pending', name: '待确认' },
  { key: 'confirmed', name: '已确认' },
  { key: 'needs_review', name: '需复核' },
  { key: 'rejected', name: '已退回' },
]

const currentStatusName = computed(() => statusOptions.find((item) => item.key === filters.value.status)?.name || '全部状态')
const currentConfidenceName = computed(() => confidenceOptions.find((item) => item.key === filters.value.confidence_level)?.name || '全部可信度')
const currentReviewName = computed(() => reviewOptions.find((item) => item.key === filters.value.review_status)?.name || '全部复核状态')

const taskSummary = computed(() => ({
  total: tasks.value.length,
  active: tasks.value.filter((item) => item.status !== 'archived').length,
  archived: tasks.value.filter((item) => item.status === 'archived').length,
  needsReview: tasks.value.reduce((total, item) => total + Number(item.needs_review_count || 0), 0),
  highConfidence: tasks.value.reduce((total, item) => total + Number(item.high_confidence_count || 0), 0),
}))

const postAdmin = (path, payload = {}) => request({
  url: apiUrl(path),
  method: 'POST',
  data: payload,
}).then((response) => {
  const result = unwrapResponse(response)
  if (!result.ok) throw new Error(result.msg || '请求失败')
  return result.data
})

const handleAdminReady = async () => {
  await loadTasks()
}

const loadTasks = async () => {
  try {
    const payload = {
      keyword: filters.value.keyword.trim(),
      include_archived: true,
      limit: 200,
    }
    if (filters.value.status !== 'all') payload.status = filters.value.status
    if (filters.value.confidence_level !== 'all') payload.confidence_level = filters.value.confidence_level
    if (filters.value.review_status !== 'all') payload.review_status = filters.value.review_status
    if (filters.value.date_from) payload.date_from = filters.value.date_from
    if (filters.value.date_to) payload.date_to = filters.value.date_to
    const data = await postAdmin('/api/inspection-tasks/list', payload)
    tasks.value = Array.isArray(data) ? data : []
  } catch (error) {
    tasks.value = []
    uni.showToast({ title: error.message || '加载任务失败', icon: 'none' })
  }
}

const openDetail = async (task) => {
  if (!task?.id || detailLoading.value) return
  detailLoading.value = true
  showDetailModal.value = true
  try {
    detail.value = await postAdmin('/api/inspection-tasks/detail', { id: task.id })
  } catch (error) {
    showDetailModal.value = false
    uni.showToast({ title: error.message || '加载任务详情失败', icon: 'none' })
  } finally {
    detailLoading.value = false
  }
}

const closeDetail = () => {
  showDetailModal.value = false
  detail.value = { task: null, enterprise: null, images: [], reports: [] }
}

const changeStatus = (event) => {
  filters.value.status = statusOptions[event.detail.value]?.key || 'all'
  loadTasks()
}
const changeConfidence = (event) => {
  filters.value.confidence_level = confidenceOptions[event.detail.value]?.key || 'all'
  loadTasks()
}
const changeReview = (event) => {
  filters.value.review_status = reviewOptions[event.detail.value]?.key || 'all'
  loadTasks()
}
const changeDateFrom = (event) => {
  filters.value.date_from = event.detail.value || ''
  loadTasks()
}
const changeDateTo = (event) => {
  filters.value.date_to = event.detail.value || ''
  loadTasks()
}
const resetFilters = () => {
  filters.value = { keyword: '', status: 'all', confidence_level: 'all', review_status: 'all', date_from: '', date_to: '' }
  loadTasks()
}

const confidenceText = (value) => ({
  high: '高可信',
  medium: '中可信',
  low: '低可信',
  non_business: '非业务图片',
}[String(value || '')] || '待复核')
const basisTypeText = (value) => ({
  local_rule: '本地规则+条文',
  local_clause: '本地法规参考',
  ai_fallback: 'AI 低可信参考',
  external_search: '外部搜索参考',
  non_business: '非业务图片',
}[String(value || '')] || '待人工复核')
const reviewText = (value) => ({
  pending: '待确认',
  confirmed: '已确认',
  needs_review: '需复核',
  rejected: '已退回',
}[String(value || '')] || '待确认')
const confidenceClass = (value) => `confidence-${String(value || 'low')}`
const reviewClass = (value) => `review-${String(value || 'pending')}`

const previewImage = (url) => {
  if (!url) return
  uni.previewImage({ urls: [url] })
}

const downloadReport = (url) => {
  if (!url) return
  // #ifdef H5
  window.open(url, '_blank')
  // #endif
  // #ifndef H5
  downloadFile({
    url,
    success: (res) => {
      if (res.statusCode === 200) {
        uni.openDocument({ filePath: res.tempFilePath, fail: () => uni.showToast({ title: '打开文件失败', icon: 'none' }) })
      }
    }
  })
  // #endif
}
</script>

<style scoped>
.page-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 18px; }
.heading-title { display: block; font-size: 28px; font-weight: 700; color: #172541; }
.heading-description { display: block; margin-top: 6px; color: #66758c; font-size: 14px; line-height: 1.6; }
.page-action-row { display: flex; gap: 10px; }
.guide-card { margin-bottom: 16px; padding: 18px 20px; background: #f8fbff; border: 1px solid #d7e7ff; border-radius: 12px; }
.guide-title { display: block; font-size: 16px; font-weight: 700; color: #1d4ed8; margin-bottom: 8px; }
.guide-text { display: block; color: #42526b; font-size: 14px; line-height: 1.7; }
.summary-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px; }
.summary-card { padding: 20px; background: #fff; border: 1px solid #edf1f7; border-radius: 12px; }
.summary-value { display: block; font-size: 26px; font-weight: 700; color: #16233d; }
.summary-value.green { color: #17835b; }
.summary-value.orange { color: #c56a00; }
.summary-value.red { color: #cc3d2e; }
.summary-value.blue { color: #2563eb; }
.summary-label { display: block; margin-top: 6px; color: #77859b; font-size: 13px; }
.toolbar-card { display: grid; grid-template-columns: minmax(220px, 1.4fr) repeat(5, minmax(120px, 0.7fr)); gap: 12px; margin-bottom: 16px; padding: 16px; background: #fff; border: 1px solid #edf1f7; border-radius: 12px; }
.search-input, .filter-picker { height: 42px; padding: 0 14px; display: flex; align-items: center; background: #f8fafc; border: 1px solid #dbe4f0; border-radius: 10px; color: #334155; box-sizing: border-box; }
.task-list { display: flex; flex-direction: column; gap: 12px; }
.task-card { padding: 18px 20px; display: flex; justify-content: space-between; gap: 16px; background: #fff; border: 1px solid #edf1f7; border-radius: 12px; }
.task-main { flex: 1; min-width: 0; }
.task-title-row, .report-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.task-title, .report-title { font-size: 18px; font-weight: 700; color: #172541; }
.task-meta-row, .report-meta-row { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 12px; color: #6b7a90; font-size: 13px; }
.task-location { display: block; margin-top: 8px; color: #334155; font-size: 14px; line-height: 1.6; }
.task-stats { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 14px; color: #52627b; font-size: 13px; }
.task-notice, .report-notice { display: block; margin-top: 10px; color: #9a6700; background: #fff8e6; border-radius: 8px; padding: 8px 10px; font-size: 13px; line-height: 1.6; }
.report-block { display: block; margin-top: 8px; color: #b42318; font-size: 13px; }
.task-actions, .report-actions { display: flex; align-items: flex-start; gap: 12px; }
.action-link, .download-link { color: #1677ff; font-size: 14px; }
.status-tag, .confidence-tag, .review-tag { padding: 3px 8px; border-radius: 999px; font-size: 12px; }
.status-tag.active { background: #eaf7ef; color: #17835b; }
.status-tag.archived { background: #f3f4f6; color: #4b5563; }
.confidence-high { background: #eaf7ef; color: #17835b; }
.confidence-medium { background: #fff7e8; color: #b7791f; }
.confidence-low { background: #fff1f0; color: #c2410c; }
.confidence-non_business { background: #f3f4f6; color: #4b5563; }
.review-pending { background: #eef5ff; color: #2563eb; }
.review-confirmed { background: #eaf7ef; color: #17835b; }
.review-needs_review { background: #fff7e8; color: #b7791f; }
.review-rejected { background: #fff1f0; color: #c2410c; }
.empty-card { padding: 40px 24px; text-align: center; background: #fff; border: 1px solid #edf1f7; border-radius: 12px; }
.empty-title { display: block; font-size: 17px; font-weight: 700; color: #1e293b; }
.empty-description, .empty-inline { display: block; margin-top: 8px; color: #7b8798; font-size: 14px; }
.secondary-btn { min-width: 92px; height: 40px; padding: 0 14px; display: flex; align-items: center; justify-content: center; background: #fff; border: 1px solid #dbe4f0; border-radius: 10px; color: #334155; }
.modal-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; justify-content: center; align-items: center; z-index: 50; }
.modal-panel { width: min(1100px, calc(100vw - 40px)); max-height: calc(100vh - 60px); background: #fff; border-radius: 14px; overflow: hidden; }
.modal-header { padding: 18px 22px; display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #edf1f7; }
.modal-title { display: block; font-size: 20px; font-weight: 700; color: #172541; }
.modal-description { display: block; margin-top: 6px; color: #6b7a90; font-size: 13px; line-height: 1.6; }
.modal-close { font-size: 24px; color: #64748b; }
.modal-body { max-height: calc(100vh - 150px); padding: 20px 22px 24px; box-sizing: border-box; }
.detail-section { margin-bottom: 20px; }
.section-title { display: block; margin-bottom: 12px; font-size: 16px; font-weight: 700; color: #172541; }
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; }
.detail-grid view { min-width: 0; }
.full-row { grid-column: 1 / -1; }
.detail-label { display: block; margin-bottom: 4px; color: #7b8798; font-size: 12px; }
.image-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
.image-card, .report-card { padding: 12px; border: 1px solid #edf1f7; border-radius: 10px; background: #fff; }
.image-thumb { width: 100%; height: 110px; border-radius: 8px; background: #f8fafc; }
.image-name { display: block; margin-top: 8px; color: #334155; font-size: 13px; }
.report-list { display: flex; flex-direction: column; gap: 12px; }
@media screen and (max-width: 900px) {
  .page-heading { display: block; }
  .page-action-row { margin-top: 12px; }
  .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .toolbar-card { grid-template-columns: 1fr 1fr; }
  .task-card { flex-direction: column; }
  .modal-panel { width: calc(100vw - 24px); max-height: calc(100vh - 24px); border-radius: 16px; }
  .detail-grid { grid-template-columns: 1fr; }
}
</style>

