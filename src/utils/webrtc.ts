/**
 * WebRTC 自测页用到的**纯函数**：能力探测、SDP / ICE 摘要、getStats 归纳。
 *
 * ⚠️ 这里不持有任何连接状态、不 import Vue —— 连接生命周期全在
 * `views/webrtc.vue` 里管，本文件只负责「把浏览器原生对象翻译成可读数据」。
 */

/* ---------------- 能力探测 ---------------- */

export interface MediaDeviceSummary {
  cameras: number
  microphones: number
  speakers: number
  /** 设备名：未授权时浏览器会返回空字符串，所以只用来判断「有没有设备」。 */
  labels: string[]
}

/**
 * 枚举媒体设备。
 *
 * ⚠️ 未授权时 `label` 是空串（隐私保护），但 `kind` 仍然准确，
 * 所以只数个数，不拿 label 当身份用。
 */
export async function listMediaDevices(): Promise<MediaDeviceSummary> {
  const summary: MediaDeviceSummary = { cameras: 0, microphones: 0, speakers: 0, labels: [] }

  if (typeof navigator === 'undefined' || navigator.mediaDevices?.enumerateDevices === undefined) {
    return summary
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices()

    for (const device of devices) {
      if (device.kind === 'videoinput') summary.cameras += 1
      else if (device.kind === 'audioinput') summary.microphones += 1
      else if (device.kind === 'audiooutput') summary.speakers += 1

      if (device.label !== '') summary.labels.push(device.label)
    }
  } catch {
    // 枚举失败（比如被权限策略禁用）就当没有设备，页面照样能测数据通道。
  }

  return summary
}

export interface CodecSummary {
  audio: string[]
  video: string[]
}

/** 浏览器支持的收发编解码器（`RTCRtpSender.getCapabilities`）。 */
export function listCodecs(): CodecSummary {
  const read = (kind: 'audio' | 'video'): string[] => {
    if (typeof RTCRtpSender === 'undefined' || typeof RTCRtpSender.getCapabilities !== 'function') {
      return []
    }

    const codecs = RTCRtpSender.getCapabilities(kind)?.codecs ?? []
    const names: string[] = []

    for (const codec of codecs) {
      // mimeType 形如 `video/VP8`，只留编解码器名。
      const name = codec.mimeType.split('/')[1]
      if (name !== undefined && name !== '' && !names.includes(name)) names.push(name)
    }

    return names
  }

  return { audio: read('audio'), video: read('video') }
}

/* ---------------- SDP 摘要 ---------------- */

export interface SdpSummary {
  type: string
  lines: number
  bytes: number
  /** m= 行里的媒体类型，按出现顺序，例如 ['audio', 'video', 'application']。 */
  media: string[]
  codecs: string[]
}

export function summarizeSdp(description: RTCSessionDescription | null): SdpSummary | null {
  if (description === null || description.sdp === '') return null

  const lines = description.sdp.split(/\r\n|\n/)
  const media: string[] = []
  const codecs: string[] = []

  for (const line of lines) {
    if (line.startsWith('m=')) {
      const kind = line.slice(2).split(' ')[0]
      if (kind !== undefined && kind !== '') media.push(kind)
      continue
    }

    if (line.startsWith('a=rtpmap:')) {
      // a=rtpmap:96 VP8/90000
      const payload = line.slice('a=rtpmap:'.length).split(' ')[1]
      const name = payload?.split('/')[0]
      if (name !== undefined && name !== '' && !codecs.includes(name)) codecs.push(name)
    }
  }

  return {
    type: description.type,
    lines: lines.length,
    bytes: description.sdp.length,
    media,
    codecs,
  }
}

/* ---------------- ICE candidate 摘要 ---------------- */

export interface CandidateSummary {
  foundation: string
  protocol: string
  address: string
  port: string
  type: string
  /** mDNS 匿名地址（Chrome 在 HTTPS 下会把内网 IP 换成 `xxx.local`）。 */
  mdns: boolean
}

export function summarizeCandidate(candidate: RTCIceCandidate | null): CandidateSummary | null {
  if (candidate === null || candidate.candidate === '') return null

  // candidate:1 1 udp 2122260223 192.168.1.5 54321 typ host generation 0 …
  const parts = candidate.candidate.split(' ')
  const address = parts[4] ?? ''

  return {
    foundation: (parts[0] ?? '').replace('candidate:', ''),
    protocol: (parts[2] ?? '').toUpperCase(),
    address,
    port: parts[5] ?? '',
    type: candidate.type ?? (parts[7] ?? ''),
    mdns: address.endsWith('.local'),
  }
}

/* ---------------- ICE 收集完成 ---------------- */

/**
 * 等 ICE 收集结束。
 *
 * 本页两端在同一个进程里，不需要信令服务器做 trickle：等收集完再一次性
 * 把完整 SDP 交给对方，逻辑最简单、也最不容易出现「candidate 早于
 * remoteDescription 到达」的时序问题。超时就带着已有候选继续。
 */
export function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2000): Promise<boolean> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve(true)

  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', handleChange)
      resolve(ok)
    }

    const handleChange = () => {
      if (pc.iceGatheringState === 'complete') finish(true)
    }

    const timer = setTimeout(() => finish(false), timeoutMs)

    pc.addEventListener('icegatheringstatechange', handleChange)
  })
}

/* ---------------- getStats 归纳 ---------------- */

export interface MediaStat {
  kind: string
  direction: 'inbound' | 'outbound'
  bytes: number
  packetsLost: number | null
  jitterMs: number | null
  fps: number | null
  width: number | null
  height: number | null
  codec: string | null
}

export interface PeerStats {
  rttMs: number | null
  localCandidate: string | null
  remoteCandidate: string | null
  media: MediaStat[]
}

function readNumber(stat: RTCStats, key: string): number | null {
  const value = (stat as unknown as Record<string, unknown>)[key]

  return typeof value === 'number' ? value : null
}

function readString(stat: RTCStats, key: string): string | null {
  const value = (stat as unknown as Record<string, unknown>)[key]

  return typeof value === 'string' ? value : null
}

/**
 * 采样一次连接统计。
 *
 * `getStats()` 的报表是**扁平的一张表**，靠 id 互相引用（codecId /
 * localCandidateId / selectedCandidatePairId），所以要先建索引再拼。
 */
export async function collectPeerStats(pc: RTCPeerConnection): Promise<PeerStats> {
  const report = await pc.getStats()

  const codecs = new Map<string, string>()
  const candidates = new Map<string, string>()
  const pairs = new Map<string, RTCStats>()
  const result: PeerStats = { rttMs: null, localCandidate: null, remoteCandidate: null, media: [] }

  let selectedPairId: string | null = null

  report.forEach((stat: RTCStats) => {
    if (stat.type === 'codec') {
      const mimeType = readString(stat, 'mimeType')
      if (mimeType !== null) codecs.set(stat.id, mimeType.split('/')[1] ?? mimeType)
      return
    }

    if (stat.type === 'local-candidate' || stat.type === 'remote-candidate') {
      const type = readString(stat, 'candidateType') ?? '?'
      const protocol = (readString(stat, 'protocol') ?? '?').toUpperCase()
      const address = readString(stat, 'address') ?? readString(stat, 'ip') ?? '?'
      const port = readNumber(stat, 'port')
      candidates.set(stat.id, `${type} ${protocol} ${address}:${port ?? '?'}`)
      return
    }

    if (stat.type === 'transport') {
      const pairId = readString(stat, 'selectedCandidatePairId')
      if (pairId !== null) selectedPairId = pairId
      return
    }

    if (stat.type === 'candidate-pair') {
      pairs.set(stat.id, stat)
      if (selectedPairId === null && readString(stat, 'state') === 'succeeded') {
        selectedPairId = stat.id
      }
      return
    }

    if (stat.type !== 'inbound-rtp' && stat.type !== 'outbound-rtp') return

    const inbound = stat.type === 'inbound-rtp'
    const codecId = readString(stat, 'codecId')
    const jitter = readNumber(stat, 'jitter')

    result.media.push({
      kind: readString(stat, 'kind') ?? readString(stat, 'mediaType') ?? '?',
      direction: inbound ? 'inbound' : 'outbound',
      bytes: (inbound ? readNumber(stat, 'bytesReceived') : readNumber(stat, 'bytesSent')) ?? 0,
      packetsLost: readNumber(stat, 'packetsLost'),
      jitterMs: jitter === null ? null : Math.round(jitter * 1000),
      fps: readNumber(stat, 'framesPerSecond'),
      width: readNumber(stat, 'frameWidth'),
      height: readNumber(stat, 'frameHeight'),
      codec: codecId === null ? null : (codecs.get(codecId) ?? null),
    })
  })

  const pair = selectedPairId === null ? undefined : pairs.get(selectedPairId)

  if (pair !== undefined) {
    const rtt = readNumber(pair, 'currentRoundTripTime')
    result.rttMs = rtt === null ? null : Math.round(rtt * 1000)

    const localId = readString(pair, 'localCandidateId')
    const remoteId = readString(pair, 'remoteCandidateId')
    result.localCandidate = localId === null ? null : (candidates.get(localId) ?? null)
    result.remoteCandidate = remoteId === null ? null : (candidates.get(remoteId) ?? null)
  }

  return result
}

/* ---------------- 展示格式 ---------------- */

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`

  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}
