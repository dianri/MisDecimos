import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildScannedPhotoStoragePath,
  canReplaceCertificationPhoto,
  extractSha256FromScannedPhotoName,
} from '../scannedPhotoHelper.ts'

test('scannedPhotoHelper - genera ruta en ticket-certifications y extrae SHA-256 del nombre', () => {
  const sha = 'a'.repeat(64)
  const path = buildScannedPhotoStoragePath('user-1', 'ticket-2', sha, 1700000000000)

  assert.equal(path, `user-1/ticket-2/anverso-scan-1700000000000-${sha}.jpg`)

  const fileName = path.split('/').pop() || ''
  assert.equal(extractSha256FromScannedPhotoName(fileName), sha)
  assert.equal(extractSha256FromScannedPhotoName('anverso-123.jpg'), null)
})

test('canReplaceCertificationPhoto - permite reemplazar al propietario antes de certificar digitalmente', () => {
  assert.equal(
    canReplaceCertificationPhoto({ isDigitallyCertified: false, isOwner: true }),
    true
  )
  assert.equal(
    canReplaceCertificationPhoto({ isDigitallyCertified: true, isOwner: true }),
    false
  )
  assert.equal(
    canReplaceCertificationPhoto({ isDigitallyCertified: false, isOwner: false }),
    false
  )
})
