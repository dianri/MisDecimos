/**
 * Motor histórico de premios: es el mismo módulo que usa la Edge Function check-prizes,
 * para que la app y el servidor no puedan dar importes distintos.
 */
export * from '../../supabase/functions/check-prizes/historicalDraws.ts'
