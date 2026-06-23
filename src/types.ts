/**
 * Shared types for the Volara SDK.
 *
 * NOTE ON SHAPES: The Volara HTTP API is being formalized into a frozen
 * OpenAPI 3.1 spec. Until that is locked, resource record shapes below use a
 * permissive base (`Record<string, unknown>` intersections) so new server
 * fields never break callers, while the fields we have verified against the
 * live API are typed explicitly. These types will firm up (drop the index
 * signature) once OpenAPI v1 is frozen.
 */

/** A record that always allows extra/unknown server fields. */
export type WithUnknown<T> = T & Record<string, unknown>

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

/**
 * Page-based pagination params. Volara list endpoints (conversations,
 * customers, broadcasts) use `page` + a per-page size. The per-page param is
 * normalized by the SDK to whatever the endpoint expects (`limit` vs `per_page`).
 */
export interface PageParams {
	/** 1-based page number. */
	page?: number
	/** Items per page (server caps this, typically at 100). */
	perPage?: number
}

/**
 * A list response that includes page metadata. Some endpoints currently return
 * only `data` with no totals; those fields are therefore optional.
 */
export interface PageResult<T> {
	data: T[]
	/** Total matching records, when the endpoint reports it. */
	total?: number
	/** Current page number, when the endpoint reports it. */
	page?: number
	/** Page size echoed back by the endpoint, when present. */
	limit?: number
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

export type Conversation = WithUnknown<{
	id: string
	status?: string | null
	channel?: string | null
	createdAt?: string | null
	updatedAt?: string | null
}>

export interface ListConversationsParams extends PageParams {
	/** Filter by conversation status (e.g. `open`, `closed`). */
	status?: string
	/** Free-text search. */
	q?: string
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface SendMessageParams {
	/** Conversation to send the message into. */
	conversationId: string
	/** Plain-text body. Provide this or a richer `content` payload. */
	text?: string
	/**
	 * Structured content for non-text messages (templates, media, etc.).
	 * Shape is endpoint-defined; pass through as the API documents it.
	 */
	content?: Record<string, unknown>
	/** Message type hint (e.g. `text`, `template`, `image`). */
	type?: string
	/** Additional provider-specific fields. */
	[key: string]: unknown
}

export type Message = WithUnknown<{
	id: string
	conversationId?: string | null
	direction?: string | null
	type?: string | null
	text?: string | null
	createdAt?: string | null
}>

// ---------------------------------------------------------------------------
// Contacts (Volara CRM "customers")
// ---------------------------------------------------------------------------

export type Contact = WithUnknown<{
	id: string
	name?: string | null
	email?: string | null
	phoneNumber?: string | null
	source?: string | null
	createdAt?: string | null
}>

export interface ListContactsParams extends PageParams {
	/** Free-text search across name/email/phone/identifier. */
	q?: string
	/** Sort field. */
	sort?: string
	/** Sort direction. */
	order?: 'asc' | 'desc'
}

export interface CreateContactParams {
	name?: string
	email?: string
	/** E.164 phone number, e.g. `+6281234567890`. */
	phoneNumber?: string
	source?: string
	/** Additional contact fields supported by the API. */
	[key: string]: unknown
}

// ---------------------------------------------------------------------------
// Broadcasts
// ---------------------------------------------------------------------------

export type Broadcast = WithUnknown<{
	id: string
	title?: string | null
	status?: string | null
	totalRecipients?: number | null
	createdAt?: string | null
}>

export interface CreateBroadcastParams {
	title: string
	/** Message body / content for the broadcast. */
	messageContent?: string
	/** Target audience selector (segment, list, filters). Endpoint-defined. */
	targetAudience?: Record<string, unknown>
	/** Additional broadcast fields supported by the API. */
	[key: string]: unknown
}

// ---------------------------------------------------------------------------
// Knowledge
// ---------------------------------------------------------------------------

/** Which knowledge collection to search. */
export type KnowledgeScope = 'sources' | 'faqs'

export interface KnowledgeSearchParams {
	/** Collection to search. Defaults to `sources`. */
	scope?: KnowledgeScope
}

export type KnowledgeSource = WithUnknown<{ id: string; title?: string | null }>
export type KnowledgeFaq = WithUnknown<{ id: string; question?: string | null }>

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

/** Dashboard metrics payload. Shape firms up once OpenAPI v1 is frozen. */
export type DashboardMetrics = Record<string, unknown>

// ---------------------------------------------------------------------------
// Agency (white-label) — requires an agency-scoped key
// ---------------------------------------------------------------------------

export type AgencyClient = WithUnknown<{
	id: string
	name?: string | null
	status?: string | null
	createdAt?: string | null
}>

export interface CreateAgencyOrgParams {
	/** Name of the client organization to provision. */
	name: string
	/** Optional slug for the new organization. */
	slug?: string
	/** Additional provisioning fields supported by the endpoint. */
	[key: string]: unknown
}

export type AgencyOverview = Record<string, unknown>
