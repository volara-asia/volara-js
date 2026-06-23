// Verify a Volara webhook inside a Cloudflare Worker (or any fetch handler).
//
// Deploy this as a Worker, or adapt the handler to Node/Bun. The same code runs
// in all three because verifyWebhook() uses Web Crypto.

import { verifyWebhook } from '../dist/webhooks.js'

export default {
	async fetch(request, env) {
		if (request.method !== 'POST') {
			return new Response('method not allowed', { status: 405 })
		}

		// IMPORTANT: read the RAW body and verify before parsing.
		const raw = await request.text()
		const signature = request.headers.get('x-volara-signature') ?? ''

		const valid = await verifyWebhook({
			payload: raw,
			signature,
			secret: env.VOLARA_WEBHOOK_SECRET,
		})

		if (!valid) {
			return new Response('invalid signature', { status: 401 })
		}

		const event = JSON.parse(raw)

		switch (event.type) {
			case 'message.received':
				console.log('New inbound message:', event.data)
				break
			case 'conversation.created':
				console.log('New conversation:', event.data)
				break
			default:
				console.log('Unhandled event:', event.type)
		}

		return new Response('ok')
	},
}
