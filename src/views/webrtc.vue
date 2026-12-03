<template>
  <DocumentMain>
    <article class="webrtc">
      <header class="webrtc__header">
        <h1 class="webrtc__title">WebRTC 自测</h1>
        <p class="webrtc__hint">
          同一页面里起两个 <code class="webrtc__code">RTCPeerConnection</code> 互相连接（本地回环），
          不依赖任何信令服务器，也不需要后端。
        </p>
      </header>

      <p v-if="note !== ''" class="webrtc__note" :class="{ 'webrtc__note--error': noteIsError }">
        {{ note }}
      </p>

      <!-- 1. 环境与能力 -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">1. 环境与能力</h2>

        <dl class="webrtc__facts">
          <div class="webrtc__fact">
            <dt>RTCPeerConnection</dt>
            <dd :class="supported ? 'webrtc__ok' : 'webrtc__bad'">{{ supported ? '支持' : '不支持' }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>安全上下文</dt>
            <dd :class="secureContext ? 'webrtc__ok' : 'webrtc__bad'">
              {{ secureContext ? '是（HTTPS / localhost）' : '否（采集设备需要 HTTPS 或 localhost）' }}
            </dd>
          </div>
          <div class="webrtc__fact">
            <dt>媒体设备</dt>
            <dd>
              摄像头 {{ devices.cameras }} · 麦克风 {{ devices.microphones }} · 扬声器 {{ devices.speakers }}
            </dd>
          </div>
          <div class="webrtc__fact">
            <dt>视频编解码</dt>
            <dd>{{ codecs.video.length > 0 ? codecs.video.join('、') : '—' }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>音频编解码</dt>
            <dd>{{ codecs.audio.length > 0 ? codecs.audio.join('、') : '—' }}</dd>
          </div>
        </dl>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button" @click="refreshDevices">重新枚举设备</button>
        </div>
      </section>

      <!-- 2. 视频参数（临时） -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">2. 视频参数</h2>

        <p class="webrtc__meta">
          只存在当前页面的内存里，刷新就回默认值 —— <strong>不写 cookie，也不写 localStorage</strong>。
        </p>

        <div class="webrtc__params">
          <label class="webrtc__field">
            <span class="webrtc__field-label">分辨率</span>
            <select v-model="params.resolution" class="webrtc__select">
              <option value="source">不约束（跟随设备）</option>
              <option value="360p">640 × 360</option>
              <option value="720p">1280 × 720</option>
              <option value="1080p">1920 × 1080</option>
              <option value="1440p">2560 × 1440</option>
              <option value="2160p">3840 × 2160</option>
            </select>
          </label>

          <label class="webrtc__field">
            <span class="webrtc__field-label">帧率</span>
            <select v-model="params.frameRate" class="webrtc__select">
              <option :value="0">不限制</option>
              <option :value="15">15 fps</option>
              <option :value="24">24 fps</option>
              <option :value="30">30 fps</option>
              <option :value="60">60 fps</option>
            </select>
          </label>

          <label class="webrtc__field">
            <span class="webrtc__field-label">编码器偏好</span>
            <select v-model="params.codec" class="webrtc__select">
              <option value="">自动（浏览器决定）</option>
              <option value="VP8">VP8</option>
              <option value="VP9">VP9</option>
              <option value="H264">H.264</option>
              <option value="AV1">AV1</option>
            </select>
          </label>

          <label class="webrtc__field">
            <span class="webrtc__field-label">最大码率（kbps）</span>
            <input v-model.number="params.maxBitrateKbps" class="webrtc__select" type="number" min="0" step="100" placeholder="0 = 不限制">
          </label>

          <label class="webrtc__field">
            <span class="webrtc__field-label">降分辨率倍数</span>
            <select v-model="params.scaleDown" class="webrtc__select">
              <option :value="1">×1（不缩放）</option>
              <option :value="2">×2</option>
              <option :value="4">×4</option>
            </select>
          </label>

          <label class="webrtc__field">
            <span class="webrtc__field-label">降级策略</span>
            <select v-model="params.degradation" class="webrtc__select">
              <option value="balanced">balanced（都降一点）</option>
              <option value="maintain-framerate">保帧率（降分辨率）</option>
              <option value="maintain-resolution">保分辨率（降帧率）</option>
            </select>
          </label>
        </div>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button webrtc__button--primary" @click="applyParams">应用参数</button>
          <button type="button" class="webrtc__button webrtc__button--ghost" @click="resetParams">恢复默认</button>
          <label class="webrtc__check">
            <input v-model="strictConstraints" class="webrtc__check-input" type="checkbox">
            <span>严格匹配（exact）</span>
          </label>
        </div>

        <ul class="webrtc__list">
          <li>轨道实际：{{ effectiveTrackText }}</li>
          <li>发送参数：{{ effectiveSenderText }}</li>
        </ul>
      </section>

      <!-- 3. 本地采集 -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">3. 本地采集</h2>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button" @click="useCamera">摄像头</button>
          <button type="button" class="webrtc__button" @click="useMicrophone">麦克风</button>
          <button type="button" class="webrtc__button" @click="useScreen">共享屏幕</button>
          <button type="button" class="webrtc__button" @click="useTestPattern">测试画面</button>
          <button type="button" class="webrtc__button webrtc__button--ghost" :disabled="localStream === null" @click="stopLocal">
            停止
          </button>
        </div>

        <video ref="localVideo" class="webrtc__video" autoplay muted playsinline />

        <p class="webrtc__meta webrtc__meta--local">
          <span class="webrtc__label">本地轨道</span>
          {{ localMeta }}
        </p>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button" @click="readCapabilities">读取设备能力</button>
        </div>

        <ul v-if="capabilityLines.length > 0" class="webrtc__list">
          <li v-for="line in capabilityLines" :key="line">{{ line }}</li>
        </ul>

        <!-- 测试画面的画布：不可见，只作为 captureStream 的源。 -->
        <canvas ref="patternCanvas" class="webrtc__pattern" width="640" height="360" aria-hidden="true" />
      </section>

      <!-- 3. 回环连接 -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">4. 回环连接</h2>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button webrtc__button--primary" :disabled="connecting || !supported" @click="connect">
            {{ connecting ? '连接中…' : '建立回环' }}
          </button>
          <button type="button" class="webrtc__button webrtc__button--ghost" :disabled="pcAlive === false" @click="disconnect">
            断开
          </button>
        </div>

        <dl class="webrtc__facts">
          <div class="webrtc__fact">
            <dt>signaling</dt>
            <dd>{{ signalingState }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>connection</dt>
            <dd>{{ connectionState }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>iceConnection</dt>
            <dd>{{ iceConnectionState }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>iceGathering</dt>
            <dd>{{ iceGatheringState }}</dd>
          </div>
          <div class="webrtc__fact">
            <dt>数据通道</dt>
            <dd :class="channelReady ? 'webrtc__ok' : ''">{{ channelReady ? 'open' : '未打开' }}</dd>
          </div>
        </dl>

        <p class="webrtc__label">远端画面（A → B 收流）</p>
        <video ref="remoteVideo" class="webrtc__video" autoplay playsinline />

        <div class="webrtc__grid">
          <div v-for="sdp in sdpCards" :key="sdp.title" class="webrtc__panel">
            <p class="webrtc__label">{{ sdp.title }}</p>
            <p v-if="sdp.summary === null" class="webrtc__meta">还没有 SDP。</p>
            <ul v-else class="webrtc__list">
              <li>type：{{ sdp.summary.type }}</li>
              <li>行数：{{ sdp.summary.lines }} · 长度：{{ sdp.summary.bytes }} 字符</li>
              <li>媒体：{{ sdp.summary.media.join('、') || '—' }}</li>
              <li>编码：{{ sdp.summary.codecs.join('、') || '—' }}</li>
            </ul>
          </div>
        </div>

        <p class="webrtc__label">ICE candidate（{{ candidates.length }} 条）</p>
        <ul class="webrtc__list webrtc__list--mono">
          <li v-if="candidates.length === 0">还没有候选。</li>
          <li v-for="(item, index) in candidates" :key="index">
            {{ item.side }} · {{ item.summary.type }} · {{ item.summary.protocol }} ·
            {{ item.summary.address }}:{{ item.summary.port }}
            <span v-if="item.summary.mdns" class="webrtc__tag">mDNS</span>
          </li>
        </ul>
      </section>

      <!-- 4. 数据通道 -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">5. 数据通道</h2>

        <div class="webrtc__send">
          <input
            v-model="draft"
            class="webrtc__input"
            type="text"
            placeholder="发一条消息，对端会回显"
            :disabled="!channelReady"
            @keyup.enter="sendText"
          >
          <button type="button" class="webrtc__button" :disabled="!channelReady" @click="sendText">发送</button>
          <button type="button" class="webrtc__button webrtc__button--ghost" :disabled="!channelReady || measuring" @click="measureRtt">
            {{ measuring ? '测量中…' : '测 RTT ×10' }}
          </button>
        </div>

        <p v-if="rtt !== null" class="webrtc__meta">
          <span class="webrtc__label">RTT</span>
          平均 {{ rtt.avg }} ms · 最小 {{ rtt.min }} ms · 最大 {{ rtt.max }} ms · 丢包 {{ rtt.lost }} / {{ rtt.total }}
        </p>

        <ol class="webrtc__log">
          <li v-if="messages.length === 0" class="webrtc__log-item webrtc__log-item--sys">还没有消息。</li>
          <li
            v-for="(message, index) in messages"
            :key="index"
            class="webrtc__log-item"
            :class="`webrtc__log-item--${message.direction}`"
          >
            <span class="webrtc__log-time">{{ message.time }}</span>
            <span class="webrtc__log-dir">{{ directionLabel(message.direction) }}</span>
            <span class="webrtc__log-text">{{ message.text }}</span>
          </li>
        </ol>
      </section>

      <!-- 5. 统计 -->
      <section class="webrtc__section">
        <h2 class="webrtc__heading">6. 连接统计</h2>

        <div class="webrtc__actions">
          <button type="button" class="webrtc__button" :disabled="pcAlive === false" @click="sampleStats">采样一次 getStats</button>
        </div>

        <p v-if="stats === null" class="webrtc__meta">还没有采样。</p>
        <template v-else>
          <ul class="webrtc__list">
            <li>RTT：{{ stats.rttMs === null ? '—' : `${stats.rttMs} ms` }}</li>
            <li>本地候选：{{ stats.localCandidate ?? '—' }}</li>
            <li>远端候选：{{ stats.remoteCandidate ?? '—' }}</li>
          </ul>

          <table v-if="stats.media.length > 0" class="webrtc__table">
            <thead>
              <tr>
                <th>方向</th>
                <th>类型</th>
                <th>编码</th>
                <th>字节</th>
                <th>丢包</th>
                <th>抖动</th>
                <th>帧率</th>
                <th>分辨率</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in stats.media" :key="index">
                <td>{{ item.direction === 'inbound' ? '收' : '发' }}</td>
                <td>{{ item.kind }}</td>
                <td>{{ item.codec ?? '—' }}</td>
                <td>{{ formatBytes(item.bytes) }}</td>
                <td>{{ item.packetsLost ?? '—' }}</td>
                <td>{{ item.jitterMs === null ? '—' : `${item.jitterMs} ms` }}</td>
                <td>{{ item.fps === null ? '—' : item.fps }}</td>
                <td>{{ item.width !== null && item.height !== null ? `${item.width}×${item.height}` : '—' }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="webrtc__meta">这次采样里没有 RTP 流（只建了数据通道时就是这样）。</p>
        </template>
      </section>
    </article>
  </DocumentMain>
</template>

<script setup lang="ts">
/**
 * WebRTC 协议自测页（`/webrtc`）。
 *
 * ⚠️ 与站内其他页面**没有关系**：不读配置、不调后端、不写 cookie，
 * 也不在侧栏导航里出现，只能直接输地址访问。
 *
 * 核心思路是**本地回环**：同一页面里建两个 `RTCPeerConnection`，
 * 手动把 offer / answer 从 A 交给 B，中间没有信令服务器。两端在同一个
 * 进程里，ICE 用 host 候选就能直连，所以整页可以离线跑通。
 *
 * 六个部分对应协议链路的各段：
 *   1. 能力探测（编解码器、设备）
 *   2. 视频参数（分辨率 / 帧率 / 编码器偏好 / 码率 / 降采样，**临时值不持久化**）
 *   3. 本地采集（getUserMedia / getDisplayMedia / canvas.captureStream）
 *   4. 连接建立（SDP 交换 + ICE 收集 + 状态机）
 *   5. 数据通道（SCTP，回显 + RTT）
 *   6. getStats（RTP 收发统计、候选对）
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'

import DocumentMain from '../components/layout/DocumentMain.vue'
import {
  collectPeerStats,
  formatBytes,
  listCodecs,
  listMediaDevices,
  summarizeCandidate,
  summarizeSdp,
  waitForIceGathering,
} from '../utils/webrtc'
import type { CandidateSummary, MediaDeviceSummary, PeerStats, SdpSummary } from '../utils/webrtc'

interface LogMessage {
  direction: 'out' | 'in' | 'sys'
  text: string
  time: string
}

interface CandidateRow {
  side: 'A' | 'B'
  summary: CandidateSummary
}

/* ---------------- 环境 ---------------- */

const supported = typeof window !== 'undefined' && 'RTCPeerConnection' in window
const secureContext = typeof window !== 'undefined' && window.isSecureContext

const devices = ref<MediaDeviceSummary>({ cameras: 0, microphones: 0, speakers: 0, labels: [] })
const codecs = ref(listCodecs())

const note = ref('')
const noteIsError = ref(false)

function setNote(text: string, isError = false): void {
  note.value = text
  noteIsError.value = isError
}

/* ---------------- 视频参数（临时，不持久化） ---------------- */

/**
 * ⚠️ 这些值**只活在组件内存里**：不写 cookie、不写 localStorage，刷新即回默认。
 * 自测页刻意不做持久化 —— 每次想测什么参数就当场选。
 */
const defaultParams = {
  resolution: '720p',
  frameRate: 30,
  codec: '',
  maxBitrateKbps: 0,
  scaleDown: 1,
  degradation: 'balanced',
}

const params = reactive({ ...defaultParams })

/**
 * 约束模式：`ideal`（默认，浏览器挑最接近的）↔ `exact`（不给就报错）。
 * 用 exact 才能区分「浏览器没给」和「设备真没有」。
 */
const strictConstraints = ref(false)

/** 分辨率档位 → 目标尺寸。`source` 表示不约束（测试画面兜底 640×360）。 */
const resolutionTable: Record<string, { width: number, height: number }> = {
  '360p': { width: 640, height: 360 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
  '2160p': { width: 3840, height: 2160 },
}

type SourceKind = 'none' | 'camera' | 'microphone' | 'screen' | 'pattern'

/** 当前采集源，决定「应用参数」时怎么重建。 */
const sourceKind = ref<SourceKind>('none')

/** 生效参数：从轨道和 sender 里**读回来的真实值**，不是表单里的期望值。 */
const capabilityLines = ref<string[]>([])
const effectiveTrackText = ref('未采集。')
const effectiveSenderText = ref('还没建立连接。')

function refreshEffective(): void {
  const settings = localStream.value?.getVideoTracks()[0]?.getSettings()

  effectiveTrackText.value =
    settings === undefined
      ? '未采集。'
      : `${settings.width ?? '?'}×${settings.height ?? '?'} @ ${
          settings.frameRate === undefined ? '?' : Math.round(settings.frameRate)
        } fps`

  const pc = pc1

  if (pc === null) {
    effectiveSenderText.value = '还没建立连接。'
    return
  }

  const sender = pc.getSenders().find((item) => item.track?.kind === 'video')
  const parameters = sender?.getParameters()
  const encoding = parameters?.encodings?.[0]

  if (encoding === undefined) {
    effectiveSenderText.value = '发送端还没有视频轨道。'
    return
  }

  const bitrate = encoding.maxBitrate === undefined ? '不限' : `${Math.round(encoding.maxBitrate / 1000)} kbps`
  const fps = encoding.maxFramerate === undefined ? '不限' : `${encoding.maxFramerate} fps`
  const scale = encoding.scaleResolutionDownBy ?? 1

  effectiveSenderText.value = `码率 ${bitrate} · 帧率上限 ${fps} · 降采样 ×${scale} · ${
    parameters?.degradationPreference ?? 'balanced'
  }`
}

/** 表单 → `getUserMedia` 的视频约束。 */
function videoConstraints(): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {}
  const size = resolutionTable[params.resolution]
  const strict = strictConstraints.value

  if (size !== undefined) {
    constraints.width = strict ? { exact: size.width } : { ideal: size.width }
    constraints.height = strict ? { exact: size.height } : { ideal: size.height }
  }

  if (params.frameRate > 0) {
    constraints.frameRate = strict ? { exact: params.frameRate } : { ideal: params.frameRate }
  }

  return constraints
}

/* ---------------- 本地媒体 ---------------- */

/** `MediaStream` 不要做成深层响应式，`shallowRef` 足够（只有整体替换）。 */
const localStream = shallowRef<MediaStream | null>(null)
const remoteStream = shallowRef<MediaStream | null>(null)

const localVideo = ref<HTMLVideoElement | null>(null)
const remoteVideo = ref<HTMLVideoElement | null>(null)
const patternCanvas = ref<HTMLCanvasElement | null>(null)

let patternTimer: number | null = null

const localMeta = computed(() => {
  const stream = localStream.value
  if (stream === null) return '未采集。'

  return stream
    .getTracks()
    .map((track) => {
      const settings = track.getSettings()
      const bits: string[] = [track.kind, track.label !== '' ? track.label : '（无标签）']

      if (settings.width !== undefined && settings.height !== undefined) {
        bits.push(`${settings.width}×${settings.height}`)
      }
      if (settings.frameRate !== undefined) bits.push(`${Math.round(settings.frameRate)} fps`)
      if (track.kind === 'audio' && settings.sampleRate !== undefined) bits.push(`${settings.sampleRate} Hz`)

      return bits.join(' · ')
    })
    .join('；')
})

function describeError(cause: unknown): string {
  if (cause instanceof DOMException) {
    if (cause.name === 'NotAllowedError') return '权限被拒绝，请在地址栏或系统设置里允许后重试。'
    if (cause.name === 'NotFoundError') return '没有找到可用设备。'
    if (cause.name === 'NotReadableError') return '设备被其他程序占用了。'
    if (cause.name === 'AbortError') return '采集被中断。'
    if (cause.name === 'OverconstrainedError') return `设备不支持这组约束：${cause.message}`

    return `${cause.name}：${cause.message}`
  }

  if (cause instanceof Error) return cause.message

  return String(cause)
}

function stopLocal(): void {
  if (patternTimer !== null) {
    cancelAnimationFrame(patternTimer)
    patternTimer = null
  }

  const stream = localStream.value
  if (stream !== null) {
    for (const track of stream.getTracks()) track.stop()
  }

  localStream.value = null
  sourceKind.value = 'none'
  capabilityLines.value = []
  refreshEffective()
}

/**
 * 读设备真实能力（`getCapabilities()`）。
 *
 * ⚠️ 必须**先有活着的视频轨道**才拿得到：未授权时浏览器只给空壳，
 * 拿不到分辨率/帧率上限。所以这里不自己开流，只读当前轨道。
 */
function readCapabilities(): void {
  const track = localStream.value?.getVideoTracks()[0]

  if (track === undefined) {
    capabilityLines.value = []
    setNote('先采集一路视频（摄像头或测试画面），再读设备能力。', true)
    return
  }

  if (typeof track.getCapabilities !== 'function') {
    capabilityLines.value = []
    setNote('当前浏览器不支持 getCapabilities()。', true)
    return
  }

  const caps = track.getCapabilities()
  const settings = track.getSettings()

  // 画布轨道（测试画面）不是真实设备，能力对象基本是空的，直接说清楚。
  if (caps.width === undefined && caps.height === undefined && caps.frameRate === undefined) {
    capabilityLines.value = []
    setNote('这条轨道没有暴露设备能力（测试画面不是真实设备）。', true)
    return
  }

  const max = (range: { max?: number } | undefined): string =>
    range?.max === undefined ? '—' : String(range.max)

  const lines: string[] = [
    `分辨率上限：${max(caps.width)} × ${max(caps.height)}`,
    `帧率上限：${max(caps.frameRate)} fps`,
    `当前实际：${settings.width ?? '?'} × ${settings.height ?? '?'} @ ${
      settings.frameRate === undefined ? '?' : Math.round(settings.frameRate)
    } fps`,
  ]

  if (caps.deviceId !== undefined && caps.deviceId !== '') {
    lines.push(`deviceId：${caps.deviceId}`)
  }

  capabilityLines.value = lines
  setNote('')
}

function replaceLocalStream(stream: MediaStream, kind: SourceKind): void {
  stopLocal()
  localStream.value = stream
  sourceKind.value = kind
  log('sys', `本地轨道：${stream.getTracks().map((track) => track.kind).join(' + ')}`)
  refreshEffective()
  void attachToSender(stream)
}

/**
 * 连接已经建立时换轨道：`replaceTrack()` 直接替换，**不需要重新协商**。
 * 如果这个连接里原本就没有视频 sender，新增轨道必须重新 offer/answer，
 * 这里只提示重连，不做半套重协商。
 */
async function attachToSender(stream: MediaStream): Promise<void> {
  const pc = pc1
  if (pc === null) return

  const track = stream.getVideoTracks()[0]
  if (track === undefined) return

  const sender = pc.getSenders().find((item) => item.track?.kind === 'video')

  if (sender === undefined) {
    log('sys', '连接里没有视频 sender，新轨道要重新建立连接才会发出去。')
    return
  }

  try {
    await sender.replaceTrack(track)
    log('sys', '已用 replaceTrack 换上新轨道（不重新协商）')
  } catch (cause) {
    log('sys', `replaceTrack 失败：${describeError(cause)}`)
  }
}

async function requestUserMedia(constraints: MediaStreamConstraints, kind: SourceKind): Promise<void> {
  if (navigator.mediaDevices?.getUserMedia === undefined) {
    setNote('当前环境不支持 getUserMedia（需要 HTTPS 或 localhost）。', true)
    return
  }

  /*
   * ⚠️ 先停旧轨道，再发新请求。
   *
   * 同一个摄像头被两路请求同时占着时，新请求可能沿用旧流的格式（典型症状：
   * 已经开着 720p，再请求 1920×1080 还是回 720p）。先释放再申请，格式才会重新协商。
   */
  const hadPrevious = localStream.value !== null
  stopLocal()

  try {
    replaceLocalStream(await navigator.mediaDevices.getUserMedia(constraints), kind)
    setNote('')
  } catch (cause) {
    setNote(`采集失败：${describeError(cause)}`, true)

    if (hadPrevious) log('sys', '旧轨道已经停止，重新点一次采集按钮就能恢复。')
  }
}

/** 请求值与实际值不一致时给出解释，而不是让用户以为「参数没生效」。 */
function reportActualSize(): void {
  const requested = resolutionTable[params.resolution]
  const actual = localStream.value?.getVideoTracks()[0]?.getSettings()

  if (requested === undefined || actual?.width === undefined || actual.height === undefined) return
  if (actual.width >= requested.width && actual.height >= requested.height) return

  setNote(
    `请求 ${requested.width}×${requested.height}，实际只拿到 ${actual.width}×${actual.height}。` +
      '浏览器会挑最近的可用档位；勾上「严格匹配（exact）」再试一次 —— 报错就说明设备确实不支持这一档。',
  )
}

function useCamera(): void {
  void requestUserMedia({ video: videoConstraints() }, 'camera')
}

function useMicrophone(): void {
  void requestUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }, 'microphone')
}

async function useScreen(): Promise<void> {
  if (navigator.mediaDevices?.getDisplayMedia === undefined) {
    setNote('当前浏览器不支持共享屏幕。', true)
    return
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true })
    replaceLocalStream(stream, 'screen')
    setNote('')

    // 用户点浏览器自带的「停止共享」时，轨道会 ended，这里同步清掉预览。
    const track = stream.getVideoTracks()[0]
    track?.addEventListener('ended', () => {
      if (localStream.value === stream) stopLocal()
    })
  } catch (cause) {
    setNote(`共享屏幕失败：${describeError(cause)}`, true)
  }
}

/**
 * 合成测试画面：画布上画一块移动的色块，再用 `captureStream` 变成视频流。
 * 好处是**不需要任何设备权限**，也能把「编码 → 传输 → 解码」整条链路跑一遍。
 */
function useTestPattern(): void {
  const canvas = patternCanvas.value
  if (canvas === null) return

  const context = canvas.getContext('2d')
  if (context === null) {
    setNote('无法创建 2D 画布上下文。', true)
    return
  }

  if (typeof canvas.captureStream !== 'function') {
    setNote('当前浏览器不支持 canvas.captureStream。', true)
    return
  }

  stopLocal()

  // 画布尺寸跟着参数走。改 width/height 会重置画布状态，所以放在 stopLocal() 之后、绘制之前。
  const size = resolutionTable[params.resolution] ?? { width: 640, height: 360 }
  const fps = params.frameRate > 0 ? params.frameRate : 30

  canvas.width = size.width
  canvas.height = size.height

  /*
   * ⚠️ 顺序很重要：**先换流，再启动绘制循环**。
   *
   * `replaceLocalStream()` 内部会调 `stopLocal()`，而 `stopLocal()` 会
   * `cancelAnimationFrame(patternTimer)`。如果先 `draw()` 再换流，刚排上的那一帧
   * 会被自己取消掉 —— 画布永远停在第一帧，`captureStream` 的 media-source
   * 一直停在 `frames=1`，对端看到的是一张静止图，编码器也几乎不出包。
   */
  replaceLocalStream(canvas.captureStream(fps), 'pattern')

  const draw = (): void => {
    const width = canvas.width
    const height = canvas.height
    const now = performance.now()

    context.fillStyle = '#0f172a'
    context.fillRect(0, 0, width, height)

    const x = ((now / 6) % (width + 160)) - 80
    context.fillStyle = '#38bdf8'
    context.fillRect(x, height / 2 - 40, 160, 80)

    context.fillStyle = '#f8fafc'
    context.font = '16px ui-monospace, SFMono-Regular, Menlo, monospace'
    context.fillText('WebRTC test pattern', 16, 30)
    context.fillText(`${now.toFixed(0)} ms`, 16, 54)

    patternTimer = requestAnimationFrame(draw)
  }

  draw()
  setNote('')
}

/* ---------------- 应用参数 ---------------- */

/**
 * 编码器偏好。⚠️ 必须在 `createOffer()` **之前**设，已协商的会话改不动。
 * RTX（重传）要一起留着，否则丢包没法重传。
 */
function applyCodecPreference(pc: RTCPeerConnection): void {
  if (params.codec === '') return
  if (typeof RTCRtpSender === 'undefined' || typeof RTCRtpSender.getCapabilities !== 'function') return

  const capabilities = RTCRtpSender.getCapabilities('video')
  if (capabilities === null) return

  const wanted = capabilities.codecs.filter(
    (item) => item.mimeType.toLowerCase() === `video/${params.codec.toLowerCase()}`,
  )

  if (wanted.length === 0) {
    log('sys', `当前浏览器没有 ${params.codec} 编码器，沿用默认偏好。`)
    return
  }

  const rtx = capabilities.codecs.filter((item) => item.mimeType.toLowerCase() === 'video/rtx')

  for (const transceiver of pc.getTransceivers()) {
    if (transceiver.sender.track?.kind !== 'video') continue
    if (typeof transceiver.setCodecPreferences !== 'function') continue

    try {
      transceiver.setCodecPreferences([...wanted, ...rtx])
      log('sys', `编码器偏好已设为 ${params.codec}`)
    } catch (cause) {
      log('sys', `setCodecPreferences 失败：${describeError(cause)}`)
    }
  }
}

/** 发送端参数。`setParameters()` 在协商完成后才有效，`encodings` 为空就直接跳过。 */
async function applySenderParams(pc: RTCPeerConnection): Promise<void> {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue

    const parameters = sender.getParameters()
    const encoding = parameters.encodings?.[0]

    if (encoding === undefined) continue

    if (params.maxBitrateKbps > 0) encoding.maxBitrate = params.maxBitrateKbps * 1000
    else delete encoding.maxBitrate

    if (params.frameRate > 0) encoding.maxFramerate = params.frameRate
    else delete encoding.maxFramerate

    encoding.scaleResolutionDownBy = params.scaleDown
    parameters.degradationPreference = params.degradation as RTCDegradationPreference

    try {
      await sender.setParameters(parameters)
      log('sys', '发送参数已生效（setParameters）')
    } catch (cause) {
      log('sys', `setParameters 失败：${describeError(cause)}`)
    }
  }

  refreshEffective()
}

async function applyParams(): Promise<void> {
  setNote('')

  if (sourceKind.value === 'camera') {
    await requestUserMedia({ video: videoConstraints() }, 'camera')
    reportActualSize()
  } else if (sourceKind.value === 'pattern') {
    useTestPattern()
  } else if (sourceKind.value === 'screen') {
    setNote('共享屏幕的分辨率由用户在系统弹窗里选，这里的参数改不了它。')
  }

  if (pc1 !== null) {
    if (params.codec !== '') {
      log('sys', '编码器偏好只在建立连接时确定，已连接的会话要重新连接才生效。')
    }

    await applySenderParams(pc1)
  }

  refreshEffective()
}

function resetParams(): void {
  Object.assign(params, defaultParams)
  setNote('已恢复默认值 —— 点「应用参数」才会真正生效。')
}

watch(localStream, (stream) => {
  if (localVideo.value !== null) localVideo.value.srcObject = stream
}, { flush: 'post' })

watch(remoteStream, (stream) => {
  if (remoteVideo.value !== null) remoteVideo.value.srcObject = stream
}, { flush: 'post' })

/* ---------------- 连接状态 ---------------- */

const signalingState = ref('—')
const connectionState = ref('—')
const iceConnectionState = ref('—')
const iceGatheringState = ref('—')

const connecting = ref(false)
const channelReady = ref(false)
const pcAlive = ref(false)

const sdpLocal = ref<SdpSummary | null>(null)
const sdpRemote = ref<SdpSummary | null>(null)
const candidates = ref<CandidateRow[]>([])

const sdpCards = computed(() => [
  { title: 'A 的本地描述（offer）', summary: sdpLocal.value },
  { title: 'B 的本地描述（answer）', summary: sdpRemote.value },
])

let pc1: RTCPeerConnection | null = null
let pc2: RTCPeerConnection | null = null
let dataChannel: RTCDataChannel | null = null

function bindPeer(pc: RTCPeerConnection, label: string, mirror: boolean): void {
  const refresh = (): void => {
    if (!mirror) return

    signalingState.value = pc.signalingState
    connectionState.value = pc.connectionState
    iceConnectionState.value = pc.iceConnectionState
    iceGatheringState.value = pc.iceGatheringState
  }

  pc.addEventListener('signalingstatechange', () => {
    refresh()
    log('sys', `${label} signaling → ${pc.signalingState}`)
  })

  pc.addEventListener('iceconnectionstatechange', () => {
    refresh()
    log('sys', `${label} iceConnection → ${pc.iceConnectionState}`)
  })

  pc.addEventListener('icegatheringstatechange', () => {
    refresh()
    log('sys', `${label} iceGathering → ${pc.iceGatheringState}`)
  })

  pc.addEventListener('connectionstatechange', () => {
    refresh()
    log('sys', `${label} connection → ${pc.connectionState}`)
  })
}

function recordCandidate(side: 'A' | 'B', candidate: RTCIceCandidate | null): void {
  const summary = summarizeCandidate(candidate)
  if (summary === null) return

  candidates.value.push({ side, summary })
  if (candidates.value.length > 40) candidates.value.shift()
}

async function connect(): Promise<void> {
  if (!supported) {
    setNote('当前浏览器不支持 RTCPeerConnection。', true)
    return
  }

  disconnect()

  connecting.value = true
  setNote('')
  candidates.value = []
  signalingState.value = '—'
  connectionState.value = '—'
  iceConnectionState.value = '—'
  iceGatheringState.value = '—'
  sdpLocal.value = null
  sdpRemote.value = null

  log('sys', '开始建立本地回环连接…')

  if (localStream.value === null) {
    useTestPattern()
    log('sys', '没有本地媒体，已自动使用测试画面。')
  }

  // iceServers 留空：两端都在本机，host 候选就能连通，不去问 STUN。
  const a = new RTCPeerConnection({ iceServers: [] })
  const b = new RTCPeerConnection({ iceServers: [] })

  pc1 = a
  pc2 = b
  pcAlive.value = true

  bindPeer(a, 'A', true)
  bindPeer(b, 'B', false)

  a.onicecandidate = (event) => recordCandidate('A', event.candidate)
  b.onicecandidate = (event) => recordCandidate('B', event.candidate)

  b.ontrack = (event) => {
    remoteStream.value = event.streams[0] ?? new MediaStream([event.track])
    log('sys', `B 收到远端轨道：${event.track.kind}`)
  }

  const local = localStream.value
  if (local !== null) {
    for (const track of local.getTracks()) a.addTrack(track, local)
  }

  // ⚠️ 必须在 createOffer() 之前设，协商完就改不动了。
  applyCodecPreference(a)

  const channel = a.createDataChannel('probe', { ordered: true })
  bindChannel(channel)

  b.ondatachannel = (event) => {
    const remote = event.channel

    remote.onmessage = (message) => {
      const text = String(message.data)

      // 对端只做两件事：ping 回 pong，其余原样回显。
      if (text.startsWith('ping:')) {
        remote.send(`pong:${text.slice('ping:'.length)}`)
        return
      }

      remote.send(`回声：${text}`)
    }
  }

  try {
    const offer = await a.createOffer()
    await a.setLocalDescription(offer)

    await waitForIceGathering(a)
    sdpLocal.value = summarizeSdp(a.localDescription)

    const localOffer = a.localDescription
    if (localOffer === null) throw new Error('本地 offer 为空')

    await b.setRemoteDescription(localOffer)

    const answer = await b.createAnswer()
    await b.setLocalDescription(answer)

    await waitForIceGathering(b)
    sdpRemote.value = summarizeSdp(b.localDescription)

    const localAnswer = b.localDescription
    if (localAnswer === null) throw new Error('本地 answer 为空')

    await a.setRemoteDescription(localAnswer)

    // 协商完成后 encodings 才存在，这时 setParameters 才有东西可改。
    await applySenderParams(a)

    a.addEventListener('connectionstatechange', () => {
      if (a.connectionState === 'connected') void applySenderParams(a)
    })

    log('sys', 'SDP 交换完成，等待 ICE 连通。')
  } catch (cause) {
    setNote(`建立连接失败：${describeError(cause)}`, true)
    disconnect()
  } finally {
    connecting.value = false
    refreshEffective()
  }
}

function disconnect(): void {
  for (const pc of [pc1, pc2]) {
    if (pc === null) continue

    pc.onicecandidate = null
    pc.ondatachannel = null
    pc.ontrack = null
    pc.close()
  }

  pc1 = null
  pc2 = null
  dataChannel = null
  channelReady.value = false
  pcAlive.value = false
  remoteStream.value = null
  pendingPings.clear()

  signalingState.value = '—'
  connectionState.value = '—'
  iceConnectionState.value = '—'
  iceGatheringState.value = '—'

  refreshEffective()
}

/* ---------------- 数据通道 ---------------- */

const draft = ref('')
const messages = ref<LogMessage[]>([])
const rtt = ref<{ avg: number, min: number, max: number, lost: number, total: number } | null>(null)
const measuring = ref(false)

const pendingPings = new Map<string, (ms: number) => void>()

function log(direction: LogMessage['direction'], text: string): void {
  messages.value.push({
    direction,
    text,
    time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
  })

  if (messages.value.length > 80) {
    messages.value.splice(0, messages.value.length - 80)
  }
}

function directionLabel(direction: LogMessage['direction']): string {
  if (direction === 'out') return '→'
  if (direction === 'in') return '←'

  return '·'
}

function bindChannel(channel: RTCDataChannel): void {
  dataChannel = channel

  channel.onopen = () => {
    channelReady.value = true
    log('sys', `数据通道「${channel.label}」已打开`)
  }

  channel.onclose = () => {
    channelReady.value = false
    log('sys', '数据通道已关闭')
  }

  channel.onerror = () => {
    log('sys', '数据通道出错')
  }

  channel.onmessage = (event) => {
    handleIncoming(String(event.data))
  }
}

function handleIncoming(raw: string): void {
  if (raw.startsWith('pong:')) {
    recordPong(raw)
    return
  }

  log('in', raw)
}

function sendText(): void {
  const text = draft.value.trim()

  if (text === '') return

  if (!channelReady.value || dataChannel === null) {
    setNote('数据通道还没打开。', true)
    return
  }

  dataChannel.send(text)
  log('out', text)
  draft.value = ''
}

function recordPong(raw: string): void {
  const [, seq, startedAt] = raw.split(':')
  const started = Number(startedAt)

  if (seq === undefined || !Number.isFinite(started)) return

  const resolve = pendingPings.get(seq)
  if (resolve === undefined) return

  pendingPings.delete(seq)
  resolve(performance.now() - started)
}

function sendPing(seq: number): Promise<number> {
  return new Promise((resolve) => {
    if (dataChannel === null) {
      resolve(-1)
      return
    }

    const timer = setTimeout(() => {
      pendingPings.delete(String(seq))
      resolve(-1)
    }, 1000)

    pendingPings.set(String(seq), (ms) => {
      clearTimeout(timer)
      resolve(ms)
    })

    dataChannel.send(`ping:${seq}:${performance.now()}`)
  })
}

async function measureRtt(): Promise<void> {
  if (!channelReady.value) return

  measuring.value = true
  const samples: number[] = []
  let lost = 0

  for (let seq = 0; seq < 10; seq += 1) {
    const elapsed = await sendPing(seq)

    if (elapsed < 0) lost += 1
    else samples.push(elapsed)
  }

  if (samples.length === 0) {
    rtt.value = { avg: 0, min: 0, max: 0, lost, total: 10 }
    log('sys', 'RTT 测量全部超时。')
  } else {
    const sum = samples.reduce((total, value) => total + value, 0)
    rtt.value = {
      avg: Math.round(sum / samples.length),
      min: Math.round(Math.min(...samples)),
      max: Math.round(Math.max(...samples)),
      lost,
      total: 10,
    }
    log('sys', `RTT 测量完成：平均 ${rtt.value.avg} ms（${samples.length}/10 收到）`)
  }

  measuring.value = false
}

/* ---------------- 统计 ---------------- */

const stats = ref<PeerStats | null>(null)

async function sampleStats(): Promise<void> {
  if (pc1 === null) {
    setNote('还没有建立连接。', true)
    return
  }

  try {
    stats.value = await collectPeerStats(pc1)
  } catch (cause) {
    setNote(`采样失败：${describeError(cause)}`, true)
  }
}

/* ---------------- 生命周期 ---------------- */

async function refreshDevices(): Promise<void> {
  devices.value = await listMediaDevices()
}

onMounted(() => {
  void refreshDevices()
})

onBeforeUnmount(() => {
  stopLocal()
  disconnect()
})
</script>

<style scoped>
.webrtc {
  --wr-title: #0f172a;
  --wr-text: #1e293b;
  --wr-muted: #64748b;
  --wr-border: rgb(15 23 42 / 12%);
  --wr-surface: rgb(255 255 255 / 62%);
  --wr-surface-alt: rgb(15 23 42 / 4%);
  --wr-accent: #2563eb;
  --wr-accent-text: #ffffff;
  --wr-focus: rgb(37 99 235 / 45%);
  --wr-ok: #15803d;
  --wr-bad: #dc2626;
  --wr-code-bg: rgb(37 99 235 / 10%);
  --wr-video-bg: rgb(15 23 42 / 88%);

  color: var(--wr-text);
}

/* ⚠️ `:global()` 是整体替换，完整选择器必须写在括号里。 */
:global(.dark-mode .webrtc) {
  --wr-title: #f8fafc;
  --wr-text: #e2e8f0;
  --wr-muted: #94a3b8;
  --wr-border: rgb(255 255 255 / 14%);
  --wr-surface: rgb(15 23 42 / 45%);
  --wr-surface-alt: rgb(255 255 255 / 6%);
  --wr-accent: #3b82f6;
  --wr-accent-text: #ffffff;
  --wr-focus: rgb(125 211 252 / 55%);
  --wr-ok: #4ade80;
  --wr-bad: #fca5a5;
  --wr-code-bg: rgb(125 211 252 / 16%);
  --wr-video-bg: rgb(2 6 23 / 85%);

  /* 让原生 select / number 的控件外壳也跟着变深，否则下拉列表还是白的。 */
  color-scheme: dark;
}

.webrtc__header {
  margin-bottom: 18px;
}

.webrtc__title {
  margin: 0;
  color: var(--wr-title);
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.35;
}

.webrtc__hint {
  margin: 6px 0 0;
  color: var(--wr-muted);
  font-size: 0.9rem;
  line-height: 1.6;
}

.webrtc__code {
  padding: 1px 5px;
  border-radius: 5px;
  background-color: var(--wr-code-bg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.86em;
}

.webrtc__note {
  margin: 0 0 16px;
  padding: 8px 12px;
  border-radius: 10px;
  background-color: var(--wr-surface-alt);
  color: var(--wr-muted);
  font-size: 0.88rem;
  line-height: 1.55;
}

.webrtc__note--error {
  background-color: rgb(220 38 38 / 10%);
  color: var(--wr-bad);
}

.webrtc__section {
  padding: 18px 0;
  border-top: 1px solid var(--wr-border);
}

.webrtc__section:first-of-type {
  border-top: none;
  padding-top: 4px;
}

.webrtc__heading {
  margin: 0 0 12px;
  color: var(--wr-title);
  font-size: 1.05rem;
  font-weight: 600;
}

.webrtc__facts {
  display: grid;
  gap: 8px;
  margin: 0 0 12px;
}

.webrtc__fact {
  display: flex;
  gap: 12px;
  align-items: baseline;
  font-size: 0.88rem;
  line-height: 1.6;
}

.webrtc__fact dt {
  flex: 0 0 118px;
  color: var(--wr-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.82rem;
}

.webrtc__fact dd {
  min-width: 0;
  margin: 0;
  word-break: break-word;
}

.webrtc__ok {
  color: var(--wr-ok);
}

.webrtc__bad {
  color: var(--wr-bad);
}

.webrtc__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.webrtc__button {
  padding: 7px 14px;
  border: 1px solid var(--wr-border);
  border-radius: 999px;
  background-color: var(--wr-surface);
  color: var(--wr-text);
  font-size: 0.85rem;
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease;
}

.webrtc__button:hover:not(:disabled) {
  border-color: var(--wr-accent);
  color: var(--wr-accent);
}

.webrtc__button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.webrtc__button--primary {
  border-color: transparent;
  background-color: var(--wr-accent);
  color: var(--wr-accent-text);
}

.webrtc__button--primary:hover:not(:disabled) {
  border-color: transparent;
  color: var(--wr-accent-text);
  filter: brightness(1.08);
}

.webrtc__button--ghost {
  background-color: transparent;
}

.webrtc__button:focus-visible {
  outline: 2px solid var(--wr-focus);
  outline-offset: 2px;
}

/* 参数表单：两列自适应，窄屏自动堆成一列。 */
.webrtc__params {
  display: grid;
  gap: 10px 16px;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  margin-bottom: 12px;
}

.webrtc__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.webrtc__field-label {
  color: var(--wr-muted);
  font-size: 0.78rem;
}

.webrtc__select {
  width: 100%;
  padding: 7px 10px;
  border: 1px solid var(--wr-border);
  border-radius: 9px;
  background-color: var(--wr-surface);
  color: var(--wr-text);
  font-family: inherit;
  font-size: 0.85rem;
}

.webrtc__select:focus-visible {
  outline: 2px solid var(--wr-focus);
  outline-offset: 1px;
}

.webrtc__check {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid var(--wr-border);
  border-radius: 999px;
  color: var(--wr-muted);
  font-size: 0.82rem;
  cursor: pointer;
  user-select: none;
}

.webrtc__check-input {
  margin: 0;
  accent-color: var(--wr-accent);
}

.webrtc__video {
  display: block;
  width: 100%;
  max-width: 480px;
  aspect-ratio: 16 / 9;
  margin-bottom: 10px;
  border: 1px solid var(--wr-border);
  border-radius: 12px;
  background-color: var(--wr-video-bg);
  object-fit: contain;
}

.webrtc__pattern {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.webrtc__meta {
  margin: 0 0 12px;
  color: var(--wr-muted);
  font-size: 0.84rem;
  line-height: 1.6;
  word-break: break-word;
}

.webrtc__label {
  margin: 0 0 6px;
  color: var(--wr-muted);
  font-size: 0.78rem;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.webrtc__grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  margin-bottom: 14px;
}

.webrtc__panel {
  padding: 10px 12px;
  border: 1px solid var(--wr-border);
  border-radius: 12px;
  background-color: var(--wr-surface-alt);
}

.webrtc__list {
  margin: 0 0 12px;
  padding-left: 18px;
  font-size: 0.84rem;
  line-height: 1.7;
  word-break: break-word;
}

.webrtc__list--mono {
  max-height: 190px;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.78rem;
}

.webrtc__tag {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background-color: var(--wr-code-bg);
  font-size: 0.72rem;
}

.webrtc__send {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.webrtc__input {
  flex: 1 1 200px;
  min-width: 0;
  padding: 8px 12px;
  border: 1px solid var(--wr-border);
  border-radius: 10px;
  background-color: var(--wr-surface);
  color: var(--wr-text);
  font-size: 0.88rem;
}

.webrtc__input:focus-visible {
  outline: 2px solid var(--wr-focus);
  outline-offset: 1px;
}

.webrtc__log {
  max-height: 240px;
  margin: 0 0 12px;
  padding: 10px 12px;
  overflow: auto;
  border: 1px solid var(--wr-border);
  border-radius: 12px;
  background-color: var(--wr-surface-alt);
  list-style: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.78rem;
  line-height: 1.65;
}

.webrtc__log-item {
  display: flex;
  gap: 8px;
  color: var(--wr-text);
  word-break: break-word;
}

.webrtc__log-item--sys {
  color: var(--wr-muted);
}

.webrtc__log-item--out .webrtc__log-dir {
  color: var(--wr-accent);
}

.webrtc__log-item--in .webrtc__log-dir {
  color: var(--wr-ok);
}

.webrtc__log-time {
  flex: 0 0 auto;
  color: var(--wr-muted);
}

.webrtc__log-dir {
  flex: 0 0 10px;
}

.webrtc__log-text {
  min-width: 0;
}

.webrtc__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}

.webrtc__table th,
.webrtc__table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--wr-border);
  text-align: left;
  white-space: nowrap;
}

.webrtc__table th {
  color: var(--wr-muted);
  font-weight: 500;
}

@media (max-width: 768px) {
  .webrtc__fact {
    display: block;
  }

  .webrtc__fact dt {
    flex: none;
    margin-bottom: 2px;
  }

  .webrtc__video {
    max-width: 100%;
  }

  .webrtc__table {
    display: block;
    overflow-x: auto;
  }
}
</style>
