import type { Chat, Message } from '@sift/shared'

type Row = [string, string, string, number, number?, string?]
const people: Row[] = [
  ['maya@demo', 'Maya Chen', 'I think we have a winner 🌞', 2],
  ['arjun@demo', 'Arjun Mehta', 'Are we still on for dinner tonight?', 17, 2],
  ['sofia@demo', 'Sofia Reyes', 'Sent you the playlist!', 49, 1],
  ['noah@demo', 'Noah Brooks', 'That works for me', 92, 0],
  ['isha@demo', 'Isha Patel', 'Let’s catch up this weekend', 175, 0],
  ['eli@demo', 'Eli Parker', 'Photo', 1440, 0],
  ['lena@demo', 'Lena Park', 'Loved the book, thank you!', 1570, 0],
  ['adam@demo', 'Adam West', 'See you on Sunday', 2880, 0],
  ['zoe@demo', 'Zoe Brooks', 'Have a good trip!', 4320, 0],
  ['coffee@g', 'Coffee Club', 'Sunday at ten?', 1, 300, 'Mira'],
  ['studio@g', 'Print Studio', 'The proofs are ready', 65, 0, 'Jay'],
]
const older = [
  'How was your trip?',
  'So good. The lake was completely still.',
  'Did you get time to sketch?',
  'Yes! I filled up a whole notebook.',
  'Now I want to see it.',
  'I’ll bring it to the studio.',
  'Are you making prints again?',
  'I want to try a small series.',
  'The mountains would look great.',
  'That was my favorite part of the hike.',
  'How about a cabin by the water?',
  'Let me try that.',
  'Do we have paper left?',
  'There’s a stack by the window.',
  'Perfect, thank you!',
  'Anytime.',
]
export function fixtures(now: number) {
  return people.map(([id, name, last, minutes, unread, sender], avatar) => {
    const at = now - minutes * 60000
    const messages: Message[] = []
    function add(
      text: string,
      ago: number,
      from: Message['from'] = 'them',
      type: Message['type'] = 'text',
    ) {
      const fields = {
        id: id + '#' + String(messages.length).padStart(4, '0'),
        chatId: id,
        at: at - ago * 60000,
        from,
        sender: from === 'them' ? sender : undefined,
        text,
      }
      messages.push(
        type === 'text'
          ? { ...fields, type }
          : { ...fields, type, art: avatar === 0 ? 'alpine' : undefined },
      )
    }
    if (avatar === 0) {
      older.forEach((text, i) => add(text, 1440 + (older.length - i) * 3, i % 2 ? 'them' : 'me'))
      add('Hey! Remember that little cabin by the lake?', 14)
      add('Of course. Best part of the trail!', 12, 'me')
      add('I finally finished the print ✨', 9)
      add('Alpine lake print', 9, 'them', 'attachment')
      add('Oh wow, I love the colors. Save me one?', 4, 'me')
    } else if (sender && unread) {
      for (let i = 1; i < unread; i++)
        add(['I’ll bring the beans', 'Who else is coming?', 'Count me in!'][i % 3], unread - i)
    } else if (avatar === 1) add('Hey, just checking in.', 3)
    else if (avatar === 3) add('How about half past six?', 5)
    else if (avatar === 4) add('How was your week?', 14, 'me')
    add(last, 0, avatar === 3 ? 'me' : 'them', avatar === 5 ? 'attachment' : 'text')
    const chat: Chat = {
      id,
      name,
      avatar,
      kind: sender ? 'group' : 'personal',
      last: messages.at(-1)!,
      unread,
    }
    const unseen = new Set(messages.slice(messages.length - (unread ?? 0)).map((m) => m.id))
    return { chat, messages, unseen }
  })
}
