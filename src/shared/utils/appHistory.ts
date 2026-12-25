import { useLayoutEffect, useRef } from 'react'

const layers = new Set<() => void>()
export function useBackLayer(open: boolean, close: () => void) {
  const latest = useRef(close)
  useLayoutEffect(() => { latest.current = close })
  useLayoutEffect(() => {
    if (!open) return
    const dismiss = () => latest.current()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || [...layers].at(-1) !== dismiss) return
      event.preventDefault()
      dismiss()
    }
    layers.add(dismiss)
    window.addEventListener('keydown', onKey)
    return () => {
      layers.delete(dismiss)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
}
