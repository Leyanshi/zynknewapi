import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'

type PlaygroundCameraDialogProps = {
  stream: MediaStream | null
  onCancel: () => void
  onCapture: (video: HTMLVideoElement) => void
}

export function PlaygroundCameraDialog(props: PlaygroundCameraDialogProps) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [ready, setReady] = useState(false)
  const bindVideo = useCallback(
    (element: HTMLVideoElement | null) => {
      if (!element) return
      videoRef.current = element
      element.srcObject = props.stream
      return () => {
        element.srcObject = null
        videoRef.current = null
      }
    },
    [props.stream]
  )

  return (
    <Dialog
      open
      title={t('Take photo')}
      onOpenChange={(open) => {
        if (!open) props.onCancel()
      }}
      footer={
        <>
          <Button type='button' variant='outline' onClick={props.onCancel}>
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            disabled={!ready}
            onClick={() => {
              if (videoRef.current) props.onCapture(videoRef.current)
            }}
          >
            {t('Take photo')}
          </Button>
        </>
      }
    >
      {!ready && (
        <div role='status'>
          <LoadingState message={t('Waiting for the camera...')} />
        </div>
      )}
      {props.stream && (
        <video
          autoPlay
          muted
          playsInline
          aria-label={t('Camera preview')}
          className='max-h-[55vh] w-full rounded-md object-contain'
          onLoadedData={() => setReady(true)}
          onError={props.onCancel}
          ref={bindVideo}
        />
      )}
    </Dialog>
  )
}
