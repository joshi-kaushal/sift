// Original sample conversations for the public preview and its separate demo.
type Scene = {
  id: string
  name: string
  minutes: number
  lines: string[]
  replies: string[]
  unread?: number
  group?: string[]
}
export const scenes: Scene[] = [
  {
    id: 'richard',
    name: 'Richard Hendricks',
    minutes: 2,
    lines: [
      'I think we finally have a stable build.',
      'The demo is in ten minutes.',
      'Actually, make that nine.',
      'I think I broke production again.',
    ],
    replies: [
      'Is the homepage loading for you?',
      'The demo server is running on my laptop.',
      'Okay. One more deploy.',
    ],
  },
  {
    id: 'erlich',
    name: 'Erlich Bachman',
    minutes: 9,
    unread: 2,
    lines: ['I just got off the phone with the designer.', 'We need a better logo.'],
    replies: [
      'It has to look good on a jet.',
      'Also on a very small sticker.',
      'How do you feel about orange?',
    ],
  },
  {
    id: 'dinesh',
    name: 'Dinesh Chugtai',
    minutes: 17,
    unread: 1,
    lines: ['I pushed a tiny change.', 'Please don’t tell Gilfoyle.'],
    replies: ['It worked on my machine.', 'Can you look at the build?', 'I owe you lunch.'],
  },
  {
    id: 'gilfoyle',
    name: 'Bertram Gilfoyle',
    minutes: 26,
    lines: ['Someone just pushed directly to main.', 'I already know.'],
    replies: [
      'The server logs have a better story.',
      'Have you tried reading the error?',
      'Fixed.',
    ],
  },
  {
    id: 'jared',
    name: 'Jared Dunn',
    minutes: 42,
    lines: ['I moved your investor call to three.', 'Have you eaten today?'],
    replies: [
      'I left a sandwich by your keyboard.',
      'The crusts are off, just in case.',
      'Please take a walk before the next meeting.',
    ],
  },
  {
    id: 'monica',
    name: 'Monica Hall',
    minutes: 61,
    lines: ['The deck looks good.', 'Investors want a demo.'],
    replies: [
      'Can we show them something by Friday?',
      'Ten minutes. No slides.',
      'Send me the numbers first.',
    ],
  },
  {
    id: 'gavin',
    name: 'Gavin Belson',
    minutes: 99,
    lines: ['Hooli has an opportunity for you.', 'Got a minute?'],
    replies: [
      'My assistant will call your assistant.',
      'Let’s talk acquisition.',
      'Lunch at the hangar?',
    ],
  },
  {
    id: 'piper',
    name: 'Pied Piper Engineering',
    minutes: 1,
    unread: 4,
    group: ['Dinesh', 'Gilfoyle', 'Richard', 'Jared'],
    lines: [
      'Who froze the release?',
      'The build did that all by itself.',
      'Can we get everyone in a room?',
      'The garage is free.',
      'When’s the demo?',
    ],
    replies: ['I’ll bring the adapters.', 'No more live deploys.', 'Running the benchmarks now.'],
  },
  {
    id: 'hostel',
    name: 'The Hacker Hostel',
    minutes: 11,
    unread: 2,
    group: ['Jian-Yang', 'Erlich', 'Jared'],
    lines: ['I need the garage.', 'For what?', 'Another startup.'],
    replies: ['Is the garage still available?', 'We need a bigger whiteboard.', 'Coffee is ready.'],
  },
  {
    id: 'hooli',
    name: 'Hooli Announcements',
    minutes: 34,
    group: ['Gavin', 'Hoover'],
    lines: ['A brief update on our new campus.', 'The new campus has a campus.'],
    replies: ['Please refer to the memo.', 'Parking details to follow.', 'The shuttle is outside.'],
  },
  {
    id: 'raviga',
    name: 'Raviga Capital',
    minutes: 48,
    group: ['Monica', 'Laurie'],
    lines: ['I sent the revised agenda.', 'The vote is at noon.'],
    replies: [
      'We’ll need the revenue forecast.',
      'Let’s review the deck first.',
      'See you in the boardroom.',
    ],
  },
]
