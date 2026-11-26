# Docker и Cloudflare Tunnel

Готовый релиз содержит сам редактор, свежую сборку игровых renderer-функций и актуальные PNG/`sprites.ts`. На VPS не нужны папка игры, Node.js или Python: достаточно Docker Engine и Docker Compose v2.20+.

## Сделать новый релиз на компьютере

Из папки редактора:

```powershell
python scripts/create-release.py --version v1
```

Или запустите `build-release.bat --version v1`. Без `--version` имя создаётся по текущему времени UTC.

Команда заново собирает движок из игры (соседняя папка `game` или путь из `GAME_PROJECT_PATH`), копирует **текущие** `packages/game-core/src/generated/sprites.ts` и `assets/images/pony.png`, `pony2.png`, `pony2a.png`, проверяет игровые конструкторы и создаёт:

```text
dist/pony-town-sprite-editor-v1.tar.gz
dist/pony-town-sprite-editor-v1.tar.gz.sha256
```

Старые релизы не перезаписываются. Если исходники менялись во время упаковки или новая сборка не прошла, релиз не публикуется. В `site/build-info.json` записаны версия, время сборки, SHA256 исходников и файлов сайта. Берутся уже сгенерированные файлы игры: если вы редактировали PSD, сначала запустите обычную сборку спрайтов в игре.

## Запустить на VPS и получить ссылку

Скопируйте архив на сервер, например:

```text
scp dist/pony-town-sprite-editor-v1.tar.gz user@YOUR_VPS:/opt/
```

На VPS:

```bash
cd /opt
tar -xzf pony-town-sprite-editor-v1.tar.gz
cd pony-town-sprite-editor-v1
bash deploy.sh
```

`deploy.sh` одной командой собирает Docker-образ Nginx из снимка сайта, запускает редактор и `cloudflared`, ждёт готовности и выводит:

```text
Public editor URL: https://some-random-name.trycloudflare.com
```

Эту HTTPS-ссылку можно отправлять другим людям. Входящие порты VPS для туннеля открывать не требуется: `cloudflared` подключается наружу. Временный адрес выдаётся без Cloudflare-токена и меняется при перезапуске туннеля. Для постоянной ссылки используйте следующий вариант. [Документация Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

Повторно показать текущую ссылку:

```bash
bash deploy.sh link
```

## Постоянная ссылка на своём домене

1. В Cloudflare создайте remotely-managed Cloudflare Tunnel и возьмите его **Tunnel token**.
2. Добавьте опубликованный hostname, например `editor.your-domain.com`, и укажите сервис: **HTTP**, адрес **`editor:8080`**. Это имя контейнера в сети Compose; `localhost` внутри контейнера Cloudflare относится к самому Cloudflare-контейнеру.
3. В `.env` релиза добавьте строку `TUNNEL_TOKEN=ваш_токен`, сохранив существующие строки `EDITOR_IMAGE`, `EDITOR_PLATFORM` и `EDITOR_PORT`. Токен не включается в образ сайта и не передаётся аргументом процесса.
4. Запустите:

```bash
bash deploy.sh named
```

После подключения используйте настроенный адрес `https://editor.your-domain.com`. Такой hostname остаётся прежним при обновлении контейнеров. [Создание туннеля](https://developers.cloudflare.com/tunnel/get-started/), [параметр TUNNEL_TOKEN](https://developers.cloudflare.com/tunnel/reference/run-parameters/#token).

Если `cloudflared` у вас уже работает как сервис на самом VPS, запустите только редактор:

```bash
bash deploy.sh local
```

Для существующего туннеля на хосте укажите `http://127.0.0.1:8080`. Если туннель находится в другом Docker-проекте, подключите его к сети редактора и используйте `http://editor:8080`.

## Обновление

Соберите новый архив с новой версией на компьютере. На VPS распакуйте его в новую папку и выполните `bash deploy.sh` либо `bash deploy.sh named`. Для named-режима перенесите строку `TUNNEL_TOKEN` в `.env` новой версии. Одинаковое Compose-имя `pony-town-sprite-editor` обновляет существующий проект вместо запуска дубликата.

```bash
tar -xzf pony-town-sprite-editor-v2.tar.gz
cd pony-town-sprite-editor-v2
bash deploy.sh named
```

Для отката перейдите в папку предыдущей версии и снова выполните её `deploy.sh`. Сайт отдаёт актуальные ресурсы с повторной проверкой кеша. Настройки посетителей сохраняются в их браузерах; общей серверной базы проектов здесь нет. Постоянный hostname сохраняет тот же браузерный origin; для переноса настроек на другой адрес используйте JSON.

## Сборка целиком внутри Docker из исходного проекта

Если на машине есть обе папки и Docker, локальная Node.js не требуется:

```text
проекты/
  game/
  pony-town-sprite-editor/
```

В папке редактора:

```bash
docker compose --profile quick up -d --build
docker compose --profile quick logs -f cloudflared
```

`compose.override.yaml` автоматически передаёт соседнюю игру как отдельный [build context](https://docs.docker.com/reference/compose-file/build/#additional_contexts). Dockerfile устанавливает только зависимости сборки редактора, копирует текущий код и атласы, пересобирает renderer и собирает статический runtime-образ. `node_modules`, конфигурация сервера игры и старый `generated/game-engine.js` из редактора в образ не копируются. Изменение исходников или PNG инвалидирует соответствующий слой Docker-кеша. Если игра лежит в другом месте, задайте `GAME_PROJECT_PATH` в `.env`.

Для передачи уже готового образа вместо статического архива можно использовать:

```bash
docker compose build editor
docker image save pony-town-sprite-editor:local -o pony-town-sprite-editor.image.tar
```

На VPS загрузите его командой `docker image load -i pony-town-sprite-editor.image.tar`. Скопируйте `compose.yaml`, `.env.example` и `deploy.sh` без `compose.override.yaml`, задайте `EDITOR_IMAGE=pony-town-sprite-editor:local`, затем запустите `docker compose --profile quick up -d --no-build` и посмотрите лог `cloudflared`. В этом режиме `deploy.sh` не нужен, поскольку он специально вызывает сборку.

## Порт, архитектура и диагностика

По умолчанию редактор слушает `8080` внутри контейнера и `127.0.0.1:8080` на VPS. Это позволяет подключить существующий туннель на хосте. В `.env` можно изменить `EDITOR_PORT`. Для ARM VPS задайте `EDITOR_PLATFORM=linux/arm64` перед сборкой; стандартное значение — `linux/amd64`.

```bash
docker compose ps
bash deploy.sh logs
curl http://127.0.0.1:8080/healthz
curl http://127.0.0.1:8080/build-info.json
bash deploy.sh stop
```

Готовность Nginx проверяется через `/healthz`, туннель стартует после успешной проверки. Контейнеры перезапускаются после перезапуска Docker. Приложение обслуживает только упакованные публичные файлы; `.env`, исходный checkout и локальные JSON-черновики в web root не входят. Все, кому вы отправите публичную ссылку, смогут открыть редактор и его игровые ресурсы.
