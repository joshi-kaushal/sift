import { useSyncExternalStore } from 'react'

type Colors = [
  background: string,
  paper: string,
  accent: string,
  outgoing: string,
  timestamp: string,
]
function palette(name: string, action: string, light: Colors, dark: Colors) {
  return { name, action, light, dark }
}

export const palettes = [
  palette(
    'Sift',
    '#bc4218',
    ['#f8f7f4', '#ffffff', '#a83a12', '#ffdfcb', '#863f27'],
    ['#191a19', '#242524', '#ffae82', '#683922', '#f9c8ad'],
  ),
  palette(
    'Classic',
    '#08765f',
    ['#efeae2', '#ffffff', '#00634f', '#d9fdd3', '#36654b'],
    ['#0b141a', '#18262d', '#56dfb8', '#005c4b', '#bce8dc'],
  ),
  palette(
    'Midnight',
    '#265ac8',
    ['#edf2fc', '#fafcff', '#204fb6', '#d4e3ff', '#2e5187'],
    ['#090f21', '#141e36', '#94bbff', '#1c3978', '#c5d9ff'],
  ),
  palette(
    'Forest',
    '#286d40',
    ['#e8efe5', '#fbfdf8', '#215b33', '#cde8c8', '#345c3a'],
    ['#101b14', '#1d2c21', '#92dfa5', '#285137', '#c2ebcb'],
  ),
  palette(
    'Lavender',
    '#7544b4',
    ['#f1ecfa', '#fdfbff', '#6636a1', '#e6d7ff', '#5a4080'],
    ['#191424', '#292136', '#cfacff', '#4e3376', '#e3ceff'],
  ),
  palette(
    'Mocha',
    '#875125',
    ['#f2e8da', '#fffbf5', '#74401e', '#f2d4b2', '#694020'],
    ['#211812', '#31251e', '#f3bb84', '#5d3b26', '#f5d3ae'],
  ),
  palette(
    'Rose',
    '#ae315d',
    ['#fceef2', '#fffafb', '#9e234d', '#ffd7e4', '#863552'],
    ['#25141d', '#351f29', '#ff9fbe', '#722843', '#ffd0df'],
  ),
  palette(
    'Nord',
    '#206987',
    ['#e5eef3', '#f9fcff', '#185b77', '#c9e9f4', '#30566a'],
    ['#202936', '#2e3949', '#9bddf5', '#30546a', '#d0edf8'],
  ),
  palette(
    'Monochrome',
    '#474747',
    ['#f2f2f2', '#ffffff', '#303030', '#dedede', '#474747'],
    ['#151515', '#242424', '#eeeeee', '#424242', '#dedede'],
  ),
  palette(
    'Obsidian',
    '#c33b0b',
    ['#ffffff', '#f6f6f6', '#a4350c', '#ffded0', '#843417'],
    ['#000000', '#101010', '#ff8c55', '#58240f', '#ffc9ad'],
  ),
]

type Mode = 'Light' | 'Dark' | 'System'
type Preference = { mode: Mode; palette: string; amoled: boolean }
export const defaults: Preference = { mode: 'System', palette: 'Sift', amoled: false }
const key = 'sift.appearance'
function read(): Preference {
  try {
    const stored = localStorage.getItem(key)
    const value = stored ? JSON.parse(stored) : { mode: localStorage.getItem('theme') }
    const name = value?.palette === 'AMOLED' ? 'Obsidian' : value?.palette
    return {
      mode: value?.mode === 'Light' || value?.mode === 'Dark' ? value.mode : 'System',
      palette: palettes.find((p) => p.name === name)?.name ?? defaults.palette,
      amoled: value?.amoled === true,
    }
  } catch {
    return defaults
  }
}

let current = { ...defaults, dark: false, temporary: false }
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function useAppearance() {
  return useSyncExternalStore(subscribe, () => current)
}
export function colors(p: (typeof palettes)[number], dark: boolean, amoled: boolean) {
  const [bg, paper, accent, out, timestamp] = dark ? p.dark : p.light
  const black = dark && amoled
  return {
    bg: black ? '#000000' : bg,
    paper: black ? '#000000' : paper,
    bubble: black ? '#161616' : paper,
    accent,
    out,
    'out-time': timestamp,
    action: p.action,
  }
}
function render({ mode, palette, amoled }: Preference, temporary: boolean) {
  const dark =
    mode === 'Dark' || (mode === 'System' && matchMedia('(prefers-color-scheme: dark)').matches)
  current = { mode, palette, amoled, dark, temporary }
  const root = document.documentElement
  root.dataset.theme = mode
  root.dataset.palette = palette
  root.dataset.dark = String(dark)
  root.dataset.black = String(dark && amoled)
  const tokens = colors(palettes.find((p) => p.name === palette) ?? palettes[0], dark, amoled)
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty('--' + name, value)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens.bg)
  listeners.forEach((listener) => listener())
}
export function initializeTheme() {
  render(read(), false)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (current.mode === 'System') render(current, current.temporary)
  })
}
export function changeAppearance(patch: Partial<Preference>) {
  const { mode, palette, amoled } = { ...current, ...patch }
  const next = { mode, palette, amoled }
  let temporary = false
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    temporary = true
  }
  render(next, temporary)
}
