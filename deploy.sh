#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

mode="${1:-quick}"
if ! docker compose version >/dev/null 2>&1; then
    echo 'Docker Compose v2 is required. Install the Compose plugin for Docker.' >&2
    exit 1
fi

show_link() {
    local link=''
    for ((attempt=0; attempt<45; attempt++)); do
        link="$(docker compose --profile quick logs --no-color --tail 100 cloudflared 2>/dev/null | sed -nE 's@.*(https://[a-z0-9-]+\.trycloudflare\.com).*@\1@p' | tail -n 1)"
        if [[ -n "$link" ]]; then
            printf '\nPublic editor URL: %s\n' "$link"
            echo 'Anyone with this link can open the editor. A quick URL changes when the tunnel restarts.'
            return 0
        fi
        sleep 1
    done
    echo 'The tunnel has not returned a URL yet. Check: docker compose --profile quick logs cloudflared' >&2
    return 1
}

case "$mode" in
    quick)
        docker compose --profile named stop cloudflared-named >/dev/null 2>&1 || true
        docker compose --profile quick up -d --build --wait --wait-timeout 120 editor cloudflared
        show_link
        ;;
    named)
        if [[ -z "${TUNNEL_TOKEN:-}" ]] && ! grep -qsE '^TUNNEL_TOKEN=.+[^[:space:]]' .env; then
            echo 'Copy .env.example to .env and set TUNNEL_TOKEN for a named Cloudflare tunnel.' >&2
            echo 'Set its public hostname service to http://editor:8080 in the Cloudflare dashboard.' >&2
            exit 1
        fi
        docker compose --profile quick stop cloudflared >/dev/null 2>&1 || true
        docker compose --profile named up -d --build --wait --wait-timeout 120 editor cloudflared-named
        echo 'Open the HTTPS hostname configured for this tunnel in Cloudflare.'
        echo 'Tunnel logs: docker compose --profile named logs -f cloudflared-named'
        ;;
    local)
        docker compose up -d --build --wait --wait-timeout 120 editor
        echo 'Editor is available on the VPS loopback address, port 8080 by default.'
        echo 'An existing host cloudflared service can forward http://127.0.0.1:8080.'
        ;;
    link) show_link ;;
    logs) docker compose --profile quick --profile named logs -f ;;
    stop) docker compose --profile quick --profile named down ;;
    *) echo "Usage: $0 [quick|named|local|link|logs|stop]" >&2; exit 2 ;;
esac
