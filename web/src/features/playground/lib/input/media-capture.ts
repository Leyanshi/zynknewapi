import { MAX_ATTACHMENT_BYTES } from './attachment-utils'

const MAX_CAPTURE_DIMENSION = 2048
const FRAME_TIMEOUT_MS = 10_000

export function stopMediaStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

export function captureVideoFrame(
  video: HTMLVideoElement,
  filename: string,
  mimeType: 'image/png' | 'image/jpeg'
): Promise<File> {
  const { videoWidth, videoHeight } = video
  if (
    !videoWidth ||
    !videoHeight ||
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
  ) {
    return Promise.reject(new Error('No video frame available'))
  }
  const canvas = document.createElement('canvas')
  const scale = Math.min(
    1,
    MAX_CAPTURE_DIMENSION / Math.max(videoWidth, videoHeight)
  )
  canvas.width = Math.max(1, Math.round(videoWidth * scale))
  canvas.height = Math.max(1, Math.round(videoHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('Canvas is unavailable'))
  context.drawImage(video, 0, 0, canvas.width, canvas.height)

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode the video frame'))
          return
        }
        resolve(new File([blob], filename, { type: blob.type }))
      },
      mimeType,
      0.92
    )
  })
}

export async function takeScreenshot(signal: AbortSignal): Promise<File> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
  })
  const video = document.createElement('video')
  const listeners = new AbortController()
  try {
    signal.throwIfAborted()
    video.muted = true
    video.playsInline = true
    const frame = new Promise<void>((resolve, reject) => {
      const fail = () =>
        reject(new Error('Screen capture ended before a frame was available'))
      video.addEventListener('loadeddata', () => resolve(), {
        signal: listeners.signal,
      })
      video.addEventListener('error', fail, { signal: listeners.signal })
      signal.addEventListener('abort', fail, { signal: listeners.signal })
      const track = stream.getVideoTracks()[0]
      if (!track || track.readyState === 'ended') {
        fail()
        return
      }
      track.addEventListener('ended', fail, { signal: listeners.signal })
      const timeout = window.setTimeout(fail, FRAME_TIMEOUT_MS)
      listeners.signal.addEventListener(
        'abort',
        () => window.clearTimeout(timeout),
        { once: true }
      )
      video.srcObject = stream
      void video.play().catch(reject)
    })
    await frame
    signal.throwIfAborted()
    const png = await captureVideoFrame(video, 'screenshot.png', 'image/png')
    if (png.size <= MAX_ATTACHMENT_BYTES) return png
    return await captureVideoFrame(video, 'screenshot.jpg', 'image/jpeg')
  } finally {
    listeners.abort()
    stopMediaStream(stream)
    video.srcObject = null
  }
}
