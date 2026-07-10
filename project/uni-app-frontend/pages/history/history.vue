<template>
  <view class="container">
    <view class="card page-card">
      <view class="page-header">
        <view>
          <text class="section-title">历史分析记录</text>
          <text class="section-desc">查看自己名下的分析、复核与报告下载记录。</text>
        </view>
        <button class="mini-btn refresh-btn" @click="fetchHistory">刷新</button>
      </view>

      <view v-if="historyList.length === 0" class="no-data">暂无历史记录</view>
      <view v-else class="history-list">
        <view v-for="item in historyList" :key="item.id" class="history-item card">
          <view class="item-header">
            <view>
              <text class="item-title">{{ item.title || item.task_no || '排查分析记录' }}</text>
              <text class="item-time">{{ formatDate(item.created_at) }}</text>
            </view>
            <view class="item-tags">
              <text class="tag" :class="confidenceClass(item.confidence_level)">{{ confidenceText(item.confidence_level) }}</text>
              <text class="tag basis-tag">{{ basisTypeText(item.analysis_basis_type) }}</text>
              <text class="tag" :class="reviewClass(item.review_status)">{{ reviewText(item.review_status) }}</text>
            </view>
          </view>

          <view class="item-meta">
            <text>{{ item.enterprise_name || '未绑定企业' }}</text>
            <text>{{ item.task_no || '未绑定任务' }}</text>
            <text>{{ item.task_inspection_date || '日期未填' }}</text>
          </view>
          <text v-if="item.basis_notice" class="item-notice">{{ item.basis_notice }}</text>
          <text v-if="item.report_allowed === false" class="item-block">{{ item.report_block_reason || '当前结果不允许生成正式报告。' }}</text>
          <view class="item-result-preview">
            <text class="item-result">{{ summarizeResult(item.result) }}</text>
          </view>
          <view class="item-actions">
            <button v-if="item.wordPath || item.word_path" class="mini-btn dl-btn" @click="handleDownload(item.wordPath || item.word_path)">Word</button>
            <button v-if="item.pdfPath || item.pdf_path" class="mini-btn dl-btn" @click="handleDownload(item.pdfPath || item.pdf_path)">PDF</button>
            <button class="mini-btn view-btn" @click="handleViewDetail(item)">查看详情</button>
            <button class="mini-btn delete-btn" @click="handleDelete(item)">删除</button>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { apiUrl, clearLoginSession, downloadFile, getStoredUser, request, unwrapResponse } from '../../common/api-config'

const historyList = ref([])

onMounted(() => {
  const storedUser = getStoredUser()
  if (storedUser && storedUser.id) {
    fetchHistory()
  } else {
    clearLoginSession()
    uni.reLaunch({ url: '/pages/login/login' })
  }
})

const fetchHistory = () => {
  request({
    url: apiUrl('/api/history'),
    method: 'GET',
  }).then((response) => {
    const result = unwrapResponse(response)
    if (!result.ok) throw new Error(result.msg || '加载失败')
    historyList.value = Array.isArray(result.data) ? result.data : []
  }).catch((error) => {
    uni.showToast({ title: error?.message || '加载失败', icon: 'none' })
  })
}

const formatDate = (dateStr) => {
  if (!dateStr) return '时间未知'
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return String(dateStr)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

const summarizeResult = (value) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > 140 ? `${text.slice(0, 140)}...` : (text || '暂无分析结果')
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

const handleDownload = (url) => {
  if (!url) return
  // #ifdef H5
  window.open(url, '_blank')
  // #endif
  // #ifndef H5
  downloadFile({
    url,
    success: (res) => {
      if (res.statusCode === 200) {
        uni.openDocument({
          filePath: res.tempFilePath,
          fail: () => uni.showToast({ title: '打开文件失败', icon: 'none' })
        })
      }
    }
  })
  // #endif
}

const handleViewDetail = (item) => {
  uni.showModal({
    title: '分析结果详情',
    content: String(item.result || '暂无分析结果'),
    showCancel: false,
  })
}

const handleDelete = (item) => {
  if (!item?.id) return
  uni.showModal({
    title: '确认删除',
    content: '删除后将同时清除该条历史记录关联的正式报告文件，且无法恢复。',
    success: (res) => {
      if (!res.confirm) return
      request({
        url: apiUrl('/api/history/delete'),
        method: 'POST',
        data: { id: item.id },
      }).then((response) => {
        const result = unwrapResponse(response)
        if (!result.ok) throw new Error(result.msg || '删除失败')
        uni.showToast({ title: '已删除', icon: 'success' })
        fetchHistory()
      }).catch((error) => {
        uni.showToast({ title: error?.message || '删除失败', icon: 'none' })
      })
    }
  })
}
</script>

<style scoped>
.page-card { padding: 18px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
.section-title { display: block; font-size: 20px; font-weight: 700; color: #172541; }
.section-desc { display: block; margin-top: 6px; color: #6b7a90; font-size: 13px; }
.no-data { text-align: center; color: #94a3b8; padding: 40px 0; }
.history-list { display: flex; flex-direction: column; gap: 14px; }
.history-item { padding: 16px; margin-bottom: 0; border: 1px solid #e5edf7; border-left: 4px solid #0d6efd; border-radius: 12px; }
.item-header { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.item-title { display: block; font-size: 16px; font-weight: 700; color: #172541; }
.item-time { display: block; margin-top: 4px; font-size: 12px; color: #7b8798; }
.item-tags { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.tag { padding: 3px 8px; border-radius: 999px; font-size: 12px; }
.confidence-high { background: #eaf7ef; color: #17835b; }
.confidence-medium { background: #fff7e8; color: #b7791f; }
.confidence-low { background: #fff1f0; color: #c2410c; }
.confidence-non_business { background: #f3f4f6; color: #4b5563; }
.basis-tag { background: #eef5ff; color: #2563eb; }
.review-pending { background: #eef5ff; color: #2563eb; }
.review-confirmed { background: #eaf7ef; color: #17835b; }
.review-needs_review { background: #fff7e8; color: #b7791f; }
.review-rejected { background: #fff1f0; color: #c2410c; }
.item-meta { display: flex; flex-wrap: wrap; gap: 12px; color: #6b7a90; font-size: 12px; }
.item-notice { display: block; margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #fff8e6; color: #9a6700; font-size: 13px; line-height: 1.6; }
.item-block { display: block; margin-top: 10px; color: #b42318; font-size: 13px; }
.item-result-preview { background-color: #f8fafc; padding: 10px 12px; border-radius: 10px; margin-top: 12px; }
.item-result { font-size: 13px; color: #475569; line-height: 1.6; }
.item-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 14px; }
.refresh-btn, .dl-btn, .view-btn, .delete-btn { color: white; }
.refresh-btn, .view-btn { background-color: #0d6efd; }
.dl-btn { background-color: #16a34a; }
.delete-btn { background-color: #dc2626; }
@media screen and (max-width: 900px) {
  .page-header { display: block; }
  .page-header .refresh-btn { margin-top: 10px; }
  .item-header { display: block; }
  .item-tags { margin-top: 10px; justify-content: flex-start; }
  .item-actions { justify-content: flex-start; }
}
</style>
