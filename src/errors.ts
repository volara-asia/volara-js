/**
 * Error thrown for any non-2xx response from the Volara API, as well as for
 * network failures and timeouts. Catch `VolaraError` to handle every failure
 * mode in one place.
 *
 * @example
 * ```ts
 * import { Volara, VolaraError } from '@volara/sdk'
 *
 * try {
 *   await volara.conversations.get('does-not-exist')
 * } catch (err) {
 *   if (err instanceof VolaraError) {
 *     console.error(err.status, err.code, err.requestId, err.message)
 *   }
 * }
 * ```
 */
export class VolaraError extends Error {
	override readonly name: string = 'VolaraError'

	/** HTTP status code, or 0 for network/timeout errors that never reached the server. */
	readonly status: number

	/**
	 * Machine-readable error code from the API envelope when present
	 * (e.g. a `VLR-*` support code). `undefined` if the API did not send one.
	 */
	readonly code?: string

	/**
	 * Server request id (from the `x-request-id` / `cf-ray` response header or
	 * the error envelope). Include this when contacting Volara support.
	 */
	readonly requestId?: string

	/** Raw parsed response body, when one was returned. */
	readonly body?: unknown

	constructor(
		message: string,
		options: {
			status?: number
			code?: string
			requestId?: string
			body?: unknown
			cause?: unknown
		} = {},
	) {
		super(message, options.cause !== undefined ? { cause: options.cause } : undefined)
		this.status = options.status ?? 0
		if (options.code !== undefined) this.code = options.code
		if (options.requestId !== undefined) this.requestId = options.requestId
		if (options.body !== undefined) this.body = options.body
		// Restore prototype chain for instanceof across transpile targets.
		Object.setPrototypeOf(this, new.target.prototype)
	}
}

/** Thrown when a request exceeds the configured timeout. */
export class VolaraTimeoutError extends VolaraError {
	override readonly name = 'VolaraTimeoutError'
}

/** Thrown when the request fails before a response is received (DNS, TLS, offline, etc.). */
export class VolaraConnectionError extends VolaraError {
	override readonly name = 'VolaraConnectionError'
}
