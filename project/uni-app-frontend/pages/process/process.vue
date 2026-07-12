<template>
  <view class="app-container">
    <view v-if="showSidebar && user.role !== 'admin'" class="mobile-sidebar-backdrop" @click="showSidebar = false"></view>
    <InspectorSidebar
      v-if="user.role !== 'admin'"
      v-model:keyword="clientEnterpriseKeyword"
      :enterprises="clientEnterpriseList"
      :tasks="visibleInspectionTasks"
      :current-enterprise-id="currentEnterpriseId"
      :current-task="currentInspectionTask"
      :show-archived="showArchivedTasks"
      :loading="clientEnterpriseLoading || taskListLoading"
      :user="user"
      :user-initial="userInitial"
      :collapsed="sidebarCollapsed"
      :mobile-open="showSidebar"
      @search="searchClientEnterprises"
      @refresh="refreshInspectorWorkspace"
      @select-enterprise="selectClientEnterprise"
      @create-task="openTaskCreateDialog"
      @toggle-archived="toggleArchivedTasks"
      @select-task="selectInspectionTask"
      @archive-task="toggleTaskArchive"
      @toggle-collapse="sidebarCollapsed = !sidebarCollapsed"
      @logout="handleLogout"
      @close="showSidebar = false"
    />

    <view v-else class="admin-session-sidebar">
      <view class="admin-session-brand">智检管理</view>
      <button class="admin-new-chat" @click="startNewChat">新对话</button>
      <scroll-view scroll-y class="admin-session-list">
        <view v-for="session in sessionList" :key="session.session_id" class="admin-session-item" @click="loadSession(session.session_id)">
          <text>{{ session.title }}</text>
          <text @click.stop="deleteSession(session.session_id)">×</text>
        </view>
      </scroll-view>
    </view>

    <!-- 主内容区 -->
    <view class="main-content">
      <view class="header">
        <button
          v-if="user.role !== 'admin'"
          class="header-icon-button"
          title="打开企业任务栏"
          @click="toggleSidebarVisibility"
        >☰</button>
        <view class="header-context">
          <text class="header-eyebrow">{{ user.role === 'admin' ? '管理员对话' : (currentEnterpriseName || '尚未选择企业') }}</text>
          <view class="header-title-row">
            <text class="header-title">{{ user.role === 'admin' ? (currentSessionTitle || '智检助手') : (currentInspectionTask?.task_no || '请选择检查任务') }}</text>
            <text v-if="currentInspectionTask" class="header-status" :class="currentInspectionTask.status">{{ currentInspectionTask.status === 'archived' ? '已归档' : '检查中' }}</text>
          </view>
        </view>
        <view class="header-btns">
          <button v-if="user.role !== 'admin' && currentEnterpriseId" class="header-text-button" @click="openEnterpriseModal">企业信息</button>
          <button v-if="user.role !== 'admin'" class="header-text-button decision-guide-entry" @click="openDecisionGuide()">判定说明</button>
          <view v-if="user.role !== 'admin'" class="header-account">
            <view class="header-account-avatar">{{ userInitial }}</view>
            <view class="header-account-copy">
              <text class="header-account-name">{{ user.username || '检查员' }}</text>
              <text class="header-account-role">检查员</text>
            </view>
            <button class="header-account-logout" title="退出登录" @click="handleLogout">退出</button>
          </view>
          <button class="mini-btn admin-btn" v-if="user.role === 'admin'" @click="goToAdmin">系统管理</button>
          <button v-if="user.role === 'admin'" class="mini-btn logout-btn" @click="handleLogout">退出</button>
        </view>
      </view>

      <view v-if="user.role !== 'admin'" class="task-context-strip" :class="{ empty: !currentInspectionTask, archived: currentInspectionTask?.status === 'archived' }">
        <view class="context-indicator"></view>
        <view class="context-copy">
          <text class="context-title">{{ currentEnterpriseName || '先在左侧选择负责企业' }}</text>
          <text class="context-description">{{ compactTaskSummary }}</text>
        </view>
        <view class="context-trust">
          <text class="trust-dot high"></text><text>规则</text>
          <text class="trust-dot medium"></text><text>条文</text>
          <text class="trust-dot low"></text><text>AI 参考</text>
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
            <text class="welcome-kicker">{{ canUseCurrentTask ? '智能分析工作台' : '检查任务未就绪' }}</text>
            <text class="welcome-title">{{ canUseCurrentTask ? '上传现场照片，开始本次安全检查' : '请先选择企业与检查任务' }}</text>
            <text class="welcome-description">{{ canUseCurrentTask ? currentEnterpriseName + ' · ' + currentInspectionTask?.task_no : '图片、分析依据和报告将统一归档到选中的检查任务' }}</text>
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
                    <button class="assessment-detail-button" @click="openDecisionGuide(parseStructuredData(msg.content))">查看匹配与依据说明</button>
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
                       <view class="struct-grid single-result-card">
                       <view class="struct-section">
                         <text class="struct-label">隐患描述：</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).hazard_description }}</text>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">排查依据：</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).basis }}</text>
                       </view>
                       <view v-if="parseStructuredData(msg.content).risk_analysis" class="struct-section">
                         <text class="struct-label">风险分析</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).risk_analysis }}</text>
                       </view>
                       <view v-if="parseStructuredData(msg.content).possible_consequences" class="struct-section">
                         <text class="struct-label">可能后果</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).possible_consequences }}</text>
                       </view>
                       <view class="struct-section">
                         <text class="struct-label">整改建议</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).suggestion }}</text>
                       </view>
                       <view v-if="parseStructuredData(msg.content).report_draft" class="struct-section report-draft-section">
                         <text class="struct-label">报告草稿（可选采用）</text>
                         <text class="struct-value">{{ parseStructuredData(msg.content).report_draft }}</text>
                       </view>
                       </view>
                     </view>
                     <view v-else class="struct-list">
                       <view v-for="(item, idx) in parseStructuredData(msg.content).items" :key="idx" class="struct-card">
                         <view class="struct-card-head">
                           <image v-if="resultImageFor(index, idx)" class="struct-card-image" :src="resultImageFor(index, idx)" mode="aspectFill" @click="previewImage(resultImageFor(index, idx))" />
                           <view class="struct-card-title-copy">
                             <text class="struct-heading">图片 {{ item.image_id || idx + 1 }}</text>
                             <view class="struct-item-tags">
                               <text class="item-tag" :class="confidenceClass(item.confidence_level)">{{ confidenceText(item.confidence_level) }}</text>
                               <text class="item-tag">{{ item.hazard_level || '需人工复核' }}</text>
                             </view>
                           </view>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">现场判断</text>
                           <text class="struct-value">{{ item.hazard_description }}</text>
                         </view>
                         <view v-if="item.risk_analysis" class="struct-section">
                           <text class="struct-label">风险分析</text>
                           <text class="struct-value">{{ item.risk_analysis }}</text>
                         </view>
                         <view v-if="item.possible_consequences" class="struct-section">
                           <text class="struct-label">可能后果</text>
                           <text class="struct-value">{{ item.possible_consequences }}</text>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">主要依据</text>
                           <text class="struct-value">{{ item.basis }}</text>
                         </view>
                         <view class="struct-section">
                           <text class="struct-label">整改建议</text>
                           <text class="struct-value">{{ item.suggestion }}</text>
                         </view>
                         <view v-if="item.report_draft" class="struct-section report-draft-section">
                           <text class="struct-label">报告草稿（可选采用）</text>
                           <text class="struct-value">{{ item.report_draft }}</text>
                         </view>
                         <view class="result-source-footer">
                           <text>结论来源：{{ item.analysis_basis_type === 'local_rule' ? '正式规则' : (item.analysis_basis_type === 'local_clause' ? '本地条文参考' : 'AI 事实分析') }}</text>
                           <text>建议来源：{{ item.analysis_basis_type === 'local_rule' ? '审核规则模板' : (item.ai_advisory_used ? 'AI 补充建议' : '系统保守建议') }}</text>
                         </view>
                       </view>
                     </view>
                    <view v-if="getDisplayKnowledgeRefs(msg).length || parseStructuredData(msg.content).reference_standards.length" class="reference-panel compact">
                      <view class="reference-header">
                        <text class="reference-title">依据快照</text>
                        <text class="reference-subtitle">{{ referenceSubtitle(msg, parseStructuredData(msg.content)) }}</text>
                      </view>
                      <view v-for="(ref, refIndex) in getDisplayKnowledgeRefs(msg).slice(0, 3)" :key="'knowledge-ref-' + refIndex" class="reference-item">
                        <text class="reference-name">{{ formatKnowledgeRefTitle(ref) }}</text>
                        <text class="reference-content">{{ compactReferenceContent(ref.content) }}</text>
                        <text v-if="ref.match_keyword" class="reference-keyword">命中关键词：{{ ref.match_keyword }}</text>
                        <view v-if="ref.applicability_level" class="reference-applicability">
                          <text>{{ clauseApplicabilityText(ref.applicability_level) }}</text>
                          <text v-if="ref.applicability_notice">{{ ref.applicability_notice }}</text>
                        </view>
                      </view>
                      <view v-if="!getDisplayKnowledgeRefs(msg).length">
                        <view v-for="(ref, refIndex) in parseStructuredData(msg.content).reference_standards" :key="'standard-ref-' + refIndex" class="reference-item weak">
                          <text class="reference-name">{{ formatReferenceStandardTitle(ref) }}</text>
                          <text class="reference-content">{{ ref.content || '需人工复核具体条款' }}</text>
                        </view>
                      </view>
                    </view>
                    <view class="struct-actions">
                      <button v-if="!msg.wordPath && !msg.pdfPath" class="mini-btn edit-btn" @click="startEditResult(msg)">编辑结果</button>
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
                <rich-text v-else class="message-markdown" :nodes="renderMarkdown(msg.content)" />

                <view v-if="msg.wordPath || msg.pdfPath" class="file-links">
                  <button class="file-link" @click="handleDownload(msg.wordPath, 'word', msg)">⇩ Word</button>
                  <button class="file-link" @click="handleDownload(msg.pdfPath, 'pdf', msg)">⇩ PDF</button>
                </view>
              </view>
            </view>
          </view>
          <view id="bottom-anchor" style="height: 20px;"></view>
        </scroll-view>
      </view>

      <!-- 底部输入区 -->
      <view class="input-container">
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
          <view class="composer-main">
            <textarea
              class="chat-input"
              v-model="prompt"
              :disabled="!canUseCurrentTask || loading"
              :placeholder="canUseCurrentTask ? '描述现场情况，或直接上传照片开始分析' : (currentInspectionTask ? '任务已归档，恢复后才能继续对话' : '请先在左侧选择企业并创建检查任务')"
              :maxlength="1000"
              @confirm="handleSend"
              fixed
            />
            <button
              class="send-btn"
              title="发送消息"
              :disabled="!loading && (!canSendMessage || (!prompt && selectedHazardIds.length === 0))"
              @click="loading ? stopCurrentRequest() : handleSend()"
            >
              <text class="send-icon">{{ loading ? '■' : '↑' }}</text>
              <text class="send-label">{{ loading ? '停止' : '发送' }}</text>
            </button>
          </view>
          <view class="composer-toolbar">
            <view class="composer-tools">
              <view class="attachment-btn" :class="{ disabled: !canUseCurrentTask || hazardUploading }" @click="handlePickImage">
                <text class="tool-icon">＋</text>
                <text>{{ hazardUploading ? '上传中' : '添加图片' }}</text>
              </view>
              <!-- 模型选择保持为一个完整控件，避免名称与切换动作割裂。 -->
              <picker class="model-picker" :range="modelList" range-key="label" :value="selectedModelIndex" @change="onModelChange">
                <view class="model-selector">
                  <text class="model-prefix">模型</text>
                  <text class="model-name-text">{{ selectedModelName }}</text>
                  <text class="model-arrow">⌄</text>
                </view>
              </picker>
            </view>
            <view v-if="selectedHazardIds.length" class="selection-summary">
              <text>已选 {{ selectedHazardIds.length }} 张</text>
              <text class="clear-link" @click="clearSelectedHazards">清空</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 检查员内置判定规则说明与本次匹配诊断 -->
    <view v-if="showDecisionGuideModal && user.role !== 'admin'" class="decision-guide-mask" @click="showDecisionGuideModal = false">
      <view class="decision-guide-panel" @click.stop="">
        <view class="decision-guide-header">
          <view>
            <text class="decision-guide-title">匹配与可信度说明</text>
            <text class="decision-guide-subtitle">可信度表示依据来源权威程度，不代表风险高低，也不替代分析结果</text>
          </view>
          <button class="drawer-close" title="关闭" @click="showDecisionGuideModal = false">×</button>
        </view>
        <scroll-view scroll-y class="decision-guide-body">
          <view class="decision-level-grid">
            <view class="decision-level-card high">
              <text class="decision-level-title">高可信</text>
              <text>图片事实满足已审核正式规则；规则绑定已校验现行条文。结论和风险等级来自规则，整改来自审核规则模板。</text>
            </view>
            <view class="decision-level-card medium">
              <text class="decision-level-title">中可信</text>
              <text>未满足正式规则全部条件，但找到可参考的本地现行条文。AI 补充风险、后果和整改，条文适用性在结尾复核。</text>
            </view>
            <view class="decision-level-card low">
              <text class="decision-level-title">低可信</text>
              <text>未找到正式规则或适用条文。AI 仍生成完整分析与可选报告草稿，但不能编造法规或形成重大隐患正式结论。</text>
            </view>
          </view>

          <view class="decision-doc-section">
            <text class="decision-section-title">规则如何匹配</text>
            <text>系统只使用图片可见事实触发高可信。不同必备概念必须全部满足；同一概念可配置多个同义表达。排除条件优先阻断，AI 建议关键词只用于条文检索，不能单独触发高可信。</text>
          </view>
          <view class="decision-doc-section">
            <text class="decision-section-title">条文适用程度</text>
            <text>直接依据：条文包含明确禁止、必须或检查要求，且对象与现场一致。一般参考：关键词相关但尚无正式规则确认。补充依据：处罚或法律责任条款。场景冲突条文会被排除。</text>
          </view>
          <view class="decision-doc-section">
            <text class="decision-section-title">报告与人工复核</text>
            <text>所有安全生产业务图片都可以选择生成报告。人工复核提示放在结尾，用于确认条文适用性和补充现场证据，不会替代风险分析、可能后果和整改建议。</text>
          </view>

          <view v-if="activeDecisionData" class="current-decision-section">
            <view class="current-decision-head">
              <text class="decision-section-title">本次判定详情</text>
              <text class="assessment-tag" :class="confidenceClass(activeDecisionData.confidence_level)">{{ confidenceText(activeDecisionData.confidence_level) }}</text>
            </view>
            <view class="decision-source-grid">
              <view><text>结论来源</text><text>{{ conclusionSourceText(activeDecisionData) }}</text></view>
              <view><text>法规来源</text><text>{{ basisSourceText(activeDecisionData) }}</text></view>
              <view><text>整改来源</text><text>{{ suggestionSourceText(activeDecisionData) }}</text></view>
              <view><text>报告状态</text><text>{{ activeDecisionData.report_allowed === false ? '不允许生成' : '可选生成' }}</text></view>
            </view>
            <text v-if="activeDecisionData.basis_notice" class="current-basis-notice">{{ activeDecisionData.basis_notice }}</text>

            <view v-if="activeDecisionDiagnostics.length" class="diagnostic-list">
              <text class="decision-subsection-title">规则匹配诊断</text>
              <view v-for="diagnostic in activeDecisionDiagnostics.slice(0, 5)" :key="diagnostic.image_id + '-' + diagnostic.rule_id" class="diagnostic-item" :class="{ matched: diagnostic.matched }">
                <view class="diagnostic-head">
                  <text>{{ diagnostic.rule_name }}</text>
                  <text>{{ diagnostic.matched ? '已命中' : '未命中' }}</text>
                </view>
                <text>{{ diagnostic.reason }}</text>
                <text>证据模式：{{ evidenceModeText(diagnostic.evidence_mode) }} · 条款类型：{{ diagnostic.clause_type || '现场直接义务' }}</text>
                <text v-if="diagnostic.matched_terms?.length">命中必备关键词：{{ diagnostic.matched_terms.join('、') }}</text>
                <text v-if="diagnostic.missing_required_groups?.length" class="diagnostic-warning">未命中必备关键词：{{ diagnostic.missing_required_groups.join('；') }}</text>
                <text v-if="diagnostic.excluded_terms?.length" class="diagnostic-warning">命中排除关键词：{{ diagnostic.excluded_terms.join('、') }}</text>
                <text v-if="diagnostic.inferred_terms?.length">受控归一化：{{ diagnostic.inferred_terms.join('、') }}</text>
                <text v-if="diagnostic.missing_evidence?.length" class="diagnostic-warning">还需补充：{{ diagnostic.missing_evidence.join('；') }}</text>
                <text v-if="diagnostic.matched && diagnostic.evidence_mode !== 'image_only'" class="diagnostic-warning">为什么不是高可信：规则虽已命中，但该证据模式不能仅凭图片形成高可信结论。</text>
              </view>
            </view>

            <view v-if="activeDecisionRefs.length" class="diagnostic-list">
              <text class="decision-subsection-title">条文适用性</text>
              <view v-for="ref in activeDecisionRefs.slice(0, 5)" :key="ref.knowledge_clause_id || formatKnowledgeRefTitle(ref)" class="diagnostic-item clause-item">
                <view class="diagnostic-head">
                  <text>{{ formatKnowledgeRefTitle(ref) }}</text>
                  <text>{{ clauseApplicabilityText(ref.applicability_level) }}</text>
                </view>
                <text>{{ ref.applicability_notice || '条文与现场关键词相关，需结合现场确认适用性。' }}</text>
                <text>依据类型：{{ ref.basis_type === 'supporting' ? '补充依据' : '主依据/检索参考' }} · 条款类型：{{ ref.clause_type || '未标注' }}<text v-if="ref.source_page_no"> · 原页 {{ ref.source_page_no }}</text></text>
              </view>
            </view>
          </view>
          <view v-else class="decision-empty">完成一次图片分析后，可在这里查看本次规则命中和条文适用详情。</view>
        </scroll-view>
      </view>
    </view>

    <!-- 企业信息弹窗：重构为专业表单风格 -->
    <view v-if="showEnterpriseModal && user.role !== 'admin'" class="form-modal-mask drawer-mask" @click="showEnterpriseModal = false">
      <view class="form-modal-content drawer-panel" @click.stop="">
        <!-- 弹窗头部：带返回按钮 -->
        <view class="form-header">
          <text class="header-title">企业基础信息</text>
          <button class="drawer-close" title="关闭" @click="showEnterpriseModal = false">×</button>
        </view>

        <!-- 表单主体：滚动区域 -->
        <scroll-view scroll-y class="form-body">
          <view class="drawer-intro">企业档案由管理员维护；检查员在此只读查看报告所使用的基础信息。</view>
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
                  {{ enterpriseForm.region || '未填写所属区域' }}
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
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.industry }">{{ enterpriseForm.industry || '未填写所属行业' }}</view>
              </picker>
            </view>
            <view class="form-item">
              <view class="item-label">
                <text>企业类型</text>
              </view>
              <picker class="picker-container" disabled :range="enterpriseTypeOptions" @change="changeEnterpriseType">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.enterprise_type }">{{ enterpriseForm.enterprise_type || '未填写企业类型' }}</view>
              </picker>
            </view>
            <view class="form-item border-none">
              <view class="item-label">
                <text>企业规模</text>
              </view>
              <picker class="picker-container" disabled :range="scaleOptions" @change="changeEnterpriseScale">
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.scale }">{{ enterpriseForm.scale || '未填写企业规模' }}</view>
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
                <view class="picker-value" :class="{ 'placeholder': !enterpriseForm.inspection_date }">{{ enterpriseForm.inspection_date || '未填写排查日期' }}</view>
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

      </view>
    </view>



    <TaskCreateDialog
      v-if="showTaskCreateDialog && user.role !== 'admin'"
      :enterprise="enterpriseForm"
      :defaults="taskCreateDefaults"
      :submitting="taskCreating"
      @close="showTaskCreateDialog = false"
      @submit="startInspectionTask"
    />

    <!-- 移动端侧边栏遮罩 -->
    <view v-if="showSidebar" class="sidebar-mask" @click="showSidebar = false"></view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { marked } from 'marked'
import { apiUrl, clearLoginSession, downloadFile, fileUrl, getAccessToken, getStoredUser, request, requestTask, uploadFile } from '../../common/api-config'
import InspectorSidebar from '../../components/inspector/InspectorSidebar.vue'
import TaskCreateDialog from '../../components/inspector/TaskCreateDialog.vue'

const user = ref({})
const prompt = ref('')
const imagePath = ref('')
const messages = ref([])
const loading = ref(false)
const currentSessionId = ref(null)
const currentSessionTitle = ref('新对话')
const sessionList = ref([])
const showSidebar = ref(false)
const sidebarCollapsed = ref(false)
const lastMessageId = ref('')
const showEnterpriseModal = ref(false)
const showDecisionGuideModal = ref(false)
const decisionGuideData = ref(null)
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
const showTaskCreateDialog = ref(false)
const taskListLoading = ref(false)
const hazardImageList = ref([])
const hazardUploading = ref(false)
const hazardFailedPaths = ref([])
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

/** Markdown 渲染缓存，避免长历史消息在每次响应式更新时重复解析。 */
const markdownCache = new Map()

/**
 * 安全渲染 AI Markdown 回复。
 * 先转义原始 HTML，再交给 marked 解析，防止模型输出脚本或任意标签。
 */
const renderMarkdown = (content) => {
  const source = String(content || '')
  if (markdownCache.has(source)) return markdownCache.get(source)
  const escaped = source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
  let html = marked.parse(escaped, { gfm: true, breaks: true })
  html = String(html).replace(/href="(?!https?:|mailto:|#)[^"]*"/gi, 'href="#"')
  if (markdownCache.size >= 80) markdownCache.delete(markdownCache.keys().next().value)
  markdownCache.set(source, html)
  return html
}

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

/** 顶部状态条使用短文案，避免重复解释占用对话空间。 */
const compactTaskSummary = computed(() => {
  if (!currentEnterpriseId.value) return '选择管理员分配的企业后查看检查任务'
  if (!currentInspectionTask.value) return '选择已有任务，或新建一次现场检查'
  if (currentInspectionTask.value.status === 'archived') return '任务已归档，仅可查看历史；恢复后可继续检查'
  const task = currentInspectionTask.value
  return `${String(task.inspection_date || '日期未填写').slice(0, 10)} · ${task.location || enterpriseForm.value.address || '地点未填写'} · 图片 ${task.image_count || 0} · 报告 ${task.report_count || 0}`
})

/** 新建任务表单默认继承企业地址，但必须由检查员确认后提交。 */
const taskCreateDefaults = computed(() => ({
  inspection_date: toDateOnly(enterpriseForm.value.inspection_date),
  location: enterpriseForm.value.address || enterpriseForm.value.region || '',
  requirement: '现场安全检查',
  remark: enterpriseForm.value.project_name || '',
}))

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
      applicability_level: ref.applicability_level || '',
      applicability_notice: ref.applicability_notice || '',
      match_keywords: Array.isArray(ref.match_keywords) ? ref.match_keywords : [],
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

/** 引用正文在对话中只保留摘要，完整快照仍进入报告和管理端。 */
const compactReferenceContent = (value) => {
  const text = String(value || '条款内容为空').replace(/\s+/g, ' ').trim()
  return text.length > 150 ? `${text.slice(0, 150)}...` : text
}

/** 将分析项与前一条用户消息中的图片按顺序对应。 */
const resultImageFor = (messageIndex, itemIndex) => {
  for (let index = Number(messageIndex) - 1; index >= 0; index -= 1) {
    const message = messages.value[index]
    if (message?.role !== 'user') continue
    if (Array.isArray(message.images) && message.images[itemIndex]) return message.images[itemIndex].url
    if (itemIndex === 0 && message.image) return message.image
    return ''
  }
  return ''
}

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
  confidence_counts: data.confidence_counts || {},
  rule_match_diagnostics: Array.isArray(data.rule_match_diagnostics) ? data.rule_match_diagnostics : [],
  matching_explanation: data.matching_explanation || '',
  source_trace: data.source_trace && typeof data.source_trace === 'object' ? data.source_trace : {},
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

const evidenceModeText = (mode) => ({
  image_only: '仅凭图片可判断',
  image_plus_context: '图片 + 现场上下文',
  image_plus_record: '图片 + 台账/记录',
  image_plus_measurement: '图片 + 量测/检测',
  manual_review: '仅人工复核',
}[String(mode || 'manual_review')] || '仅人工复核')

const evidenceText = (status) => {
  const map = {
    sufficient: '充分',
    partial: '部分充分',
    insufficient: '不足',
    not_applicable: '不适用',
  }
  return map[String(status || 'insufficient')] || '不足'
}

/**
 * 统一旧版低可信结果的展示语义。
 * 历史记录可能同时保存 ai_fallback 与旧版候选规则，不能再把候选项展示成正式命中依据。
 */
const normalizeLegacyFallbackResult = (data) => {
  if (!data || String(data.analysis_basis_type || '') !== 'ai_fallback') return data
  const normalizeItem = (item = {}) => {
    const itemBasisType = String(item.analysis_basis_type || data.analysis_basis_type || '')
    if (itemBasisType !== 'ai_fallback') return item
    const description = String(item.hazard_description || '')
      .replace(/(?:^|[；。]\s*)命中规则[：:].*?(?=[；。]|$)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
    return {
      ...item,
      hazard_description: description || '当前未命中本地启用规则或适用条文，需结合现场资料人工复核。',
      hazard_level: ['重大隐患', '疑似重大隐患'].includes(String(item.hazard_level || '')) ? '需人工复核' : (item.hazard_level || '需人工复核'),
      basis: '未命中本地启用规则或适用条文，以下结论为 AI 事实分析，需人工复核。',
      matched_rules: [],
      legal_refs: [],
    }
  }
  return {
    ...data,
    hazard_level: ['重大隐患', '疑似重大隐患'].includes(String(data.hazard_level || '')) ? '需人工复核' : (data.hazard_level || '需人工复核'),
    basis: data.mode === 'single' ? '未命中本地启用规则或适用条文，以下结论为 AI 事实分析，需人工复核。' : data.basis,
    matched_rules: [],
    legal_refs: [],
    reference_standards: [],
    items: Array.isArray(data.items) ? data.items.map(normalizeItem) : data.items,
  }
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
        return normalizeLegacyFallbackResult(attachAssessmentFields({
          mode: 'multi',
          items: data.items,
          reference_standards: Array.isArray(data.reference_standards) ? data.reference_standards : [],
          comprehensive_opinion: data.comprehensive_opinion || null,
        }, data))
      }
      if (data.hazard_description) {
        return normalizeLegacyFallbackResult(attachAssessmentFields({
          mode: 'single',
          hazard_description: data.hazard_description,
          basis: data.basis || '',
          suggestion: data.suggestion || '',
          reference_standards: Array.isArray(data.reference_standards) ? data.reference_standards : [],
          comprehensive_opinion: data.comprehensive_opinion || null,
        }, data))
      }
    }
  } catch (e) {
    // 解析失败则视为普通文本
  }
  return null
}

/** 获取最近一次结构化分析结果。 */
const latestDecisionData = computed(() => {
  for (let index = messages.value.length - 1; index >= 0; index -= 1) {
    const data = parseStructuredData(messages.value[index]?.content)
    if (data) return data
  }
  return null
})

const activeDecisionData = computed(() => decisionGuideData.value || latestDecisionData.value)
const activeDecisionDiagnostics = computed(() => activeDecisionData.value?.rule_match_diagnostics || [])
const activeDecisionRefs = computed(() => {
  const data = activeDecisionData.value
  if (!data) return []
  if (Array.isArray(data.legal_refs) && data.legal_refs.length) return data.legal_refs
  return (data.items || []).flatMap((item) => item.legal_refs || [])
})

/** 打开规则说明；从结果卡进入时固定展示该次分析快照。 */
const openDecisionGuide = (data = null) => {
  decisionGuideData.value = data || latestDecisionData.value
  showDecisionGuideModal.value = true
}

const clauseApplicabilityText = (level) => ({
  high: '直接依据',
  medium: '一般参考',
  supporting: '补充依据',
  conflict: '场景冲突',
}[String(level || 'medium')] || '一般参考')

const conclusionSourceText = (data = {}) => ({
  local_rule: '已审核正式规则',
  local_clause: '本地条文参考 + AI 分析',
  ai_fallback: 'AI 可见事实分析',
  non_business: '非业务场景门控',
}[data.analysis_basis_type] || '待确认')

const basisSourceText = (data = {}) => data.analysis_basis_type === 'local_rule'
  ? '规则绑定的已校验条文'
  : (data.analysis_basis_type === 'local_clause' ? '关键词检索的本地现行条文' : '未找到本地依据')

const suggestionSourceText = (data = {}) => data.analysis_basis_type === 'local_rule'
  ? '管理员审核的规则整改模板'
  : ((data.items || []).some((item) => item.ai_advisory_used) ? 'AI 补充整改建议' : '系统保守建议')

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
  confidence_counts: data.confidence_counts || {},
  source_trace: data.source_trace && typeof data.source_trace === 'object' ? data.source_trace : {},
})

/** 报告提示文案，帮助检查员理解不同可信度的边界 */
const reportHintText = (data = {}) => {
  const level = String(data.confidence_level || '')
  if (level === 'high') return '本次结果命中本地启用规则和已校验条文，可作为高可信初判，正式报告仍需人工确认。'
  if (level === 'medium') {
    return Number(data.confidence_counts?.high || 0) > 0
      ? '本次包含规则命中和法规参考，整体按较低可信度标记；未命中规则的图片必须人工复核。'
      : '本次仅命中本地法规条文，未命中正式规则；允许生成报告，但必须人工复核。'
  }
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
      ? (Number(data.confidence_counts?.high || 0) > 0
        ? '当前结果同时包含规则命中和法规参考，整体按中可信处理。未命中正式规则的图片仍需人工复核，确认生成报告？'
        : '当前结果仅命中本地法规条文，未命中正式隐患规则。生成报告后会明确标记“本地法规参考，需人工复核”。确认继续？')
      : '确认基于当前分析结果生成正式报告？')
  uni.showModal({
    title: modalTitle,
    content: modalContent,
    confirmText: '确认生成',
    cancelText: '取消',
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
  if (msg.wordPath || msg.pdfPath) {
    uni.showToast({ title: '正式报告已生成；如需调整，请退回复核后重新编辑', icon: 'none' })
    return
  }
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
    return
  }
  if (hazardUploading.value) return
  uni.chooseImage({
    count: 9,
    success: async (res) => {
      const files = res.tempFilePaths || []
      if (!files.length) return
      hazardFailedPaths.value = []
      const uploadedIds = await uploadHazardImages(files)
      if (!uploadedIds.length) return
      selectedHazardIds.value = Array.from(new Set([
        ...selectedHazardIds.value.map(Number),
        ...uploadedIds.map(Number),
      ]))
      uni.showToast({ title: '已添加 ' + uploadedIds.length + ' 张图片，可补充描述后发送', icon: 'none' })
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
      // 上传只加入待发送附件，分析必须由检查员主动发送。
    }
  } finally {
    uni.hideLoading()
    hazardUploading.value = false
  }

  return uploadedIds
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
  uni.showToast({ title: '企业与任务已刷新', icon: 'none' })
}

/** 打开任务创建表单，不再通过单击直接生成空任务。 */
const openTaskCreateDialog = () => {
  if (!currentEnterpriseId.value) {
    showSidebar.value = true
    uni.showToast({ title: '请先选择负责企业', icon: 'none' })
    return
  }
  showTaskCreateDialog.value = true
}

/** 切换归档显示时立即重新请求，避免开关状态和列表内容不一致。 */
const toggleArchivedTasks = async () => {
  showArchivedTasks.value = !showArchivedTasks.value
  await fetchInspectionTasks()
}

const openEnterpriseModal = () => {
  showSidebar.value = true
  showEnterpriseModal.value = true
  if (!currentEnterpriseId.value) {
    uni.showToast({ title: '请先在左侧栏选择管理员分配的企业', icon: 'none' })
  }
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
  showEnterpriseModal.value = false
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
  if (taskListLoading.value) return Promise.resolve()
  taskListLoading.value = true
  const payload = { limit: 100, include_archived: showArchivedTasks.value }
  if (currentEnterpriseId.value) payload.enterprise_id = currentEnterpriseId.value
  return request({
    url: apiUrl('/api/inspection-tasks/list'),
    method: 'POST',
    data: payload,
  }).then((res) => {
    if (!res.data?.success) {
      uni.showToast({ title: res.data?.message || '任务加载失败', icon: 'none' })
      return
    }
    inspectionTaskList.value = res.data.data || []
  }).catch(() => {
    uni.showToast({ title: '任务加载失败，请检查网络', icon: 'none' })
  }).finally(() => {
    taskListLoading.value = false
  })
}

const toggleTaskArchive = async (task) => {
  if (!task?.id) return
  const archived = task.status === 'archived'
  uni.showModal({
    title: archived ? '恢复任务' : '归档任务',
    content: archived ? '恢复后可继续在该任务下上传图片、对话和生成报告。确认恢复？' : '归档后该任务只保留历史记录，暂时不能继续上传图片和发起分析。确认归档？',
    confirmText: archived ? '确认恢复' : '确认归档',
    cancelText: '取消',
    success: async (modalRes) => {
      if (!modalRes.confirm) return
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
    },
  })
}

const saveEnterpriseInfo = () => {
  uni.showToast({ title: '检查员不能维护企业档案，请联系管理员处理', icon: 'none' })
}

/** 创建新的检查任务，新上传图片会自动归档到该任务 */
const startInspectionTask = async (draft = {}) => {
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
        inspection_date: toDateOnly(draft.inspection_date || enterpriseForm.value.inspection_date),
        location: String(draft.location || '').trim(),
        requirement: String(draft.requirement || '').trim(),
        remark: String(draft.remark || '').trim(),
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
          showEnterpriseModal.value = false
      showTaskCreateDialog.value = false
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
    confirmText: '确认删除',
    cancelText: '取消',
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

const toggleSidebarVisibility = () => {
  const width = Number(uni.getSystemInfoSync().windowWidth || 0)
  if (width <= 820) {
    showSidebar.value = true
    return
  }
  sidebarCollapsed.value = false
}

/** 输入区直接选择图片，上传成功后立即进入当前任务分析。 */
const handlePickImage = () => {
  if (loading.value || hazardUploading.value) return
  if (!canUseCurrentTask.value || !currentInspectionTask.value?.id) {
    uni.showToast({ title: currentInspectionTask.value ? '任务已归档，恢复后才能继续上传图片' : '请先选择企业并创建检查任务', icon: 'none' })
    return
  }
  pickHazardImages()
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
  background: #e7e7e9;
  border-color: #d7d8db;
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
  background-color: #e7e7e9;
  color: #44464d;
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
  color: #66686f;
  background: #f0f0f1;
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
  background: #55575e;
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
  width: min(620px, calc(100% - 48px));
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin: 15vh auto 0;
  padding: 0;
  text-align: left;
}

.welcome-kicker {
  display: inline-flex;
  padding: 5px 9px;
  border-radius: 4px;
  background: #d9dade;
  color: #191a23;
  font-size: 11px;
  font-weight: 700;
}

.welcome-title {
  max-width: 680px;
  margin-top: 16px;
  color: #191a23;
  font-size: 26px;
  font-weight: 750;
  line-height: 1.35;
}

.welcome-description {
  margin-top: 10px;
  color: #676a73;
  font-size: 12px;
  line-height: 1.7;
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
  border: 1px solid #e0e1e3;
  border-radius: 10px;
}

.assessment-panel.blocked {
  background: #efeff0;
  border-color: #d8d9dc;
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
  background: #e7e8ea;
  color: #3f4147;
  font-weight: 700;
}

.assessment-status.scene-unrelated,
.assessment-status.scene-non_business,
.assessment-status.scene-irrelevant {
  background: #e8e8ea;
  color: #585a61;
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
  color: #404249;
}

.assessment-hint {
  color: #475569;
}

.assessment-block {
  color: #62646b;
}

.confidence-high {
  background: #e5e6e8;
  color: #3f4147;
}

.confidence-medium {
  background: #eeeeef;
  color: #66686f;
}

.confidence-low {
  background: #e8e8ea;
  color: #73757c;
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
  background: #eeeeef;
  color: #3f4147;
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
  color: #45474e;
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
  background: #e5e6e8;
  color: #3f4147;
}
.trust-chip.medium {
  background: #eeeeef;
  color: #66686f;
}
.trust-chip.low {
  background: #e8e8ea;
  color: #73757c;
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

/* 检查员工作区 2026 收口版：固定三段布局，避免历史内容挤压输入区。 */
.app-container { background: #f2f4f6; color: #222831; }
.main-content { min-width: 0; background: #f4f6f8; }
.header { height: 64px; padding: 0 20px; background: #fff; border-bottom-color: #e1e5e9; }
.header-context { min-width: 0; flex: 1; display: flex; flex-direction: column; justify-content: center; }
.header-eyebrow { color: #7c8793; font-size: 10px; line-height: 1.4; }
.header-title-row { min-width: 0; display: flex; align-items: center; gap: 8px; }
.header-title { flex: initial; overflow: hidden; text-align: left; white-space: nowrap; text-overflow: ellipsis; font-size: 14px; }
.header-status { padding: 2px 7px; border-radius: 4px; background: #e5e6e8; color: #505259; font-size: 9px; }
.header-status.archived { background: #eeeef0; color: #737b85; }
.header-btns { display: flex; align-items: center; gap: 7px; }
.header-text-button, .header-icon-button { height: 32px; margin: 0; padding: 0 10px; border: 1px solid #d9dee4; border-radius: 6px; background: #fff; color: #4e5864; font-size: 11px; line-height: 30px; }
.header-text-button::after, .header-icon-button::after { border: 0; }
.header-icon-button { display: none; width: 34px; padding: 0; font-size: 16px; }
.task-context-strip { min-height: 46px; display: flex; align-items: center; gap: 10px; padding: 7px 20px; border-bottom: 1px solid #e2e6ea; background: #fafbfb; box-sizing: border-box; }
.task-context-strip.empty { background: #f0f0f1; }
.task-context-strip.archived { background: #f3f3f4; }
.context-indicator { width: 4px; height: 26px; flex: 0 0 4px; border-radius: 2px; background: #55575e; }
.task-context-strip.empty .context-indicator { background: #85878e; }
.task-context-strip.archived .context-indicator { background: #8a9199; }
.context-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.context-title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; font-weight: 650; }
.context-description { margin-top: 2px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #7c8792; font-size: 9px; }
.context-trust { display: flex; align-items: center; gap: 4px; color: #7b8590; font-size: 9px; }
.trust-dot { width: 6px; height: 6px; margin-left: 6px; border-radius: 50%; }
.trust-dot.high { background: #44464d; }.trust-dot.medium { background: #83858c; }.trust-dot.low { background: #7d7f86; }
.chat-flow-container { background: #f4f6f8; }
.chat-flow { box-sizing: border-box; }
.message-wrapper { max-width: 1040px; margin: 0 auto; padding: 14px 28px; }
.message-user .message-bubble { max-width: 72%; border: 0; border-radius: 7px; background: #e5ebe8; box-shadow: none; }
.message-ai .message-bubble { max-width: calc(100% - 44px); border: 1px solid #e0e4e8; border-radius: 7px; background: #fff; box-shadow: 0 1px 2px rgba(31, 38, 45, .04); }
.report-bubble { width: 100%; padding: 0 !important; overflow: hidden; }
.structured-result { padding: 0; }
.struct-header { padding: 14px 16px; border-bottom: 1px solid #e6e9ed; background: #fafbfc; }
.assessment-panel { margin: 14px 16px 8px; border: 1px solid #dde3e7; border-radius: 6px; background: #f8faf9; }
.assessment-tags { gap: 6px; }
.assessment-tag { border-radius: 4px; }
.fact-chip, .rule-chip { border-radius: 4px; }
.struct-list { display: grid; gap: 10px; padding: 8px 16px 14px; }
.struct-card { margin: 0; overflow: hidden; border: 1px solid #dfe4e8; border-radius: 6px; background: #fff; }
.struct-card-head { display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-bottom: 1px solid #e6e9ed; background: #f8f9fa; }
.struct-card-image { width: 72px; height: 54px; flex: 0 0 72px; border-radius: 5px; background: #e8ebee; }
.struct-card-title-copy { min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.struct-heading { font-size: 13px; }
.struct-item-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.item-tag { padding: 2px 6px; border-radius: 4px; background: #eceff2; color: #59636e; font-size: 9px; }
.item-tag.confidence-high { background: #e3e4e6; color: #42444a; }
.item-tag.confidence-medium { background: #e9e9eb; color: #5f6168; }
.item-tag.confidence-low { background: #e7e7e9; color: #62646b; }
.struct-card .struct-section { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 10px; padding: 10px 12px; }
.struct-card .struct-section + .struct-section { border-top: 1px solid #edf0f2; }
.struct-label { color: #58626d; font-size: 10px; }
.struct-value { color: #313942; font-size: 11px; line-height: 1.75; }
.reference-panel.compact { margin: 0 16px 14px; border-radius: 6px; background: #fafafa; }
.reference-panel.compact .reference-item { padding: 9px 11px; }
.reference-panel.compact .reference-content { color: #69737e; font-size: 10px; line-height: 1.6; }
.struct-actions { padding: 0 16px 14px; }
.file-links { display: flex; gap: 8px; padding: 0 16px 16px; }
.file-link { height: 32px; margin: 0; padding: 0 12px; border: 1px solid #cfd6dc; border-radius: 5px; background: #fff; color: #3d4954; font-size: 10px; line-height: 30px; }
.file-link::after { border: 0; }
.welcome-guide { max-width: 760px; margin: 12vh auto 0; }
.welcome-title { font-size: 18px; }
.input-container { flex: 0 0 auto; padding: 9px 24px 14px; background: linear-gradient(to bottom, rgba(244,246,248,0), #f4f6f8 20%); }
.input-wrapper { width: min(920px, 100%); margin: 0 auto; padding: 8px 10px; border: 1px solid #ccd3d9; border-radius: 7px; background: #fff; box-shadow: 0 7px 22px rgba(25, 33, 41, .08); }
.chat-input { min-height: 52px; max-height: 112px; padding: 5px 4px; font-size: 12px; line-height: 1.6; }
.input-toolbar { margin-top: 5px; }
.attachment-btn, .model-selector { height: 32px; border-radius: 5px; }
.send-btn { width: 72px; height: 34px; border-radius: 5px; background: #303137; font-size: 11px; line-height: 34px; }
.selected-preview { margin-bottom: 7px; }
.selected-preview-item { min-width: 154px; border-radius: 5px; }
.form-modal-mask.drawer-mask { align-items: stretch; justify-content: flex-end; padding: 0; background: rgba(22, 28, 34, .32); }
.form-modal-content.drawer-panel { width: min(620px, 92vw); max-width: none; height: 100vh; max-height: none; border-radius: 0; box-shadow: -12px 0 34px rgba(20, 28, 36, .14); }
.form-header { min-height: 62px; padding: 0 18px; }
.drawer-close { width: 32px; height: 32px; margin: 0 0 0 auto; padding: 0; border: 0; border-radius: 6px; background: #eff1f3; color: #5e6873; line-height: 32px; }
.drawer-close::after { border: 0; }
.drawer-subtitle { display: block; margin-top: 3px; color: #808a95; font-size: 10px; }
.drawer-intro { margin: 14px 16px 0; padding: 10px 12px; border-left: 3px solid #66686f; background: #eeeeef; color: #65706c; font-size: 10px; line-height: 1.6; }
.form-body { padding-bottom: 18px; }
.form-section { margin: 14px 16px 0; border-radius: 6px; }
.picker-container[disabled], .item-input[disabled], .item-textarea[disabled] { opacity: 1; color: #303840; background: #f8f9fa; }
.image-drawer { width: min(760px, 94vw) !important; }
.hazard-toolbar { padding: 12px 16px; }
.hazard-body { padding: 0 16px 18px; }
.hazard-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.hazard-item { border-radius: 6px; }
.hazard-select { width: 22px; height: 22px; }
.mobile-sidebar-backdrop { display: none; }
.sidebar-mask { display: none !important; }
.admin-session-sidebar { width: 250px; flex: 0 0 250px; display: flex; flex-direction: column; padding: 14px; border-right: 1px solid #e0e4e8; background: #f5f6f8; box-sizing: border-box; }
.admin-session-brand { margin-bottom: 12px; font-size: 15px; font-weight: 700; }
.admin-new-chat { width: 100%; height: 36px; margin: 0 0 10px; border: 1px solid #d7dce2; border-radius: 6px; background: #fff; font-size: 11px; line-height: 36px; }
.admin-session-list { min-height: 0; flex: 1; }
.admin-session-item { display: flex; justify-content: space-between; gap: 8px; padding: 9px 7px; border-radius: 5px; color: #4d5762; font-size: 10px; }

@media (max-width: 820px) {
  .mobile-sidebar-backdrop { position: fixed; inset: 0; z-index: 4100; display: block; background: rgba(21, 27, 33, .34); }
  .header { height: 58px; padding: 0 12px; }
  .header-icon-button { display: block; margin-right: 9px; }
  .header-btns .header-text-button:first-child { display: none; }
  .task-context-strip { padding: 7px 12px; }
  .context-trust { display: none; }
  .message-wrapper { padding: 10px 12px; }
  .message-user .message-bubble { max-width: 86%; }
  .message-ai { gap: 6px; }
  .ai-avatar { width: 26px; height: 26px; flex: 0 0 26px; }
  .message-ai .message-bubble { max-width: calc(100% - 32px); }
  .input-container { padding: 7px 9px 9px; }
  .input-wrapper { width: 100%; }
  .model-code-text { display: none; }
  .struct-card .struct-section { grid-template-columns: 1fr; gap: 5px; }
  .hazard-grid { grid-template-columns: 1fr; }
}

/* Positivus 参考主题：保留业务密度，用高对比和荧光绿建立清晰层级。 */
.app-container { background: #f3f3f3; color: #191a23; }
.main-content, .chat-flow-container { background: #f3f3f3; }
.header { height: 70px; padding: 0 24px; border-bottom: 2px solid #191a23; background: #fff; }
.header-eyebrow { color: #6b6d75; font-size: 10px; font-weight: 600; }
.header-title { color: #191a23; font-size: 17px; font-weight: 750; }
.header-status { border: 1px solid #191a23; border-radius: 4px; background: #d9dade; color: #191a23; font-weight: 700; }
.header-status.archived { background: #e8e8e8; color: #555861; }
.header-text-button, .header-icon-button { border: 1.5px solid #191a23; border-radius: 6px; background: #fff; color: #191a23; font-weight: 650; }
.header-text-button:hover, .header-icon-button:hover { background: #d9dade; }
.task-context-strip { min-height: 54px; padding: 8px 24px; border-bottom: 1.5px solid #191a23; background: #fff; }
.task-context-strip.empty { background: #ededee; }
.task-context-strip.archived { background: #ededed; }
.context-indicator { width: 7px; height: 30px; flex-basis: 7px; border: 1px solid #191a23; border-radius: 2px; background: #d9dade; }
.task-context-strip.empty .context-indicator { background: #d5d6d9; }
.task-context-strip.archived .context-indicator { background: #b8bbc1; }
.context-title { color: #191a23; font-size: 13px; font-weight: 750; }
.context-description { color: #696c74; font-size: 10px; }
.context-trust { color: #555861; font-weight: 600; }
.message-user .message-bubble { border: 1.5px solid #191a23; background: #d9dade; color: #191a23; }
.message-ai .message-bubble { border: 1.5px solid #191a23; background: #fff; box-shadow: 3px 3px 0 rgba(25, 26, 35, .14); }
.ai-avatar, .user-avatar-mini { border: 1px solid #191a23; border-radius: 6px; background: #191a23; color: #fff; }
.struct-header { border-bottom: 1.5px solid #191a23; background: #191a23; color: #fff; }
.struct-title, .struct-subtitle { color: #fff; }
.assessment-panel { border: 1.5px solid #191a23; background: #ededee; }
.struct-card { border: 1.5px solid #191a23; }
.struct-card-head { border-bottom: 1px solid #191a23; background: #f3f3f3; }
.struct-card-image { border: 1px solid #191a23; }
.struct-card .struct-section + .struct-section { border-top-color: #d5d5d5; }
.reference-panel.compact { border: 1px solid #191a23; background: #f3f3f3; }
.file-link, .mini-btn { border-color: #191a23; color: #191a23; }
.save-btn { border: 1px solid #191a23; background: #d9dade; color: #191a23; }
.input-container { padding: 12px 24px 18px; background: #f3f3f3; }
.input-wrapper { border: 1.5px solid #191a23; border-radius: 8px; box-shadow: 5px 5px 0 #191a23; }
.input-wrapper.disabled { border-color: #a8a8ab; background: #fafafa; box-shadow: 4px 4px 0 #d4d4d6; }
.chat-input { color: #191a23; }
.attachment-btn, .model-selector { border: 1px solid #191a23; background: #fff; color: #191a23; }
.attachment-btn:hover, .model-selector:hover { background: #e2e3e5; }
.send-btn { border: 1px solid #191a23; background: #d9dade; color: #191a23; font-weight: 750; }
.send-btn[disabled] { border-color: #b8b8bb; background: #e7e7e8; color: #8a8b91; }
.selected-preview-item { border: 1px solid #191a23; background: #ededee; }
.drawer-intro { border-left-color: #191a23; background: #e4e5e7; color: #383a41; }

@media (max-width: 820px) {
  .header { height: 60px; padding: 0 12px; }
  .task-context-strip { padding: 7px 12px; }
  .welcome-guide { width: calc(100% - 36px); margin-top: 12vh; }
  .welcome-title { font-size: 22px; }
  .input-container { padding: 8px 10px 12px; }
  .input-wrapper { box-shadow: 3px 3px 0 #191a23; }
}

/* Horizon AI 参考布局：黑白灰分区、统一对话宽度和清晰输入层。 */
.app-container { background: #e9eaec; color: #202126; }
.main-content { background: #f5f5f6; }
.header { height: 68px; border-bottom: 1px solid #d5d6d9; background: #fff; }
.header-eyebrow { color: #85878e; }
.header-title { color: #25262b; font-size: 16px; }
.header-status, .header-status.archived { border-color: #b9bbc0; background: #e3e4e6; color: #45474e; }
.header-text-button, .header-icon-button { border-color: #c6c8cc; background: #f8f8f9; color: #35363c; }
.header-text-button:hover, .header-icon-button:hover { background: #e3e4e6; }
.task-context-strip, .task-context-strip.empty, .task-context-strip.archived { border-bottom-color: #d2d3d6; background: #ececef; }
.context-indicator, .task-context-strip.empty .context-indicator, .task-context-strip.archived .context-indicator { border-color: #777980; background: #a7a9ae; }
.context-title { color: #303137; }
.trust-dot.high { background: #34353b; }
.trust-dot.medium { background: #7b7d84; }
.trust-dot.low { background: #b9bbc0; }
.chat-flow-container { background: #f5f5f6; }
.message-wrapper { max-width: 940px; padding: 18px 22px; }
.message-user { justify-content: flex-end; gap: 10px; }
.message-user .message-bubble { max-width: 70%; border-color: #c5c7cb; background: #e2e3e5; color: #25262b; box-shadow: none; }
.message-ai { align-items: flex-start; gap: 10px; }
.message-ai .message-bubble { max-width: calc(100% - 44px); border-color: #c4c6ca; background: #fff; box-shadow: 4px 5px 0 rgba(35, 36, 41, .12); }
.ai-avatar, .user-avatar-mini { border-color: #2d2e33; background: #2d2e33; }
.struct-header { border-bottom-color: #3c3d43; background: #303137; }
.assessment-panel { border-color: #bfc1c5; background: #ededee; }
.assessment-panel.blocked { background: #e4e4e6; }
.assessment-tag, .fact-chip, .rule-chip, .item-tag { border-color: #c7c8cc; background: #e1e2e4; color: #3e4046; }
.confidence-high, .confidence-medium, .confidence-low,
.item-tag.confidence-high, .item-tag.confidence-medium, .item-tag.confidence-low { background: #dedfe1; color: #383a40; }
.struct-card { border-color: #c1c3c7; }
.struct-card-head { border-bottom-color: #c9cacf; background: #ececef; }
.reference-panel.compact { border-color: #c5c7ca; background: #eeeeef; }
.struct-actions { justify-content: flex-end; gap: 8px; }
.struct-actions .mini-btn { margin: 0; }
.save-btn { border-color: #2d2e33; background: #2d2e33; color: #fff; }
.file-links { justify-content: flex-end; }
.input-container { padding: 12px 24px 18px; background: #f5f5f6; }
.input-wrapper { width: min(900px, 100%); border-color: #b8bac0; background: #fff; box-shadow: 6px 7px 0 rgba(37, 38, 43, .22); }
.input-wrapper.disabled { border-color: #d0d1d4; background: #f2f2f3; box-shadow: 4px 5px 0 rgba(80, 81, 87, .12); }
.attachment-btn, .model-selector { border-color: #bfc1c5; background: #eeeeef; color: #34353a; }
.attachment-btn:hover, .model-selector:hover { background: #dedfe1; }
.send-btn { min-width: 72px; border-color: #2b2c31; background: #2b2c31; color: #fff; }
.send-btn[disabled] { border-color: #c7c8cc; background: #dfe0e2; color: #92949a; }
.selected-preview-item { border-color: #c2c4c8; background: #ededee; }
.welcome-kicker { background: #d9dade; color: #33343a; }
.welcome-title { color: #292a2f; }
.drawer-intro { border-left-color: #76787f; background: #e4e5e7; color: #4e5057; }

@media (max-width: 820px) {
  .message-wrapper { padding: 12px 10px; }
  .message-user .message-bubble { max-width: 84%; }
  .input-container { padding: 8px 9px 10px; }
  .input-wrapper { box-shadow: 3px 4px 0 rgba(37, 38, 43, .2); }
}

/* Horizon AI 配色：中性工作底色搭配克制的紫色与青绿色强调。 */
.app-container { background: #eef1f7; color: #25262d; }
.main-content, .chat-flow-container { background: #f7f8fc; }
.header { border-bottom-color: #e3e5ee; background: #fff; }
.header-eyebrow { color: #9295a2; }
.header-title { color: #25262d; }
.header-status { border-color: #dcd7ff; background: #f0eeff; color: #5d4ed1; }
.header-status.archived { border-color: #d9dbe3; background: #eff0f3; color: #777a84; }
.header-text-button, .header-icon-button { border-color: #e0e2eb; background: #f8f9fc; color: #434550; }
.header-text-button:hover, .header-icon-button:hover { border-color: #cfc9ff; background: #f0eeff; color: #5d4ed1; }
.task-context-strip, .task-context-strip.empty, .task-context-strip.archived { border-bottom-color: #e2e4ed; background: #f3f4f9; }
.context-indicator, .task-context-strip.empty .context-indicator { border-color: #6b5ce7; background: #6b5ce7; }
.task-context-strip.archived .context-indicator { border-color: #a7a9b2; background: #a7a9b2; }
.context-title { color: #30313a; }
.context-description, .context-trust { color: #858893; }
.trust-dot.high { background: #20b8a7; }
.trust-dot.medium { background: #6b5ce7; }
.trust-dot.low { background: #aeb1ba; }
.message-user .message-bubble { border-color: #d9d4ff; background: #f0eeff; color: #302d54; }
.message-ai .message-bubble { border-color: #e3e5ee; background: #fff; box-shadow: 0 10px 26px rgba(63, 59, 112, .09); }
.ai-avatar { border-color: #6b5ce7; background: #6b5ce7; box-shadow: 0 5px 12px rgba(107, 92, 231, .22); }
.user-avatar-mini { border-color: #50525d; background: #50525d; }
.struct-header { border-bottom-color: #e5e6ee; border-left: 4px solid #6b5ce7; background: #fff; }
.struct-title { color: #2f3040; }
.struct-subtitle { color: #8e90a0; }
.assessment-panel { border-color: #dfdcfa; background: #f8f7ff; }
.assessment-panel.blocked { border-color: #e1e2e8; background: #f3f4f6; }
.assessment-tag, .fact-chip, .rule-chip, .item-tag { border-color: #e2e3eb; background: #f0f1f5; color: #555864; }
.confidence-high, .item-tag.confidence-high { border-color: #cbece7; background: #eaf8f5; color: #168b7e; }
.confidence-medium, .item-tag.confidence-medium { border-color: #dcd7ff; background: #f0eeff; color: #5d4ed1; }
.confidence-low, .item-tag.confidence-low { border-color: #e1e2e7; background: #f1f2f4; color: #777a84; }
.struct-card { border-color: #e2e4ec; background: #fff; box-shadow: 0 5px 16px rgba(63, 59, 112, .06); }
.struct-card-head { border-bottom-color: #e5e6ee; background: #f7f8fc; }
.struct-card-image { border-color: #dedfeb; }
.struct-card .struct-section + .struct-section { border-top-color: #ececf2; }
.reference-panel.compact { border-color: #e2e3eb; background: #f6f7fa; }
.reference-keyword { color: #6b5ce7; }
.edit-btn, .struct-cancel-btn, .file-link { border-color: #dedfe8; background: #f7f8fb; color: #555762; }
.save-btn { border-color: #6b5ce7; background: #6b5ce7; color: #fff; box-shadow: 0 5px 12px rgba(107, 92, 231, .2); }
.input-container { background: #f7f8fc; }
.input-wrapper { border-color: #e0e2eb; background: #fff; box-shadow: 0 12px 30px rgba(63, 59, 112, .12); }
.input-wrapper.disabled { border-color: #e5e6ec; background: #f7f8fa; box-shadow: 0 8px 20px rgba(78, 80, 94, .08); }
.attachment-btn, .model-selector { border-color: #e0e1ea; background: #f6f7fb; color: #484a55; }
.attachment-btn:hover, .model-selector:hover { border-color: #d2cdff; background: #f0eeff; color: #5d4ed1; }
.model-arrow { color: #6b5ce7; }
.send-btn { border-color: #6b5ce7; background: #6b5ce7; color: #fff; box-shadow: 0 5px 12px rgba(107, 92, 231, .22); }
.send-btn[disabled] { border-color: #dcdee6; background: #e8e9ee; color: #a2a4ad; box-shadow: none; }
.selected-preview-item { border-color: #dedbea; background: #f6f4ff; }
.welcome-kicker { background: #ece9ff; color: #5d4ed1; }
.welcome-title { color: #2e2f3a; }
.welcome-description { color: #858793; }
.drawer-intro { border-left-color: #6b5ce7; background: #f0eeff; color: #5a586b; }

/* 对话排版收口：普通问答更轻，结构化报告保持完整宽度。 */
.header { padding: 0 22px; }
.task-context-strip { padding: 8px 22px; }
.message-wrapper { max-width: 900px; padding: 20px 20px; animation: message-rise .24s ease-out both; }
.message-ai .message-bubble:not(.report-bubble) { max-width: 78%; }
.message-user .message-bubble { max-width: 64%; }
.report-bubble { max-width: 100% !important; }
.struct-list { gap: 14px; padding: 12px 18px 16px; }
.struct-card .struct-section { padding: 12px 14px; }
.reference-panel.compact { margin: 2px 18px 16px; }
.struct-actions { padding: 0 18px 16px; }
.input-wrapper { width: min(880px, 100%); transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.input-wrapper:focus-within { border-color: #c9c3ff; box-shadow: 0 15px 34px rgba(83, 73, 164, .16); transform: translateY(-1px); }
.header-text-button, .header-icon-button, .attachment-btn, .model-selector, .send-btn, .mini-btn, .file-link { transition: border-color .16s ease, background-color .16s ease, color .16s ease, box-shadow .16s ease, transform .16s ease; }
.header-text-button:hover, .attachment-btn:hover, .model-selector:hover, .mini-btn:hover, .file-link:hover { transform: translateY(-1px); }
.send-btn:hover:not([disabled]), .save-btn:hover:not([disabled]) { background: #594bd3; box-shadow: 0 7px 16px rgba(89, 75, 211, .28); transform: translateY(-1px); }
.send-btn:active:not([disabled]), .save-btn:active:not([disabled]) { transform: translateY(0); }
.struct-card { transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.struct-card:hover { border-color: #d7d3f4; box-shadow: 0 9px 22px rgba(63, 59, 112, .1); transform: translateY(-1px); }
.welcome-guide { animation: welcome-rise .32s ease-out both; }
.thinking-dot { animation: thinking-pulse 1.1s ease-in-out infinite; }
.form-modal-content.drawer-panel { animation: drawer-enter .22s ease-out both; }

@keyframes message-rise {
  from { opacity: 0; transform: translateY(7px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes welcome-rise {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes thinking-pulse {
  0%, 100% { opacity: .4; transform: scale(.88); }
  50% { opacity: 1; transform: scale(1); }
}
@keyframes drawer-enter {
  from { opacity: .65; transform: translateX(18px); }
  to { opacity: 1; transform: translateX(0); }
}

@media (max-width: 820px) {
  .header { padding: 0 12px; }
  .task-context-strip { padding: 7px 12px; }
  .message-wrapper { padding: 13px 10px; }
  .message-ai .message-bubble:not(.report-bubble) { max-width: calc(100% - 32px); }
  .message-user .message-bubble { max-width: 84%; }
}

@media (prefers-reduced-motion: reduce) {
  .message-wrapper, .welcome-guide, .thinking-dot, .form-modal-content.drawer-panel { animation: none; }
  .input-wrapper, .struct-card, .send-btn, .mini-btn, .header-text-button { transition: none; }
}


/* 2026-07 对话工作台布局重构：统一内容画布、结果卡片与底部编辑器。 */
.message-wrapper { max-width: 880px; padding: 18px 24px; }
.message-ai .message-bubble.report-bubble { width: calc(100% - 42px); max-width: calc(100% - 42px) !important; }
.structured-result { width: 100%; }
.struct-header { min-height: 52px; padding: 0 18px; border-left-width: 3px; box-sizing: border-box; }
.assessment-panel { margin: 12px 14px 4px; padding: 12px 14px; }
.assessment-tags, .fact-row, .rule-row { margin-top: 8px; gap: 5px; }
.assessment-reason, .assessment-block, .assessment-notice, .assessment-hint { margin-top: 8px; }
.struct-list { display: flex; padding: 10px 14px 14px; gap: 10px; }
.single-result-card { margin: 10px 14px 14px; padding: 0; overflow: hidden; border: 1px solid #e2e4ec; border-radius: 7px; background: #fff; box-shadow: 0 4px 14px rgba(63, 59, 112, .05); }
.single-result-card .struct-section,
.struct-card .struct-section { display: block; padding: 11px 13px; background: #fff; }
.single-result-card .struct-section + .struct-section,
.struct-card .struct-section + .struct-section { margin-top: 0; border-top: 1px solid #ececf2; }
.struct-label { margin-bottom: 5px; color: #777a86; font-size: 10px; font-weight: 650; }
.struct-value { color: #353743; font-size: 12px; line-height: 1.7; }
.struct-card { border-radius: 7px; box-shadow: 0 4px 14px rgba(63, 59, 112, .05); }
.struct-card-head { min-height: 58px; padding: 8px 12px; }
.struct-card-image { width: 64px; height: 46px; flex-basis: 64px; }
.reference-panel.compact { margin: 0 14px 12px; }
.struct-actions { padding: 0 14px 14px; }
.file-links { padding: 0 14px 14px; }

.input-container { padding: 10px 22px 16px; }
.input-wrapper { width: min(860px, 100%); padding: 9px 10px 8px; border-radius: 8px; }
.composer-main { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 10px; }
.composer-main .chat-input { min-height: 58px; height: 58px; max-height: 118px; padding: 8px 6px; }
.composer-toolbar { min-height: 38px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 7px; border-top: 1px solid #eff0f5; }
.composer-tools { min-width: 0; display: flex; align-items: center; gap: 7px; }
.attachment-btn { min-width: auto; height: 30px; padding: 0 9px; gap: 4px; border-radius: 6px; }
.tool-icon { font-size: 15px; line-height: 1; }
.model-picker { min-width: 0; }
.model-selector { width: auto; min-width: 164px; max-width: 250px; height: 30px; padding: 0 9px; justify-content: flex-start; gap: 6px; border-radius: 6px; }
.model-prefix { flex-shrink: 0; color: #9698a2; font-size: 10px; }
.model-name-text { flex: 1; font-size: 11px; }
.model-arrow { margin-left: auto; color: #777986; font-size: 12px; }
.send-btn { width: 76px; height: 38px; margin: 0; padding: 0 12px; gap: 5px; align-self: end; border-radius: 7px; line-height: 38px; }
.send-btn::after { border: 0; }
.send-icon { font-size: 14px; font-weight: 800; }
.send-label { font-size: 11px; }
.selection-summary { display: flex; align-items: center; gap: 8px; color: #888b96; font-size: 10px; white-space: nowrap; }
.selected-preview { margin: 0 0 8px; }
.selected-preview-row { gap: 7px; }
.selected-preview-item { min-width: 138px; height: 48px; padding: 4px 24px 4px 4px; }
.selected-preview-image { width: 40px; height: 40px; }
.selected-preview-name { max-width: 76px; }

@media (max-width: 820px) {
  .message-wrapper { padding: 12px 10px; }
  .message-ai .message-bubble.report-bubble { width: calc(100% - 32px); max-width: calc(100% - 32px) !important; }
  .input-container { padding: 7px 8px 9px; }
  .input-wrapper { padding: 8px; }
  .composer-main { gap: 7px; }
  .composer-main .chat-input { min-height: 52px; height: 52px; }
  .composer-toolbar { align-items: flex-start; }
  .composer-tools { flex: 1; }
  .model-selector { min-width: 0; max-width: 178px; }
  .model-prefix { display: none; }
  .selection-summary { display: none; }
  .send-btn { width: 40px; padding: 0; }
  .send-label { display: none; }
  .single-result-card { margin: 9px 10px 12px; }
  .struct-list { padding: 9px 10px 12px; }
  .assessment-panel { margin: 10px 10px 3px; }
  .reference-panel.compact { margin: 0 10px 12px; }
}



/* 企业只读抽屉采用等宽字段栅格，标签置顶，消除横向挤压和基线错位。 */
.form-modal-content.drawer-panel { width: min(680px, 94vw); }
.form-body { padding: 0 18px 20px; }
.drawer-intro { margin: 16px 0 0; }
.form-section { max-width: none; margin: 14px 0 0; padding: 14px 16px 16px; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14px; row-gap: 12px; }
.form-section-title { padding: 0 0 2px; }
.form-section-title text:first-child { font-size: 14px; }
.form-section-title text:last-child { margin-top: 3px; font-size: 10px; }
.form-item { min-height: 0; padding: 0; display: flex; flex-direction: column; align-items: stretch; border-bottom: 0; }
.form-item .item-label { width: 100%; min-height: 18px; margin: 0 0 6px; color: #6e717d; font-size: 10px; }
.form-item .required { margin-right: 3px; font-size: 11px; }
.form-item .item-input,
.form-item .picker-container,
.form-item .picker-value { width: 100%; min-width: 0; box-sizing: border-box; }
.form-item .item-input,
.form-item .picker-value { height: 38px; padding: 0 10px; display: flex; align-items: center; border: 1px solid #e1e3eb; border-radius: 6px; background: #f8f9fc; color: #3d3f49; font-size: 11px; text-align: left; }
.form-item .picker-container { display: block; }
.form-item-vertical { grid-column: 1 / -1; }
.form-item-vertical .item-textarea { width: 100%; height: 84px; padding: 10px; border-color: #e1e3eb; background: #f8f9fc; font-size: 11px; }

@media (max-width: 620px) {
  .form-modal-content.drawer-panel { width: 100vw; }
  .form-body { padding: 0 12px 16px; }
  .form-section { grid-template-columns: 1fr; padding: 13px; }
  .form-item-vertical { grid-column: auto; }
}



/* 柔和 AI 工作台视觉：以中性渐变、克制阴影和统一圆角提升层次。 */
.app-container, .main-content, .chat-flow-container { background: linear-gradient(145deg, #f9faff 0%, #f3f5fa 46%, #f7f8fc 100%); }
.header { position: relative; z-index: 3; border-bottom: 0; box-shadow: 0 5px 18px rgba(54, 54, 89, .06); }
.task-context-strip { position: relative; z-index: 2; border-bottom: 0; box-shadow: 0 3px 12px rgba(54, 54, 89, .04); }
.header-account { min-width: 0; height: 42px; display: flex; align-items: center; gap: 8px; padding: 0 5px 0 6px; border: 1px solid #e5e6ef; border-radius: 8px; background: linear-gradient(135deg, #fff 0%, #f7f7fc 100%); box-shadow: 0 5px 15px rgba(64, 61, 112, .07); }
.header-account-avatar { width: 30px; height: 30px; flex: 0 0 30px; display: flex; align-items: center; justify-content: center; border-radius: 7px; background: linear-gradient(145deg, #7566ed, #5d4ed1); color: #fff; font-size: 11px; font-weight: 700; box-shadow: 0 4px 10px rgba(107, 92, 231, .2); }
.header-account-copy { min-width: 0; display: flex; flex-direction: column; }
.header-account-name { max-width: 96px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #34353e; font-size: 10px; font-weight: 650; }
.header-account-role { margin-top: 2px; color: #9698a2; font-size: 8px; }
.header-account-logout { height: 28px; margin: 0; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; color: #7f818c; font-size: 9px; line-height: 28px; }
.header-account-logout::after { border: 0; }
.header-account-logout:hover { background: #eeecff; color: #5d4ed1; }
.message-user .message-bubble,
.message-ai .message-bubble,
.struct-card,
.single-result-card,
.reference-panel.compact { border-radius: 8px; }
.message-ai .message-bubble { box-shadow: 0 12px 30px rgba(59, 57, 96, .09), 0 2px 6px rgba(59, 57, 96, .04); }
.message-user .message-bubble { box-shadow: 0 7px 18px rgba(91, 79, 178, .09); }
.struct-card, .single-result-card { box-shadow: 0 7px 20px rgba(63, 59, 112, .07); }
.struct-card-head { background: linear-gradient(135deg, #fafaff 0%, #f4f5fb 100%); }
.assessment-panel { border-radius: 8px; background: linear-gradient(135deg, #faf9ff 0%, #f6f7fc 100%); }

/* 发送按钮绝对贴靠编辑器右下角，规避各端 button 默认外边距。 */
.composer-main { position: relative; display: block; }
.composer-main .chat-input { width: 100%; padding: 8px 92px 8px 7px; }
.composer-main .send-btn { position: absolute; right: 2px; bottom: 4px; z-index: 2; margin: 0 !important; }
.input-wrapper { border-color: rgba(214, 216, 231, .92); background: linear-gradient(145deg, #fff 0%, #fbfbfe 100%); box-shadow: 0 16px 38px rgba(62, 59, 105, .12), 0 3px 8px rgba(62, 59, 105, .05); }
.input-wrapper:focus-within { box-shadow: 0 18px 42px rgba(83, 73, 164, .16), 0 3px 8px rgba(62, 59, 105, .06); }
.composer-toolbar { border-top-color: #f0f0f6; }
.attachment-btn, .model-selector { background: linear-gradient(145deg, #fafafe 0%, #f2f3f8 100%); box-shadow: 0 2px 7px rgba(63, 59, 112, .04); }
.send-btn { background: linear-gradient(145deg, #7566ed, #5c4dd3); box-shadow: 0 7px 16px rgba(107, 92, 231, .24); }
.selected-preview-item { border-radius: 7px; background: linear-gradient(135deg, #faf9ff, #f2f1fb); box-shadow: 0 4px 12px rgba(63, 59, 112, .06); }
.form-modal-content.drawer-panel, .form-section { box-shadow: 0 12px 32px rgba(55, 55, 88, .08); }
.form-section { border-radius: 8px; background: linear-gradient(145deg, #fff 0%, #fbfbfd 100%); }

@media (max-width: 820px) {
  .header-account-copy, .header-account-logout { display: none; }
  .header-account { height: 36px; padding: 0 3px; }
  .header-account-avatar { width: 28px; height: 28px; flex-basis: 28px; }
  .composer-main .chat-input { padding-right: 52px; }
}



/* 普通 AI 回复使用 Markdown 排版，不再显示原始井号、星号和分隔符。 */
.message-markdown { display: block; color: #383a44; font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; word-break: break-word; }
/* #ifdef H5 */
.message-markdown :deep(p) { margin: 0 0 10px; }
.message-markdown :deep(p:last-child) { margin-bottom: 0; }
.message-markdown :deep(h1),
.message-markdown :deep(h2),
.message-markdown :deep(h3),
.message-markdown :deep(h4) { margin: 16px 0 7px; color: #292a33; line-height: 1.4; font-weight: 700; }
.message-markdown :deep(h1) { font-size: 18px; }
.message-markdown :deep(h2) { font-size: 16px; }
.message-markdown :deep(h3), .message-markdown :deep(h4) { font-size: 14px; }
.message-markdown :deep(ul), .message-markdown :deep(ol) { margin: 7px 0 11px; padding-left: 22px; }
.message-markdown :deep(li) { margin: 4px 0; }
.message-markdown :deep(strong) { color: #2f3040; font-weight: 700; }
.message-markdown :deep(blockquote) { margin: 10px 0; padding: 8px 11px; border-left: 3px solid #8b7ff0; border-radius: 0 6px 6px 0; background: #f5f3ff; color: #5c5d69; }
.message-markdown :deep(code) { padding: 2px 5px; border-radius: 4px; background: #f0f1f5; color: #5650a8; font-size: 12px; }
.message-markdown :deep(pre) { margin: 10px 0; padding: 11px; overflow-x: auto; border-radius: 7px; background: #292a32; color: #f5f5f8; }
.message-markdown :deep(pre code) { padding: 0; background: transparent; color: inherit; }
.message-markdown :deep(hr) { height: 1px; margin: 14px 0; border: 0; background: #e5e6ee; }
.message-markdown :deep(a) { color: #5d4ed1; text-decoration: underline; }
/* #endif */

/* 企业档案改为居中模态卡片，避免信息贴在左侧形成第二个侧栏。 */
.form-modal-mask.drawer-mask { align-items: center; justify-content: center; padding: 24px; }
.form-modal-content.drawer-panel { width: min(780px, calc(100vw - 48px)); height: min(760px, 86vh); border-radius: 8px; box-shadow: 0 28px 80px rgba(44, 43, 72, .22); animation: enterprise-modal-in .2s ease-out both; }

@keyframes enterprise-modal-in {
  from { opacity: .7; transform: translateY(10px) scale(.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (max-width: 620px) {
  .form-modal-mask.drawer-mask { align-items: stretch; padding: 0; }
  .form-modal-content.drawer-panel { width: 100vw; height: 100vh; border-radius: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .form-modal-content.drawer-panel { animation: none; }
}


/* 匹配说明与来源追踪界面。 */
.assessment-detail-button { height: 28px; margin: 9px 0 0; padding: 0 9px; border: 1px solid #dcd8ff; border-radius: 6px; background: #f3f1ff; color: #5d4ed1; font-size: 10px; line-height: 26px; }
.assessment-detail-button::after { border: 0; }
.report-draft-section { background: #faf9ff !important; }
.result-source-footer { display: flex; flex-wrap: wrap; gap: 7px 12px; padding: 8px 13px; border-top: 1px solid #ececf2; background: #f7f8fb; color: #858793; font-size: 9px; }
.reference-applicability { margin-top: 6px; display: flex; flex-direction: column; gap: 3px; color: #777a85; font-size: 9px; }
.reference-applicability text:first-child { color: #5d4ed1; font-weight: 650; }

.decision-guide-mask { position: fixed; inset: 0; z-index: 5200; display: flex; align-items: center; justify-content: center; padding: 22px; background: rgba(34, 35, 48, .38); box-sizing: border-box; }
.decision-guide-panel { width: min(820px, 100%); height: min(780px, 90vh); display: flex; flex-direction: column; overflow: hidden; border: 1px solid #e2e3ec; border-radius: 8px; background: #fff; box-shadow: 0 28px 80px rgba(43, 41, 79, .22); animation: enterprise-modal-in .2s ease-out both; }
.decision-guide-header { min-height: 66px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 18px; border-bottom: 1px solid #e8e9f0; background: linear-gradient(135deg, #fff, #f8f8fd); }
.decision-guide-title, .decision-guide-subtitle { display: block; }
.decision-guide-title { color: #292a33; font-size: 16px; font-weight: 700; }
.decision-guide-subtitle { margin-top: 4px; color: #8b8d98; font-size: 10px; }
.decision-guide-body { min-height: 0; flex: 1; padding: 16px 18px 22px; box-sizing: border-box; }
.decision-level-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.decision-level-card, .decision-doc-section, .current-decision-section { border: 1px solid #e4e5ed; border-radius: 8px; background: #fbfbfd; box-shadow: 0 5px 14px rgba(55, 54, 89, .05); }
.decision-level-card { min-height: 112px; padding: 12px; color: #676975; font-size: 10px; line-height: 1.65; }
.decision-level-card.high { border-top: 3px solid #20b8a7; }
.decision-level-card.medium { border-top: 3px solid #6b5ce7; }
.decision-level-card.low { border-top: 3px solid #aeb1ba; }
.decision-level-title { display: block; margin-bottom: 7px; color: #30313a; font-size: 13px; font-weight: 700; }
.decision-doc-section { margin-top: 10px; padding: 12px 14px; color: #646672; font-size: 10px; line-height: 1.7; }
.decision-section-title, .decision-subsection-title { display: block; color: #30313a; font-weight: 700; }
.decision-section-title { margin-bottom: 6px; font-size: 13px; }
.decision-subsection-title { margin: 12px 0 7px; font-size: 11px; }
.current-decision-section { margin-top: 14px; padding: 14px; background: #fff; }
.current-decision-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.current-decision-head .decision-section-title { margin: 0; }
.decision-source-grid { margin-top: 11px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.decision-source-grid > view { padding: 9px 10px; display: flex; flex-direction: column; gap: 4px; border-radius: 6px; background: #f5f6fa; }
.decision-source-grid text:first-child { color: #92949f; font-size: 8px; }
.decision-source-grid text:last-child { color: #3d3f49; font-size: 10px; font-weight: 650; }
.current-basis-notice { display: block; margin-top: 10px; padding: 9px 10px; border-left: 3px solid #6b5ce7; background: #f4f2ff; color: #626371; font-size: 10px; line-height: 1.6; }
.diagnostic-list { margin-top: 6px; }
.diagnostic-item { margin-top: 6px; padding: 9px 10px; display: flex; flex-direction: column; gap: 4px; border: 1px solid #e6e7ee; border-radius: 6px; background: #fafafd; color: #777985; font-size: 9px; line-height: 1.55; }
.diagnostic-item.matched { border-color: #ccebe6; background: #f0faf8; }
.diagnostic-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #3d3f48; font-weight: 650; }
.diagnostic-item.matched .diagnostic-head text:last-child { color: #168b7e; }
.diagnostic-warning { color: #b45309; }
.clause-item .diagnostic-head text:last-child { color: #5d4ed1; }
.decision-empty { margin-top: 14px; padding: 22px; border: 1px dashed #dcdde6; border-radius: 8px; color: #92949e; text-align: center; font-size: 10px; }

@media (max-width: 700px) {
  .decision-guide-mask { align-items: stretch; padding: 0; }
  .decision-guide-panel { width: 100vw; height: 100vh; border-radius: 0; }
  .decision-level-grid, .decision-source-grid { grid-template-columns: 1fr; }
  .decision-guide-entry { display: none; }
}

</style>
