// Descarga los precios del Ministerio y deja un JSON compacto en public/data/prices.json
//
// Si el Ministerio no responde (caídas o mantenimiento), no falla: reutiliza el
// fichero publicado en la web para no perderlo y avisa al workflow con
// fresh=false, que en las ejecuciones programadas se salta el despliegue.
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { MITECO_URL, parseMiteco } from '../src/lib/prices.js'

const PUBLISHED_URL = 'https://gabrielgl98.github.io/gasolinera-ruta/data/prices.json'
const OUT = 'public/data/prices.json'

async function setOutput(fresh) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `fresh=${fresh}\n`)
}

async function fromMinistry() {
  for (let i = 1; i <= 4; i++) {
    try {
      const res = await fetch(MITECO_URL, { signal: AbortSignal.timeout(90_000) })
      if (res.ok) {
        const data = parseMiteco(await res.json())
        if (data.stations.length >= 5000) return data
        console.error(`Intento ${i}: solo ${data.stations.length} gasolineras, respuesta incompleta`)
      } else {
        console.error(`Intento ${i}: HTTP ${res.status}`)
      }
    } catch (err) {
      console.error(`Intento ${i}: ${err.message}`)
    }
    if (i < 4) await new Promise((r) => setTimeout(r, 5000 * i))
  }
  return null
}

await mkdir('public/data', { recursive: true })

const data = await fromMinistry()
if (data) {
  await writeFile(OUT, JSON.stringify(data))
  console.log(`${data.stations.length} gasolineras guardadas (${data.fecha}).`)
  await setOutput(true)
} else {
  console.log('::warning::El Ministerio no responde; se mantienen los últimos precios publicados.')
  try {
    const res = await fetch(PUBLISHED_URL, { signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    await writeFile(OUT, await res.text())
    console.log('Reutilizado el fichero de precios publicado.')
  } catch (err) {
    console.log(`No se pudo recuperar el fichero publicado (${err.message}); la app irá al Ministerio.`)
  }
  await setOutput(false)
}
