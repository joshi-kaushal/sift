import { useEffect, useState } from 'react'
import { Expand, FileImage } from 'lucide-react'
import type { PhotoPreview } from '@sift/shared'

export function PhotoButton({
  preview,
  online,
  open,
}: {
  preview?: PhotoPreview
  online: boolean
  open: () => void
}) {
  const jpeg = preview?.jpeg
  const [src, show] = useState<string>()
  const [failed, fail] = useState<string>()
  useEffect(() => {
    if (!jpeg || failed === jpeg) return
    const bytes = Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
    show(url)
    return () => URL.revokeObjectURL(url)
  }, [jpeg, failed])

  if (!preview || jpeg === failed)
    return (
      <button className="open-photo" disabled={!online} onClick={open}>
        <FileImage size={20} /> View photo
      </button>
    )
  const { width, height } = preview
  return (
    <button
      className="photo-preview"
      aria-label="View photo"
      disabled={!online}
      onClick={open}
      style={{ aspectRatio: width + '/' + height }}
    >
      {src && (
        <img
          src={src}
          loading="lazy"
          width={width}
          height={height}
          alt="Photo preview"
          onError={() => fail(jpeg)}
        />
      )}
      <Expand aria-hidden="true" size={24} />
    </button>
  )
}
