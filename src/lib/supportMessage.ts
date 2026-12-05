import { sanitizeText } from './sanitize.ts'

/** Ruta de la pantalla de ayuda, preguntas frecuentes y contacto. */
export const HELP_PAGE_PATH = '/ayuda'

/** Correo de contacto general (lo reenvía el dominio al propietario). */
export const SUPPORT_CONTACT_EMAIL = 'soporte@misdecimos.es'

export const SUPPORT_SUBJECT_MIN_LENGTH = 3
export const SUPPORT_SUBJECT_MAX_LENGTH = 100
export const SUPPORT_MESSAGE_MIN_LENGTH = 10
export const SUPPORT_MESSAGE_MAX_LENGTH = 2000
/** Límites de envío por usuario (los aplica la Edge Function support-message). */
export const SUPPORT_MAX_PER_HOUR = 3
export const SUPPORT_MAX_PER_DAY = 10

export type SupportCategory = 'duda' | 'sugerencia' | 'error' | 'otro'

export const SUPPORT_CATEGORIES: ReadonlyArray<{ id: SupportCategory; label: string }> = [
  { id: 'duda', label: 'Duda' },
  { id: 'sugerencia', label: 'Sugerencia' },
  { id: 'error', label: 'Algo no funciona' },
  { id: 'otro', label: 'Otro' },
]

export function isHelpPagePath(pathname: string | null | undefined): boolean {
  const clean = String(pathname ?? '').toLowerCase().replace(/\/+$/, '') || '/'
  return clean === '/ayuda' || clean === '/soporte' || clean === '/contacto'
}

export interface SupportMessageInput {
  category: string
  subject: string
  message: string
}

export type SupportMessageValidation =
  | { ok: true; category: SupportCategory; subject: string; message: string }
  | { ok: false; error: string }

/** Saneado multilínea: conserva saltos de línea (máx. 2 seguidos) y quita etiquetas y caracteres de control. */
export function sanitizeMultilineText(input: string | null | undefined, maxLength: number): string {
  const lines = String(input ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => sanitizeText(line))
  const joined = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return joined.length > maxLength ? joined.substring(0, maxLength).trim() : joined
}

/** Valida y normaliza el mensaje (la Edge Function repite la misma validación en el servidor). */
export function validateSupportMessage(input: SupportMessageInput): SupportMessageValidation {
  const category = SUPPORT_CATEGORIES.find((c) => c.id === input.category)?.id
  if (!category) return { ok: false, error: 'Elige un tipo de mensaje.' }
  const subject = sanitizeText(String(input.subject ?? '').replace(/[\r\n\t]+/g, ' '), SUPPORT_SUBJECT_MAX_LENGTH)
  if (subject.length < SUPPORT_SUBJECT_MIN_LENGTH) {
    return { ok: false, error: `El asunto debe tener al menos ${SUPPORT_SUBJECT_MIN_LENGTH} caracteres.` }
  }
  const message = sanitizeMultilineText(input.message, SUPPORT_MESSAGE_MAX_LENGTH)
  if (message.length < SUPPORT_MESSAGE_MIN_LENGTH) {
    return { ok: false, error: `El mensaje debe tener al menos ${SUPPORT_MESSAGE_MIN_LENGTH} caracteres.` }
  }
  return { ok: true, category, subject, message }
}

export interface FaqItem {
  id: string
  question: string
  answer: string
}

/** Texto de entrada de «Ayuda y contacto» (v1.34.0). */
export const HELP_INTRO_TEXT =
  'Consulta primero las preguntas frecuentes para resolver dudas habituales. Si necesitas algo más o quieres proponer una mejora, envíame un mensaje desde el formulario y te responderé por correo.'

/** Ruta del perfil: «Ayuda y contacto» vuelve aquí (v1.34.0). */
export const PROFILE_PATH = '/perfil'

/** Preguntas frecuentes de la pantalla de ayuda. */
export const HELP_FAQ: ReadonlyArray<FaqItem> = [
  {
    id: 'que-es',
    question: '¿Qué es Mis Décimos?',
    answer:
      'Es una herramienta gratuita de organización para llevar el control de tus décimos, repartir partes con familia o amigos y consultar resultados. No vende lotería, no es una aplicación oficial ni emite certificaciones: el décimo físico sigue siendo el único documento válido para cobrar, y el cobro y reparto del premio son un acuerdo privado entre participantes a cargo de quien tenga el décimo. Comprueba siempre los resultados en la lista oficial.',
  },
  {
    id: 'anadir',
    question: '¿Cómo añado un décimo?',
    answer:
      'En «Décimos» pulsa el botón de añadir y escanea el código de barras del décimo con la cámara, o escribe el número, la serie y la fracción a mano. Puedes guardar varios décimos del mismo número en un solo registro.',
  },
  {
    id: 'compartir',
    question: '¿Cómo comparto un décimo con otras personas?',
    answer:
      'Abre el décimo, ve a «Reparto» y crea una participación (un porcentaje o partes iguales). Envíala por WhatsApp (con el enlace) o copia el código de 6 dígitos y mándalo por otra vía. La otra persona la acepta con el enlace o, desde «Añadir», con «Usar código». Hasta que la acepta puedes cancelarla y recuperar tu porcentaje.',
  },
  {
    id: 'premios',
    question: '¿Cómo sé si me ha tocado?',
    answer:
      'Cuando empieza el sorteo pulsa «Comprobar sorteo» en el décimo. La app consulta los resultados publicados y te dice el premio y lo que le corresponde a cada participación. Antes de la hora oficial del sorteo no se puede comprobar. Confirma siempre el resultado con la lista oficial antes de cobrar.',
  },
  {
    id: 'cobro',
    question: '¿Quién cobra el premio?',
    answer:
      'Lo cobra quien tiene el décimo en papel (el depositario). Después reparte el dinero y cada participante confirma en la app que ha recibido su parte; cuando todos lo confirman, el décimo queda como liquidado.',
  },
  {
    id: 'firmar',
    question: '¿Para qué sirve la sección «Acuerdo»?',
    answer:
      'Deja constancia por escrito de quién guarda el décimo y qué porcentaje tiene cada uno. Se puede firmar con el dedo en la pantalla (firma táctil) o con certificado digital, y descargar un documento PDF con todas las firmas. Es un acuerdo privado entre vosotros: la app no certifica ni garantiza nada.',
  },
  {
    id: 'avisos',
    question: 'No me llegan los avisos',
    answer:
      'Activa las notificaciones en Perfil y acepta el permiso del navegador o del móvil. En iPhone primero tienes que añadir la web a la pantalla de inicio (Safari → Compartir → «Añadir a pantalla de inicio») y abrirla desde ese icono.',
  },
  {
    id: 'iphone',
    question: '¿Hay app para iPhone?',
    answer:
      'Todavía no hay app nativa para iPhone, pero puedes usar la web www.misdecimos.es en Safari e instalarla en la pantalla de inicio para usarla como una app. En Android puedes probar la app de Google Play desde la página de testers.',
  },
  {
    id: 'privacidad',
    question: '¿Quién ve mis datos?',
    answer:
      'Solo tú y las personas con las que compartes cada décimo ven ese décimo. Tu correo y tu teléfono no se muestran a los demás. Puedes leer la Política de Privacidad completa en el enlace de abajo.',
  },
  {
    id: 'borrar',
    question: '¿Cómo borro mi cuenta?',
    answer:
      'En Perfil entra en «Cuenta», pulsa «Eliminar mi cuenta» y después «Solicitar la eliminación». Se abrirá un correo ya preparado; envíalo sin cambiar el asunto.',
  },
]
