/**
 * Webhook helpers — verify Volara webhook signatures and type the events.
 *
 * Uses Web Crypto (`crypto.subtle`), so it runs unchanged in Node 18+,
 * browsers, and Cloudflare Workers. No Node `crypto` import, no dependencies.
 */

// NOTE: The exact webhook event catalogue firms up once the events contract is
// frozen. These are the best-effort shapes the SDK exposes today.

/** Known webhook event types (best-effort; more will be added). */
export type WebhookEventType =
	| 'message.received'
	| 'message.sent'
	| 'conversation.created'
	| 'conversation.updated'
	| 'conversation.closed'
	| 'contact.created'
	| 'contact.updated'
	| 'broadcast.completed'
	| 'ticket.created'
	| 'ticket.updated'
	| (string & {})

/** A decoded Volara webhook event. `data` shape depends on `type`. */
export interface WebhookEvent<T = Record<string, unknown>> {
	/** Event id (for idempotent processing on your side). */
	id?: string
	/** Event type, e.g. `message.received`. */
	type: WebhookEventType
	/** ISO timestamp the event was emitted. */
	createdAt?: string
	/** Event payload. */
	data: T
	/** Tenant/org the event belongs to, when present. */
	organizationId?: string
	/** Allow forward-compatible extra fields. */
	[key: string]: unknown
}

export interface WebhookVerifyParams {
	/** Raw request body, exactly as received (string or bytes). Do NOT re-serialize parsed JSON. */
	payload: string | ArrayBuffer | Uint8Array
	/** Signature from the request header (e.g. `x-volara-signature`). Hex or `sha256=<hex>`. */
	signature: string
	/** Your endpoint's signing secret. */
	secret: string
}

const encoder = new TextEncoder()

function toBytes(input: string | ArrayBuffer | Uint8Array): Uint8Array {
	if (typeof input === 'string') return encoder.encode(input)
	if (input instanceof Uint8Array) return input
	return new Uint8Array(input)
}

function getSubtle(): SubtleCrypto {
	const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle
	if (!subtle) {
		throw new Error(
			'Web Crypto (crypto.subtle) is unavailable in this runtime; webhook verification requires Node 18+, a browser, or Cloudflare Workers.',
		)
	}
	return subtle
}

function bytesToHex(bytes: Uint8Array): string {
	let out = ''
	for (const b of bytes) out += b.toString(16).padStart(2, '0')
	return out
}

/** Normalize a signature to lowercase hex, stripping any `sha256=` / `v1=` prefix. */
function normalizeSignature(sig: string): string {
	const trimmed = sig.trim()
	const eq = trimmed.lastIndexOf('=')
	const value = eq >= 0 ? trimmed.slice(eq + 1) : trimmed
	return value.trim().toLowerCase()
}

/** Constant-time string compare to avoid timing attacks. */
function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false
	let diff = 0
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
	return diff === 0
}

/**
 * Compute the HMAC-SHA256 signature of a payload as lowercase hex. Useful if
 * you want to sign requests yourself (e.g. in tests).
 */
export async function signPayload(
	payload: string | ArrayBuffer | Uint8Array,
	secret: string,
): Promise<string> {
	const subtle = getSubtle()
	const key = await subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	)
	const sig = await subtle.sign('HMAC', key, toBytes(payload) as BufferSource)
	return bytesToHex(new Uint8Array(sig))
}

/**
 * Verify a Volara webhook signature (HMAC-SHA256). Returns `true` when the
 * signature is valid for the given payload + secret.
 *
 * Pass the RAW request body — never a re-serialized parsed object, or the
 * bytes (and thus the signature) will differ.
 *
 * @example
 * ```ts
 * import { verifyWebhook } from '@volara/sdk/webhooks'
 *
 * const raw = await request.text()
 * const ok = await verifyWebhook({
 *   payload: raw,
 *   signature: request.headers.get('x-volara-signature') ?? '',
 *   secret: process.env.VOLARA_WEBHOOK_SECRET!,
 * })
 * if (!ok) return new Response('invalid signature', { status: 401 })
 * const event = JSON.parse(raw) as WebhookEvent
 * ```
 */
export async function verifyWebhook(params: WebhookVerifyParams): Promise<boolean> {
	if (!params.signature || !params.secret) return false
	const expected = await signPayload(params.payload, params.secret)
	return timingSafeEqual(expected, normalizeSignature(params.signature))
}
