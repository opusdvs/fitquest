/// <reference types="vite/client" />
import { useState } from 'react'
import { Icon } from '../../shared/ui'
import './thumbnail.css'

const thumbnails = import.meta.glob<string>('../../../assets/exercise-thumbnails/*.png', {
  eager: true, query: '?url&no-inline', import: 'default',
})
const assetRoot = '../../../assets/exercise-thumbnails/'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function getExerciseThumbnail(id: string): string | undefined {
  if (!uuidPattern.test(id)) return undefined
  return thumbnails[`${assetRoot}${id.toLowerCase()}.png`]
}

function ThumbnailImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? <Icon name="dumbbell" /> : (
    <img src={src} alt="" width={44} height={44} loading="lazy" decoding="async" onError={() => setFailed(true)} />
  )
}

export function ExerciseThumbnail({ exerciseId }: { exerciseId: string }) {
  const src = getExerciseThumbnail(exerciseId)
  return <span className="exercise-thumbnail" aria-hidden="true">
    {src ? <ThumbnailImage key={src} src={src} /> : <Icon name="dumbbell" />}
  </span>
}
