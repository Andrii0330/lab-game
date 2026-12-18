#!/bin/bash

cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Не знайдено Node.js. Встановіть його з https://nodejs.org/ і запустіть цей файл знову."
  read -r -p "Натисніть Enter, щоб закрити вікно..."
  exit 1
fi

node server.js &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null' EXIT

for _ in {1..40}; do
  if curl --silent --fail http://localhost:3000/ >/dev/null; then
    open http://localhost:3000
    wait "$server_pid"
    exit $?
  fi

  if ! kill -0 "$server_pid" 2>/dev/null; then
    wait "$server_pid"
    exit $?
  fi

  sleep 0.25
done

echo "Сервер не відповідає на http://localhost:3000."
exit 1
