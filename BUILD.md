# Сборка и проверка Авточатика 2.0

Все команды выполняются из корня проекта. Для игры из Git установи зависимость сервера командой `npm ci --prefix server`. Для запуска готового архива см. [START.md](START.md). Пересборка меняет файлы в `dist`.

## Среда разработчика

Испытано на macOS arm64, Node.js 24.9.0. Сеть для установки зависимостей нужна один раз. В рабочем дереве должны оставаться три самостоятельных файла package-lock. GLB собираются с glTF Transform и Meshoptimizer, карты материалов используют sharp 0.35.5 из того же дерева зависимостей. Vite собирает TypeScript-воркер. Клиент загружает локальный Three.js r170. Версия r188 из лаборатории нужна эксперименту WebGPU.

```sh
npm ci --prefix server
npm ci --prefix tooling/v2
npm ci --prefix model-sources/passat
node --test tooling/test-*.mjs
npm run check --prefix server
npm test --prefix server
npm run check --prefix tooling/v2
```

Сетевые тесты используют изолированные локальные порты и тестовую базу в памяти. Запуск с `--practice` оставляет клубные профили в покое. Для локальных нагрузочных испытаний останови лишние тестовые клиенты.

## Петербург и лес

Геометрия берётся из двух локальных сокращённых выгрузок под `tooling/fixtures/jimny-forest`. Описание источников, границ и авторства находится в [CITY-DATA.md](CITY-DATA.md), происхождение визуальных деталей в [CITY-SOURCES.md](CITY-SOURCES.md). Скрипты не обращаются к картографическим сервисам.

```sh
python3 -B tooling/v2/garden.py
node tooling/v2/build-district.mjs
python3 -B tooling/v2/north.py
node tooling/v2/build-worker.mjs
node tooling/v2/test-drives.mjs
node tooling/v2/route-map.mjs
node tooling/v2/assets.mjs
```

1. `garden.py` обновляет описание дорог и контуров в `outputs/city` и сведения об источниках. `build-district.mjs` выпускает основу, секции фасадов и таблицу регионов. При изменении старых дорог, спавна и посадок вокруг Бенуа пересобери основу. И клиент, и сервер используют одни и те же препятствия.
2. `north.py` готовит геометрию Карьера 1. После правок модулей грунта или импортов воркера заново собери воркер. Только файл, указанный в `dist/offroad/worker-path.js`, включается в выпуск.
3. `test-drives.mjs` едет командами по трём городским маршрутам и записывает траектории в `outputs/v2/runs/traffic-drives`. `route-map.mjs` строит схему с этими траекториями в `dist/route-map.html` и `outputs/v2/map.html`.
4. После любых изменений двоичных ресурсов выполняй `node tooling/v2/assets.mjs`. Перезапусти тестовый сервер после обновления общих модулей или хешей. Не смешивай сервер и клиент разных версий протокола.

## Автомобили и деревья

Для создания геометрии использован Python 3.13 с модулем bpy 5.3.1. Установи модуль в изолированное окружение этой копии, если хочешь изменить модели. При готовой установке bpy можно задать `PYTHONPATH`. Для проверки готовых GLB Blender не нужен.

```sh
python3.13 -m pip install --target outputs/after-rain/toolchain 'bpy==5.3.1'
sh tooling/coachwork/rebuild-4x4.sh
```

Сценарий пересобирает Pajero Mini и Jimny, опорные точки, материалы, UV, нормали, затенение, KTX2 и все четыре уровня геометрии. Для всех семи машин с GLB используй `sh tooling/coachwork/rebuild-4x4.sh --all`. Triumph строится в клиенте. Папка `tooling/fixtures/fleet-lod-v1` в комплекте разработки содержит ранние варианты для сравнения формы. В игровую сборку они не попадают.

```sh
mkdir -p outputs/scratch/Blender/config
HOME="$PWD/outputs/scratch" BLENDER_USER_RESOURCES="$PWD/outputs/scratch/Blender" PYTHONPATH="$PWD/outputs/after-rain/toolchain" python3.13 -B tooling/v2/maple.py
node tooling/v2/maple.mjs
node tooling/v2/inspect.mjs rebuilt
node tooling/v2/shell-check.mjs shell-rebuilt
node tooling/v2/assets.mjs
```

В сценарии сборки `distance.mjs` получает исходный меш Blender и создаёт дальние уровни. После него `precision.mjs --apply` один раз сжимает L0, проверяет координаты, площадь, нормали, UV, текстуры, материалы, ступицы и суппорты. Для сравнения с равномерным округлением можно перед этим шагом запустить `node tooling/coachwork/precision.mjs --uniform-test`. Тестовый вариант не меняет игровые модели. Повторный запуск сжатия поверх уже готового L0 блокируется. Чтобы пересобрать LOD, начни с `rebuild-4x4.sh`. После сборки с `--all` в `outputs/precision` останутся обе версии всех семи машин с результатами проверок.

Клён разбит на несущий силуэт и мелкие листья на тех же ветках. Изменяя размеры дерева, заново проверь охватывающую сферу в `dist/street-detail.js`. Для проверки видимости в `tooling/fixtures/maple-r2` сохранена ранняя версия. В странице подменяется только часть про деревья. Для сравнения дальнего плана в `tooling/fixtures/maple-1` сохранены предыдущий клён и его шейдер. Границу перехода проверяет `tooling/test-tree-lod.mjs`.

### Jimny JB74 и Pajero Mini H58A

У Jimny профили кузова и арок задаются в `studio.py`. Модуль `sierra.py` строит облицовку, оптику, обвес, заднюю дверь, колёса и раскладывает детали по коллекциям. Оси GLB направлены влево (+X), вверх (+Y) и вперёд (+Z). В Blender высота отсчитывается по Z. Шины касаются нулевой плоскости. Центры осей расположены на +1,095 и −1,155 м. Радиус колеса 0,345 м, ширина шины 0,195 м. Передняя колея 1,395 м, задняя 1,405 м. Высота кузова 1,720 м, со сложенной антенной 1,730 м. Длина по бамперам 3,480 м, с запаской 3,625 м. Просвет под мостами 0,210 м. В игре трос крепится в точках (0, 0.429, 1.740) и (0, 0.400, −1.740).

У H58A профиль задают ряды общей оболочки в `studio.py`. Модуль `mini.py` строит облицовку White Pearl Select, светотехнику, зеркала, бамперы, диски и кожух запаски. Вариант взят из [каталога за май 2009 года](https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-PAJERO_MINI/200905/10055190/). Для проверки формы использованы [серия снимков одного автомобиля](https://sbimotor.com/en/cars/MITSUBISHI/PAJERO%20MINI/356492138) и [второй экземпляр](https://www.carsensor.net/usedcar/detail/AU7610871094/index.html). [Описание специальной версии](https://car.watch.impress.co.jp/docs/news/167857.html) уточняет цвет бамперов и кожуха.

Колёсная база 2,280 м, оси +1,145 и −1,135 м, обе колеи 1,270 м. Размер шины 175/80 R15 даёт диаметр 0,661 м. Высота 1,635 м, ширина по аркам 1,475 м, просвет под задним редуктором 0,195 м. Для модельного габарита между наружными плоскостями номеров приняты каталожные 3,395 м. Выступ кожуха 109 мм оценён по фото, общая длина модели 3,504 м. В плане крыша реконструирована. Крепления троса, коллизии и подвеска хранятся отдельно от визуального кузова.

Контрольная сборка из корня проекта после установки зависимостей и настройки окружения Blender

```sh
python3.13 -B tooling/coachwork/pajero.py
python3.13 -B tooling/coachwork/sierra_dimensions.py outputs/coachwork/pajero-h58a.blend
python3.13 -B tooling/coachwork/clearance.py pajero-h58a
python3.13 -B tooling/coachwork/finish_v2.py pajero-h58a
node tooling/coachwork/pack.mjs pajero-h58a
node tooling/coachwork/distance.mjs pajero-h58a
node tooling/coachwork/precision.mjs --apply pajero-h58a
node tooling/v2/paint.mjs --pajero
node tooling/v2/jimny-check.mjs
node tooling/v2/assets.mjs
python3.13 -B tooling/coachwork/showroom.py --pajero
python3.13 -B tooling/coachwork/sierra_views.py outputs/coachwork/pajero-h58a-studio.blend outputs/coachwork/H58A/After final --save
python3.13 -B tooling/coachwork/sierra_surface.py outputs/coachwork/H58A/Pajero-Mini-H58A.blend outputs/coachwork/H58A/Surface --large
python3.13 -B tooling/coachwork/sierra_export.py pajero-h58a
node tooling/coachwork/sierra_export.mjs pajero-h58a
```

Для черновика задай переменную окружения `COACH_PASS=2` только на этапе запуска `pajero.py`. Получится `outputs/coachwork/pajero-h58a-p2.glb`. Перед финальной сборкой верни `COACH_PASS=3`. Для проверки движения в режиме практики запусти `node tooling/v2/ridge-video.mjs outputs/coachwork/mini-road side 286 pajero --dusk`, затем `python3.13 -B tooling/coachwork/clearance.py pajero-h58a outputs/coachwork/mini-road/poses.json`.

У обеих машин наружные панели получают нормали от общей поверхности кузова. На стыке задней арки и стойки используется единая сетка. Для AO скрипт `finish_v2.py` запекает видимость в Cycles после сохранения GLB и сцены. Радиус составляет 73 мм, из расчёта исключены колёса, суппорты и подвижная подвеска. Карта 2048 × 2048 фильтруется до 1024 × 1024 и сохраняется в `outputs/coachwork/<модель>.ao`. Эти файлы нужны при запуске `node tooling/v2/paint.mjs`. Финальные PNG и KTX2 используют каналы R для AO, G для шероховатости, B для металличности и A для маски грязи.

После упаковки материалов запусти `node tooling/v2/jimny-check.mjs`. Скрипт проверяет затенение у арки и лючка, UV шин и оптики, размеры, ступицы и суппорты на сжатых моделях. Для визуальной проверки дождись окончания смены LOD и сравни крупный план правого заднего крыла при дневном и вечернем освещении. Проверь основной путь KTX2 и запасной режим с параметром `textures=plain`.

У двух внедорожников общие `optic-normal`, `sidewall-normal` и `tyre-roughness`. При изменении рельефа или разметки UV сверь `tooling/v2/microfinish.mjs`, `finish_v2.py` и `distance.mjs`. Полная пересборка вызывает `paint.mjs` без флагов и выпускает все карты. Флаги `--jimny` и `--pajero` пересобирают только индивидуальную ORM. Для обновления только трёх общих карт используй `node tooling/v2/paint.mjs --detail`, затем `node tooling/v2/assets.mjs`. Перед новым рендером обнови встроенные карты командой `python3.13 -B tooling/coachwork/showroom.py`.

Для проверки использованы [размерный лист Suzuki с четырьмя проекциями](https://www.suzuki.co.jp/car/jimny_sierra/detail/pdf/detail.pdf) и [фото японской трёхдверки JC, регистрация в апреле 2019 года](https://sbimotor.com/en/cars/SUZUKI/JIMNY%20SIERRA/79159898). В японской спецификации указана длина 3,550 м. Для игры отдельно измеряются крайние точки бамперов и внешняя боковина запаски. Визуальный масштаб и физические границы игры следует проверять раздельно.

Для проверки пропорций скрипт измеряет стекло в центре проёма по вертикали. Знаменатель — высота от верхнего края накладки порога до крыши. В ракурсе ¾ используется объектив 80 мм на высоте 1,10 м. Профиль, вид спереди и вид сзади остаются ортографическими. Флаг `--previous-camera` позволяет отдельно снять ту же сцену с высоты 2,94 м на объектив 65 мм. Для такого кадра выбери отдельную папку вывода и опусти флаг `--save`.

После сборки карт и студии запускай эти команды из корня проекта в окружении с bpy. Первая проверяет размеры по вершинам панелей и колёс. Вторая делает пять кадров с неизменными камерами и сохраняет сцену со встроенным HDR-освещением. Для сравнения версий передай входную студию предыдущей версии и другую папку вывода без флага `--save`. Быстрый просмотр включается аргументом `preview` вместо `final`.

```sh
python3.13 -B tooling/coachwork/sierra_dimensions.py --json outputs/coachwork/dimensions.json
python3.13 -B tooling/coachwork/sierra_views.py outputs/coachwork/jimny-jb74-studio.blend outputs/coachwork/after final --save
python3.13 -B tooling/coachwork/sierra_surface.py outputs/coachwork/jimny-jb74-studio.blend outputs/coachwork/surface --large
python3.13 -B tooling/coachwork/sierra_export.py
node tooling/coachwork/sierra_export.mjs
```

Две последние команды сохраняют автономный файл `outputs/coachwork/jimny-jb74-portable.glb` с картами материалов и раздельными узлами. В игре используются отдельные оптимизированные ресурсы для четырёх уровней детализации.

У обеих машин своя управляющая сетка в `tooling/coachwork/studio.py`. Параметры находятся в `config`, скрипты `jimny.py` и `pajero.py` выбирают модель. После сборки в `outputs/coachwork` лежат три варианта каждой сцены. Исходная геометрия сохраняется в `<модель>.blend`, результат с UV для окраски в `<модель>-v2.blend`. Управляющая сетка с Catmull–Clark находится в отключённой коллекции `Design guides · excluded`. Оставь её выключенной при экспорте. Модификаторы панелей применяются при построении, поэтому для изменения формы с повторной посадкой панелей нужно заново запустить скрипт. Карты ORM и нормалей подключает клиент из `dist/assets/surface`.

Файл `<модель>-studio.blend` содержит встроенные карты, камеру, свет и пол. Для рендера в Cycles нажми F12. Чтобы получить два PNG из командной строки после сборки карт, запусти `python3.13 -B tooling/coachwork/showroom.py --render` в том же окружении. Для быстрого предпросмотра подойдёт `--preview`.

Переменная `COACH_PASS` принимает 1 для силуэта, 2 для панелей и 3 для деталей. По умолчанию выбран третий проход. Для чернового просмотра задай её при запуске одного из двух Python-скриптов, затем передай тот же номер вторым аргументом `coach-review.mjs`. Для полной пересборки удали переменную из окружения. Проверка `clearance.py` сопоставляет шины с неподвижными деталями в 96 положениях Jimny и 120 положениях Pajero Mini с учётом предельного поворота внутреннего колеса. Проверка `jimny-check.mjs` читает готовые GLB обеих машин на всех четырёх уровнях.

После запуска сервера разработки в режиме тренировки можно получить снимки и телеметрию. Укажи порт в `GAME_PORT`, если он отличается от 4361. Студия доступна в этой копии по `/__review.html?model=jimny&studio=1`. Для двух других машин подставь `pajero` или `swift`.

```sh
node tooling/v2/jimny-check.mjs
node tooling/v2/coach-review.mjs outputs/coachwork/review
node tooling/v2/coach-roads.mjs outputs/coachwork/roads
node tooling/v2/ridge-video.mjs outputs/coachwork/jimny-road side 420 jimny
node tooling/v2/ridge-video.mjs outputs/coachwork/jimny-dusk side 330 jimny --dusk
node tooling/v2/ridge-video.mjs outputs/coachwork/jimny-wheel low 270 jimny
node tooling/v2/ridge-video.mjs outputs/coachwork/jimny-rear rear 300 jimny
node tooling/v2/ridge-video.mjs outputs/coachwork/pajero-road side 420 pajero
python3.13 -B tooling/coachwork/clearance.py jimny-jb74 outputs/coachwork/jimny-road/poses.json
python3.13 -B tooling/coachwork/clearance.py pajero-h58a outputs/coachwork/pajero-road/poses.json
```

Для двух команд Python используй окружение с bpy. С файлом `poses.json` проверка воспроизводит смещение и наклон кузова, поворот, развал и вращение каждой шины относительно него. Для каждого кадра проверяется пересечение протектора и боковины с неподвижной геометрией кузова, включая подкрылки и сиденья.

Команда `node tooling/v2/thumbs.mjs --offroad` заменяет превью внедорожников в гараже. После обновления обложек запусти `node tooling/v2/assets.mjs`.

### Парная проверка 4x4

Начни до правок. Понадобятся [среда разработчика](#среда-разработчика), локальный [сервер практики](#лаборатория) и подготовленная студия исходной версии. В отдельной рабочей копии без студии сначала выполни `rebuild-4x4.sh` на исходном коде. Для проверки только света достаточно готовой игры и лаборатории. Команды ниже выполняются в оболочке sh. В Windows с настроенным bpy замени `python3.13` на `python`.

1. Выбери новый каталог в `outputs/coachwork/`. Сохрани снимки, пока сервер отдаёт исходные GLB. Для другого автомобиля подставь `pajero-h58a-studio.blend`.

```sh
export PYTHONPATH="$PWD/outputs/after-rain/toolchain"
python3.13 -B tooling/coachwork/sierra_views.py outputs/coachwork/jimny-jb74-studio.blend outputs/coachwork/check-01/before/cycles final --compare --save
node tooling/v2/coach-light.mjs outputs/coachwork/check-01/before/engine
```

2. После правок пересобери модели и карты, обнови версии ресурсов, перезапусти сервер. Сними новую версию с теми же настройками и собери отчёт.

```sh
python3.13 -B tooling/coachwork/sierra_views.py outputs/coachwork/jimny-jb74-studio.blend outputs/coachwork/check-01/after/cycles final --compare --save
node tooling/v2/coach-light.mjs outputs/coachwork/check-01/after/engine
node tooling/v2/coach-compare.mjs outputs/coachwork/check-01
```

3. Открой `compare.html` в выбранном каталоге. В `compare.json` лежат пары файлов, контрольные суммы и измерения. Скрипт подхватывает доступные серии. Для каждой нужны обе версии. Он проверяет размеры изображений, параметры студии, камеры, L0 и ошибки браузера. Ошибка проверки останавливает создание отчёта. Осмотри кадры и опиши оставшиеся расхождения по [методике](MODELING.md).

**Студия.** Флаг `--compare` расширяет обычную серию с 5 до 12 видов. Добавляются задние ¾ на 80 мм, передние и задние ¾ на 45 мм с высоты 0,85 м и четыре крупных плана. Флаг `--save` сохраняет сцену рядом с папкой `cycles`. Для черновой пары замени `final` на `preview` в обеих командах. Для следующей итерации выбери новый каталог. Парная съёмка защищает готовые серии от случайной перезаписи.

**Свет.** В Шапках `coach-light.mjs` снимает обе машины по очереди. Для одной передай вторым аргументом `jimny` или `pajero`. В каждом наборе шесть видов одного кадра — материал, только AO, без AO, без динамических теней, нормали геометрии и без окружения. Серый на карте AO обозначает отсутствие запечённой карты. В отчёте `delta` показывает среднее абсолютное изменение канала RGB на заднем боковом стекле при отключении IBL, в диапазоне 0–255. Координаты `roi` относятся к этой камере 1680 × 1000. При изменении камеры заново проверь область на обеих машинах.

**Силуэт по фото.** Сначала разметь внешний контур и спроецируй модель в камеру каждого снимка. Сохрани чёрно-белые PNG одинакового размера с белой машиной на чёрном фоне. Общий эталон лежит в `ref/1-mask.png`, проекции — в `before/match/1-model.png` и `after/match/1-model.png`. Замени 1 на идентификатор каждого фото. В обеих папках `match` положи `iou.json` с параметрами проекции. В примере для одного снимка указаны углы, расстояние, фокусное расстояние в пикселях и координаты главной точки. Поле `lens` содержит эквивалентное фокусное расстояние в миллиметрах.

```json
{"1":{"camera":[0.47,0.07,0.01,6.76,1494.66,450.55,204.71],"lens":67.26,"holdout":false}}
```

Задай `holdout: true` для отложенных видов. Скрипт сверяет идентификаторы, камеры, фокус и назначение кадров, пересчитывает IoU по маскам и показывает средние по двум группам и всей серии. В `compare-diff/` бирюзовым отмечен контур только фотографии, оранжевым — только модели. Калибровка и разметка выполняются до запуска скрипта.

**Проверка поставки без архивов.** Новые пары PNG/KTX2 внеси в `tooling/package-game.py`, генераторы и тесты — в `tooling/package-sources.py`. Обнови `dist/asset-path.js`. Обе команды с `--check` проверяют входные файлы и актуальность версий ресурсов без записи ZIP и TGZ.

```sh
node tooling/v2/assets.mjs
node tooling/v2/jimny-check.mjs
node --test tooling/test-coach-compare.mjs
python3.13 -B tooling/package-game.py --check
python3.13 -B tooling/package-sources.py --check
```

При работающем сервере выполни `node tooling/v2/texture-check.mjs` для KTX2, PNG и имитации отказа декодера. Команда `node tooling/v2/levels.mjs` проверяет переходы между L0–L3 и синхронизацию колёс.

## Лаборатория

```sh
PLAYWRIGHT_BROWSERS_PATH="$PWD/outputs/v2/browsers" tooling/v2/node_modules/.bin/playwright install chromium
PORT=4361 node server/main.ts --practice
```

Следующие команды выполняются во втором терминале из того же каталога. Chromium использует отдельный профиль. Тесты с двумя видимыми окнами оставь на экране. Закрытое или скрытое окно приостанавливает поездку и снимает трос. Для каждого нового опыта используй отдельное имя каталога. Время проезда в полном сценарии измеряется десятками минут.

```sh
node tooling/v2/ride-check.mjs ride B ford brick benois
node tooling/v2/ride-layout.mjs ride-layout B
node tooling/v2/guide-view.mjs guide B 1280 390 844 360 1440
FULL=1 node tooling/v2/guide-play.mjs collection B 1280
node tooling/v2/input-city.mjs controls B
node tooling/v2/tree-drive.mjs trees B clean
TREE_ROUTE=shapki node tooling/v2/tree-drive.mjs trees-coast B clean
node tooling/v2/tree-drive.mjs trees B audit
node tooling/v2/tree-drive.mjs trees B late
node tooling/v2/tree-drive.mjs trees B stall
node tooling/v2/tree-drive.mjs trees B fallback
for scenario in audit stall late fallback
do
  PER_FRAME=1 node tooling/v2/tree-drive.mjs trees-every-frame B "$scenario"
  TREE_ROUTE=shapki PER_FRAME=1 node tooling/v2/tree-drive.mjs trees-coast B "$scenario"
done
node tooling/v2/maple-review.mjs maples 12
node tooling/v2/weight-check.mjs weight-verified
node tooling/v2/soil.mjs soil
node tooling/v2/levels.mjs levels B
node tooling/v2/texture-check.mjs textures
node tooling/v2/stream-check.mjs stream
node tooling/v2/club-drive.mjs club all
node tooling/v2/convoy.mjs convoy
node tooling/v2/coop.mjs pair B windows
node tooling/v2/paired-touch.mjs touch
node tooling/v2/paired-touch.mjs touch-small compact
node tooling/network/bench-expedition.mjs
```

С `PER_FRAME=1` стенд читает фактические параметры шейдера при каждой отрисовке, проверяет близкие стволы и кроны, учитывает как появление, так и удаление. Диагностика сама занимает время. Для замера скорости используй отдельный режим `clean`.

`bridge.mjs` добавляет наблюдение при перехвате ответов в изолированном тестовом браузере. Вход с кэшем измеряется отдельно без этого перехвата. Для сравнения версий запусти из независимой распакованной копии `before.zip` второй сервер на 4360 с `--practice`. Не запускай другие трёхмерные тесты одновременно с замерами. Оставь исходные `inputs.json` неизменными для повторного сравнения.

```sh
node tooling/v2/quick.mjs quick AB
node tooling/v2/bench.mjs reference AA 21
node tooling/v2/bench.mjs drive ABABAB 21
REPLAY=reference node tooling/v2/bench.mjs camera BABABA 21
PROFILE=1 REPLAY=reference node tooling/v2/bench.mjs gpu ABABAB 21
PROFILE=1 node tooling/v2/bench.mjs gpu-auto BABABA 21
PROFILE=1 node tooling/v2/bench.mjs verify-gpu-auto ABABAB 21 feodo benois ridge ford peat
PROFILE=1 REPLAY=reference node tooling/v2/bench.mjs verify-gpu BABABA 21 feodo benois ridge ford peat
CPU=1 REPLAY=reference node tooling/v2/bench.mjs cpu AB 21 peat ford benois
node tooling/v2/layers.mjs layers reference
node tooling/v2/entry.mjs entry BABABA peat benois
node tooling/v2/entry-profile.mjs entry-profile ABABAB peat benois
SEATS=fast,wait node tooling/v2/seat.mjs seat-A A 3 native
node tooling/v2/seat.mjs seat-B B 3 native
PROBE=1 TRACE=1 node tooling/v2/seat.mjs seat-profile B 2 live
TIMELINE=full SEATS=lesson node tooling/v2/seat.mjs seat-events B 1 native
node tooling/v2/travel.mjs travel BA
node tooling/v2/wire.mjs wire ABABAB
node tooling/v2/review.mjs views AB
node tooling/v2/portraits.mjs paint ABP
node tooling/v2/horizon.mjs horizon live
node tooling/v2/visitor-review.mjs visitors live
PAIR_ARCHIVE=1 node tooling/v2/pair-bench.mjs pair-bench ABABAB
node tooling/v2/street-run.mjs long B garden clean 3
```

В парном тесте с `PAIR_ARCHIVE=1` запусти распакованную 2.0 на 4363. Без флага B использует 4361. Окна с тестовыми профилями и сервер на отдельном порту позволяют оставить личную тренировку на 4361.

В `seat.mjs` вариант `native` оставляет ответы игры, кэш и WebGL без изменений. Проверяются ранняя посадка по E, посадка после паузы и кнопка «На старт» в первой поездке. Вариант `live` с PROBE и TRACE применяется отдельно для диагностики рендера. Чтобы увидеть разницу от подготовки программ для отражения, при наличии копии прежнего rain.js укажи её путь в `RAIN_REFERENCE` и запусти `node tooling/v2/garage-review.mjs wet-frames`. Сверяются семь пар PNG, в том числе за рулём. Для сравнения статичных объектов аналогично можно указать `CAMPUS_REFERENCE` с адресом предыдущего `benois-campus.js`. Задавай только один из двух путей за запуск. Перед объединением форм `batchCampus` проверяет типы атрибутов. Для цветных и нестандартных материалов остаётся исходная процедура. Тест `tooling/test-batches.mjs` сверяет развёрнутые треугольники и переход на 32-битные индексы.

Сырые данные попадут в `outputs/v2/runs`. Для короткого теста `quick.mjs` удерживается W. На броде выполняется короткое подруливание D к отмели. `layers.mjs` воспроизводит камеру из `reference` и измеряет одну перемену за раз. Серия включает 30 заездов, отрисовка изменяется только внутри тестового браузера. Захват кадров, диагностический прогон и чистые интервалы кадров разделены. Чтобы проверить полноэкранный вариант, перед командой bench.mjs задай `BENCH_SCREEN=1728x1117`. Порядок задаётся буквами версий. Новый прогон сохраняй под новым именем, поскольку повторный запуск bench.mjs продолжает незавершённую серию. Режим REPLAY подставляет только траекторию камеры. Физика автомобиля продолжает получать исходный ввод. Вычисляемые времена, скриншоты, положение сетевых машин и сжатые файлы Blender могут отличаться между запусками.

После полной пересборки парка `node tooling/v2/accuracy.mjs accuracy live` сравнит в браузере модели до и после сжатия в пяти ракурсах. Снимки проверяют материал и сборку автомобиля, включая колёса. В `horizon.mjs` предыдущий и новый клён снимаются в одинаковых условиях, затем в четырёх видах повторяется отрисовка со всеми треугольниками и тенями. Для запуска нужен завершённый прогон `reference` из блока выше.

Для записи видео убери другие клиенты с порта 4361. Запись берётся из canvas, без интерфейса и звука. Используй браузер с MediaRecorder, поддерживающим H.264 или VP9.

```sh
SAVE_ROUTE=1 node tooling/v2/tree-drive.mjs verify
node tooling/v2/reel.mjs reels B north peat metal
ROADSIDE=1 node tooling/v2/river-pair.mjs river-film
node tooling/v2/replay-clips.mjs replayed reels river-film
```

Сценарий `river-pair.mjs` создаёт свою тестовую комнату в памяти. Два водителя едут у Невы. Лабораторная камера на обочине следит за сетевой копией белого Mini. В записи проверяется последовательность переходов L3 → L2 → L1 → L0 и обратное удаление. Обычный проезд со штатными камерами и контрольными кадрами — `node tooling/v2/river-pair.mjs river`.

Сценарий `replay-clips.mjs` сверяет SHA-256 четырёх видео и проигрывает их в другом экземпляре браузера с нормальной скоростью. Предыдущую запись можно проверить отдельно. Например, `node tooling/v2/replay-clips.mjs replayed reels river-film north`. В папке `outputs/v2/runs/replayed` сохраняются счётчики декодирования, время показанных кадров и снимки выбранных моментов. Эти показатели относятся к воспроизведению записи. В замерах времени кадра игры они не используются.

Для обновления обложек запусти `node tooling/v2/route-covers.mjs`, затем `node tooling/v2/assets.mjs`. Нужен изолированный тренировочный сервер на 4361 без посторонних игроков. Снимки для двух совместных вариантов делаются с двумя настоящими сетевыми машинами. Их композиция немного меняется от запуска к запуску.

## Выпуск

Чтобы проверить входные файлы без упаковки, передай `--check` каждой из первых двух команд. Для полного выпуска выполни все четыре команды как указано ниже.

```sh
python3 -B tooling/package-game.py
python3 -B tooling/package-sources.py
python3 -B tooling/v2/verify-kit.py game unpacked
python3 -B tooling/v2/verify-kit.py sources unpacked-sources
```

В `outputs/v2` появятся `avtochatik-v2.zip`, `sources-v2.tgz` и файлы с SHA-256. Упаковщики работают по списку и перечитывают каждый записанный файл. Для проверочной распаковки укажи свободные имена каталогов рядом с архивами. При повторном запуске выбери другие имена. Запуск и проверка распакованной игры выполняются из новой папки, без установки пакетов. Игровая сборка использует готовые миниатюры, их повторное фотографирование для упаковки не требуется.

Проверь распакованную игру отдельным процессом. Из каталога исходников можно открыть новое окно терминала и выполнить в нём

```sh
cd outputs/v2/unpacked/avtochatik-v2
PORT=4363 node server/main.ts --practice
```

В терминале с исходниками последовательно выполни команды ниже. `kit-check.mjs` сверяет содержимое каждого ресурса и управляет интерфейсом без модификации кода в браузере. В остальных сценариях работает лабораторное наблюдение. `extra-goal.mjs` возвращает машину на трассу кнопкой после старта в Бенуа и намеренно задерживает спринт, затем запускает оба дополнительных задания с финиша по кнопке «Ещё цель». Проверяет пять размеров сенсорного экрана в Chromium. Сценарий `pathways.mjs` без подмены ответов проверяет выбор первой пятёрки с клавиатуры, вход по ссылкам всех 22 поездок, три режима привода обеих машин на старте «Грязь», приглашение в колонну и роли Mini и Jimny в спасении. Для `collection-release` понадобится около 50 минут. Убери остальные клиенты с порта 4363 перед каждым сценарием.

```sh
node tooling/v2/kit-check.mjs packaged
node tooling/v2/coop.mjs packaged-coop C windows
node tooling/v2/returning.mjs returning C
node tooling/v2/extra-goal.mjs more-goals C
node tooling/v2/route-fit.mjs route-fit C
node tooling/v2/pathways.mjs pathways C
node tooling/v2/pocket.mjs pocket C
FULL=1 node tooling/v2/guide-play.mjs collection-release C 1280
```

Тест задержки использует отдельный локальный прокси на 4362 и уже запущенную тренировку на 4361. Нагрузочные сценарии поднимают собственные комнаты. В `crossing-room.mjs` девять ботов ездят по городу, десять по Шапкам. Двадцатый клиент в Chromium десять раз меняет локацию и затем выходит в гараж. Сценарий проверяет состав каждой комнаты, закрытие соединений, число пользователей и отсутствие перезагрузок страницы.

Ещё одна временная комната используется в `storm.mjs`. Один водитель застревает в яме, второй меняет погоду через G. Проверяются синхронность влажности и загрязнения кузова, отмена попытки при смене погоды, пауза до новой смены и смывание грязи в броде. В торфе подаются клавиши, на броде — руль и педали. Для межклиентского сравнения берутся только снимки с одинаковым номером шага.

```sh
node tooling/v2/latency.mjs delay-city B city
node tooling/v2/latency.mjs delay-wood B forest
node tooling/network/bench-expedition.mjs --reference
node tooling/network/bench-expedition.mjs
node tooling/network/bench-expedition.mjs --timber
node tooling/v2/traffic-lab.mjs traffic
node tooling/v2/crossing-room.mjs crossing-room
node tooling/v2/storm.mjs storm
```

## Автомобили

[Методика построения и проверки 3D-моделей](MODELING.md)
