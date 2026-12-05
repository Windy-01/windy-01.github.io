<!--
  接口自检页（`/devtools`）。

  ⚠️ 这个页面**不属于站内业务**，刻意不进侧栏、不写 cookie、不改任何配置：
  - 清单与探测逻辑在 `src/api/endpoints.ts`，与业务模块完全分开；
  - 写操作只发 `OPTIONS` 探测可达性，不会真的发帖 / 点赞 / 删数据；
  - 检测结果只活在组件内存里，刷新即清空。

  页面上每行都有三种「完成」标记：
  - 状态徽章：待检测 / 检测中 / 通过 / 警告 / 失败；
  - 顶部汇总：已完成 x / y + 进度条；
  - 分组标题：组内完成数。
-->
<template>
  <DocumentMain>
    <div class="devtools">
      <header class="devtools__header">
        <div class="devtools__intro">
          <h1 class="devtools__title">接口自检</h1>
          <p class="devtools__hint">
            逐条探测前端接入的后端接口，支持单条或全部检测。
            <strong>写操作只做可达性探测（OPTIONS），不会改动任何数据。</strong>
          </p>
        </div>

        <div class="devtools__actions">
          <button
            type="button"
            class="devtools__button devtools__button--primary"
            :disabled="running"
            @click="runAll"
          >
            {{ running ? '检测中…' : '全部检测' }}
          </button>
          <button type="button" class="devtools__button" :disabled="!running" @click="stop">停止</button>
          <button type="button" class="devtools__button" :disabled="running" @click="resetAll">重置</button>
          <button type="button" class="devtools__button" @click="copyReport">
            {{ copyState === 'ok' ? '已复制' : copyState === 'fail' ? '复制失败' : '复制报告' }}
          </button>
        </div>
      </header>

      <section class="devtools__env">
        <div class="devtools__env-item">
          <span class="devtools__env-label">后端地址</span>
          <code class="devtools__env-value">{{ apiBase }}</code>
        </div>
        <div class="devtools__env-item">
          <span class="devtools__env-label">Agent 地址</span>
          <code class="devtools__env-value">{{ agentBase }}</code>
        </div>
        <div class="devtools__env-item">
          <span class="devtools__env-label">登录态</span>
          <strong class="devtools__env-value" :class="{ 'devtools__env-value--off': !loggedIn }">
            {{ loggedIn ? '已登录' : '未登录（需鉴权的接口会回 401）' }}
          </strong>
        </div>
      </section>

      <section class="devtools__params">
        <label class="devtools__field">
          <span class="devtools__field-label">account</span>
          <input v-model="params.account" class="devtools__input" type="text" spellcheck="false" />
        </label>
        <label class="devtools__field">
          <span class="devtools__field-label">userid</span>
          <input v-model="params.userid" class="devtools__input" type="text" spellcheck="false" />
        </label>
        <label class="devtools__field">
          <span class="devtools__field-label">postid</span>
          <input v-model="params.postid" class="devtools__input" type="text" spellcheck="false" />
        </label>
        <label class="devtools__field">
          <span class="devtools__field-label">commentid</span>
          <input v-model="params.commentid" class="devtools__input" type="text" spellcheck="false" />
        </label>
        <label class="devtools__field">
          <span class="devtools__field-label">超时</span>
          <select v-model.number="timeoutMs" class="devtools__select">
            <option :value="3000">3 s</option>
            <option :value="5000">5 s</option>
            <option :value="8000">8 s</option>
            <option :value="15000">15 s</option>
            <option :value="30000">30 s</option>
          </select>
        </label>
        <label class="devtools__field">
          <span class="devtools__field-label">并发</span>
          <select v-model.number="concurrency" class="devtools__select">
            <option :value="1">1</option>
            <option :value="2">2</option>
            <option :value="3">3</option>
            <option :value="5">5</option>
          </select>
        </label>
      </section>

      <section class="devtools__summary">
        <div class="devtools__summary-row">
          <span class="devtools__summary-main">已完成 {{ doneCount }} / {{ specs.length }}</span>
          <span class="devtools__chip devtools__chip--ok">通过 {{ okCount }}</span>
          <span class="devtools__chip devtools__chip--warn">警告 {{ warnCount }}</span>
          <span class="devtools__chip devtools__chip--fail">失败 {{ failCount }}</span>
          <span v-if="elapsedMs > 0" class="devtools__elapsed">用时 {{ (elapsedMs / 1000).toFixed(1) }} s</span>
        </div>
        <div
          class="devtools__progress"
          role="progressbar"
          :aria-valuenow="progress"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="devtools__progress-bar" :style="{ width: `${progress}%` }" />
        </div>
      </section>

      <section v-for="group in groups" :key="group.name" class="devtools__group">
        <h2 class="devtools__group-title">
          {{ group.name }}
          <span class="devtools__group-count">{{ doneInGroup(group.specs) }} / {{ group.specs.length }}</span>
        </h2>

        <ul class="devtools__list">
          <li
            v-for="spec in group.specs"
            :key="spec.id"
            class="devtools__row"
            :class="`devtools__row--${statusKey(spec)}`"
          >
            <span class="devtools__method" :data-method="spec.method">{{ spec.method }}</span>

            <div class="devtools__body">
              <div class="devtools__line">
                <code class="devtools__path">{{ spec.path }}</code>
                <span class="devtools__label">{{ spec.label }}</span>
              </div>
              <div class="devtools__tags">
                <span v-if="spec.auth" class="devtools__tag">需登录</span>
                <span v-if="!spec.safe" class="devtools__tag devtools__tag--probe">仅探测</span>
                <span v-if="!spec.wired" class="devtools__tag devtools__tag--todo">界面未接</span>
                <span v-if="spec.note" class="devtools__note">{{ spec.note }}</span>
              </div>
            </div>

            <div class="devtools__result">
              <span class="devtools__status" :class="`devtools__status--${statusKey(spec)}`">
                {{ statusText(spec) }}
              </span>
              <span class="devtools__detail">{{ stateOf(spec).detail || '—' }}</span>
              <span class="devtools__code">{{ codeText(spec) }}</span>
            </div>

            <button
              type="button"
              class="devtools__run"
              :disabled="running"
              :aria-label="`检测 ${spec.method} ${spec.path}`"
              @click="runOne(spec)"
            >
              检测
            </button>
          </li>
        </ul>
      </section>
    </div>
  </DocumentMain>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import {
  buildReport,
  endpointSpecs,
  probeEndpoint,
  type EndpointGroup,
  type EndpointSpec,
  type ProbeVerdict,
  type ReportRow,
} from '../api/endpoints'
import { currentAccount, currentUserid } from '../api/identity'
import { isLoggedIn } from '../api/session'
import DocumentMain from '../components/layout/DocumentMain.vue'
import { normalizeAgentBaseUrl, normalizeApiBaseUrl, useConfig } from '../config'

/** 单条接口的检测状态。 */
type RowStatus = 'pending' | 'running' | 'done'

interface RowState {
  status: RowStatus
  verdict: ProbeVerdict | null
  code: number | null
  ms: number | null
  detail: string
}

const specs = endpointSpecs

const { config } = useConfig()

/** 检测状态按 id 存；`reactive` 保证单条更新能精确触发渲染。 */
const rows = reactive<Record<string, RowState>>(
  Object.fromEntries(
    specs.map((spec) => [
      spec.id,
      { status: 'pending' as RowStatus, verdict: null, code: null, ms: null, detail: '' },
    ]),
  ),
)

/**
 * 取一条接口的状态；缺失时补一条默认值。
 *
 * `noUncheckedIndexedAccess` 下 `rows[id]` 的类型是 `RowState | undefined`，
 * 而 id 全部来自同一份 `endpointSpecs`，实际不可能缺 —— 这个函数只是把
 * 这个不变量写进类型里，顺便兜住手滑改 id 的情况。
 */
function stateOf(spec: EndpointSpec): RowState {
  const existing = rows[spec.id]

  if (existing !== undefined) return existing

  const created: RowState = { status: 'pending', verdict: null, code: null, ms: null, detail: '' }
  rows[spec.id] = created

  return created
}

/**
 * 路径里的测试参数。
 *
 * 默认值优先用当前登录身份（这样带鉴权的接口更容易过），
 * 没有身份时回落到一组常见的样例 id —— 它们只是「能拼出合法路径」，
 * 资源不一定存在，404 会显示成「警告」而不是「失败」。
 */
const params = reactive({
  account: currentAccount() || 'windyfront',
  userid: currentUserid() || '10086',
  postid: '1',
  commentid: '1',
})

const timeoutMs = ref(8000)
const concurrency = ref(3)

const running = ref(false)
const stopRequested = ref(false)
const elapsedMs = ref(0)
const copyState = ref<'idle' | 'ok' | 'fail'>('idle')

const apiBase = computed(() => normalizeApiBaseUrl(config.apiBaseUrl) || '（与站点同源）')
const agentBase = computed(() => normalizeAgentBaseUrl(config.agentApiBaseUrl) || '（回落全局地址）')
const loggedIn = computed(() => isLoggedIn())

/** 按固定顺序分组，空组不渲染。 */
const groups = computed<Array<{ name: EndpointGroup; specs: EndpointSpec[] }>>(() => {
  const order: EndpointGroup[] = ['认证', '帖子', '评论', '用户资料', 'Agent']

  return order
    .map((name) => ({ name, specs: specs.filter((spec) => spec.group === name) }))
    .filter((group) => group.specs.length > 0)
})

const doneCount = computed(() => specs.filter((spec) => stateOf(spec).status === 'done').length)
const okCount = computed(() => specs.filter((spec) => stateOf(spec).verdict === 'ok').length)
const warnCount = computed(() => specs.filter((spec) => stateOf(spec).verdict === 'warn').length)
const failCount = computed(() => specs.filter((spec) => stateOf(spec).verdict === 'fail').length)
const progress = computed(() =>
  specs.length === 0 ? 0 : Math.round((doneCount.value / specs.length) * 100),
)

/** 行样式与徽章共用的状态键：`pending` / `running` / `ok` / `warn` / `fail`。 */
function statusKey(spec: EndpointSpec): string {
  const state = stateOf(spec)

  if (state.status === 'running') return 'running'
  if (state.status !== 'done') return 'pending'

  return state.verdict ?? 'pending'
}

function statusText(spec: EndpointSpec): string {
  const key = statusKey(spec)

  if (key === 'running') return '检测中'
  if (key === 'pending') return '待检测'
  if (key === 'ok') return '通过'
  if (key === 'warn') return '警告'

  return '失败'
}

/** `200 · 12 ms`；没拿到状态码时只显示耗时。 */
function codeText(spec: EndpointSpec): string {
  const state = stateOf(spec)

  if (state.status !== 'done') return ''

  const parts: string[] = []

  if (state.code !== null) parts.push(String(state.code))
  if (state.ms !== null) parts.push(`${state.ms} ms`)

  return parts.join(' · ')
}

function doneInGroup(groupSpecs: EndpointSpec[]): number {
  return groupSpecs.filter((spec) => stateOf(spec).status === 'done').length
}

/** 检测一条接口；无论成功失败都会落成 `done`。 */
async function runOne(spec: EndpointSpec): Promise<void> {
  const state = stateOf(spec)

  state.status = 'running'
  state.verdict = null
  state.code = null
  state.ms = null
  state.detail = ''

  const outcome = await probeEndpoint(spec, {
    params: { ...params },
    timeoutMs: timeoutMs.value,
  })

  state.status = 'done'
  state.verdict = outcome.verdict
  state.code = outcome.code
  state.ms = outcome.ms
  state.detail = outcome.detail
}

/** 全部检测：固定并发跑队列，`停止` 只影响还没开始的条目。 */
async function runAll(): Promise<void> {
  if (running.value) return

  running.value = true
  stopRequested.value = false
  resetAll()

  const startedAt = performance.now()
  const queue = [...specs]

  const worker = async (): Promise<void> => {
    for (;;) {
      if (stopRequested.value) return

      const spec = queue.shift()

      if (spec === undefined) return

      await runOne(spec)
    }
  }

  const size = Math.max(1, concurrency.value)
  await Promise.all(Array.from({ length: size }, () => worker()))

  elapsedMs.value = Math.round(performance.now() - startedAt)
  running.value = false
}

function stop(): void {
  stopRequested.value = true
}

function resetAll(): void {
  for (const spec of specs) {
    const state = stateOf(spec)

    state.status = 'pending'
    state.verdict = null
    state.code = null
    state.ms = null
    state.detail = ''
  }

  elapsedMs.value = 0
  copyState.value = 'idle'
}

async function copyReport(): Promise<void> {
  const reportRows: ReportRow[] = specs.map((spec) => ({ spec, ...stateOf(spec) }))
  const text = buildReport(reportRows)

  try {
    await navigator.clipboard.writeText(text)
    copyState.value = 'ok'
  } catch {
    // 非 HTTPS 或用户拒绝剪贴板权限时会走到这里。
    copyState.value = 'fail'
  }

  setTimeout(() => {
    copyState.value = 'idle'
  }, 1800)
}
</script>

<style scoped>
.devtools {
  --dt-text: #0f172a;
  --dt-muted: #64748b;
  --dt-border: rgb(15 23 42 / 10%);
  --dt-surface: rgb(255 255 255 / 62%);
  --dt-code-bg: rgb(15 23 42 / 6%);
  --dt-ok: #15803d;
  --dt-ok-bg: rgb(22 163 74 / 12%);
  --dt-warn: #b45309;
  --dt-warn-bg: rgb(245 158 11 / 16%);
  --dt-fail: #b91c1c;
  --dt-fail-bg: rgb(239 68 68 / 12%);
  --dt-run: #1d4ed8;
  --dt-run-bg: rgb(59 130 246 / 12%);
  --dt-accent: #2563eb;
  --dt-focus: #2563eb;

  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--dt-text);
}

.devtools__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.devtools__title {
  margin: 0;
  font-size: 1.8rem;
}

.devtools__hint {
  margin: 6px 0 0;
  max-width: 62ch;
  color: var(--dt-muted);
  font-size: 0.9rem;
  line-height: 1.6;
}

.devtools__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.devtools__button {
  padding: 7px 14px;
  border: 1px solid var(--dt-border);
  border-radius: 999px;
  background-color: var(--dt-surface);
  color: var(--dt-text);
  font-size: 0.86rem;
  cursor: pointer;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.devtools__button:hover:not(:disabled) {
  border-color: var(--dt-accent);
}

.devtools__button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.devtools__button--primary {
  border-color: transparent;
  background-color: var(--dt-accent);
  color: #fff;
}

.devtools__button--primary:hover:not(:disabled) {
  background-color: #1d4ed8;
}

.devtools__button:focus-visible,
.devtools__run:focus-visible {
  outline: 2px solid var(--dt-focus);
  outline-offset: 2px;
}

.devtools__env {
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--dt-border);
  border-radius: 12px;
  background-color: var(--dt-surface);
}

.devtools__env-item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
  font-size: 0.84rem;
}

.devtools__env-label {
  min-width: 74px;
  color: var(--dt-muted);
}

.devtools__env-value {
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
}

.devtools__env-value--off {
  color: var(--dt-warn);
}

.devtools__params {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.devtools__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.devtools__field-label {
  color: var(--dt-muted);
  font-size: 0.74rem;
  letter-spacing: 0.02em;
}

.devtools__input,
.devtools__select {
  box-sizing: border-box;
  width: 100%;
  padding: 6px 9px;
  border: 1px solid var(--dt-border);
  border-radius: 8px;
  background-color: var(--dt-surface);
  color: var(--dt-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
}

.devtools__select {
  color-scheme: light;
}

.devtools__input:focus-visible,
.devtools__select:focus-visible {
  outline: 2px solid var(--dt-focus);
  outline-offset: 1px;
}

.devtools__summary {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.devtools__summary-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 0.84rem;
}

.devtools__summary-main {
  font-weight: 600;
}

.devtools__chip {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
}

.devtools__chip--ok {
  background-color: var(--dt-ok-bg);
  color: var(--dt-ok);
}

.devtools__chip--warn {
  background-color: var(--dt-warn-bg);
  color: var(--dt-warn);
}

.devtools__chip--fail {
  background-color: var(--dt-fail-bg);
  color: var(--dt-fail);
}

.devtools__elapsed {
  color: var(--dt-muted);
  font-size: 0.78rem;
}

.devtools__progress {
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background-color: var(--dt-code-bg);
}

.devtools__progress-bar {
  height: 100%;
  border-radius: inherit;
  background-color: var(--dt-accent);
  transition: width 0.2s ease;
}

.devtools__group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.devtools__group-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 4px 0 0;
  font-size: 0.95rem;
}

.devtools__group-count {
  color: var(--dt-muted);
  font-size: 0.76rem;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.devtools__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.devtools__row {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) minmax(150px, auto) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--dt-border);
  border-left-width: 3px;
  border-radius: 10px;
  background-color: var(--dt-surface);
}

.devtools__row--running {
  border-left-color: var(--dt-run);
}

.devtools__row--ok {
  border-left-color: var(--dt-ok);
}

.devtools__row--warn {
  border-left-color: var(--dt-warn);
}

.devtools__row--fail {
  border-left-color: var(--dt-fail);
}

.devtools__method {
  justify-self: start;
  padding: 2px 7px;
  border-radius: 6px;
  background-color: var(--dt-code-bg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.devtools__method[data-method='GET'] {
  color: #0369a1;
}

.devtools__method[data-method='POST'] {
  color: #15803d;
}

.devtools__method[data-method='PUT'] {
  color: #b45309;
}

.devtools__method[data-method='DELETE'] {
  color: #b91c1c;
}

.devtools__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.devtools__line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.devtools__path {
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.8rem;
}

.devtools__label {
  color: var(--dt-muted);
  font-size: 0.78rem;
}

.devtools__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.devtools__tag {
  padding: 1px 6px;
  border-radius: 5px;
  background-color: var(--dt-code-bg);
  color: var(--dt-muted);
  font-size: 0.68rem;
}

.devtools__tag--probe {
  background-color: var(--dt-run-bg);
  color: var(--dt-run);
}

.devtools__tag--todo {
  background-color: var(--dt-warn-bg);
  color: var(--dt-warn);
}

.devtools__note {
  color: var(--dt-muted);
  font-size: 0.68rem;
}

.devtools__result {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  text-align: right;
}

.devtools__status {
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 0.74rem;
  white-space: nowrap;
}

.devtools__status--pending {
  background-color: var(--dt-code-bg);
  color: var(--dt-muted);
}

.devtools__status--running {
  background-color: var(--dt-run-bg);
  color: var(--dt-run);
}

.devtools__status--ok {
  background-color: var(--dt-ok-bg);
  color: var(--dt-ok);
}

.devtools__status--warn {
  background-color: var(--dt-warn-bg);
  color: var(--dt-warn);
}

.devtools__status--fail {
  background-color: var(--dt-fail-bg);
  color: var(--dt-fail);
}

.devtools__detail {
  overflow: hidden;
  max-width: 260px;
  color: var(--dt-muted);
  font-size: 0.7rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.devtools__code {
  color: var(--dt-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
}

.devtools__run {
  padding: 5px 11px;
  border: 1px solid var(--dt-border);
  border-radius: 8px;
  background-color: transparent;
  color: var(--dt-text);
  font-size: 0.76rem;
  cursor: pointer;
}

.devtools__run:hover:not(:disabled) {
  border-color: var(--dt-accent);
  color: var(--dt-accent);
}

.devtools__run:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

:global(.dark-mode .devtools) {
  --dt-text: #e2e8f0;
  --dt-muted: #94a3b8;
  --dt-border: rgb(255 255 255 / 12%);
  --dt-surface: rgb(255 255 255 / 5%);
  --dt-code-bg: rgb(255 255 255 / 10%);
  --dt-ok: #4ade80;
  --dt-ok-bg: rgb(74 222 128 / 14%);
  --dt-warn: #fbbf24;
  --dt-warn-bg: rgb(251 191 36 / 16%);
  --dt-fail: #f87171;
  --dt-fail-bg: rgb(248 113 113 / 14%);
  --dt-run: #93c5fd;
  --dt-run-bg: rgb(147 197 253 / 14%);
  --dt-accent: #60a5fa;
  --dt-focus: #93c5fd;
}

:global(.dark-mode .devtools__method[data-method='GET']) {
  color: #7dd3fc;
}

:global(.dark-mode .devtools__method[data-method='POST']) {
  color: #4ade80;
}

:global(.dark-mode .devtools__method[data-method='PUT']) {
  color: #fbbf24;
}

:global(.dark-mode .devtools__method[data-method='DELETE']) {
  color: #f87171;
}

:global(.dark-mode .devtools__select) {
  color-scheme: dark;
}

:global(.dark-mode .devtools__button--primary) {
  background-color: #3b82f6;
  color: #0b1220;
}

@media (max-width: 860px) {
  .devtools__row {
    grid-template-columns: 52px minmax(0, 1fr);
    row-gap: 8px;
  }

  .devtools__result {
    grid-column: 2;
    align-items: flex-start;
    text-align: left;
  }

  .devtools__detail {
    max-width: 100%;
    white-space: normal;
  }

  .devtools__run {
    grid-column: 2;
    justify-self: start;
  }
}
</style>
