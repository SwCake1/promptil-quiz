#!/bin/zsh
set -eu
cd -- "${0:A:h}"

# Finder's Terminal can start without Homebrew or NVM on PATH.
candidates=(
  "$(whence -p node || true)"
  /opt/homebrew/bin/node /usr/local/bin/node
  "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin/node(NnOn)
)
node_bin=''
for candidate in "${candidates[@]}"; do
  if [[ -x "$candidate" ]] && "$candidate" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)'; then
    node_bin="$candidate"
    break
  fi
done
if [[ -z "$node_bin" ]]; then
  print -u2 'Для запуска нужен Node.js 18 или новее. Установите актуальную LTS-версию с nodejs.org и откройте этот файл ещё раз.'
  exit 1
fi

base_url="http://127.0.0.1:${PORT:-8794}"
game_ready() {
  /usr/bin/curl --noproxy '*' --silent --fail --max-time 1 "$base_url/api/state?role=host" |
    /usr/bin/grep -q '"gameId".*"joinUrl".*"answeredCount"'
}
open_desk() {
  /usr/bin/open "$base_url/host" || print "Пульт ведущего: $base_url/host"
}
if game_ready; then
  print "Квиз уже работает. Открываю пульт ведущего."
  open_desk
  exit 0
fi

if /usr/bin/curl --noproxy '*' --silent --max-time 1 --output /dev/null "$base_url/"; then
  print -u2 "Порт ${PORT:-8794} уже занят другой программой. Для запуска на другом порту набери в этой папке: PORT=8795 node server.mjs"
  exit 1
fi

(
  for attempt in {1..30}; do
    if game_ready; then open_desk; exit 0; fi
    sleep 0.25
  done
) &
print 'Оставьте это окно Терминала открытым до конца игры. Для остановки нажмите Control-C.'
exec "$node_bin" server.mjs
