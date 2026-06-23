import { defineConfig } from 'tsup'

export default defineConfig({
	entry: ['src/index.ts', 'src/webhooks.ts'],
	format: ['esm', 'cjs'],
	dts: true,
	clean: true,
	sourcemap: true,
	treeshake: true,
	splitting: false,
	target: 'es2022',
	outExtension({ format }) {
		return { js: format === 'cjs' ? '.cjs' : '.js' }
	},
})
