// A game's name in the interface language (LB-31): a name the user typed always wins;
// known games (Genshin, Wuthering Waves…) have one name per language; everything else keeps its own name.
export function nameIn(game, lang) {
  if (!game) return ''
  const own = game.displayName || game.name || ''
  if (game.renamed || !game.names) return own
  return game.names[lang] || game.names.en || own
}

/** Every name a game goes by, for search: typing 原神 finds Genshin Impact in the English interface too */
export function searchText(game) {
  return [game?.displayName, game?.name, ...Object.values(game?.names || {})].filter(Boolean).join(' ').toLowerCase()
}
