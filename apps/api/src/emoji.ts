import catalog from 'emoji-picker-element-data/en/emojibase/data.json' with { type: 'json' }

// Match complete catalog entries only. The empty reaction removes an existing one.
export const allowedReactions = new Set([''])
for (const item of catalog) {
  if (item.group === 2) continue
  allowedReactions.add(item.emoji)
  for (const skin of item.skins ?? []) allowedReactions.add(skin.emoji)
}
