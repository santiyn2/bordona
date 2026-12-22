import { useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Redo2, RotateCcw, Undo2, Volume2, X } from 'lucide-react'
import { changeBar, changeDuration, changeSignature, insertRest, removeRest, setBarre, updateEvent } from '../music/edit'
import { reestimateAscii } from '../music/asciiParser'
import { DYNAMICS, dynamicName } from '../music/expression'
import { fingerColors } from '../music/fingering'
import { DURATIONS, FINGERS, RIGHT_HAND, STRINGS, TECHNIQUES, type Note, type Song, type SongEvent } from '../types/song'
import type { Piece } from '../storage/library'
import type { Player } from '../hooks/usePlayer'
import { NumberField, Tool } from './ui'

export type ApplyEdit = (song: Song, focus?: string, flags?: string[]) => void
export type NoteSelection = { id: string; index: number }

export function selectedNoteIndex(event: SongEvent, selection: NoteSelection) {
  return event.id === selection.id ? Math.min(event.notes.length - 1, selection.index) : 0
}

type Props = {
  piece: Piece; player: Player; select: (s: NoteSelection) => void; selection: NoteSelection
  close: () => void; apply: ApplyEdit; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean
}

const durationLabels = ['4', '2', '1½', '1', '¾', '½', '⅓', '¼']
const durationNames = ['Redonda', 'Blanca', 'Negra con puntillo', 'Negra', 'Corchea con puntillo', 'Corchea', 'Tresillo', 'Semicorchea']
const techniqueNames = ['Normal', 'Ligado h', 'Ligado p', 'Slide', 'Vibrato', 'Armónico', 'Apagada']
const meters = ['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8']

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="edit-group"><h3>{title}</h3>{children}</section>
}

function Options({ children, label }: { children: ReactNode; label: string }) {
  return <div className="choices" role="group" aria-label={label}>{children}</div>
}

export function Editor({ piece, player, close, apply, selection, select, canUndo, undo, canRedo, redo }: Props) {
  const { song, ambiguousIds, ascii } = piece
  const { current: item, bar } = player
  const e = item?.event
  const at = e ? selectedNoteIndex(e, selection) : 0
  const n = e?.notes[at]
  const [individual, setIndividual] = useState(false)
  const custom = !!n && individual
  const flag = e && ambiguousIds.includes(e.id)
  const reviewed = () => ambiguousIds.filter(id => id !== e?.id)
  const update = (values: Partial<SongEvent>) => {
    if (item) apply(updateEvent(song, item, values), e?.id)
  }
  function note(values: Partial<Note>) {
    if (e) update({ notes: e.notes.map((old, i) => i === at ? { ...old, ...values } : old) })
  }
  function setDynamic(values: Pick<Note, 'velocity' | 'accent' | 'letRing'>) {
    if (custom) note(values)
    else if (e) update({ ...values, notes: e.notes.map(old => {
      const copy = { ...old }
      if ('velocity' in values) delete copy.velocity
      if ('accent' in values) delete copy.accent
      if ('letRing' in values) delete copy.letRing
      return copy
    }) })
  }
  const intensity = custom ? n.velocity ?? e!.velocity : e?.velocity
  const emphasized = custom ? n.accent ?? e!.accent : e?.accent
  const rings = custom ? n.letRing ?? e!.letRing : e?.letRing
  const barre = e?.barres?.[0]
  const m = bar.measure

  return <aside className="editor" aria-label="Editor de ritmo y expresión">
    <header className="editor-heading">
      <h2>Edición</h2>
      <div className="flex gap-1">
        <Tool label="Deshacer" title="Deshacer (Ctrl+Z / ⌘Z)" disabled={!canUndo} onClick={undo}><Undo2 size={17}/></Tool>
        <Tool label="Rehacer" title="Rehacer (Ctrl+Y / Ctrl+Mayús+Z / ⌘⇧Z)" disabled={!canRedo} onClick={redo}><Redo2 size={17}/></Tool>
        <Tool label="Cerrar edición" onClick={close}><X size={19}/></Tool>
      </div>
    </header>
    <div className="edit-navigation">
      <Tool label="Anterior en el editor" title="Anterior en el editor (←)" onClick={() => player.step(-1)}><ChevronLeft size={18}/></Tool>
      <strong>Compás {bar.index + 1}{item && ' · Evento ' + (item.local + 1)}</strong>
      <Tool label="Siguiente en el editor" title="Siguiente en el editor (→)" onClick={() => player.step(1)}><ChevronRight size={18}/></Tool>
      <Tool label="Escuchar evento" disabled={!item} onClick={() => item && player.seek(item.tick, true)}><Volume2 size={17}/></Tool>
    </div>
    <div className="editor-scroll">
      <Group title="Sección del compás">
        <div className="flex gap-1 items-center">
          <input key={bar.index + ':' + (m.section ?? '')} className="min-w-0 flex-1"
            type="text" aria-label="Nombre de sección" placeholder="Intro, Tema A, Coda…" defaultValue={m.section}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
            onBlur={event => {
              const section = event.currentTarget.value.trim() || undefined
              if (section !== m.section) apply(changeBar(song, bar.index, { section }))
            }}/>
          {m.section && <Tool label="Quitar sección" onClick={() => apply(changeBar(song, bar.index, { section: undefined }))}><X size={16}/></Tool>}
        </div>
      </Group>
      {e && item ? <>
        <Group title="Duración en negras">
          <Options label="Duración">
            {DURATIONS.map((d, i) => <button key={d} title={durationNames[i]} aria-label={durationNames[i]}
              aria-pressed={Math.abs(d - e.duration) < 0.001} onClick={() => apply(changeDuration(song, item, d), e.id, reviewed())}>
              {durationLabels[i]}
            </button>)}
          </Options>
          <div className="flex items-center justify-between flex-wrap gap-1">
            <button className="text-link" onClick={() => {
              if (e.notes.length) {
                const id = crypto.randomUUID()
                apply(insertRest(song, item, id), id)
              } else apply(removeRest(song, item), player.next?.event.id ?? player.timeline.events[item.index - 1]?.event.id, reviewed())
            }}>{e.notes.length ? '+ Insertar silencio' : 'Quitar silencio'}</button>
            {flag && <button className="text-link amber" onClick={() => apply(song, e.id, reviewed())}><Check size={13}/> Confirmar ritmo</button>}
          </div>
        </Group>
        {!!e.notes.length && <Group title="Digitación">
          <div className="note-choices flex gap-1.5 flex-wrap">
            {e.notes.map((other, i) => <button key={i} aria-pressed={i === at} data-auto={other.autoFinger}
              onClick={() => select({ id: e.id, index: i })}>{other.string}ª · {other.fret}{other.grace && ' ♫'}</button>)}
          </div>
          {n && <>
            <div className="edit-row"><span>Izquierda</span>
              <Options label="Dedo izquierdo">
                {FINGERS.map(d => <button key={d} title={'Tecla ' + d} aria-pressed={d === n.finger} style={{ color: fingerColors[d] }}
                  onClick={() => note({ finger: d, autoFinger: false })}>{d}</button>)}
              </Options>
            </div>
            <div className="edit-row"><span>Derecha</span>
              <Options label="Dedo derecho">
                {RIGHT_HAND.map(d => <button key={d} title={'Tecla ' + d} aria-pressed={d === n.rightHand}
                  onClick={() => note({ rightHand: d, autoFinger: false })}>{d}</button>)}
              </Options>
            </div>
            <Options label="Pulsación">
              {(['tirando', 'apoyando'] as const).map(s => <button key={s} className="capitalize" aria-pressed={(n.stroke ?? 'tirando') === s}
                onClick={() => note({ stroke: s })}>{s}</button>)}
              <button aria-pressed={!!n.grace} onClick={() => note({ grace: !n.grace })}>Adorno</button>
            </Options>
            <div className="edit-row">
              <label className="flex items-center gap-1.5">Traste
                <NumberField label="Traste de la nota" min={0} max={19} value={n.fret} onValue={fret => note({ fret, finger: fret === 0 ? 0 : n.finger || 1 })}/>
              </label>
              <select aria-label="Técnica" value={n.technique ?? 'normal'} onChange={ev => note({ technique: ev.target.value as Note['technique'] })}>
                {TECHNIQUES.map((t, i) => <option key={t} value={t}>{techniqueNames[i]}</option>)}
              </select>
            </div>
            {n.autoFinger && <button className="text-link" onClick={() => note({ autoFinger: false })}><Check size={14}/>Confirmar digitación sugerida</button>}
          </>}
          <div className="edit-row"><span>Cejilla</span>
            <Options label="Cejilla">
              {([undefined, 'half', 'full'] as const).map((type, i) => <button key={i} aria-pressed={barre?.type === type}
                onClick={() => update({ barres: setBarre(e, type) })}>{['Sin', 'Media', 'Completa'][i]}</button>)}
            </Options>
          </div>
          {barre && <div className="edit-row">
            <label>Traste <NumberField label="Traste de cejilla" min={1} max={19} value={barre.fret}
              onValue={v => update({ barres: [{ ...barre, fret: v }, ...(e.barres?.slice(1) ?? [])] })}/></label>
            {(['fromString', 'toString'] as const).map((field, i) => <label key={field}>{i ? 'A' : 'De'} <select
              value={barre[field]} onChange={change => update({ barres: [{ ...barre, [field]: Number(change.target.value) }, ...(e.barres?.slice(1) ?? [])] })}>
              {STRINGS.map(s => <option key={s} value={s}>{s}ª</option>)}
            </select></label>)}
          </div>}
        </Group>}
        <Group title="Expresión">
          {n && <>
            <Options label="Aplicar dinámica a">
              <button aria-pressed={!custom} onClick={() => setIndividual(false)}>Evento</button>
              <button aria-pressed={custom} onClick={() => setIndividual(true)}>Solo nota · {n.string}ª</button>
            </Options>
            <Options label="Dinámica">
              {Object.entries(DYNAMICS).map(([label, value]) => <button className="italic" key={label}
                aria-pressed={dynamicName(intensity) === label} onClick={() => setDynamic({ velocity: value })}>{label}</button>)}
            </Options>
            <div className="edit-row">
              <input type="range" aria-label="Intensidad" min="0.1" max="1" step="0.01" value={intensity}
                onChange={ev => setDynamic({ velocity: Number(ev.target.value) })}/>
              <span>{intensity?.toFixed(2)}</span>
            </div>
          </>}
          <Options label="Expresión de la pulsación">
            {n && <button aria-pressed={!!emphasized} onClick={() => setDynamic({ accent: !emphasized })}>Acento &gt;</button>}
            {n && <button aria-pressed={!!rings} onClick={() => setDynamic({ letRing: !rings })}>Dejar sonar</button>}
            <button aria-pressed={!!e.fermata} onClick={() => update({ fermata: !e.fermata })}>Calderón</button>
          </Options>
          {n && <Options label="Rasgueado">
            <button aria-pressed={!e.strum && !e.arpeggiated} onClick={() => update({ arpeggiated: false, strum: undefined })}>Ninguno</button>
            <button aria-pressed={!!e.arpeggiated} onClick={() => update({ arpeggiated: true, strum: undefined })}>Arpegio</button>
            {(['down', 'up'] as const).map(direction => <button key={direction} aria-pressed={e.strum?.direction === direction}
              onClick={() => update({ strum: { direction, spreadMs: e.strum?.spreadMs ?? 14 }, arpeggiated: false })}>
              {direction === 'down' ? '↓ Abajo' : '↑ Arriba'}
            </button>)}
          </Options>}
          {e.strum && <label className="edit-row">Rasgueado (ms entre cuerdas)
            <NumberField label="Separación en ms" min={10} max={20} value={e.strum.spreadMs ?? 14}
              onValue={v => update({ strum: { direction: e.strum!.direction, spreadMs: v } })}/>
          </label>}
          <div className="edit-row"><span>Apagar</span>
            <Options label="Apagar cuerdas">
              {STRINGS.map(s => <button key={s} aria-label={'Apagar cuerda ' + s} aria-pressed={!!e.muteStrings?.includes(s)}
                onClick={() => update({ muteStrings: e.muteStrings?.includes(s) ? e.muteStrings.filter(c => c !== s) : [...(e.muteStrings ?? []), s] })}>{s}</button>)}
            </Options>
          </div>
        </Group>
      </> : <p className="edit-hint">Elige una nota en la tablatura o avanza al siguiente evento.</p>}
      <Group title={'Tempo · Compás ' + (bar.index + 1)}>
        <div className="edit-row">
          <NumberField label="BPM del compás" min={1} max={600} placeholder="BPM" value={m.tempoBpm} optional={() => apply(changeBar(song, bar.index, { tempoBpm: undefined }), e?.id)}
            onValue={v => apply(changeBar(song, bar.index, { tempoBpm: v }), e?.id)} />
          <input aria-label="Etiqueta del compás" type="text" placeholder="Allegro, Copla, rit." value={m.tempoLabel ?? ''}
            onChange={ev => apply(changeBar(song, bar.index, { tempoLabel: ev.target.value || undefined }), e?.id)}/>
        </div>
      </Group>
      <Group title="Pieza">
        <input key={song.title} type="text" placeholder="Título" aria-label="Título de la pieza" defaultValue={song.title}
          onBlur={ev => { const title = ev.target.value.trim() || song.title; ev.target.value = title; if (title !== song.title) apply({ ...song, title }, e?.id) }}/>
        <div className="edit-row">
          <label>BPM base <NumberField min={1} max={600} label="BPM global" value={song.bpm} onValue={bpm => apply({ ...song, bpm }, e?.id)}/></label>
          <label>Compás <select aria-label="Compás global" value={song.timeSignature}
            onChange={ev => apply(changeSignature(song, ev.target.value), e?.id)}>
            {Array.from(new Set([song.timeSignature, ...meters])).map(signature => <option key={signature}>{signature}</option>)}
          </select></label>
        </div>
        {ascii && <button className="secondary" onClick={() => {
          const result = reestimateAscii(ascii, song)
          apply(result.song, e?.id, result.ambiguousIds)
        }}><RotateCcw size={15}/>Reestimar ritmo ASCII</button>}
      </Group>
    </div>
  </aside>
}
