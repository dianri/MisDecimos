export const CURRENT_TERMS_VERSION = '2026-11-v1'
export const TERMS_AND_CONDITIONS_TITLE = 'Términos y Condiciones de Uso'
export const TERMS_ACCEPTED_STORAGE_KEY = 'misdecimos_terms_accepted_version'

export interface TermsSection {
  id: string
  title: string
  body: string
}

export const TERMS_AND_CONDITIONS_SECTIONS: TermsSection[] = [
  {
    id: 'objeto',
    title: '1. Objeto y naturaleza del servicio',
    body: 'MisDécimos es una plataforma tecnológica de gestión y trazabilidad privada para compartir participaciones de décimos de Lotería Nacional (sorteos extraordinarios de Navidad y El Niño). MisDécimos no es una administración de loterías, no vende boletos ni intermedia pagos de apuestas.',
  },
  {
    id: 'requisitos',
    title: '2. Requisitos de acceso y mayoría de edad (+18)',
    body: 'El acceso y uso de MisDécimos está estrictamente reservado a personas físicas mayores de 18 años con capacidad legal para contratar. Al aceptar estos Términos, declaras bajo tu responsabilidad cumplir con la mayoría de edad legal vigente.',
  },
  {
    id: 'custodia',
    title: '3. Custodia del décimo físico y validez de las participaciones',
    body: 'El usuario registrador actúa como depositario físico del décimo original. La plataforma facilita un registro de auditoría, prueba gráfica del anverso (SHA-256), firma manuscrita y certificación electrónica (AutoFirma / certificado .p12) como soporte probatorio entre los intervinientes.',
  },
  {
    id: 'premios',
    title: '4. Comprobación de premios y obligaciones fiscales',
    body: 'Los resultados mostrados proceden de fuentes informativas oficiales y tienen carácter orientativo; el único escrutinio vinculante es la lista oficial de SELAE. Cada beneficiario es responsable de sus obligaciones tributarias conforme a la Ley 16/2012 (exención de los primeros 40.000 € y retención del 20 % sobre el exceso).',
  },
  {
    id: 'datos',
    title: '5. Protección de datos personales (RGPD / LOPDGDD)',
    body: 'Los datos identificativos (correo electrónico, nombre visible, avatar, trazos manuscritos o metadatos de certificados X.509) se tratan exclusivamente para autenticar tu cuenta, mantener la trazabilidad de participaciones y generar los documentos legales solicitados por el usuario, conforme al RGPD (UE) 2016/679 y la LOPDGDD 3/2018.',
  },
  {
    id: 'responsabilidad',
    title: '6. Limitación de responsabilidad y disponibilidad',
    body: 'MisDécimos se ofrece en modalidad «tal cual» con las máximas garantías técnicas de integridad, pero no responde de la pérdida física del décimo custodiado por terceros, ni de interrupciones puntuales de red, proveedores externos o servicios de notificación push.',
  },
  {
    id: 'modificacion',
    title: '7. Modificación de los términos y legislación aplicable',
    body: 'MisDécimos podrá actualizar estos Términos y Condiciones cuando sea necesario por motivos legales o funcionales, solicitando nueva aceptación si cambia la versión vigente. Estos términos se rigen por la legislación española y los juzgados y tribunales competentes en España.',
  },
]

export function getLocalAcceptedTermsVersion(
  storage?: Pick<Storage, 'getItem'> | null
): string | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
    if (!store) return null
    return store.getItem(TERMS_ACCEPTED_STORAGE_KEY)
  } catch {
    return null
  }
}

export function saveLocalAcceptedTermsVersion(
  version: string = CURRENT_TERMS_VERSION,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
    if (!store) return
    store.setItem(TERMS_ACCEPTED_STORAGE_KEY, version)
  } catch {
    // ignorar errores de cuota/modo privado
  }
}

/**
 * Comprueba si el usuario tiene aceptada la versión vigente de Términos y Condiciones
 * ya sea en su perfil de Supabase (`profile.terms_version`) o en la preferencia local.
 */
export function hasAcceptedCurrentTerms(
  profile?: { terms_version?: string | null; terms_accepted_at?: string | null } | null,
  localAcceptedVersion?: string | null
): boolean {
  if (profile?.terms_version === CURRENT_TERMS_VERSION && Boolean(profile?.terms_accepted_at)) {
    return true
  }
  return localAcceptedVersion === CURRENT_TERMS_VERSION
}
