import React, { useEffect, useRef } from 'react'

export interface PinCodeInputProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  autoFocus?: boolean
  ariaLabel: string
}

/**
 * Campo de código de 4 dígitos: teclado numérico, dígitos ocultos y cuatro
 * casillas visuales que reflejan cuántos dígitos se han escrito.
 */
export const PinCodeInput: React.FC<PinCodeInputProps> = ({
  value,
  onChange,
  disabled,
  autoFocus,
  ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus()
    }
  }, [autoFocus, disabled])

  return (
    <div className="relative w-full" onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={4}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text"
      />
      <div className="flex items-center justify-center gap-3 pointer-events-none" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => {
          const filled = i < value.length
          const active = i === value.length && !disabled
          return (
            <div
              key={i}
              className={`h-12 w-11 rounded-xl border flex items-center justify-center transition ${
                active
                  ? 'border-[#3A5245] dark:border-[#C5A880] bg-[#3A5245]/5'
                  : 'border-[#1D1D1F]/15 dark:border-[#F5F5F7]/15 bg-[#F5F5F7] dark:bg-[#000000]'
              } ${disabled ? 'opacity-50' : ''}`}
            >
              {filled && <span className="h-2.5 w-2.5 rounded-full bg-[#1D1D1F] dark:bg-[#F5F5F7]" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}
