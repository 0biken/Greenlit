import { ApiError } from '../../api/client'
import { serverMessage, useOrgIdentity, usePicture } from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { ImagePicker } from '../../design/ImagePicker'

function explain(error: unknown) {
  if (!(error instanceof ApiError)) return undefined
  if (error.status === 429) return "You've changed pictures many times in the last hour. Try again later."
  // Only our own answers: a proxy's error page is not a reason anyone can read.
  return error.code ? (serverMessage(error) ?? undefined) : undefined
}

/** The organisation's logo. Owners and admins only; the server checks too. */
export function LogoPicker() {
  const { membership } = useOrg()
  const identity = useOrgIdentity()
  const picture = usePicture('logo')
  return (
    <ImagePicker
      title="Organisation logo"
      noun="logo"
      square
      name={membership.organisation.name}
      src={identity.data?.logo_url}
      onChoose={picture.save}
      onRemove={picture.remove}
      explain={explain}
    />
  )
}

/** Your own photo, in this organisation only. */
export function PhotoPicker() {
  const { me } = useOrg()
  const identity = useOrgIdentity()
  const picture = usePicture('photo')
  return (
    <ImagePicker
      title="Your photo"
      noun="photo"
      name={me.name || me.email}
      src={identity.data?.photo_url}
      onChoose={picture.save}
      onRemove={picture.remove}
      explain={explain}
    />
  )
}
