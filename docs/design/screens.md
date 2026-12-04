# Детализированные адаптивные макеты FitQuest

Индекс связывает экраны MVP с маршрутами, действиями и состояниями API. Базовые размеры — 390 × 844 и 1440 × 900. Макеты используют тему Light и синтетические данные. [Маршруты и поведение экранов](pages.md) · [Design System](design-system.md)

[Индекс Figma](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927) · [Все состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-268) · [Проверки адаптивности](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-269)

В FQ-213 страница тренировки использует компоновку редактора. В таблице сохранены адреса и макеты MVP.

## Маршруты и операции

Поведение, доступ и переходы определены в [описании экранов](pages.md), контракты операций — в [OpenAPI](../../contracts/openapi/fitquest.yaml).

| Маршрут и экран | 390 × 844 | 1440 × 900 | Состояния Figma |
| --- | --- | --- | --- |
| `/` · Проверка сессии | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-764) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-777) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-2) |
| `/register` · Регистрация | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-789) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-808) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-56) |
| `/login` · Вход | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-827) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-845) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-269) |
| `/profile` · Профиль | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-863) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-898) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-566) |
| `/exercises?categoryId=UUID` · Упражнения | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-924) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-983) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-2251) · [Диалоги](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-13644) |
| `/workouts` · История | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1035) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1096) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-1737) |
| `/workouts/new` · Новая тренировка | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1149) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1196) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-3754) · [Диалоги](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-14299) |
| `/workouts/:workoutId` · Детали тренировки | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1235) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1272) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-9330) · [Диалоги](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-19059) |
| `/workouts/:workoutId/edit` · Редактирование | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-928) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-978) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-4509) · [Диалоги](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-18929) |
| `/calendar?month=YYYY-MM&day=YYYY-MM-DD` · Календарь | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-1020) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-1246) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-9549) |
| Неизвестный адрес · Страница не найдена | [Телефон](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1301) | [Широкий экран](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=21-1310) | [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-12556) |

## Состояния и переходы

Для каждой строки индекса используйте связанные фреймы состояний. Описание веток, восстановления после ошибки и переходов находится в [экранах MVP](pages.md). Правила сессии определены в [архитектуре авторизации](../architecture/auth.md#веб-клиент).

## Адаптивность

[Правила компоновки](design-system.md#адаптивность) · [Доступность](accessibility.md) · [Проверочные фреймы](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-269).

## Проверки и согласование

- Проверены 22 базовых фрейма, 160 фреймов состояний и 29 проверочных композиций. Сверены размеры, положение шапки и нижней навигации, ширина колонок, экземпляры компонентов, привязки Variables, стили Inter и 39 ссылок индекса на существующие узлы. Визуально просмотрены базовые фреймы, ключевые состояния и переходные ширины.
- Редактор и календарь проверены на 320, 359, 360, 768, 1023, 1024 и 1280 px. Показаны длинные названия, ошибка подхода, календарь на шесть недель и перенос дистанции. На 320 px ячейка календаря занимает 38 × 44 px, на 390 px — 45 × 44 px. [Редактор и календарь на 320 px](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-21094) · [1023 px](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-22218) · [1024 px](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-22499)
- Сверены 10 пар цветов из фактических Variables. У проверенных пар текста минимальное отношение 4,86:1. У контура поля 3,83:1, у индикатора фокуса на светлой поверхности 5,47:1. На проверочных фреймах показаны видимое поле над имитацией цифровой клавиатуры и перенос заголовка, подписей, ошибки и основного действия при увеличении текста формы регистрации до 200%. [Фокус, клавиатура и масштаб текста](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=26-3530)
- Сверены 11 позиций с картой страниц и все 15 пар методов и путей с OpenAPI. Из индекса доступны ветки регистрации и входа, создания упражнения в редакторе, записи смешанной тренировки, просмотра из истории и календаря, редактирования, удаления, смены пояса и истечения сессии. [Индекс экранов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927)

Владелец согласовал комплект для первой версии FitQuest 2 декабря 2026 года. В согласованном каталоге все доступные категории видны над списком упражнений. [Индекс экранов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927)

Проверка макетов не заменяет проверку экранной клавиатуры, скринридера и фокуса на работающем приложении. Итоговая приёмка MVP зафиксирована в [отчёте выпуска](../operations/release.md).

## Проверка экранов аккаунтов в коде

3 декабря 2026 года: регистрация, вход и профиль сверены с телефонными и широкими макетами из таблицы маршрутов. `make test-e2e-accounts` прошёл на реальном API и изолированной PostgreSQL с включённым Chromium sandbox; снимки профиля и регистрации получены на 390×844, 768×1024, 1280×800 и 1440×900, регистрация дополнительно проверена на 320×844. Длинный email переносится без горизонтального переполнения. Формы и состояния ошибок проверяются также Vitest. Временные скриншоты и логи не добавляются в Git.


## Проверка тренировок и истории в коде

3 декабря 2026 года: история, подробности и общий редактор сверены с согласованными мобильными и широкими макетами. `make test-e2e-workouts` подтвердил семь сценариев с реальным API и изолированной PostgreSQL, включая смешанную тренировку, перезагрузку, границы DST, курсорную догрузку, ошибки сохранения и удаления, смену сессии. Проверены девять ширин (320, 359, 360, 390, 768, 1023, 1024, 1280, 1440 px), клавиатурные переходы и увеличение текста до 200%. Нативные поля даты и времени могут визуально отличаться по формату в зависимости от локали браузера; часовой пояс вычислений всегда соответствует профилю. На дату этой проверки приёмка со скринридером ещё предстояла; итоговый результат — в [отчёте выпуска](../operations/release.md). Временные снимки и логи хранятся вне Git.

## Проверка календаря в коде

3 декабря 2026 года: календарь сверён с согласованными мобильным и широким макетами, состояниями ошибки и пустого месяца. `make test-e2e-calendar` прошёл два сценария с реальным API и отдельной PostgreSQL: запись и просмотр нескольких тренировок одного дня (в том числе с одинаковым местным временем при DST), возврат из деталей с фокусом, переходы назад и вперёд по месяцам и дням, обновление после редактирования, удаления и смены пояса, ошибка чтения с повтором, границы месяца и изоляция аккаунтов. Проверены девять ширин 320, 359, 360, 390, 768, 1023, 1024, 1280 и 1440 px, отсутствие горизонтального переполнения, клавиатурный выбор и увеличение текста до 200% на 320, 390 и 1440 px. На выбранном дне контур фокуса отделён от акцентной заливки светлым зазором. Снимки хранятся во временном каталоге вне Git. На дату этой проверки приёмка со скринридером ещё предстояла; итоговый результат — в [отчёте выпуска](../operations/release.md).

### Создание тренировки из календаря FQ-208

В исходных макетах календаря для [телефона](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-1020) и [широкого экрана](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=20-1246) действия создания нет. Отдельный макет FQ-208 отсутствует. По согласованному плану под заголовком выбранного дня добавлена основная кнопка Design System без изменения токенов и сетки календаря. Она доступна и для пустого дня. [Сценарий](pages.md#календарь--calendar) проверен в Chromium на 390 × 844 и 1440 × 900; снимки пустого и заполненного дня просмотрены. Горизонтального переполнения нет.

## Компактный редактор FQ-201

В первой версии компактного редактора упражнения открывались по нажатию на название. Эти макеты использовались для приёмки FQ-201. [Обзор 390 × 844](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=142-349) · [Обзор 1440 × 900](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=142-558)

## Компактный редактор FQ-209

Карточка упражнения показывает подходы сразу под названием. На макете телефона пятый силовой подход переходит во второй ряд, на широком экране все пять стоят рядом. Макет FQ-209 показывает прошлые результаты под подходами. В FQ-213 эти данные перенесены в отдельное окно, доступное из меню упражнения. Порядок ввода и сохранения описан в [сценарии редактора](pages.md#добавление-подхода). [Макет 390 × 844](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=152-377) · [Макет 1440 × 900](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=152-486)

## Пустая тренировка FQ-214

Отдельный макет пустой сохранённой тренировки в индексе отсутствует. Используются существующие сводка, состояние пустого списка и кнопка добавления из редактора. Макет компактного редактора на 390 × 844 доступен через Figma MCP; изменений в макеты и токены не внесено.

4 декабря 2026 года в Chromium проверены и просмотрены снимки пустой тренировки на 390 × 844, 768 × 1024, 1280 × 800 и 1440 × 900. Счётчики и действия доступны без горизонтального переполнения. [Браузерные сценарии](../../apps/web/tests/e2e/empty-workout.spec.ts) · [Описание экрана](pages.md#сохранённая-тренировка--workoutsworkoutid).
