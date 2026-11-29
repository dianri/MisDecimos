export interface ScannedTicketPhoto {
  blob: Blob
  dataUrl: string
  sha256: string
}

/**
 * Calcula la huella SHA-256 hexadecimal (64 caracteres) de un Blob/File en cliente.
 */
export async function computeBlobSha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Construye la ruta canónica en el bucket privado `ticket-certifications`
 * para la fotografía capturada automáticamente durante el escaneo del décimo.
 */
export function buildScannedPhotoStoragePath(
  userId: string,
  ticketId: string,
  sha256: string,
  timestamp: number = Date.now()
): string {
  const cleanSha = sha256.trim().toLowerCase()
  return `${userId}/${ticketId}/anverso-scan-${timestamp}-${cleanSha}.jpg`
}

/**
 * Extrae la huella SHA-256 desde el nombre de archivo generado por el escáner.
 */
export function extractSha256FromScannedPhotoName(fileName: string): string | null {
  const match = String(fileName || '').match(/^anverso-scan-\d+-([a-f0-9]{64})\.[a-z0-9]+$/i)
  return match ? match[1].toLowerCase() : null
}

/**
 * Determina si el usuario puede repetir o sustituir la fotografía del anverso
 * en la pestaña Certificación Legal (permitido mientras no esté firmado digitalmente).
 */
export function canReplaceCertificationPhoto(params: {
  isDigitallyCertified: boolean
  isOwner: boolean
}): boolean {
  return !params.isDigitallyCertified && params.isOwner
}
