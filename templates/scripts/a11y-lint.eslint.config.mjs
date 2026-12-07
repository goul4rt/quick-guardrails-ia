// Config do a11y-lint.mjs: só as regras recomendadas do jsx-a11y, para .jsx/.tsx.
// Fica fora do ESLint do projeto de propósito: o gate de acessibilidade não quebra
// quando o lint do framework quebra num upgrade, e não herda a dívida de outras regras.
import jsxA11y from 'eslint-plugin-jsx-a11y';
import tsParser from '@typescript-eslint/parser';

const rec = jsxA11y.flatConfigs.recommended;
export default [
  {
    ...rec,
    files: ['**/*.jsx', '**/*.tsx'],
    languageOptions: { ...rec.languageOptions, parser: tsParser },
    linterOptions: { reportUnusedDisableDirectives: 'off' }
  }
];
