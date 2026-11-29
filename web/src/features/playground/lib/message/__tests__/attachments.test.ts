import { assert, expect, test } from 'vitest'

import { DEFAULT_CONFIG, DEFAULT_PARAMETER_ENABLED } from '../../../constants'
import { toPlaygroundAttachment } from '../../input/attachment-utils'
import { buildChatCompletionPayload } from '../../streaming/payload-builder'
import {
  appendUserMessagePair,
  applyMessageEdit,
} from '../conversation-message-utils'

test('attachment-only and edited prompts relay images and PDFs in their original turn', () => {
  const photo = toPlaygroundAttachment({
    type: 'file',
    filename: 'photo.png',
    mediaType: 'image/png',
    url: 'data:image/png;base64,aW1hZ2U=',
  })
  const pdf = toPlaygroundAttachment({
    type: 'file',
    filename: 'report.pdf',
    mediaType: '',
    url: 'data:application/octet-stream;base64,JVBERg==',
  })
  const messages = appendUserMessagePair([], '', [photo, pdf])
  const original = buildChatCompletionPayload(
    messages,
    DEFAULT_CONFIG,
    DEFAULT_PARAMETER_ENABLED
  )

  const parts = [
    { type: 'image_url', image_url: { url: 'data:image/png;base64,aW1hZ2U=' } },
    {
      type: 'file',
      file: {
        filename: 'report.pdf',
        file_data: 'data:application/pdf;base64,JVBERg==',
      },
    },
  ]
  expect(original.messages).toEqual([{ role: 'user', content: parts }])

  const edit = applyMessageEdit(
    messages,
    messages[0].key,
    'Compare these',
    true
  )
  expect(edit?.shouldSend).toBe(true)
  assert(edit)
  const edited = buildChatCompletionPayload(
    edit.messages,
    DEFAULT_CONFIG,
    DEFAULT_PARAMETER_ENABLED
  )
  expect(edited.messages).toEqual([
    {
      role: 'user',
      content: [{ type: 'text', text: 'Compare these' }, ...parts],
    },
  ])
})

test('UTF-8 documents are relayed as named text parts', () => {
  expect(
    toPlaygroundAttachment({
      type: 'file',
      filename: 'notes.txt',
      mediaType: 'text/plain',
      url: 'data:text/plain;base64,Y2Fmw6k=',
    })
  ).toMatchObject({
    name: 'notes.txt',
    part: { type: 'text', text: 'notes.txt:\ncafé' },
  })
})

test('invalid UTF-8 and executable image types are not accepted', () => {
  expect(() =>
    toPlaygroundAttachment({
      type: 'file',
      filename: 'notes.txt',
      mediaType: 'text/plain',
      url: 'data:text/plain;base64,/w==',
    })
  ).toThrow()
  expect(() =>
    toPlaygroundAttachment({
      type: 'file',
      filename: 'drawing.svg',
      mediaType: 'image/svg+xml',
      url: 'data:image/svg+xml;base64,PHN2Zz4=',
    })
  ).toThrow()
})
