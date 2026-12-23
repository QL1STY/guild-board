/*
 * Which of the phone's cameras reads a code. Asked for a back camera, some phones give their ultra-wide one (a Galaxy S20+
 * does): a code is half as large in it, and it cannot focus. Android's first back camera is the main one, and a WebView names
 * each by its number, once it has opened one. The names are hidden and the ids are new at each start of the app, so the main one
 * cannot be remembered: the first scan of a start opens two cameras, which takes a second longer.
 */

const BACK = /^camera2? (\d+), facing back$/

/** The id of the back camera with the lowest number; null while the names are hidden, or where they say no number. */
export function mainBack(devices: MediaDeviceInfo[]): string | null {
  const back = devices.flatMap(({ kind, label, deviceId }) => {
    const number = kind === 'videoinput' ? BACK.exec(label)?.[1] : undefined
    return number === undefined ? [] : [{ number: Number(number), deviceId }]
  })
  return back.sort((a, b) => a.number - b.number)[0]?.deviceId ?? null
}

/** Opens the main back camera, or the one the phone gives where that one is not known or does not open. */
export async function openCamera(media: MediaDevices = navigator.mediaDevices): Promise<MediaStream> {
  const main = async () => mainBack(await media.enumerateDevices().catch(() => []))
  const open = (which: MediaTrackConstraints) => media.getUserMedia({ video: { ...which, width: { ideal: 1280 } }, audio: false })
  const anyBack = () => open({ facingMode: 'environment' })

  const known = await main()
  if (known !== null) return open({ deviceId: { exact: known } }).catch(anyBack)
  const given = await anyBack() // the player is asked here
  const better = await main()
  if (better === null || given.getVideoTracks()[0]?.getSettings().deviceId === better) return given
  given.getTracks().forEach((track) => track.stop()) // a phone opens one camera at a time
  return open({ deviceId: { exact: better } }).catch(anyBack)
}
