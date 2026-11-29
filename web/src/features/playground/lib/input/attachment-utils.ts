import type { FileUIPart } from 'ai'
import { nanoid } from 'nanoid'

import type { PlaygroundAttachment } from '../../types'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const TEXT_EXTENSIONS = [
  '.txt',
  '.md',
  '.csv',
  '.tsv',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.log',
]
const MAX_TEXT_FILE_BYTES = 128 * 1024

export const PHOTO_ACCEPT = IMAGE_TYPES.join(',')
export const FILE_ACCEPT = [
  PHOTO_ACCEPT,
  'application/pdf',
  '.pdf',
  'text/plain',
  ...TEXT_EXTENSIONS,
].join(',')
export const MAX_ATTACHMENTS = 4
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
export const MAX_ATTACHMENT_CONTEXT_CHARS = 32 * 1024 * 1024

export function toPlaygroundAttachment(file: FileUIPart): PlaygroundAttachment {
  const name = file.filename || 'attachment'
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(file.url)
  if (!match) throw new Error('Invalid attachment data')
  const [, mimeType, base64] = match
  const attachment = { id: nanoid(), name }

  if (IMAGE_TYPES.includes(mimeType)) {
    return {
      ...attachment,
      part: { type: 'image_url', image_url: { url: file.url } },
    }
  }

  const lowerName = name.toLowerCase()
  if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return {
      ...attachment,
      part: {
        type: 'file',
        file: {
          filename: name,
          file_data: `data:application/pdf;base64,${base64}`,
        },
      },
    }
  }

  if (
    mimeType === 'text/plain' ||
    TEXT_EXTENSIONS.some((extension) => lowerName.endsWith(extension))
  ) {
    const binary = atob(base64)
    if (binary.length > MAX_TEXT_FILE_BYTES) {
      throw new Error('Text attachment exceeds size limit')
    }
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0)
    )
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (text.includes('\0')) throw new Error('Expected a text attachment')
    return { ...attachment, part: { type: 'text', text: `${name}:\n${text}` } }
  }

  throw new Error('Unsupported attachment type')
}

export function getAttachmentContextSize(
  attachments: PlaygroundAttachment[]
): number {
  return attachments.reduce((size, { part }) => {
    if (part.type === 'image_url') return size + part.image_url.url.length
    if (part.type === 'file') return size + part.file.file_data.length
    return size + part.text.length
  }, 0)
}
