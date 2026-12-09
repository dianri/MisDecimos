import React, { useCallback, useEffect, useId, useState } from 'react'
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import { LEGAL_PATHS } from '../../lib/legalPages'
import {
  ACCOUNT_DELETED_MESSAGE,
  ACCOUNT_DELETION_CONFIRM_WORD,
  ACCOUNT_DELETION_EXPLANATION,
  describeBlockingTicket,
  isDeletionConfirmWord,
  parseAccountDeletionResult,
  parseAccountDeletionStatus,
  scheduledDeletionMessage,
  type AccountDeletionStatus,
} from '../../lib/accountDeletion'

interface AccountDeletionCardProps {
  userId: string
  onSignOut: () => Promise<void> | void
}

function errorText(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    return (err as { message: string }).message
  }
  return fallback
}

/**
 * Sección «Eliminar mi cuenta» del Perfil (v1.40.0). El servidor decide si se elimina al momento
 * o se aplaza por décimos compartidos pendientes; aquí solo se pide, se confirma y se muestra el estado.
 */
export const AccountDeletionCard: React.FC<AccountDeletionCardProps> = ({ userId, onSignOut }) => {
  const titleId = useId()
  const [status, setStatus] = useState<AccountDeletionStatus | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [isWorking, setIsWorking] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [isDeleted, setIsDeleted] = useState(false)

  const loadStatus = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_account_deletion_status')
    if (!error) setStatus(parseAccountDeletionStatus(data))
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const closeModal = useCallback(() => {
    if (isWorking) return
    if (isDeleted) {
      void onSignOut()
      return
    }
    setIsOpen(false)
    setConfirmText('')
  }, [isWorking, isDeleted, onSignOut])

  useModalBackHandler({ isOpen, onClose: closeModal, modalKey: 'account_deletion_modal' })

  const handleDelete = async () => {
    if (!isDeletionConfirmWord(confirmText) || isWorking) return
    setIsWorking(true)
    setMessage(null)
    try {
      // La foto subida a la app es un archivo propio: se borra antes (lo demás lo hace el servidor).
      await supabase.storage.from('avatars').remove([`${userId}/avatar.webp`]).catch(() => undefined)

      const { data, error } = await supabase.rpc('request_account_deletion')
      if (error) throw error
      const result = parseAccountDeletionResult(data)

      if (result.status === 'deleted') {
        // Fotos de los décimos borrados (carpeta privada propia); si falla no bloquea nada.
        for (const ticketId of result.deleted_ticket_ids) {
          const folder = `${userId}/${ticketId}`
          const { data: files } = await supabase.storage.from('ticket-certifications').list(folder)
          if (files && files.length > 0) {
            await supabase.storage
              .from('ticket-certifications')
              .remove(files.map((f) => `${folder}/${f.name}`))
              .catch(() => undefined)
          }
        }
        setIsDeleted(true)
        setMessage({ type: 'success', text: ACCOUNT_DELETED_MESSAGE })
      } else {
        setMessage({ type: 'info', text: scheduledDeletionMessage(result.blocking_tickets.length) })
        setStatus({ requested_at: result.requested_at, blocking_tickets: result.blocking_tickets })
        setConfirmText('')
      }
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'No se ha podido eliminar la cuenta. Inténtalo de nuevo.') })
    } finally {
      setIsWorking(false)
    }
  }

  const handleCancelRequest = async () => {
    setIsWorking(true)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('cancel_account_deletion')
      if (error) throw error
      await loadStatus()
      setMessage({ type: 'success', text: 'Has cancelado la eliminación de tu cuenta. Hemos avisado a las demás personas.' })
    } catch (err) {
      setMessage({ type: 'error', text: errorText(err, 'No se ha podido cancelar la solicitud.') })
    } finally {
      setIsWorking(false)
    }
  }

  const isScheduled = !!status?.requested_at

  return (
    <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-sm p-5 space-y-3 text-xs leading-relaxed text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
      <h3 className="text-sm font-bold text-[#D04848]">Eliminar mi cuenta</h3>

      {isScheduled ? (
        <>
          <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Eliminación solicitada</p>
          <p>
            Tu cuenta se eliminará automáticamente cuando terminen estos décimos compartidos. Hemos avisado a las demás
            personas. Mientras tanto puedes seguir usando la app.
          </p>
          <ul className="list-disc pl-4 space-y-1">
            {(status?.blocking_tickets ?? []).map((t) => (
              <li key={t.ticket_id}>{describeBlockingTicket(t)}</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void handleCancelRequest()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 text-xs font-semibold transition disabled:opacity-50"
          >
            {isWorking && <Loader2 className="w-4 h-4 animate-spin" />}
            Cancelar la solicitud
          </button>
        </>
      ) : (
        <>
          <p>
            Se eliminarán al momento tu acceso, tu perfil, tus décimos no compartidos y tus notas. En los décimos
            compartidos se conservan tu nombre, tu participación y el acuerdo para proteger a las demás personas.{' '}
            <a href={LEGAL_PATHS['eliminar-cuenta']} className="font-semibold underline text-[#3A5245] dark:text-[#C5A880]">
              Ver qué se borra y qué se conserva
            </a>
            .
          </p>
          <button
            type="button"
            onClick={() => {
              setMessage(null)
              setIsOpen(true)
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
          >
            <Trash2 className="w-4 h-4" />
            Eliminar mi cuenta
          </button>
        </>
      )}

      {message && !isOpen && (
        <p className={message.type === 'error' ? 'text-rose-600 font-semibold' : 'text-[#3A5245] dark:text-[#C5A880] font-semibold'}>
          {message.text}
        </p>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1C1C1E] shadow-2xl p-6 text-sm text-gray-700 dark:text-gray-300"
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4 bg-red-500/10 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 id={titleId} className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-snug">
                {isDeleted ? 'Cuenta eliminada' : '¿Eliminar tu cuenta?'}
              </h3>
            </div>

            {isDeleted ? (
              <>
                <p className="mt-3 text-center leading-relaxed">{ACCOUNT_DELETED_MESSAGE}</p>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="mt-6 w-full min-h-[44px] rounded-2xl font-semibold text-sm bg-[#3A5245] text-white dark:bg-[#C5A880] dark:text-[#1D1D1F]"
                >
                  Salir
                </button>
              </>
            ) : message?.type === 'info' ? (
              <>
                <p className="mt-3 leading-relaxed">{message.text}</p>
                <button
                  type="button"
                  onClick={closeModal}
                  className="mt-6 w-full min-h-[44px] rounded-2xl font-semibold text-sm bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-200"
                >
                  Entendido
                </button>
              </>
            ) : (
              <>
                <ul className="mt-3 list-disc pl-4 space-y-2 text-xs leading-relaxed">
                  {ACCOUNT_DELETION_EXPLANATION.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <label className="block mt-4 text-xs font-semibold">
                  Escribe {ACCOUNT_DELETION_CONFIRM_WORD} para confirmar
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-white/15 bg-transparent px-3 text-sm uppercase"
                  />
                </label>
                {message?.type === 'error' && <p className="mt-2 text-xs font-semibold text-rose-600">{message.text}</p>}
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isWorking}
                    onClick={closeModal}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl font-semibold text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isWorking || !isDeletionConfirmWord(confirmText)}
                    onClick={() => void handleDelete()}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl font-semibold text-sm bg-red-600 hover:bg-red-700 text-white flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isWorking && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                    Eliminar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
