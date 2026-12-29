// @vitest-environment jsdom
import { it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Formatted } from '../apps/web/src/Formatted'
it('renders only fixed tags and preserves mentions and search inside nested formatting', () => {
  const { container } = render(
    <Formatted
      text={'*Hi _there_ @12* ~past~ <img src=x onerror=alert(1)> [click](javascript:alert(1))'}
      names={new Map([['@12', 'Sam']])}
      term="there"
    />,
  )
  expect(container.querySelector('strong em mark')?.textContent).toBe('there')
  expect(container.querySelector('.mention-name')?.textContent).toBe('@Sam')
  expect(container.querySelector('s')?.textContent).toBe('past')
  expect(container.querySelector('img,script,a')).toBeNull()
  expect(container.textContent).toContain('<img src=x')
})
it('keeps code, unbalanced markers, arithmetic and embedded underscores literal', () => {
  const { container } = render(
    <Formatted text={'`*literal*`\n```a\n~b~```\n> quote\n- one\nfoo_bar_baz 2 * 3 *oops'} />,
  )
  expect(container.querySelectorAll('code')).toHaveLength(2)
  expect(container.querySelector('.message-quotation')?.textContent).toBe('quote')
  expect(container.textContent).toBe('*literal*\na\n~b~\nquote\n• one\nfoo_bar_baz 2 * 3 *oops')
})
