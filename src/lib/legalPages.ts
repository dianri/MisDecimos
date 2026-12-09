/**
 * Páginas legales públicas: /privacidad, /terminos y /eliminar-cuenta (accesibles con y sin sesión).
 * Los términos reutilizan el mismo texto que se acepta al entrar (termsAndConditions.ts).
 */
import {
  CURRENT_TERMS_VERSION,
  TERMS_AND_CONDITIONS_SECTIONS,
  TERMS_AND_CONDITIONS_TITLE,
  type TermsSection,
} from './termsAndConditions.ts'

export type LegalPageKind = 'privacidad' | 'terminos' | 'eliminar-cuenta'

export const LEGAL_CONTACT_EMAIL = 'privacidad@misdecimos.es'
export const PRIVACY_POLICY_VERSION = '2026-12-v1'
export const LEGAL_LAST_UPDATED = '4 de diciembre de 2026'
/** v1.39.2: los Términos (versión 2026-12-v2) se actualizaron después que la privacidad. */
export const TERMS_LAST_UPDATED = '9 de diciembre de 2026'

export const LEGAL_PATHS: Record<LegalPageKind, string> = {
  privacidad: '/privacidad',
  terminos: '/terminos',
  'eliminar-cuenta': '/eliminar-cuenta',
}

/** Página legal que corresponde a una ruta, o null si no es una página legal. */
export function getLegalPageFromPath(pathname: string | null | undefined): LegalPageKind | null {
  const clean = String(pathname ?? '').toLowerCase().replace(/\/+$/, '') || '/'
  if (clean === '/privacidad' || clean === '/politica-de-privacidad') return 'privacidad'
  if (clean === '/terminos' || clean === '/terminos-y-condiciones') return 'terminos'
  if (clean === '/eliminar-cuenta' || clean === '/borrar-cuenta') return 'eliminar-cuenta'
  return null
}

export const PRIVACY_POLICY_TITLE = 'Política de Privacidad'

export const PRIVACY_POLICY_SECTIONS: TermsSection[] = [
  {
    id: 'responsable',
    title: '1. Responsable del tratamiento',
    body: `El responsable de los datos tratados en MisDécimos (https://www.misdecimos.es) es el titular del servicio. Para cualquier consulta sobre privacidad o para ejercer tus derechos puedes escribir a ${LEGAL_CONTACT_EMAIL}.`,
  },
  {
    id: 'datos',
    title: '2. Qué datos tratamos',
    body: 'Datos de cuenta: correo electrónico y, si entras con Google, el nombre, el correo y la foto de perfil que Google comparte con tu autorización. Datos que tú añades: nombre visible, foto de perfil, décimos (número, sorteo, fotografía del anverso), participaciones, notas privadas y, si decides firmar el acuerdo, la firma táctil, el DNI/NIE o los datos del certificado digital. Datos técnicos: registros de actividad necesarios para la trazabilidad de las participaciones y, si activas las notificaciones, el identificador de suscripción de tu dispositivo. Si te apuntas como tester de la app Android en https://www.misdecimos.es/testers, guardamos el correo y el nombre que indiques solo para invitarte a la prueba de Google Play; puedes pedir que los borremos en cualquier momento. Si nos escribes desde la pantalla de Ayuda de la app, guardamos tu mensaje junto con tu nombre visible, tu correo y la versión de la app solo para responderte.',
  },
  {
    id: 'finalidades',
    title: '3. Para qué los usamos',
    body: 'Para identificarte e iniciar sesión, gestionar tus décimos y las participaciones que compartes o recibes, comprobar los premios, enviarte avisos sobre tus décimos, generar los documentos de custodia que solicites y mantener un registro de auditoría que proteja a todas las partes. No vendemos tus datos ni los usamos para elaborar perfiles comerciales.',
  },
  {
    id: 'base-legal',
    title: '4. Base legal',
    body: 'La ejecución del servicio que solicitas al registrarte y aceptar los Términos y Condiciones (art. 6.1.b RGPD), tu consentimiento para funciones opcionales como las notificaciones o el inicio de sesión con Google (art. 6.1.a RGPD) y el interés legítimo en mantener la seguridad y la trazabilidad del servicio (art. 6.1.f RGPD).',
  },
  {
    id: 'compartir',
    title: '5. Con quién se comparten',
    body: 'Las personas con las que compartes un décimo ven tu nombre visible, tu foto y tu participación en ese décimo. Para prestar el servicio usamos proveedores que tratan los datos por nuestra cuenta: Supabase (base de datos, autenticación y almacenamiento), Vercel (alojamiento web), Resend (envío de correos de acceso), Google (solo si eliges entrar con Google) y los servicios de notificaciones push de tu navegador. Algunos pueden tratar datos fuera del Espacio Económico Europeo con las garantías adecuadas (cláusulas contractuales tipo de la Comisión Europea). Las fuentes de resultados de lotería no reciben datos personales.',
  },
  {
    id: 'conservacion',
    title: '6. Cuánto tiempo los conservamos',
    body: 'Mientras mantengas tu cuenta. Si la eliminas, borraremos tus datos salvo los que deban conservarse por obligación legal o para la defensa de derechos de las partes de una participación (por ejemplo, el registro de auditoría de un décimo compartido), que se conservarán bloqueados durante los plazos legales.',
  },
  {
    id: 'derechos',
    title: '7. Tus derechos',
    body: `Puedes ejercer los derechos de acceso, rectificación, supresión (para eliminar tu cuenta sigue los pasos de https://www.misdecimos.es/eliminar-cuenta), oposición, limitación del tratamiento y portabilidad escribiendo a ${LEGAL_CONTACT_EMAIL}, y retirar en cualquier momento los consentimientos que hayas dado. Si consideras que no hemos atendido tu solicitud, puedes reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).`,
  },
  {
    id: 'almacenamiento-local',
    title: '8. Almacenamiento en tu dispositivo',
    body: 'La aplicación guarda en tu navegador lo imprescindible para funcionar: la sesión iniciada, tus preferencias (tema, aceptación de los términos) y, si lo activas, la configuración del bloqueo con huella o código de 4 dígitos, que nunca sale de tu dispositivo. No usamos cookies publicitarias ni de seguimiento. Si en el futuro se incorpora publicidad, esta política se actualizará y se pedirá tu consentimiento cuando sea necesario.',
  },
  {
    id: 'seguridad',
    title: '9. Seguridad y menores',
    body: 'Aplicamos medidas técnicas y organizativas para proteger tus datos (conexiones cifradas, control de acceso por usuario y registros inmutables). El servicio está reservado a mayores de 18 años; no tratamos conscientemente datos de menores.',
  },
  {
    id: 'cambios',
    title: '10. Cambios en esta política',
    body: 'Podemos actualizar esta política por motivos legales o funcionales. Publicaremos la nueva versión en esta página indicando la fecha de actualización y, si el cambio es relevante, te lo comunicaremos en la aplicación.',
  },
]

export const ACCOUNT_DELETION_TITLE = 'Eliminar tu cuenta de Mis Décimos'
export const ACCOUNT_DELETION_VERSION = '2026-12-v1'
/** Plazo máximo (días) para atender una solicitud de eliminación (RGPD: un mes). */
export const ACCOUNT_DELETION_MAX_DAYS = 30
export const ACCOUNT_DELETION_SUBJECT = 'Solicitud de eliminación de cuenta - Mis Décimos'

export const ACCOUNT_DELETION_SECTIONS: TermsSection[] = [
  {
    id: 'como',
    title: '1. Cómo solicitarlo',
    body: `Desde la app Mis Décimos: entra en Perfil y pulsa «Eliminar mi cuenta» y después «Solicitar la eliminación». Se abrirá un correo ya preparado a ${LEGAL_CONTACT_EMAIL}; envíalo sin cambiar el asunto. Si no puedes entrar en la app, escribe tú mismo a ${LEGAL_CONTACT_EMAIL} desde el correo con el que usas Mis Décimos, con el asunto «${ACCOUNT_DELETION_SUBJECT}».`,
  },
  {
    id: 'plazo',
    title: '2. Qué pasa después',
    body: `Comprobaremos que la solicitud viene del correo de la cuenta y la eliminaremos en un plazo máximo de ${ACCOUNT_DELETION_MAX_DAYS} días. Te confirmaremos por correo cuando esté hecho. Desde ese momento no podrás volver a entrar con esa cuenta; si más adelante quieres usar la app, tendrás que registrarte de nuevo.`,
  },
  {
    id: 'se-borra',
    title: '3. Datos que se eliminan',
    body: 'Tu cuenta y tus datos de acceso; tu perfil (nombre visible, foto, teléfono y correo); los décimos que tienes guardados y que no compartes con nadie, con sus fotos; tus notas privadas; tus suscripciones a notificaciones y tus avisos; y las invitaciones pendientes que hayas enviado o recibido.',
  },
  {
    id: 'se-conserva',
    title: '4. Datos que se conservan y durante cuánto tiempo',
    body: 'Si participas en un décimo compartido con otras personas, se conservan, bloqueados y sin uso para otros fines, los datos necesarios para proteger a las demás partes: tu porcentaje en ese décimo, el registro de auditoría, los premios cobrados y, si firmaste la custodia, la firma, el DNI/NIE o el certificado y el documento generado. Se guardan durante el plazo de prescripción de las acciones legales que puedan derivarse (hasta 5 años desde el sorteo) y después se eliminan. En la app, el resto de participantes dejarán de ver tu foto y tu nombre se sustituirá por «Usuario eliminado».',
  },
  {
    id: 'parcial',
    title: '5. Eliminar solo algunos datos',
    body: `Sin eliminar la cuenta puedes borrar tú mismo tu foto de perfil y tus décimos archivados desde Perfil, y tus notas desde cada décimo. Para cualquier otro dato, escribe a ${LEGAL_CONTACT_EMAIL} indicando qué quieres eliminar.`,
  },
]

/** Enlace `mailto:` con la solicitud de eliminación ya redactada. */
export function buildAccountDeletionMailto(accountEmail?: string | null): string {
  const email = String(accountEmail ?? '').trim()
  const body = [
    'Hola:',
    '',
    'Solicito la eliminación de mi cuenta de Mis Décimos y de los datos asociados.',
    email ? `Correo de la cuenta: ${email}` : 'Correo de la cuenta: (indícalo aquí)',
    '',
    'Gracias.',
  ].join('\n')
  return `mailto:${LEGAL_CONTACT_EMAIL}?subject=${encodeURIComponent(ACCOUNT_DELETION_SUBJECT)}&body=${encodeURIComponent(body)}`
}

export interface LegalPageContent {
  kind: LegalPageKind
  title: string
  version: string
  lastUpdated: string
  sections: TermsSection[]
}

export function getLegalPageContent(kind: LegalPageKind): LegalPageContent {
  if (kind === 'eliminar-cuenta') {
    return { kind, title: ACCOUNT_DELETION_TITLE, version: ACCOUNT_DELETION_VERSION, lastUpdated: LEGAL_LAST_UPDATED, sections: ACCOUNT_DELETION_SECTIONS }
  }
  return kind === 'privacidad'
    ? { kind, title: PRIVACY_POLICY_TITLE, version: PRIVACY_POLICY_VERSION, lastUpdated: LEGAL_LAST_UPDATED, sections: PRIVACY_POLICY_SECTIONS }
    : {
        kind,
        title: TERMS_AND_CONDITIONS_TITLE,
        version: CURRENT_TERMS_VERSION,
        lastUpdated: TERMS_LAST_UPDATED,
        sections: TERMS_AND_CONDITIONS_SECTIONS,
      }
}
