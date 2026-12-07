#!/bin/bash
# Canário do mutantes.py: mata quando deve, acusa sobrevivente e sempre restaura.
set -u
S="${1:-templates/scripts/mutantes.py}"
d=$(mktemp -d)
printf 'def maior(a, b):\n    return a if a > b else b\n' > "$d/m.py"
cp "$d/m.py" "$d/orig.py"
printf 'import sys\nsys.path.insert(0, %s)\nimport m\nassert m.maior(2, 1) == 2 and m.maior(1, 2) == 2\n' "'$d'" > "$d/t.py"
printf '[["comparação invertida", "a > b", "a < b"]]' > "$d/mata.json"
printf '[["comparação invertida", "a > b", "a < b"], ["borda equivalente", "a > b", "a >= b"]]' > "$d/sobra.json"
python3 -I "$S" "$d/m.py" "$d/mata.json" -- python3 -I "$d/t.py" || { echo "mutante morto não foi contado" >&2; exit 1; }
if python3 -I "$S" "$d/m.py" "$d/sobra.json" -- python3 -I "$d/t.py"; then echo "sobrevivente não reprovou" >&2; exit 1; fi
cmp -s "$d/m.py" "$d/orig.py" || { echo "arquivo não foi restaurado" >&2; exit 1; }
echo "canário mutantes: ok"
