import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ExerciseThumbnail, getExerciseThumbnail } from './thumbnail'

const barbell = '2115e800-4a65-5a3c-8821-2a99ae99c58b'
const dumbbell = 'f67088d3-ad7b-593c-a3cc-333f6654e92a'
const personal = '00000000-0000-0000-0000-000000000001'

afterEach(cleanup)

describe('exercise thumbnails', () => {
  it('maps exercise UUIDs, including uppercase IDs, to distinct local files', () => {
    expect(getExerciseThumbnail(barbell)).toContain(`${barbell}.png`)
    expect(getExerciseThumbnail(barbell.toUpperCase())).toBe(getExerciseThumbnail(barbell))
    expect(getExerciseThumbnail(dumbbell)).toContain(`${dumbbell}.png`)
    expect(getExerciseThumbnail(dumbbell)).not.toBe(getExerciseThumbnail(barbell))
    expect(getExerciseThumbnail(personal)).toBeUndefined()
    expect(getExerciseThumbnail('toString')).toBeUndefined()
    expect(getExerciseThumbnail(`../${barbell}`)).toBeUndefined()
  })

  it('renders a fixed-size decorative image with deferred loading', () => {
    const { container } = render(<ExerciseThumbnail exerciseId={barbell} />)
    const image = container.querySelector('img')
    if (!image) throw new Error('Expected an exercise thumbnail')
    expect(image.getAttribute('src')).toBe(getExerciseThumbnail(barbell))
    expect(image.getAttribute('alt')).toBe('')
    expect(image.getAttribute('loading')).toBe('lazy')
    expect(image.getAttribute('decoding')).toBe('async')
    expect(image.width).toBe(44)
    expect(image.height).toBe(44)
    expect(image.parentElement?.getAttribute('aria-hidden')).toBe('true')
  })

  it('uses a decorative fallback for an unknown or failed image and resets it when replacing the exercise', () => {
    const { container, rerender } = render(<ExerciseThumbnail exerciseId={personal} />)
    expect(container.querySelector('[data-icon="dumbbell"]')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()

    rerender(<ExerciseThumbnail exerciseId={barbell} />)
    const image = container.querySelector('img')
    if (!image) throw new Error('Expected an exercise thumbnail')
    fireEvent.error(image)
    expect(container.querySelector('[data-icon="dumbbell"]')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()

    rerender(<ExerciseThumbnail exerciseId={dumbbell} />)
    expect(container.querySelector('[data-icon="dumbbell"]')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe(getExerciseThumbnail(dumbbell))
  })
})
