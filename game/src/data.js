// The Ninth Bell — card, enemy, relic and event tables.
// A card is data plus an id; main.js holds the effect switch keyed by id,
// so adding a card here and one case there is the whole recipe.

export const CARDS = {
  // starter deck
  strike:   { name: 'Strike',      cost: 1, type: 'attack', rarity: 'starter', icon: '⚔', hue: 8,
              text: 'Deal 6 damage.', up: 'Deal 9 damage.' },
  guard:    { name: 'Guard',       cost: 1, type: 'skill',  rarity: 'starter', icon: '⛨', hue: 210,
              text: 'Gain 5 Block.', up: 'Gain 8 Block.' },
  toll:     { name: 'First Toll',  cost: 1, type: 'attack', rarity: 'starter', icon: '🔔', hue: 42,
              text: 'Deal 4 damage to ALL enemies.', up: 'Deal 6 damage to ALL enemies.' },
  // commons
  heavy:    { name: 'Heavy Toll',  cost: 2, type: 'attack', rarity: 'common', icon: '🔨', hue: 16,
              text: 'Deal 14 damage.', up: 'Deal 19 damage.' },
  twin:     { name: 'Twin Chimes', cost: 1, type: 'attack', rarity: 'common', icon: '🎐', hue: 190,
              text: 'Deal 4 damage twice.', up: 'Deal 6 damage twice.' },
  brace:    { name: 'Brace',       cost: 1, type: 'skill',  rarity: 'common', icon: '🧱', hue: 215,
              text: 'Gain 9 Block.', up: 'Gain 13 Block.' },
  kindle:   { name: 'Kindle',      cost: 0, type: 'skill',  rarity: 'common', icon: '🕯', hue: 36,
              text: 'Draw 2 cards. Exhaust.', up: 'Draw 3 cards. Exhaust.' },
  dart:     { name: 'Ember Dart',  cost: 1, type: 'attack', rarity: 'common', icon: '🏹', hue: 24,
              text: 'Deal 7 damage. Apply 1 Vulnerable.', up: 'Deal 10 damage. Apply 2 Vulnerable.' },
  sweep:    { name: 'Rope Sweep',  cost: 1, type: 'attack', rarity: 'common', icon: '🪢', hue: 96,
              text: 'Deal 6 damage to ALL. Apply 1 Weak.', up: 'Deal 8 damage to ALL. Apply 2 Weak.' },
  ashlung:  { name: 'Ash Lung',    cost: 1, type: 'skill',  rarity: 'common', icon: '🌫', hue: 140,
              text: 'Apply 5 Poison.', up: 'Apply 8 Poison.' },
  footwork: { name: 'Footwork',    cost: 1, type: 'power',  rarity: 'common', icon: '👣', hue: 160,
              text: 'Gain 2 Dexterity.', up: 'Gain 3 Dexterity.' },
  // uncommons
  shatter:  { name: 'Shatter',     cost: 2, type: 'attack', rarity: 'uncommon', icon: '💥', hue: 350,
              text: 'Deal 11 damage. Apply 2 Vulnerable.', up: 'Deal 15 damage. Apply 3 Vulnerable.' },
  resonance:{ name: 'Resonance',   cost: 1, type: 'skill',  rarity: 'uncommon', icon: '🎵', hue: 265,
              text: 'Draw 3 cards.', up: 'Draw 4 cards.' },
  wardbell: { name: 'Ward Bell',   cost: 2, type: 'skill',  rarity: 'uncommon', icon: '🛡', hue: 225,
              text: 'Gain 13 Block. Draw 1 card.', up: 'Gain 18 Block. Draw 1 card.' },
  crescendo:{ name: 'Crescendo',   cost: 1, type: 'power',  rarity: 'uncommon', icon: '📈', hue: 45,
              text: 'At the start of your turn, gain 1 Strength.', up: 'At the start of your turn, gain 2 Strength.' },
  ironchoir:{ name: 'Iron Choir',  cost: 1, type: 'power',  rarity: 'uncommon', icon: '🎼', hue: 200,
              text: 'At the start of your turn, gain 4 Block.', up: 'At the start of your turn, gain 6 Block.' },
  venom:    { name: 'Venom Peal',  cost: 2, type: 'skill',  rarity: 'uncommon', icon: '🧪', hue: 130,
              text: 'Apply 7 Poison to ALL enemies.', up: 'Apply 10 Poison to ALL enemies.' },
  rally:    { name: 'Rally',       cost: 0, type: 'skill',  rarity: 'uncommon', icon: '✨', hue: 50,
              text: 'Gain 1 Energy. Exhaust.', up: 'Gain 2 Energy. Exhaust.' },
  riposte:  { name: 'Riposte',     cost: 1, type: 'attack', rarity: 'uncommon', icon: '🗡', hue: 330,
              text: 'Gain 6 Block. Deal damage equal to your Block.', up: 'Gain 9 Block. Deal damage equal to your Block.' },
  // rares
  ninth:    { name: 'The Ninth Bell', cost: 3, type: 'attack', rarity: 'rare', icon: '🌕', hue: 40,
              text: 'Deal 26 damage to ALL enemies.', up: 'Deal 34 damage to ALL enemies.' },
  stillness:{ name: 'Stillness',   cost: 2, type: 'skill',  rarity: 'rare', icon: '🌙', hue: 250,
              text: 'Gain 2 Energy. Draw 2 cards. Exhaust.', up: 'Gain 2 Energy. Draw 3 cards. Exhaust.' },
  phoenix:  { name: 'Phoenix Toll',cost: 2, type: 'attack', rarity: 'rare', icon: '🔥', hue: 20,
              text: 'Deal 16 damage. Heal 4 HP.', up: 'Deal 22 damage. Heal 6 HP.' },
  avalanche:{ name: 'Avalanche of Bells', cost: 2, type: 'attack', rarity: 'rare', icon: '❄', hue: 195,
              text: 'Deal 3 damage 5 times to random enemies.', up: 'Deal 4 damage 5 times to random enemies.' },
  heart:    { name: 'Ember Heart', cost: 2, type: 'power',  rarity: 'rare', icon: '❤', hue: 0,
              text: 'Gain 1 Energy at the start of each turn.', up: 'Gain 1 Energy and draw 1 extra card each turn.' },
};

export const REWARD_POOL = Object.keys(CARDS).filter((id) => CARDS[id].rarity !== 'starter');

export const RELICS = {
  clapper:  { name: 'Cracked Clapper', icon: '🔔', text: 'Your first attack each combat deals +6 damage.' },
  lantern:  { name: 'Storm Lantern',   icon: '🏮', text: 'Start each combat with 8 Block.' },
  boots:    { name: 'Dry Boots',       icon: '🥾', text: 'Draw 1 extra card on turn 1 of each combat.' },
  bellrope: { name: 'Bell Rope',       icon: '🪢', text: 'Gain 1 Energy on turn 1 of each combat.' },
  idol:     { name: 'Gilded Idol',     icon: '🗿', text: 'Gain 40% more gold from battles.' },
  kettle:   { name: 'Ember Kettle',    icon: '🫖', text: 'Heal 4 HP after each battle.' },
  eye:      { name: 'Moth Eye',        icon: '👁', text: 'Enemies start combat with 1 Vulnerable.' },
  anchor:   { name: 'Sunken Anchor',   icon: '⚓', text: 'Raise max HP by 12 and heal 12.' },
  metronome:{ name: 'Metronome',       icon: '⏱', text: 'Every 3rd card you play each turn draws 1 card.' },
};

// Enemy kinds: body plan for the painter, hp band, and an intent cycle.
// Intent kinds: atk (damage), multi (hits x damage), block, buff (+strength),
// weak / vuln (debuff the player), poison.
export const ENEMIES = {
  moth:    { name: 'Gloam Moth',   hp: [24, 30], scale: 0.85, hue: 270,
             cycle: [{ k: 'atk', v: 7 }, { k: 'weak', v: 1 }, { k: 'atk', v: 9 }] },
  hound:   { name: 'Rust Hound',   hp: [30, 38], scale: 0.95, hue: 24,
             cycle: [{ k: 'atk', v: 8 }, { k: 'multi', v: 4, n: 2 }, { k: 'buff', v: 2 }] },
  husk:    { name: 'Choir Husk',   hp: [36, 44], scale: 1.0, hue: 210,
             cycle: [{ k: 'block', v: 10 }, { k: 'atk', v: 10 }, { k: 'vuln', v: 1 }] },
  acolyte: { name: 'Drowned Acolyte', hp: [28, 34], scale: 0.95, hue: 175,
             cycle: [{ k: 'poison', v: 3 }, { k: 'atk', v: 7 }, { k: 'block', v: 8 }] },
  golem:   { name: 'Bell Golem',   hp: [52, 62], scale: 1.25, hue: 45,
             cycle: [{ k: 'atk', v: 12 }, { k: 'block', v: 14 }, { k: 'atk', v: 15 }] },
  wraith:  { name: 'Tide Wraith',  hp: [34, 42], scale: 1.0, hue: 195,
             cycle: [{ k: 'multi', v: 3, n: 3 }, { k: 'weak', v: 2 }, { k: 'atk', v: 11 }] },
  // elites
  knight:  { name: 'Verdigris Knight', hp: [78, 88], scale: 1.3, hue: 150, elite: true,
             cycle: [{ k: 'atk', v: 14 }, { k: 'block', v: 16 }, { k: 'multi', v: 6, n: 2 }, { k: 'buff', v: 2 }] },
  mother:  { name: 'Mother of Moths',  hp: [70, 80], scale: 1.3, hue: 300, elite: true,
             cycle: [{ k: 'poison', v: 4 }, { k: 'multi', v: 5, n: 2 }, { k: 'weak', v: 2 }, { k: 'atk', v: 13 }] },
  // boss
  warden:  { name: 'The Bell Warden',  hp: [165, 165], scale: 1.42, hue: 40, boss: true,
             cycle: [{ k: 'atk', v: 16 }, { k: 'block', v: 20 }, { k: 'multi', v: 7, n: 3 },
                     { k: 'buff', v: 3 }, { k: 'vuln', v: 2 }, { k: 'atk', v: 22 }] },
};

export const EVENTS = [
  { title: 'A Shrine of Rope', icon: '🪢',
    body: 'Cut bell-ropes hang in a dry alcove, tied in knots that spell a warning you almost remember.',
    choices: [
      { label: 'Pray (−6 HP, gain a relic)', act: 'shrine' },
      { label: 'Cut a rope free (+45 gold)', act: 'gold45' },
      { label: 'Leave quietly', act: 'leave' } ] },
  { title: 'The Flooded Library', icon: '📚',
    body: 'Waterlogged hymnals drift past. One page is still legible, and it is humming.',
    choices: [
      { label: 'Read the page (upgrade a random card)', act: 'upgradeRandom' },
      { label: 'Dry your deck (remove a random card)', act: 'removeRandom' },
      { label: 'Leave quietly', act: 'leave' } ] },
  { title: 'A Merchant of Echoes', icon: '🎭',
    body: '"I buy memories," the mask says. "Yours sound heavy. Fifty gold for the heaviest."',
    choices: [
      { label: 'Sell a memory (−8 max HP, +90 gold)', act: 'sellMemory' },
      { label: 'Buy an echo (−40 gold, gain a rare card)', act: 'buyEcho' },
      { label: 'Leave quietly', act: 'leave' } ] },
  { title: 'The Still Pool', icon: '🌊',
    body: 'The water here reflects a tower that has not drowned yet. Your reflection waves first.',
    choices: [
      { label: 'Drink (heal 18 HP)', act: 'heal18' },
      { label: 'Dive (−10 HP, gain a relic)', act: 'dive' },
      { label: 'Leave quietly', act: 'leave' } ] },
];
