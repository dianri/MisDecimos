import React, { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, Pencil, StickyNote } from 'lucide-react'
import {
  canEditPrivateTicketNotes,
  getPrivateNotesPlaceholder,
  MAX_TICKET_NOTES_LENGTH,
  normalizeTicketNotes,
} from '../../lib/ticketNotesHelper'

export interface TicketNotesCardProps {
  notes: string | null | undefined
  isOwner: boolean
  isAuthenticated?: boolean
  onSaveNotes: (nextNotes: string | null) => Promise<void>
}

export const TicketNotesCard: React.FC<TicketNotesCardProps> = ({
  notes,
  isOwner,
  isAuthenticated = true,
  onSaveNotes,
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(notes ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const adjustTextareaHeight = () => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }

  useEffect(() => {
    if (!isEditing) {
      setDraft(notes ?? '')
    }
  }, [notes, isEditing])

  useEffect(() => {
    if (isEditing) {
      adjustTextareaHeight()
      textareaRef.current?.focus()
    }
  }, [isEditing])

  if (!canEditPrivateTicketNotes(isAuthenticated)) {
    return null
  }

  const hasSavedNotes = Boolean(notes && notes.trim().length > 0)
  const placeholderText = getPrivateNotesPlaceholder(isOwner)

  const handleStartEdit = () => {
    setDraft(notes ?? '')
    setErrorMsg(null)
    setIsEditing(true)
  }

  const handleCancel = () => {
    setDraft(notes ?? '')
    setErrorMsg(null)
    setIsEditing(false)
  }

  const handleSave = async () => {
    if (isSaving) return
    setIsSaving(true)
    setErrorMsg(null)
    try {
      const normalized = normalizeTicketNotes(draft)
      await onSaveNotes(normalized)
      setIsEditing(false)
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron guardar las notas.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section
      aria-label="Mis notas privadas"
      className="bg-white dark:bg-[#1C1C1E] border border-gray-200 dark:border-white/10 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#3A5245]/10 text-[#3A5245] dark:bg-[#C5A880]/15 dark:text-[#C5A880]">
            <StickyNote className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              Mis notas privadas
            </h3>
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
              <Lock className="h-3 w-3 shrink-0" />
              <span>Solo visible para ti</span>
            </p>
          </div>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 hover:bg-gray-100 dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C] text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] inline-flex items-center gap-1.5 transition active:scale-[0.98] cursor-pointer shrink-0"
          >
            <Pencil className="h-3.5 w-3.5 text-[#3A5245] dark:text-[#C5A880]" />
            <span>{hasSavedNotes ? 'Editar' : 'Añadir nota'}</span>
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-2.5">
          <textarea
            ref={textareaRef}
            rows={2}
            maxLength={MAX_TICKET_NOTES_LENGTH}
            value={draft}
            disabled={isSaving}
            placeholder={placeholderText}
            onChange={(e) => {
              setDraft(e.target.value)
              requestAnimationFrame(adjustTextareaHeight)
            }}
            className="w-full resize-none overflow-hidden bg-gray-50 dark:bg-[#2C2C2E] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 border border-gray-200 dark:border-white/15 rounded-2xl p-3.5 text-sm sm:text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#C5A880]/50 focus:border-[#C5A880] transition disabled:opacity-60"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
              {draft.length}/{MAX_TICKET_NOTES_LENGTH}
            </span>
            {errorMsg && (
              <span className="text-xs font-medium text-red-600 dark:text-red-400">
                {errorMsg}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleCancel}
              className="min-h-[42px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="min-h-[42px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-semibold bg-[#3A5245] hover:bg-[#2F4338] text-white dark:bg-[#C5A880] dark:hover:bg-[#B8986E] dark:text-[#1D1D1F] inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
              <span>Guardar notas</span>
            </button>
          </div>
        </div>
      ) : hasSavedNotes ? (
        <p className="text-sm sm:text-base text-gray-800 dark:text-gray-100 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {notes}
        </p>
      ) : (
        <p className="text-sm text-gray-400 dark:text-gray-500 italic leading-relaxed">
          {placeholderText}
        </p>
      )}
    </section>
  )
}
