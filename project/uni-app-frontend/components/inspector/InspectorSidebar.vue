<template>
  <view class="inspector-sidebar" :class="{ open: mobileOpen, collapsed }">
    <view class="brand-row">
      <view class="brand-mark">智</view>
      <view class="brand-copy">
        <text class="brand-title">安全智检</text>
        <text class="brand-subtitle">检查员工作台</text>
      </view>
      <button class="icon-button collapse-button" :title="collapsed ? '展开侧边栏' : '收起侧边栏'" @click="$emit('toggle-collapse')">{{ collapsed ? '›' : '‹' }}</button>
      <button class="icon-button mobile-close" title="关闭侧边栏" @click="$emit('close')">×</button>
    </view>

    <view class="sidebar-tools">
      <text class="navigation-label">负责企业</text>
      <view class="search-box">
        <input
          :value="keyword"
          class="search-input"
          placeholder="搜索负责企业"
          @input="$emit('update:keyword', $event.detail.value)"
          @confirm="$emit('search')"
        />
        <button class="icon-button" title="搜索企业" :disabled="loading" @click="$emit('search')">⌕</button>
      </view>
      <button class="icon-button refresh-button" title="刷新企业与任务" :disabled="loading" @click="$emit('refresh')">↻</button>
    </view>

    <button
      v-if="currentEnterpriseId"
      class="sidebar-create-button"
      @click="$emit('create-task')"
    ><text>＋</text><text>新建检查任务</text></button>

    <scroll-view scroll-y class="enterprise-scroll">
      <view v-if="loading && !enterprises.length" class="empty-state">正在加载负责企业...</view>
      <view v-else-if="!enterprises.length" class="empty-state">暂无负责企业，请联系管理员分配</view>

      <view v-for="enterprise in enterprises" :key="enterprise.id" class="enterprise-group">
        <view
          class="enterprise-row"
          :class="{ active: Number(currentEnterpriseId) === Number(enterprise.id) }"
          @click="$emit('select-enterprise', enterprise)"
        >
          <view class="enterprise-avatar">{{ enterpriseInitial(enterprise.name) }}</view>
          <view class="enterprise-copy">
            <text class="enterprise-name">{{ enterprise.name }}</text>
            <text class="enterprise-meta">{{ enterprise.industry || '行业未填写' }}</text>
          </view>
          <text class="chevron">{{ Number(currentEnterpriseId) === Number(enterprise.id) ? '⌄' : '›' }}</text>
        </view>

        <view v-if="Number(currentEnterpriseId) === Number(enterprise.id)" class="task-group">
          <view class="task-toolbar">
            <text class="task-section-title">检查任务</text>
            <view class="task-toolbar-actions">
              <button
                class="task-text-button"
                :title="showArchived ? '隐藏归档任务' : '显示归档任务'"
                @click.stop="$emit('toggle-archived')"
              >{{ showArchived ? '隐藏归档' : '查看归档' }}</button>
            </view>
          </view>

          <view v-if="!tasks.length" class="task-empty">
            <text>该企业暂无{{ showArchived ? '' : '进行中' }}任务</text>
            <text class="task-empty-action" @click="$emit('create-task')">创建第一次检查</text>
          </view>

          <view
            v-for="task in tasks"
            :key="task.id"
            class="task-row"
            :class="{
              active: currentTask && Number(currentTask.id) === Number(task.id),
              archived: task.status === 'archived',
            }"
            @click="$emit('select-task', task)"
          >
            <view class="task-state-dot"></view>
            <view class="task-copy">
              <text class="task-title">{{ task.task_no || '未编号任务' }}</text>
              <view class="task-meta-line">
                <text>{{ formatDate(task.inspection_date) }}</text>
                <text>{{ task.image_count || 0 }} 图</text>
                <text>{{ task.report_count || 0 }} 报告</text>
                <text v-if="task.status === 'archived'" class="archived-label">已归档</text>
              </view>
            </view>
            <button
              class="task-text-button task-more"
              :title="task.status === 'archived' ? '恢复任务' : '归档任务'"
              @click.stop="$emit('archive-task', task)"
            >{{ task.status === 'archived' ? '恢复' : '归档' }}</button>
          </view>
        </view>
      </view>
    </scroll-view>

  </view>
</template>

<script setup>
defineProps({
  enterprises: { type: Array, default: () => [] },
  tasks: { type: Array, default: () => [] },
  currentEnterpriseId: { type: [Number, String], default: null },
  currentTask: { type: Object, default: null },
  showArchived: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  keyword: { type: String, default: '' },
  user: { type: Object, default: () => ({}) },
  userInitial: { type: String, default: 'U' },
  collapsed: { type: Boolean, default: false },
  mobileOpen: { type: Boolean, default: false },
})

defineEmits([
  'update:keyword', 'search', 'refresh', 'select-enterprise', 'create-task',
  'toggle-archived', 'select-task', 'archive-task', 'toggle-collapse', 'logout', 'close',
])

/** 企业简称用于稳定头像，不依赖外部图片资源。 */
const enterpriseInitial = (name) => String(name || '企').trim().slice(0, 1)

/** 任务日期只展示 YYYY-MM-DD，避免 ISO 时间挤压侧边栏。 */
const formatDate = (value) => String(value || '日期未填写').slice(0, 10)
</script>

<style scoped>
.inspector-sidebar { width: 292px; height: 100vh; flex: 0 0 292px; display: flex; flex-direction: column; box-sizing: border-box; background: #f5f6f8; border-right: 1px solid #dfe3e8; color: #20252c; }
.brand-row { height: 68px; display: flex; align-items: center; gap: 10px; padding: 0 16px; border-bottom: 1px solid #e5e8ec; box-sizing: border-box; }
.brand-mark { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; color: #fff; background: #20252c; border-radius: 7px; font-size: 12px; font-weight: 700; }
.brand-copy, .enterprise-copy, .task-copy, .account-copy, .footer-copy { min-width: 0; display: flex; flex-direction: column; }
.brand-title { font-size: 15px; font-weight: 700; }
.brand-subtitle { margin-top: 2px; color: #7a8491; font-size: 11px; }
.mobile-close { display: none; margin-left: auto; }
.sidebar-tools { display: flex; gap: 8px; padding: 12px; }
.search-box { min-width: 0; flex: 1; height: 36px; display: flex; align-items: center; background: #fff; border: 1px solid #dfe3e8; border-radius: 6px; }
.search-input { min-width: 0; flex: 1; height: 34px; padding: 0 10px; font-size: 12px; }
.icon-button { width: 32px; height: 32px; min-width: 32px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 6px; background: transparent; color: #5d6672; font-size: 17px; line-height: 32px; }
.icon-button::after, .image-library-button::after { border: 0; }
.icon-button:hover { background: #e9ecf0; color: #20252c; }
.icon-button[disabled] { opacity: .45; }
.refresh-button { height: 36px; background: #fff; border: 1px solid #dfe3e8; }
.enterprise-scroll { min-height: 0; flex: 1; }
.empty-state { margin: 12px; padding: 20px 12px; color: #7a8491; background: #fff; border: 1px dashed #cfd5dc; border-radius: 6px; text-align: center; font-size: 12px; line-height: 1.7; }
.enterprise-group { margin: 0 8px 5px; }
.enterprise-row { min-height: 54px; display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 6px; box-sizing: border-box; cursor: pointer; }
.enterprise-row:hover { background: #eceff2; }
.enterprise-row.active { background: #fff; box-shadow: inset 0 0 0 1px #d8dde3; }
.enterprise-avatar { width: 30px; height: 30px; flex: 0 0 30px; display: flex; align-items: center; justify-content: center; border-radius: 6px; background: #e2e7eb; color: #3f4a56; font-size: 12px; font-weight: 700; }
.enterprise-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13px; font-weight: 600; }
.enterprise-meta { margin-top: 3px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #828c98; font-size: 10px; }
.chevron { margin-left: auto; color: #8b95a1; }
.task-group { margin: 2px 0 8px 25px; padding-left: 9px; border-left: 1px solid #d7dce2; }
.task-toolbar { height: 34px; display: flex; align-items: center; justify-content: space-between; padding: 0 4px 0 8px; }
.task-section-title { color: #727d89; font-size: 10px; font-weight: 600; }
.task-toolbar-actions { display: flex; }
.task-toolbar-actions .icon-button { width: 27px; min-width: 27px; height: 27px; font-size: 14px; line-height: 27px; }
.task-empty { padding: 12px 8px; display: flex; flex-direction: column; gap: 5px; color: #87919d; font-size: 11px; }
.task-empty-action { color: #45474d; cursor: pointer; }
.task-row { min-height: 66px; display: flex; align-items: flex-start; gap: 8px; margin-bottom: 3px; padding: 9px 5px 8px 8px; border-radius: 6px; cursor: pointer; box-sizing: border-box; }
.task-row:hover { background: #eceff2; }
.task-row.active { background: #e5e5e7; box-shadow: inset 2px 0 #505259; }
.task-row.archived { opacity: .7; }
.task-state-dot { width: 6px; height: 6px; flex: 0 0 6px; margin-top: 5px; border-radius: 50%; background: #70727a; }
.task-row.archived .task-state-dot { background: #9ba3ad; }
.task-title { font-size: 11px; font-weight: 600; }
.task-date { margin-top: 3px; color: #7d8793; font-size: 10px; }
.task-stats { margin-top: 5px; display: flex; flex-wrap: wrap; gap: 5px 8px; color: #8a949f; font-size: 9px; }
.archived-label { color: #7a6464; }
.task-more { margin-left: auto; margin-top: 1px; opacity: .55; }
.task-row:hover .task-more, .task-row.active .task-more { opacity: 1; }
.sidebar-footer { padding: 10px 12px 12px; border-top: 1px solid #e0e4e8; }
.image-library-button { width: 100%; min-height: 42px; display: flex; align-items: center; gap: 9px; margin-bottom: 9px; padding: 7px 9px; border: 1px solid #d9dee4; border-radius: 6px; background: #fff; color: #28313a; text-align: left; }
.image-library-button[disabled] { color: #939ca6; background: #f0f2f4; }
.image-library-icon { font-size: 18px; }
.footer-copy { flex: 1; font-size: 11px; }
.footer-hint { margin-top: 2px; color: #8b95a1; font-size: 9px; }
.account-row { display: flex; align-items: center; gap: 9px; padding: 6px 4px; }
.account-avatar { width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 6px; background: #252b32; color: #fff; font-size: 12px; }
.account-copy { flex: 1; }
.account-name { font-size: 12px; font-weight: 600; }
.account-role { margin-top: 2px; color: #87919d; font-size: 10px; }

@media (max-width: 820px) {
  .inspector-sidebar { position: fixed; inset: 0 auto 0 0; z-index: 4200; width: min(88vw, 310px); transform: translateX(-105%); box-shadow: 12px 0 32px rgba(25, 31, 38, .18); transition: transform .2s ease; }
  .inspector-sidebar.open { transform: translateX(0); }
  .mobile-close { display: flex; }
}

/* 高对比企业任务导航，与分析区保持统一视觉语言。 */
.inspector-sidebar { background: #fff; border-right: 2px solid #191a23; color: #191a23; }
.brand-row { border-bottom: 1.5px solid #191a23; }
.brand-mark { border: 1px solid #191a23; background: #d9dade; color: #191a23; font-weight: 800; }
.brand-subtitle, .enterprise-meta, .task-date, .task-stats, .account-role, .footer-hint { color: #696c74; }
.search-box, .refresh-button { border: 1.5px solid #191a23; background: #fff; }
.icon-button { color: #191a23; }
.icon-button:hover { background: #d9dade; color: #191a23; }
.empty-state { border-color: #191a23; background: #ededee; color: #555861; }
.enterprise-row:hover { background: #e2e3e5; }
.enterprise-row.active { background: #d9dade; box-shadow: inset 0 0 0 1.5px #191a23; }
.enterprise-avatar { border: 1px solid #191a23; background: #f3f3f3; color: #191a23; }
.task-group { border-left-color: #191a23; }
.task-row:hover { background: #e2e3e5; }
.task-row.active { background: #191a23; color: #fff; box-shadow: none; }
.task-row.active .task-date, .task-row.active .task-stats, .task-row.active .archived-label { color: #d7d7da; }
.task-row.active .task-state-dot { background: #d9dade; }
.task-empty-action { color: #191a23; font-weight: 700; text-decoration: underline; }
.sidebar-footer { border-top: 1.5px solid #191a23; }
.image-library-button { border: 1.5px solid #191a23; background: #d9dade; color: #191a23; font-weight: 650; }
.image-library-button[disabled] { border-color: #b7b7ba; background: #ededee; }
.account-avatar { border: 1px solid #191a23; background: #191a23; }

/* Horizon 风格侧栏：可折叠、灰度分区和清晰文字动作。 */
.inspector-sidebar { width: 278px; flex-basis: 278px; border-right: 1px solid #c7c8cc; background: #f0f1f2; color: #292a2f; transition: width .2s ease, flex-basis .2s ease; }
.brand-row { border-bottom-color: #d1d2d5; background: #f7f7f8; }
.brand-mark { border-color: #3a3b41; background: #303137; color: #fff; }
.collapse-button { display: flex; margin-left: auto; border: 1px solid #c2c4c8; background: #e7e8ea; }
.mobile-close { display: none; margin-left: 4px; }
.search-box, .refresh-button { border-color: #c5c7cb; background: #fff; }
.icon-button:hover, .refresh-button:hover { background: #dcdde0; }
.enterprise-row:hover { background: #e2e3e5; }
.enterprise-row.active { background: #d8d9dc; box-shadow: inset 0 0 0 1px #b8bac0; }
.enterprise-avatar { border-color: #b9bbc0; background: #e4e5e7; }
.task-group { border-left-color: #bfc1c5; }
.task-row:hover { background: #e1e2e4; }
.task-row.active { background: #303137; color: #fff; }
.task-row.active .task-state-dot { background: #d9dade; }
.task-text-button { min-width: 38px; height: 24px; margin: 0; padding: 0 6px; border: 1px solid #c3c5c9; border-radius: 5px; background: #ececee; color: #55575e; font-size: 9px; line-height: 22px; }
.task-text-button::after { border: 0; }
.task-more { margin-left: auto; opacity: .72; }
.task-row.active .task-more { border-color: #6c6e75; background: #44454b; color: #fff; }
.sidebar-footer { border-top-color: #cacbd0; background: #f7f7f8; }
.account-avatar { border-color: #303137; background: #303137; }
.inspector-sidebar.collapsed { width: 68px; flex-basis: 68px; }
.inspector-sidebar.collapsed .brand-row { padding: 0 10px; justify-content: center; }
.inspector-sidebar.collapsed .brand-mark { width: 34px; flex: 0 0 34px; }
.inspector-sidebar.collapsed .brand-copy,
.inspector-sidebar.collapsed .sidebar-tools,
.inspector-sidebar.collapsed .enterprise-copy,
.inspector-sidebar.collapsed .chevron,
.inspector-sidebar.collapsed .task-group,
.inspector-sidebar.collapsed .account-copy { display: none; }
.inspector-sidebar.collapsed .collapse-button { position: absolute; top: 74px; left: 18px; margin: 0; }
.inspector-sidebar.collapsed .enterprise-scroll { padding-top: 48px; }
.inspector-sidebar.collapsed .enterprise-group { margin: 0 8px 8px; }
.inspector-sidebar.collapsed .enterprise-row { min-height: 44px; justify-content: center; padding: 5px; }
.inspector-sidebar.collapsed .enterprise-avatar { width: 32px; height: 32px; flex-basis: 32px; }
.inspector-sidebar.collapsed .sidebar-footer { padding: 10px 8px; }
.inspector-sidebar.collapsed .account-row { justify-content: center; padding: 4px 0; }
.inspector-sidebar.collapsed .account-row > .icon-button { display: none; }

@media (max-width: 820px) {
  .inspector-sidebar, .inspector-sidebar.collapsed { width: min(88vw, 310px); flex-basis: auto; }
  .collapse-button { display: none; }
  .mobile-close { display: flex; }
  .inspector-sidebar.collapsed .brand-copy,
  .inspector-sidebar.collapsed .sidebar-tools,
  .inspector-sidebar.collapsed .enterprise-copy,
  .inspector-sidebar.collapsed .chevron,
  .inspector-sidebar.collapsed .account-copy { display: flex; }
  .inspector-sidebar.collapsed .task-group { display: block; }
  .inspector-sidebar.collapsed .enterprise-scroll { padding-top: 0; }
}

/* Horizon AI 侧栏配色：白底、浅灰分区、紫色当前态和青绿状态点。 */
.inspector-sidebar { border-right-color: #e1e3ec; background: #f8f9fc; color: #292a33; }
.brand-row { border-bottom-color: #e7e8ef; background: #fff; }
.brand-mark { border-color: #6b5ce7; background: #6b5ce7; box-shadow: 0 5px 12px rgba(107, 92, 231, .2); }
.brand-subtitle, .enterprise-meta, .task-date, .task-stats, .account-role { color: #90929d; }
.collapse-button, .refresh-button { border-color: #e0e2ea; background: #f4f5f9; color: #62646f; }
.search-box { border-color: #e1e3eb; box-shadow: 0 3px 10px rgba(63, 59, 112, .04); }
.icon-button:hover, .refresh-button:hover { border-color: #d3ceff; background: #efedff; color: #5d4ed1; }
.empty-state { border-color: #dcd9f4; background: #f6f5ff; color: #70727d; }
.enterprise-row:hover { background: #f0f1f6; }
.enterprise-row.active { background: #efedff; box-shadow: inset 3px 0 #6b5ce7; }
.enterprise-avatar { border-color: #dfe1e9; background: #f0f1f5; color: #555762; }
.enterprise-row.active .enterprise-avatar { border-color: #d2cdff; background: #fff; color: #5d4ed1; }
.task-group { border-left-color: #dddfea; }
.task-row:hover { background: #f0f1f5; }
.task-row.active { background: #6557dc; color: #fff; box-shadow: 0 7px 16px rgba(101, 87, 220, .18); }
.task-row.active .task-state-dot { background: #63dfcf; }
.task-text-button { border-color: #dfe1e9; background: #f4f5f8; color: #70727d; }
.task-row.active .task-more { border-color: rgba(255,255,255,.35); background: rgba(255,255,255,.12); color: #fff; }
.sidebar-footer { border-top-color: #e4e5ec; background: #fff; }
.account-avatar { border-color: #6b5ce7; background: #6b5ce7; }
.inspector-sidebar.collapsed .collapse-button { border-color: #ddd9ff; background: #f0eeff; color: #5d4ed1; }

/* 侧栏节奏与反馈：更接近 AI 工作台的窄导航比例。 */
.inspector-sidebar { width: 260px; flex-basis: 260px; }
.enterprise-row, .task-row, .task-text-button, .collapse-button, .refresh-button { transition: background-color .16s ease, color .16s ease, box-shadow .16s ease, transform .16s ease; }
.enterprise-row:hover, .task-row:hover { transform: translateX(2px); }
.task-text-button:hover, .collapse-button:hover, .refresh-button:hover { transform: translateY(-1px); }
.task-row.active { animation: active-task-in .2s ease-out both; }

@keyframes active-task-in {
  from { opacity: .72; transform: translateX(-4px); }
  to { opacity: 1; transform: translateX(0); }
}

@media (max-width: 820px) {
  .inspector-sidebar { width: min(88vw, 310px); }
}

@media (prefers-reduced-motion: reduce) {
  .enterprise-row, .task-row, .task-text-button, .collapse-button, .refresh-button { transition: none; animation: none; }
}


/* 2026-07 紧凑企业任务导航：企业是一级入口，任务是可快速切换的对话行。 */
.inspector-sidebar { width: 244px; flex-basis: 244px; }
.brand-row { height: 60px; padding: 0 12px; }
.brand-mark { width: 32px; height: 32px; flex: 0 0 32px; }
.brand-title { font-size: 14px; }
.sidebar-tools { display: grid; grid-template-columns: minmax(0, 1fr) 32px; gap: 6px; padding: 11px 10px 8px; }
.navigation-label { grid-column: 1 / -1; padding: 0 2px 1px; color: #92949f; font-size: 9px; font-weight: 700; }
.search-box { height: 32px; }
.search-input { height: 30px; padding: 0 8px; font-size: 11px; }
.search-box .icon-button { width: 28px; min-width: 28px; height: 28px; font-size: 14px; }
.refresh-button { width: 32px; min-width: 32px; height: 32px; }
.enterprise-group { margin: 0 7px 3px; }
.enterprise-row { min-height: 46px; gap: 8px; padding: 6px 7px; }
.enterprise-avatar { width: 28px; height: 28px; flex-basis: 28px; }
.enterprise-name { font-size: 12px; }
.enterprise-meta { margin-top: 2px; font-size: 9px; }
.task-group { margin: 1px 0 7px 14px; padding-left: 0; border-left: 0; }
.task-toolbar { height: 30px; padding: 0 4px 0 7px; }
.task-toolbar-actions { align-items: center; gap: 3px; }
.task-section-title { font-size: 9px; }
.task-row { min-height: 50px; align-items: center; gap: 7px; margin-bottom: 2px; padding: 6px 5px 6px 8px; }
.task-row:hover, .enterprise-row:hover { transform: none; }
.task-state-dot { margin-top: 0; }
.task-copy { flex: 1; }
.task-title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; }
.task-meta-line { margin-top: 4px; display: flex; align-items: center; gap: 6px; color: #90929d; font-size: 8px; white-space: nowrap; }
.task-row.active .task-meta-line { color: #e3e1ff; }
.task-more { min-width: 30px; width: 30px; padding: 0 4px; opacity: 0; }
.task-row:hover .task-more, .task-row.active .task-more { opacity: 1; }
.sidebar-footer { padding: 8px 10px 9px; }
.account-row { padding: 4px 2px; }
.account-avatar { width: 30px; height: 30px; }
.inspector-sidebar.collapsed { width: 62px; flex-basis: 62px; }
.inspector-sidebar.collapsed .collapse-button { left: 15px; top: 66px; }

@media (max-width: 820px) {
  .inspector-sidebar, .inspector-sidebar.collapsed { width: min(86vw, 292px); }
  .task-more { opacity: .8; }
}



.sidebar-create-button { height: 36px; margin: 2px 10px 8px; padding: 0 11px; display: flex; align-items: center; justify-content: flex-start; gap: 7px; border: 1px solid #6b5ce7; border-radius: 7px; background: #6b5ce7; color: #fff; font-size: 11px; font-weight: 650; line-height: 34px; box-shadow: 0 5px 12px rgba(107, 92, 231, .16); }
.sidebar-create-button::after { border: 0; }
.sidebar-create-button:hover { background: #5d4ed1; transform: translateY(-1px); }
.inspector-sidebar.collapsed .sidebar-create-button { width: 38px; height: 38px; margin: 5px auto 8px; padding: 0; justify-content: center; }
.inspector-sidebar.collapsed .sidebar-create-button text:last-child { display: none; }

@media (max-width: 820px) {
  .inspector-sidebar.collapsed .sidebar-create-button { width: auto; height: 36px; margin: 2px 10px 8px; padding: 0 11px; justify-content: flex-start; }
  .inspector-sidebar.collapsed .sidebar-create-button text:last-child { display: inline; }
}



/* 侧栏与主工作台使用同一套柔和卡片语言。 */
.inspector-sidebar { background: linear-gradient(180deg, #fbfbfe 0%, #f5f6fb 100%); box-shadow: 8px 0 24px rgba(54, 54, 89, .05); }
.brand-row { border-bottom: 0; box-shadow: 0 4px 14px rgba(54, 54, 89, .04); }
.brand-mark { border-radius: 8px; background: linear-gradient(145deg, #7566ed, #5d4ed1); }
.search-box, .refresh-button, .sidebar-create-button, .enterprise-row, .task-row { border-radius: 8px; }
.search-box { box-shadow: 0 4px 12px rgba(54, 54, 89, .05); }
.enterprise-row.active { box-shadow: inset 3px 0 #6b5ce7, 0 5px 14px rgba(69, 63, 133, .07); }
.task-row.active { background: linear-gradient(135deg, #7566ed, #5b4dd1); box-shadow: 0 9px 20px rgba(101, 87, 220, .2); }
.sidebar-create-button { background: linear-gradient(135deg, #7566ed, #5b4dd1); box-shadow: 0 8px 18px rgba(101, 87, 220, .18); }
.enterprise-row, .task-row { transition: background-color .18s ease, color .18s ease, box-shadow .18s ease, transform .18s ease; }
.enterprise-row:hover, .task-row:hover { transform: translateY(-1px); }



/* 展开按钮与新建按钮分层占位，避免折叠后互相覆盖。 */
.brand-row { display: grid; grid-template-columns: 34px minmax(0, 1fr) 32px; align-items: center; gap: 9px; }
.collapse-button { position: static; margin: 0; justify-self: end; }
.inspector-sidebar.collapsed .brand-row { height: 106px; padding: 10px 0; display: flex; flex-direction: column; justify-content: flex-start; gap: 9px; }
.inspector-sidebar.collapsed .collapse-button { position: static; width: 34px; height: 34px; margin: 0; display: flex; }
.inspector-sidebar.collapsed .sidebar-create-button { margin-top: 7px; }

@media (max-width: 820px) {
  .inspector-sidebar.collapsed .brand-row { height: 60px; padding: 0 12px; display: flex; flex-direction: row; justify-content: flex-start; }
  .inspector-sidebar.collapsed .collapse-button { display: none; }
}

</style>
