import { Component, type ReactNode } from 'react'

type Props = { copy: number | null; onCheck: () => void; children: ReactNode }

/**
 * Today, or a card where a copy holds what this version cannot show: a PC and a phone of different versions must not leave an empty
 * screen, which a restart would only repeat. A newer copy is tried again.
 */
export default class Shown extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(before: Props) {
    if (this.state.failed && before.copy !== this.props.copy) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <>
        <div className="hd"><h1>Today</h1></div>
        <div className="card empty">
          <p>This phone cannot show what your PC sent. Update Guild Board on your PC and on this phone.</p>
          <button className="btn" onClick={this.props.onCheck}>Check for a newer copy</button>
        </div>
      </>
    )
  }
}
