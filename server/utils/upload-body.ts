import type { H3Event } from 'h3'
import { AppError } from '#shared/constants/error-codes'
import { MAX_IMAGE_BYTES } from '#shared/constants/upload'

// Allow for multipart headers, boundaries and the purpose field at the image size limit.
const maxBodyBytes = MAX_IMAGE_BYTES + 64 * 1024

function rejectOversizedBody(event: H3Event): never {
  // Send the 413 before closing a connection with unread request bytes.
  event.node.res.shouldKeepAlive = false
  throw new AppError('IMAGE_TOO_LARGE')
}

export async function readUploadForm(event: H3Event) {
  const req = event.node?.req
  if (req) {
    if (Number(req.headers['content-length']) > maxBodyBytes) rejectOversizedBody(event)
    if (!req.headers['content-type']?.startsWith('multipart/form-data')) return

    const chunks: Buffer[] = []
    let size = 0
    // A normal for-await loop destroys the socket on early return, losing the 413.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.byteLength
      if (size > maxBodyBytes) rejectOversizedBody(event)
      chunks.push(chunk)
    }
    // H3 v1 reads this buffer before the Node stream, which is now exhausted.
    event._requestBody = Buffer.concat(chunks, size)
  }
  return readMultipartFormData(event)
}
