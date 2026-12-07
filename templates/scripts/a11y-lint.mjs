#!/usr/bin/env node
// Pre-commit de acessibilidade (doc 04): roda o eslint-plugin-jsx-a11y nos .jsx/.tsx em stage e
// reprova (exit 1) só com erro nas linhas que o commit muda. Problema antigo do arquivo não barra:
// é o que deixa ligar o gate num repo com dívida sem zerar tudo antes.
//
// Chame do pre-commit (husky ou .githooks):  node scripts/a11y-lint.mjs
// O ESLint fica instalado uma vez fora do repo (A11Y_LINT_CACHE, padrão ~/.cache/a11y-lint), nas
// versões de PKGS: não depende do ESLint do projeto nem entra no package.json dele.
// Falha ao instalar = aviso alto e exit 0 (o commit não trava por rede), nunca silêncio.
// Emergência: git commit --no-verify.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

// ⟨Pine as versões e suba por PR, como qualquer dependência (doc 03).⟩
const PKGS = ['eslint@9.39.5', 'eslint-plugin-jsx-a11y@6.10.2', '@typescript-eslint/parser@8.74.0'];
const CACHE = process.env.A11Y_LINT_CACHE || join(homedir(), '.cache', 'a11y-lint');
const HERE = dirname(fileURLToPath(import.meta.url));
const MAX = 30;
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });

const root = git('rev-parse', '--show-toplevel').trim();
const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR')
  .split('\n')
  .filter((f) => /\.(jsx|tsx)$/.test(f));
if (!files.length) process.exit(0);

const eslint = join(CACHE, 'node_modules', '.bin', 'eslint');
const stamp = join(CACHE, 'versions.txt');
try {
  if (!existsSync(eslint) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== PKGS.join(' ')) {
    console.error(`a11y-lint: instalando o ESLint em ${CACHE} (só na primeira vez)…`);
    mkdirSync(CACHE, { recursive: true });
    if (!existsSync(join(CACHE, 'package.json'))) writeFileSync(join(CACHE, 'package.json'), '{"private":true}\n');
    execFileSync('npm', ['i', '--no-audit', '--no-fund', '--silent', ...PKGS], { cwd: CACHE, stdio: 'ignore' });
    writeFileSync(stamp, PKGS.join(' '));
  }
  // A config precisa morar no CACHE para os imports dela acharem os pacotes.
  copyFileSync(join(HERE, 'a11y-lint.eslint.config.mjs'), join(CACHE, 'eslint.config.mjs'));
} catch (e) {
  console.error(`a11y-lint: não deu para instalar o ESLint (${e.message.split('\n')[0]}); acessibilidade NÃO conferida neste commit.`);
  process.exit(0);
}

// Linhas que o commit muda, por arquivo (arquivo novo conta inteiro: o diff vem como +1,N).
const changed = new Map();
for (const f of files) {
  const set = new Set();
  for (const m of git('diff', '--cached', '-U0', '--', f).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = +m[1];
    const n = m[2] === undefined ? 1 : +m[2];
    for (let i = start; i < start + n; i++) set.add(i);
  }
  changed.set(resolve(root, f), set);
}

let out;
try {
  out = execFileSync(eslint, ['-c', join(CACHE, 'eslint.config.mjs'), '--no-warn-ignored', '-f', 'json', ...files], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
} catch (e) {
  out = e.stdout; // exit 1 = achou erro; a saída JSON vem igual
}
const found = [];
for (const r of JSON.parse(out || '[]')) {
  const lines = changed.get(r.filePath) ?? new Set();
  for (const m of r.messages) {
    // Só jsx-a11y: um eslint-disable de regra de outro plugin no arquivo vira "Definition for rule … not found".
    if (m.severity === 2 && m.ruleId?.startsWith('jsx-a11y/') && lines.has(m.line)) {
      found.push(`  ${r.filePath.slice(root.length + 1)}:${m.line}:${m.column} ${m.ruleId.slice(9)}: ${m.message}`);
    }
  }
}
if (!found.length) process.exit(0);

console.error(`a11y-lint: ${found.length} erro(s) de acessibilidade nas linhas deste commit:`);
console.error(found.slice(0, MAX).join('\n') + (found.length > MAX ? `\n  … e mais ${found.length - MAX}` : ''));
console.error(
  'Corrija de verdade (elemento semântico, rótulo que diz o que faz). Não silencie: nada de aria-label genérico,\n' +
    'aria-hidden para esconder ou eslint-disable. Emergência: git commit --no-verify.'
);
process.exit(1);
