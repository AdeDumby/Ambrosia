import { useEffect, type RefObject } from 'react'

const EDGE = 64
const MAX_STEP = 22
const IDLE_MS = 300

export function scrollStep(pointer: number, top: number, bottom: number): number {
  if (pointer < top + EDGE) {
    return -Math.ceil(MAX_STEP * Math.min(1, (top + EDGE - pointer) / EDGE))
  }
  if (pointer > bottom - EDGE) {
    return Math.ceil(MAX_STEP * Math.min(1, (pointer - (bottom - EDGE)) / EDGE))
  }
  return 0
}

export function useDragAutoScroll(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current
    if (!element) return

    let pointer = 0
    let lastEvent = 0
    let frame = 0

    const tick = () => {
      frame = 0
      if (performance.now() - lastEvent > IDLE_MS) return
      const rect = element.getBoundingClientRect()
      const step = scrollStep(pointer, rect.top, rect.bottom)
      if (step !== 0) element.scrollTop += step
      frame = requestAnimationFrame(tick)
    }

    const onDragOver = (event: DragEvent) => {
      pointer = event.clientY
      lastEvent = performance.now()
      if (frame === 0) frame = requestAnimationFrame(tick)
    }
    const stop = () => {
      lastEvent = 0
    }

    element.addEventListener('dragover', onDragOver, true)
    element.addEventListener('drop', stop, true)
    document.addEventListener('dragend', stop, true)
    return () => {
      element.removeEventListener('dragover', onDragOver, true)
      element.removeEventListener('drop', stop, true)
      document.removeEventListener('dragend', stop, true)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [ref])
}
