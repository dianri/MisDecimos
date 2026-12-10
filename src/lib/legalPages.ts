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
export const PRIVACY_POLICY_VERSION = '2026-12-v3'
/** v1.41.0: Política de Privacidad 2026-12-v3 (la eliminación de cuenta se actualizó el 9 dic). */
export const LEGAL_LAST_UPDATED = '10 de diciembre de 2026'
/** v1.41.0: Términos versión 2026-12-v3. */
export const TERMS_LAST_UPDATED = '10 de diciembre de 2026'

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

// v1.41.0: texto facilitado por el propietario (versión 2026-12-v3, 10 dic 2026).
export const PRIVACY_POLICY_SECTIONS: TermsSection[] = [
  {
    id: "responsable",
    title: "1. Responsable del tratamiento",
    body: [
      "El responsable del tratamiento de los datos personales recabados a través de Mis Décimos (tanto en su versión web/PWA en https://www.misdecimos.es como en sus aplicaciones móviles asociadas, incluida la app para Android en Google Play) es el desarrollador y responsable del servicio Mis Décimos. Para cualquier consulta relacionada con la privacidad, el funcionamiento del servicio o el ejercicio de tus derechos, puedes ponerte en contacto a través de privacidad@misdecimos.es.",
    ].join('\n\n'),
  },
  {
    id: "datos",
    title: "2. Qué datos tratamos y cómo se obtienen",
    body: [
      "Datos de cuenta y acceso: correo electrónico, identificadores de autenticación o credenciales/códigos de acceso según el método empleado (cuenta de Google, acceso con usuario y código al correo o contraseña), así como el nombre, correo y foto de perfil que Google comparta si eliges iniciar sesión con Google.",
      "Datos que introduces o generas en la aplicación: nombre visible, foto de perfil, datos de décimos o boletos (número, sorteo, imágenes asociadas), participaciones, notas privadas, estados y registros de actividad/auditoría.",
      "Datos de acuerdos y firmas: cuando utilizas la sección «Acuerdo», se tratan los datos necesarios para dejar constancia privada entre participantes y generar el PDF descargable en tu dispositivo: en firma táctil, el DNI/NIE que indiques, la imagen de la firma y su huella SHA-256; en firma con certificado digital a través de AutoFirma, la firma resultante, el DNI/NIE, nombre, emisor y número de serie extraídos del certificado y los eventos asociados (tras la validación correspondiente), sin que en ningún caso se almacene la clave privada del certificado.",
      "Comunicaciones, pruebas y notificaciones: si activas notificaciones push, el identificador de suscripción de tu dispositivo; si solicitas acceso como tester de Android, el correo y nombre facilitados para la invitación; si escribes desde Ayuda o contacto, el contenido del mensaje, tu nombre visible, correo y versión de la aplicación.",
    ].join('\n\n'),
  },
  {
    id: "finalidades",
    title: "3. Finalidades del tratamiento",
    body: [
      "Tratamos tus datos para: (a) crear y gestionar tu cuenta e iniciar sesión; (b) permitir el registro de décimos, invitaciones, cuotas, renuncias, archivo, comprobación orientativa de resultados y trazabilidad/auditoría entre participantes; (c) generar los documentos PDF que solicites en tu dispositivo y registrar los eventos de firma correspondientes; (d) enviarte avisos o notificaciones solicitadas y responder a tus consultas; y (e) mantener la seguridad, integridad y funcionamiento del servicio, así como cumplir obligaciones legales. No vendemos tus datos personales ni los empleamos para elaborar perfiles comerciales propios.",
    ].join('\n\n'),
  },
  {
    id: "base-legal",
    title: "4. Base jurídica",
    body: [
      "Ejecución del servicio (art. 6.1.b RGPD): para prestar las funciones de cuenta, registro, participaciones, trazabilidad y generación de documentos solicitadas.",
      "Consentimiento (art. 6.1.a RGPD): para funciones o canales opcionales como el inicio de sesión con Google, las notificaciones push, la inscripción como tester o el tratamiento de cookies/tecnologías no técnicas cuando resulte exigible.",
      "Interés legítimo (art. 6.1.f RGPD): para garantizar la seguridad técnica, prevenir abusos o fraudes y proteger la integridad y trazabilidad de los décimos compartidos entre participantes (incluyendo el aplazamiento de la baja cuando existan décimos compartidos pendientes de sorteo o reparto de premios, o la conservación bloqueada de registros compartidos para la defensa de derechos de las partes).",
      "Obligación legal (art. 6.1.c RGPD): cuando sea preciso atender requerimientos de autoridades o deberes legales aplicables.",
    ].join('\n\n'),
  },
  {
    id: "compartir",
    title: "5. Destinatarios, control de acceso y transferencias internacionales",
    body: [
      "En los décimos compartidos, los demás participantes ven la información vinculada al reparto (como nombre visible, foto, participación y eventos/firmas del acuerdo según corresponda). El acceso a los registros y certificaciones en la base de datos está restringido mediante políticas de control de acceso (RLS) a los participantes vinculados y a las funciones de servidor autorizadas.",
      "Contamos con proveedores que actúan como encargados del tratamiento o prestadores técnicos necesarios para el servicio: Supabase (base de datos, autenticación y almacenamiento), Vercel (alojamiento web), Resend (envío de correos de acceso/comunicaciones), Google (si utilizas inicio de sesión con Google o a través de los servicios de distribución y notificaciones asociados a Google Play/Android) y los servicios de notificaciones push del navegador o dispositivo, así como, cuando corresponda, proveedores de publicidad o comprobación de resultados (sin cesión de datos personales a las fuentes de resultados). Algunos proveedores pueden tratar datos fuera del Espacio Económico Europeo bajo mecanismos válidos como Cláusulas Contractuales Tipo de la Comisión Europea u otras garantías adecuadas.",
    ].join('\n\n'),
  },
  {
    id: "conservacion",
    title: "6. Conservación, bloqueo, eliminación de cuenta y purga a los 5 años",
    body: [
      "Conservamos los datos mientras mantengas activa tu cuenta y resulten necesarios para las finalidades descritas.",
      "Eliminación de cuenta: puedes solicitarla desde Perfil → Cuenta → «Eliminar mi cuenta» (o escribiendo a privacidad@misdecimos.es si no puedes acceder). Si tienes décimos compartidos sin sortear o con premios pendientes de repartir, la eliminación se aplaza automáticamente (revisándose periódicamente) hasta que concluyan, para proteger a las demás partes; mientras tanto puedes seguir usando la app o cancelar la solicitud.",
      "¿Qué ocurre al completarse la baja?: se eliminan o desactivan tus datos de acceso y perfil (correo, teléfono y foto), décimos no compartidos, notas, avisos, suscripciones push, mensajes de ayuda e invitaciones pendientes. En los décimos compartidos (incluso si eras el propietario), se conservan de forma bloqueada y restringida —para proteger la trazabilidad y los derechos de los demás partícipes— tu nombre tal como figuraba, tu participación, auditoría, cobros, firmas y datos de DNI/certificado, quedando correo y teléfono apartados únicamente para posibles requerimientos legales.",
      "Purga a los 5 años: transcurridos 5 años desde el último sorteo vinculante, se purgan automáticamente los datos conservados de los décimos compartidos y el nombre pasa a mostrarse como «Usuario eliminado», salvo lo que deba conservarse por imperativo legal.",
    ].join('\n\n'),
  },
  {
    id: "derechos",
    title: "7. Tus derechos",
    body: [
      "Puedes ejercer los derechos de acceso, rectificación, supresión, oposición, limitación del tratamiento y portabilidad, así como retirar tu consentimiento en cualquier momento, escribiendo a privacidad@misdecimos.es (y consultando las instrucciones de baja en https://www.misdecimos.es/eliminar-cuenta). También tienes derecho a presentar una reclamación ante la Agencia Española de Protección de Datos (www.aepd.es).",
    ].join('\n\n'),
  },
  {
    id: "dispositivo",
    title: "8. Almacenamiento en tu dispositivo, PWA, app móvil y publicidad",
    body: [
      "La aplicación (tanto en su versión web/PWA como en su versión móvil) utiliza almacenamiento local y caché en tu dispositivo para funcionar (sesión iniciada, preferencias como el tema o la aceptación de textos legales y, si lo activas, la configuración local de bloqueo por huella o código de 4 dígitos, que permanece en tu dispositivo). Asimismo, dado que la aplicación incluye publicidad, pueden emplearse tecnologías de almacenamiento o identificadores vinculados a la sesión, el funcionamiento técnico o la publicidad conforme a lo indicado en la información/política de cookies y almacenamiento aplicable y, cuando sea exigible por ley, previo tu consentimiento.",
    ].join('\n\n'),
  },
  {
    id: "seguridad",
    title: "9. Seguridad, edad mínima y actualizaciones",
    body: [
      "Aplicamos medidas técnicas y organizativas acordes al riesgo (cifrado en tránsito, control de acceso por usuario/recurso, validación en servidor y registros de auditoría), sin que ningún sistema conectado a internet ofrezca seguridad absoluta. El servicio está destinado exclusivamente a mayores de 18 años. Actualizaremos esta Política cuando sea necesario por cambios legales, técnicos o funcionales, indicando siempre la fecha de la última revisión.",
    ].join('\n\n'),
  },
]

export const ACCOUNT_DELETION_TITLE = 'Eliminar tu cuenta de Mis Décimos'
export const ACCOUNT_DELETION_VERSION = '2026-12-v2'
/** Plazo máximo (días) para atender una solicitud de eliminación (RGPD: un mes). */
export const ACCOUNT_DELETION_MAX_DAYS = 30
export const ACCOUNT_DELETION_SUBJECT = 'Solicitud de eliminación de cuenta - Mis Décimos'

export const ACCOUNT_DELETION_SECTIONS: TermsSection[] = [
  {
    id: 'como',
    title: '1. Cómo eliminarla',
    body: `Desde la app Mis Décimos: entra en Perfil → Cuenta, pulsa «Eliminar mi cuenta», escribe ELIMINAR y confirma. No hace falta escribirnos. Si no puedes entrar en la app, escribe a ${LEGAL_CONTACT_EMAIL} desde el correo con el que usas Mis Décimos, con el asunto «${ACCOUNT_DELETION_SUBJECT}», y la eliminaremos en un plazo máximo de ${ACCOUNT_DELETION_MAX_DAYS} días con las mismas reglas.`,
  },
  {
    id: 'plazo',
    title: '2. Cuándo se elimina',
    body: 'Si no tienes décimos compartidos pendientes, al momento. Si tienes algún décimo compartido cuyo sorteo aún no se ha celebrado o con un premio sin repartir, la eliminación se aplaza y se completa sola cuando termine: esos datos son necesarios para que las demás personas puedan reclamar su parte (artículo 17.3.e del RGPD). Mientras tanto puedes seguir usando la app o cancelar la solicitud. Una vez eliminada no podrás volver a entrar con esa cuenta; si más adelante quieres usar la app, tendrás que registrarte de nuevo.',
  },
  {
    id: 'avisos',
    title: '3. Aviso a las demás personas',
    body: 'Cuando pides la eliminación y cuando se completa, avisamos en la app a las personas con las que compartes décimos, para que sepan que su participación y el acuerdo siguen vigentes y puedan descargar el PDF del acuerdo.',
  },
  {
    id: 'se-borra',
    title: '4. Datos que se eliminan',
    body: 'Tu acceso (correo, inicio de sesión con Google y sesiones abiertas); tu correo, teléfono y foto de perfil; los décimos que tienes guardados y que no compartes con nadie, con sus fotos; tus notas privadas; tus avisos y suscripciones a notificaciones; tus mensajes de ayuda; y las invitaciones pendientes que hayas enviado.',
  },
  {
    id: 'se-conserva',
    title: '5. Datos que se conservan y durante cuánto tiempo',
    body: 'En los décimos compartidos con otras personas se conservan, bloqueados y sin uso para otros fines, los datos necesarios para protegerlas: tu nombre tal como figuraba, tu participación, el registro de auditoría, los cobros y, si firmaste el acuerdo, la firma, el DNI/NIE o el certificado. Tu correo y tu teléfono se guardan aparte, bloqueados y solo accesibles por el responsable ante un requerimiento legal. Todo ello se conserva durante el plazo de prescripción de las acciones legales (hasta 5 años desde el último sorteo) y después se borra automáticamente; tu nombre pasa a mostrarse como «Usuario eliminado».',
  },
  {
    id: 'parcial',
    title: '6. Eliminar solo algunos datos',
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
