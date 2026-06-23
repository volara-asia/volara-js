import { VolaraConnectionError, VolaraError, VolaraTimeoutError } from './errors'

// Minimal ambient declaration so the SDK can read VOLARA_API_KEY from the
// environment without depending on @types/node. Access is guarded at runtime.
declare const process:
	| { env?: Record<string, string | undefined> }
	| undefined

/** Options accepted by the {@link Volara} constructor. */
export interface VolaraClientOptions {
	/**
	 * Developer API key. Falls back to `process.env.VOLARA_API_KEY` when running
	 * in an environment that exposes `process.env`.
	 */
	apiKey?: string
	/** API base URL. Default: `https://api.volara.chat`. Override for self-host/region. */
	baseUrl?: string
	/** Per-request timeout in milliseconds. Default: 30000. */
	timeoutMs?: number
	/** Max retry attempts for 429 / 5xx / network errors. Default: 2. */
	maxRetries?: number
	/**
	 * Custom `fetch` implementation. Defaults to the global `fetch`
	 * (Node 18+, browsers, Cloudflare Workers all provide one).
	 */
	fetch?: typeof fetch
	/** Extra headers sent on every request (e.g. a custom user agent). */
	defaultHeaders?: Record<string, string>
}

/** Per-call request options. */
export interface RequestOptions {
	method?: string
	/** Query params; `undefined`/`null` values are skipped. */
	query?: Record<string, string | number | boolean | undefined | null>
	/** JSON request body (serialized automatically). */
	body?: unknown
	/** Override the idempotency key for a write (auto-generated otherwise). */
	idempotencyKey?: string
	/** Per-call header overrides. */
	headers?: Record<string, string>
	/** Per-call abort signal (composed with the timeout). */
	signal?: AbortSignal
}

const DEFAULT_BASE_URL = 'https://api.volara.chat'
const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_MAX_RETRIES = 2
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function readEnvApiKey(): string | undefined {
	// Guarded so the SDK stays bundler/browser/Worker safe.
	try {
		if (typeof process !== 'undefined' && process.env?.VOLARA_API_KEY) {
			return process.env.VOLARA_API_KEY
		}
	} catch {
		/* no process — ignore */
	}
	return undefined
}

function randomUuid(): string {
	const g = globalThis as { crypto?: Crypto }
	if (g.crypto?.randomUUID) return g.crypto.randomUUID()
	// RFC4122-ish fallback for ancient runtimes without crypto.randomUUID.
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0
		const v = c === 'x' ? r : (r & 0x3) | 0x8
		return v.toString(16)
	})
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(new Error('aborted'))
		const timer = setTimeout(resolve, ms)
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer)
				reject(new Error('aborted'))
			},
			{ once: true },
		)
	})
}

/**
 * Compute backoff (ms) for a retry. Honors `Retry-After` (seconds or HTTP-date)
 * when the server sends one; otherwise exponential backoff with jitter.
 */
function backoffMs(attempt: number, retryAfter: string | null): number {
	if (retryAfter) {
		const asSeconds = Number(retryAfter)
		if (Number.isFinite(asSeconds)) return Math.max(0, asSeconds * 1000)
		const asDate = Date.parse(retryAfter)
		if (!Number.isNaN(asDate)) return Math.max(0, asDate - Date.now())
	}
	const base = Math.min(8000, 250 * 2 ** attempt)
	return base + Math.floor(Math.random() * 250)
}

function extractRequestId(res: Response, body: unknown): string | undefined {
	const headerId =
		res.headers.get('x-request-id') ||
		res.headers.get('cf-ray') ||
		res.headers.get('x-correlation-id')
	if (headerId) return headerId
	if (body && typeof body === 'object') {
		const b = body as Record<string, unknown>
		const rid = b.requestId ?? b.request_id
		if (typeof rid === 'string') return rid
		const err = b.error
		if (err && typeof err === 'object') {
			const erid = (err as Record<string, unknown>).requestId
			if (typeof erid === 'string') return erid
		}
	}
	return undefined
}

/**
 * Pull a human message + machine code out of Volara's error envelopes, which
 * appear as either `{ error: "msg" }` or `{ error: { message, code } }` (and
 * occasionally `{ message }` / `{ success: false, error }`).
 */
function extractError(body: unknown): { message?: string; code?: string } {
	if (!body || typeof body !== 'object') return {}
	const b = body as Record<string, unknown>
	const err = b.error
	if (typeof err === 'string') return { message: err }
	if (err && typeof err === 'object') {
		const e = err as Record<string, unknown>
		return {
			message: typeof e.message === 'string' ? e.message : undefined,
			code: typeof e.code === 'string' ? e.code : undefined,
		}
	}
	const out: { message?: string; code?: string } = {}
	if (typeof b.message === 'string') out.message = b.message
	if (typeof b.code === 'string') out.code = b.code
	return out
}

/**
 * Unwrap Volara's success envelope. Endpoints return one of:
 *   { data: ... }                          → return data
 *   { success: true, data: ... }           → return data
 *   { success: true, ...rest }             → return rest (data stripped of success)
 *   <bare payload>                         → return as-is
 * We keep page metadata (`total`, `page`, `limit`) attached to the unwrapped
 * value only when the caller asks for the full list result (see resources).
 */
export function unwrapData(body: unknown): unknown {
	if (body && typeof body === 'object' && !Array.isArray(body)) {
		const b = body as Record<string, unknown>
		if ('data' in b) return b.data
		if (b.success === true) {
			const { success: _success, ...rest } = b
			return rest
		}
	}
	return body
}

/** Low-level HTTP client. Resource namespaces are built on top of this. */
export class HttpClient {
	private readonly apiKey: string
	private readonly baseUrl: string
	private readonly timeoutMs: number
	private readonly maxRetries: number
	private readonly fetchImpl: typeof fetch
	private readonly defaultHeaders: Record<string, string>

	constructor(options: VolaraClientOptions = {}) {
		const apiKey = options.apiKey ?? readEnvApiKey()
		if (!apiKey) {
			throw new VolaraError(
				'Missing Volara API key. Pass `apiKey` to the constructor or set the VOLARA_API_KEY environment variable.',
				{ code: 'VLR-NO-API-KEY' },
			)
		}
		this.apiKey = apiKey
		this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
		this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
		this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES

		const f = options.fetch ?? (globalThis.fetch as typeof fetch | undefined)
		if (typeof f !== 'function') {
			throw new VolaraError(
				'No global `fetch` available. Pass a `fetch` implementation in the client options (Node 18+, browsers, and Cloudflare Workers provide one natively).',
				{ code: 'VLR-NO-FETCH' },
			)
		}
		this.fetchImpl = f
		this.defaultHeaders = options.defaultHeaders ?? {}
	}

	/** Build a full URL under `/api/v1` from a path + query. */
	private buildUrl(path: string, query?: RequestOptions['query']): string {
		const clean = path.startsWith('/') ? path : `/${path}`
		const url = new URL(`${this.baseUrl}/api/v1${clean}`)
		if (query) {
			for (const [key, value] of Object.entries(query)) {
				if (value === undefined || value === null) continue
				url.searchParams.set(key, String(value))
			}
		}
		return url.toString()
	}

	/**
	 * Execute a request with retries, timeout, idempotency, and typed errors.
	 * Returns the raw parsed JSON body (no envelope unwrapping) so callers can
	 * decide whether they want `data` or the full envelope (e.g. page metadata).
	 */
	async raw(path: string, options: RequestOptions = {}): Promise<unknown> {
		const method = (options.method ?? 'GET').toUpperCase()
		const url = this.buildUrl(path, options.query)
		const isWrite = WRITE_METHODS.has(method)

		const headers: Record<string, string> = {
			authorization: `Bearer ${this.apiKey}`,
			accept: 'application/json',
			...this.defaultHeaders,
			...options.headers,
		}
		if (options.body !== undefined) headers['content-type'] = 'application/json'
		if (isWrite) {
			headers['idempotency-key'] = options.idempotencyKey ?? randomUuid()
		}

		let lastError: VolaraError | undefined
		for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
			const signals: AbortSignal[] = [AbortSignal.timeout(this.timeoutMs)]
			if (options.signal) signals.push(options.signal)
			const signal =
				signals.length === 1
					? signals[0]
					: // AbortSignal.any is in Node 20+/modern browsers/Workers; fall back to the timeout signal.
						typeof (AbortSignal as { any?: unknown }).any === 'function'
						? (AbortSignal as unknown as { any(s: AbortSignal[]): AbortSignal }).any(signals)
						: signals[0]

			let res: Response
			try {
				res = await this.fetchImpl(url, {
					method,
					headers,
					body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
					signal,
				})
			} catch (err) {
				const aborted =
					(err as { name?: string })?.name === 'AbortError' ||
					(err as { name?: string })?.name === 'TimeoutError'
				const timedOut = aborted && !options.signal?.aborted
				lastError = timedOut
					? new VolaraTimeoutError(`Request timed out after ${this.timeoutMs}ms`, {
							code: 'VLR-TIMEOUT',
							cause: err,
						})
					: new VolaraConnectionError(
							`Network request to Volara failed: ${(err as Error)?.message ?? 'unknown error'}`,
							{ code: 'VLR-NETWORK', cause: err },
						)
				// Don't retry caller-initiated aborts.
				if (options.signal?.aborted) throw lastError
				if (attempt < this.maxRetries) {
					await sleep(backoffMs(attempt, null))
					continue
				}
				throw lastError
			}

			const body = await this.parseBody(res)

			if (res.ok) return body

			const retryable = RETRYABLE_STATUS.has(res.status)
			const { message, code } = extractError(body)
			const requestId = extractRequestId(res, body)
			lastError = new VolaraError(
				message ?? `Volara API request failed with status ${res.status}`,
				{
					status: res.status,
					...(code !== undefined ? { code } : {}),
					...(requestId !== undefined ? { requestId } : {}),
					body,
				},
			)

			if (retryable && attempt < this.maxRetries) {
				await sleep(backoffMs(attempt, res.headers.get('retry-after')))
				continue
			}
			throw lastError
		}

		// Unreachable in practice; satisfies the type checker.
		throw lastError ?? new VolaraError('Volara request failed', { code: 'VLR-UNKNOWN' })
	}

	private async parseBody(res: Response): Promise<unknown> {
		const text = await res.text()
		if (!text) return undefined
		const contentType = res.headers.get('content-type') ?? ''
		if (contentType.includes('application/json') || /^[[{]/.test(text.trim())) {
			try {
				return JSON.parse(text)
			} catch {
				return text
			}
		}
		return text
	}

	/** Request and return the unwrapped `data` payload, typed by the caller. */
	async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
		const body = await this.raw(path, options)
		return unwrapData(body) as T
	}

	/**
	 * Request a list endpoint and return `{ data, total?, page?, limit? }`,
	 * preserving page metadata when the endpoint sends it.
	 */
	async requestList<T>(path: string, options: RequestOptions = {}): Promise<{
		data: T[]
		total?: number
		page?: number
		limit?: number
	}> {
		const body = await this.raw(path, options)
		const data = unwrapData(body)
		const meta = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
		const result: { data: T[]; total?: number; page?: number; limit?: number } = {
			data: Array.isArray(data) ? (data as T[]) : [],
		}
		if (typeof meta.total === 'number') result.total = meta.total
		if (typeof meta.page === 'number') result.page = meta.page
		if (typeof meta.limit === 'number') result.limit = meta.limit
		return result
	}
}
