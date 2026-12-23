/*
 * The steps of the first tour (the first tour design, and its addition for 3.0): where each
 * goes, what it lights up and what it says, in the player's own situation. A card is a title and at most two short sentences.
 */
import type { Page } from '../route.ts'

/** What a step lights up: the elements marked `data-tour` with this name. */
export type TourTarget =
  | 'board' | 'board-edit' | 'plate' | 'nav-characters' | 'pulls-import' | 'ledger-import' | 'settings-online' | 'settings-theme' | 'settings-results'

export type TourStep = {
  id: string
  /** The page the step is on; null: wherever the tour is. */
  page: Page | null
  /** Null: nothing is lit, and the card is in the middle. */
  target: TourTarget | null
  title: string
  body: string
  /** Shown as key caps. */
  keys?: string[]
  /** The test id of the page's own line about an import, which the card repeats once a press has changed it. */
  statusOf?: string
}

export type TourContext = {
  /** The histories are read with the HoYoLAB login, by themselves. */
  login: boolean
  /** The top bar asks for the HoYoLAB login, and shows no Resin. */
  loginNeeded: boolean
  online: 'signed_out' | 'waiting' | 'signed_in' | 'sign_in_again'
  /** The player's keys, as the settings keep them: "Ctrl+Alt+G". */
  overlayKey: string
  resultKey: string
}

export const keysOf = (hotkey: string): string[] => hotkey.split('+').filter((key) => key !== '')

const ONLINE: Record<TourContext['online'], string> = {
  signed_out: 'Sign in with Discord for friends and the DPS rankings, if you like. Your profile and Guild Board data then go online, never your HoYoLAB login.',
  waiting: 'Your browser is open for the sign-in. Finish it there, then go on here.',
  signed_in: 'You are signed in. Your friends are on the Friends page.',
  sign_in_again: 'Your sign-in has ended. Sign in again to see friends and rankings.',
}

export function tourSteps({ login, loginNeeded, online, overlayKey, resultKey }: TourContext): TourStep[] {
  return [
    { id: 'welcome', page: 'board', target: null, title: 'Welcome to Guild Board', body: 'This tour shows where things are, in about a minute. You can skip it at any time.' },
    { id: 'board', page: 'board', target: 'board', title: 'Your Board', body: 'Your day at a glance: Resin, expeditions, timers and commissions.' },
    { id: 'edit', page: 'board', target: 'board-edit', title: 'Arrange it your way', body: 'Edit adds, moves and resizes widgets.' },
    {
      id: 'plate', page: 'board', target: 'plate', title: 'Always in view',
      body: loginNeeded
        ? 'Your Resin and expeditions show once you are logged in to HoYoLAB. Log in, here, opens the login.'
        : 'Your Resin and primogems, and when they were read. The round button reads them again, at most every five minutes.',
    },
    {
      id: 'characters', page: null, target: 'nav-characters', title: 'Characters and Plan',
      body: 'Characters has your builds, and a simulator for artifacts and weapons. Plan shows which materials are open today.',
    },
    {
      id: 'pulls', page: 'pulls', target: 'pulls-import', title: 'Your wish history', statusOf: 'pulls-import',
      body: login
        ? 'Your HoYoLAB login reads your wishes every 30 minutes, with nothing to open in the game. Import reads them right now.'
        : 'Open Wish → History in the game, then come back and press Import. With a HoYoLAB login, under Account in Settings, it works by itself.',
    },
    {
      id: 'ledger', page: 'ledger', target: 'ledger-import', title: 'Where your primogems go', statusOf: 'ledger-import',
      body: login
        ? 'Your HoYoLAB login reads your primogems, crystals, Resin and artifacts by itself too. Import reads them right now.'
        : 'Open Feedback from the Paimon menu in the game, then come back and press Import. With a HoYoLAB login it works by itself.',
    },
    { id: 'online', page: 'settings', target: 'settings-online', title: 'Friends and rankings', body: ONLINE[online] },
    { id: 'look', page: 'settings', target: 'settings-theme', title: 'Pick a look', body: 'Press a theme to try it. You can change it at any time.' },
    {
      id: 'results', page: 'settings', target: 'settings-results', title: 'Test your team', keys: keysOf(resultKey),
      body: 'Turn this on, finish a test in Perygeum DPS Lab and press these keys on its Report page. The Results page keeps and ranks it.',
    },
    { id: 'overlay', page: null, target: null, title: 'Over the game', keys: keysOf(overlayKey), body: 'These keys show your widgets over the game, and hide them again.' },
    { id: 'done', page: null, target: null, title: 'That is all', body: 'You can see this tour again in Settings, under Help.' },
  ]
}
