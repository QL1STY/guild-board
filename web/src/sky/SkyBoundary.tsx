import { Component, type ReactNode } from 'react'

/** Whether a sky's failure was said already: once for the window, however often the sky is mounted again and fails. */
let said = false

/**
 * Keeps a sky that fails to itself (App.tsx): SkyLayer lies outside the page's boundary, and a canvas that cannot be drawn, as
 * one whose context is lost, would otherwise take the whole window with it. Its sky then draws nothing until the window is
 * opened again, its classes and its decorations go with it (SkyLayer's cleanup), and the page is drawn as before.
 */
export class SkyBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: unknown): void {
    if (said) return
    said = true
    console.error('The sky could not be drawn, so the window shows none:', error)
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}
