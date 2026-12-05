# Рендер анимаций упражнений

Сценарий создаёт WebM-ролики для исходного каталога из 300 упражнений (768 × 432, 24 кадра/с) и PNG-постеры. Персонаж, свет и рендер заданы в [scene.mjs](scene.mjs); движения и инвентарь — в [upper.mjs](upper.mjs), [arms-core.mjs](arms-core.mjs), [lower.mjs](lower.mjs), [cardio.mjs](cardio.mjs). В приложение попадают только готовые видео и постеры: [assets/exercise-animations](../../apps/web/assets/exercise-animations). Браузер пользователя не загружает 3D-движок, модель или файлы сторонних сайтов.

## Исходные материалы

- Базовая анатомическая модель с 53 костями: [Innerscene / MakeHuman / MPFB, CC0](https://www.innerscene.com/tools/library/3d-parts/human-base-mesh-with-editable-53-bone-rig-8e7c8ab1). Модель без готовой анимации. SHA-256 файла `human.glb`: `f3cd655e44af0a79786b1b4349c4acf1ae342fe6bd0d5fc714e68470dea1b429`.
- Three.js 0.180.0 (MIT) используется локально для рендера.
- webm-muxer 5.1.4 (MIT; закреплённая версия для воспроизведения рендера) записывает контейнер WebM с корректными временными метками. Кодирование выполняет WebCodecs в Chromium.
- meshoptimizer 0.24.0 (MIT) уменьшает сложность сетки только при офлайн-рендере.
- Базовый персонаж, лицензированный CC0, имеет собственную расцветку FitQuest. Кинематика и геометрия инвентаря созданы для этих роликов. Кадры SmartWorkout не используются.

Проверка техники редакторская, по ключевым позам. Анимации не заменяют инструкцию и независимую тренерскую экспертизу.

## Повторный рендер

Требуются Node.js, npm, curl, tar и Chromium из установленного Playwright проекта. Для проверки декодированных кадров нужен FFmpeg с поддержкой VP9 и PNG; подходит бинарный файл из Playwright. Используйте отдельный временный каталог. Команды не устанавливают системные пакеты и не меняют зависимости приложения.

Из корня репозитория:

```bash
(
  set -euo pipefail
  work=$(mktemp -d)
  output=$(mktemp -d)
  (
    cd "$work"
    curl -fL --max-time 60 -o human.glb \
      'https://www.innerscene.com/api/library/human-base-mesh-with-editable-53-bone-rig-8e7c8ab1/download'
    npm pack --ignore-scripts three@0.180.0
    npm pack --ignore-scripts webm-muxer@5.1.4
    npm pack --ignore-scripts meshoptimizer@0.24.0
    sha256sum -c <<'HASHES'
f3cd655e44af0a79786b1b4349c4acf1ae342fe6bd0d5fc714e68470dea1b429  human.glb
ad66d724565ee29a2467277fa84daa5ed0211d6b8d446e9ef29f6bae0cd14144  three-0.180.0.tgz
36ece4765ce3e044fbf5b70fbf798b399892ff21f6b001348302f1c45e1b3183  webm-muxer-5.1.4.tgz
27232044b498d45182ee1810b661d1c1d74fff5eb376f9a82febb80482ca3269  meshoptimizer-0.24.0.tgz
HASHES
    tar -xzf three-0.180.0.tgz
    mkdir webm-muxer
    tar -xzf webm-muxer-5.1.4.tgz -C webm-muxer --strip-components=1
    mkdir meshoptimizer
    tar -xzf meshoptimizer-0.24.0.tgz -C meshoptimizer --strip-components=1
  )
  node scripts/exercise-animations/render.mjs "$work" "$output/preview" preview all --optimized
  node scripts/exercise-animations/render.mjs "$work" "$output" video 1-4,6-142,144-281,283-300 --optimized --resume
  node scripts/exercise-animations/render.mjs "$work" "$output" video 5,143,282 --resume
  node scripts/exercise-animations/validate.mjs "$output"
  node scripts/exercise-animations/probe-all.mjs "$output"
  # Укажите путь к установленному FFmpeg с декодером VP9 (например, из Playwright).
  node scripts/exercise-animations/verify-frames.mjs "$output" "${FFMPEG_EXECUTABLE:-ffmpeg}" all "$output/decoded-frames"
  node scripts/exercise-animations/review.mjs "$output/decoded-frames" "$output/review"
  printf "Результаты: %s\n" "$output"
)
```

Режим `preview` сохраняет ключевые позы. Режим `video` рендерит кадры с фиксированными временными метками и кодирует без звука. Рендер выполняется через loopback в headless Chromium с включённым sandbox. Полученные файлы скопируйте в `apps/web/assets/exercise-animations` только после проверки поз, размера, длительности и воспроизведения на странице.

По умолчанию используются все 300 номеров из неизменной миграции каталога. Вместо `all` можно передать номера и диапазоны, например `1-4,6-12`. Флаг `--resume` пропускает уже созданные пары. Используйте его только для возобновления прогона с теми же исходниками и параметрами; после изменения движения перерендерите затронутые номера без этого флага. Три согласованных пилотных ролика сохраняют прежние имена; остальные названы по UUID упражнения. Для точного воспроизведения пилотных роликов используйте выборку `5,143,282` без `--optimized`.

`make check-exercise-animations` сверяет все пары с каталогом, проверяет заголовки и разрешение постеров, отсутствие одинаковых файлов видео. `probe-all.mjs` дополнительно проверяет загрузку постеров и видео и перемотку в Chromium. Дополнительный `verify-frames.mjs` с установленным FFmpeg декодирует ролики до конца, проверяет размер, частоту 24 кадра/с, отсутствие звуковой дорожки и различие кадров динамических упражнений. Пятый аргумент позволяет сохранить кадры для редакторской проверки; `review.mjs` собирает контактные листы с пятью позами.

## Миниатюры упражнений

Режим `thumbnail` создаёт отдельные прозрачные PNG размером 128 × 128 для отображения в интерфейсе при 44 × 44 CSS px. Он использует те же движения и оборудование, но подбирает характерный кадр по [таблице фаз](thumbnail-poses.mjs), повышает различимость одежды и снарядов и кадрирует видимую фигуру с полями. Все файлы, включая три пилотных упражнения, названы по UUID.

Подготовьте `work` с проверенными исходными материалами как в инструкции выше. Из корня репозитория выполните:

```bash
output=$(mktemp -d)
node scripts/exercise-animations/render.mjs "$work" "$output" thumbnail all --optimized
node scripts/exercise-animations/validate-thumbnails.mjs "$output"
node scripts/exercise-animations/review-thumbnails.mjs "$output" "$output/review"
```

Просмотрите шесть контактных листов в `review`: они показывают каждое упражнение при 44 × 44 в обеих темах. Скопируйте только PNG из корня `output` в `apps/web/assets/exercise-thumbnails`. Не используйте каталог анимаций в качестве назначения: миниатюры не заменяют постеры 768 × 432.

`make check-exercise-thumbnails` входит в `make check` и проверяет соответствие файлов 300 UUID, размер, целостность PNG, прозрачную рамку, непустое изображение и уникальность декодированных пикселей. Скрипт визуальной проверки дополнительно декодирует все изображения в Chromium.
