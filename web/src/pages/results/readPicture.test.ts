import { expect, test } from 'vitest'

import { toBody } from './readPicture.ts'

test('a report goes to the core in the wire\'s names (contract R1), and nothing else of it', () => {
  const body = toBody({
    day: '2026-12-22', window: 60, targets: 1, whole: true, own: true, seconds: 60, damage: 600, dps: 10, crits: 1, hits: 2, check: '4825260363229385', minute: 29_960_322,
    characters: [{ id: 10_000_002, name: 'Ayaka', damage: 600, dps: 10, biggestHit: 100, crits: 1, hits: 2, critRate: 50.5, critDmg: 200, atk: 2000, maxHp: 15000, energyRecharge: 120 }],
  })
  expect(body).toEqual({
    day: '2026-12-22', window: 60, targets: 1, whole: true, own: true, seconds: 60, damage: 600, dps: 10, crits: 1, hits: 2, check: '4825260363229385', minute: 29_960_322,
    characters: [{ id: 10_000_002, name: 'Ayaka', damage: 600, dps: 10, biggest_hit: 100, crits: 1, hits: 2, crit_rate: 50.5, crit_dmg: 200, atk: 2000, max_hp: 15000, energy_recharge: 120 }],
  })
})
