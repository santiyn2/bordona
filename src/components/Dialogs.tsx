import { useRef, useState, type DragEvent } from 'react'
import { ArrowRight, Check, Download, FileJson2, FileUp, Music2, RotateCcw, Trash2 } from 'lucide-react'
import { parseAscii } from '../music/asciiParser'
import { DEMO_ID } from '../music/demo'
import { inspectImport } from '../music/repairJSON'
import { readJSON } from '../music/validation'
import { suggestFingering } from '../music/fingering'
import type { Piece } from '../storage/library'
import { Dialog, NumberField } from './ui'

const example = `e|0---2h3-2p0-|<12>---7---5-|
B|0-----------|-------------|
G|0-----------|-------------|
D|------------|-------------|
A|------------|0------------|
E|0-----------|-------------|`

export function ImportDialog({ close, load, initial }: { close: () => void; load: (piece: Piece) => Promise<void>; initial: 'ascii' | 'json' }) {
  const [tab, setTab] = useState(initial)
  const [ascii, setAscii] = useState('')
  const [json, setJson] = useState('')
  const [title, setTitle] = useState('')
  const [signature, setSignature] = useState('4/4')
  const [tempo, setTempo] = useState(96)
  const [error, setError] = useState('')
  const [repair, setRepair] = useState<ReturnType<typeof inspectImport>['repair']>()
  const [summary, setSummary] = useState('')
  function clearFeedback() {
    setError('')
    setRepair(undefined)
    setSummary('')
  }
  function applyRepair() {
    if (!repair) return
    setJson(repair.text)
    setSummary(repair.summary)
    setRepair(undefined)
    try { readJSON(repair.text); setError('') } catch (err) {
      setError(err instanceof Error ? err.message : 'Revisa los campos restantes.')
    }
  }
  const fileInput = useRef<HTMLInputElement>(null)
  async function pick(file?: File) {
    if (!file) return
    clearFeedback()
    try {
      const text = await file.text()
      if (/\.json$/i.test(file.name) || text.trim().startsWith('{')) {
        setJson(text)
        setTab('json')
      } else if (/\.(txt|tab)$/i.test(file.name)) {
        setAscii(text)
        setTitle(file.name.replace(/\.(txt|tab)$/i, ''))
        setTab('ascii')
      } else setError('Elige un archivo .json o una tablatura de texto .txt o .tab.')
    } catch { setError('No se pudo leer el archivo.') }
  }
  const [saving, setSaving] = useState(false)
  async function importSong() {
    if (saving) return
    setSaving(true)
    try {
      const common = { speed: 100, updated: Date.now() }
      if (tab === 'ascii') {
        const result = parseAscii(ascii, { id: crypto.randomUUID(), title, bpm: tempo, timeSignature: signature })
        await load({ ...result, ...common, ascii })
      } else {
        const result = inspectImport(json)
        if (result.repair || !result.song) {
          setRepair(result.repair)
          setError(result.error || 'Revisa las correcciones sugeridas. ' + result.repair?.summary)
          return
        }
        const song = suggestFingering(result.song)
        await load({ ...common, song: { ...song, source: 'json' }, ambiguousIds: [] })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar la pieza.')
    } finally { setSaving(false) }
  }
  function drop(e: DragEvent) { e.preventDefault(); void pick(e.dataTransfer.files[0]) }
  return <Dialog title="Importar pieza" close={close}>
    <form className="import-form" onDragOver={e => e.preventDefault()} onDrop={drop}
      onSubmit={e => { e.preventDefault(); importSong() }}>
      <div className="choices import-tabs">
        <button type="button" aria-pressed={tab === 'ascii'} onClick={() => { setTab('ascii'); clearFeedback() }}><Music2 size={16}/>Pegar ASCII</button>
        <button type="button" aria-pressed={tab === 'json'} onClick={() => { setTab('json'); clearFeedback() }}><FileJson2 size={16}/>Cargar JSON</button>
      </div>
      {tab === 'ascii' && <div className="import-row">
        <label>Título<input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Nueva tablatura"/></label>
        <label>Compás<select aria-label="Compás al importar" value={signature} onChange={e => setSignature(e.target.value)}>
          {['2/4', '3/4', '4/4', '5/4', '6/8', '9/8', '12/8', '2/2', '3/8'].map(s => <option key={s}>{s}</option>)}
        </select></label>
        <label>BPM<NumberField label="BPM al importar" min={1} max={600} value={tempo} onValue={setTempo}/></label>
      </div>}
      <div className="flex justify-between gap-2 items-center">
        <label htmlFor="source-text">{tab === 'ascii' ? 'Tablatura de seis cuerdas' : 'JSON de la pieza'}</label>
        {tab === 'ascii'
          ? <button type="button" className="text-link amber" onClick={() => { setAscii(example); setSignature('3/4') }}>Usar ejemplo</button>
          : <a className="text-link amber" href="./plantilla.json" download>Descargar plantilla</a>}
      </div>
      <textarea id="source-text" spellCheck={false} wrap="off" value={tab === 'ascii' ? ascii : json}
        placeholder={tab === 'ascii' ? example : '{\n  "id": "mi-obra",\n  "title": "Estudio",\n  "bpm": 96,\n  "timeSignature": "3/4",\n  "source": "json",\n  "measures": […]\n}'}
        onChange={e => { (tab === 'ascii' ? setAscii : setJson)(e.target.value); clearFeedback() }}/>
      <p>{tab === 'ascii' ? 'Pega uno o varios sistemas. Verás un rombo en los ritmos que conviene revisar.' : 'Pega el JSON o arrastra el archivo. Si ya existe una pieza con el mismo id, se reemplazará al importar.'}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      {tab === 'json' && repair && <button type="button" className="secondary" onClick={applyRepair}>Autocompletar y corregir</button>}
      {tab === 'json' && summary && <p role="status">{summary}</p>}
      <input type="file" ref={fileInput} hidden accept=".json,.txt,.tab" onChange={ev => { void pick(ev.target.files?.[0]); ev.target.value = '' }}/>
      <div className="dialog-actions">
        <button className="secondary" type="button" onClick={() => fileInput.current?.click()}><FileUp size={16}/>Abrir archivo</button>
        <button className="primary" type="submit" disabled={saving || !(tab === 'ascii' ? ascii : json).trim()}>Importar pieza<ArrowRight size={17}/></button>
      </div>
    </form>
  </Dialog>
}

export function LibraryDialog({ pieces, active, open, remove, close, add }: {
  pieces: Piece[]; active: string; open: (piece: Piece) => void; close: () => void
  remove: (piece: Piece) => void; add: () => void
}) {
  const [confirm, setConfirm] = useState('')
  return <Dialog title="Biblioteca" close={close}>
    <div className="library-list">
      {[...pieces].sort((a, b) => b.updated - a.updated).map(piece => {
        const { song } = piece
        const original = song.id === DEMO_ID
        return <div key={song.id} className="piece-row" data-current={active === song.id}>
          <button onClick={() => open(piece)} className="piece-info">
            <Music2 size={19}/>
            <span><strong>{song.title}</strong>
              <small>{song.source.toUpperCase()} · {song.timeSignature} · {song.bpm} BPM · {song.measures.length} compases</small>
            </span>
            {active === song.id && <Check size={17}/>}
          </button>
          {confirm === song.id
            ? <div className="flex flex-col gap-1">
              <button className="text-link danger" onClick={() => { setConfirm(''); remove(piece) }}>{original ? 'Restaurar demo' : 'Eliminar'}</button>
              <button className="text-link" onClick={() => setConfirm('')}>Cancelar</button>
            </div>
            : <button className="tool" aria-label={original ? 'Restaurar la demo original' : 'Eliminar ' + song.title}
              title={original ? 'Restaurar la demo original' : 'Eliminar pieza'} onClick={() => setConfirm(song.id)}>
              {original ? <RotateCcw size={16}/> : <Trash2 size={16}/>}
            </button>}
        </div>
      })}
    </div>
    <div className="dialog-actions">
      <p>Guardado en este dispositivo</p>
      <button className="primary" onClick={add}><FileUp size={16}/>Importar</button>
    </div>
  </Dialog>
}

export interface Installation extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function Help({ close, install, offline }: { close: () => void; install?: () => void; offline: boolean }) {
  return <Dialog title="Guía de estudio" close={close}>
    <div className="help-list">
      <h3>Reproducción</h3>
      <div><span>Reproducir o pausar</span><kbd>Espacio</kbd></div>
      <div><span>Paso a paso</span><span><kbd>←</kbd> <kbd>→</kbd></span></div>
      <div><span>Volver al inicio</span><kbd>Inicio</kbd></div>
      <div><span>Editar</span><kbd>E</kbd></div>
      <div><span>Salir de edición o concentración</span><kbd>Esc</kbd></div>
      <p>Arrastra la tablatura en pausa para recorrerla. Pulsa un número para escuchar el evento y ver su posición.</p>
      <h3>Digitación y ritmo</h3>
      <p>Los números indican la mano izquierda. La derecha usa p (pulgar), i (índice), m (medio), a (anular) y ñ (meñique). Un aro extra indica apoyando.</p>
      <p>El contorno discontinuo marca una sugerencia y la silueta tenue anticipa el siguiente evento. Un rombo debajo de la tablatura señala un ritmo estimado que puedes confirmar en Edición.</p>
      <h3>Instalación y uso sin conexión</h3>
      <p>{offline ? 'La aplicación ya está disponible sin conexión.' : 'Abre la versión de producción una vez con conexión para guardar la aplicación.'} Usa «Instalar aplicación» en el menú del navegador o «Añadir a pantalla de inicio» en Compartir.</p>
      {install && <button className="primary" onClick={install}><Download size={16}/>Instalar Bordona</button>}
      <a className="text-link" href="./nylon/CREDITOS.txt" download>Créditos de las muestras de nylon</a>
    </div>
  </Dialog>
}
