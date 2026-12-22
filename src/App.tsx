import { timbres } from './audio/profiles'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { AudioLines, Check, ChevronDown, CircleHelp, Download, FileUp, LibraryBig, PenLine, X } from 'lucide-react'
import { engine } from './audio/engine'
import { Guitar } from './components/Guitar'
import { Tablature } from './components/Tablature'
import { Editor, selectedNoteIndex, type ApplyEdit, type NoteSelection } from './components/Editor'
import { Help, ImportDialog, LibraryDialog, type Installation } from './components/Dialogs'
import { Transport } from './components/Transport'
import { Popover, Tool } from './components/ui'
import { useStudioShortcuts } from './hooks/useStudioShortcuts'
import { updateEvent } from './music/edit'
import { usePlayer } from './hooks/usePlayer'
import { DEMO_ID } from './music/demo'
import { STANDARD_TUNING } from './types/song'
import {
  defaults, exportJSON, readLibrary, removePiece, savePiece, savePreferences, starter, type Piece, type Preferences,
} from './storage/library'

type Settings = (settings: Partial<Preferences>) => void
type Modal = 'library' | 'json' | 'ascii' | 'help' | null

function AudioSelector({ prefs, configure }: { prefs: Preferences; configure: Settings }) {
  const mode = useSyncExternalStore(engine.subscribe, engine.mode)
  const timbre = useSyncExternalStore(engine.subscribe, () => engine.currentTimbre)
  return <Popover label="Sonido de la guitarra" className="audio-select"
    button={<><AudioLines size={16}/>{mode}<ChevronDown size={13}/></>}>
    {close => <div className="view-menu audio-menu">
      <div className="timbre-picker" role="group" aria-label="Timbre">
        {timbres.map(name => <button key={name} aria-pressed={name === timbre}
          onClick={() => engine.setTimbre(name)}>{name}</button>)}
      </div>
      <button aria-pressed={prefs.audio === 'auto'} onClick={() => { configure({ audio: 'auto' }); close() }}>
        <span>Automático<small>Muestras de nylon con síntesis de respaldo</small></span>
        {prefs.audio === 'auto' && <Check size={16}/>}
      </button>
      <button aria-pressed={prefs.audio === 'local'} onClick={() => { configure({ audio: 'local' }); close() }}>
        <span>Local Nylon<small>Cuerda pulsada por síntesis local</small></span>
        {prefs.audio === 'local' && <Check size={16}/>}
      </button>
    </div>}
  </Popover>
}

type EditHistory = { back: Piece[]; forward: Piece[] }

type StudioProps = {
  edits: EditHistory
  piece: Piece; pieces: Piece[]; prefs: Preferences; configure: Settings
  save: (value: Piece) => void; load: (value: Piece) => Promise<void>; remove: (value: Piece) => void
  error: (message: string) => void; offline: boolean; install?: () => void
}

function Studio({ edits, piece, pieces, prefs, configure, save, load, remove, error, offline, install }: StudioProps) {
  const { song } = piece
  const player = usePlayer(piece, prefs, error)
  const [modal, setModal] = useState<Modal>(null)
  const [editing, setEditing] = useState(false)
  const [focus, setFocus] = useState(false)
  const [selection, select] = useState<NoteSelection>({ id: '', index: 0 })
  const active = player.current?.event.id

  function show(next: Modal) {
    if (player.playing) player.pause()
    setModal(next)
  }
  function toggleEdit() {
    if (!editing) player.pause()
    setEditing(!editing)
  }
  const apply: ApplyEdit = (song, focusId, flags) => {
    edits.back = [...edits.back.slice(-49), piece]
    edits.forward = []
    if (song !== piece.song) player.afterEdit(focusId, editing)
    save({ ...piece, updated: Date.now(), song, ambiguousIds: flags ?? piece.ambiguousIds })
  }
  function history(revert: boolean) {
    const value = (revert ? edits.back : edits.forward).pop()
    if (!value) return
    const other = revert ? edits.forward : edits.back
    other.push(piece)
    if (value.song !== piece.song) player.afterEdit(active, editing)
    save({ ...value, updated: Date.now(), speed: piece.speed })
  }
  useStudioShortcuts({
    modalOpen: !!modal, editing, togglePlayback: player.toggle, step: player.step,
    restart: () => player.pause(true), toggleEdit, history,
    escape: () => editing ? setEditing(false) : setFocus(false),
    finger: change => {
      const item = player.current
      if (!item?.event.notes.length) return
      const index = selectedNoteIndex(item.event, selection)
      const notes = item.event.notes.map((note, i) => i === index ? { ...note, ...change, autoFinger: false } : note)
      apply(updateEvent(song, item, { notes }), item.event.id)
    },
  })

  return <div className={`studio${focus ? ' focus-mode' : ''}${editing ? ' editing' : ''}`}>
    <header className="app-header">
      <nav aria-label="Principal" className="header-inner">
        <div className="nav-group">
          <div className="brand"><img src="./bordona.svg" alt="" width="32" height="32"/>Bordona</div>
          <span className="separator"/>
          <Tool label="Biblioteca" className="nav-action" onClick={() => show('library')}>
            <LibraryBig size={18}/><span>Biblioteca</span>
          </Tool>
        </div>
        <div className="nav-group header-actions">
          {install && <Tool className="nav-action install" label="Instalar Bordona" onClick={install}><Download size={16}/><span>Instalar</span></Tool>}
          <Tool label="Importar" className="nav-action" onClick={() => show('ascii')}><FileUp size={17}/><span>Importar</span></Tool>
          <Tool label="Exportar JSON" className="nav-action" onClick={() => exportJSON(song)}><Download size={17}/><span>Exportar</span></Tool>
          <span className="separator"/>
          <Tool label="Guía y atajos" onClick={() => show('help')}><CircleHelp size={19}/></Tool>
        </div>
      </nav>
    </header>
    <div className="workspace">
      <main className="study">
        <section className="title-row">
          <div className="min-w-0">
            <div className="title-inline">
              <h1 title={song.title}>{song.title}</h1>
              <span className="source-badge">{song.source}</span>
            </div>
            <div className="metadata">
              {song.composer && <span className="composer">{song.source === 'demo' ? 'Estudio en mi menor' : song.composer}</span>}
              <span>{song.timeSignature}</span>
              <span>{song.measures.length} {song.measures.length === 1 ? 'compás' : 'compases'}</span>
              <span className="tuning-info">{song.tuning.join() === STANDARD_TUNING.join() ? 'Afinación estándar' : song.tuning.join(' ')}</span>
              {!!song.capo && <span>Capo {song.capo}</span>}
            </div>
          </div>
          <div className="song-tools">
            <AudioSelector prefs={prefs} configure={configure}/>
            <Tool label={editing ? 'Terminar edición' : 'Editar'} className="edit-toggle" aria-pressed={editing} onClick={toggleEdit}>
              {editing ? <Check size={16}/> : <PenLine size={16}/>}<span>{editing ? 'Listo' : 'Editar'}</span>
            </Tool>
          </div>
        </section>
        <Guitar song={song} player={player} prefs={prefs} configure={configure}/>
        <Tablature piece={piece} player={player} zoom={prefs.zoom} setZoom={zoom => configure({ zoom })}
          focusMode={focus} toggleFocus={() => setFocus(!focus)}
          onNote={(event, index) => select({ id: event.id, index })}
          review={() => {
            const flags = new Set(piece.ambiguousIds)
            const pending = player.timeline.events.filter(e => flags.has(e.event.id))
            const next = pending.find(e => e.tick >= player.clock.tick + (editing ? 1 : 0)) ?? pending[0]
            if (!next) return
            player.pause()
            player.seek(next.tick, true)
            select({ id: next.event.id, index: 0 })
            setEditing(true)
          }}/>
      </main>
      {editing && <Editor piece={piece} player={player} selection={selection} select={select} close={() => setEditing(false)}
        apply={apply} canUndo={!!edits.back.length} canRedo={!!edits.forward.length}
        undo={() => history(true)} redo={() => history(false)} />}
    </div>
    <Transport player={player} prefs={prefs} configure={configure} piece={piece}
      setSpeed={speed => save({ ...piece, speed })} setBase={bpm => apply({ ...song, bpm })}/>
    {modal === 'library' && <LibraryDialog pieces={pieces} active={song.id} close={() => setModal(null)}
      open={p => { setModal(null); configure({ active: p.song.id }) }} remove={p => { setModal(null); remove(p) }} add={() => setModal('ascii')}/>}
    {(modal === 'ascii' || modal === 'json') && <ImportDialog initial={modal} close={() => setModal(null)} load={async p => { await load(p); setModal(null) }}/>}
    {modal === 'help' && <Help offline={offline} install={install} close={() => setModal(null)}/>}
  </div>
}

export default function App() {
  const [prefs, setPrefs] = useState(defaults)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [toast, setToast] = useState('')
  const [install, setInstall] = useState<Installation>()
  const [offline, setOffline] = useState(false)
  const [histories] = useState(() => new Map<string, EditHistory>())
  const [version, setVersion] = useState(0)
  const persistError = useCallback(() => setToast('IndexedDB no está disponible. Exporta tu JSON antes de cerrar.'), [])

  useEffect(() => {
    void readLibrary().then(({ prefs, pieces, warnings }) => {
      if (warnings.length) setToast(warnings.join(' '))
      setPrefs(prefs)
      setPieces(pieces)
    }).catch(() => { setPieces([starter()]); persistError() })
    const prompt = (e: Event) => { e.preventDefault(); setInstall(e as Installation) }
    const installed = () => setInstall(undefined)
    window.addEventListener('beforeinstallprompt', prompt)
    window.addEventListener('appinstalled', installed)
    if (navigator.serviceWorker) void navigator.serviceWorker.ready.then(() => setOffline(true))
    return () => {
      window.removeEventListener('beforeinstallprompt', prompt)
      window.removeEventListener('appinstalled', installed)
    }
  }, [persistError])
  const piece = pieces.find(p => p.song.id === prefs.active)
  const ready = !!piece
  useEffect(() => { if (ready) void savePreferences(prefs).catch(persistError) }, [prefs, ready, persistError])
  const configure: Settings = change => setPrefs(prev => ({ ...prev, ...change }))
  function save(value: Piece) {
    void savePiece(value).catch(() => setToast('No se guardaron los cambios. Comprueba el espacio disponible o exporta la pieza antes de cerrar.'))
    setPieces(old => old.map(p => p.song.id === value.song.id ? value : p))
  }
  async function load(value: Piece) {
    if (value.song.id === DEMO_ID) throw new Error('Este id pertenece a la demo. Cambia el id del JSON para importar una pieza independiente.')
    try { await savePiece(value) } catch {
      throw new Error('No se pudo guardar la pieza en IndexedDB. Comprueba el espacio disponible y los permisos del navegador.')
    }
    histories.delete(value.song.id)
    setPieces(old => [value, ...old.filter(p => p.song.id !== value.song.id)])
    setVersion(v => v + 1)
    configure({ active: value.song.id })
  }
  async function remove(value: Piece) {
    if (value.song.id === DEMO_ID) {
      histories.delete(DEMO_ID)
      save(starter())
      if (prefs.active === DEMO_ID) setVersion(v => v + 1)
    } else {
      try { await removePiece(value.song.id) } catch {
        setToast('No se pudo eliminar la pieza del almacenamiento local.')
        return
      }
      histories.delete(value.song.id)
      setPieces(old => old.filter(p => p.song.id !== value.song.id))
      setPrefs(current => current.active === value.song.id ? { ...current, active: DEMO_ID } : current)
    }
  }
  if (!piece) return <main className="initial-load"><img src="./bordona.svg" alt="Cargando Bordona" width="48"/></main>
  let edits = histories.get(piece.song.id)
  if (!edits) {
    edits = { back: [], forward: [] }
    histories.set(piece.song.id, edits)
  }
  return <>
    <Studio edits={edits} key={piece.song.id + '-' + version} piece={piece} prefs={prefs} pieces={pieces} configure={configure} error={setToast}
      save={save} load={load} remove={remove} offline={offline} install={install ? async () => {
        await install.prompt()
        await install.userChoice
        setInstall(undefined)
      } : undefined}/>
    {toast && <div role="alert" className="toast">{toast}<Tool label="Ocultar aviso" onClick={() => setToast('')}><X size={16}/></Tool></div>}
  </>
}
