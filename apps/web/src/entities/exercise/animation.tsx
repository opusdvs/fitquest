/// <reference types="vite/client" />
import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Card, Notice } from '../../shared/ui'

type AnimationAsset = { video: string; poster: string }

const pilotStems = new Map([
  ['50fcfdbe-c90f-5eef-bc04-cc794b1f0330', 'dumbbell-bench-press'],
  ['df69b983-cd11-571d-9db9-c627ead75623', 'bodyweight-squat'],
  ['dc3feff0-3e6c-57e8-9d4f-0a84b3e312c9', 'treadmill-running'],
])

// All media files are included in the build, but the browser fetches only
// the poster and, on explicit playback, the requested exercise's video.
const videos = import.meta.glob<string>('../../../assets/exercise-animations/*.webm', {
  eager: true, query: '?url', import: 'default',
})
const posters = import.meta.glob<string>('../../../assets/exercise-animations/*.png', {
  eager: true, query: '?url', import: 'default',
})
const assetRoot = '../../../assets/exercise-animations/'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function getExerciseAnimation(id: string): AnimationAsset | undefined {
  if (!uuidPattern.test(id)) return undefined
  const normalized = id.toLowerCase()
  const stem = pilotStems.get(normalized) ?? normalized
  const video = videos[`${assetRoot}${stem}.webm`]
  const poster = posters[`${assetRoot}${stem}.png`]
  return video && poster ? { video, poster } : undefined
}

export function ExerciseAnimation({ asset, name, descriptionId, headingLevel }: {
  asset: AnimationAsset
  name: string
  descriptionId: string
  headingLevel: 2 | 3
}) {
  const [failed, setFailed] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)

  useLayoutEffect(() => {
    if (moveFocus.current) {
      (failed ? retryRef.current : videoRef.current)?.focus()
      moveFocus.current = false
    }
  }, [failed])
  return (
    <Card heading="Анимация упражнения" headingLevel={headingLevel}>
      {failed ? <>
        <Notice tone="error" role="alert">Не удалось загрузить анимацию. Техника выполнения описана ниже.</Notice>
        <Button ref={retryRef} tone="secondary" onClick={() => {
          moveFocus.current = document.activeElement === retryRef.current
          setFailed(false)
        }}>Повторить загрузку анимации</Button>
      </> : <>
        <video
          ref={videoRef}
          tabIndex={0}
          className="exercise-details__animation"
          aria-label={`Анимация: ${name}`}
          aria-describedby={descriptionId}
          src={asset.video}
          poster={asset.poster}
          controls
          muted
          loop
          playsInline
          preload="none"
          onError={() => {
            moveFocus.current = document.activeElement === videoRef.current
            setFailed(true)
          }}
        >
          Ваш браузер не поддерживает видео.
        </video>
        <p className="exercise-details__muted">Без звука. Техника выполнения описана ниже.</p>
      </>}
    </Card>
  )
}
