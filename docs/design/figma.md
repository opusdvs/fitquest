# FitQuest в Figma

## Wireframes MVP

- [Редактируемый файл FitQuest · Wireframes](https://www.figma.com/design/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes)
- [Индекс маршрутов и состояний](https://www.figma.com/design/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes?node-id=12-2)
- [Пояснения к редактору, навигации и состояниям](https://www.figma.com/design/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes?node-id=12-231)
- [Мобильный прогон записи тренировки](https://www.figma.com/proto/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes?page-id=2%3A5&node-id=6-2&starting-point-node-id=6%3A2&scaling=scale-down)

В индексе по каждому из [11 маршрутов и служебных входов](sitemap.md) есть ссылки на телефон (390 × 844), широкий экран (1440 × 900) и применимые состояния. Состав экранов и переходов опирается на [описание страниц](pages.md) и [пользовательские сценарии](user-flows.md). Макеты используют синтетические данные.

## Прогон на телефоне

Открыть прототип на телефоне и выполнить задание одной рукой, как при записи между подходами. Задание можно выполнить с места, имитируя условия тренировки.

1. Начать новую тренировку из истории и выбрать жим гантелей. Записать первый подход из 8 повторений с весом 22,5 кг.
2. Добавить второй подход. В прототипе сначала появится ошибка для 0 повторений. Исправить число до 10 и оставить 0 кг. Проверить, что первый подход сохранился.
3. Добавить велотренажёр с длительностью 12 минут 30 секунд. Оставить дистанцию пустой, сохранить тренировку и открыть детали.

В клавиатурных фреймах «Готово» переносит подготовленное значение, соответствующее шагу сценария. Прогон проверяет расположение полей и действий, подписи, сообщение об ошибке и продолжение сценария после исправления. Реальный браузерный ввод, поведение системной клавиатуры и прокрутку при её открытии нужно проверить в реализации.

При прогоне фиксируем устройство, места с ошибочными нажатиями, смену хвата, необходимость подсказок и перекрытые элементы. Проверяем, что в деталях видны оба силовых подхода и длительность кардио. Пустая дистанция в деталях пропускается.

Владелец подтвердил, что прошёл сценарий записи тренировки на физическом телефоне без замечаний.

## Проверка макетов

- Сверены 22 базовых фрейма с картой маршрутов. В разделе состояний 59 фреймов, включая широкие варианты диалогов.
- Просмотрены рендеры базовых экранов и ключевых состояний. Структурная проверка не выявила горизонтального переполнения, перекрытия области прокрутки навигацией или имитацией клавиатуры.
- Проверены ссылки индекса на фреймы, точка старта, все 24 перехода мобильного прототипа и зоны касания на этих переходах. Основной путь проходит через 21 фрейм.

## Статус согласования

Владелец согласовал макеты в переписке. [Согласованный набор экранов](https://www.figma.com/design/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes?node-id=12-2) · [Широкий вариант](https://www.figma.com/design/pdtM1Juj78Mj43b1JFcSpY/FitQuest-Wireframes?node-id=2-3)

## Визуальная концепция UI

Владелец утвердил вариант B 2 декабря 2026 года. В выбранной концепции показаны история, редактор, календарь и вход на мобильном и широком экране. [Утверждённая концепция](https://www.figma.com/design/26y0y5gHvG1q9yGJ8yM31s?node-id=11-407) · [Сравнение вариантов](https://www.figma.com/design/26y0y5gHvG1q9yGJ8yM31s?node-id=2-156)

[Проверка адаптивности](https://www.figma.com/design/26y0y5gHvG1q9yGJ8yM31s?node-id=11-1251) · [Лист состояний](https://www.figma.com/design/26y0y5gHvG1q9yGJ8yM31s?node-id=12-1593) · [Решения и результаты проверок](visual-style.md)

## Design System MVP

Токены, основные компоненты и проверочные композиции находятся в одном файле `FitQuest Design System`. Для сборки детализированных макетов используйте локальные экземпляры из `Components` в этом файле. [Переменные и образец светлой темы](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=2-2) · [Каталог компонентов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=2-38) · [Проверочные композиции](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=2-39)

Токены и компоненты сверены 2 декабря 2026 года. [Токены и правила](design-system.md#сверка-в-figma) · [Применение компонентов](components.md#сверка-библиотеки)

## Детализированные макеты MVP

В файле `FitQuest Design System` собраны 22 базовых фрейма для 11 маршрутов и служебных входов на 390 × 844 и 1440 × 900. К каждому входу из индекса доступны состояния и применимые диалоги. [Индекс экранов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927) · [Состояния](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-268) · [Проверки адаптивности](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-269)

Владелец согласовал этот комплект для первой версии FitQuest 2 декабря 2026 года. [Индекс детализированных макетов](screens.md) связывает маршруты с фреймами и результатами проверок. Поведение описано в [экранах MVP](pages.md).

## Интерактивный прототип MVP

Кликабельные копии согласованных экранов собраны на странице MVP Prototype в файле Design System. Для каждого сценария начните с отдельной ссылки. [Страница прототипа в Figma](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=49-3405) · [Сценарии и результаты UX-прогона](usability-review.md)

| Сценарий | Телефон, 390 × 844 | Широкий экран, 1440 × 900 |
| --- | --- | --- |
| Регистрация, вход, профиль и выход | [Открыть на телефоне](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=49-3406&starting-point-node-id=49%3A3406&scaling=scale-down&hide-ui=1) | [Открыть на широком экране](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=52-5160&starting-point-node-id=52%3A5160&scaling=scale-down&hide-ui=1) |
| Запись и редактирование тренировки, календарь и удаление | [Открыть на телефоне](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=52-138&starting-point-node-id=52%3A138&scaling=scale-down&hide-ui=1) | [Открыть на широком экране](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=52-5304&starting-point-node-id=52%3A5304&scaling=scale-down&hide-ui=1) |
| Фильтр и создание личного упражнения | [Открыть на телефоне](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=52-51&starting-point-node-id=52%3A51&scaling=scale-down&hide-ui=1) | [Открыть на широком экране](https://www.figma.com/proto/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?page-id=49%3A3405&node-id=52-5217&starting-point-node-id=52%3A5217&scaling=scale-down&hide-ui=1) |

## Передача в разработку

Основа реализации — макеты MVP, согласованные 2 декабря 2026 года, и прошедший UX-прогон прототип. Сверьте маршрут с индексом и откройте нужное состояние и варианты компонентов. [Индекс экранов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927) · [Состояния экранов](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=18-268) · [Компоненты](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=2-38) · [Variables](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=2-2)

Ссылки на индекс, состояния, проверки адаптивности, компоненты, переменные и страницу прототипа сверены через авторизованный Figma MCP. При передаче MVP в разработку Codex подтвердил чтение и редактирование файла. В отдельной проверке headless Chromium ссылка на запись тренировки в прототипе вернула HTTP 200, ссылка на индекс экранов в редакторе вернула HTTP 403. Владелец подтвердил, что интерфейс реализует Codex. Для работы с экранами и компонентами Codex использует авторизованный Figma MCP. При открытии ссылки на именованную версию в браузере Playwright получен HTTP 403. Владелец подтвердил свой доступ. [Доступ к файлам Figma](https://help.figma.com/hc/en-us/articles/360040531773-Share-files-and-prototypes)

Согласованные правки доступности внесены и проверены. Владелец предоставил ссылку на именованную версию «FitQuest MVP · Передача в разработку». Ссылки выше открывают текущие узлы для работы с экранами и компонентами. Для просмотра именованной версии Figma требует право `Can edit`. [Именованная версия](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm/FitQuest-Design-System?version-id=2428488635036507314&node-id=0-1) · [Результаты правок](accessibility.md#исправленные-отклонения) · [История версий Figma](https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history)

[Результаты аудита и правила доступности](accessibility.md)

**FQ-203.** Владелец согласовал компактную панель поиска и фильтров, избранное и дополнительные поля личного упражнения на основе существующих компонентов. Доступ к [индексу MVP](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=22-27927) подтверждён через Figma MCP 5 декабря 2026 года; отдельные новые фреймы не требуются. Актуальное поведение описано в [каталоге](pages.md#каталог-упражнений--exercises).

**FQ-206.** В коллекции Semantic добавлен режим Dark, все предыдущие значения Light сохранены. В Examples собраны образцы переключателя с тремя режимами в [Light](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2705) и [Dark](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2743), а также тёмные копии [редактора и календаря](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2100), [входа и полей](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2180), [истории и каталога](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2186), [диалогов и состояний](https://www.figma.com/design/OrHevmNlnZvML8JX1RnSPm?node-id=180-2197). Исходные макеты MVP не изменены. [Правила темы](design-system.md#fq-206-выбор-темы).

**FQ-211.** Владелец согласовал презентационную страницу с демонстрацией текущего редактора тренировки 5 декабря 2026 года. [Макеты для обеих тем и размеров](screens.md#fq-211-презентационная-страница).

### Как выбрать источники

| Что проверить | Источник |
| --- | --- |
| Маршрут, доступ, переходы и поведение | [Экраны MVP](pages.md) |
| Компоновка и состояния | [Индекс Figma](screens.md), [Design System](design-system.md), [компоненты](components.md) |
| Запросы, ответы и ошибки | [OpenAPI](../../contracts/openapi/fitquest.yaml) |
| Фокус, клавиатура, читаемость и статусы | [Доступность](accessibility.md) |

Если источники расходятся, зафиксируйте маршрут, состояние и ссылку на фрейм. Форматы данных определяет OpenAPI. Изменения утверждённого дизайна или сценария согласуйте с владельцем.

### Перенос в React и CSS

1. Сопоставьте фреймы и варианты с [токенами Light](design-system.md#перенос-в-css) и [компонентами React](components.md#перенос-в-react-и-fsd). Соблюдайте [границы FSD](../architecture/frontend.md#слои-и-зависимости).
2. Подключайте операции через `shared/api` и `packages/api-client`. Привязывайте `fieldErrors` к полям по JSON Pointer: например, `/exercises/0/sets/0/repetitions` указывает на повторения первого подхода первого упражнения. Общие состояния и ошибки определены в [экранах MVP](pages.md#общие-правила), поведение фокуса — в [доступности](accessibility.md).
3. Сверьте экран с утверждённым фреймом, включая [адаптивность](design-system.md#адаптивность), состояния, признак выбора, типографику, отступы и области нажатия. Проведите [браузерные проверки](../../agent-guide.md#15-браузерное-и-визуальное-тестирование) и [приёмку доступности](accessibility.md#приёмка-в-браузере), сохраните снимки и результаты. Итоговая приёмка MVP описана в [отчёте выпуска](../operations/release.md).
