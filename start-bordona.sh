#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

url=http://localhost:5173
for command in curl xdg-open; do
  command -v "$command" >/dev/null || { echo "Falta el comando $command." >&2; exit 1; }
done

bordona_ready() {
  local html
  html=$(curl --noproxy '*' --fail --silent --max-time 2 "$url/") &&
    [[ $html == *'<title>Bordona · Estudio de guitarra clásica</title>'* ]]
}

open_bordona() {
  xdg-open "$url" >/dev/null 2>&1 || echo "Abre $url en tu navegador para usar Bordona." >&2
}

if bordona_ready; then
  open_bordona
  exit 0
fi

if (echo >/dev/tcp/localhost/5173) 2>/dev/null; then
  echo "El puerto 5173 está ocupado y no respondió como Bordona." >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  npm install
fi

# npm ocupa esta terminal para que Ctrl+C también detenga Vite.
server_pid=$$
(
  for ((attempt=0; attempt<150; attempt++)); do
    kill -0 "$server_pid" 2>/dev/null || exit 0
    if bordona_ready; then
      open_bordona
      exit 0
    fi
    sleep 0.2
  done
  echo "Bordona aún no responde en $url. Revisa la salida de Vite." >&2
) &
exec npm run dev -- --host localhost --port 5173 --strictPort
