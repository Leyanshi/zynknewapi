import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'

import { DEFAULT_CONFIG, DEFAULT_PARAMETER_ENABLED } from '../../../constants'
import { PlaygroundInput } from '../playground-input'

beforeEach(() => {
  let nextBlob = 0
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(
        () => `blob:http://localhost/${nextBlob++}`
      )
      static revokeObjectURL = vi.fn()
    }
  )
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices')
  vi.unstubAllGlobals()
})

function renderInput(onSubmit = vi.fn(() => true)) {
  render(
    <TooltipProvider>
      <PlaygroundInput
        config={DEFAULT_CONFIG}
        models={[{ label: 'Vision', value: 'vision' }]}
        modelValue='vision'
        groups={[]}
        groupValue=''
        onModelChange={vi.fn()}
        onGroupChange={vi.fn()}
        onConfigChange={vi.fn()}
        onParameterEnabledChange={vi.fn()}
        onSubmit={onSubmit}
        parameterEnabled={DEFAULT_PARAMETER_ENABLED}
      />
    </TooltipProvider>
  )
  return { onSubmit, user: userEvent.setup() }
}

function mockMedia() {
  const track = Object.assign(new EventTarget(), {
    stop: vi.fn(),
    readyState: 'live',
  })
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const getDisplayMedia = vi.fn(async () => stream)
  const getUserMedia = vi.fn(async () => stream)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getDisplayMedia, getUserMedia },
  })
  return { track, getDisplayMedia, getUserMedia }
}

function mockCaptureFrame() {
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(
    1280
  )
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(
    720
  )
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback, type) => callback(new Blob(['frame'], { type }))
  )
}

test('keyboard file selection queues multiple files and removing one preserves the other for an attachment-only send', async () => {
  const { user, onSubmit } = renderInput()
  const attach = screen.getByRole('button', { name: 'Attach' })
  attach.focus()
  await user.keyboard('{Enter}')
  expect(attach).toHaveAttribute('aria-expanded', 'true')
  await user.click(await screen.findByRole('menuitem', { name: 'Upload file' }))
  const picker = screen.getByLabelText('Upload files')
  await user.upload(picker, [
    new File(['picture'], 'photo.png', { type: 'image/png' }),
    new File(['%PDF'], 'guide.pdf', { type: 'application/pdf' }),
  ])
  const drafts = screen.getByRole('group', { name: 'Attachments' })
  expect(within(drafts).getByText('guide.pdf')).toBeVisible()
  await user.click(
    within(drafts).getAllByRole('button', { name: 'Remove attachment' })[0]
  )

  const editor = screen.getByRole('textbox')
  await user.type(editor, '{Enter}')
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith('', [
      {
        id: expect.any(String),
        name: 'guide.pdf',
        part: {
          type: 'file',
          file: {
            filename: 'guide.pdf',
            file_data: 'data:application/pdf;base64,JVBERg==',
          },
        },
      },
    ])
  )
  await waitFor(() =>
    expect(
      screen.queryByRole('group', { name: 'Attachments' })
    ).not.toBeInTheDocument()
  )
})

test('photo picker excludes PDFs, and dropped unsupported files are not queued', async () => {
  const { user } = renderInput()
  await user.click(screen.getByRole('button', { name: 'Attach' }))
  await user.click(
    await screen.findByRole('menuitem', { name: 'Upload photo' })
  )
  const picker = screen.getByLabelText('Upload files')
  expect(picker).toHaveAttribute(
    'accept',
    'image/jpeg,image/png,image/webp,image/gif'
  )

  fireEvent.drop(screen.getByRole('textbox'), {
    dataTransfer: {
      types: ['Files'],
      files: [
        new File(['unsupported'], 'binary.zip', { type: 'application/zip' }),
        new File(['photo'], 'picture.png', { type: 'image/png' }),
      ],
    },
  })
  expect(screen.getByRole('group', { name: 'Attachments' })).toHaveTextContent(
    'picture.png'
  )
  expect(screen.queryByText('binary.zip')).not.toBeInTheDocument()
})

test('screen sharing captures one frame, stops the stream, and queues it without sending', async () => {
  const { getDisplayMedia, track } = mockMedia()
  mockCaptureFrame()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(
    function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('loadeddata'))
      return Promise.resolve()
    }
  )
  const { user, onSubmit } = renderInput()
  await user.click(screen.getByRole('button', { name: 'Attach' }))
  await user.click(
    await screen.findByRole('menuitem', { name: 'Take screenshot' })
  )

  expect(await screen.findByText('screenshot.png')).toBeVisible()
  expect(getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: false })
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(onSubmit).not.toHaveBeenCalled()
})

test('camera waits for a preview frame and queues the photo only after the shutter is pressed', async () => {
  const { getUserMedia, track } = mockMedia()
  mockCaptureFrame()
  const { user, onSubmit } = renderInput()
  await user.click(screen.getByRole('button', { name: 'Attach' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Take photo' }))

  const dialog = await screen.findByRole('dialog', { name: 'Take photo' })
  const shutter = within(dialog).getByRole('button', { name: 'Take photo' })
  expect(shutter).toBeDisabled()
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  })
  fireEvent.loadedData(await within(dialog).findByLabelText('Camera preview'))
  await user.click(shutter)
  expect(await screen.findByText('photo.jpg')).toBeVisible()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(onSubmit).not.toHaveBeenCalled()
})

test('cancelling the camera while permission is pending releases a late stream without adding a photo', async () => {
  const { getUserMedia, track } = mockMedia()
  let allowCamera: () => void = () => {}
  getUserMedia.mockImplementation(
    () =>
      new Promise((resolve) => {
        allowCamera = () =>
          resolve({ getTracks: () => [track], getVideoTracks: () => [track] })
      })
  )
  const { user } = renderInput()
  await user.click(screen.getByRole('button', { name: 'Attach' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Take photo' }))
  const dialog = await screen.findByRole('dialog', { name: 'Take photo' })
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  allowCamera()

  await waitFor(() => expect(track.stop).toHaveBeenCalledTimes(1))
  expect(
    screen.queryByRole('group', { name: 'Attachments' })
  ).not.toBeInTheDocument()
})
