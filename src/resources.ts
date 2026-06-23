import type { HttpClient } from './http'
import type {
	AgencyClient,
	AgencyOverview,
	Broadcast,
	Contact,
	Conversation,
	CreateAgencyOrgParams,
	CreateBroadcastParams,
	CreateContactParams,
	DashboardMetrics,
	KnowledgeFaq,
	KnowledgeSource,
	KnowledgeSearchParams,
	ListContactsParams,
	ListConversationsParams,
	Message,
	PageResult,
	SendMessageParams,
} from './types'

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

export class ConversationsResource {
	constructor(private readonly http: HttpClient) {}

	/** List conversations (page-based). `GET /api/v1/conversations` */
	list(params: ListConversationsParams = {}): Promise<PageResult<Conversation>> {
		return this.http.requestList<Conversation>('/conversations', {
			query: {
				page: params.page,
				limit: params.perPage,
				status: params.status,
				q: params.q,
			},
		})
	}

	/** Get one conversation by id. `GET /api/v1/conversations/:id` */
	get(id: string): Promise<Conversation> {
		return this.http.request<Conversation>(`/conversations/${encodeURIComponent(id)}`)
	}

	/**
	 * Auto-paging async iterator over all conversations matching the filters.
	 * @example
	 * for await (const c of volara.conversations.iterate()) { ... }
	 */
	async *iterate(
		params: Omit<ListConversationsParams, 'page'> = {},
	): AsyncGenerator<Conversation, void, unknown> {
		let page = 1
		const perPage = params.perPage ?? 50
		for (;;) {
			const result = await this.list({ ...params, page, perPage })
			for (const item of result.data) yield item
			// Stop when the page came back short or we've covered the reported total.
			if (result.data.length < perPage) return
			if (typeof result.total === 'number' && page * perPage >= result.total) return
			page += 1
		}
	}
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export class MessagesResource {
	constructor(private readonly http: HttpClient) {}

	/**
	 * Send a message in a conversation.
	 * `POST /api/v1/conversations/:id/messages`
	 */
	send(params: SendMessageParams): Promise<Message> {
		const { conversationId, idempotencyKey, ...body } = params as SendMessageParams & {
			idempotencyKey?: string
		}
		return this.http.request<Message>(
			`/conversations/${encodeURIComponent(conversationId)}/messages`,
			{
				method: 'POST',
				body,
				...(idempotencyKey ? { idempotencyKey } : {}),
			},
		)
	}
}

// ---------------------------------------------------------------------------
// Contacts (Volara CRM "customers")
// ---------------------------------------------------------------------------

export class ContactsResource {
	constructor(private readonly http: HttpClient) {}

	/** List contacts (page-based). `GET /api/v1/customers` */
	list(params: ListContactsParams = {}): Promise<PageResult<Contact>> {
		return this.http.requestList<Contact>('/customers', {
			query: {
				page: params.page,
				per_page: params.perPage,
				q: params.q,
				sort: params.sort,
				order: params.order,
			},
		})
	}

	/** Get one contact by id. `GET /api/v1/customers/:id` */
	get(id: string): Promise<Contact> {
		return this.http.request<Contact>(`/customers/${encodeURIComponent(id)}`)
	}

	/** Create a contact. `POST /api/v1/customers` */
	create(params: CreateContactParams): Promise<Contact> {
		return this.http.request<Contact>('/customers', { method: 'POST', body: params })
	}

	/** Auto-paging iterator over all contacts. */
	async *iterate(
		params: Omit<ListContactsParams, 'page'> = {},
	): AsyncGenerator<Contact, void, unknown> {
		let page = 1
		const perPage = params.perPage ?? 50
		for (;;) {
			const result = await this.list({ ...params, page, perPage })
			for (const item of result.data) yield item
			if (result.data.length < perPage) return
			if (typeof result.total === 'number' && page * perPage >= result.total) return
			page += 1
		}
	}
}

// ---------------------------------------------------------------------------
// Broadcasts
// ---------------------------------------------------------------------------

export class BroadcastsResource {
	constructor(private readonly http: HttpClient) {}

	/** List broadcasts. `GET /api/v1/broadcasts` */
	list(): Promise<PageResult<Broadcast>> {
		return this.http.requestList<Broadcast>('/broadcasts')
	}

	/** Create a broadcast. `POST /api/v1/broadcasts` */
	create(params: CreateBroadcastParams): Promise<Broadcast> {
		return this.http.request<Broadcast>('/broadcasts', { method: 'POST', body: params })
	}
}

// ---------------------------------------------------------------------------
// Knowledge
// ---------------------------------------------------------------------------

export class KnowledgeResource {
	constructor(private readonly http: HttpClient) {}

	/**
	 * Search the knowledge base.
	 * - scope `sources` (default) → `GET /api/v1/knowledge/sources?q=`
	 * - scope `faqs`             → `GET /api/v1/knowledge/faqs?q=`
	 */
	search(
		q: string,
		params: KnowledgeSearchParams = {},
	): Promise<PageResult<KnowledgeSource | KnowledgeFaq>> {
		const scope = params.scope ?? 'sources'
		return this.http.requestList<KnowledgeSource | KnowledgeFaq>(`/knowledge/${scope}`, {
			query: { q },
		})
	}

	/** Search knowledge sources. `GET /api/v1/knowledge/sources?q=` */
	sources(q: string): Promise<PageResult<KnowledgeSource>> {
		return this.http.requestList<KnowledgeSource>('/knowledge/sources', { query: { q } })
	}

	/** Search FAQs. `GET /api/v1/knowledge/faqs?q=` */
	faqs(q: string): Promise<PageResult<KnowledgeFaq>> {
		return this.http.requestList<KnowledgeFaq>('/knowledge/faqs', { query: { q } })
	}
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export class MetricsResource {
	constructor(private readonly http: HttpClient) {}

	/** Dashboard metrics. `GET /api/v1/metrics/dashboard` */
	dashboard(): Promise<DashboardMetrics> {
		return this.http.request<DashboardMetrics>('/metrics/dashboard')
	}
}

// ---------------------------------------------------------------------------
// Agency (white-label) — requires an agency-scoped key
// ---------------------------------------------------------------------------

class AgencyClientsResource {
	constructor(private readonly http: HttpClient) {}

	/** List the agency's client orgs. `GET /api/agencies/current/clients` */
	list(): Promise<AgencyClient[]> {
		// The API serves these at /api/agencies/*; the SDK's /api/v1 prefix
		// aliases to /api/* on the server, so /api/v1/agencies/... resolves here.
		return this.http.request<AgencyClient[]>('/agencies/current/clients')
	}

	/**
	 * Provision a brand-new client organization under the agency.
	 * `POST /api/agencies/current/clients/create-org`
	 */
	createOrg(params: CreateAgencyOrgParams): Promise<AgencyClient> {
		return this.http.request<AgencyClient>('/agencies/current/clients/create-org', {
			method: 'POST',
			body: params,
		})
	}
}

export class AgencyResource {
	/** Operations on the agency's client organizations. */
	readonly clients: AgencyClientsResource

	constructor(private readonly http: HttpClient) {
		this.clients = new AgencyClientsResource(http)
	}

	/** Agency dashboard overview. `GET /api/agencies/current/overview` */
	overview(): Promise<AgencyOverview> {
		return this.http.request<AgencyOverview>('/agencies/current/overview')
	}
}
