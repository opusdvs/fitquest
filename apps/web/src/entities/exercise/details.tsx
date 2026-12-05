import { type ReactNode, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ApiError, type Exercise, type ExerciseDetails } from '../../shared/api'
import { Button, Card, ContentState, Dialog, ListRow, Notice } from '../../shared/ui'
import { ExerciseAnimation, getExerciseAnimation } from './animation'
import { exerciseMetadata, FavoriteButton } from './catalog'
import { ExerciseHistoryList } from './history'
import { type ExerciseApi, useExerciseDetails } from './model'
import { ExerciseThumbnail } from './thumbnail'
import './details.css'

export function isExerciseId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

export type ExerciseDetailsQuery = ReturnType<typeof useExerciseDetails>

export function isExerciseUnavailable(query: ExerciseDetailsQuery) {
  return query.error instanceof ApiError && query.error.status === 404
}

function DetailsState({ query, id }: { query: ExerciseDetailsQuery; id: string }) {
  if (!isExerciseId(id) || isExerciseUnavailable(query)) {
    return <ContentState state="empty" title="Упражнение недоступно" message="Оно не найдено или у вас нет доступа." />
  }
  if (query.isError) {
    return <ContentState state="error" title="Не удалось загрузить упражнение" message="Проверьте соединение и повторите."
      action={<Button tone="secondary" onClick={() => void query.refetch()}>Повторить</Button>} />
  }
  return <ContentState state="loading" title="Загружаем упражнение…" />
}

function TextList({ items, ordered }: { items?: string[]; ordered?: boolean }) {
  if (!items?.length) return <p className="exercise-details__muted">Нет сведений.</p>
  const List = ordered ? 'ol' : 'ul'
  return <List className="exercise-details__text-list">{items.map((item, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: Static ordered text entries have no ID.
    <li key={index}>{item}</li>
  ))}</List>
}

type RelatedExercise = NonNullable<ExerciseDetails['relatedExercises']>[number]

export function ExerciseDetailsContent({ api, id, query, timeZone, action, renderRelated, dialog = false }: {
  api: ExerciseApi
  id: string
  query: ExerciseDetailsQuery
  timeZone: string
  action?: ReactNode
  renderRelated: (related: RelatedExercise) => ReactNode
  dialog?: boolean
}) {
  const techniqueId = useId()
  const details = query.data
  if (!details || isExerciseUnavailable(query)) return <DetailsState query={query} id={id} />
  const { exercise, category } = details
  const headingLevel = dialog ? 3 : 2
  const animation = exercise.scope === 'preset' ? getExerciseAnimation(exercise.id) : undefined
  return <div className={dialog ? 'exercise-details exercise-details--dialog' : 'exercise-details'}>
    {query.isRefetchError && <Notice tone="error" role="alert">Не удалось обновить упражнение.
      <Button tone="text" onClick={() => void query.refetch()}>Повторить</Button>
    </Notice>}
    <div className="exercise-details__intro">
      <div>
        {!!exercise.alternatives.length && <p className="exercise-details__muted">Другие названия: {exercise.alternatives.join(', ')}</p>}
        <p>{exerciseMetadata(exercise, category.name)}</p>
      </div>
      <FavoriteButton api={api} item={exercise} />
    </div>
    {action && <div className="exercise-details__action">{action}</div>}
    <div className="exercise-details__columns">
      <div className="exercise-details__column">
        {animation && <ExerciseAnimation key={exercise.id} asset={animation} name={exercise.name}
          descriptionId={techniqueId} headingLevel={headingLevel} />}
        <Card heading="Описание" headingLevel={headingLevel}>
          <p>{details.description || 'Описание пока не добавлено.'}</p>
        </Card>
        <Card heading="Работающие мышцы" headingLevel={headingLevel}>
          <dl className="exercise-details__muscles">
            <div><dt>Целевые</dt><dd>{details.primaryMuscles?.join(', ') || 'Нет сведений'}</dd></div>
            <div><dt>Вспомогательные</dt><dd>{details.secondaryMuscles?.join(', ') || 'Нет сведений'}</dd></div>
          </dl>
        </Card>
        <Card id={techniqueId} heading="Техника выполнения" headingLevel={headingLevel}>
          <TextList items={details.technique} ordered />
        </Card>
        <Card heading="Частые ошибки" headingLevel={headingLevel}>
          <TextList items={details.commonMistakes} />
        </Card>
        {!animation && <p className="exercise-details__muted">Иллюстрации и видео пока недоступны.</p>}
      </div>
      <div className="exercise-details__column">
        <Card heading="Альтернативные упражнения" headingLevel={headingLevel}>
          {details.relatedExercises?.length
            ? <ul className="exercise-details__related">{details.relatedExercises.map(item => <li key={item.id}>{renderRelated(item)}</li>)}</ul>
            : <p className="exercise-details__muted">Альтернативы пока не добавлены.</p>}
        </Card>
        <Card heading="Личная история" headingLevel={headingLevel}>
          <ExerciseHistoryList key={id} api={api} exerciseId={id} timeZone={timeZone} />
        </Card>
      </div>
    </div>
  </div>
}

type DetailTarget = { id: string; name: string }

// Keep the picker/editor mounted underneath this modal. Related exercises stay
// in the same modal, so visiting a related card cannot discard a draft.
export function ExerciseDetailsDialog({ api, item, timeZone, onClose, onSelect, selectLabel = 'Добавить в тренировку' }: {
  api: ExerciseApi
  item: DetailTarget
  timeZone: string
  onClose: () => void
  onSelect?: (exercise: Exercise) => void
  selectLabel?: string
}) {
  const [trail, setTrail] = useState<DetailTarget[]>([item])
  const target = trail.at(-1) ?? item
  const query = useExerciseDetails(api, target.id, isExerciseId(target.id))
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLSpanElement>(null)
  function openRelated(related: DetailTarget) {
    setTrail(previous => [...previous, related])
    titleRef.current?.focus()
  }
  const action = onSelect && query.data && !isExerciseUnavailable(query)
    ? <Button onClick={() => { if (query.data) onSelect(query.data.exercise) }}>{selectLabel}</Button>
    : undefined
  return createPortal(
    <div className="exercise-details-modal">
      <Dialog open layout="wide" title={<span ref={titleRef} tabIndex={-1}>Упражнение: {query.data?.exercise.name ?? target.name}</span>}
        onClose={onClose} initialFocusRef={closeRef}
        actions={<Button ref={closeRef} tone="secondary" onClick={onClose}>Закрыть</Button>}>
        {trail.length > 1 && <Button tone="text" onClick={() => {
          setTrail(previous => previous.slice(0, -1))
          titleRef.current?.focus()
        }}>Назад к упражнению</Button>}
        <ExerciseDetailsContent api={api} id={target.id} query={query} timeZone={timeZone} action={action} dialog
          renderRelated={related => <ListRow variant="button" title={related.name} leading={<ExerciseThumbnail exerciseId={related.id} />}
            onClick={() => openRelated(related)} />} />
      </Dialog>
    </div>,
    document.body,
  )
}
