/// <reference types="vite/client" />
import agentInstructions from './agents.md?raw'

const jump = document.querySelector<HTMLButtonElement>('.jump')!
const chapters = document.getElementById('chapters')!
const links = Array.from(chapters.querySelectorAll('a'))
const sections = links.map((link) => document.getElementById(link.hash.slice(1))!)

function markCurrent() {
  const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2
  const index = atEnd
    ? links.length - 1
    : sections.reduce(
        (current, section, i) => (section.getBoundingClientRect().top <= 110 ? i : current),
        0,
      )
  links.forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  })
  jump.textContent = links[index].textContent
}
markCurrent()
window.addEventListener('scroll', markCurrent, { passive: true })
window.addEventListener('resize', markCurrent)
jump.onclick = () =>
  jump.setAttribute('aria-expanded', String(jump.getAttribute('aria-expanded') !== 'true'))
chapters.onclick = () => jump.setAttribute('aria-expanded', 'false')
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && jump.getAttribute('aria-expanded') === 'true') {
    jump.setAttribute('aria-expanded', 'false')
    jump.focus()
  }
})

const copyAgents = document.getElementById('copy-agents') as HTMLButtonElement | null
if (copyAgents) {
  const label = copyAgents.querySelector('span')!
  const original = label.textContent ?? 'Copy for agents'
  copyAgents.onclick = async () => {
    try {
      await navigator.clipboard.writeText(agentInstructions)
      label.textContent = 'Copied'
    } catch {
      const area = document.createElement('textarea')
      area.value = agentInstructions
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.append(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      label.textContent = ok ? 'Copied' : 'See agents.md'
    }
    window.setTimeout(() => {
      label.textContent = original
    }, 2200)
  }
}

document.querySelectorAll<HTMLPreElement>('pre[data-label]').forEach((block) => {
  const code = block.querySelector('code')!
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Copy'
  button.setAttribute('aria-label', 'Copy ' + block.dataset.label)
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '')
      button.textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      window.getSelection()?.removeAllRanges()
      window.getSelection()?.addRange(range)
      button.textContent = 'Selected'
    }
    window.setTimeout(() => {
      button.textContent = 'Copy'
    }, 2000)
  }
  block.prepend(button)
})
