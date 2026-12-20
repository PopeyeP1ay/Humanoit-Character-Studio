import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'

import {existsSync,readFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'

if (!process.env.HUMANOIT_HOME && existsSync('humanoit-home.local')) {
  const home = readFileSync('humanoit-home.local','utf8').trim()
  if (!isAbsolute(home)) throw Error('Expected an absolute directory in humanoit-home.local')
  process.env.HUMANOIT_HOME = home
}

const owned = new Set()
let stopping = false

function stop(error) {
  if (stopping) return
  stopping = true
  if (error) {
    console.error(error.message)
    process.exitCode = 1
  }
  for (const child of owned) child.kill()
}

for (const signal of ['SIGINT', 'SIGBREAK', 'SIGTERM'])
  process.on(signal, () => stop())

async function ready(url, title) {
  try {
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(5000)})
    if (response.ok && (await response.text()).includes('<title>' + title + '</title>')) return true
    throw Error(url + ' did not return ' + title + '. Check for a port conflict.')
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false
    throw error
  }
}

async function ensure(script, url, title) {
  if (await ready(url, title)) {
    console.log('Using running ' + title)
    return
  }
  if (stopping) return
  console.log('Starting ' + title + ' ...')
  const child = spawn(process.execPath, [script], {stdio: 'inherit'})
  owned.add(child)
  child.once('error', stop)
  child.once('exit', (code, signal) => {
    owned.delete(child)
    if (!stopping) stop(Error(title + ' stopped (' + (signal ?? code) + ').'))
  })
  const deadline = Date.now() + 300000
  while (!stopping) {
    if (await ready(url, title)) return
    if (Date.now() >= deadline) throw Error('Timed out waiting for ' + title)
    await delay(500)
  }
}

try {
  await ensure('companion/main.mjs', 'http://127.0.0.1:5868/', 'Humanoit Companion')
  if (!stopping) await ensure('scripts/start-editor.mjs', 'http://127.0.0.1:5848/editor', 'Humanoit Editor')
  if (!stopping) {
    // Keep the localhost origin so the browser retains existing projects and pairing.
    const url = 'http://localhost:5848/editor'
    console.log('Opening ' + url)
    if (owned.size) console.log('Keep this console open. Press Ctrl+C to stop services started here.')
    const browser = spawn('cmd.exe', ['/d', '/c', 'start', '""', url], {windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true})
    const manual = () => console.warn('Open ' + url + ' in your browser.')
    browser.on('error', manual)
    browser.on('exit', code => { if (code) manual() })
  }
} catch (error) {
  stop(error)
}
