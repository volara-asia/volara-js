// Send your first WhatsApp message with the Volara SDK.
//
//   VOLARA_API_KEY=sk_live_... node examples/send-message.mjs <conversationId>
//
// Run from the SDK package after building: `bun run build` (or `npm run build`).

import { Volara, VolaraError } from '../dist/index.js'

const conversationId = process.argv[2] ?? 'conv_REPLACE_ME'

const volara = new Volara({
	// apiKey defaults to process.env.VOLARA_API_KEY
	// baseUrl: 'https://api.volara.chat', // override for self-host / region
})

try {
	const message = await volara.messages.send({
		conversationId,
		text: 'Halo from the Volara SDK 👋',
	})
	console.log('Sent message:', message)

	const conversation = await volara.conversations.get(conversationId)
	console.log('Conversation status:', conversation.status)
} catch (err) {
	if (err instanceof VolaraError) {
		console.error(`Volara error (${err.status}) ${err.code ?? ''}: ${err.message}`)
		console.error('requestId:', err.requestId)
		process.exit(1)
	}
	throw err
}
