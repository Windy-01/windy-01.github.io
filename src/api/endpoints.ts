/**
 * 接口自检清单与探测函数 —— **只给 `/devtools` 页面用**。
 *
 * 这里刻意**不复用** `posts.ts` / `comments.ts` 里的业务函数，原因有两条：
 *
 * 1. **副作用**：点赞、发帖、删帖这些一调就改数据。自检页只想知道「后端通不通」，
 *    不能顺手把线上数据改掉，所以写操作一律退化成 `OPTIONS` 探测（见 `probeEndpoint()`）。
 * 2. **判定口径**：业务函数遇到 404 会抛错、遇到空体返回 `null`，那是给界面用的语义。
 *    自检要的是「有没有回 HTTP」，两者不是一回事。
 *
 * 清单里的 `path` 与 `method` 必须跟 `posts.ts` / `comments.ts` / `userinfo.ts` /
 * `auth.ts` / `agent.ts` 保持一致 —— 改接口时**两边一起改**，否则自检页会骗人。
 *
 * 本模块不写 cookie、不写 localStorage、不碰 `config`，只在调用 `probeEndpoint()` 时
 * 读一次当前设置。
 */

import { normalizeAgentBaseUrl, normalizeApiBaseUrl, useConfig } from '../config'
import { getAuthorizationHeader } from './session'

export type EndpointMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export type EndpointGroup = '认证' | '帖子' | '评论' | '用户资料' | 'Agent'

/** 路径模板里的占位符。 */
export interface PathParams {
  account: string
  userid: string
  postid: string
  commentid: string
}

export interface EndpointSpec {
  /** 稳定 id，用来存检测状态；不要随意改（改了历史结果就对不上了）。 */
  id: string
  group: EndpointGroup
  /** 一句中文说明，说明这条接口干什么。 */
  label: string
  method: EndpointMethod
  /** 路径模板，`{userid}` 这类占位符由页面上的测试参数替换。 */
  path: string
  /** 是否需要登录令牌。 */
  auth: boolean
  /**
   * 是否**只读**。
   *
   * `true`：真的发一次 `GET`，能顺带验证路径与数据是否存在。
   * `false`：只发 `OPTIONS` 探测可达性，**不产生任何副作用**。
   */
  safe: boolean
  /** 前端是否已有界面在调用它（`false` = 只有 API 层，界面还没接）。 */
  wired: boolean
  /** 额外说明，展示在行尾。 */
  note?: string
  /** 走独立地址的接口（目前只有 Agent）。 */
  backend?: 'agent'
}

/**
 * 全部已接入后端（或已预留）的接口。
 *
 * 顺序即页面展示顺序：按分组聚合，组内按「读 → 写」排。
 */
export const endpointSpecs: EndpointSpec[] = [
  /* ---------------- 认证 ---------------- */
  {
    id: 'auth-login',
    group: '认证',
    label: '登录，换取令牌',
    method: 'POST',
    path: '/login',
    auth: false,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'auth-register',
    group: '认证',
    label: '注册新账号',
    method: 'POST',
    path: '/register',
    auth: false,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'auth-logout',
    group: '认证',
    label: '退出登录',
    method: 'POST',
    path: '/logout',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },

  /* ---------------- 帖子 ---------------- */
  {
    id: 'post-detail',
    group: '帖子',
    label: '帖子详情',
    method: 'GET',
    path: '/post/{userid}/{postid}',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'post-like',
    group: '帖子',
    label: '点赞帖子',
    method: 'GET',
    path: '/post/{userid}/{postid}/like',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'post-unlike',
    group: '帖子',
    label: '取消点赞',
    method: 'GET',
    path: '/post/{userid}/{postid}/like/cancel',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'post-favorite',
    group: '帖子',
    label: '收藏帖子',
    method: 'GET',
    path: '/post/{userid}/{postid}/favorite',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'post-unfavorite',
    group: '帖子',
    label: '取消收藏',
    method: 'GET',
    path: '/post/{userid}/{postid}/favorite/cancel',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'post-create',
    group: '帖子',
    label: '发布帖子',
    method: 'POST',
    path: '/post/upload',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'post-update',
    group: '帖子',
    label: '编辑帖子',
    method: 'PUT',
    path: '/post/{userid}/{postid}',
    auth: true,
    safe: false,
    wired: false,
    note: '接口已实现，界面尚未接入',
  },
  {
    id: 'post-delete',
    group: '帖子',
    label: '删除帖子',
    method: 'DELETE',
    path: '/post/{userid}/{postid}',
    auth: true,
    safe: false,
    wired: false,
    note: '接口已实现，界面尚未接入',
  },

  /* ---------------- 评论 ---------------- */
  {
    id: 'comment-list',
    group: '评论',
    label: '一级评论列表',
    method: 'GET',
    path: '/comment/{postid}',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'comment-detail',
    group: '评论',
    label: '单条评论',
    method: 'GET',
    path: '/comment/{postid}/{commentid}',
    auth: true,
    safe: true,
    wired: false,
    note: '接口已实现，界面用不到',
  },
  {
    id: 'comment-replies',
    group: '评论',
    label: '二级回复列表',
    method: 'GET',
    path: '/comment/list/{commentid}/replies',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'comment-thread',
    group: '评论',
    label: '回复链（根 → 当前）',
    method: 'GET',
    path: '/comment/list/{commentid}/thread',
    auth: true,
    safe: true,
    wired: false,
    note: '接口已实现，界面用不到',
  },
  {
    id: 'comment-like',
    group: '评论',
    label: '点赞评论',
    method: 'GET',
    path: '/comment/{postid}/{commentid}/like',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'comment-unlike',
    group: '评论',
    label: '取消点赞评论',
    method: 'GET',
    path: '/comment/{postid}/{commentid}/like/cancel',
    auth: true,
    safe: false,
    wired: true,
    note: 'GET 但会改状态，仅探测',
  },
  {
    id: 'comment-reply-post',
    group: '评论',
    label: '回复帖子（发一级评论）',
    method: 'POST',
    path: '/comment/reply/{postid}',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'comment-reply-comment',
    group: '评论',
    label: '回复某条评论（发二级）',
    method: 'POST',
    path: '/comment/reply/{postid}/{commentid}',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'comment-delete',
    group: '评论',
    label: '删除评论',
    method: 'DELETE',
    path: '/comment/{postid}/{commentid}',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },

  /* ---------------- 用户资料 ---------------- */
  {
    id: 'userinfo-id',
    group: '用户资料',
    label: '账号换 userid',
    method: 'GET',
    path: '/userinfo/{account}/id',
    auth: true,
    safe: true,
    wired: true,
    note: '查不到是 200 + 空体',
  },
  {
    id: 'userinfo-profile',
    group: '用户资料',
    label: '资料（简介 / 年龄 / 站点）',
    method: 'GET',
    path: '/userinfo/{userid}/profile',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'userinfo-username',
    group: '用户资料',
    label: '用户名',
    method: 'GET',
    path: '/userinfo/{userid}/username',
    auth: true,
    safe: true,
    wired: true,
    note: '用户名不随 profile 返回',
  },
  {
    id: 'userinfo-avatar',
    group: '用户资料',
    label: '头像（图片资源）',
    method: 'GET',
    path: '/userinfo/{userid}/avatar',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'userinfo-readme',
    group: '用户资料',
    label: '主页正文（Markdown 源）',
    method: 'GET',
    path: '/userinfo/{userid}/readme',
    auth: true,
    safe: true,
    wired: true,
  },
  {
    id: 'userinfo-update-avatar',
    group: '用户资料',
    label: '上传头像（multipart）',
    method: 'POST',
    path: '/userinfo/update/avatar',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'userinfo-update-readme',
    group: '用户资料',
    label: '上传主页正文（multipart）',
    method: 'POST',
    path: '/userinfo/update/readme',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'userinfo-update-profile',
    group: '用户资料',
    label: '保存资料（JSON）',
    method: 'POST',
    path: '/userinfo/update/profile',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },
  {
    id: 'userinfo-update-username',
    group: '用户资料',
    label: '修改用户名（纯文本体）',
    method: 'POST',
    path: '/userinfo/update/username',
    auth: true,
    safe: false,
    wired: true,
    note: '写操作，仅探测可达',
  },

  /* ---------------- Agent ---------------- */
  {
    id: 'agent-chat',
    group: 'Agent',
    label: 'Agent 对话',
    method: 'POST',
    path: '/agent/chat',
    auth: false,
    safe: false,
    wired: true,
    note: '走 Agent 专用地址（未填则回落全局地址）',
    backend: 'agent',
  },
]

/** 探测结果的三档判定。 */
export type ProbeVerdict = 'ok' | 'warn' | 'fail'

export interface ProbeOutcome {
  verdict: ProbeVerdict
  /** HTTP 状态码；`null` 表示请求根本没发出去（超时 / 断网 / CORS）。 */
  code: number | null
  /** 耗时（毫秒）。 */
  ms: number
  /** 一句可直接展示的说明。 */
  detail: string
}

export interface ProbeOptions {
  params: PathParams
  /** 单条请求的超时时间（毫秒）。 */
  timeoutMs: number
}

/** 把路径模板里的占位符换成实际值；空值用 `-` 占位，避免拼出 `//`。 */
export function fillPath(template: string, params: PathParams): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = params[key as keyof PathParams]
    const text = typeof value === 'string' ? value.trim() : ''

    return encodeURIComponent(text === '' ? '-' : text)
  })
}

/** 当前生效的后端地址（规范化后）；空串表示与站点同源。 */
export function resolveBackendBase(spec: EndpointSpec): string {
  const { config } = useConfig()

  if (spec.backend === 'agent') {
    const custom = normalizeAgentBaseUrl(config.agentApiBaseUrl)

    return custom !== '' ? custom : normalizeApiBaseUrl(config.apiBaseUrl)
  }

  return normalizeApiBaseUrl(config.apiBaseUrl)
}

/** 只读接口的判定口径。 */
function judgeSafe(code: number): { verdict: ProbeVerdict; detail: string } {
  if (code >= 200 && code < 300) return { verdict: 'ok', detail: '接口正常' }
  if (code === 401) return { verdict: 'warn', detail: '可达，但未登录或令牌失效' }
  if (code === 403) return { verdict: 'warn', detail: '可达，但当前账号无权限' }
  if (code === 404) return { verdict: 'warn', detail: '可达，但资源不存在（检查测试 id）' }
  if (code === 405) return { verdict: 'warn', detail: '可达，但方法不被允许' }
  if (code === 501) return { verdict: 'warn', detail: '可达，但服务端未实现该方法' }
  if (code >= 500) return { verdict: 'fail', detail: '服务端错误' }
  if (code >= 300 && code < 400) return { verdict: 'warn', detail: '可达，返回了重定向' }

  return { verdict: 'warn', detail: `可达，返回 HTTP ${code}` }
}

/**
 * 写操作的判定口径。
 *
 * 这里只发 `OPTIONS`，所以**任何非 0 的状态码都说明服务器活着**：
 * 405 / 501 表示「路径在，但不接受 OPTIONS」，同样是好消息。
 * 只有 5xx 才算后端有问题。
 */
function judgeProbe(code: number): { verdict: ProbeVerdict; detail: string } {
  if (code >= 200 && code < 300) return { verdict: 'ok', detail: '服务可达' }
  if (code === 401) return { verdict: 'ok', detail: '服务可达（需要登录）' }
  if (code === 403) return { verdict: 'ok', detail: '服务可达（鉴权生效）' }
  if (code === 404) return { verdict: 'warn', detail: '服务可达，但该路径未找到' }
  if (code === 405) return { verdict: 'ok', detail: '路径存在（不支持 OPTIONS）' }
  if (code === 501) return { verdict: 'ok', detail: '路径存在（未实现 OPTIONS）' }
  if (code >= 500) return { verdict: 'fail', detail: '服务端错误' }

  return { verdict: 'ok', detail: `服务可达（HTTP ${code}）` }
}

/**
 * 探测一条接口。
 *
 * - `safe === true`：发真实 `GET`（只读，不改数据）。
 * - `safe === false`：发 `OPTIONS`，**不产生副作用**。
 *
 * 无论成功失败都 resolve，由返回值里的 `verdict` 表达结果 —— 自检页不需要异常流。
 */
export async function probeEndpoint(
  spec: EndpointSpec,
  options: ProbeOptions,
): Promise<ProbeOutcome> {
  const base = resolveBackendBase(spec)
  const path = fillPath(spec.path, options.params)
  const method = spec.safe ? 'GET' : 'OPTIONS'
  const headers: Record<string, string> = { Accept: 'application/json' }

  /*
   * 只在「真的带业务语义的 GET」上带令牌。
   *
   * OPTIONS 是探测请求，带上 `Authorization` 会让跨域场景多一次预检、
   * 也可能被后端当成一次真实调用去校验权限，没必要。
   */
  if (spec.auth && spec.safe) {
    const authorization = getAuthorizationHeader()

    if (authorization !== null) {
      headers.Authorization = authorization
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs)
  const startedAt = performance.now()

  try {
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      signal: controller.signal,
      // 自检必须看真实响应，不能命中 HTTP 缓存。
      cache: 'no-store',
    })
    const ms = Math.round(performance.now() - startedAt)
    const judged = spec.safe ? judgeSafe(response.status) : judgeProbe(response.status)

    return { verdict: judged.verdict, code: response.status, ms, detail: judged.detail }
  } catch (cause) {
    const ms = Math.round(performance.now() - startedAt)
    const aborted = cause instanceof DOMException && cause.name === 'AbortError'

    return {
      verdict: 'fail',
      code: null,
      ms,
      detail: aborted
        ? `超时（>${options.timeoutMs} ms）`
        : '请求没发出去：地址错误、服务未启动，或被 CORS 拦下',
    }
  } finally {
    clearTimeout(timer)
  }
}

/** 汇总成一段可复制的纯文本报告。 */
export interface ReportRow {
  spec: EndpointSpec
  status: 'pending' | 'running' | 'done'
  verdict: ProbeVerdict | null
  code: number | null
  ms: number | null
  detail: string
}

export function buildReport(rows: ReportRow[]): string {
  const { config } = useConfig()
  const base = normalizeApiBaseUrl(config.apiBaseUrl)
  const lines: string[] = [
    `后端地址：${base === '' ? '（与站点同源）' : base}`,
    `Agent 地址：${normalizeAgentBaseUrl(config.agentApiBaseUrl) || '（回落全局地址）'}`,
    `生成时间：${new Date().toLocaleString()}`,
    '',
  ]

  for (const row of rows) {
    const code = row.code === null ? '—' : String(row.code)
    const ms = row.ms === null ? '—' : `${row.ms}ms`
    const mark = row.verdict === 'ok' ? '通过' : row.verdict === 'warn' ? '警告' : row.verdict === 'fail' ? '失败' : '未检测'

    lines.push(
      `[${mark}] ${row.spec.method} ${row.spec.path} — ${code} / ${ms} — ${row.detail || row.spec.label}`,
    )
  }

  return lines.join('\n')
}
