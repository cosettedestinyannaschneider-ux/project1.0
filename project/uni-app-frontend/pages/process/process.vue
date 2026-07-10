<template>
  <view class="app-container">
    <!-- 侧边栏：PC端显示，移动端可切换 -->
    <view class="sidebar" :class="{ 'sidebar-active': showSidebar }">
      <view class="sidebar-brand">
        <view class="sidebar-logo">智检</view>
        <view class="sidebar-brand-copy">
          <text class="sidebar-title">智检系统</text>
          <text class="sidebar-subtitle">安全检查助手</text>
        </view>
      </view>
      <view v-if="user.role !== 'admin'" class="new-chat-btn" @click="refreshInspectorWorkspace">
        <text class="icon">+</text>
        <text>刷新企业任务</text>
      </view>
      <view v-else class="new-chat-btn" @click="startNewChat">
        <text class="icon">+</text>
        <text>开启新对话</text>
      </view>

      <scroll-view v-if="user.role !== 'admin'" scroll-y class="history-list workspace-tree">
        <view class="tree-search">
          <input v-model="clientEnterpriseKeyword" class="tree-search-input" placeholder="搜索已分配企业" @confirm="searchClientEnterprises" />
          <text class="tree-search-action" @click="searchClientEnterprises">搜索</text>
        </view>
        <view v-if="clientEnterpriseList.length === 0" class="tree-empty">暂无可检查企业，请联系管理员分配</view>
        <view v-for="enterprise in clientEnterpriseList" :key="enterprise.id" class="tree-enterprise">
          <view
            class="tree-enterprise-head"
            :class="{ active: Number(currentEnterpriseId) === Number(enterprise.id) }"
            @click="selectClientEnterprise(enterprise)"
          >
            <view class="tree-enterprise-copy">
              <text class="tree-enterprise-name">{{ enterprise.name }}</text>
              <text class="tree-enterprise-meta">{{ enterprise.industry || '行业未填' }}</text>
            </view>
          </view>
          <view v-if="Number(currentEnterpriseId) === Number(enterprise.id)" class="tree-task-area">
            <view class="tree-task-toolbar">
              <text class="tree-task-create" @click="startInspectionTask">+ 新建任务</text>
              <text class="tree-task-toggle" @click="showArchivedTasks = !showArchivedTasks">{{ showArchivedTasks ? '隐藏归档' : '显示归档' }}</text>
            </view>
            <view v-if="visibleInspectionTasks.length === 0" class="tree-task-empty">该企业暂无任务</view>
            <view
              v-for="task in visibleInspectionTasks"
              :key="task.id"
              class="tree-task-item"
              :class="{ active: currentInspectionTask && Number(currentInspectionTask.id) === Number(task.id), archived: task.status === 'archived' }"
              @click="selectInspectionTask(task)"
            >
              <view class="tree-task-copy">
                <text class="tree-task-title">{{ task.task_no || '未编号任务' }}</text>
                <text class="tree-task-meta">{{ task.inspection_date || '未填日期' }} · 图片 {{ task.image_count || 0 }} · 报告 {{ task.report_count || 0 }}</text>
              </view>
              <text class="tree-task-archive" @click.stop="toggleTaskArchive(task)">{{ task.status === 'archived' ? '恢复' : '归档' }}</text>
            </view>
          </view>
        </view>
      </scroll-view>

      <scroll-view v-else scroll-y class="history-list">
        <view
          v-for="session in sessionList"
          :key="session.session_id"
          class="history-item"
          :class="{ 'item-active': currentSessionId === session.session_id }"
          @click="loadSession(session.session_id)"
        >
          <text class="history-title">{{ session.title }}</text>
          <text class="delete-icon" @click.stop="deleteSession(session.session_id)">x</text>
        </view>
      </scroll-view>

      <view class="sidebar-footer">
        <view class="footer-btns">
          <view v-if="user.role !== 'admin'" class="footer-btn action-btn" :class="{ disabled: !canUseCurrentTask }" @click="openHazardImageModal">
            <text>{{ canUseCurrentTask ? '当前任务图片' : (currentInspectionTask ? '任务已归档' : '先选择任务') }}</text>
          </view>
        </view>
        <view class="user-info" @click="toggleUserMenu">
          <view class="avatar">{{ userInitial }}</view>
          <view class="user-copy">
            <text class="username">{{ user.username || '用户' }}</text>
            <text class="user-role">{{ user.role === 'admin' ? '管理员' : '检查员' }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 主内容区 -->
    <view class="main-content">
      <!-- 顶部状态栏 -->
      <view class="header">
        <view class="menu-toggle" @click="showSidebar = !showSidebar">菜单</view>
        <text class="header-title">{{ currentSessionTitle || '智检助手' }}</text>
        <view class="header-btns">
          <button class="mini-btn admin-btn" v-if="user.role === 'admin'" @click="goToAdmin">系统管理</button>
          <button class="mini-btn logout-btn" @click="handleLogout">退出</button>
        </view>
      </view>

      <view class="chat-flow-container">
        <scroll-view
          scroll-y
          class="chat-flow"
          :scroll-into-view="lastMessageId"
          scroll-with-animation
        >
          <view v-if="messages.length === 0" class="welcome-guide">
            <text class="welcome-title">您好，我是智检助手。请上传现场隐患图片或输入描述，我将为您进行安全检查分析。</text>
            <view class="guide-cards">
              <view class="guide-card" @click="prompt = '请根据最新的安全生产标准，结合已选隐患照片进行分析'">
                <text class="guide-card-title">智能隐患排查</text>
                <text class="guide-card-desc">分析照片和现场描述</text>
              </view>
              <view class="guide-card" @click="prompt = '请解释安全生产法中关于企业主体责任的相关规定'">
                <text class="guide-card-title">查阅安全规范</text>
                <text class="guide-card-desc">咨询法规条款与依据</text>
              </view>
            </view>
          </view>

          <view v-for="(msg, index) in messages" :key="index" :id="'msg-' + index" class="message-wrapper">
            <!-- 用户消息 -->
            <view v-if="msg.role === 'user'" class="message-user">
              <view class="message-bubble">
                <image v-if="msg.image" :src="msg.image" mode="aspectFit" class="message-image" @click="previewImage(msg.image)" />
                <view v-if="msg.images && msg.images.length" class="message-image-grid">
                  <image
                    v-for="img in msg.images"
                    :key="img.id || img.url"
                    :src="img.url"
                    mode="aspectFill"
                    class="message-thumb"
                    @click="previewImage(img.url)"
                  />
                </view>
                <text class="message-text">{{ msg.content }}</text>
              </view>
              <view class="user-avatar-mini">{{ userInitial }}</view>
            </view>
            <!-- AI 消息 -->
            <view v-else class="message-ai">
              <view class="ai-avatar">智</view>
              <view class="message-bubble" :class="{ 'report-bubble': parseStructuredData(msg.content) || msg.isEditing }">
                <view v-if="msg.loading" class="thinking-state">
                  <text class="thinking-dot"></text>
                  <view class="thinking-copy">
                    <text class="thinking-title">正在分析</text>
                    <text class="thinking-desc">识别图片并生成报告，请稍候...</text>
                  </view>
                </view>
                <!-- 9.6 结构化输出渲染与编辑 -->
                <view v-else-if="parseStructuredData(msg.content)" class="structured-result">
                  <view class="struct-header">
                    <text class="struct-title">分析结果</text>
                    <text class="struct-subtitle">{{ parseStructuredData(msg.content).mode === 'multi' ? '多图隐患分析' : '单项隐患分析' }}</text>
                  </view>
                  <view
                    v-if="parseStructuredData(msg.content).scene_status || parseStructuredData(msg.content).report_allowed === false"
                    class="assessment-panel"
                    :class="{ blocked: parseStructuredData(msg.content).report_allowed === false }"
                  >
                    <view class="assessment-top">
                      <text class="assessment-title">规则初判摘要</text>
                      <text class="assessment-status" :class="sceneStatusClass(parseStructuredData(msg.content).scene_status)">
                        {{ sceneStatusText(parseStructuredData(msg.content).scene_status) }}
                      </text>
                    </view>
                    <view class="assessment-tags">
                      <text class="assessment-tag" :class="confidenceClass(parseStructuredData(msg.content).confidence_level)">可信度：{{ confidenceText(parseStructuredData(msg.content).confidence_level) }}</text>
                      <text class="assessment-tag">依据：{{ basisTypeText(parseStructuredData(msg.content).analysis_basis_type) }}</text>
                      <text class="assessment-tag">等级：{{ parseStructuredData(msg.content).hazard_level || '需人工复核' }}</text>
                      <text class="assessment-tag">证据：{{ evidenceText(parseStructuredData(msg.content).evidence_sufficiency) }}</text>
                      <text class="assessment-tag">{{ parseStructuredData(msg.content).review_required ? '需人工确认' : '可进入报告' }}</text>
                    </view>
                    <text v-if="parseStructuredData(msg.content).scene_reason" class="assessment-reason">{{ parseStructuredData(msg.content).scene_reason }}</text>
                    <text v-if="parseStructuredData(msg.content).basis_notice" class="assessment-notice">{{ parseStructuredData(msg.content).basis_notice }}</text>
                    <text v-if="reportHintText(parseStructuredData(msg.content))" class="assessment-hint">{{ reportHintText(parseStructuredData(msg.content)) }}</text>
                    <text v-if="parseStructuredData(msg.content).report_allowed === false" class="assessment-block">{{ parseStructuredData(msg.content).report_block_reason || '当前结果不生成正式报告。' }}</text>
                    <view v-if="parseStructuredData(msg.content).visible_facts.length" class="fact-row">
                      <text v-for="(fact, factIndex) in parseStructuredData(msg.content).visible_facts.slice(0, 6)" :key="factIndex" class="fact-chip">{{ fact }}</text>
                    </view>
                    <view v-if="parseStructuredData(msg.content).matched_rules.length" class="rule-row">
                      <text v-for="rule in parseStructuredData(msg.content).matched_rules.slice(0, 4)" :key="rule.id || rule.name" class="rule-chip">{{ rule.name }}</text>
                    </view>
                  </view>
                  <view v-if="!msg.isEditing">
                     <view v-if="parseStructuredData(msg.content).mode === 'single'">
                       <view class="struct-grid">
                       <view class="struct-section">
                         <text class="struct-label">隐患描述：</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).hazard_description }}</text>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">排查依据：</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).basis }}</text>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">整改建议：</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).suggestion }}</text>
                       </view>
                       </view>
                     </view>
                     <view v-else class="struct-list">
                       <view v-for="(item, idx) in parseStructuredData(msg.content).items" :key="idx" class="struct-card">
                         <text class="struct-heading">隐患分析 {{ idx + 1 }}<text v-if="item.image_id"> · 图片 {{ item.image_id }}</text></text>
                         <view class="struct-section">
                           <text class="struct-label">隐患描述：</text>
                           <text class="struct-value">{{ item.hazard_description }}</text>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">排查依据：</text>
                           <text class="struct-value">{{ item.basis }}</text>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">整改建议：</text>
                           <text class="struct-value">{{ item.suggestion }}</text>
                         </view>
                       </view>
                     </view>
                    <view v-if="getDisplayKnowledgeRefs(msg).length || parseStructuredData(msg.content).reference_standards.length" class="reference-panel">
                      <view class="reference-header">
                        <text class="reference-title">引用依据</text>
                        <text class="reference-subtitle">{{ referenceSubtitle(msg, parseStructuredData(msg.content)) }}</text>
                      </view>
                      <view v-for="(ref, refIndex) in getDisplayKnowledgeRefs(msg)" :key="'knowledge-ref-' + refIndex" class="reference-item">
                        <text class="reference-name">{{ formatKnowledgeRefTitle(ref) }}</text>
                        <text class="reference-content">{{ ref.content || '条款内容为空' }}</text>
                        <text v-if="ref.match_keyword" class="reference-keyword">命中关键词：{{ ref.match_keyword }}</text>
                      </view>
                      <view v-if="!getDisplayKnowledgeRefs(msg).length">
                        <view v-for="(ref, refIndex) in parseStructuredData(msg.content).reference_standards" :key="'standard-ref-' + refIndex" class="reference-item weak">
                          <text class="reference-name">{{ formatReferenceStandardTitle(ref) }}</text>
                          <text class="reference-content">{{ ref.content || '需人工复核具体条款' }}</text>
                        </view>
                      </view>
                    </view>
                    <view class="struct-actions">
                      <button class="mini-btn edit-btn" @click="startEditResult(msg)">编辑修改</button>
                      <button v-if="canConfirmReport(msg)" class="mini-btn save-btn" :disabled="reviewingResult" @click="confirmReport(msg)">确认生成报告</button>
                      <button v-if="canRejectReport(msg)" class="mini-btn struct-cancel-btn" :disabled="reviewingResult" @click="rejectReport(msg)">退回复核</button>
                    </view>
                  </view>
                  <view v-else class="struct-edit-form">
                    <view v-if="msg.editData.mode === 'single'" class="struct-grid edit-grid">
                       <view class="struct-section">
                         <text class="struct-label">隐患描述：</text>
                         <textarea class="struct-textarea" v-model="msg.editData.hazard_description"></textarea>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">排查依据：</text>
                         <textarea class="struct-textarea" v-model="msg.editData.basis"></textarea>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">整改建议：</text>
                         <textarea class="struct-textarea" v-model="msg.editData.suggestion"></textarea>
                       </view>
                     </view>
                     <view v-else class="struct-list">
                       <view v-for="(item, idx) in msg.editData.items" :key="idx" class="struct-card">
                         <text class="struct-heading">隐患分析 {{ idx + 1 }}<text v-if="item.image_id"> · 图片 {{ item.image_id }}</text></text>
                         <view class="struct-section">
                           <text class="struct-label">隐患描述：</text>
                           <textarea class="struct-textarea" v-model="item.hazard_description"></textarea>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">排查依据：</text>
                           <textarea class="struct-textarea" v-model="item.basis"></textarea>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">整改建议：</text>
                           <textarea class="struct-textarea" v-model="item.suggestion"></textarea>
                         </view>
                       </view>
                     </view>
                    <view class="struct-actions">
                      <button class="mini-btn struct-cancel-btn" @click="cancelEditResult(msg)">取消</button>
                      <button class="mini-btn save-btn" :disabled="savingResult" @click="saveEditResult(msg)">保存</button>
                    </view>
                  </view>
                </view>
                <text v-else class="message-text" selectable>{{ msg.content }}</text>

                <view v-if="msg.wordPath || msg.pdfPath" class="file-links">
                  <text class="file-link" @click="handleDownload(msg.wordPath, 'word', msg)">Word 报告</text>
                  <text class="file-link" @click="handleDownload(msg.pdfPath, 'pdf', msg)">PDF 报告</text>
                </view>
              </view>
            </view>
          </view>
          <view id="bottom-anchor" style="height: 20px;"></view>
        </scroll-view>
      </view>

      <!-- 底部输入区 -->
      <view class="input-container">
        <view v-if="user.role !== 'admin'" class="inspection-task-panel" :class="{ ready: currentInspectionTask }">
          <view class="task-panel-main">
            <text class="task-panel-kicker">当前检查对象</text>
            <text class="task-panel-title">{{ currentEnterpriseName || '请先选择被检查客户企业' }}</text>
            <text class="task-panel-desc">{{ currentTaskSummary }}</text>
          </view>
          <view class="task-panel-actions compact">
            <text class="task-panel-hint">企业和任务请在左侧栏选择；图片、AI 分析和报告都会归档到当前任务。</text>
            <view class="task-panel-links">
              <text class="task-panel-link" @click="openEnterpriseModal">查看企业档案</text>
              <text class="task-panel-link" @click="openTaskRecordModal">查看任务记录</text>
            </view>
            <view class="trust-legend">
              <text class="trust-chip high">高可信：命中本地规则和已校验条文</text>
              <text class="trust-chip medium">中可信：命中本地条文参考</text>
              <text class="trust-chip low">低可信：仅 AI 参考，需人工复核</text>
            </view>
          </view>
        </view>
        <view class="input-wrapper" :class="{ disabled: !canUseCurrentTask }">
          <view v-if="selectedHazardImages.length" class="selected-preview">
            <scroll-view scroll-x class="selected-preview-scroll">
              <view class="selected-preview-row">
                <view v-for="img in selectedHazardImages" :key="img.id" class="selected-preview-item">
                  <image class="selected-preview-image" :src="fileUrl(img.file_path)" mode="aspectFill" @click="previewImage(fileUrl(img.file_path))" />
                  <view class="selected-preview-meta">
                    <text class="selected-preview-name">{{ img.original_name || ('图片 #' + img.id) }}</text>
                    <text class="selected-preview-sub">{{ formatFileSize(img.file_size) }}</text>
                  </view>
                  <text class="selected-preview-remove" @click="removeSelectedHazard(img.id)">×</text>
                </view>
              </view>
            </scroll-view>
          </view>
          <textarea
            class="chat-input"
            v-model="prompt"
            :placeholder="canUseCurrentTask ? '输入现场描述、整改要求或安全生产问题...' : (currentInspectionTask ? '任务已归档，恢复后才能继续对话' : '请先在左侧选择企业并创建检查任务')"
            :maxlength="1000"
            @confirm="handleSend"
            fixed
          />
          <view class="input-toolbar">
            <view class="toolbar-left">
              <view class="attachment-btn" :class="{ disabled: !canUseCurrentTask }" @click="handlePickImage">
                <text>{{ selectedHazardIds.length ? '图片已选' : '上传图片' }}</text>
              </view>
              <!-- 模型选择 -->
              <picker class="model-picker" :range="modelList" range-key="label" :value="selectedModelIndex" @change="onModelChange">
                <view class="model-selector">
                  <view class="model-copy">
                    <text class="model-name-text">{{ selectedModelName }}</text>
                    <text v-if="selectedModelCode" class="model-code-text">{{ selectedModelCode }}</text>
                  </view>
                  <text class="model-arrow">切换</text>
                </view>
              </picker>
              <view v-if="selectedHazardIds.length" class="selected-hazard-tip">
                <text>已选 {{ selectedHazardIds.length }} 张</text>
                <text class="clear-link" @click="clearSelectedHazards">清空</text>
              </view>
            </view>
            <button
              class="send-btn"
              :disabled="!loading && (!canSendMessage || (!prompt && selectedHazardIds.length === 0))"
              @click="loading ? stopCurrentRequest() : handleSend()"
            >
              {{ loading ? '停止' : '发送' }}
            </button>
          </view>
        </view>
      </view>
    </view>

    <!-- 企业信息弹窗：重构为专业表单风格 -->
    <view v-if="showEnterpriseModal && user.role !== 'admin'" class="form-modal-mask">
      <view class="form-modal-content">
        <!-- 弹窗头部：带返回按钮 -->
        <view class="form-header">
          <text class="modal-back-btn" @click="showEnterpriseModal = false">‹</text>
          <text class="header-title">客户企业档案</text>
        </view>

        <!-- 表单主体：滚动区域 -->
        <scroll-view scroll-y class="form-body">
          <view class="client-picker-section">
            <view class="form-section-title compact">
              <text>选择已保存企业</text>
              <text>检查员只能查看并选择管理员分配的客户企业，企业主档由管理员维护</text>
            </view>
            <view class="client-search-row">
              <input class="item-input client-search-input" v-model="clientEnterpriseKeyword" placeholder="输入企业名称、地区、联系人搜索" placeholder-class="placeholder" @confirm="searchClientEnterprises" />
              <button class="client-search-btn" :disabled="clientEnterpriseLoading" @click="searchClientEnterprises">{{ clientEnterpriseLoading ? '搜索中' : '搜索' }}</button>
            </view>
            <view v-if="clientEnterpriseList.length" class="client-result-list">
              <view
                v-for="item in clientEnterpriseList"
                :key="item.id"
                class="client-result-item"
                :class="{ active: Number(currentEnterpriseId) === Number(item.id) }"
                @click="selectClientEnterprise(item)"
              >
                <view class="client-result-copy">
                  <text class="client-result-name">{{ item.name }}</text>
                  <text class="client-result-meta">{{ item.region || '地区未填' }} · {{ item.industry || '行业未填' }}</text>
                </view>
                <text class="client-result-action">{{ Number(currentEnterpriseId) === Number(item.id) ? '已选' : '选择' }}</text>
              </view>
            </view>
            <text v-else class="client-empty-tip">未搜索到企业时，请联系管理员维护客户档案或分配检查权限。</text>
          </view>
          <view class="form-section">
            <view class="form-section-title">
              <text>基础档案</text>
              <text>以下信息只读展示，用于报告抬头、企业归属和后续统计</text>
            </view>
            <!-- 企业名称 -->
            <view class="form-item">
              <view class="item-label">
                <text class="required">*</text>
                <text>企业名称</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.name" disabled placeholder="未填写企业名称" placeholder-class="placeholder" />
            </view>

            <!-- 所在地区 (滑动选择) -->
            <view class="form-item">
              <view class="item-label">
                <text class="required">*</text>
                <text>所在地区</text>
              </view>
              <!-- #ifndef H5 -->
              <picker class="picker-container" disabled mode="region" @change="onRegionChange" :value="enterpriseForm.region?.split('-')">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.region }">
                  {{ enterpriseForm.region || '请选择省/市/区' }}
                  <text class="arrow">></text>
                </view>
              </picker>
              <!-- #endif -->
              <!-- #ifdef H5 -->
              <input class="item-input" v-model="enterpriseForm.region" disabled placeholder="未填写所属区域" placeholder-class="placeholder" />
              <!-- #endif -->
            </view>

            <!-- 详细地址 -->
            <view class="form-item">
              <view class="item-label">
                <text class="required">*</text>
                <text>详细地址</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.address" disabled placeholder="未填写详细地址" placeholder-class="placeholder" />
            </view>

            <!-- 项目名称 -->
            <view class="form-item border-none">
              <view class="item-label">
                <text>项目名称</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.project_name" disabled placeholder="未填写项目名称" placeholder-class="placeholder" />
            </view>
          </view>

          <view class="form-section">
            <view class="form-section-title">
              <text>企业属性</text>
              <text>用于风险统计和报告补充信息</text>
            </view>
            <view class="form-item">
              <view class="item-label">
                <text>所属行业</text>
              </view>
              <picker class="picker-container" disabled :range="industryOptions" @change="changeEnterpriseIndustry">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.industry }">{{ enterpriseForm.industry || '请选择所属行业' }}<text class="arrow">></text></view>
              </picker>
            </view>
            <view class="form-item">
              <view class="item-label">
                <text>企业类型</text>
              </view>
              <picker class="picker-container" disabled :range="enterpriseTypeOptions" @change="changeEnterpriseType">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.enterprise_type }">{{ enterpriseForm.enterprise_type || '请选择企业类型' }}<text class="arrow">></text></view>
              </picker>
            </view>
            <view class="form-item border-none">
              <view class="item-label">
                <text>企业规模</text>
              </view>
              <picker class="picker-container" disabled :range="scaleOptions" @change="changeEnterpriseScale">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.scale }">{{ enterpriseForm.scale || '请选择企业规模' }}<text class="arrow">></text></view>
              </picker>
            </view>
          </view>

          <view class="form-section">
            <view class="form-section-title">
              <text>联系与检查</text>
              <text>用于现场排查记录和报告签发信息</text>
            </view>
            <!-- 联系人 -->
            <view class="form-item">
              <view class="item-label">
                <text class="required">*</text>
                <text>联系人</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.contact" disabled placeholder="未填写联系人" placeholder-class="placeholder" />
            </view>

            <!-- 联系电话 -->
            <view class="form-item">
              <view class="item-label">
                <text class="required">*</text>
                <text>联系电话</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.phone" disabled placeholder="未填写联系电话" type="text" placeholder-class="placeholder" />
            </view>
            <view class="form-item border-none">
              <view class="item-label">
                <text>现场排查人员</text>
              </view>
              <input class="item-input" v-model="enterpriseForm.inspector_name" disabled placeholder="未填写现场排查人员" placeholder-class="placeholder" />
            </view>
          </view>

          <view class="form-section">
            <view class="form-section-title">
              <text>排查补充</text>
              <text>用于报告正文和后续复查记录</text>
            </view>
            <view class="form-item">
              <view class="item-label">
                <text>排查日期</text>
              </view>
              <picker class="picker-container" disabled mode="date" :value="enterpriseForm.inspection_date" @change="changeEnterpriseInspectionDate">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.inspection_date }">{{ enterpriseForm.inspection_date || '请选择排查日期' }}<text class="arrow">></text></view>
              </picker>
            </view>
            <view class="form-item form-item-vertical border-none">
              <view class="item-label">
                <text>生产工艺/现场概况</text>
              </view>
              <textarea
                class="item-textarea"
                disabled
                v-model="enterpriseForm.production_process"
                placeholder="可填写主要生产流程、施工阶段、重点区域等"
                placeholder-class="placeholder"
              />
            </view>
          </view>
        </scroll-view>

        <!-- 底部操作区：检查员只查看和选择企业，企业主档由管理员维护 -->
        <view class="form-footer">
          <button class="footer-action-btn secondary-btn" @click="showEnterpriseModal = false">关闭</button>
        </view>
      </view>
    </view>

    <!-- 隐患图片弹窗：上传/查看/删除 -->
    <view v-if="showHazardImageModal && user.role !== 'admin'" class="form-modal-mask">
      <view class="form-modal-content">
        <view class="form-header">
          <text class="modal-back-btn" @click="showHazardImageModal = false">‹</text>
          <text class="header-title">隐患图片上传</text>
        </view>

        <view class="hazard-toolbar">
          <view class="hazard-toolbar-main">
            <button class="footer-action-btn primary-btn" :disabled="hazardUploading || !canUseCurrentTask" @click="pickHazardImages">
              {{ hazardUploading ? '上传中...' : (canUseCurrentTask ? '选择图片上传' : (currentInspectionTask ? '任务已归档' : '请先创建检查任务')) }}
            </button>
            <button v-if="hazardFailedPaths.length" class="footer-action-btn primary-btn" :disabled="hazardUploading" @click="retryFailedUploads">
              重试失败({{ hazardFailedPaths.length }})
            </button>
            <button class="footer-action-btn secondary-btn" @click="fetchHazardImages">刷新列表</button>
          </view>
          <view v-if="selectedHazardIds.length" class="hazard-selected-info">
            <text>已选 {{ selectedHazardIds.length }} 张</text>
            <text class="hazard-clear" @click="clearSelectedHazards">清空</text>
          </view>
        </view>

        <scroll-view scroll-y class="hazard-body">
          <view v-if="hazardImageList.length === 0" class="empty-tip">暂无图片，请先上传</view>
          <view v-else class="hazard-grid">
            <view v-for="img in hazardImageList" :key="img.id" class="hazard-item">
              <view class="hazard-thumb-wrap">
                <image class="hazard-thumb" :src="fileUrl(img.file_path)" mode="aspectFill" @click="previewImage(fileUrl(img.file_path))" />
                <text class="hazard-status">{{ selectedHazardIds.includes(img.id) ? '已选' : '待选' }}</text>
              </view>
              <view
                class="hazard-select"
                :class="{ active: selectedHazardIds.includes(img.id) }"
                @click.stop="toggleHazardSelect(img)"
              >
                <text v-if="selectedHazardIds.includes(img.id)" class="hazard-select-icon">✓</text>
              </view>
              <view class="hazard-meta">
                <view class="hazard-copy">
                  <text class="hazard-name">{{ img.original_name || ('图片 #' + img.id) }}</text>
                  <text class="hazard-sub">{{ formatFileSize(img.file_size) }} · {{ formatDateTime(img.created_at) }}</text>
                </view>
                <view class="hazard-card-actions">
                  <button class="hazard-action" @click.stop="toggleHazardSelect(img)">{{ selectedHazardIds.includes(img.id) ? '取消' : '选择' }}</button>
                  <button class="hazard-del" @click.stop="deleteHazardImage(img)">删除</button>
                </view>
              </view>
            </view>
          </view>
        </scroll-view>
      </view>
    </view>

    <!-- 删除确认弹窗：H5 下避免 uni.showModal 被遮罩层盖住 -->


    <view v-if="showTaskRecordModal && user.role !== 'admin'" class="form-modal-mask">
      <view class="form-modal-content task-record-modal">
        <view class="form-header">
          <text class="modal-back-btn" @click="showTaskRecordModal = false">x</text>
          <text class="header-title">检查任务记录</text>
        </view>
        <view class="task-record-summary">
          <text>任务是一家客户企业下的一次排查归档。图片、AI 分析和报告都会绑定到任务，可随时回来继续补充。</text>
        </view>
        <scroll-view scroll-y class="task-record-body">
          <view v-if="inspectionTaskList.length === 0" class="empty-tip">暂无检查任务，请先选择客户企业并创建任务</view>
          <view
            v-for="task in inspectionTaskList"
            :key="task.id"
            class="task-record-item"
            :class="{ active: currentInspectionTask && Number(currentInspectionTask.id) === Number(task.id) }"
            @click="selectInspectionTask(task)"
          >
            <view class="task-record-copy">
              <text class="task-record-title">{{ task.enterprise_name || '未命名客户' }}</text>
              <text class="task-record-meta">{{ task.task_no }} - {{ task.inspection_date || '未填写日期' }} - {{ task.status === 'archived' ? '已归档' : '可继续' }}</text>
              <text class="task-record-meta">图片 {{ task.image_count || 0 }} 张 - 报告 {{ task.report_count || 0 }} 份 - 检查员 {{ task.inspector_name || '未知' }}</text>
            </view>
            <text class="task-record-action">{{ currentInspectionTask && Number(currentInspectionTask.id) === Number(task.id) ? '当前' : '继续' }}</text>
          </view>
        </scroll-view>
      </view>
    </view>

    <view v-if="showHazardDeleteConfirm" class="confirm-mask" @click="showHazardDeleteConfirm = false">
      <view class="confirm-card" @click.stop="">
        <text class="confirm-title">确认删除</text>
        <text class="confirm-content">删除后无法恢复，且可能影响关联分析/报告</text>
        <view class="confirm-actions">
          <button class="confirm-btn cancel" @click="showHazardDeleteConfirm = false">取消</button>
          <button class="confirm-btn danger" :disabled="hazardDeleting" @click="confirmDeleteHazardImage">删除</button>
        </view>
      </view>
    </view>

    <!-- 移动端侧边栏遮罩 -->
    <view v-if="showSidebar" class="sidebar-mask" @click="showSidebar = false"></view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { apiUrl, clearLoginSession, downloadFile, fileUrl, getAccessToken, getStoredUser, request, requestTask, uploadFile } from '../../common/api-config'

const user = ref({})
const prompt = ref('')
const imagePath = ref('')
const messages = ref([])
const loading = ref(false)
const currentSessionId = ref(null)
const currentSessionTitle = ref('新对话')
const sessionList = ref([])
const showSidebar = ref(false)
const lastMessageId = ref('')
const showEnterpriseModal = ref(false)
const createEmptyEnterpriseForm = () => ({
  name: '',
  region: '',
  address: '',
  contact: '',
  phone: '',
  project_name: '',
  industry: '',
  enterprise_type: '',
  scale: '',
  production_process: '',
  inspector_name: '',
  inspection_date: '',
})
const enterpriseForm = ref(createEmptyEnterpriseForm())
const clientEnterpriseKeyword = ref('')
const clientEnterpriseList = ref([])
const clientEnterpriseLoading = ref(false)
const industryOptions = ['建筑施工安全', '消防安全', '工贸行业安全', '危险化学品与化工安全', '特种设备安全', '职业健康与劳动安全', '应急与事故管理', '其他专项安全']
const enterpriseTypeOptions = ['有限责任公司', '股份有限公司', '个体工商户', '国有企业', '事业单位', '其他']
const scaleOptions = ['微型', '小型', '中型', '大型', '未填写']

/** 将日期输入统一为 YYYY-MM-DD，兼容后端 DATE 字段 */
const toDateOnly = (value) => {
  if (!value) return new Date().toISOString().slice(0, 10)
  const text = String(value).trim()
  const match = text.match(/^\d{4}-\d{2}-\d{2}/)
  if (match) return match[0]
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return new Date().toISOString().slice(0, 10)
}
const showHazardImageModal = ref(false)
const showTaskRecordModal = ref(false)
const hazardImageList = ref([])
const hazardUploading = ref(false)
const hazardFailedPaths = ref([])
const showHazardDeleteConfirm = ref(false)
const hazardDeleting = ref(false)
const pendingHazardDelete = ref(null)
const savingResult = ref(false)
const reviewingResult = ref(false)
const selectedHazardIds = ref([])
const currentEnterpriseId = ref(null)
const currentInspectionTask = ref(null)
const inspectionTaskList = ref([])
const showArchivedTasks = ref(false)
const taskCreating = ref(false)
const enterpriseSaving = ref(false)
const currentRequestTask = ref(null)
const modelList = ref([])
const selectedModelId = ref(null)
const selectedModelIndex = ref(0)
let pendingAssistantMessage = null
/** 当前任务上下文版本号，用于避免切换任务后旧请求把结果写入新任务界面 */
const taskContextVersion = ref(0)

/** 当前用户头像显示内容，避免用户侧消息没有身份标识 */
const userInitial = computed(() => String(user.value?.username || 'U').slice(0, 1).toUpperCase())

/** 当前模型配置名称，和模型 ID 分开展示，避免重复长文本挤压输入区 */
const selectedModel = computed(() => modelList.value[selectedModelIndex.value] || modelList.value[0] || { label: '默认模型', code: '' })
const selectedModelName = computed(() => selectedModel.value.label || '默认模型')
const selectedModelCode = computed(() => {
  const label = String(selectedModel.value.label || '').trim().toLowerCase()
  const code = String(selectedModel.value.code || '').trim()
  return code && code.toLowerCase() !== label ? code : ''
})

/** 当前输入区已选图片，直接展示缩略图，避免用户只能去图片记录里确认 */
/** 当前被检查客户企业名称 */
const currentEnterpriseName = computed(() => currentInspectionTask.value?.enterprise_name || enterpriseForm.value?.name || '')

/** 当前检查任务摘要，给检查员明确知道图片会归档到哪里 */
const currentTaskSummary = computed(() => {
  if (!currentEnterpriseId.value) return '步骤 1：在左侧选择管理员分配的客户企业。未完成前不能上传图片和发起分析。'
  if (!currentInspectionTask.value) return '步骤 2：创建该企业下的检查任务。任务是图片、分析和报告的归档容器。'
  const task = currentInspectionTask.value
  if (task.status === 'archived') return (task.task_no || '未编号任务') + ' - 已归档，只能查看历史记录，恢复后才能继续上传、对话和分析'
  return (task.task_no || '未编号任务') + ' - ' + (task.inspection_date || '未填写日期') + ' - 图片、分析和报告将归档到此任务'
})

/** 没有检查任务时禁止上传和分析，防止图片脱离客户企业归档 */
const canUseCurrentTask = computed(() => !!currentInspectionTask.value && currentInspectionTask.value.status !== 'archived')
const canSendMessage = computed(() => canUseCurrentTask.value)

/** 左侧栏展示当前企业下的任务，归档任务默认隐藏 */
const visibleInspectionTasks = computed(() => inspectionTaskList.value.filter((task) => showArchivedTasks.value || task.status !== 'archived'))

const selectedHazardImages = computed(() => {
  const recordMap = new Map(hazardImageList.value.map((img) => [Number(img.id), img]))
  return selectedHazardIds.value
    .map((id) => recordMap.get(Number(id)))
    .filter(Boolean)
})

/** 将图片记录转为聊天气泡中的轻量预览数据 */
const mapHazardImagesForMessage = (ids) => {
  const recordMap = new Map(hazardImageList.value.map((img) => [Number(img.id), img]))
  return ids
    .map((id) => recordMap.get(Number(id)))
    .filter(Boolean)
    .map((img) => ({
      id: Number(img.id),
      url: fileUrl(img.file_path),
      name: img.original_name || `图片 #${img.id}`,
    }))
}

/** 格式化图片文件大小，避免图片记录列表只显示文件名 */
const formatFileSize = (value) => {
  const size = Number(value || 0)
  if (!size) return '大小未知'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

/** 格式化上传时间，数据库为空时保持简洁占位 */
const formatDateTime = (value) => {
  if (!value) return '时间未知'
  const text = String(value).replace('T', ' ').replace(/\.\d+Z?$/, '')
  return text.length > 16 ? text.slice(0, 16) : text
}

/** 将后端返回的引用依据归一化，兼容下划线字段和 AI 返回字段 */
const normalizeKnowledgeRefs = (refs) => {
  if (!Array.isArray(refs)) return []
  return refs
    .map((ref) => ({
      source_title: ref.source_title || ref.name || ref.title || '',
      source_code: ref.source_code || ref.code || '',
      clause_no: ref.clause_no || ref.clause || '',
      content: ref.content || ref.text || '',
      match_keyword: ref.match_keyword || '',
    }))
    .filter((ref) => ref.source_title || ref.source_code || ref.clause_no || ref.content)
}

/** 格式化本地知识库引用标题 */
const formatKnowledgeRefTitle = (ref) => {
  const title = ref?.source_title ? `《${ref.source_title}》` : '未命名依据'
  const code = ref?.source_code ? `（${ref.source_code}）` : ''
  const clause = ref?.clause_no ? `${ref.clause_no}` : ''
  return `${title}${code}${clause}`
}

/** 格式化 AI JSON 中的 reference_standards 标题 */
const formatReferenceStandardTitle = (ref) => {
  const name = ref?.name ? `《${ref.name}》` : '待复核依据'
  const code = ref?.code ? `（${ref.code}）` : ''
  const clause = ref?.clause ? `${ref.clause}` : ''
  return `${name}${code}${clause}`
}

/** 获取当前消息可展示的引用依据，优先使用后端保存的本地知识库快照 */
const getDisplayKnowledgeRefs = (msg) => normalizeKnowledgeRefs(msg?.knowledgeRefs || msg?.knowledge_refs || [])

/** 判断后端/JSON 返回的报告允许字段是否明确禁止生成报告 */
const isReportAllowedFalse = (value) => value === false || value === 0 || value === '0'

/** 获取消息中的结构化报告状态，兼容顶层字段和 JSON 内容字段 */
const getReportState = (msg) => {
  const data = parseStructuredData(msg?.content) || {}
  return {
    allowed: data.report_allowed ?? msg?.reportAllowed ?? msg?.report_allowed,
    blockReason: data.report_block_reason || msg?.reportBlockReason || msg?.report_block_reason || '',
    reviewStatus: data.review_status || msg?.reviewStatus || msg?.review_status || '',
  }
}

/** 判断当前分析结果是否禁止生成正式报告 */
const isReportBlocked = (msg) => isReportAllowedFalse(getReportState(msg).allowed)

/** 将规则驱动初判字段附加到结构化展示数据 */
const attachAssessmentFields = (target, data) => ({
  ...target,
  scene_status: data.scene_status || '',
  scene_reason: data.scene_reason || '',
  visible_facts: Array.isArray(data.visible_facts) ? data.visible_facts : [],
  uncertain_points: Array.isArray(data.uncertain_points) ? data.uncertain_points : [],
  matched_rules: Array.isArray(data.matched_rules) ? data.matched_rules : [],
  legal_refs: Array.isArray(data.legal_refs) ? data.legal_refs : [],
  evidence_sufficiency: data.evidence_sufficiency || '',
  hazard_level: data.hazard_level || '',
  review_required: !!data.review_required,
  report_allowed: data.report_allowed,
  report_block_reason: data.report_block_reason || '',
  review_status: data.review_status || '',
  confidence_level: data.confidence_level || '',
  analysis_basis_type: data.analysis_basis_type || '',
  fallback_used: data.fallback_used === true || data.fallback_used === 1 || data.fallback_used === '1',
  basis_notice: data.basis_notice || '',
})

/** 场景状态展示文案 */
const sceneStatusText = (status) => {
  const map = {
    related: '业务场景',
    unrelated: '非业务图片',
    non_business: '非业务图片',
    irrelevant: '非业务图片',
    uncertain: '需复核场景',
  }
  return map[String(status || 'uncertain')] || '需复核场景'
}

/** 场景状态样式 */
/** 场景状态样式 */
const sceneStatusClass = (status) => `scene-${String(status || 'uncertain')}`

/** 可信度展示文案 */
const confidenceText = (level) => {
  const map = {
    high: '高可信',
    medium: '中可信',
    low: '低可信',
    non_business: '非业务图片',
  }
  return map[String(level || 'low')] || '待复核'
}

/** 可信度标签样式 */
const confidenceClass = (level) => `confidence-${String(level || 'low')}`

/** 依据来源展示文案 */
const basisTypeText = (type) => {
  const map = {
    local_rule: '本地规则+条文',
    local_clause: '本地法规参考',
    ai_fallback: 'AI 低可信参考',
    external_search: '外部搜索参考',
    non_business: '非业务图片',
  }
  return map[String(type || 'ai_fallback')] || '待人工复核'
}

const evidenceText = (status) => {
  const map = {
    sufficient: '充分',
    partial: '部分充分',
    insufficient: '不足',
    not_applicable: '不适用',
  }
  return map[String(status || 'insufficient')] || '不足'
}

// 尝试解析结构化数据 (9.6 智能隐患分析模块)
const parseStructuredData = (content) => {
  if (!content) return null
  try {
    let text = content.trim()
    if (text.startsWith('```json')) {
      text = text.substring(7)
    } else if (text.startsWith('```')) {
      text = text.substring(3)
    }
    if (text.endsWith('```')) {
      text = text.substring(0, text.length - 3)
    }
    const data = JSON.parse(text)
    // 兼容两种结构：
    // 1) 单条结构化：{ hazard_description, basis, suggestion }
    // 2) 多图结构化：{ items: [{ image_id, hazard_description, basis, suggestion }] }
    if (data && typeof data === 'object') {
      if (Array.isArray(data.items)) {
        return attachAssessmentFields({
          mode: 'multi',
          items: data.items,
          reference_standards: Array.isArray(data.reference_standards) ? data.reference_standards : [],
          comprehensive_opinion: data.comprehensive_opinion || null,
        }, data)
      }
      if (data.hazard_description) {
        return attachAssessmentFields({
          mode: 'single',
          hazard_description: data.hazard_description,
          basis: data.basis || '',
          suggestion: data.suggestion || '',
          reference_standards: Array.isArray(data.reference_standards) ? data.reference_standards : [],
          comprehensive_opinion: data.comprehensive_opinion || null,
        }, data)
      }
    }
  } catch (e) {
    // 解析失败则视为普通文本
  }
  return null
}

/** 保存编辑结果时保留规则初判字段，避免编辑正文后丢失依据追溯和报告拦截状态 */
const buildAssessmentFieldsForSave = (data = {}) => ({
  scene_status: data.scene_status || '',
  scene_reason: data.scene_reason || '',
  visible_facts: Array.isArray(data.visible_facts) ? data.visible_facts : [],
  uncertain_points: Array.isArray(data.uncertain_points) ? data.uncertain_points : [],
  matched_rules: Array.isArray(data.matched_rules) ? data.matched_rules : [],
  legal_refs: Array.isArray(data.legal_refs) ? data.legal_refs : [],
  evidence_sufficiency: data.evidence_sufficiency || '',
  hazard_level: data.hazard_level || '',
  review_required: !!data.review_required,
  report_allowed: data.report_allowed,
  report_block_reason: data.report_block_reason || '',
  review_status: data.review_status || '',
  confidence_level: data.confidence_level || '',
  analysis_basis_type: data.analysis_basis_type || '',
  fallback_used: data.fallback_used === true || data.fallback_used === 1 || data.fallback_used === '1',
  basis_notice: data.basis_notice || '',
})

/** 报告提示文案，帮助检查员理解不同可信度的边界 */
const reportHintText = (data = {}) => {
  const level = String(data.confidence_level || '')
  if (level === 'high') return '本次结果命中本地启用规则和已校验条文，可作为高可信初判，正式报告仍需人工确认。'
  if (level === 'medium') return '本次结果仅命中本地法规条文，未命中正式规则；允许生成报告，但必须人工复核。'
  if (level === 'low') return '本次结果未找到本地规则或条文依据，仅提供低可信 AI 参考；生成报告时会明确标记。'
  if (level === 'non_business') return '当前图片不属于安全生产检查场景，不生成安全隐患报告。'
  return ''
}

/** 引用依据区副标题 */
const referenceSubtitle = (msg, data = {}) => {
  if (getDisplayKnowledgeRefs(msg).length) {
    const type = String(data.analysis_basis_type || '')
    if (type === 'local_rule') return '来自本地启用规则关联的正式条文快照'
    if (type === 'local_clause') return '来自本地法规条文检索参考'
    return '来自本地知识库已保存条文快照'
  }
  if (String(data.analysis_basis_type || '') === 'ai_fallback') return '当前未命中本地依据，以下为 AI 返回的待复核参考'
  return '来自 AI 返回的待复核依据'
}
const canConfirmReport = (msg) => {
  if (!msg?.id || msg.wordPath || msg.pdfPath) return false
  if (isReportBlocked(msg)) return false
  return ['pending', 'needs_review', ''].includes(String(getReportState(msg).reviewStatus || ''))
}

const canRejectReport = (msg) => !!msg?.id && !isReportBlocked(msg) && !['needs_review', 'rejected'].includes(String(getReportState(msg).reviewStatus || ''))

const applyReviewResponse = (msg, data = {}) => {
  msg.reviewStatus = data.review_status || msg.reviewStatus
  msg.review_required = data.review_required
  msg.reviewRequired = data.review_required
  msg.reportAllowed = data.report_allowed ?? msg.reportAllowed
  msg.report_allowed = data.report_allowed ?? msg.report_allowed
  msg.reportBlockReason = data.report_block_reason || msg.reportBlockReason
  msg.report_block_reason = data.report_block_reason || msg.report_block_reason
  msg.wordPath = data.wordPath || null
  msg.pdfPath = data.pdfPath || null
  msg.confidence_level = data.confidence_level || msg.confidence_level
  msg.analysis_basis_type = data.analysis_basis_type || msg.analysis_basis_type
  msg.fallback_used = data.fallback_used ?? msg.fallback_used
  msg.basis_notice = data.basis_notice || msg.basis_notice
}

const confirmReport = (msg) => {
  if (!msg.id || reviewingResult.value) return
  const data = parseStructuredData(msg.content) || {}
  const level = String(data.confidence_level || msg.confidence_level || '')
  const modalTitle = level === 'low' ? '低可信报告确认' : (level === 'medium' ? '中可信报告确认' : '生成正式报告')
  const modalContent = level === 'low'
    ? '当前结果仅为低可信 AI 参考，未命中本地规则或条文依据。生成报告后会明确标记“低可信参考，需人工复核”。确认继续？'
    : (level === 'medium'
      ? '当前结果仅命中本地法规条文，未命中正式隐患规则。生成报告后会明确标记“本地法规参考，需人工复核”。确认继续？'
      : '确认基于当前分析结果生成正式报告？')
  uni.showModal({
    title: modalTitle,
    content: modalContent,
    success: (modalRes) => {
      if (!modalRes.confirm) return
      reviewingResult.value = true
      request({
        url: apiUrl('/api/history/review/confirm'),
        method: 'POST',
        data: { id: msg.id },
      }).then((res) => {
        if (res.data?.success) {
          applyReviewResponse(msg, res.data)
          uni.showToast({ title: '正式报告已生成', icon: 'success' })
        } else {
          uni.showToast({ title: res.data?.message || '确认失败', icon: 'none' })
        }
      }).catch(() => {
        uni.showToast({ title: '网络错误，请稍后重试', icon: 'none' })
      }).finally(() => {
        reviewingResult.value = false
      })
    },
  })
}

const rejectReport = (msg) => {
  if (!msg.id || reviewingResult.value) return
  reviewingResult.value = true
  request({
    url: apiUrl('/api/history/review/reject'),
    method: 'POST',
    data: { id: msg.id, comment: '前端人工退回复核' },
  }).then((res) => {
    if (res.data?.success) {
      applyReviewResponse(msg, res.data)
      uni.showToast({ title: '已退回复核', icon: 'success' })
    } else {
      uni.showToast({ title: res.data?.message || '退回失败', icon: 'none' })
    }
  }).catch(() => {
    uni.showToast({ title: '网络错误，请稍后重试', icon: 'none' })
  }).finally(() => {
    reviewingResult.value = false
  })
}
// 开始编辑结果
const startEditResult = (msg) => {
  const data = parseStructuredData(msg.content)
  if (data) {
    msg.isEditing = true
    msg.editData = JSON.parse(JSON.stringify(data))
  }
}

// 取消编辑结果
const cancelEditResult = (msg) => {
  msg.isEditing = false
  msg.editData = null
}

// 保存编辑结果
const saveEditResult = (msg) => {
  if (!msg.id) return uni.showToast({ title: '无法保存，缺少记录ID', icon: 'none' })
  savingResult.value = true
  const originalData = parseStructuredData(msg.content) || {}
  const assessmentFields = buildAssessmentFieldsForSave(originalData)
  const payload = msg.editData?.mode === 'multi'
    ? {
        items: msg.editData.items,
        reference_standards: originalData.reference_standards || [],
        comprehensive_opinion: originalData.comprehensive_opinion || null,
        ...assessmentFields,
      }
    : {
        hazard_description: msg.editData.hazard_description,
        basis: msg.editData.basis,
        suggestion: msg.editData.suggestion,
        reference_standards: originalData.reference_standards || [],
        comprehensive_opinion: originalData.comprehensive_opinion || null,
        ...assessmentFields,
      }
  const newContent = JSON.stringify(payload, null, 2)
  request({
    url: apiUrl('/api/history/update-result'),
    method: 'POST',
    data: {
      id: msg.id,
      result: newContent
    },
  }).then((res) => {
      if (res.data.success) {
        msg.content = newContent
        msg.isEditing = false
        msg.editData = null
        applyReviewResponse(msg, res.data)
        msg.wordPath = null
        msg.pdfPath = null
        uni.showToast({ title: '保存成功', icon: 'success' })
      } else {
        uni.showToast({ title: res.data.message || '保存失败', icon: 'none' })
      }
    }).catch(() => {
      uni.showToast({ title: '网络错误，请稍后重试', icon: 'none' })
    }).finally(() => {
      savingResult.value = false
    })
}

onMounted(() => {
  const storedUser = getStoredUser()
  if (storedUser && storedUser.id) {
    user.value = storedUser
    fetchModelList()
    if (storedUser.role === 'admin') {
      fetchSessions()
    } else {
      refreshInspectorWorkspace()
    }
  } else {
    clearLoginSession()
    uni.reLaunch({ url: '/pages/login/login' })
  }
})

/**
 * 打开隐患图片弹窗
 * 弹窗内支持上传、预览、删除与刷新列表
 */
const openHazardImageModal = () => {
  if (!canUseCurrentTask.value) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续上传图片' : '请先选择企业并创建检查任务', icon: 'none' })
    openEnterpriseModal()
    return
  }
  showHazardImageModal.value = true
  fetchHazardImages()
}

/**
 * 获取隐患图片列表
 * @returns {void}
 */
const fetchHazardImages = () => {
  if (!user.value?.id) return
  const query = currentInspectionTask.value?.id ? '?inspection_task_id=' + currentInspectionTask.value.id : ''
  return request({
    url: apiUrl('/api/hazard/images/list' + query),
    method: 'GET',
  }).then((res) => {
    if (res.data?.success) hazardImageList.value = res.data.data || []
  }).catch(() => {})
}

/**
 * 选择图片并上传（支持多选）
 * @returns {void}
 */
const pickHazardImages = () => {
  if (!canUseCurrentTask.value || !currentInspectionTask.value?.id) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续上传图片' : '请先选择企业并创建检查任务', icon: 'none' })
    showHazardImageModal.value = false
    openEnterpriseModal()
    return
  }
  if (hazardUploading.value) return
  uni.chooseImage({
    count: 9,
    success: async (res) => {
      const files = res.tempFilePaths || []
      if (!files.length) return
      hazardFailedPaths.value = []
      await uploadHazardImages(files)
    }
  })
}

/**
 * 逐个上传图片，提供明确的加载反馈与失败提示（9.5 性能/交互要求）
 * @param {string[]} filePaths
 * @returns {Promise<void>}
 */
const uploadHazardImages = async (filePaths) => {
  if (!canUseCurrentTask.value || !currentInspectionTask.value?.id) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续上传图片' : '请先选择企业并创建检查任务', icon: 'none' })
    openEnterpriseModal()
    return []
  }
  hazardUploading.value = true
  uni.showLoading({ title: '上传中...' })
  const uploadedIds = []
  const failedMessages = []

  try {
    for (const fp of filePaths) {
      const result = await new Promise((resolve) => {
        const task = uploadFile({
          url: apiUrl('/api/hazard/images/upload'),
          filePath: fp,
          name: 'files',
          formData: { inspection_task_id: currentInspectionTask.value?.id || '' },
          success: (res) => {
            let data
            try {
              data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
            } catch (e) {
              data = null
            }
            if (res.statusCode >= 200 && res.statusCode < 300 && data && data.success) {
              const created = Array.isArray(data.data) ? data.data : []
              created.forEach((item) => {
                if (item?.id) uploadedIds.push(Number(item.id))
              })
              resolve({ ok: true })
            } else {
              resolve({ ok: false, msg: data?.msg || data?.message || '上传失败' })
            }
          },
          fail: () => resolve({ ok: false, msg: '网络或文件上传失败' })
        })
      })
      if (!result.ok) {
        hazardFailedPaths.value.push(fp)
        if (result.msg) failedMessages.push(result.msg)
      }
    }
    await fetchHazardImages()
    if (hazardFailedPaths.value.length) {
      uni.showToast({ title: failedMessages[0] || `部分失败：${hazardFailedPaths.value.length} 张`, icon: 'none' })
    } else {
      uni.showToast({ title: '上传完成', icon: 'success' })
    }
  } finally {
    uni.hideLoading()
    hazardUploading.value = false
  }

  return uploadedIds
}

/**
 * 重试失败的上传任务
 * @returns {Promise<void>}
 */
const retryFailedUploads = async () => {
  const pending = hazardFailedPaths.value.slice()
  if (!pending.length) return
  hazardFailedPaths.value = []
  await uploadHazardImages(pending)
}

/**
 * 删除隐患图片（包含二次确认）
 * @param {{id:number, file_path:string}} img
 * @returns {void}
 */
const deleteHazardImage = (img) => {
  pendingHazardDelete.value = img
  showHazardDeleteConfirm.value = true
}

/**
 * 确认删除隐患图片
 * @returns {void}
 */
const confirmDeleteHazardImage = () => {
  const img = pendingHazardDelete.value
  if (!img?.id || hazardDeleting.value) return
  hazardDeleting.value = true

  request({
    url: apiUrl('/api/hazard/images/delete'),
    method: 'POST',
    data: { id: img.id },
  }).then((res) => {
      if (res.data?.success) {
        uni.showToast({ title: '已删除' })
        fetchHazardImages()
        showHazardDeleteConfirm.value = false
        pendingHazardDelete.value = null
      } else {
        uni.showToast({ title: res.data?.message || '删除失败', icon: 'none' })
      }
    }).catch(() => {
      uni.showToast({ title: '网络错误，请稍后重试', icon: 'none' })
    }).finally(() => {
      hazardDeleting.value = false
    })
}

/**
 * 处理省市区滑动选择
 * 将选择的数组拼接为 陕西省-西安市-雁塔区 格式存储
 */
const onRegionChange = (e) => {
  enterpriseForm.value.region = e.detail.value.join('-')
}

const changeEnterpriseIndustry = (event) => { enterpriseForm.value.industry = industryOptions[event.detail.value] || '' }
const changeEnterpriseType = (event) => { enterpriseForm.value.enterprise_type = enterpriseTypeOptions[event.detail.value] || '' }
const changeEnterpriseScale = (event) => {
  const value = scaleOptions[event.detail.value] || ''
  enterpriseForm.value.scale = value === '未填写' ? '' : value
}
const changeEnterpriseInspectionDate = (event) => { enterpriseForm.value.inspection_date = event.detail.value }
const isValidPhone = (value) => {
  const phone = String(value || '').trim()
  if (!phone) return true
  return /^1[3-9]\d{9}$/.test(phone) || /^0\d{2,3}-?\d{7,8}$/.test(phone)
}

/**
 * 获取企业基础信息
 * 检查员登录后自动调用，用于在侧边栏和报告生成中回显
 */
// 获取可用模型列表
const fetchModelList = () => {
  request({
    url: apiUrl('/api/models/list'),
    method: 'GET',
  }).then((res) => {
      const data = res.data?.data || res.data || []
      if (Array.isArray(data) && data.length) {
        modelList.value = data.map((m) => ({
          id: m.id,
          label: m.name || m.model_name || '未命名模型',
          code: m.model_name || '',
          isActive: !!m.is_active,
        }))
        const activeIndex = modelList.value.findIndex((item) => item.isActive)
        selectedModelIndex.value = activeIndex >= 0 ? activeIndex : 0
        selectedModelId.value = modelList.value[selectedModelIndex.value]?.id || null
      } else {
        modelList.value = [{ id: null, label: '环境默认模型', code: '服务端 .env 兜底' }]
        selectedModelIndex.value = 0
        selectedModelId.value = null
      }
    }).catch(() => {
      modelList.value = [{ id: null, label: '环境默认模型', code: '服务端 .env 兜底' }]
      selectedModelIndex.value = 0
      selectedModelId.value = null
    })
}

// 模型切换
const onModelChange = (e) => {
  selectedModelIndex.value = e.detail.value
  selectedModelId.value = modelList.value[e.detail.value]?.id || null
}

/** 当前用户所属企业 ID，用于隐患图片上传和 AI 分析时自动关联 */
/** 初始化客户企业信息：优先从最近任务恢复检查对象，旧接口仅作为兼容兜底 */
const resetTaskContext = () => {
  taskContextVersion.value += 1
  currentInspectionTask.value = null
  currentSessionId.value = null
  currentSessionTitle.value = '新检查任务'
  messages.value = []
  prompt.value = ''
  selectedHazardIds.value = []
  hazardImageList.value = []
  sessionList.value = []
  pendingAssistantMessage = null
}

const refreshInspectorWorkspace = async () => {
  await searchClientEnterprises()
  if (currentEnterpriseId.value) await fetchInspectionTasks()
}

const openEnterpriseModal = () => {
  showSidebar.value = true
  uni.showToast({ title: '请在左侧栏选择管理员分配的企业', icon: 'none' })
  searchClientEnterprises()
}

/** 搜索管理员分配给当前检查员的客户企业 */
const searchClientEnterprises = () => {
  if (clientEnterpriseLoading.value) return Promise.resolve()
  clientEnterpriseLoading.value = true
  return request({
    url: apiUrl('/api/client-enterprises/search'),
    method: 'POST',
    data: { keyword: clientEnterpriseKeyword.value || '', limit: 100 },
  }).then((res) => {
    if (res.data?.success) clientEnterpriseList.value = res.data.data || []
  }).catch(() => {
    uni.showToast({ title: '客户企业加载失败', icon: 'none' })
  }).finally(() => {
    clientEnterpriseLoading.value = false
  })
}

/** 选择企业会切换归档上下文，旧任务聊天和图片不能串到新企业 */
const selectClientEnterprise = async (item) => {
  if (!item?.id) return
  const changed = Number(currentEnterpriseId.value) !== Number(item.id)
  currentEnterpriseId.value = item.id
  enterpriseForm.value = {
    ...createEmptyEnterpriseForm(),
    ...item,
    inspection_date: toDateOnly(item.inspection_date || new Date().toISOString().slice(0, 10)),
  }
  if (changed) resetTaskContext()
  await fetchInspectionTasks()
}

const fetchEnterpriseInfo = () => Promise.resolve()

const resetEnterpriseDraft = () => {
  uni.showToast({ title: '检查员不能新建企业，请联系管理员维护企业档案', icon: 'none' })
}

const openTaskRecordModal = async () => {
  showSidebar.value = true
  await fetchInspectionTasks()
}

const selectInspectionTask = async (task) => {
  if (!task?.id) return
  const contextVersion = taskContextVersion.value + 1
  taskContextVersion.value = contextVersion
  currentInspectionTask.value = task
  currentEnterpriseId.value = task.enterprise_id
  enterpriseForm.value = {
    ...enterpriseForm.value,
    id: task.enterprise_id,
    name: task.enterprise_name || enterpriseForm.value.name,
    industry: task.enterprise_industry || enterpriseForm.value.industry,
    region: task.enterprise_region || enterpriseForm.value.region,
    address: task.enterprise_address || enterpriseForm.value.address,
    contact: task.enterprise_contact || enterpriseForm.value.contact,
    phone: task.enterprise_phone || enterpriseForm.value.phone,
    inspection_date: toDateOnly(task.inspection_date || enterpriseForm.value.inspection_date),
  }
  currentSessionId.value = null
  currentSessionTitle.value = task.task_no || '检查任务'
  messages.value = []
  prompt.value = ''
  selectedHazardIds.value = []
  sessionList.value = []
  await fetchHazardImages()
  if (contextVersion !== taskContextVersion.value) return
  await fetchSessions({ autoLoadLatest: true, contextVersion, inspectionTaskId: task.id })
  if (contextVersion !== taskContextVersion.value) return
  if (!messages.value.length) await loadTaskHistory(task.id, contextVersion)
  if (uni.getSystemInfoSync().windowWidth < 768) showSidebar.value = false
}

const loadTaskHistory = async (taskId, expectedVersion = taskContextVersion.value) => {
  if (!taskId) return
  try {
    const res = await request({
      url: apiUrl('/api/inspection-tasks/detail'),
      method: 'POST',
      data: { id: taskId },
    })
    if (!res.data?.success) return
    if (expectedVersion !== taskContextVersion.value || Number(currentInspectionTask.value?.id) !== Number(taskId)) return
    const detail = res.data.data || res.data
    const reports = (detail?.reports || []).filter((item) => Number(item.inspection_task_id) === Number(taskId))
    messages.value = reports.flatMap((item) => [
      { role: 'user', content: item.prompt || '现场隐患分析', image: item.image_path ? fileUrl(item.image_path) : null },
      {
        id: item.id,
        role: 'assistant',
        content: item.result,
        wordPath: item.wordPath || item.word_path,
        pdfPath: item.pdfPath || item.pdf_path,
        knowledgeRefs: normalizeKnowledgeRefs(item.knowledge_refs),
        reviewStatus: item.review_status,
        review_required: item.review_required,
        reportAllowed: item.report_allowed,
        reportBlockReason: item.report_block_reason,
        confidence_level: item.confidence_level,
        analysis_basis_type: item.analysis_basis_type,
        fallback_used: item.fallback_used,
        basis_notice: item.basis_notice,
        isEditing: false,
        editData: null,
      },
    ])
    scrollToBottom()
  } catch (error) {}
}

const fetchInspectionTasks = () => {
  const payload = { limit: 100, include_archived: showArchivedTasks.value }
  if (currentEnterpriseId.value) payload.enterprise_id = currentEnterpriseId.value
  return request({
    url: apiUrl('/api/inspection-tasks/list'),
    method: 'POST',
    data: payload,
  }).then((res) => {
    if (!res.data?.success) return
    inspectionTaskList.value = res.data.data || []
  }).catch(() => {})
}

const toggleTaskArchive = async (task) => {
  if (!task?.id) return
  const archived = task.status === 'archived'
  try {
    const res = await request({
      url: apiUrl(archived ? '/api/inspection-tasks/restore' : '/api/inspection-tasks/archive'),
      method: 'POST',
      data: { id: task.id },
    })
    if (res.data?.success) {
      uni.showToast({ title: archived ? '任务已恢复' : '任务已归档', icon: 'success' })
      if (currentInspectionTask.value && Number(currentInspectionTask.value.id) === Number(task.id)) {
        currentInspectionTask.value = { ...currentInspectionTask.value, status: archived ? 'active' : 'archived' }
      }
      await fetchInspectionTasks()
    } else {
      uni.showToast({ title: res.data?.message || res.data?.msg || '操作失败', icon: 'none' })
    }
  } catch (error) {
    uni.showToast({ title: '网络错误，请稍后重试', icon: 'none' })
  }
}

const saveEnterpriseInfo = () => {
  uni.showToast({ title: '检查员不能维护企业档案，请联系管理员处理', icon: 'none' })
}

/** 创建新的检查任务，新上传图片会自动归档到该任务 */
const startInspectionTask = async () => {
  if (!currentEnterpriseId.value) {
    uni.showToast({ title: '请先在左侧选择管理员分配的企业', icon: 'none' })
    showSidebar.value = true
    return
  }
  if (taskCreating.value) return
  taskCreating.value = true
  try {
    const res = await request({
      url: apiUrl('/api/inspection-tasks/start'),
      method: 'POST',
      data: {
        enterprise_id: currentEnterpriseId.value,
        inspection_date: toDateOnly(enterpriseForm.value.inspection_date),
        location: enterpriseForm.value.address || enterpriseForm.value.region || '',
        requirement: prompt.value || '现场安全检查',
        remark: enterpriseForm.value.project_name || '',
      },
    })
    if (res.data?.success) {
      const task = (res.data.data && typeof res.data.data === 'object') ? res.data.data : res.data
      currentInspectionTask.value = task
      currentSessionId.value = null
      currentSessionTitle.value = task.task_no || '检查任务'
      messages.value = []
      prompt.value = ''
      selectedHazardIds.value = []
      hazardImageList.value = []
      await fetchInspectionTasks()
      await fetchHazardImages()
      await fetchSessions()
      uni.showToast({ title: '检查任务已创建', icon: 'success' })
    } else {
      uni.showToast({ title: res.data?.msg || res.data?.message || '创建任务失败', icon: 'none' })
    }
  } finally {
    taskCreating.value = false
  }
}

const fetchSessions = (options = {}) => {
  const expectedVersion = options.contextVersion ?? taskContextVersion.value
  const expectedTaskId = options.inspectionTaskId || currentInspectionTask.value?.id || null
  const query = expectedTaskId ? '?inspection_task_id=' + expectedTaskId : ''
  return request({
    url: apiUrl('/api/sessions' + query),
  }).then(async (res) => {
    if (res.data.success) {
      if (expectedVersion !== taskContextVersion.value || Number(currentInspectionTask.value?.id || 0) !== Number(expectedTaskId || 0)) return
      sessionList.value = (res.data.data || []).filter((session) => !expectedTaskId || Number(session.inspection_task_id) === Number(expectedTaskId))
      const shouldAutoLoad = options.autoLoadLatest && !currentSessionId.value && sessionList.value.length > 0
      if (shouldAutoLoad) await loadSession(sessionList.value[0].session_id, expectedVersion)
    }
  }).catch(() => {})
}

// 加载特定会话
const loadSession = async (sessionId, expectedVersion = taskContextVersion.value) => {
  const expectedTaskId = currentInspectionTask.value?.id || null
  currentSessionId.value = sessionId
  const session = sessionList.value.find(s => s.session_id === sessionId)
  currentSessionTitle.value = session ? session.title : '对话详情'
  const query = expectedTaskId ? '?inspection_task_id=' + expectedTaskId : ''

  return request({
    url: apiUrl('/api/session/' + sessionId + query),
  }).then((res) => {
      if (res.data.success) {
        if (expectedVersion !== taskContextVersion.value || Number(currentInspectionTask.value?.id || 0) !== Number(expectedTaskId || 0)) return
        const rows = (res.data.data || []).filter((item) => !expectedTaskId || Number(item.inspection_task_id) === Number(expectedTaskId))
        messages.value = rows.map(item => [
          { role: 'user', content: item.prompt, image: item.image_path ? fileUrl(item.image_path) : null },
          {
            id: item.id,
            role: 'assistant',
            content: item.result,
            wordPath: item.wordPath || item.word_path,
            pdfPath: item.pdfPath || item.pdf_path,
            knowledgeRefs: normalizeKnowledgeRefs(item.knowledge_refs),
            reviewStatus: item.review_status,
            review_required: item.review_required,
            reportAllowed: item.report_allowed,
            reportBlockReason: item.report_block_reason,
            confidence_level: item.confidence_level,
            analysis_basis_type: item.analysis_basis_type,
            fallback_used: item.fallback_used,
            basis_notice: item.basis_notice,
            isEditing: false,
            editData: null
          }
        ]).flat()
        scrollToBottom()
      }
    }).catch(() => {})
  if (uni.getSystemInfoSync().windowWidth < 768) showSidebar.value = false
}

// 开启新对话
const startNewChat = () => {
  taskContextVersion.value += 1
  currentSessionId.value = null
  currentSessionTitle.value = user.value?.role === 'admin' ? '新对话' : '检查任务'
  messages.value = []
  prompt.value = ''
  selectedHazardIds.value = []
  if (uni.getSystemInfoSync().windowWidth < 768) showSidebar.value = false
}

// 删除会话
const deleteSession = (sessionId) => {
  uni.showModal({
    title: '确认删除',
    content: '删除后无法找回对话内容',
    success: (res) => {
      if (res.confirm) {
        request({
          url: apiUrl('/api/session/delete'),
          method: 'POST',
          data: { session_id: sessionId },
        }).then(() => {
            fetchSessions()
            if (currentSessionId.value === sessionId) startNewChat()
        }).catch(() => {})
      }
    }
  })
}

// 处理 AI 对话
// 发送/分析入口（9.5+9.6：支持单图/多图隐患分析，且可手动停止请求）
const handleSend = () => {
  if (loading.value) return
  if (!prompt.value && selectedHazardIds.value.length === 0) return
  if (!canSendMessage.value) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续对话' : '请先选择客户企业并创建检查任务', icon: 'none' })
    openEnterpriseModal()
    return
  }

  const currentPrompt = prompt.value

  const selectedIds = selectedHazardIds.value.slice()
  const selectedImages = mapHazardImagesForMessage(selectedIds)
  const suffix = selectedIds.length ? `\n（已选择隐患照片：${selectedIds.length} 张）` : ''
  const userMsg = {
    role: 'user',
    content: `${currentPrompt || ''}${suffix}`.trim(),
    image: '',
    images: selectedImages,
  }
  messages.value.push(userMsg)
  pendingAssistantMessage = {
    role: 'assistant',
    content: '',
    loading: true,
    isEditing: false,
    editData: null,
  }
  messages.value.push(pendingAssistantMessage)

  prompt.value = ''

  selectedHazardIds.value = []
  loading.value = true
  scrollToBottom()

  currentRequestTask.value = null

  if (selectedIds.length) {
    // 多图隐患分析（9.5 + 9.6）：使用已上传的隐患照片进行一次性分析
    const reqTask = requestTask({
      url: apiUrl('/api/hazard/analyze'),
      method: 'POST',
      data: {
        prompt: currentPrompt,
        session_id: currentSessionId.value,
        image_ids: selectedIds,
        inspection_task_id: currentInspectionTask.value?.id || null,
        model_id: selectedModelId.value || '',
      },
      success: (res) => handleResponse(res.data),
      fail: (error) => handleError(error),
      complete: () => {
        currentRequestTask.value = null
        loading.value = false
      }
    })
    currentRequestTask.value = reqTask
    return
  }

  // 纯文本咨询仍沿用 /api/process；图片隐患分析必须先绑定检查任务
  const reqTask = requestTask({
    url: apiUrl('/api/process'),
    method: 'POST',
    data: {
      prompt: currentPrompt,
      session_id: currentSessionId.value,
      model_id: selectedModelId.value || '',
      inspection_task_id: currentInspectionTask.value?.id || null,
    },
    success: (res) => handleResponse(res.data),
    fail: (error) => handleError(error),
    complete: () => {
      currentRequestTask.value = null
      loading.value = false
    }
  })
  currentRequestTask.value = reqTask
}

const handleResponse = (data) => {
  if (!data) {
    uni.showToast({ title: '服务器返回异常', icon: 'none' })
    return
  }

  if (data.success) {
    const assistantMessage = {
      id: data.id,
      role: 'assistant',
      content: data.result,
      wordPath: data.wordPath,
      pdfPath: data.pdfPath,
      knowledgeRefs: normalizeKnowledgeRefs(data.knowledge_refs),
      reviewStatus: data.review_status,
      review_required: data.review_required,
      reportAllowed: data.report_allowed,
      reportBlockReason: data.report_block_reason,
      confidence_level: data.confidence_level,
      analysis_basis_type: data.analysis_basis_type,
      fallback_used: data.fallback_used,
      basis_notice: data.basis_notice,
      isEditing: false,
      editData: null
    }
    if (pendingAssistantMessage) {
      Object.assign(pendingAssistantMessage, assistantMessage, { loading: false })
    } else {
      messages.value.push(assistantMessage)
    }
    pendingAssistantMessage = null
    if (data.sessionId) currentSessionId.value = data.sessionId
    fetchSessions()
    fetchInspectionTasks()
    fetchHazardImages()
    scrollToBottom()
  } else {
    if (pendingAssistantMessage) {
      Object.assign(pendingAssistantMessage, {
        loading: false,
        content: data.msg || data.message || 'AI 分析失败，请检查模型配置或稍后重试。',
      })
      pendingAssistantMessage = null
      scrollToBottom()
    }
    uni.showToast({ title: data.msg || data.message || '处理失败', icon: 'none' })
  }
}

const handleError = (err) => {
  console.error('Request Error:', err)
  if (pendingAssistantMessage) {
    Object.assign(pendingAssistantMessage, {
      loading: false,
      content: '请求失败：网络连接超时或模型服务暂时不可用，请检查模型配置后重试。',
    })
    pendingAssistantMessage = null
    scrollToBottom()
  }
  uni.showToast({ title: '网络连接超时或错误', icon: 'none' })
}

// 手动停止本次请求（模拟豆包的“停止生成/停止分析”体验）
const stopCurrentRequest = () => {
  if (!loading.value) return
  try {
    currentRequestTask.value?.abort?.()
  } catch (e) {}
  if (pendingAssistantMessage) {
    Object.assign(pendingAssistantMessage, {
      loading: false,
      content: '已停止本次生成。',
    })
    pendingAssistantMessage = null
  }
  currentRequestTask.value = null
  loading.value = false
  uni.showToast({ title: '已停止', icon: 'none' })
}

// 多图分析选择：切换选中状态
const toggleHazardSelect = (img) => {
  if (!img?.id) return
  const id = Number(img.id)
  const idx = selectedHazardIds.value.indexOf(id)
  if (idx >= 0) selectedHazardIds.value.splice(idx, 1)
  else selectedHazardIds.value.push(id)
}

// 清空多图分析选择
const clearSelectedHazards = () => {
  selectedHazardIds.value = []
}

// 移除单张已选图片，保留其他图片继续分析
const removeSelectedHazard = (id) => {
  const targetId = Number(id)
  selectedHazardIds.value = selectedHazardIds.value.filter((item) => Number(item) !== targetId)
}

const scrollToBottom = () => {
  nextTick(() => {
    // 强制触发重绘以确保滚动生效
    lastMessageId.value = ''
    setTimeout(() => {
      lastMessageId.value = 'bottom-anchor'
    }, 50)
  })
}

const handlePickImage = () => {
  if (!canUseCurrentTask.value || !currentInspectionTask.value?.id) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续上传图片' : '请先选择企业并创建检查任务', icon: 'none' })
    openEnterpriseModal()
    return
  }
  uni.chooseImage({
    count: 9,
    success: async (res) => {
      const files = res.tempFilePaths || []
      if (!files.length) return
      hazardFailedPaths.value = []
      const uploadedIds = await uploadHazardImages(files)
      if (uploadedIds.length) {
        selectedHazardIds.value = Array.from(new Set([
          ...selectedHazardIds.value,
          ...uploadedIds,
        ]))

      }
    }
  })
}

const previewImage = (url) => {
  uni.previewImage({ urls: [url] })
}

const handleDownload = async (path, format = 'pdf', msg = {}) => {
  if (!path && !msg?.id) return
  const url = msg?.id ? apiUrl(`/api/files/reports/${msg.id}/${format}`) : fileUrl(path)
  // #ifdef H5
  try {
    const response = await fetch(url, {
      headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {},
    })
    if (!response.ok) throw new Error('下载失败')
    const contentType = String(response.headers.get('content-type') || '').toLowerCase()
    if (contentType.includes('application/json')) {
      const payload = await response.json().catch(() => null)
      throw new Error(payload?.msg || payload?.message || '报告下载失败')
    }
    const blob = await response.blob()
    if (String(blob.type || '').includes('application/json')) {
      const payload = JSON.parse(await blob.text().catch(() => '{}'))
      throw new Error(payload?.msg || payload?.message || '报告下载失败')
    }
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = `inspection-report.${format === 'word' ? 'docx' : 'pdf'}`
    link.click()
    URL.revokeObjectURL(objectUrl)
  } catch (error) {
    uni.showToast({ title: error?.message || '报告下载失败，请刷新后重试', icon: 'none' })
  }
  // #endif
  // #ifndef H5
  downloadFile({
    url,
    success: (res) => {
      uni.openDocument({ filePath: res.tempFilePath })
    }
  })
  // #endif
}

const handleLogout = () => {
  request({
    url: apiUrl('/api/logout'),
    method: 'POST',
  }).finally(() => {
    clearLoginSession()
    uni.reLaunch({ url: '/pages/login/login' })
  })
}

const toggleUserMenu = () => {
  // 可以在这里实现用户菜单弹出逻辑，或者暂时留空
  console.log('Toggle user menu')
}

const goToAdmin = () => {
  uni.showActionSheet({
    itemList: ['用户管理', '知识库管理', 'AI模型配置', '操作日志', '企业数据查询', '报告模板', '数据备份'],
    success: (res) => {
      const pages = ['users', 'knowledge', 'model-config', 'logs', 'enterprises', 'templates', 'backup']
      const page = pages[res.tapIndex]
      if (page) uni.navigateTo({ url: `/pages/admin/${page}` })
    }
  })
}
</script>

<style scoped>
.app-container {
  display: flex;
  height: 100vh;
  background-color: #ffffff;
  overflow: hidden;
}

/* 侧边栏样式 */
.sidebar {
  width: 268px;
  background-color: #f7f8fa;
  color: #202123;
  display: flex;
  flex-direction: column;
  padding: 14px 12px;
  transition: transform 0.3s;
  z-index: 100;
  border-right: 1px solid #eceff3;
  box-sizing: border-box;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 6px 16px;
}

.sidebar-logo {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #202123;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}

.sidebar-brand-copy {
  display: flex;
  flex-direction: column;
}

.sidebar-title {
  color: #202123;
  font-size: 15px;
  font-weight: 700;
}

.sidebar-subtitle {
  margin-top: 3px;
  color: #8a919c;
  font-size: 12px;
}

@media (max-width: 768px) {
  .sidebar {
    position: fixed;
    height: 100%;
    transform: translateX(-100%);
  }
  .sidebar-active {
    transform: translateX(0);
  }
}

.new-chat-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid #dfe3e8;
  border-radius: 8px;
  margin-bottom: 16px;
  cursor: pointer;
  transition: background 0.2s;
  color: #202123;
  font-size: 14px;
  background: #ffffff;
}

.new-chat-btn:hover {
  background-color: #f1f3f5;
}

.new-chat-btn .icon {
  font-size: 20px;
}

.history-list {
  flex: 1;
}

.workspace-tree {
  flex: 1;
  padding-right: 2px;
}

.tree-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 2px 10px;
}

.tree-search-input {
  flex: 1;
  height: 34px;
  padding: 0 9px;
  border: 1px solid #dfe3e8;
  border-radius: 8px;
  background: #fff;
  color: #202123;
  font-size: 12px;
  box-sizing: border-box;
}

.tree-search-action {
  width: 40px;
  height: 34px;
  line-height: 34px;
  text-align: center;
  border-radius: 8px;
  background: #202123;
  color: #fff;
  font-size: 12px;
}

.tree-empty,
.tree-task-empty {
  padding: 12px 8px;
  color: #8a919c;
  font-size: 12px;
  line-height: 1.5;
}

.tree-enterprise {
  margin-bottom: 8px;
}

.tree-enterprise-head {
  padding: 10px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
}

.tree-enterprise-head:hover {
  background: #eef0f3;
}

.tree-enterprise-head.active {
  background: #ffffff;
  border-color: #dfe3e8;
}

.tree-enterprise-copy,
.tree-task-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tree-enterprise-name,
.tree-task-title {
  color: #202123;
  font-size: 13px;
  font-weight: 700;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tree-enterprise-meta,
.tree-task-meta {
  color: #8a919c;
  font-size: 11px;
  line-height: 1.4;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tree-task-area {
  margin: 6px 0 0 10px;
  padding-left: 8px;
  border-left: 1px solid #dfe3e8;
}

.tree-task-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 0 6px;
}

.tree-task-create,
.tree-task-toggle {
  color: #59606b;
  font-size: 12px;
  cursor: pointer;
}

.tree-task-create {
  color: #202123;
  font-weight: 700;
}

.tree-task-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 8px;
  margin-bottom: 4px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
}

.tree-task-item:hover {
  background: #eef0f3;
}

.tree-task-item.active {
  background: #e7f0ff;
  border-color: #c8dcff;
}

.tree-task-item.archived {
  opacity: .68;
}

.tree-task-archive {
  flex-shrink: 0;
  color: #59606b;
  font-size: 11px;
}

.history-item {
  padding: 10px 11px;
  margin-bottom: 4px;
  border-radius: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  color: #404856;
}

.history-item:hover {
  background-color: #eef0f3;
}

.item-active {
  background-color: #e7f0ff;
  color: #155ec5;
}

.history-title {
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.delete-icon {
  padding: 0 5px;
  color: #8a919c;
  opacity: 0;
  transition: opacity 0.2s;
}

.history-item:hover .delete-icon {
  opacity: 1;
}

.sidebar-footer {
  padding-top: 12px;
  border-top: 1px solid #eceff3;
  margin-top: auto; /* 确保它贴紧底部 */
}

.user-info {
  display: flex;
  align-items: center;
  padding: 10px;
  margin-top: 6px;
  border-radius: 8px;
  transition: background 0.2s;
}
.user-info:hover { background-color: #eef0f3; }

.avatar {
  width: 34px;
  height: 34px;
  background-color: #202123;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  font-weight: 700;
}

.user-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.username {
  max-width: 150px;
  color: #202123;
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.user-role {
  color: #8a919c;
  font-size: 12px;
}

.footer-btns {
  margin-bottom: 5px;
}
.footer-btn {
  display: flex;
  align-items: center;
  padding: 10px 11px;
  border-radius: 8px;
  cursor: pointer;
  color: #404856;
  font-size: 14px;
  transition: background 0.2s;
}
.action-btn {
  background-color: transparent;
  margin-bottom: 4px;
}
.footer-btn:hover {
  background-color: #eef0f3;
}

/* -----------------------------------------------------------
   企业信息管理专业表单样式 (高度还原移动端请假表单风格)
----------------------------------------------------------- */
.form-modal-mask {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: #ffffff;
  z-index: 3000;
  display: flex;
  flex-direction: column;
}

.form-modal-content {
  background: #ffffff;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* 弹窗头部：带返回按钮 */
.form-header {
  height: 64px;
  background: #ffffff;
  display: flex;
  align-items: center;
  padding: 0 24px;
  position: relative;
  flex-shrink: 0;
  border-bottom: 1px solid #eceff3;
  box-sizing: border-box;
}

.header-title {
  font-size: 20px;
  font-weight: 600;
  color: #202123;
  flex: 1;
  text-align: center;
}

.modal-back-btn {
  position: absolute;
  left: 20px;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #f7f8fa;
  color: #59606b;
  font-size: 26px;
  line-height: 1;
}

/* 表单主体 */
.form-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
  box-sizing: border-box;
}

/* 分组块样式 (白色卡片) */
.form-section {
  background: #ffffff;
  border: 1px solid #eceff3;
  border-radius: 10px;
  padding: 6px 20px;
  margin: 0 auto 14px;
  max-width: 900px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  box-sizing: border-box;
}

.form-section-title {
  padding: 16px 0 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  grid-column: 1 / -1;
}

.form-section-title text:first-child {
  color: #202123;
  font-size: 15px;
  font-weight: 700;
}

.form-section-title text:last-child {
  color: #8a919c;
  font-size: 12px;
}

/* 单个表单项 */
.form-item {
  display: flex;
  align-items: center;
  min-height: 58px;
  padding: 10px 0;
  border-bottom: 1px solid #eceff3;
  box-sizing: border-box;
  min-width: 0;
}

.border-none {
  border-bottom: none;
}

.form-item:nth-last-child(2) {
  border-bottom: none;
}

.item-label {
  width: 128px;
  flex-shrink: 0;
  font-size: 14px;
  color: #404856;
  display: flex;
  align-items: center;
}

.required {
  color: #202123;
  margin-right: 4px;
  font-size: 16px;
}

.item-input {
  flex: 1;
  height: 40px;
  padding: 0 12px;
  border-radius: 7px;
  background: #ffffff;
  border: 1px solid #dfe3e8;
  font-size: 14px;
  color: #202123;
  text-align: left;
  box-sizing: border-box;
}

.placeholder {
  color: #bbbbbb;
  font-size: 15px;
}

/* 地区选择器展示样式 */
.picker-container {
  flex: 1;
  display: flex;
  justify-content: flex-end;
}

.picker-value {
  font-size: 15px;
  color: #333333;
  display: flex;
  align-items: center;
}

.picker-value.placeholder {
  color: #bbbbbb;
}

.arrow {
  margin-left: 6px;
  color: #cccccc;
  font-size: 16px;
}

/* 多行文本输入区 */
.form-item-vertical {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 16px 0;
  grid-column: 1 / -1;
}

.form-item-vertical .item-label {
  width: 100%;
  margin-bottom: 10px;
}

.item-textarea {
  width: 100%;
  height: 110px;
  padding: 12px;
  background: #ffffff;
  border: 1px solid #dfe3e8;
  border-radius: 7px;
  font-size: 14px;
  color: #202123;
  line-height: 1.6;
  box-sizing: border-box;
}

/* 底部操作区 */
.form-footer {
  padding: 16px 24px 24px;
  background: #ffffff;
  display: flex;
  justify-content: center;
  gap: 14px;
}

.footer-action-btn {
  width: 220px;
  height: 44px;
  line-height: 44px;
  border-radius: 8px;
  font-size: 15px;
  text-align: center;
  border: none;
}

.primary-btn {
  background: #202123;
  color: #ffffff;
}

.secondary-btn {
  background: #ffffff;
  color: #202123;
  border: 1px solid #dfe3e8;
}

.primary-btn:active, .secondary-btn:active {
  opacity: 0.8;
}

.hazard-toolbar {
  padding: 18px 20px;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
}

.hazard-toolbar-main {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}

.hazard-body {
  flex: 1;
  padding: 0 20px 24px;
  box-sizing: border-box;
}

.empty-tip {
  text-align: center;
  color: #999;
  padding: 30px 0;
  font-size: 14px;
}

.hazard-grid {
  max-width: 900px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

.hazard-item {
  background: #fff;
  border: 1px solid #eceff3;
  border-radius: 10px;
  overflow: hidden;
  position: relative;
  box-shadow: none;
}

.hazard-thumb-wrap {
  position: relative;
  height: 156px;
  background: #f1f3f5;
}

.hazard-thumb {
  width: 100%;
  height: 156px;
  display: block;
}

.hazard-status {
  position: absolute;
  left: 10px;
  top: 10px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(32,33,35,.78);
  color: #fff;
  font-size: 12px;
}

.hazard-meta {
  padding: 12px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.hazard-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hazard-name {
  font-size: 13px;
  font-weight: 600;
  color: #202123;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.hazard-sub {
  color: #8b98aa;
  font-size: 12px;
}

.hazard-card-actions {
  flex-shrink: 0;
  display: flex;
  gap: 6px;
}

.hazard-action,
.hazard-del {
  background: transparent;
  border: 1px solid #dfe3e8;
  border-radius: 7px;
  padding: 0 8px;
  height: 28px;
  line-height: 28px;
  font-size: 12px;
}

.hazard-action {
  color: #202123;
  background: #f7f8fa;
}

.hazard-del {
  color: #e05252;
  background: #fff7f7;
}

.confirm-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 3200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.confirm-card {
  width: 100%;
  max-width: 320px;
  background: #fff;
  border-radius: 12px;
  padding: 16px;
}

.confirm-title {
  display: block;
  font-size: 16px;
  font-weight: 600;
  color: #111;
  margin-bottom: 8px;
  text-align: center;
}

.confirm-content {
  display: block;
  font-size: 13px;
  color: #666;
  line-height: 1.6;
  margin-bottom: 14px;
}

.confirm-actions {
  display: flex;
  gap: 12px;
}

.confirm-btn {
  flex: 1;
  height: 40px;
  line-height: 40px;
  border-radius: 10px;
  font-size: 14px;
  border: none;
}

.confirm-btn.cancel {
  background: #f1f3f5;
  color: #111;
}

.confirm-btn.danger {
  background: #ff4d4f;
  color: #fff;
}

/* --- 原有主内容样式 --- */
.main-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden; /* 防止主区域溢出 */
}

.header {
  height: 54px;
  display: flex;
  align-items: center;
  padding: 0 18px;
  background-color: #fff;
  border-bottom: 1px solid #eceff3;
  flex-shrink: 0; /* 禁止头部压缩 */
}

.menu-toggle {
  min-width: 42px;
  height: 30px;
  margin-right: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: #59606b;
  background: #f7f8fa;
  font-size: 12px;
  cursor: pointer;
}

.header-title {
  flex: 1;
  color: #202123;
  font-size: 15px;
  font-weight: 600;
  text-align: center;
}

.chat-flow-container {
  flex: 1;
  overflow: hidden;
  position: relative;
  background: #ffffff;
}

.chat-flow {
  height: 100%;
}

.welcome-guide {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 12vh;
  padding: 0 24px;
  text-align: center;
}

.welcome-title {
  max-width: 680px;
  color: #202123;
  font-size: 22px;
  font-weight: 600;
  margin-bottom: 24px;
  line-height: 1.5;
}

.guide-cards {
  display: flex;
  gap: 10px;
}

.guide-card {
  width: 210px;
  min-height: 74px;
  padding: 14px 16px;
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  color: #404856;
  cursor: pointer;
  transition: background 0.2s;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  text-align: left;
  box-sizing: border-box;
}

.guide-card:hover {
  background-color: #f7f8fa;
}

.guide-card-title {
  color: #202123;
  font-size: 15px;
  font-weight: 600;
}

.guide-card-desc {
  color: #758398;
  font-size: 12px;
  line-height: 1.5;
}

.message-wrapper {
  padding: 14px max(24px, calc((100% - 860px) / 2));
  width: 100%;
  box-sizing: border-box;
}

@media (max-width: 768px) {
  .message-wrapper {
    padding: 15px 5%;
  }
}

.message-user {
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  gap: 10px;
}

.message-ai {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  width: 100%;
}

.ai-avatar {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  background-color: #202123;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}

.user-avatar-mini {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #202123;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}

.message-bubble {
  max-width: min(720px, calc(100vw - 420px));
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 15px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  word-break: break-word;
  box-sizing: border-box;
}

.report-bubble {
  width: min(780px, calc(100vw - 420px));
  max-width: min(780px, calc(100vw - 420px));
  padding: 0;
  overflow: hidden;
}

.message-user .message-bubble {
  background-color: #f1f3f5;
  color: #202123;
}

.message-ai .message-bubble {
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  min-width: 0;
}

.message-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.message-image {
  max-width: 200px;
  max-height: 200px;
  display: block;
  margin-bottom: 10px;
  border-radius: 5px;
}

.message-image-grid {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
  max-width: 360px;
}

.message-thumb {
  width: 78px;
  height: 78px;
  border-radius: 8px;
  background: #e9edf2;
  display: block;
}

.file-links {
  margin-top: 12px;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.file-link {
  padding: 5px 9px;
  border-radius: 7px;
  background: #f7f8fa;
  color: #202123;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid #e5e7eb;
}

/* 输入框样式 */
.input-container {
  padding: 10px max(24px, calc((100% - 860px) / 2)) 18px;
  background: #ffffff;
  flex-shrink: 0; /* 禁止输入框压缩 */
}

@media (max-width: 768px) {
  .input-container {
    padding: 10px 5% 20px;
  }
}

.input-wrapper {
  background: white;
  border: 1px solid #dfe3e8;
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 2px 10px rgba(15,28,50,0.06);
}

.selected-preview {
  width: 100%;
  padding-bottom: 2px;
}

.selected-preview-scroll {
  width: 100%;
  white-space: nowrap;
}

.selected-preview-row {
  display: inline-flex;
  gap: 10px;
  min-width: 100%;
}

.selected-preview-item {
  position: relative;
  width: 184px;
  height: 70px;
  padding: 8px 28px 8px 8px;
  display: flex;
  align-items: center;
  gap: 9px;
  border-radius: 10px;
  background: #f7f8fa;
  border: 1px solid #e5e7eb;
  box-sizing: border-box;
  vertical-align: top;
}

.selected-preview-image {
  width: 52px;
  height: 52px;
  flex-shrink: 0;
  border-radius: 8px;
  background: #e9edf2;
  display: block;
}

.selected-preview-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.selected-preview-name {
  max-width: 88px;
  color: #202123;
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.selected-preview-sub {
  color: #8b98aa;
  font-size: 11px;
}

.selected-preview-remove {
  position: absolute;
  right: 8px;
  top: 7px;
  width: 18px;
  height: 18px;
  line-height: 17px;
  text-align: center;
  border-radius: 50%;
  background: #ffffff;
  color: #59606b;
  border: 1px solid #dfe3e8;
  font-size: 14px;
  cursor: pointer;
}

.attachment-btn {
  min-width: 72px;
  height: 34px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #f7f8fa;
  border: 1px solid #e5e7eb;
  cursor: pointer;
  color: #404856;
  font-size: 12px;
  font-weight: 600;
  box-sizing: border-box;
}

.chat-input {
  width: 100%;
  height: 78px;
  min-height: 78px;
  max-height: 132px;
  padding: 6px 4px;
  border: 0;
  background: transparent;
  font-size: 15px;
  line-height: 1.6;
  word-break: break-word;
  box-sizing: border-box;
  overflow-y: auto;
}

.input-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-left {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.selected-hazard-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  height: 34px;
  border-radius: 8px;
  background: #f7fafc;
  border: 1px solid #e5e7eb;
  font-size: 12px;
  color: #555;
  box-sizing: border-box;
}

.clear-link {
  color: #202123;
  font-weight: 600;
}

.send-btn {
  width: 74px;
  height: 36px;
  background-color: #202123;
  color: white;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: opacity 0.2s;
  font-size: 13px;
}

.btn-disabled {
  background-color: #acacbe;
  cursor: not-allowed;
}

.footer-tip {
  display: block;
  text-align: center;
  font-size: 11px;
  color: #8e8ea0;
  margin-top: 10px;
}

.sidebar-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.5);
  z-index: 90;
}

/* 9.6 结构化输出样式 */
.assessment-panel {
  margin-bottom: 14px;
  padding: 14px;
  background: #f8fbff;
  border: 1px solid #dbeafe;
  border-radius: 10px;
}

.assessment-panel.blocked {
  background: #fff8eb;
  border-color: #fed7aa;
}

.assessment-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.assessment-title {
  color: #172541;
  font-size: 14px;
  font-weight: 700;
}

.assessment-status,
.assessment-tag,
.fact-chip,
.rule-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1;
}

.assessment-status {
  padding: 5px 8px;
  background: #e8f2ff;
  color: #1677ff;
  font-weight: 700;
}

.assessment-status.scene-unrelated,
.assessment-status.scene-non_business,
.assessment-status.scene-irrelevant {
  background: #fff1f0;
  color: #d93025;
}

.assessment-tags,
.fact-row,
.rule-row {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.assessment-tag {
  padding: 5px 8px;
  background: #eef2f7;
  color: #52627b;
}

.assessment-reason,
.assessment-block,
.assessment-notice,
.assessment-hint {
  display: block;
  margin-top: 10px;
  color: #52627b;
  font-size: 12px;
  line-height: 1.6;
}

.assessment-notice {
  color: #1d4ed8;
}

.assessment-hint {
  color: #475569;
}

.assessment-block {
  color: #b45309;
}

.confidence-high {
  background: #eaf7ef;
  color: #17835b;
}

.confidence-medium {
  background: #fff7e8;
  color: #b7791f;
}

.confidence-low {
  background: #fff1f0;
  color: #c2410c;
}

.confidence-non_business {
  background: #f3f4f6;
  color: #4b5563;
}

.fact-chip {
  padding: 6px 8px;
  background: #fff;
  color: #334155;
  border: 1px solid #e2e8f0;
}

.rule-chip {
  padding: 6px 8px;
  background: #eefbf4;
  color: #17835b;
}
.structured-result {
  background: #ffffff;
  padding: 0;
  box-shadow: none;
}

.struct-header {
  padding: 14px 16px;
  border-bottom: 1px solid #eceff3;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.struct-title {
  color: #202123;
  font-size: 15px;
  font-weight: 600;
}

.struct-subtitle {
  color: #758398;
  font-size: 12px;
}

.struct-grid,
.struct-list {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.struct-card {
  padding: 0;
  border-radius: 0;
  background: #ffffff;
  border: 0;
}

.struct-section {
  padding: 10px 0;
  border-radius: 0;
  background: #ffffff;
  border-bottom: 1px solid #eceff3;
}

.struct-card .struct-section + .struct-section {
  margin-top: 10px;
}

.struct-label {
  font-weight: 700;
  color: #202123;
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
}

.model-picker {
  flex-shrink: 0;
}

.model-selector {
  min-width: 180px;
  max-width: 240px;
  height: 38px;
  padding: 0 10px 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border-radius: 8px;
  background: #f7f8fa;
  border: 1px solid #e5e7eb;
  color: #404856;
  font-size: 12px;
  box-sizing: border-box;
}

.model-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.model-name-text {
  color: #202123;
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.model-code-text {
  margin-top: 1px;
  color: #8b98aa;
  font-size: 10px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.model-arrow {
  flex-shrink: 0;
  font-size: 10px;
}

.struct-heading {
  display: block;
  color: #202123;
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 10px;
}

.struct-value {
  display: block;
  color: #4d5c72;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.reference-panel {
  margin: 0 14px 14px;
  padding: 12px 14px;
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #f8fafc;
}

.reference-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.reference-title {
  color: #202123;
  font-size: 13px;
  font-weight: 700;
}

.reference-subtitle {
  color: #7c8798;
  font-size: 11px;
}

.reference-item {
  padding: 10px 0;
  border-top: 1px solid #e6ebf2;
}

.reference-item:first-of-type {
  border-top: 0;
  padding-top: 0;
}

.reference-item.weak {
  color: #697386;
}

.reference-name {
  display: block;
  color: #2d3b50;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.reference-content,
.reference-keyword {
  display: block;
  margin-top: 5px;
  color: #526078;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.reference-keyword {
  color: #7c8798;
  font-size: 11px;
}

.struct-textarea {
  width: 100%;
  height: 112px;
  min-height: 112px;
  padding: 10px 12px;
  border: 1px solid #dfe3e8;
  border-radius: 7px;
  background: #ffffff;
  font-size: 14px;
  color: #202123;
  box-sizing: border-box;
  line-height: 1.6;
  overflow-y: auto;
}

.struct-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
  padding: 0 14px 14px;
  margin-top: 0;
}

.mini-btn {
  min-width: 76px;
  height: 32px;
  line-height: 32px;
  padding: 0 12px;
  font-size: 12px;
  border-radius: 8px;
  cursor: pointer;
  border: none;
}

.edit-btn {
  background: #f7f8fa;
  color: #202123;
  border: 1px solid #dfe3e8;
}

.struct-cancel-btn {
  background: #f2f5f8;
  color: #526078;
}

.save-btn {
  background: #202123;
  color: white;
}

.thinking-state {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #526078;
  font-size: 14px;
  line-height: 1.6;
}

.thinking-copy {
  display: flex;
  flex-direction: column;
}

.thinking-title {
  color: #202123;
  font-size: 14px;
  font-weight: 700;
}

.thinking-desc {
  color: #758398;
  font-size: 12px;
}

.thinking-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #202123;
  animation: pulse 1s infinite ease-in-out;
}

@keyframes pulse {
  0%, 100% { opacity: .35; transform: scale(.85); }
  50% { opacity: 1; transform: scale(1.15); }
}

/* 9.5 多图选择：隐患图片选中态展示 */
.hazard-selected-info {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 12px;
  border-radius: 9px;
  background: #fff;
  border: 1px solid #dfe3e8;
  font-size: 12px;
  color: #526078;
}

.hazard-clear {
  color: #202123;
  font-weight: 600;
}

.hazard-select {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(255,255,255,0.9);
  background: rgba(0,0,0,0.25);
  display: flex;
  align-items: center;
  justify-content: center;
}

.hazard-select.active {
  background: rgba(32,33,35,0.85);
  border-color: rgba(32,33,35,1);
}

.hazard-select-icon {
  color: #fff;
  font-size: 14px;
  line-height: 1;
}

@media (max-width: 768px) {
  .form-body {
    padding: 12px;
  }
  .form-section {
    grid-template-columns: 1fr;
    padding: 6px 14px;
  }
  .form-item {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 12px 0;
  }
  .item-label {
    width: 100%;
  }
  .form-footer {
    padding: 12px;
  }
  .footer-action-btn {
    width: auto;
    flex: 1;
  }
  .hazard-toolbar {
    align-items: stretch;
    justify-content: flex-start;
  }
  .hazard-toolbar-main {
    width: 100%;
  }
  .hazard-toolbar-main .footer-action-btn {
    flex: 1;
    min-width: 130px;
  }
  .hazard-grid {
    grid-template-columns: 1fr;
  }
  .welcome-guide {
    margin-top: 8vh;
  }
  .welcome-title {
    font-size: 18px;
  }
  .guide-cards {
    width: 100%;
    flex-direction: column;
  }
  .guide-card {
    width: 100%;
  }
  .message-bubble {
    max-width: calc(100vw - 72px);
    font-size: 14px;
  }
  .report-bubble {
    width: calc(100vw - 72px);
    max-width: calc(100vw - 72px);
  }
  .message-user .message-bubble {
    max-width: calc(100vw - 92px);
  }
  .message-image-grid {
    max-width: calc(100vw - 132px);
  }
  .message-thumb {
    width: 64px;
    height: 64px;
  }
  .input-wrapper {
    align-items: stretch;
  }
  .input-toolbar {
    align-items: stretch;
    flex-direction: column;
  }
  .toolbar-left {
    width: 100%;
  }
  .attachment-btn {
    flex-shrink: 0;
  }
  .model-picker {
    flex: 1;
    min-width: 0;
  }
  .model-selector {
    max-width: none;
    width: 100%;
  }
  .selected-hazard-tip {
    width: 100%;
  }
  .selected-preview-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .selected-preview-item {
    width: 100%;
  }
  .selected-preview-name {
    max-width: calc(100vw - 168px);
  }
  .chat-input {
    width: 100%;
    height: 92px;
    min-height: 92px;
  }
  .send-btn {
    width: 100%;
  }
  .structured-result {
    padding: 0;
  }
  .struct-header {
    align-items: flex-start;
    flex-direction: column;
  }
  .struct-grid,
  .struct-list {
    padding: 10px;
  }
  .struct-section,
  .struct-card {
    padding: 10px;
  }
  .reference-panel {
    margin: 0 10px 10px;
  }
  .reference-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }
  .struct-textarea {
    height: 128px;
    min-height: 128px;
  }
}


.client-picker-section {
  max-width: 1100px;
  margin: 0 auto 14px;
  padding: 16px 18px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #f8fafc;
  box-sizing: border-box;
}
.form-section-title.compact {
  margin-bottom: 12px;
}
.client-search-row {
  display: flex;
  gap: 10px;
  align-items: center;
}
.client-search-input {
  flex: 1;
}
.client-search-btn {
  width: 96px;
  height: 38px;
  line-height: 38px;
  border-radius: 8px;
  border: 1px solid #202123;
  background: #202123;
  color: #fff;
  font-size: 13px;
}
.client-result-list {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
}
.client-result-item {
  padding: 12px;
  display: flex;
  justify-content: space-between;
  gap: 10px;
  border: 1px solid #e1e6ee;
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
}
.client-result-item.active {
  border-color: #202123;
  background: #f4f6f8;
}
.client-result-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.client-result-name {
  color: #202123;
  font-size: 14px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.client-result-meta,
.client-empty-tip {
  color: #758398;
  font-size: 12px;
  line-height: 1.5;
}
.client-result-action {
  flex-shrink: 0;
  color: #202123;
  font-size: 12px;
  font-weight: 700;
}
.client-empty-tip {
  display: block;
  margin-top: 10px;
}

.task-record-modal { max-width: 860px; }
.task-record-summary { padding: 12px 24px; color: #526078; font-size: 13px; line-height: 1.7; border-bottom: 1px solid #edf1f7; background: #f8fafc; }
.task-record-body { max-height: 66vh; padding: 16px 24px 24px; box-sizing: border-box; }
.task-record-item { margin-bottom: 10px; padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border: 1px solid #e1e6ee; border-radius: 10px; background: #fff; cursor: pointer; }
.task-record-item.active { border-color: #202123; background: #f4f6f8; }
.task-record-copy { min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.task-record-title { color: #202123; font-size: 14px; font-weight: 700; }
.task-record-meta { color: #758398; font-size: 12px; line-height: 1.5; }
.task-record-action { flex-shrink: 0; color: #202123; font-size: 12px; font-weight: 700; }

/* PR21：检查任务面板，放在输入区上方，确保检查员明确先选企业再上传图片 */
.inspection-task-panel {
  max-width: 860px;
  margin: 0 auto 10px;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border: 1px solid #dfe3e8;
  border-radius: 12px;
  background: #f7f8fa;
  box-sizing: border-box;
}
.inspection-task-panel.ready {
  background: #ffffff;
  border-color: #cdd5df;
}
.task-panel-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.task-panel-kicker {
  color: #6b7280;
  font-size: 12px;
}
.task-panel-title {
  color: #202123;
  font-size: 15px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.task-panel-desc {
  color: #6b7280;
  font-size: 12px;
  line-height: 1.5;
}
.task-panel-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.task-tab-btn {
  min-width: 82px;
  height: 34px;
  line-height: 34px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid #dfe3e8;
  background: #ffffff;
  color: #202123;
  font-size: 12px;
}
.task-tab-btn.primary {
  border-color: #202123;
}
.task-tab-btn.dark {
  background: #202123;
  color: #ffffff;
  border-color: #202123;
}
.task-tab-btn.muted {
  background: #f2f5f8;
  color: #526078;
}
.task-tab-btn[disabled],
.attachment-btn.disabled {
  opacity: .5;
}
.task-panel-actions.compact {
  align-items: flex-end;
}
.task-panel-hint {
  color: #6b7280;
  font-size: 12px;
  line-height: 1.6;
}
.task-panel-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}
.task-panel-link {
  color: #2563eb;
  font-size: 12px;
  font-weight: 600;
}
.trust-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.trust-chip {
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
}
.trust-chip.high {
  background: #eaf7ef;
  color: #17835b;
}
.trust-chip.medium {
  background: #fff7e8;
  color: #b7791f;
}
.trust-chip.low {
  background: #fff1f0;
  color: #c2410c;
}
.input-wrapper.disabled {
  border-color: #e5e7eb;
  background: #fbfbfc;
}
@media screen and (max-width: 960px) {
  .inspection-task-panel {
    flex-direction: column;
    align-items: flex-start;
  }
  .task-panel-actions,
  .task-panel-actions.compact,
  .task-panel-links,
  .trust-legend {
    justify-content: flex-start;
    align-items: flex-start;
  }
}
</style>





