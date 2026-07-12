<template>
  <view class="dialog-mask" @click="$emit('close')">
    <view class="dialog" @click.stop="">
      <view class="dialog-header">
        <view>
          <text class="dialog-title">新建检查任务</text>
          <text class="dialog-subtitle">{{ enterprise?.name || '当前企业' }} · 一次现场排查归档</text>
        </view>
        <button class="close-button" title="关闭" @click="$emit('close')">×</button>
      </view>

      <view class="dialog-body">
        <view class="field-row">
          <text class="field-label">检查日期</text>
          <picker mode="date" :value="form.inspection_date" @change="form.inspection_date = $event.detail.value">
            <view class="field-control">{{ form.inspection_date || '选择日期' }}<text>⌄</text></view>
          </picker>
        </view>
        <view class="field-row">
          <text class="field-label">检查地点</text>
          <input v-model="form.location" class="field-input" maxlength="120" placeholder="填写具体检查地点" />
        </view>
        <view class="field-row vertical">
          <text class="field-label">检查要求</text>
          <textarea v-model="form.requirement" class="field-textarea" maxlength="500" placeholder="例如：重点检查机械防护、电气和消防设施" />
        </view>
        <view class="field-row vertical">
          <text class="field-label">备注</text>
          <textarea v-model="form.remark" class="field-textarea compact" maxlength="300" placeholder="选填：项目、班组或检查范围补充" />
        </view>
        <text v-if="errorText" class="form-error">{{ errorText }}</text>
      </view>

      <view class="dialog-footer">
        <button class="secondary-button" :disabled="submitting" @click="$emit('close')">取消</button>
        <button class="primary-button" :disabled="submitting" @click="submit">{{ submitting ? '创建中...' : '创建任务' }}</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'

const props = defineProps({
  enterprise: { type: Object, default: null },
  submitting: { type: Boolean, default: false },
  defaults: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['close', 'submit'])
const errorText = ref('')
const form = reactive({ inspection_date: '', location: '', requirement: '', remark: '' })

/** 每次打开弹窗都从当前企业信息生成清晰的默认值。 */
watch(() => props.defaults, (value) => {
  Object.assign(form, {
    inspection_date: value?.inspection_date || new Date().toISOString().slice(0, 10),
    location: value?.location || '',
    requirement: value?.requirement || '现场安全检查',
    remark: value?.remark || '',
  })
  errorText.value = ''
}, { immediate: true, deep: true })

/** 前端先给出具体校验信息，避免无反馈提交。 */
const submit = () => {
  if (!form.inspection_date) return (errorText.value = '请选择检查日期')
  if (!String(form.location || '').trim()) return (errorText.value = '请填写检查地点')
  if (!String(form.requirement || '').trim()) return (errorText.value = '请填写本次检查要求')
  errorText.value = ''
  emit('submit', { ...form })
}
</script>

<style scoped>
.dialog-mask { position: fixed; inset: 0; z-index: 5000; display: flex; align-items: center; justify-content: center; padding: 18px; background: rgba(24, 29, 35, .42); box-sizing: border-box; }
.dialog { width: min(520px, 100%); overflow: hidden; border-radius: 8px; background: #fff; box-shadow: 0 20px 60px rgba(17, 24, 32, .22); }
.dialog-header { display: flex; align-items: flex-start; justify-content: space-between; padding: 18px 20px 14px; border-bottom: 1px solid #e6e9ed; }
.dialog-title, .dialog-subtitle { display: block; }
.dialog-title { color: #20252c; font-size: 17px; font-weight: 700; }
.dialog-subtitle { margin-top: 5px; color: #7a8490; font-size: 11px; }
.close-button { width: 30px; height: 30px; padding: 0; border: 0; border-radius: 6px; background: #f1f3f5; color: #69737f; line-height: 30px; }
.close-button::after, .primary-button::after, .secondary-button::after { border: 0; }
.dialog-body { padding: 18px 20px; }
.field-row { display: grid; grid-template-columns: 86px minmax(0, 1fr); align-items: center; gap: 12px; margin-bottom: 14px; }
.field-row.vertical { align-items: start; }
.field-label { color: #48515c; font-size: 12px; font-weight: 600; }
.field-control, .field-input, .field-textarea { width: 100%; border: 1px solid #d9dee4; border-radius: 6px; background: #fff; box-sizing: border-box; color: #20252c; font-size: 12px; }
.field-control { height: 38px; display: flex; align-items: center; justify-content: space-between; padding: 0 11px; }
.field-input { height: 38px; padding: 0 11px; }
.field-textarea { height: 88px; padding: 9px 11px; line-height: 1.6; }
.field-textarea.compact { height: 64px; }
.form-error { display: block; margin-left: 98px; padding: 8px 10px; border-radius: 5px; background: #eeeeef; color: #55575e; font-size: 11px; }
.dialog-footer { display: flex; justify-content: flex-end; gap: 9px; padding: 13px 20px; border-top: 1px solid #e6e9ed; background: #f8f9fa; }
.primary-button, .secondary-button { min-width: 92px; height: 36px; margin: 0; padding: 0 16px; border-radius: 6px; font-size: 12px; line-height: 36px; }
.primary-button { background: #3d3f45; color: #fff; }
.secondary-button { border: 1px solid #d7dce2; background: #fff; color: #4f5965; }
@media (max-width: 560px) { .field-row { grid-template-columns: 1fr; gap: 7px; } .form-error { margin-left: 0; } }

/* 任务表单使用明确边界和单一强调色，减少模态层的漂浮感。 */
.dialog { border: 2px solid #191a23; box-shadow: 8px 8px 0 #191a23; }
.dialog-header, .dialog-footer { border-color: #191a23; }
.dialog-footer { background: #f3f3f3; }
.dialog-title { color: #191a23; }
.close-button { border: 1px solid #191a23; background: #fff; color: #191a23; }
.field-control, .field-input, .field-textarea { border: 1.5px solid #191a23; color: #191a23; }
.field-control:focus, .field-input:focus, .field-textarea:focus { box-shadow: inset 3px 0 #d9dade; }
.primary-button { border: 1px solid #191a23; background: #d9dade; color: #191a23; font-weight: 700; }
.secondary-button { border: 1px solid #191a23; color: #191a23; }

/* 黑白灰任务表单，与对话工作台保持一致。 */
.dialog { border-color: #4a4b51; box-shadow: 8px 9px 0 rgba(40, 41, 46, .25); }
.dialog-header, .dialog-footer { border-color: #c5c7cb; }
.dialog-footer { background: #ededee; }
.primary-button { border-color: #303137; background: #303137; color: #fff; }
.secondary-button, .close-button { border-color: #bfc1c5; background: #f4f4f5; color: #3f4046; }
.field-control, .field-input, .field-textarea { border-color: #bfc1c5; }
.field-control:focus, .field-input:focus, .field-textarea:focus { box-shadow: inset 3px 0 #8d8f96; }

/* Horizon AI 模态卡片：柔和阴影、紫色主动作和浅灰字段。 */
.dialog { border-color: #e0e2eb; box-shadow: 0 22px 52px rgba(63, 59, 112, .18); }
.dialog-header, .dialog-footer { border-color: #e4e5ec; }
.dialog-footer { background: #f7f8fb; }
.close-button, .secondary-button { border-color: #dfe1e9; background: #f4f5f8; color: #60626d; }
.field-control, .field-input, .field-textarea { border-color: #dfe1e9; background: #fbfbfd; }
.field-control:focus, .field-input:focus, .field-textarea:focus { border-color: #bcb4ff; box-shadow: inset 3px 0 #6b5ce7; }
.primary-button { border-color: #6b5ce7; background: #6b5ce7; color: #fff; box-shadow: 0 5px 12px rgba(107, 92, 231, .2); }

.dialog { animation: dialog-enter .2s ease-out both; }
.primary-button, .secondary-button, .close-button { transition: background-color .16s ease, box-shadow .16s ease, transform .16s ease; }
.primary-button:hover:not([disabled]) { background: #594bd3; box-shadow: 0 7px 16px rgba(89, 75, 211, .26); transform: translateY(-1px); }
.secondary-button:hover:not([disabled]), .close-button:hover { background: #ececf4; }

@keyframes dialog-enter {
  from { opacity: 0; transform: translateY(8px) scale(.99); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .dialog { animation: none; }
  .primary-button, .secondary-button, .close-button { transition: none; }
}


/* 任务创建卡片统一标题、字段和操作区基线。 */
.dialog { width: min(500px, 100%); }
.dialog-header { align-items: center; padding: 16px 18px 13px; }
.dialog-body { padding: 16px 18px 4px; }
.field-row { grid-template-columns: 78px minmax(0, 1fr); gap: 12px; margin-bottom: 12px; }
.field-label { font-size: 11px; }
.field-control, .field-input { height: 38px; }
.field-textarea { height: 78px; }
.field-textarea.compact { height: 60px; }
.form-error { margin: 0 0 12px 90px; }
.dialog-footer { padding: 12px 18px; }
.primary-button, .secondary-button { min-width: 88px; }

@media (max-width: 560px) {
  .dialog-mask { align-items: flex-end; padding: 0; }
  .dialog { width: 100%; border-radius: 8px 8px 0 0; }
  .field-row { grid-template-columns: 1fr; gap: 6px; }
  .form-error { margin-left: 0; }
}



.dialog { background: linear-gradient(145deg, #fff 0%, #fbfbfe 100%); box-shadow: 0 26px 70px rgba(55, 52, 99, .2); }
.dialog-header { background: linear-gradient(135deg, #fff, #f8f8fd); }
.dialog-footer { background: linear-gradient(135deg, #fafafe, #f3f4f9); }
.field-control, .field-input, .field-textarea { border-radius: 7px; background: #fcfcfe; }
.primary-button { background: linear-gradient(145deg, #7566ed, #5c4dd3); }

</style>
