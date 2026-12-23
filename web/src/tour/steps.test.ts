import { describe, expect, test } from 'vitest'
import { keysOf, type TourContext, tourSteps } from './steps.ts'

const NEW: TourContext = { login: true, loginNeeded: false, online: 'signed_out', overlayKey: 'Ctrl+Alt+G', resultKey: 'Ctrl+Alt+R' }
const step = (id: string, context: Partial<TourContext> = {}) => tourSteps({ ...NEW, ...context }).find((one) => one.id === id)!

describe("the tour's steps", () => {
  test('are always the same twelve, in one order', () => {
    const ids = ['welcome', 'board', 'edit', 'plate', 'characters', 'pulls', 'ledger', 'online', 'look', 'results', 'overlay', 'done']
    expect(tourSteps(NEW).map((one) => one.id)).toEqual(ids)
    expect(tourSteps({ ...NEW, login: false, online: 'signed_in' }).map((one) => one.id)).toEqual(ids)
  })

  test('say at most two short sentences each', () => {
    for (const login of [true, false]) {
      for (const online of ['signed_out', 'waiting', 'signed_in', 'sign_in_again'] as const) {
        for (const { id, title, body } of tourSteps({ ...NEW, login, loginNeeded: !login, online })) {
          const sentences = body.split(/(?<=[.?!])\s+/)
          expect(sentences.length, id).toBeLessThanOrEqual(2)
          expect(body.endsWith('.'), id).toBe(true)
          expect(body.length, id).toBeLessThanOrEqual(170)
          expect(title.length, id).toBeLessThanOrEqual(30)
        }
      }
    }
  })

  test("an import works by itself with the login, and through the game's own page without one", () => {
    expect(step('pulls').body).toBe('Your HoYoLAB login reads your wishes every 30 minutes, with nothing to open in the game. Import reads them right now.')
    expect(step('pulls', { login: false }).body).toContain('Open Wish → History in the game, then come back and press Import.')
    expect(step('ledger').body).toContain('Your HoYoLAB login reads')
    expect(step('ledger', { login: false }).body).toContain('Open Feedback from the Paimon menu in the game, then come back and press Import.')
    for (const id of ['pulls', 'ledger']) expect(step(id, { login: false }).body).toContain('With a HoYoLAB login')
  })

  test('the plate asks for the login where there is none, and says how often it can read again where there is one', () => {
    expect(step('plate').body).toContain('at most every five minutes')
    expect(step('plate', { loginNeeded: true }).body).toBe('Your Resin and expeditions show once you are logged in to HoYoLAB. Log in, here, opens the login.')
  })

  test('the online step says what goes online before a sign-in, and where friends are after one', () => {
    expect(step('online').body).toContain('never your HoYoLAB login')
    expect(step('online', { online: 'signed_in' }).body).toBe('You are signed in. Your friends are on the Friends page.')
    expect(step('online', { online: 'waiting' }).body).toContain('browser')
    expect(step('online', { online: 'sign_in_again' }).body).toContain('Sign in again')
  })

  test("the keys are the player's own", () => {
    expect(step('overlay').keys).toEqual(['Ctrl', 'Alt', 'G'])
    expect(step('results', { resultKey: 'Ctrl+Shift+F8' }).keys).toEqual(['Ctrl', 'Shift', 'F8'])
    expect(keysOf('')).toEqual([])
    expect(step('overlay').target).toBeNull()
  })
})
