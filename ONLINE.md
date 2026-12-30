# Crimson Fury — онлайн-доступ

Игра опубликована из той же папки, что и локальная версия:

- **https://kombat.madmentat.ru** — HTTPS, действующий сертификат Let's Encrypt.
- **https://fury.madmentat.ru** — HTTPS, действующий сертификат Let's Encrypt.
  Публичная зона исправлена: оба NS (`ns1` и `ns2.ht-systems.ru`) отдают
  A-запись `fury.madmentat.ru`. Сертификат выпущен 2026-12-27, действителен
  до 2027-03-26. HTTP редиректит на HTTPS.

Оба имени сейчас отдают одну и ту же текущую сборку Crimson Fury. Если
понадобится развести сборки, достаточно изменить `proxy_pass` в
соответствующем vhost.

## Схема

```
браузер
  -> DNS madProxy (192.168.88.198): fury/kombat -> 192.168.88.202
  -> nginx на 192.168.88.202 (443/80): vhost fury.madmentat.ru / kombat.madmentat.ru
  -> http://192.168.88.140:18080 (crimson-fury-web.service)
  -> статические файлы /media/madmentat/NMVE-2/Ai/Crimson Fury
```

Внешний DNS `*.madmentat.ru` указывает на публичный IP 85.142.172.178;
маршрутизация портов 80/443 ведёт на 192.168.88.202. Внутри LAN madProxy
возвращает для этих имён 192.168.88.202.

## Что настроено

### 192.168.88.140 (Mad-PC1)

- `/etc/systemd/system/crimson-fury-web.service` — постоянный статический
  HTTP-сервер на `0.0.0.0:18080`, работает от `madmentat`, запускается после
  монтирования `/media/madmentat/NMVE-2`.
- Сервер использует `tools/serve.py`: `Cache-Control: no-store`, поддержка
  нескольких одновременных соединений. Игра берёт графику из
  `assets/web-pack/` после выбора бойцов и арены. Service Worker
  кеширует WebP с именами по содержимому. Полный офлайн-пакет загружается
  по кнопке в главном меню; запросы лобби и аккаунтов идут напрямую.
- Сервер не хранит игровое состояние. Бой, выбор бойцов, раунды и счёт живут
  в памяти вкладки браузера; localStorage используется только для настроек
  звука и графики. Поэтому каждый пользователь получает собственную сессию.
- Звук привязан к активной вкладке/окну: при скрытии страницы или потере
  фокуса WebAudio-контекст приостанавливается и новые звуки не создаются;
  при возврате в игру воспроизведение возобновляется.
- Команды: `systemctl status crimson-fury-web`, `ss -ltnp | grep 18080`.

### 192.168.88.202 (mail / reverse proxy)

- `/etc/nginx/sites-available/kombat.madmentat.ru.conf` — HTTP 80 (ACME +
  редирект) и HTTPS 443; сертификат `/etc/letsencrypt/live/kombat.madmentat.ru/`.
- `/etc/nginx/sites-available/fury.madmentat.ru.conf` — HTTP 80 (ACME +
  редирект) и HTTPS 443; сертификат `/etc/letsencrypt/live/fury.madmentat.ru/`.
- `/etc/nginx/snippets/crimson-fury-site.conf` — общий proxy на
  `192.168.88.140:18080`, заголовки `X-Forwarded-*` и запрет отдачи
  `tests/`, `tools/`, `README.md`, `.zip`, `launch.sh` и скрытых файлов.
- Бэкап исходного nginx:
  `/var/backups/nginx-crimson/nginx-before-games-20261227T021629.tgz`.
- Проверка: `sudo nginx -t`, `systemctl status nginx`.

#### Автопродление сертификатов (systemd)

- `/usr/local/sbin/mad-cert-renew.sh` — скрипт продления всех сертификатов
  Let's Encrypt. Запускает `certbot renew` с deploy-hook
  (`/etc/letsencrypt/renewal-hooks/deploy/reload-managed-services`,
  который перезагружает nginx, postfix, dovecot). После продления проверяет
  сроки действия всех сертификатов и логирует результат.
- `/etc/systemd/system/mad-cert-renew.service` — oneshot-юнит запуска скрипта.
- `/etc/systemd/system/mad-cert-renew.timer` — таймер: запуск через 5 минут
  после загрузки, затем каждые 12 часов (с рандомизацией 30 минут).
  Активен и включён (`systemctl enable --now mad-cert-renew.timer`).
- Лог: `/var/log/mad-cert-renew.log`.
- Ручной запуск: `sudo /usr/local/sbin/mad-cert-renew.sh`.
- Проверка: `systemctl status mad-cert-renew.timer`, `systemctl list-timers | grep mad-cert`.

### 192.168.88.198 (DNS madProxy)

- В `/etc/llm-dnsmasq.conf` добавлены:
  `address=/fury.madmentat.ru/192.168.88.202` и
  `address=/kombat.madmentat.ru/192.168.88.202`.
- В control plane для Home Gateway выставлен upstream DNS:
  режим `custom`, primary `127.0.0.1`. Это штатная настройка для будущих
  версий gateway.
- Установленный `madProxyGateway` сообщает версию `0.2.0-alpha5` и пока
  игнорирует поля upstream DNS (candidate всё ещё содержит UDP 8.8.8.8).
  Чтобы переопределения работали уже сейчас, установлен ограниченный
  systemd-хук: DNS-запросы процесса `sing-box` к `8.8.8.8:53` перенаправляются
  в локальный dnsmasq. Скрипт:
  `/usr/local/sbin/madproxy-local-dns-redirect`; drop-in-файлы:
  `/etc/systemd/system/sing-box.service.d/10-madproxy-local-dns-redirect.conf`
  и
  `/etc/systemd/system/llm-dnsmasq.service.d/10-madproxy-local-dns-redirect.conf`.
  При остановленном dnsmasq правило удаляется, и sing-box возвращается к
  прямому 8.8.8.8. После обновления gateway с поддержкой custom DNS правило
  станет лишним и не будет мешать.
- dnsmasq при этом остаётся источником локальных переопределений; сервис
  называется `llm-dnsmasq.service` исторически.
- Проверка из LAN: `getent ahostsv4 fury.madmentat.ru kombat.madmentat.ru`
  должен вернуть `192.168.88.202`; `dig @192.168.88.198 ...` также.

### Ярлык на рабочем столе

`/home/madmentat/Рабочий стол/Crimson Fury.desktop` использует
`Icon=/media/madmentat/NMVE-2/Ai/Crimson Fury/icon.png`, файл помечен
доверенным (`metadata::trusted=true`), иконка доступна на чтение.
Копия ярлыка в меню приложений — `~/.local/share/applications/Crimson Fury.desktop`.

## Настройки в игре (v2.2.0)

В главном меню добавлен пункт **«Настройки»** со следующими параметрами:

- **Качество графики** (Низкое / Среднее / Высокое) — управляет плотностью
  пикселей canvas (DPR × множитель качества). На планшете «Высокое» даёт
  картинку идентичную ПК. «Низкое» экономит трафик и производительность.
- **Разрешение** (Авто / 1280×720 / 1920×1080 / 2560×1440) — логический
  размер игрового холста.
- **Полноэкранный режим** — переключение Fullscreen API.
- **Музыка / Диктор / Голоса бойцов** — звуковые настройки.
- **Управление** — переход в меню назначения клавиш.
- **Сброс настроек** — возврат к значениям по умолчанию.

Все настройки сохраняются в `localStorage` (`crimsonFury.settings`) и
применяются при загрузке страницы.

Кнопка **«ВЫХОД»** в главном меню отображается только при запуске игры как
приложение (Chrome `--app` режим). В обычной браузерной вкладке она скрыта.

## Бэкапы изменений на .198

- `/root/backups/llm-dnsmasq.conf.bak-20261227T021721`
- `/root/backups/desired-state.json.bak-20261227T021721`
- `/root/backups/sing-box.config.json.bak-20261227T021721`
## Онлайн-система (2026-12-27)

### Компоненты
- **Бэкенд**: `server/` (node, ws + mysql2 + nodemailer), порт **18081** на 192.168.88.140.
  systemd-юнит `crimson-fury-online.service` (enable + active). Логи:
  `journalctl -u crimson-fury-online -n 50`.
- **MySQL**: база `crimson_fury` на 192.168.88.202 (MariaDB), пользователь `cf`
  (пароль в `server/config.json`). Таблицы: `users`, `email_tokens`, `sessions`,
  `matches`, `friends`, `bans`.
- **Почта**: postfix на .202 (submission 465, TLS), отправитель `mypost@madmentat.ru`.
  Письмо-подтверждение: логотип игры (вложение CID) + кнопка «ПОДТВЕРДИТЬ АДРЕС».
- **nginx на .202**: в сниппете `crimson-fury-site.conf` добавлены `location /api/`
  и `location /ws` (WebSocket upgrade) на 140:18081; `location ~ ^/server/` закрыт (404,
  там config.json с паролями). Работает на fury.madmentat.ru и kombat.madmentat.ru.

### Авторизация
- Magic-link: почта + никнейм → письмо с кнопкой → сессия (720 ч) привязывается к
  `clientId` вкладки (localStorage). Паролей нет.
- Регистрация **опциональна через НАСТРОЙКИ → АККАУНТ**. После подтверждения в главном
  меню сверху появляется пункт «СЕТЕВАЯ ИГРА» (до регистрации его нет).
- Nикнейм в сетевом бою показывается в HUD после имени бойца через «/» красным.

### Лобби и бои
- WS-протокол: `welcome/lobby/queue/queue_cancel/match_found/ready/match_start/input/
  state_hash/match_end/match_result/challenge*`. Случайный бой (casual) и рейтинговый
  (ranked, Elo: старт 1000, K=32, минимум 100); товарищеский вызов по нику.
- Сетевой бой — **lockstep**: маски 17 вводов, задержка 8 кадров; обе вкладки симулируют
  одинаковые фреймы (проверено: смещение бойцов совпадает до 0.1 px).
- Результаты пишутся в `matches` (winner_id, mmr before/after); casual MMR не меняет.
- `match_end` до начала боя (отказ от промпта) сервер считает полноценным поражением
  (−MMR в рейтинговом, +L в статистике) — так и подписано в интерфейсе.

### Полноэкранная страница онлайна (v2.9.0, 2026-12-27)
Лобби переделано из попапа в полноэкранную страницу (`js/online.js`):
- **Шапка**: ник, MMR, W/L, индикатор связи.
- **Выбор бойца**: сетка портретов всех шести бойцов (`assets/fighters/<skin>/portrait.webp`,
  skin из `assets/fighters/bindings.json`); выбор сохраняется в localStorage
  (`crimsonFury.onlineChar`) и уходит серверу в `queue.charId`.
- **Режим боя**: СЛУЧАЙНЫЙ / РЕЙТИНГОВЫЙ (сохраняется в `crimsonFury.onlineMode`).
- **Авто-вход**: тумблер «ВСТУПАТЬ СРАЗУ, КАК НАЙДЁТ СОПЕРНИК»
  (`crimsonFury.autoJoin`, по умолчанию включён). Выключен → промпт «СОПЕРНИК
  НАЙДЕН» с В БОЙ / ОТКАЗ и авто-принятием через 20 с.
- **Очередь**: статус с таймером ожидания и числом ищущих; ОТМИНА.
- **Игроки онлайн**: список с MMR и статусами, кнопка «вызов» (challenge).
- **Фоновая очередь**: WS живёт при закрытой странице. Можно уйти в локальный бой;
  при `match_found`+авто-входе клиент сразу шлёт `ready`, а `match_start`
  **прерывает текущий бой** (`MK.Game.debugApi.spawn` из любого gameState) с тостом
  «НАЙДЕН СОПЕРНИК — местный бой прерван» и проставляет сетевые ники в HUD.
- **Навигация**: все интерактивные элементы имеют `data-nav`; D-pad/стрелки —
  пространственная навигация (ближайший элемент в направлении), OK/✕/Enter —
  активация, ◯/Esc — закрыть; на поле ввода ◀▶ двигают текстовый курсор.
  Геймпад опрашивается собственным rAF-циклом по `MK.Input.state` (tick()
  вызывается игровым циклом до freeze-проверки, поэтому состояние актуально).
- Отладочные хуки `MK.Online._debugLogin(u)` / `_debugNetStart(c1,c2)` —
  тест без почтового цикла и без второго клиента.

### Друзья, чат, баны, голос (v2.10.0, 27.12)
- **Друзья** (`friends` таблица, статусы pending/accepted): добавление по нику или
  почте (`POST /api/friends {action:'add',nick}`), встречные заявки скрещиваются
  автоматически в accepted; принять/отклонить/удалить — `accept/decline/remove`.
  Список с онлайн-точкой (presence по clientId) и кнопкой «вызов» — прямой
  `challenge` другу в лобби. Push `friends_update` при смене отношений.
- **Чат лобби**: WS `chat` (текст ≤200 симв., кулдаун 1.5 с на пользователя),
  ретрансляция всем в лобби, история последних 30 сообщений в памяти сервера,
  при подключении клиент получает `chatHistory` (последние 15).
- **Баны** (`bans` таблица): модератор = `cfg.moderatorIds` (5, 6) или MMR ≥
  `cfg.moderatorMmr` (1500). `POST /api/bans {action:'ban',id,reason,hours?}` —
  бессрочно или на N часов; забаненному при подключении шлётся `banned` и
  close **4403** (клиент прекращает переподключения); активный бан рвёт WS
  **во всех сессиях** пользователя. `unban` снимает. Кнопки «бан/разбан»
  видны модератору в списке игроков (двухшаговое подтверждение).
  `GET /api/bans` — список активных банов.
- **Голос в бою** (чекбокс «МИКРОФОН ВКЛЮЧЁН», два режима):
  - «СПЛОШЬ» — PCM-чанки (~43 мс) уходят непрерывно; «ПО ГОЛОСУ» (VOX) —
    только при уровне выше порога (ползунок «ЧУВСТВИТЕЛЬНОСТЬ»), хвост 700 мс.
  - Запрос `getUserMedia` с `echoCancellation + autoGainControl` и
    `noiseSuppression` по чекбоксу «АППАРАТНОЕ ШУМОПОДАВЛЕНИЕ» — это и есть
    аппаратное шумоподавление устройства/системы, если оно доступно.
  - Передача: `voice_on/voice_off` (JSON, с sampleRate) + **бинарные** WS-кадры
    Int16 PCM; сервер ретранслирует бинарику только оппоненту в бою
    (`p.voice`-флаг). Приём: WebAudio-очередь с джиттер-буфером ~80 мс.
  - Микрофон поднимается на `match_start` и гаснет на `match_result`
    (индикатор уровня в лобби — только если включён).
- Настройки клиента в localStorage: `crimsonFury.micOn/micMode/micThresh/micHwNs`.
- Проверено end-to-end WS-клиентом: чат в обе стороны + кулдаун, друзья
  (add→push→accept), challenge→match→voice relay (voice_state + бинарный кадр),
  бан (banned + 4403 во всех сессиях) и разбан; история чата переживает
  перезагрузку вкладки. Все 9 тест-сюитов зелёные.

### Проверено
- Полный цикл письма: отправка → DKIM/amavis → вложение-логотип → кнопка → сессия.
- Два браузера (разные origins): лобби видит обоих, матч находится, lockstep синхронен,
  HUD-ники красные, панель результата на обоих клиентах.
- `https://fury.madmentat.ru/api/health` → 200 через nginx.

### Почему на HTTPS-странице было «НЕТ СВЯЗИ» (починено 27.12, два слоя)
1. **nginx 1.18 + HTTP/2**: WebSocket-over-HTTP/2 (RFC 8441) появился только в
   nginx 1.25.1; на 1.18 h2-хендшейк WS не проксируется (curl h2 → 404 от бэкенда,
   h1.1 → 101). Фикс: убран флаг `http2` из `listen 443 ssl http2` во всех активных
   vhost .202 (http2 в nginx <1.25.1 — свойство сокета, а не server-блока; бэкап
   `/etc/nginx/sites-enabled.bak-ws-*`). Потеря мультиплексирования h2 несущественна.
2. **CSP**: `/etc/nginx/conf-available/headers.conf` ставил
   `default-src https: data: ...`, а scheme-source `https:` НЕ покрывает `wss:`/`ws:`
   (connect-src не задан) → браузер блокировал WS с https-страницы. Фикс:
   `default-src https: wss: ws: data: ...`.
3. Попутно: сервер теперь шлёт `cid` в `welcome`, клиент берёт его для метки
   «это вы» (localStorage-cid расходился с client_id сессии). online.js?v=2.9.1.
4. После правок nginx нужна ПЕРЕЗАГРУЗКА страницы у клиентов (старый документ
   держит старый CSP и h2-соединение из пула).
5. **Пред-прогрев WS (v2.9.2)**: соединение устанавливается при загрузке
   страницы (сразу после восстановления сессии), а не при открытии лобби —
   клик «СЕТЕВАЯ ИГРА» открывает уже подключённое лобби без ожидания связи.
   `connect()` защищён от дублей сокета (readyState 0/1).
