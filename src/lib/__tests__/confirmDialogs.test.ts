import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCancelAllInvitesConfirmConfig,
  buildCancelInviteConfirmConfig,
  buildConfirmPrizePayoutConfirmConfig,
  buildConfirmPrizeReceivedConfirmConfig,
  buildDeleteTicketConfirmConfig,
  buildRenounceParticipationConfirmConfig,
  buildRequestWaiverConfirmConfig,
  buildSignOutConfirmConfig,
  buildWaiverResponseConfirmConfig,
  buildSignedWaiverConfirmConfig,
} from '../confirmDialogs.ts'

describe('confirmDialogs helpers', () => {
  it('buildDeleteTicketConfirmConfig formats active ticket deletion with number', () => {
    const cfg = buildDeleteTicketConfirmConfig('15257')
    assert.equal(cfg.title, 'Eliminar décimo 15257')
    assert.equal(
      cfg.description,
      'Se eliminará este décimo de tu lista junto con su historial. Esta acción no se puede deshacer.'
    )
    assert.equal(cfg.confirmLabel, 'Eliminar décimo')
    assert.equal(cfg.cancelLabel, 'Cancelar')
    assert.equal(cfg.variant, 'danger')
    assert.equal(cfg.icon, 'trash')
  })

  it('buildDeleteTicketConfirmConfig handles missing number and permanent deletion', () => {
    const activeNoNumber = buildDeleteTicketConfirmConfig('   ')
    assert.equal(activeNoNumber.title, 'Eliminar décimo')

    const permanent = buildDeleteTicketConfirmConfig('80412', { permanent: true })
    assert.equal(permanent.title, 'Eliminar décimo 80412')
    assert.equal(permanent.confirmLabel, 'Eliminar definitivamente')
    assert.equal(permanent.variant, 'danger')
    assert.equal(permanent.icon, 'trash')
  })

  it('buildRenounceParticipationConfirmConfig distinguishes propietario and depositario', () => {
    const ownerLabel = buildRenounceParticipationConfirmConfig(25, '12345', false)
    assert.equal(ownerLabel.title, 'Renunciar al décimo 12345')
    assert.match(ownerLabel.description, /25%/)
    assert.match(ownerLabel.description, /propietario/)
    assert.equal(ownerLabel.variant, 'danger')

    const depositaryLabel = buildRenounceParticipationConfirmConfig(10, '12345', true)
    assert.match(depositaryLabel.description, /depositario/)
  })

  it('buildSignOutConfirmConfig uses default non-destructive variant', () => {
    const cfg = buildSignOutConfirmConfig()
    assert.equal(cfg.title, 'Cerrar sesión')
    assert.equal(cfg.variant, 'default')
    assert.equal(cfg.confirmLabel, 'Cerrar sesión')
  })

  it('buildWaiverResponseConfirmConfig uses danger on accept and default on reject', () => {
    const acceptCfg = buildWaiverResponseConfirmConfig(true, false)
    assert.equal(acceptCfg.variant, 'danger')
    assert.equal(acceptCfg.icon, 'warning')

    const rejectCfg = buildWaiverResponseConfirmConfig(false, true)
    assert.equal(rejectCfg.variant, 'default')
    assert.equal(rejectCfg.icon, 'info')
  })

  it('buildSignedWaiverConfirmConfig explica que hay que firmar la renuncia', () => {
    const cfg = buildSignedWaiverConfirmConfig()
    assert.equal(cfg.confirmLabel, 'Firmar renuncia')
    assert.match(cfg.description, /certificado digital/)
  })

  it('buildCancelInviteConfirmConfig, buildCancelAllInvitesConfirmConfig and buildRequestWaiverConfirmConfig use danger variant', () => {
    assert.equal(buildCancelInviteConfirmConfig().variant, 'danger')
    const allCfg = buildCancelAllInvitesConfirmConfig(3, 45)
    assert.equal(allCfg.variant, 'danger')
    assert.match(allCfg.description, /3 invitaciones/)
    assert.match(allCfg.description, /45%/)
    assert.equal(buildRequestWaiverConfirmConfig().variant, 'danger')
  })

  it('prize confirmation builders use default variant and format amount', () => {
    const ownerPrize = buildConfirmPrizeReceivedConfirmConfig('200,00', true)
    assert.equal(ownerPrize.variant, 'default')
    assert.match(ownerPrize.description, /200,00 €/)
    assert.match(ownerPrize.description, /LIQUIDADO/)

    const participantPrize = buildConfirmPrizeReceivedConfirmConfig('50,00', false)
    assert.equal(participantPrize.variant, 'default')
    assert.match(participantPrize.description, /50,00 €/)

    const payout = buildConfirmPrizePayoutConfirmConfig()
    assert.equal(payout.variant, 'default')
  })
})
