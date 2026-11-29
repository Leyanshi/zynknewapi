import { PaperclipIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  PromptInputButton,
  usePromptInputAttachments,
} from '@/components/ai-elements/prompt-input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import { PHOTO_ACCEPT } from '../../lib/input/attachment-utils'
import { ATTACHMENT_ACTIONS } from '../../lib/input/input-tool-utils'
import {
  captureVideoFrame,
  stopMediaStream,
  takeScreenshot,
} from '../../lib/input/media-capture'
import { PlaygroundCameraDialog } from './playground-camera-dialog'

export function PlaygroundAttachmentMenu() {
  const { t } = useTranslation()
  const attachments = usePromptInputAttachments()
  const capture = useRef<AbortController | null>(null)
  const shutter = useRef(false)
  const [busy, setBusy] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)

  const closeCapture = useCallback(() => {
    capture.current?.abort()
    capture.current = null
    shutter.current = false
    setCameraStream(null)
    setCameraOpen(false)
    setBusy(false)
  }, [])

  useEffect(() => () => capture.current?.abort(), [])
  useEffect(() => {
    if (attachments.disabled && capture.current) closeCapture()
  }, [attachments.disabled, closeCapture])

  const captureScreenshot = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error(
        t(
          'Screen capture is unavailable. Paste or upload a screenshot instead.'
        )
      )
      return
    }

    const request = new AbortController()
    capture.current = request
    setBusy(true)
    try {
      const file = await takeScreenshot(request.signal)
      if (!request.signal.aborted) attachments.add([file])
    } catch {
      if (!request.signal.aborted) {
        toast.error(
          t('No screenshot was captured. You can paste or upload one instead.')
        )
      }
    } finally {
      if (capture.current === request) closeCapture()
    }
  }

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(
        t('Camera access is unavailable. Use HTTPS or upload a photo instead.')
      )
      return
    }

    const request = new AbortController()
    capture.current = request
    setBusy(true)
    setCameraOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (request.signal.aborted) {
        stopMediaStream(stream)
        return
      }
      request.signal.addEventListener('abort', () => stopMediaStream(stream), {
        once: true,
      })
      stream.getVideoTracks()[0]?.addEventListener('ended', closeCapture, {
        signal: request.signal,
      })
      setCameraStream(stream)
    } catch {
      if (!request.signal.aborted) {
        toast.error(
          t('Could not open the camera. Check your browser permissions.')
        )
        closeCapture()
      }
    }
  }

  const takePhoto = async (video: HTMLVideoElement) => {
    const request = capture.current
    if (!request || shutter.current) return
    shutter.current = true
    try {
      const file = await captureVideoFrame(video, 'photo.jpg', 'image/jpeg')
      if (!request.signal.aborted) {
        attachments.add([file])
        closeCapture()
      }
    } catch {
      if (!request.signal.aborted) {
        shutter.current = false
        toast.error(t('Could not take a photo. Try again.'))
      }
    }
  }

  const handleAction = (
    action: (typeof ATTACHMENT_ACTIONS)[number]['action']
  ) => {
    if (capture.current || attachments.disabled) return
    switch (action) {
      case 'upload-file':
        attachments.openFileDialog()
        break
      case 'upload-photo':
        attachments.openFileDialog(PHOTO_ACCEPT)
        break
      case 'take-screenshot':
        void captureScreenshot()
        break
      case 'take-photo':
        void openCamera()
        break
    }
  }

  return (
    <>
      <Tooltip>
        <DropdownMenu>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <PromptInputButton
                    aria-label={t('Attach')}
                    className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                    disabled={attachments.disabled || busy}
                    variant='ghost'
                  />
                }
              >
                <PaperclipIcon aria-hidden='true' size={16} />
              </DropdownMenuTrigger>
            }
          />
          <TooltipContent>
            <p>{t('Attach')}</p>
          </TooltipContent>
          <DropdownMenuContent align='start'>
            <DropdownMenuGroup>
              {ATTACHMENT_ACTIONS.map(({ action, icon: Icon, label }) => (
                <DropdownMenuItem
                  key={action}
                  onClick={() => handleAction(action)}
                >
                  <Icon aria-hidden='true' size={16} />
                  {t(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </Tooltip>
      {cameraOpen && (
        <PlaygroundCameraDialog
          stream={cameraStream}
          onCancel={closeCapture}
          onCapture={(video) => void takePhoto(video)}
        />
      )}
    </>
  )
}
