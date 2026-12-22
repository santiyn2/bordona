import { afterEach, expect, it, vi } from 'vitest'
import { useStudioShortcuts } from '../src/hooks/useStudioShortcuts'

vi.mock('react', () => ({ useEffect: (effect: () => void) => effect() }))
afterEach(() => vi.unstubAllGlobals())

function shortcuts(editing = true, modalOpen = false) {
  const listen = vi.fn()
  vi.stubGlobal('window', { addEventListener: listen })
  class Element {
    constructor(private input = false) {}
    closest() { return this.input }
  }
  vi.stubGlobal('HTMLElement', Element)
  const actions = {
    editing, modalOpen, history: vi.fn(), finger: vi.fn(), togglePlayback: vi.fn(), step: vi.fn(),
    restart: vi.fn(), toggleEdit: vi.fn(), escape: vi.fn(),
  }
  useStudioShortcuts(actions)
  function press(key: string, modifiers = {}, input = false) {
    const preventDefault = vi.fn()
    listen.mock.calls[0][1]({ key, code: key === ' ' ? 'Space' : key, target: new Element(input), preventDefault, ...modifiers })
    return preventDefault
  }
  return { actions, press }
}

it('envía deshacer y ambas variantes de rehacer al historial del editor', () => {
  const { actions, press } = shortcuts()
  press('z', { ctrlKey: true })
  press('y', { ctrlKey: true })
  press('Z', { metaKey: true, shiftKey: true })
  expect(actions.history.mock.calls).toEqual([[true], [false], [false]])
})

it('asigna digitación y navega por eventos', () => {
  const { actions, press } = shortcuts()
  press('0')
  press('4')
  press('ñ')
  press('n')
  expect(actions.finger.mock.calls).toEqual([[{ finger: 0 }], [{ finger: 4 }], [{ rightHand: 'ñ' }], [{ rightHand: 'ñ' }]])
  press('ArrowLeft')
  press('ArrowRight')
  expect(actions.step.mock.calls).toEqual([[-1], [1]])
  expect(press(' ')).toHaveBeenCalled()
  expect(actions.togglePlayback).toHaveBeenCalledOnce()
})

it('respeta controles, modales y el modo de reproducción', () => {
  const { actions, press } = shortcuts()
  expect(press('z', { ctrlKey: true }, true)).not.toHaveBeenCalled()
  expect(actions.history).not.toHaveBeenCalled()
  expect(shortcuts(true, true).press(' ')).not.toHaveBeenCalled()
  expect(shortcuts(false).press('4')).not.toHaveBeenCalled()
})
