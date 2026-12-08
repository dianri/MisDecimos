export type ConfirmDialogVariant = 'danger' | 'default'
export type ConfirmDialogIcon = 'trash' | 'warning' | 'info'

export interface ConfirmDialogConfig {
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  variant: ConfirmDialogVariant
  icon?: ConfirmDialogIcon
}

export function buildDeleteTicketConfirmConfig(
  ticketNumber?: string | null,
  options?: { permanent?: boolean }
): ConfirmDialogConfig {
  const cleanNumber = ticketNumber?.trim()
  const permanent = Boolean(options?.permanent)

  if (permanent) {
    return {
      title: cleanNumber ? `Eliminar décimo ${cleanNumber}` : 'Eliminar décimo definitivamente',
      description:
        'Se eliminará este décimo definitivamente de tu historial. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar definitivamente',
      cancelLabel: 'Cancelar',
      variant: 'danger',
      icon: 'trash',
    }
  }

  return {
    title: cleanNumber ? `Eliminar décimo ${cleanNumber}` : 'Eliminar décimo',
    description:
      'Se eliminará este décimo de tu lista junto con su historial. Esta acción no se puede deshacer.',
    confirmLabel: 'Eliminar décimo',
    cancelLabel: 'Cancelar',
    variant: 'danger',
    icon: 'trash',
  }
}

export function buildRenounceParticipationConfirmConfig(
  percentage: number | string,
  ticketNumber?: string | null,
  useDepositaryLabel = false
): ConfirmDialogConfig {
  const cleanNumber = ticketNumber?.trim()
  const holder = useDepositaryLabel ? 'depositario' : 'propietario'
  return {
    title: cleanNumber ? `Renunciar al décimo ${cleanNumber}` : 'Renunciar a participación',
    description: `¿Seguro que quieres renunciar a tu participación del ${percentage}%? Tu porcentaje volverá al ${holder}.`,
    confirmLabel: 'Renunciar',
    cancelLabel: 'Cancelar',
    variant: 'danger',
    icon: 'warning',
  }
}

export function buildSignOutConfirmConfig(): ConfirmDialogConfig {
  return {
    title: 'Cerrar sesión',
    description: '¿Deseas cerrar la sesión en este dispositivo?',
    confirmLabel: 'Cerrar sesión',
    cancelLabel: 'Cancelar',
    variant: 'default',
    icon: 'info',
  }
}

export function buildWaiverResponseConfirmConfig(
  accept: boolean,
  isCotitularLabel = false
): ConfirmDialogConfig {
  if (accept) {
    return {
      title: 'Confirmar renuncia',
      description: isCotitularLabel
        ? '¿Estás seguro de aceptar la renuncia? Tu cuota volverá al propietario y dejarás de ser cotitular.'
        : '¿Confirmas que deseas renunciar a tu participación? Tu cuota volverá al propietario.',
      confirmLabel: 'Aceptar renuncia',
      cancelLabel: 'Cancelar',
      variant: 'danger',
      icon: 'warning',
    }
  }

  return {
    title: 'Conservar participación',
    description: isCotitularLabel
      ? '¿Deseas rechazar la solicitud de renuncia y conservar tu participación?'
      : '¿Deseas rechazar la solicitud de renuncia y conservar tu cuota?',
    confirmLabel: 'Conservar cuota',
    cancelLabel: 'Cancelar',
    variant: 'default',
    icon: 'info',
  }
}

/**
 * Aceptar una solicitud de renuncia sobre una participación firmada con certificado digital:
 * el servidor exige una renuncia firmada, así que se explica y se lleva al proceso de firma.
 */
export function buildSignedWaiverConfirmConfig(): ConfirmDialogConfig {
  return {
    title: 'Renuncia con firma electrónica',
    description:
      'Esta participación está firmada con certificado digital. Para devolverla al propietario tienes que firmar la renuncia con tu certificado.',
    confirmLabel: 'Firmar renuncia',
    cancelLabel: 'Cancelar',
    variant: 'danger',
    icon: 'warning',
  }
}

export function buildCancelInviteConfirmConfig(): ConfirmDialogConfig {
  return {
    title: 'Cancelar invitación',
    description: '¿Deseas cancelar esta invitación pendiente? La cuota volverá al propietario.',
    confirmLabel: 'Cancelar invitación',
    cancelLabel: 'Volver',
    variant: 'danger',
    icon: 'warning',
  }
}

export function buildCancelAllInvitesConfirmConfig(
  count: number,
  totalPercentage: number
): ConfirmDialogConfig {
  return {
    title: 'Cancelar invitaciones pendientes',
    description:
      count === 1
        ? `¿Estás seguro de que deseas cancelar la invitación pendiente y recuperar el ${totalPercentage}% para tu cuenta?`
        : `¿Estás seguro de que deseas cancelar todas las ${count} invitaciones pendientes y recuperar el ${totalPercentage}% para tu cuenta?`,
    confirmLabel: 'Cancelar todas',
    cancelLabel: 'Volver',
    variant: 'danger',
    icon: 'warning',
  }
}

export function buildRequestWaiverConfirmConfig(): ConfirmDialogConfig {
  return {
    title: 'Solicitar renuncia',
    description:
      '¿Deseas solicitar formalmente la renuncia de esta participación? El participante recibirá una notificación y deberá aceptar o rechazar devolver su cuota.',
    confirmLabel: 'Solicitar renuncia',
    cancelLabel: 'Cancelar',
    variant: 'danger',
    icon: 'warning',
  }
}

export function buildConfirmPrizeReceivedConfirmConfig(
  amountText: string,
  isOwner: boolean
): ConfirmDialogConfig {
  return {
    title: 'Confirmar cobro del premio',
    description: isOwner
      ? `¿Confirmas que has cobrado el premio de ${amountText} €? El décimo pasará a estado LIQUIDADO.`
      : `¿Confirmas que el propietario te ha abonado tu parte del premio (${amountText} €)? Esta acción quedará registrada de forma inmutable en la auditoría del décimo.`,
    confirmLabel: 'Confirmar cobro',
    cancelLabel: 'Cancelar',
    variant: 'default',
    icon: 'info',
  }
}

export function buildOwnerPrizeCollectedConfirmConfig(
  nextCollected: boolean,
  amountText: string
): ConfirmDialogConfig {
  return nextCollected
    ? {
        title: 'Marcar premio como cobrado',
        description: `¿Confirmas que has cobrado tu parte del premio (${amountText})? Quedará registrado en la auditoría del décimo.`,
        confirmLabel: 'Marcar cobrado',
        cancelLabel: 'Cancelar',
        variant: 'default',
        icon: 'info',
      }
    : {
        title: 'Desmarcar cobro',
        description: `¿Quieres volver a marcar tu parte del premio (${amountText}) como pendiente de cobro? Quedará registrado en la auditoría del décimo.`,
        confirmLabel: 'Desmarcar',
        cancelLabel: 'Cancelar',
        variant: 'danger',
        icon: 'warning',
      }
}

export function buildConfirmPrizePayoutConfirmConfig(): ConfirmDialogConfig {
  return {
    title: 'Confirmar recepción del premio',
    description:
      '¿Confirmas que has recibido tu parte del premio? Esta acción quedará registrada de forma inmutable en la auditoría.',
    confirmLabel: 'Confirmar cobro',
    cancelLabel: 'Cancelar',
    variant: 'default',
    icon: 'info',
  }
}

/** v1.39.0: confirmación de «Repartir a partes iguales» desde la tarjeta del propietario. */
export function buildEqualizeSharesConfirmConfig(peopleCount: number): ConfirmDialogConfig {
  return {
    title: 'Repartir a partes iguales',
    description: `Todas las participaciones (${peopleCount} en total, contando la tuya si participas) quedarán con el mismo porcentaje. Se avisará a quien cambie su parte y no hará falta volver a firmar.`,
    confirmLabel: 'Repartir',
    variant: 'default',
    icon: 'info',
  }
}
