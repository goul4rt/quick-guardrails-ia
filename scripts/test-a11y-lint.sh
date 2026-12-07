#!/bin/bash
# Canário do a11y-lint.mjs: linha nova com erro barra; erro antigo numa linha que o commit não toca passa.
set -u
SRC="$(cd "$(dirname "${1:-templates/scripts/a11y-lint.mjs}")" && pwd)"
d=$(mktemp -d)
export A11Y_LINT_CACHE="${A11Y_LINT_CACHE:-$d/cache}"
git init -q "$d/r" && cd "$d/r"
git config user.email canario@example.invalid && git config user.name canario
mkdir scripts && cp "$SRC/a11y-lint.mjs" "$SRC/a11y-lint.eslint.config.mjs" scripts/
lint() { node scripts/a11y-lint.mjs >/dev/null 2>&1; echo $?; }

printf 'export const A = ({ f }) => (\n  <section>\n    <div onClick={f}>abrir</div>\n  </section>\n);\n' > a.tsx
git add a.tsx
rc=$(lint); [ "$rc" = 1 ] || { echo "FALSO NEGATIVO: div com onClick em linha nova passou (rc=$rc)" >&2; exit 1; }

git commit -qm base --no-verify
sed -i.bak 's/<section>/<section id="x">/' a.tsx && rm a.tsx.bak
git add a.tsx
rc=$(lint); [ "$rc" = 0 ] || { echo "FALSO POSITIVO: erro antigo fora do diff barrou (rc=$rc)" >&2; exit 1; }
echo "canário a11y-lint: ok"
