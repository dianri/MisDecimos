export const CURRENT_TERMS_VERSION = '2026-12-v1'

/** Aviso breve de no responsabilidad que se muestra en Acuerdo y en Ayuda (detalle en el punto 6 de los Términos). */
export const USAGE_DISCLAIMER =
  'Mis Décimos es una herramienta de organización: no vende lotería, no es una app oficial ni certifica nada. El acuerdo es privado entre los participantes, y el cobro y reparto del premio corre a cargo de quien tiene el décimo. Confirma siempre el resultado con la lista oficial.'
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
    title: '3. Custodia del décimo físico y acuerdo entre participantes',
    body: 'El usuario registrador actúa como depositario físico del décimo original. La sección «Acuerdo» permite dejar constancia privada entre los participantes mediante un registro de actividad, la foto del décimo (SHA-256), firma táctil en pantalla o firma con certificado digital (AutoFirma / certificado .p12). MisDécimos no es una entidad certificadora ni da fe pública: el acuerdo es un documento privado entre los intervinientes.',
  },
  {
    id: 'premios',
    title: '4. Comprobación de premios y obligaciones fiscales',
    body: 'Los resultados mostrados proceden de fuentes informativas oficiales y tienen carácter orientativo; el único escrutinio vinculante es la lista oficial de SELAE. Cada beneficiario es responsable de sus obligaciones tributarias conforme a la Ley 16/2012 (exención de los primeros 40.000 € y retención del 20 % sobre el exceso).',
  },
  {
    id: 'datos',
    title: '5. Protección de datos personales (RGPD / LOPDGDD)',
    body: 'Los datos identificativos (correo electrónico, nombre visible, avatar, trazos de la firma táctil o metadatos de certificados X.509) se tratan exclusivamente para autenticar tu cuenta, mantener la trazabilidad de participaciones y generar los documentos del acuerdo solicitados por el usuario, conforme al RGPD (UE) 2016/679 y la LOPDGDD 3/2018.',
  },
  {
    id: 'responsabilidad',
    title: '6. Limitación de responsabilidad y disponibilidad',
    body: 'MisDécimos es una herramienta gratuita de organización que se ofrece «tal cual». No vende lotería, no es una aplicación oficial de Loterías y Apuestas del Estado y no interviene en el cobro ni en el reparto del dinero. El uso de la app es responsabilidad de cada usuario: MisDécimos no responde de los acuerdos entre participantes, del cobro o reparto de premios, de la pérdida o deterioro del décimo físico, de errores en los resultados mostrados (confirma siempre con la lista oficial), ni de interrupciones de red, proveedores externos o notificaciones.',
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
