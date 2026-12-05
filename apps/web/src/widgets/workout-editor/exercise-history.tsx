import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { exerciseHistoryQueryKey, ExerciseHistoryList, HistoryEntry, type ExerciseApi } from '../../entities/exercise'
import type { ExerciseHistoryEntry, WorkoutSet } from '../../shared/api'
import { Button, Dialog } from '../../shared/ui'
import { prepareHistoryCopy } from './copy-history'
import type { DraftExercise, SetInput } from './model'

export type ExerciseHistoryProps = {
  api: ExerciseApi
  item: DraftExercise
  before?: string
  excludeWorkoutId?: string
  timeZone: string
  onCopy: (sets: SetInput[]) => void
}

function HistoryDialog({ api, item, timeZone, excludeWorkoutId, onClose }: Omit<ExerciseHistoryProps, 'before' | 'onCopy'> & { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  return <Dialog open layout="wide" title={`История упражнения: ${item.name}`} onClose={onClose} initialFocusRef={closeRef}
    actions={<Button ref={closeRef} tone="secondary" onClick={onClose}>Закрыть</Button>}>
    <ExerciseHistoryList api={api} exerciseId={item.exerciseId} timeZone={timeZone} excludeWorkoutId={excludeWorkoutId} />
  </Dialog>
}

export function usePreviousExercise(api: ExerciseApi, exerciseId: string, before?: string, excludeWorkoutId?: string) {
  return useQuery({
    queryKey: [...exerciseHistoryQueryKey, 'previous', exerciseId, before, excludeWorkoutId],
    queryFn: ({ signal }) => api.listExerciseHistory(exerciseId, { before, excludeWorkoutId, limit: 1 }, signal),
    enabled: Boolean(before),
    retry: false,
    networkMode: 'always',
  })
}

type PreviousDialogProps = Omit<ExerciseHistoryProps, 'before'> & {
  entry: ExerciseHistoryEntry
  onClose: () => void
}

export function PreviousExerciseDialog({ api, item, timeZone, excludeWorkoutId, onCopy, entry, onClose }: PreviousDialogProps) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const [replacement, setReplacement] = useState<SetInput[]>()
  const [feedback, setFeedback] = useState('')
  const closeRef = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)

  function apply(sets: SetInput[]) {
    onCopy(sets)
    setFeedback('Подходы скопированы в тренировку.')
  }

  function copy(source: WorkoutSet[]) {
    const result = prepareHistoryCopy(item, source)
    if (result.requiresConfirmation) setReplacement(result.sets)
    else if (result.sets === item.sets) setFeedback('Эти значения уже введены.')
    else apply(result.sets)
  }

  return createPortal(<>
    <Dialog open layout="wide" title={`Прошлое выполнение: ${item.name}`} onClose={onClose} initialFocusRef={closeRef}
      actions={<Button ref={closeRef} tone="secondary" onClick={onClose}>Закрыть</Button>}>
      <HistoryEntry entry={entry} timeZone={timeZone} />
      {entry.exercises.map((exercise, index) => <Button key={exercise.id} tone="text" onClick={() => copy(exercise.sets)}>
        {entry.exercises.length === 1 ? 'Скопировать подходы' : `Скопировать подходы блока ${index + 1}`}
      </Button>)}
      <Button tone="text" onClick={() => setHistoryOpen(true)}>Вся история</Button>
      {feedback && <p role="status">{feedback}</p>}
    </Dialog>
    {historyOpen && <HistoryDialog api={api} item={item} timeZone={timeZone} excludeWorkoutId={excludeWorkoutId}
      onClose={() => setHistoryOpen(false)} />}
    {replacement && <Dialog open title="Заменить введённые значения?" initialFocusRef={cancel}
      onClose={() => setReplacement(undefined)} actions={<>
        <Button ref={cancel} tone="secondary" onClick={() => setReplacement(undefined)}>Отмена</Button>
        <Button onClick={() => { apply(replacement); setReplacement(undefined) }}>Заменить</Button>
      </>}>
      <p>В упражнении «{item.name}» изменятся заполненные поля, значения которых отличаются от предыдущих.</p>
    </Dialog>}
  </>, document.body)
}
