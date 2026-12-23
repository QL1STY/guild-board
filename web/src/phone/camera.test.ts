import { describe, expect, test, vi } from 'vitest'
import { mainBack, openCamera } from './camera.ts'

const device = (deviceId: string, label: string, kind = 'videoinput') => ({ deviceId, label, kind }) as MediaDeviceInfo
// As a Galaxy S20+ lists them: its first back camera is the ultra-wide one, which cannot focus.
const GALAXY = [
  device('f1', 'camera 1, facing front'), device('f3', 'camera 3, facing front'),
  device('wide', 'camera 2, facing back'), device('main', 'camera 0, facing back'), device('mic', '', 'audioinput'),
]
const HIDDEN = GALAXY.map((d) => device(d.deviceId, '', d.kind)) // before the player has allowed the camera

type Asked = { deviceId?: { exact: string }; facingMode?: string }

/** The phone's cameras: `facingMode` gives `first`, a device's id that device, and `broken` cannot be opened. */
function phone(devices: MediaDeviceInfo[][], first = 'wide', broken: string[] = []) {
  const stopped: string[] = []
  const asked: string[] = []
  const lists = [...devices]
  return {
    stopped, asked,
    media: {
      enumerateDevices: vi.fn(async () => (lists.length > 1 ? lists.shift()! : lists[0])),
      getUserMedia: vi.fn(async ({ video }: { video: Asked }) => {
        const id = video.deviceId?.exact ?? first
        asked.push(video.deviceId ? id : 'any back')
        if (broken.includes(id)) throw new DOMException('busy', 'NotReadableError')
        const track = { stop: () => stopped.push(id), getSettings: () => ({ deviceId: id }) }
        return { id, getTracks: () => [track], getVideoTracks: () => [track] }
      }),
    } as unknown as MediaDevices,
  }
}
const opened = async (media: MediaDevices) => (await openCamera(media)).id

describe("the phone's main back camera", () => {
  test('is the back one with the lowest number', () => {
    expect(mainBack(GALAXY)).toBe('main')
    expect(mainBack([device('a', 'camera2 10, facing back'), device('b', 'camera2 2, facing back')])).toBe('b')
  })

  test('is not known where the names are hidden or say no number', () => {
    expect(mainBack(HIDDEN)).toBeNull()
    expect(mainBack([device('a', 'Back Camera'), device('b', 'camera 0, facing front')])).toBeNull()
  })

  test('is opened at once when the camera was allowed before', async () => {
    const { media, asked } = phone([GALAXY])
    expect(await opened(media)).toBe('main')
    expect(asked).toEqual(['main'])
  })

  test('takes the place of the ultra-wide one after the first question, which is let go first', async () => {
    const { media, asked, stopped } = phone([HIDDEN, GALAXY])
    expect(await opened(media)).toBe('main')
    expect(asked).toEqual(['any back', 'main'])
    expect(stopped).toEqual(['wide'])
  })

  test('is kept when the phone gave it by itself', async () => {
    const { media, asked, stopped } = phone([HIDDEN, GALAXY], 'main')
    expect(await opened(media)).toBe('main')
    expect(asked).toEqual(['any back'])
    expect(stopped).toEqual([])
  })

  test('when it cannot be opened, the one the phone gives is used', async () => {
    expect(await opened(phone([GALAXY], 'wide', ['main']).media)).toBe('wide')
    expect(await opened(phone([HIDDEN, GALAXY], 'wide', ['main']).media)).toBe('wide')
  })

  test('a list that cannot be read changes nothing', async () => {
    const { media } = phone([GALAXY])
    media.enumerateDevices = async () => { throw new Error('no list') }
    expect(await opened(media)).toBe('wide')
  })

  test('a refused camera is asked for once', async () => {
    const { media, asked } = phone([HIDDEN], 'wide', ['wide'])
    await expect(openCamera(media)).rejects.toThrow('busy')
    expect(asked).toEqual(['any back'])
  })
})
