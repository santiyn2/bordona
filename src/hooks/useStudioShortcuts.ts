import { useEffect } from 'react'
import { FINGERS, RIGHT_HAND, type Note } from '../types/song'

type Actions = {
  modalOpen: boolean
  editing: boolean
  togglePlayback: () => void
  step: (direction: -1 | 1) => void
  restart: () => void
  toggleEdit: () => void
  escape: () => void
  history: (undo: boolean) => void
  finger: (change: Partial<Note>) => void
}

export function useStudioShortcuts(actions: Actions) {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (actions.modalOpen || e.defaultPrevented || e.isComposing || e.altKey) return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select'))) return
      const letter = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (actions.editing && (letter === 'z' || letter === 'y' && !e.shiftKey)) {
          e.preventDefault()
          actions.history(letter === 'z' && !e.shiftKey)
        }
        return
      }
      switch (e.code) {
        case 'Space': e.preventDefault(); if (!e.repeat) actions.togglePlayback(); return
        case 'ArrowLeft': case 'ArrowRight': e.preventDefault(); actions.step(e.code === 'ArrowLeft' ? -1 : 1); return
        case 'Home': e.preventDefault(); actions.restart(); return
        case 'KeyE': if (!e.repeat) actions.toggleEdit(); return
        case 'Escape': if (!document.querySelector('.popover')) actions.escape(); return
      }
      if (!actions.editing || e.repeat) return
      const finger = FINGERS.find(value => String(value) === letter)
      const rightHand = RIGHT_HAND.find(value => value === (letter === 'n' ? 'ñ' : letter))
      if (finger !== undefined || rightHand) {
        e.preventDefault()
        actions.finger(finger !== undefined ? { finger } : { rightHand })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [actions])
}
