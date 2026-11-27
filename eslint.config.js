import { configApp } from '@adonisjs/eslint-config'
export default configApp({
  // Awaited assertions remain readable without a temporary for every response.
  files: ['tests/**/*.ts'],
  rules: { '@unicorn/no-await-expression-member': 'off' },
})
