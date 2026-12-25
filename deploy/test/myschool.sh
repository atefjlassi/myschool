#!/usr/bin/env bash
# Test server of MySchool: ./myschool.sh help. Guide: docs/deployment/test-server.md
set -euo pipefail
cd "$(dirname "$0")"
ENV_FILE=server.env
export DOCKER_BUILDKIT=1 # the Dockerfiles keep their libraries in a cache
PYTHON=''
for candidate in python3 python; do
  if "$candidate" -c '' >/dev/null 2>&1; then PYTHON="$candidate"; break; fi
done

compose() {
  local files=(-f compose.yml)
  if grep -q '^CADDYFILE=Caddyfile.codespaces$' "$ENV_FILE"; then files+=(-f compose.codespaces.yml); fi
  if [[ -n "${MYSCHOOL_EXTRA_COMPOSE:-}" ]]; then files+=(-f "$MYSCHOOL_EXTRA_COMPOSE"); fi
  docker compose --env-file "$ENV_FILE" "${files[@]}" "$@"
}
ready() { [[ -f "$ENV_FILE" ]] || { echo "First run: ./myschool.sh setup <address>"; exit 1; }; }

# One after the other: a small server has not enough memory for both at once.
build() {
  local part
  for part in backend frontend; do
    echo "Building $part…"
    docker build -f "../../$part/Dockerfile" -t "myschool-test-$part" ../..
  done
}

# Codespaces: a certificate for the containers only. Visitors get the certificate of GitHub.
certificate() {
  local host="$1" dir=generated/tls
  command -v openssl >/dev/null || { echo "openssl is missing: sudo apt install -y openssl"; exit 1; }
  mkdir -p "$dir"
  export MSYS_NO_PATHCONV=1
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=MySchool test authority" \
    -keyout "$dir/ca.key" -out "$dir/ca.crt" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj "/CN=myschool" -keyout "$dir/site.key" -out "$dir/site.csr" 2>/dev/null
  printf 'subjectAltName=DNS:%s\n' "$host" >"$dir/site.ext"
  openssl x509 -req -in "$dir/site.csr" -CA "$dir/ca.crt" -CAkey "$dir/ca.key" -CAcreateserial -days 365 \
    -extfile "$dir/site.ext" -out "$dir/site.crt" 2>/dev/null
  rm -f "$dir/ca.key" "$dir/site.csr" "$dir/site.ext" "$dir"/*.srl
  chmod 755 "$dir"; chmod 644 "$dir"/*.crt; chmod 600 "$dir/site.key"
}

setup() {
  local host="${1:-}" codespaces=
  if [[ "$host" == codespaces ]]; then
    [[ -n "${CODESPACE_NAME:-}" ]] || { echo "This works only inside a GitHub Codespace."; exit 1; }
    codespaces=1
    host="$CODESPACE_NAME-8000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  fi
  if [[ ! "$host" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]+$ ]]; then
    echo "Usage: ./myschool.sh setup my-school.duckdns.org   (small letters, no https://)"; exit 1
  fi
  if [[ -f "$ENV_FILE" ]]; then
    echo "Already set up. The database keeps the first passwords, so this is not done twice."
    echo "To start again from zero: ./myschool.sh erase, then setup."; exit 1
  fi
  [[ -n "$PYTHON" ]] || { echo "python3 is missing: sudo apt install -y python3"; exit 1; }
  mkdir -p generated/keycloak
  # New secrets on this server only. The development passwords of the repository are public to every developer.
  HOST="$host" "$PYTHON" - <<'PY'
import base64, json, os, pathlib, secrets, string
host = os.environ['HOST']
letters = string.ascii_letters + string.digits
new = lambda n: ''.join(secrets.choice(letters) for _ in range(n))
env = {
    'MYSCHOOL_HOST': host,
    'TEST_PASSWORD': new(14),
    'POSTGRES_PASSWORD': new(32), 'DB_OWNER_PASSWORD': new(32), 'DB_APP_PASSWORD': new(32),
    'KEYCLOAK_DB_PASSWORD': new(32), 'KEYCLOAK_ADMIN_PASSWORD': new(32),
    'WEB_CLIENT_SECRET': new(40), 'BACKEND_CLIENT_SECRET': new(40),
    'SESSION_SECRET': base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b'=').decode(),
}
source = pathlib.Path('../../docker/keycloak')
target = pathlib.Path('generated/keycloak')
url = 'https://' + host

def moved(value):
    """The addresses of the development machine become the address of this server."""
    if isinstance(value, dict):
        return {k: moved(v) for k, v in value.items()}
    if isinstance(value, list):
        out = []
        for item in (moved(v) for v in value):
            if item not in out:
                out.append(item)
        return out
    if isinstance(value, str) and 'http://localhost:300' in value:
        parts = value.replace('http://localhost:3000', url).replace('http://localhost:3001', url).split('##')
        return '##'.join(dict.fromkeys(parts))
    return value

realm = moved(json.loads((source / 'myschool-realm.json').read_text(encoding='utf-8')))
users = json.loads((source / 'myschool-users-0.json').read_text(encoding='utf-8'))
for user in users['users']:
    for credential in user.get('credentials', []):
        if credential.get('type') == 'password':
            credential['value'] = env['TEST_PASSWORD']
text = json.dumps(realm, ensure_ascii=False, indent=2)
people = json.dumps(users, ensure_ascii=False, indent=2)
assert 'localhost' not in text and 'Dev-only' not in text + people, 'a development value is left in the realm'
(target / 'myschool-realm.json').write_text(text, encoding='utf-8')
(target / 'myschool-users-0.json').write_text(people, encoding='utf-8')
pathlib.Path('server.env').write_text(''.join(f'{k}={v}\n' for k, v in env.items()), encoding='utf-8', newline='\n')
PY
  if [[ -n "$codespaces" ]]; then
    certificate "$host"
    printf 'CADDYFILE=Caddyfile.codespaces\nPORT_HTTP=8000:8000\nPORT_HTTPS=127.0.0.1:8443:443\n' >>"$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
  # Keycloak runs as another user and must read these two files
  chmod 755 generated generated/keycloak; chmod 644 generated/keycloak/*.json
  echo "Ready for https://$host. Next: ./myschool.sh start"
}

users() {
  ready
  local host password
  host="$(grep '^MYSCHOOL_HOST=' "$ENV_FILE" | cut -d= -f2-)"
  password="$(grep '^TEST_PASSWORD=' "$ENV_FILE" | cut -d= -f2-)"
  cat <<TEXT
Address:   https://$host
Password:  $password   (the same for every user below)

  owner.a@myschool.local       owner of "École Les Oliviers"
  secretary.b@myschool.local   secretary of "École El Amal"
  teacher.a@myschool.local     teacher of "École Les Oliviers"
  parent@myschool.local        parent in both schools
  admin@myschool.local         platform console: https://$host/fr/platform/organizations

Mailbox:   https://$host/mail   (user: test, same password)
TEXT
}

case "${1:-help}" in
  setup) setup "${2:-}" ;;
  start) ready; build; compose up -d; echo; compose ps; echo; users ;;
  resume) ready; compose up -d; compose ps; echo; users ;;
  update) ready; git pull --ff-only; build; compose up -d; docker image prune -f >/dev/null; compose ps ;;
  status) ready; compose ps ;;
  logs) ready; compose logs --tail=100 "${@:2}" ;;
  stop) ready; compose stop ;;
  users) users ;;
  erase)
    ready
    read -r -p "This deletes ALL the data of the test server. Type ERASE to confirm: " answer
    [[ "$answer" == ERASE ]] || { echo "Nothing was deleted."; exit 1; }
    compose down -v; rm -rf generated "$ENV_FILE"; echo "Deleted. Start again with: ./myschool.sh setup <address>" ;;
  *) cat <<'TEXT'
./myschool.sh setup <address>   once: creates the passwords (example: my-school.duckdns.org)
./myschool.sh setup codespaces  the same, inside a GitHub Codespace
./myschool.sh start             builds and starts everything
./myschool.sh resume            starts again after a stop, without building
./myschool.sh users             shows the address, the test users and the password
./myschool.sh status            what is running
./myschool.sh logs [name]       last messages (backend, frontend, keycloak, caddy, postgres)
./myschool.sh update            takes the newest version from GitHub and restarts
./myschool.sh stop              stops, keeps the data
./myschool.sh erase             deletes everything
TEXT
  ;;
esac
