import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'src/generated', 'eslint.config.mjs']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/prisma/**', 'src/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.type='MemberExpression'][object.object.type='ThisExpression'][object.property.name='prisma'][property.name!=/^(enEmpresa|enEmpresaPorLotes|conTransaccion|fueraDeEmpresa|enTransaccionFueraDeEmpresa|enEmpresaPublica|enEmpresaDeSesion)$/]",
          message:
            'Consulta directa sin contexto de empresa: usa this.prisma.enEmpresa, enEmpresaPorLotes, conTransaccion o fueraDeEmpresa.',
        },
        {
          selector:
            "MemberExpression[object.type='ThisExpression'][property.name='prisma']:not(MemberExpression > MemberExpression.object)",
          message:
            'No pases el cliente global de Prisma como valor: recibe el tx de enEmpresa o usa conTransaccion.',
        },
      ],
    },
  },
  eslintConfigPrettier,
]);
