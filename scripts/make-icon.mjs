// Fabrique resources/icon.ico, resources/icon.png et le petit logo de la barre de titre
// à partir de scripts/icon.png (le robot, 1024 px, coins déjà transparents).
// À lancer avec Electron, qui sert de moteur de rendu : npm run icon
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, app } from 'electron'

const root = join(import.meta.dirname, '..')
const source = readFileSync(join(root, 'scripts', 'icon.png'))
/** Tailles utilisées par Windows : barre des tâches, explorateur, zone de notification, écrans à haute densité. */
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]

/** Réduction par moitiés successives, puis à la taille finale : plus net qu'une réduction d'un coup. */
async function renderAll(sizes) {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await win.loadURL('about:blank')
  const script = `(async () => {
    const img = new Image()
    img.src = 'data:image/png;base64,${source.toString('base64')}'
    await img.decode()
    const draw = (from, size) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(from, 0, 0, size, size)
      return canvas
    }
    return ${JSON.stringify(sizes)}.map((size) => {
      let step = img
      let current = img.naturalWidth
      while (current / 2 >= size) {
        current /= 2
        step = draw(step, current)
      }
      return draw(step, size).toDataURL('image/png')
    })
  })()`
  const urls = await win.webContents.executeJavaScript(script)
  win.destroy()
  return urls.map((u) => Buffer.from(u.split(',')[1], 'base64'))
}

/** Fichier .ico contenant une image PNG par taille (format accepté depuis Windows Vista). */
function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = []
  let offset = 6 + 16 * images.length
  for (const { size, png } of images) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(png.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += png.length
    entries.push(e)
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  try {
    const pngs = await renderAll([...SIZES, 512])
    mkdirSync(join(root, 'resources'), { recursive: true })
    mkdirSync(join(root, 'src', 'renderer', 'src', 'assets'), { recursive: true })
    writeFileSync(join(root, 'resources', 'icon.ico'), ico(SIZES.map((size, i) => ({ size, png: pngs[i] }))))
    writeFileSync(join(root, 'resources', 'icon.png'), pngs.at(-1))
    writeFileSync(join(root, 'src', 'renderer', 'src', 'assets', 'logo.png'), pngs[SIZES.indexOf(64)])
    console.log(`icône écrite : ${SIZES.join(', ')} px, et 512 px en PNG`)
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  }
  app.quit()
})
