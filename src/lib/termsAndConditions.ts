export const CURRENT_TERMS_VERSION = '2026-12-v3'

/** Aviso breve de no responsabilidad que se muestra en Acuerdo y en Ayuda (detalle en el punto 7 de los Términos). */
export const USAGE_DISCLAIMER =
  'Mis Décimos es una herramienta de organización: no vende lotería, no es una app oficial ni certifica nada. El acuerdo es privado entre los participantes, y el cobro y reparto del premio corre a cargo de quien tiene el décimo. Confirma siempre el resultado con la lista oficial.'
export const TERMS_AND_CONDITIONS_TITLE = 'Términos y Condiciones de Uso'
export const TERMS_ACCEPTED_STORAGE_KEY = 'misdecimos_terms_accepted_version'

export interface TermsSection {
  id: string
  title: string
  body: string
}

// v1.41.0: texto facilitado por el propietario (versión 2026-12-v3, 10 dic 2026). Los párrafos se separan con «\n\n».
export const TERMS_AND_CONDITIONS_SECTIONS: TermsSection[] = [
  {
    id: "objeto",
    title: "1. Objeto, gratuidad y publicidad",
    body: [
      "Mis Décimos es una aplicación web progresiva (PWA) gratuita de organización, registro y trazabilidad privada concebida para que los usuarios anoten sus décimos o boletos de lotería, registren repartos o participaciones con otras personas y consulten resultados. Mis Décimos no es una administración de loterías, no vende, reserva ni distribuye lotería o apuestas, no actúa como depositario legal ni custodio de décimos o fondos y no intermedia en pagos, cobros ni transferencias entre usuarios.",
      "El acceso a la aplicación es gratuito para el usuario y el servicio se financia mediante la inserción de publicidad. La aparición de anuncios o contenidos patrocinados no supone recomendación, garantía ni vinculación de Mis Décimos con los productos, servicios o entidades anunciadas, ni modifica la naturaleza meramente organizativa de la aplicación.",
    ].join('\n\n'),
  },
  {
    id: "acceso",
    title: "2. Acceso, cuentas y uso aceptable",
    body: [
      "El acceso y uso de Mis Décimos están reservados exclusivamente a personas mayores de 18 años con plena capacidad legal para contratar. El acceso puede realizarse mediante cuenta de Google, identificación con usuario y código enviado al correo electrónico o mediante contraseña/credenciales, según las opciones habilitadas en cada momento.",
      "Eres responsable de mantener la confidencialidad y seguridad de tu correo electrónico, contraseña, sesión y dispositivos desde los que accedas, así como de la veracidad de los datos que indiques. Queda prohibido utilizar la aplicación para fines ilícitos, fraudes, suplantación de identidad, reventa comercial no autorizada, envío masivo o no deseado de invitaciones, extracción automatizada de datos (scraping), interferencias técnicas o cualquier uso que perjudique a terceros o al servicio. Mis Décimos podrá suspender o restringir cuentas ante usos indebidos o contrarios a estos Términos.",
    ].join('\n\n'),
  },
  {
    id: "decimo-fisico",
    title: "3. Décimo físico, invitaciones, renuncias, archivo y contingencias técnicas",
    body: [
      "El décimo físico original es el único documento válido para solicitar y cobrar premios conforme a la normativa vigente, y su tenencia, conservación y custodia física corresponden en todo caso a quien lo tenga en su poder. Registrar un décimo, enviar o aceptar una invitación de participación o marcar estados son funciones de organización y constancia privada entre los participantes, y no suponen garantía de pago, entrega del boleto ni cumplimiento por parte de terceros.",
      "Rechazo de invitaciones: Si se rechaza una invitación pendiente, pasa a estado rechazada, puede generarse una nueva invitación con ese porcentaje (o revertirse al propietario si el décimo ya se comprobó) y queda constancia en el registro cronológico, sin que otros partícipes accedan a invitaciones pendientes ni a sus códigos.",
      "Renuncia a participaciones: No es posible renunciar a una participación aceptada si el décimo está liquidado o tiene un premio pendiente de cobro; si la participación se firmó con certificado, la renuncia exige también firma. Al renunciar, la cuota pasa a 0 %, puede generarse una nueva invitación (o volver al propietario si ya se comprobó), se notifica al propietario y queda anotado en la auditoría, dejando el usuario de ver el décimo y manteniendo intactos los derechos, firmas e historial del resto de participantes.",
      "Archivo y no borrado en compartidos: En los décimos o participaciones compartidos no procede el borrado ordinario, sino el archivo para preservar la trazabilidad del reparto.",
      "Blindaje ante fallos o secuencias inesperadas: Al tratarse de un sistema digital y de una PWA, pueden producirse errores de software, fallos de red o sincronización, o secuencias inesperadas de eventos que provoquen la pérdida, alteración o eliminación accidental o no prevista de algún dato o registro. En tales supuestos, Mis Décimos no garantiza la recuperación íntegra de la información afectada ni asume responsabilidad por los perjuicios derivados de dicha incidencia técnica, más allá de procurar subsanar el fallo cuando sea detectado. Se recomienda a los usuarios descargar y conservar copia de sus PDFs y comprobantes relevantes.",
    ].join('\n\n'),
  },
  {
    id: "acuerdo",
    title: "4. Sección «Acuerdo», PDF descargable, firma táctil y AutoFirma",
    body: [
      "La sección «Acuerdo» permite visualizar el estado y las firmas en la aplicación y generar un documento PDF descargable con fines de constancia privada (incluyendo datos del décimo, partícipes, firmas, registro cronológico/de cambios y advertencias). El PDF se genera en el dispositivo o navegador del usuario al solicitar la descarga a partir de los datos registrados y no se almacena de forma permanente como archivo independiente en el servidor.",
      "Las firmas táctiles se capturan en el navegador o dispositivo del cliente tal y como las introduce el usuario, registrándose junto con el DNI/NIE indicado y su huella criptográfica (SHA-256). Cuando se utilice firma mediante certificado digital a través de AutoFirma, la firma se realiza en el dispositivo del usuario (sin que la clave privada salga de su entorno) mediante un intercambio temporal, y la firma resultante es validada en servidor frente a la relación con el décimo, el acto firmado, la validez de la firma y una autoridad admitida, tomándose los datos identificativos del propio certificado.",
      "Mis Décimos no es entidad certificadora, no da fe pública, no valida la autenticidad ni la tenencia del décimo físico original ni garantiza la validez o eficacia probatoria que terceros, entidades financieras, administraciones o tribunales puedan otorgar al PDF o a las firmas incorporadas. Asimismo, Mis Décimos no controla ni garantiza la disponibilidad, compatibilidad o funcionamiento de AutoFirma ni de los certificados digitales en todos los dispositivos o navegadores, siendo responsabilidad exclusiva del usuario la custodia y el uso legítimo de sus dispositivos, claves y certificados. Cualquier disputa o desacuerdo entre participantes deberá resolverse directamente entre ellos.",
    ].join('\n\n'),
  },
  {
    id: "premios",
    title: "5. Comprobación de premios, notificaciones y obligaciones fiscales",
    body: [
      "Los resultados, cálculos orientativos de reparto y comprobaciones mostrados en Mis Décimos tienen carácter meramente informativo y orientativo y pueden verse afectados por errores, retrasos, incidencias técnicas o falta de actualización. La única fuente oficial y vinculante para comprobar premios es la lista oficial de Loterías y Apuestas del Estado (SELAE) o el organismo oficial correspondiente. Asimismo, los avisos o notificaciones en la aplicación o en el dispositivo pueden retrasarse o no entregarse por ajustes del navegador, permisos, conectividad o funcionamiento de la PWA.",
      "Cada usuario es responsable de comprobar los resultados en fuentes oficiales y de cumplir con sus obligaciones fiscales y tributarias derivadas de la obtención, cobro o reparto de premios. En particular, conforme a la Ley 16/2012 (con el régimen de gravamen especial sobre premios de loterías y apuestas, exención de los primeros 40.000 € y retención del 20 % sobre el exceso en los términos previstos en la norma), se estará a lo que disponga dicha ley y, si esta fuera modificada, sustituida o no resultara aplicable por razón del sorteo, importe o circunstancia, se aplicará en todo caso la normativa tributaria vigente en cada momento.",
    ].join('\n\n'),
  },
  {
    id: "datos",
    title: "6. Contenidos del usuario, propiedad intelectual y datos personales",
    body: [
      "Conservas los derechos que te correspondan sobre los contenidos, imágenes o datos que aportes, declarando que cuentas con legitimación suficiente para ello y no infringes derechos de terceros. Concedes a Mis Décimos una licencia limitada, gratuita, no exclusiva y revocable para alojar, procesar, mostrar y generar los contenidos y documentos PDF solicitados para prestar el servicio.",
      "Todos los derechos de propiedad intelectual e industrial sobre la aplicación, su código, diseño, textos, marca y logotipos de Mis Décimos pertenecen a su titular o licenciantes, quedando prohibida su explotación o copia no autorizada.",
      "El tratamiento de datos personales se rige por el RGPD (UE) 2016/679, la LOPDGDD 3/2018 y la Política de Privacidad de la aplicación, donde se detallan las finalidades, bases jurídicas, plazos, bloqueo/conservación en compartidos y ejercicio de derechos. El uso de almacenamiento local o tecnologías similares vinculadas a la PWA y a la publicidad se regula en la información/política correspondiente.",
    ].join('\n\n'),
  },
  {
    id: "responsabilidad",
    title: "7. Exclusión de garantías y limitación de responsabilidad",
    body: [
      "Mis Décimos se ofrece «tal cual» y «según disponibilidad», sin garantías de funcionamiento ininterrumpido, libre de errores o de compatibilidad universal. En la medida permitida por la ley, Mis Décimos no responde de acuerdos o impagos entre usuarios, del cobro o reparto de premios, de la pérdida o deterioro del décimo físico, de errores en datos introducidos o resultados informativos, de fallos de terceros (incluidos proveedores de acceso, servicios de autenticación, AutoFirma o redes publicitarias), de la no recepción de notificaciones ni de pérdidas o eliminaciones accidentales de datos derivadas de fallos técnicos o secuencias de eventos, salvo en aquellos supuestos en que la ley impida excluir la responsabilidad.",
    ].join('\n\n'),
  },
  {
    id: "modificacion",
    title: "8. Modificaciones, nulidad parcial, contacto y ley aplicable",
    body: [
      "Mis Décimos podrá actualizar estos Términos por motivos legales, técnicos o funcionales, publicando la versión vigente y recabando nueva aceptación cuando proceda. Si alguna cláusula fuera declarada nula o inaplicable, las restantes conservarán su validez. Para dudas, sugerencias o reclamaciones, puedes utilizar el formulario o canal de contacto disponible en la aplicación.",
      "Estos Términos se rigen por la legislación española y, salvo que la normativa aplicable establezca otro fuero imperativo, las partes se someten a los juzgados y tribunales competentes en España.",
    ].join('\n\n'),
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

/**
 * v1.41.0: hay que pedir de nuevo la aceptación cuando el perfil ya está cargado y ni el perfil ni
 * la preferencia local tienen la versión vigente. Mientras el perfil carga (null) no se pide nada.
 */
export function needsTermsReacceptance(
  profile?: { terms_version?: string | null; terms_accepted_at?: string | null } | null,
  localAcceptedVersion?: string | null
): boolean {
  if (!profile) return false
  return !hasAcceptedCurrentTerms(profile, localAcceptedVersion)
}
