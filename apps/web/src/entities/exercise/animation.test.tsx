import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ExerciseAnimation, getExerciseAnimation } from './animation'

afterEach(cleanup)

describe('exercise animations', () => {
  it.each([
    ['50fcfdbe-c90f-5eef-bc04-cc794b1f0330', 'dumbbell-bench-press'],
    ['df69b983-cd11-571d-9db9-c627ead75623', 'bodyweight-squat'],
    ['dc3feff0-3e6c-57e8-9d4f-0a84b3e312c9', 'treadmill-running'],
  ])('maps the preset %s to its own video and poster', (id, filename) => {
    const asset = getExerciseAnimation(id)
    expect(asset?.video).toContain(`${filename}.webm`)
    expect(asset?.poster).toContain(`${filename}.png`)
  })

  it('maps every UUID-named animation to its matching poster', () => {
    const files = Object.keys(import.meta.glob('../../../assets/exercise-animations/*.webm'))
    const ids = files.map(file => file.split('/').at(-1)?.replace(/\.webm$/, '') ?? '')
      .filter(stem => /^[0-9a-f-]{36}$/.test(stem))
    expect(ids).toHaveLength(297)
    for (const id of ids) {
      const asset = getExerciseAnimation(id)
      expect(asset?.video).toContain(`${id}.webm`)
      expect(asset?.poster).toContain(`${id}.png`)
    }
  })

  it('does not assign an animation to unknown exercises', () => {
    expect(getExerciseAnimation('00000000-0000-0000-0000-000000000001')).toBeUndefined()
    expect(getExerciseAnimation('toString')).toBeUndefined()
  })

  it('uses explicit native playback with a poster and no automatic download or autoplay', () => {
    const asset = { video: '/exercise.webm', poster: '/exercise.png' }
    render(<ExerciseAnimation asset={asset} name="Жим гантелей лёжа" headingLevel={3} descriptionId="technique" />)
    expect(screen.getByRole('heading', { name: 'Анимация упражнения', level: 3 })).toBeTruthy()
    const video = screen.getByLabelText('Анимация: Жим гантелей лёжа') as HTMLVideoElement
    expect(video.getAttribute('src')).toBe(asset.video)
    expect(video.poster).toContain(asset.poster)
    expect(video.autoplay).toBe(false)
    expect(video.preload).toBe('none')
    expect(video.controls).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.playsInline).toBe(true)
    expect(video.muted).toBe(true)
    expect(video.getAttribute('aria-describedby')).toBe('technique')
  })

  it('offers a retry after a video error without automatic playback', () => {
    const asset = { video: '/exercise.webm', poster: '/exercise.png' }
    render(<ExerciseAnimation asset={asset} name="Жим" headingLevel={2} descriptionId="technique" />)
    screen.getByLabelText('Анимация: Жим').focus()
    fireEvent.error(screen.getByLabelText('Анимация: Жим'))
    expect(screen.getByRole('alert').textContent).toContain('Не удалось загрузить анимацию.')
    expect(screen.queryByLabelText('Анимация: Жим')).toBeNull()
    const retry = screen.getByRole('button', { name: 'Повторить загрузку анимации' })
    expect(document.activeElement).toBe(retry)
    fireEvent.click(retry)
    expect(document.activeElement).toBe(screen.getByLabelText('Анимация: Жим'))
    expect((screen.getByLabelText('Анимация: Жим') as HTMLVideoElement).autoplay).toBe(false)
  })
})
