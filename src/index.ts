import { HttpClient, type RequestOptions, type VolaraClientOptions } from './http'
import {
	AgencyResource,
	BroadcastsResource,
	ContactsResource,
	ConversationsResource,
	KnowledgeResource,
	MessagesResource,
	MetricsResource,
} from './resources'

export { VolaraError, VolaraTimeoutError, VolaraConnectionError } from './errors'
export type { VolaraClientOptions, RequestOptions } from './http'
export * from './types'
export {
	verifyWebhook,
	type WebhookVerifyParams,
	type WebhookEvent,
	type WebhookEventType,
} from './webhooks'

/**
 * The Volara API client.
 *
 * @example
 * ```ts
 * import { Volara } from '@volara/sdk'
 *
 * const volara = new Volara({ apiKey: process.env.VOLARA_API_KEY })
 * await volara.messages.send({ conversationId: 'conv_123', text: 'Halo!' })
 * ```
 */
export class Volara {
	private readonly http: HttpClient

	readonly conversations: ConversationsResource
	readonly messages: MessagesResource
	readonly contacts: ContactsResource
	readonly broadcasts: BroadcastsResource
	readonly knowledge: KnowledgeResource
	readonly metrics: MetricsResource
	/** Agency white-label operations. Requires an agency-scoped API key. */
	readonly agency: AgencyResource

	constructor(options: VolaraClientOptions = {}) {
		this.http = new HttpClient(options)
		this.conversations = new ConversationsResource(this.http)
		this.messages = new MessagesResource(this.http)
		this.contacts = new ContactsResource(this.http)
		this.broadcasts = new BroadcastsResource(this.http)
		this.knowledge = new KnowledgeResource(this.http)
		this.metrics = new MetricsResource(this.http)
		this.agency = new AgencyResource(this.http)
	}

	/**
	 * Escape hatch for endpoints the SDK doesn't model yet. Sends a request
	 * under `/api/v1` and returns the unwrapped `data` payload.
	 *
	 * @example
	 * const tickets = await volara.request('/tickets', { query: { status: 'open' } })
	 */
	request<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
		return this.http.request<T>(path, options)
	}

	/** Like {@link request} but returns the raw response body without unwrapping `data`. */
	raw(path: string, options?: RequestOptions): Promise<unknown> {
		return this.http.raw(path, options)
	}
}

/**
 * Functional constructor alias for {@link Volara}, for those who prefer it.
 *
 * @example
 * const volara = createClient({ apiKey: '...' })
 */
export function createClient(options: VolaraClientOptions = {}): Volara {
	return new Volara(options)
}

export default Volara
