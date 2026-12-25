// ESLint flat config (UPGRADE_PLAN.md, Phase 0.5).
// Rules are chosen to surface the crash classes found in the audit:
//   no-undef               -> undeclared variables / implicit globals (B1, B8)
//   no-cond-assign         -> `if (i = 1)` (B3)
//   no-floating-promises   -> un-awaited send/update/showModal (B6)
//   no-restricted-syntax   -> for...in over arrays (Q6)
//   no-deprecated          -> discord.js options due for removal (A1-A3)
const js = require('@eslint/js');
const globals = require('globals');
const tseslint = require('typescript-eslint');

module.exports = [
    { ignores: ['node_modules/**'] },

    js.configs.recommended,

    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: 'commonjs',
            globals: { ...globals.node },
        },
        rules: {
            'no-undef': 'error',
            'no-cond-assign': ['error', 'always'],
            'prefer-const': 'warn',
            'no-restricted-syntax': [
                'error',
                {
                    selector: 'ForInStatement',
                    message: 'Use for...of (or Object.keys) instead of for...in; for...in over arrays yields string indices and inherited keys.',
                },
            ],
        },
    },

    // Type-aware rules for application code only (needs jsconfig.json).
    {
        files: ['src/**/*.js'],
        plugins: { '@typescript-eslint': tseslint.plugin },
        languageOptions: {
            parser: tseslint.parser,
            parserOptions: {
                projectService: true,
                tsconfigRootDir: __dirname,
            },
        },
        rules: {
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-deprecated': 'error',
        },
    },
];
