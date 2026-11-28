import { Modal } from './Modal'
import { useState } from 'react'
import type { Card, Deck, Format } from '../shared/types'
import { getAdapter } from '../shared/games/registry'
import { buildExportText } from '../shared/export'
import { renderDeckImage } from '../lib/deckImage'
import { dataUrlBytes, imageExtension } from '../shared/exportImage'
import { t } from '../shared/i18n'
import { deckToCode } from '../shared/riftboundDeckCode'
import { qrPath } from '../lib/qrCode'
import { SIM_FILE_EXTENSION, buildSimExport, simFormatsFor, type SimFormat } from '../shared/simExport'

interface Props {
  deck: Deck
  format: Format
  cardsById: Map<string, Card>
  onClose: () => void
}

/** The Electron app (which can read Yu-Gi-Oh images from its own cache) rather than the phone/web app. */
function isDesktopApp(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron')
}

export function ExportModal({ deck, format, cardsById, onClose }: Props) {
  const adapter = getAdapter(deck.gameId)
  const simFormats = simFormatsFor(deck.gameId)
  const [exportAs, setExportAs] = useState<'text' | SimFormat>('text')
  const text = exportAs === 'text' ? buildExportText(deck, adapter, format.label, cardsById) : buildSimExport(exportAs, deck, cardsById)
  const extension = exportAs === 'text' ? 'txt' : SIM_FILE_EXTENSION[exportAs]
  const [pasteUrl, setPasteUrl] = useState<string | null>(null)
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [pasting, setPasting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageNote, setImageNote] = useState<string | null>(null)
  const [generatingImage, setGeneratingImage] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  const [codeError, setCodeError] = useState<string | null>(null)
  const [qr, setQr] = useState<{ size: number; path: string } | null>(null)

  /** Riftbound: the deck code as a QR code, to scan into a phone, an event's registration or TCG Arena. */
  function toggleQr() {
    if (qr) return setQr(null)
    try {
      setQr(qrPath(deckToCode(deck, cardsById)))
      setCodeError(null)
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : String(err))
    }
  }

  /** Riftbound: the deck as a deck code (riftboundDeckCode.ts), for other deck builders and simulators. */
  async function handleCopyCode() {
    try {
      await window.api.clipboard.writeText(deckToCode(deck, cardsById))
      setCodeError(null)
      setCodeCopied(true)
      setTimeout(() => setCodeCopied(false), 1500)
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleCopy() {
    window.api.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  async function handlePaste() {
    setPasting(true)
    setPasteError(null)
    try {
      const url = await window.api.exportPaste(text)
      setPasteUrl(url)
    } catch (err) {
      setPasteError(err instanceof Error ? err.message : String(err))
    } finally {
      setPasting(false)
    }
  }

  async function handleSaveFile() {
    await window.api.exportSaveFile(text, `${deck.name.replace(/[^a-z0-9-_ ]/gi, '_')}.${extension}`)
  }

  async function handleGenerateImage() {
    setGeneratingImage(true)
    setImageError(null)
    setImageNote(null)
    try {
      const { dataUrl, missingImages } = await renderDeckImage(deck, adapter, cardsById)
      setImageDataUrl(dataUrl)
      setImageNote(
        missingImages === 0
          ? null
          : t.exportDeck.missingImages(missingImages) + (deck.gameId === 'yugioh' && !isDesktopApp() ? t.exportDeck.ygoPhoneNote : ''),
      )
    } catch (err) {
      setImageError(err instanceof Error ? err.message : String(err))
    } finally {
      setGeneratingImage(false)
    }
  }

  async function handleSaveImage() {
    if (!imageDataUrl) return
    await window.api.exportSaveImage(imageDataUrl, `${deck.name.replace(/[^a-z0-9-_ ]/gi, '_')}.${imageExtension(imageDataUrl)}`)
  }

  return (
    <Modal label={t.exportDeck.title(deck.name)} className="export-modal" onClose={onClose}>
      <div className="modal-header">
        <span>{t.exportDeck.title(deck.name)}</span>
        <button className="btn" onClick={onClose}>
          {t.common.close}
        </button>
      </div>
      <label className="export-as">
        {t.exportDeck.exportAs}{' '}
        <select value={exportAs} onChange={(e) => { setExportAs(e.target.value as 'text' | SimFormat); setPasteUrl(null) }}>
          <option value="text">{t.exportDeck.simFormats.text}</option>
          {simFormats.map((f) => (
            <option key={f} value={f}>
              {t.exportDeck.simFormats[f]}
            </option>
          ))}
        </select>
      </label>
      {exportAs !== 'text' && <div className="text-dim export-as-hint">{t.exportDeck[`${exportAs}Hint`]}</div>}
      <textarea className="export-textarea" readOnly value={text} />
      <div className="export-actions">
        <button className="btn" onClick={handleCopy}>
          {copied ? t.common.copied : t.exportCommon.copyToClipboard}
        </button>
        <button className="btn" onClick={handleSaveFile}>
          {exportAs === 'text' ? t.exportCommon.saveTxt : t.exportDeck.saveAs(extension)}
        </button>
        <button className="btn btn-primary" onClick={handlePaste} disabled={pasting}>
          {pasting ? t.exportCommon.uploading : t.exportCommon.pasteLink}
        </button>
        <button className="btn" onClick={handleGenerateImage} disabled={generatingImage}>
          {generatingImage ? t.exportCommon.rendering : t.exportCommon.exportImage}
        </button>
        {deck.gameId === 'riftbound' && (
          <button className="btn" onClick={() => void handleCopyCode()} title={t.exportDeck.deckCodeTitle}>
            {codeCopied ? t.exportDeck.deckCodeCopied : t.exportDeck.copyDeckCode}
          </button>
        )}
        {deck.gameId === 'riftbound' && (
          <button className="btn" onClick={toggleQr} aria-pressed={qr != null}>
            {qr ? t.exportDeck.hideQr : t.exportDeck.showQr}
          </button>
        )}
      </div>
      {pasteUrl && (
        <div className="paste-result">
          <input readOnly value={pasteUrl} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn" onClick={() => window.api.clipboard.writeText(pasteUrl)}>
            {t.common.copyLink}
          </button>
          <button className="btn" onClick={() => window.api.system.openExternal(pasteUrl)}>
            {t.common.open}
          </button>
        </div>
      )}
      {codeError && <div className="sync-error">{t.exportDeck.deckCodeFailed(codeError)}</div>}
      {qr && (
        <div className="export-qr">
          {/* Always black on white, whatever the theme: that's what camera apps read best. */}
          <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" role="img" aria-label={t.exportDeck.qrLabel}>
            <rect x={-4} y={-4} width={qr.size + 8} height={qr.size + 8} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <span className="text-dim">{t.exportDeck.qrHint}</span>
        </div>
      )}
      {pasteError && <div className="sync-error">{t.exportCommon.uploadFailed(pasteError)}</div>}
      {imageError && <div className="sync-error">{t.exportCommon.imageFailed(imageError)}</div>}
      {imageNote && <div className="text-dim">{imageNote}</div>}
      {imageDataUrl && (
        <div className="image-preview">
          <img src={imageDataUrl} alt={t.exportDeck.imageAlt(deck.name)} />
          <button className="btn btn-primary" onClick={handleSaveImage}>
            {t.exportCommon.saveImage((dataUrlBytes(imageDataUrl) / 1048576).toFixed(1))}
          </button>
        </div>
      )}
    </Modal>
  )
}
