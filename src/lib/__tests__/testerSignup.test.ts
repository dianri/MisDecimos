import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  PLAY_STORE_URL,
  PLAY_TESTING_URL,
  isGmailAddress,
  isTesterPagePath,
  validateTesterSignup,
} from '../testerSignup.ts'

test('enlaces de Google Play usan el paquete de la TWA', () => {
  const twa = JSON.parse(readFileSync('android/twa-manifest.json', 'utf8'))
  assert.equal(PLAY_TESTING_URL, `https://play.google.com/apps/testing/${twa.packageId}`)
  assert.equal(PLAY_STORE_URL, `https://play.google.com/store/apps/details?id=${twa.packageId}`)
})

test('isTesterPagePath reconoce /testers y sus alias', () => {
  for (const p of ['/testers', '/testers/', '/TESTER', '/probar']) assert.equal(isTesterPagePath(p), true, p)
  for (const p of ['/', '/privacidad', '/testers/x', null, undefined]) assert.equal(isTesterPagePath(p), false, String(p))
})

test('validateTesterSignup normaliza el correo y sanea el nombre', () => {
  const r = validateTesterSignup({ email: '  Ana.Lopez@Gmail.com ', name: ' <b>Ana</b>   López ', hasAndroid: true, acceptedPrivacy: true })
  assert.deepEqual(r, { ok: true, email: 'ana.lopez@gmail.com', name: 'Ana López' })
})

test('validateTesterSignup exige correo válido, Android y privacidad', () => {
  const base = { email: 'a@gmail.com', name: '', hasAndroid: true, acceptedPrivacy: true }
  assert.equal(validateTesterSignup({ ...base, email: '' }).ok, false)
  assert.equal(validateTesterSignup({ ...base, email: 'no-es-correo' }).ok, false)
  assert.equal(validateTesterSignup({ ...base, hasAndroid: false }).ok, false)
  assert.equal(validateTesterSignup({ ...base, acceptedPrivacy: false }).ok, false)
  const long = validateTesterSignup({ ...base, name: 'x'.repeat(200) })
  assert.ok(long.ok && long.name.length === 60)
})

test('isGmailAddress', () => {
  assert.equal(isGmailAddress('x@gmail.com'), true)
  assert.equal(isGmailAddress('x@googlemail.com'), true)
  assert.equal(isGmailAddress('x@hotmail.com'), false)
})

test('la Edge Function tester-signup no envía correo al visitante y limita por IP', () => {
  const src = readFileSync('supabase/functions/tester-signup/index.ts', 'utf8')
  assert.match(src, /to: \[to\]/)
  assert.match(src, /reply_to: email/)
  assert.match(src, /MAX_PER_IP_PER_HOUR/)
  assert.match(src, /payload\.website/)
})

test('el aviso de nuevo tester incluye un mensaje listo para enviarle', () => {
  const src = readFileSync('supabase/functions/tester-signup/index.ts', 'utf8')
  assert.match(src, /function buildTesterReadyMessage/)
  assert.match(src, /https:\/\/www\.misdecimos\.es\/testers/)
  assert.match(src, /14 días/)
  assert.match(src, /mailto:\$\{encodeURIComponent\(email\)\}/)
  assert.match(src, /Responder con este mensaje/)
})

test('tester-signup admite hasta 3 avisos por correo y después responde 409', () => {
  const src = readFileSync('supabase/functions/tester-signup/index.ts', 'utf8')
  assert.match(src, /rpc\('bump_tester_signup'/)
  assert.match(src, /MAX_NOTICES_MESSAGE \}, 409/)
  assert.match(src, /correo no deseado/)
  assert.match(src, /2\.º aviso/)
  const sql = readFileSync('supabase/migrations/20261204170000_tester_signup_attempts.sql', 'utf8')
  assert.match(sql, /attempts < 3/)
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.bump_tester_signup\(text\) FROM PUBLIC, anon, authenticated/)
  assert.match(sql, /-- ROLLBACK:/)
})
