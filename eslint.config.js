import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'test-results/**/*', 'playwright-report/**/*', 'dist-e2e-*/**/*', 'data/**/*', '.vercel/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
