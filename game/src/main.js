// The Ninth Bell — a roguelike deckbuilder.
// Climb a drowned bell tower room by room: read enemy intents, spend energy
// on cards from your deck, take a card after every fight, and ring the ninth
// bell past the Warden on floor 15. Death ends the run; the tower reshuffles.
//
// Controls: mouse clicks cards / enemies / map rooms. Keys 1-9 select a card,
// Tab cycles its target, Enter plays, Space ends the turn, D views the deck,
// M views the map, Esc closes a view. Everything is drawn on one canvas.

import { CARDS, REWARD_POOL, RELICS, ENEMIES, EVENTS } from './data.js';
import { sfx, bell, setMuted, isMuted } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let view = { scale: 1, ox: 0, oy: 0 };
function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  view.scale = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.scale) / 2;
  view.oy = (innerHeight - H * view.scale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- seeded rng ----------
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed')) || ((Math.random() * 1e9) | 0);
function rng() { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- run state ----------
const FLOORS = 15;
let S = null;           // whole run
let buttons = [];       // clickable rects rebuilt every frame
let mouse = { x: -99, y: -99 };
let floats = [];        // floating combat text
let sparks = [];        // particles
let shake = 0;
let logLines = [];

function newRun() {
  const deck = [];
  for (let i = 0; i < 5; i++) deck.push(card('strike'));
  for (let i = 0; i < 4; i++) deck.push(card('guard'));
  deck.push(card('toll'));
  S = {
    screen: 'title', hp: 72, maxHp: 72, gold: 60, deck, relics: [],
    map: genMap(), floor: -1, node: null, path: [],
    combat: null, reward: null, shop: null, event: null,
    overlay: null, pickFor: null, kills: 0, turns: 0, cardsPlayed: 0,
    message: '',
  };
  logLines = [];
}
let uid = 1;
const card = (id, up = false) => ({ uid: uid++, id, up });

function genMap() {
  const floors = [];
  for (let f = 0; f < FLOORS; f++) {
    const count = f === FLOORS - 1 ? 1 : ri(3, 4);
    const nodes = [];
    for (let i = 0; i < count; i++) {
      let type = 'battle';
      if (f === FLOORS - 1) type = 'boss';
      else if (f === FLOORS - 2) type = 'rest';
      else if (f === 0) type = 'battle';
      else {
        const r = rng();
        type = r < 0.46 ? 'battle' : r < 0.58 ? 'elite' : r < 0.72 ? 'event' : r < 0.84 ? 'rest' : 'shop';
        if (f < 3 && type === 'elite') type = 'battle';
      }
      nodes.push({ floor: f, i, type, x: 0, y: 0, next: [], done: false });
    }
    floors.push(nodes);
  }
  // one guaranteed shop mid-climb so gold always has somewhere to go
  floors[7][ri(0, floors[7].length - 1)].type = 'shop';
  for (let f = 0; f < FLOORS - 1; f++) {
    for (const n of floors[f]) {
      const above = floors[f + 1];
      const near = above.map((m, j) => [Math.abs(j / Math.max(1, above.length - 1) - n.i / Math.max(1, floors[f].length - 1)), j])
        .sort((a, b) => a[0] - b[0]);
      n.next = [...new Set([near[0][1], ...(rng() < 0.55 && near[1] ? [near[1][1]] : [])])].sort();
    }
    // every room above must be reachable from somewhere
    for (let j = 0; j < floors[f + 1].length; j++)
      if (!floors[f].some((n) => n.next.includes(j)))
        floors[f][ri(0, floors[f].length - 1)].next.push(j);
  }
  return floors;
}
const available = () => S.floor < 0 ? S.map[0] : S.node.next.map((j) => S.map[S.floor + 1][j]);

// ---------- combat ----------
function startCombat(kind) {
  const f = S.floor;
  let kinds;
  if (kind === 'boss') kinds = ['warden'];
  else if (kind === 'elite') kinds = [pick(['knight', 'mother'])];
  else if (f < 2) kinds = [pick(['moth', 'hound', 'acolyte'])];
  else if (f < 6) kinds = rng() < 0.6 ? shuffle(['moth', 'hound', 'husk', 'acolyte']).slice(0, 2) : [pick(['golem', 'wraith', 'husk'])];
  else kinds = rng() < 0.7 ? shuffle(['hound', 'husk', 'wraith', 'acolyte', 'moth']).slice(0, ri(2, 3)) : [pick(['golem', 'wraith'])];
  const enemies = kinds.map((k, idx) => {
    const d = ENEMIES[k];
    const hp = ri(d.hp[0], d.hp[1]) + Math.floor(f * (d.boss ? 0 : 1.1));
    return { kind: k, name: d.name, hp, maxHp: hp, block: 0, str: 0, vuln: hasRelic('eye') ? 1 : 0,
             weak: 0, poison: 0, intentIdx: ri(0, d.cycle.length - 1), flash: 0, x: 0, y: 0, idx };
  });
  S.combat = {
    kind, enemies, draw: shuffle(S.deck.slice()), hand: [], discard: [], exhaust: [],
    energy: 3, maxEnergy: 3, block: hasRelic('lantern') ? 8 : 0, str: 0, dex: 0,
    vuln: 0, weak: 0, poison: 0, powers: [], turn: 0, selected: -1, target: 0,
    busy: false, firstAttack: true, playedThisTurn: 0,
  };
  S.screen = 'combat';
  log(kind === 'boss' ? 'The Bell Warden wakes.' : kind === 'elite' ? 'An elite bars the stair!' : 'Something stirs in the flooded dark…');
  startTurn(true);
}
const hasRelic = (id) => S.relics.includes(id);

function startTurn(first = false) {
  const C = S.combat;
  C.turn++; S.turns++;
  C.block = first ? C.block : 0;
  C.energy = C.maxEnergy
    + (C.powers.some((p) => p.id === 'heart') ? 1 : 0)
    + (first && hasRelic('bellrope') ? 1 : 0);
  C.playedThisTurn = 0; C.selected = -1;
  for (const p of C.powers) {
    if (p.id === 'crescendo') { C.str += p.up ? 2 : 1; float(240, 300, `+${p.up ? 2 : 1} Strength`, '#ffd166'); }
    if (p.id === 'ironchoir') { C.block += (p.up ? 6 : 4) + C.dex; }
  }
  const drawN = 5 + (first && hasRelic('boots') ? 1 : 0)
    + (C.powers.some((p) => p.id === 'heart' && p.up) ? 1 : 0);
  drawCards(drawN);
  if (S.poisonTick) { /* player poison ticks at end of enemy phase */ }
  sfx.turn();
  announce(`Turn ${C.turn}. Energy ${C.energy}. Hand: ${C.hand.map((c) => CARDS[c.id].name).join(', ')}.`);
}
function drawCards(n) {
  const C = S.combat;
  for (let i = 0; i < n; i++) {
    if (!C.draw.length) { if (!C.discard.length) return; C.draw = shuffle(C.discard); C.discard = []; }
    if (C.hand.length < 10) C.hand.push(C.draw.pop());
  }
}
const alive = () => S.combat.enemies.filter((e) => e.hp > 0);

function damageEnemy(e, base, { pierce = false } = {}) {
  const C = S.combat;
  let dmg = base + C.str;
  if (C.firstAttack && hasRelic('clapper')) { dmg += 6; }
  C.firstAttack = false;
  if (C.weak > 0) dmg = Math.floor(dmg * 0.75);
  if (e.vuln > 0) dmg = Math.floor(dmg * 1.5);
  dmg = Math.max(0, dmg);
  let left = dmg;
  if (!pierce && e.block > 0) { const absorbed = Math.min(e.block, left); e.block -= absorbed; left -= absorbed; }
  e.hp -= left; e.flash = 1;
  float(e.x, e.y - 90, left > 0 ? `-${left}` : 'Blocked', left > 0 ? '#ff6b6b' : '#a8c5e8', 30);
  burst(e.x, e.y - 40, `hsl(${ENEMIES[e.kind].hue} 70% 65%)`, 14);
  sfx.hit(); shake = Math.min(8, shake + 3);
  if (e.hp <= 0) { S.kills++; log(`${e.name} dissolves into the flood.`); burst(e.x, e.y - 40, '#ffe9a8', 30); }
  checkCombatEnd();
}
function damagePlayer(base) {
  const C = S.combat;
  let dmg = base;
  if (C.vuln > 0) dmg = Math.floor(dmg * 1.5);
  let left = dmg;
  if (C.block > 0) { const absorbed = Math.min(C.block, left); C.block -= absorbed; left -= absorbed; }
  S.hp -= left;
  float(240, 300, left > 0 ? `-${left}` : 'Blocked', left > 0 ? '#ff6b6b' : '#a8c5e8', 30);
  if (left > 0) { sfx.hurt(); shake = Math.min(10, shake + 5); burst(240, 360, '#ff8fa3', 12); }
  else sfx.block();
  if (S.hp <= 0) { S.hp = 0; gameOver(false); }
}
function gainBlock(n) {
  const C = S.combat;
  C.block += n + C.dex;
  float(240, 330, `+${n + C.dex} Block`, '#a8c5e8', 22);
  sfx.block();
}
function heal(n) {
  S.hp = Math.min(S.maxHp, S.hp + n);
  float(240, 300, `+${n} HP`, '#7be495', 24);
  sfx.heal();
}

// Playing a card: attacks with a single target wait for an enemy click
// (or Enter); everything else resolves at once.
const NEEDS_TARGET = new Set(['strike', 'heavy', 'twin', 'dart', 'shatter', 'ashlung', 'phoenix', 'riposte']);
function tryPlay(handIdx) {
  const C = S.combat;
  if (!C || C.busy || S.screen !== 'combat' || S.overlay) return;
  const c = C.hand[handIdx];
  if (!c) return;
  if (CARDS[c.id].cost > C.energy) { float(150, 560, 'Not enough energy', '#ffb3b3', 20); return; }
  if (NEEDS_TARGET.has(c.id) && alive().length > 1 && C.selected !== handIdx) {
    C.selected = handIdx; C.target = alive()[0].idx; sfx.card(); return;
  }
  const target = NEEDS_TARGET.has(c.id) ? (alive().find((e) => e.idx === C.target) || alive()[0]) : null;
  playCard(handIdx, target);
}
function playCard(handIdx, target) {
  const C = S.combat;
  const c = C.hand[handIdx];
  const d = CARDS[c.id];
  C.energy -= d.cost;
  C.hand.splice(handIdx, 1);
  C.selected = -1;
  S.cardsPlayed++; C.playedThisTurn++;
  sfx.card();
  const u = c.up;
  const all = () => alive().slice();
  switch (c.id) {
    case 'strike': damageEnemy(target, u ? 9 : 6); break;
    case 'guard': gainBlock(u ? 8 : 5); break;
    case 'toll': bell(u ? 440 : 392, 0.1); for (const e of all()) damageEnemy(e, u ? 6 : 4); break;
    case 'heavy': bell(262, 0.12); damageEnemy(target, u ? 19 : 14); break;
    case 'twin': damageEnemy(target, u ? 6 : 4); if (target.hp > 0) damageEnemy(target, u ? 6 : 4); break;
    case 'brace': gainBlock(u ? 13 : 9); break;
    case 'kindle': drawCards(u ? 3 : 2); break;
    case 'dart': damageEnemy(target, u ? 10 : 7); if (target.hp > 0) target.vuln += u ? 2 : 1; break;
    case 'sweep': for (const e of all()) { damageEnemy(e, u ? 8 : 6); if (e.hp > 0) e.weak += u ? 2 : 1; } break;
    case 'ashlung': target.poison += u ? 8 : 5; float(target.x, target.y - 120, `☠ ${target.poison}`, '#9be15d', 24); sfx.poison(); break;
    case 'footwork': C.dex += u ? 3 : 2; float(240, 300, `+${u ? 3 : 2} Dexterity`, '#7be495', 22); break;
    case 'shatter': damageEnemy(target, u ? 15 : 11); if (target.hp > 0) target.vuln += u ? 3 : 2; break;
    case 'resonance': drawCards(u ? 4 : 3); break;
    case 'wardbell': gainBlock(u ? 18 : 13); drawCards(1); break;
    case 'crescendo': case 'ironchoir': case 'heart':
      C.powers.push({ id: c.id, up: u }); float(240, 280, d.name + '!', '#ffd166', 26); bell(523, 0.09); break;
    case 'venom': for (const e of all()) e.poison += u ? 10 : 7; sfx.poison(); break;
    case 'rally': C.energy += u ? 2 : 1; float(150, 540, `+${u ? 2 : 1} Energy`, '#ffd166', 24); break;
    case 'riposte': gainBlock(u ? 9 : 6); damageEnemy(target, C.block - C.str); break;
    case 'ninth': bell(196, 0.2); shake = 10; for (const e of all()) damageEnemy(e, u ? 34 : 26); break;
    case 'stillness': C.energy += 2; drawCards(u ? 3 : 2); break;
    case 'phoenix': damageEnemy(target, u ? 22 : 16); heal(u ? 6 : 4); break;
    case 'avalanche': for (let i = 0; i < 5 && alive().length; i++) damageEnemy(pick(alive()), u ? 4 : 3); break;
  }
  if (['kindle', 'rally', 'stillness'].includes(c.id) || d.type === 'power') C.exhaust.push(c);
  else C.discard.push(c);
  if (hasRelic('metronome') && C.playedThisTurn % 3 === 0) drawCards(1);
  log(`Played ${d.name}${u ? '+' : ''}.`);
  announce(`${d.name} played. Energy ${C.energy}.`);
}

function intentOf(e) { return ENEMIES[e.kind].cycle[e.intentIdx % ENEMIES[e.kind].cycle.length]; }
function intentText(e) {
  const it = intentOf(e);
  const dmg = (v) => Math.max(0, Math.floor((v + e.str) * (e.weak > 0 ? 0.75 : 1)));
  switch (it.k) {
    case 'atk': return { icon: '⚔', label: `${dmg(it.v)}`, tip: `Attacks for ${dmg(it.v)}` };
    case 'multi': return { icon: '⚔', label: `${dmg(it.v)}×${it.n}`, tip: `Attacks ${it.n} times for ${dmg(it.v)}` };
    case 'block': return { icon: '⛨', label: `${it.v}`, tip: `Gains ${it.v} Block` };
    case 'buff': return { icon: '⬆', label: `+${it.v}`, tip: `Gains ${it.v} Strength` };
    case 'weak': return { icon: '💤', label: `${it.v}`, tip: `Applies ${it.v} Weak to you` };
    case 'vuln': return { icon: '🎯', label: `${it.v}`, tip: `Applies ${it.v} Vulnerable to you` };
    case 'poison': return { icon: '☠', label: `${it.v}`, tip: `Applies ${it.v} Poison to you` };
  }
}

function endTurn() {
  const C = S.combat;
  if (!C || C.busy || S.screen !== 'combat') return;
  C.busy = true; C.selected = -1;
  C.discard.push(...C.hand); C.hand = [];
  // your debuffs tick down as the enemy phase begins
  if (C.vuln > 0) C.vuln--;
  if (C.weak > 0) C.weak--;
  const foes = alive();
  let step = 0;
  const act = () => {
    if (S.screen !== 'combat') return;
    if (step >= foes.length) {
      if (S.combat.poison > 0) {
        S.hp -= S.combat.poison;
        float(240, 300, `☠ -${S.combat.poison}`, '#9be15d', 26);
        S.combat.poison--;
        if (S.hp <= 0) { S.hp = 0; gameOver(false); return; }
      }
      C.busy = false;
      startTurn();
      return;
    }
    const e = foes[step++];
    if (e.hp <= 0) { act(); return; }
    if (e.poison > 0) {
      e.hp -= e.poison;
      float(e.x, e.y - 90, `☠ -${e.poison}`, '#9be15d', 26);
      e.poison--; sfx.poison();
      if (e.hp <= 0) { S.kills++; log(`${e.name} succumbs to poison.`); if (checkCombatEnd()) return; setTimeout(act, 350); return; }
    }
    e.block = 0;
    const it = intentOf(e);
    e.intentIdx++;
    const dmg = (v) => Math.max(0, Math.floor((v + e.str) * (e.weak > 0 ? 0.75 : 1)));
    if (it.k === 'atk') { log(`${e.name} attacks for ${dmg(it.v)}.`); damagePlayer(dmg(it.v)); }
    else if (it.k === 'multi') { for (let i = 0; i < it.n; i++) damagePlayer(dmg(it.v)); log(`${e.name} strikes ${it.n} times.`); }
    else if (it.k === 'block') { e.block += it.v; float(e.x, e.y - 110, `⛨ ${it.v}`, '#a8c5e8', 22); sfx.block(); }
    else if (it.k === 'buff') { e.str += it.v; float(e.x, e.y - 110, `+${it.v} Strength`, '#ffd166', 22); }
    else if (it.k === 'weak') { C.weak += it.v; float(240, 300, `Weak ${it.v}`, '#c3a6ff', 22); }
    else if (it.k === 'vuln') { C.vuln += it.v; float(240, 300, `Vulnerable ${it.v}`, '#ff9e9e', 22); }
    else if (it.k === 'poison') { C.poison += it.v; float(240, 300, `☠ ${it.v}`, '#9be15d', 22); sfx.poison(); }
    if (e.vuln > 0) e.vuln--;
    if (e.weak > 0) e.weak--;
    if (S.screen === 'combat') setTimeout(act, 520);
  };
  setTimeout(act, 420);
}

function checkCombatEnd() {
  if (!S.combat || alive().length > 0 || S.screen !== 'combat') return false;
  const kind = S.combat.kind;
  S.combat = null;
  if (hasRelic('kettle')) S.hp = Math.min(S.maxHp, S.hp + 4);
  if (kind === 'boss') { gameOver(true); return true; }
  let gold = kind === 'elite' ? ri(55, 80) : ri(18, 34) + S.floor * 2;
  if (hasRelic('idol')) gold = Math.floor(gold * 1.4);
  S.gold += gold;
  const choices = [];
  while (choices.length < 3) {
    const r = rng();
    const pool = REWARD_POOL.filter((id) => CARDS[id].rarity === (r < 0.62 ? 'common' : r < 0.9 ? 'uncommon' : 'rare'));
    const id = pick(pool);
    if (!choices.includes(id)) choices.push(id);
  }
  let relic = null;
  if (kind === 'elite') {
    const unowned = Object.keys(RELICS).filter((id) => !S.relics.includes(id));
    if (unowned.length) { relic = pick(unowned); gainRelic(relic); }
  }
  S.reward = { gold, choices, relic };
  S.screen = 'reward';
  sfx.gold(); sfx.win();
  log(`Victory! +${gold} gold.`);
  announce(`Victory. ${gold} gold. Choose a card.`);
  return true;
}
function gainRelic(id) {
  S.relics.push(id);
  if (id === 'anchor') { S.maxHp += 12; S.hp = Math.min(S.maxHp, S.hp + 12); }
  log(`Relic gained: ${RELICS[id].name}.`);
}
function gameOver(won) {
  S.screen = won ? 'victory' : 'defeat';
  S.combat = null;
  if (won) sfx.win(); else sfx.lose();
  announce(won ? 'You rang the ninth bell. Victory!' : 'The flood takes another ringer.');
}

// ---------- rooms ----------
function enterNode(node) {
  S.floor = node.floor; S.node = node; node.done = true;
  S.path.push(node);
  sfx.click();
  if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') startCombat(node.type);
  else if (node.type === 'rest') { S.screen = 'rest'; }
  else if (node.type === 'shop') openShop();
  else if (node.type === 'event') { S.event = pick(EVENTS); S.screen = 'event'; }
  announce(`Floor ${node.floor + 1}: ${node.type}.`);
}
function toMap() { S.screen = 'map'; S.reward = null; S.shop = null; S.event = null; S.overlay = null; S.pickFor = null; }

function openShop() {
  const cards = shuffle(REWARD_POOL.slice()).slice(0, 3).map((id) => ({
    id, price: CARDS[id].rarity === 'rare' ? ri(140, 175) : CARDS[id].rarity === 'uncommon' ? ri(75, 105) : ri(45, 70), sold: false,
  }));
  const unowned = Object.keys(RELICS).filter((id) => !S.relics.includes(id));
  S.shop = { cards, relic: unowned.length ? { id: pick(unowned), price: ri(150, 190), sold: false } : null, removePrice: 75, removed: false };
  S.screen = 'shop';
}
function eventAct(act) {
  const msg = (t) => { S.message = t; };
  switch (act) {
    case 'shrine': S.hp = Math.max(1, S.hp - 6); gainRandomRelic(); msg('The ropes sing. Something answers.'); break;
    case 'gold45': S.gold += 45; sfx.gold(); msg('The knot was hiding a purse. +45 gold.'); break;
    case 'upgradeRandom': {
      const cands = S.deck.filter((c) => !c.up);
      if (cands.length) { const c = pick(cands); c.up = true; msg(`${CARDS[c.id].name} is upgraded!`); } else msg('Every card already shines.');
      break; }
    case 'removeRandom': {
      const c = S.deck.splice(ri(0, S.deck.length - 1), 1)[0];
      msg(`${CARDS[c.id].name} drifts away. Your deck is leaner.`); break; }
    case 'sellMemory': S.maxHp -= 8; S.hp = Math.min(S.hp, S.maxHp); S.gold += 90; sfx.gold(); msg('You cannot recall why you climbed. +90 gold.'); break;
    case 'buyEcho':
      if (S.gold >= 40) { S.gold -= 40; const id = pick(REWARD_POOL.filter((i) => CARDS[i].rarity === 'rare')); S.deck.push(card(id)); msg(`An echo joins your deck: ${CARDS[id].name}.`); }
      else msg('The mask shakes its head. Not enough gold.');
      break;
    case 'heal18': heal(18); msg('The reflection smiles. +18 HP.'); break;
    case 'dive': S.hp = Math.max(1, S.hp - 10); gainRandomRelic(); msg('Cold hands press something into yours.'); break;
    default: msg('You climb on.');
  }
  S.screen = 'eventDone';
}
function gainRandomRelic() {
  const unowned = Object.keys(RELICS).filter((id) => !S.relics.includes(id));
  if (unowned.length) gainRelic(pick(unowned)); else S.gold += 60;
}

// ---------- fx helpers ----------
function float(x, y, text, color = '#fff', size = 22) { floats.push({ x, y, text, color, size, t: 0 }); }
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) sparks.push({ x, y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.7) * 260, t: 0, color, r: 2 + Math.random() * 3 });
}
function log(t) { logLines.push(t); if (logLines.length > 5) logLines.shift(); }
function announce(t) { statusEl.textContent = t; }

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(t, x, y, { size = 18, color = '#eef2ff', align = 'center', weight = 600, font = 'Georgia, serif', alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(t, x, y);
  ctx.restore();
}
function wrap(t, x, y, maxW, size, color, lh = size * 1.25) {
  ctx.font = `500 ${size}px Georgia, serif`;
  const words = t.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { text(line, x, yy, { size, color, weight: 500 }); line = w; yy += lh; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) text(line, x, yy, { size, color, weight: 500 });
  return yy;
}
function button(x, y, w, h, label, fn, { fill = '#2b3a67', color = '#eef2ff', size = 19, disabled = false } = {}) {
  const hot = !disabled && mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.save();
  rr(x, y, w, h, 12);
  ctx.fillStyle = disabled ? '#232838' : hot ? '#3d5291' : fill;
  ctx.fill(); ctx.strokeStyle = hot ? '#ffd166' : '#5a6ea6'; ctx.lineWidth = hot ? 2.5 : 1.5; ctx.stroke();
  ctx.restore();
  text(label, x + w / 2, y + h / 2 + 1, { size, color: disabled ? '#7d8699' : color });
  if (!disabled) buttons.push({ x, y, w, h, fn });
  return hot;
}
const RARITY_COLOR = { starter: '#9aa7c2', common: '#d7deee', uncommon: '#6fd3e7', rare: '#ffd166' };

function drawCard(c, x, y, w, h, angle = 0, { onClick = null, dim = false, selected = false, price = null } = {}) {
  const d = CARDS[c.id];
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  if (selected) { ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 26; }
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, `hsl(${d.hue} 45% ${dim ? 16 : 26}%)`);
  grad.addColorStop(1, `hsl(${d.hue} 55% ${dim ? 9 : 14}%)`);
  rr(-w / 2, -h / 2, w, h, 14);
  ctx.fillStyle = grad; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = selected ? '#ffd166' : RARITY_COLOR[d.rarity];
  ctx.lineWidth = selected ? 3.5 : 2; ctx.stroke();
  // art window
  rr(-w / 2 + 9, -h / 2 + 34, w - 18, h * 0.34, 9);
  const ag = ctx.createLinearGradient(0, -h / 2, 0, 0);
  ag.addColorStop(0, `hsl(${d.hue} 70% 38%)`); ag.addColorStop(1, `hsl(${(d.hue + 40) % 360} 65% 18%)`);
  ctx.fillStyle = ag; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff';
  for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(-w / 2 + 16 + i * (w - 30) / 6, -h / 2 + 48 + ((i * 37) % 40), 2.2, 0, 7); ctx.fill(); }
  ctx.restore();
  text(d.icon, 0, -h / 2 + 34 + h * 0.17, { size: w * 0.34 });
  // cost orb
  ctx.beginPath(); ctx.arc(-w / 2 + 17, -h / 2 + 17, 15, 0, 7);
  ctx.fillStyle = '#f5a623'; ctx.fill(); ctx.strokeStyle = '#fff2cf'; ctx.lineWidth = 2; ctx.stroke();
  text(String(d.cost), -w / 2 + 17, -h / 2 + 18, { size: 19, color: '#3a2403', weight: 800 });
  text(d.name + (c.up ? '+' : ''), 8, -h / 2 + 17, { size: Math.min(16, w * 0.115), color: c.up ? '#9be15d' : '#fff', weight: 700 });
  text(d.type.toUpperCase() + ' · ' + d.rarity.toUpperCase(), 0, -h / 2 + 44 + h * 0.34, { size: 10.5, color: RARITY_COLOR[d.rarity], weight: 700 });
  wrap(c.up ? d.up : d.text, 0, -h / 2 + 66 + h * 0.34, w - 20, Math.max(12, w * 0.1), '#e8ecfa');
  if (price !== null) text(`🪙 ${price}`, 0, h / 2 - 14, { size: 16, color: '#ffd166', weight: 800 });
  ctx.restore();
  if (onClick) buttons.push({ x: x - w / 2, y: y - h / 2, w, h, fn: onClick });
}

function background(t, mood = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, mood === 2 ? '#1c1030' : '#101736');
  g.addColorStop(0.55, mood === 2 ? '#2c1740' : '#1b2a52');
  g.addColorStop(1, '#0a1226');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // moon + halo
  const mx = 1090, my = 110;
  const halo = ctx.createRadialGradient(mx, my, 10, mx, my, 190);
  halo.addColorStop(0, 'rgba(255,233,168,0.5)'); halo.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = halo; ctx.fillRect(mx - 200, my - 200, 400, 400);
  ctx.beginPath(); ctx.arc(mx, my, 44, 0, 7); ctx.fillStyle = '#ffe9a8'; ctx.fill();
  ctx.beginPath(); ctx.arc(mx - 18, my - 8, 38, 0, 7); ctx.fillStyle = mood === 2 ? '#241540' : '#16224a'; ctx.fill();
  // drowned tower arches, two parallax layers
  for (const [off, col, base] of [[0, 'rgba(10,16,38,0.75)', 560], [70, 'rgba(6,10,26,0.92)', 620]]) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = -off; x < W + 160; x += 160) {
      ctx.lineTo(x, base - 190); ctx.quadraticCurveTo(x + 80, base - 300, x + 160, base - 190); ctx.lineTo(x + 160, H);
    }
    ctx.fill();
  }
  // flood water
  const wg = ctx.createLinearGradient(0, 540, 0, H);
  wg.addColorStop(0, 'rgba(38,90,140,0.55)'); wg.addColorStop(1, 'rgba(8,24,52,0.9)');
  ctx.fillStyle = wg; ctx.fillRect(0, 540, W, H - 540);
  ctx.strokeStyle = 'rgba(160,210,255,0.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const y = 556 + i * 19, ph = Math.sin(t / 700 + i * 1.7) * 26;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) ctx.lineTo(x, y + Math.sin(x / 90 + t / 600 + i) * 3);
    ctx.globalAlpha = 0.5 - i * 0.04; ctx.stroke(); ctx.globalAlpha = 1;
    void ph;
  }
  // drifting embers
  ctx.fillStyle = '#ffcf87';
  for (let i = 0; i < 42; i++) {
    const x = (i * 173 + t / 22 * (1 + (i % 5) / 6)) % (W + 40) - 20;
    const y = (i * 97 + Math.sin(t / 900 + i) * 22 + H) % H;
    ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(t / 700 + i * 2));
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function topBar() {
  ctx.fillStyle = 'rgba(5,8,20,0.72)'; ctx.fillRect(0, 0, W, 54);
  ctx.strokeStyle = 'rgba(255,209,102,0.35)'; ctx.beginPath(); ctx.moveTo(0, 54); ctx.lineTo(W, 54); ctx.stroke();
  text('🔔 The Ninth Bell', 18, 28, { size: 20, align: 'left', color: '#ffd166', weight: 700 });
  // hp
  rr(258, 14, 210, 26, 8); ctx.fillStyle = '#2a1220'; ctx.fill();
  rr(258, 14, 210 * Math.max(0, S.hp / S.maxHp), 26, 8); ctx.fillStyle = S.hp / S.maxHp > 0.3 ? '#c0394f' : '#ff4757'; ctx.fill();
  text(`❤ ${S.hp} / ${S.maxHp}`, 363, 28, { size: 16, weight: 800 });
  text(`🪙 ${S.gold}`, 520, 28, { size: 18, color: '#ffd166', weight: 800 });
  text(S.floor >= 0 ? `Floor ${S.floor + 1} / ${FLOORS}` : 'The drowned tower', 650, 28, { size: 17, color: '#a8c5e8' });
  // relics
  S.relics.forEach((id, i) => {
    const x = 790 + i * 38;
    ctx.beginPath(); ctx.arc(x, 27, 16, 0, 7); ctx.fillStyle = '#24335e'; ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.stroke();
    text(RELICS[id].icon, x, 28, { size: 16 });
    if (Math.hypot(mouse.x - x, mouse.y - 27) < 18)
      tooltip(`${RELICS[id].name} — ${RELICS[id].text}`, Math.min(x, W - 330), 66);
  });
  button(1052, 10, 96, 34, `🂠 Deck ${S.deck.length}`, () => { S.overlay = S.overlay === 'deck' ? null : 'deck'; }, { size: 15 });
  button(1158, 10, 52, 34, isMuted() ? '🔇' : '🔊', () => setMuted(!isMuted()), { size: 16 });
  button(1218, 10, 52, 34, '🗺', () => { S.overlay = S.overlay === 'map' ? null : 'map'; }, { size: 16 });
}
function tooltip(t, x, y) {
  ctx.font = '500 15px Georgia, serif';
  const w = Math.min(430, ctx.measureText(t).width + 24);
  rr(x, y, w, t.length > 52 ? 56 : 34, 9);
  ctx.fillStyle = 'rgba(8,12,28,0.94)'; ctx.fill(); ctx.strokeStyle = '#ffd166'; ctx.stroke();
  wrap(t, x + w / 2, y + (t.length > 52 ? 17 : 18), w - 18, 15, '#eef2ff', 19);
}

// ---------- character painters ----------
function shadow(x, y, w) {
  ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.22, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
}
function drawPlayer(t) {
  const x = 240, y = 520 + Math.sin(t / 480) * 4;
  shadow(x, 532, 74);
  // cloak
  const g = ctx.createLinearGradient(x, y - 210, x, y);
  g.addColorStop(0, '#31559e'); g.addColorStop(1, '#16294f');
  ctx.beginPath();
  ctx.moveTo(x, y - 212);
  ctx.quadraticCurveTo(x + 62, y - 150, x + 54, y);
  ctx.quadraticCurveTo(x, y + 14, x - 54, y);
  ctx.quadraticCurveTo(x - 62, y - 150, x, y - 212);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5; ctx.stroke();
  // hood + face
  ctx.beginPath(); ctx.arc(x, y - 188, 34, 0, 7); ctx.fillStyle = '#1d3563'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 4, y - 184, 22, 0, 7); ctx.fillStyle = '#f2c99a'; ctx.fill();
  ctx.fillStyle = '#20304f';
  ctx.beginPath(); ctx.arc(x + 12, y - 188, 3.2, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 24, y - 188, 3.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a5a3b'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x + 16, y - 176, 6, 0.2, 2.6); ctx.stroke();
  // scarf
  ctx.beginPath(); ctx.ellipse(x + 2, y - 156, 30, 11, 0, 0, 7); ctx.fillStyle = '#c0394f'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 24, y - 150); ctx.quadraticCurveTo(x - 66, y - 110 + Math.sin(t / 300) * 8, x - 52, y - 66);
  ctx.quadraticCurveTo(x - 34, y - 104, x - 10, y - 142); ctx.closePath(); ctx.fillStyle = '#a93244'; ctx.fill();
  // arm + lantern
  const lx = x + 78, ly = y - 118 + Math.sin(t / 420) * 5;
  ctx.strokeStyle = '#24457e'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 34, y - 140); ctx.lineTo(lx - 6, ly - 22); ctx.stroke();
  const halo = ctx.createRadialGradient(lx, ly, 4, lx, ly, 96);
  halo.addColorStop(0, 'rgba(255,190,80,0.75)'); halo.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = halo; ctx.fillRect(lx - 100, ly - 100, 200, 200);
  rr(lx - 15, ly - 24, 30, 42, 7); ctx.fillStyle = '#3a2c14'; ctx.fill(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(lx, ly - 2, 10 + Math.sin(t / 130) * 1.6, 0, 7); ctx.fillStyle = '#ffcf6e'; ctx.fill();
  // bell hammer in other hand
  ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(x - 44, y - 128); ctx.lineTo(x - 78, y - 176); ctx.stroke();
  ctx.beginPath(); ctx.arc(x - 82, y - 182, 15, 0, 7); ctx.fillStyle = '#d9a441'; ctx.fill(); ctx.strokeStyle = '#fff2cf'; ctx.stroke();
  text('You, the Ringer', x, y + 30, { size: 16, color: '#cfe0ff', weight: 700 });
}

function drawEnemy(e, t) {
  const d = ENEMIES[e.kind];
  const bob = Math.sin(t / 520 + e.idx * 2.1) * 5;
  const x = e.x, y = e.y + bob;
  const s = d.scale;
  shadow(x, 532, 66 * s);
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  if (e.flash > 0) { ctx.shadowColor = '#ff6b6b'; ctx.shadowBlur = 34 * e.flash; }
  const body = `hsl(${d.hue} 45% 34%)`, dark = `hsl(${d.hue} 50% 20%)`, lite = `hsl(${d.hue} 65% 58%)`;
  const eye = (ex, ey, r = 4.5) => { ctx.beginPath(); ctx.arc(ex, ey, r, 0, 7); ctx.fillStyle = '#ffe9a8'; ctx.fill(); ctx.beginPath(); ctx.arc(ex, ey, r * 0.45, 0, 7); ctx.fillStyle = '#1a1026'; ctx.fill(); };
  if (e.kind === 'moth' || e.kind === 'mother') {
    const flap = Math.sin(t / 90 + e.idx) * 0.18;
    for (const dir of [-1, 1]) {
      ctx.save(); ctx.translate(dir * 18, -128); ctx.rotate(dir * (-0.55 + flap));
      ctx.beginPath(); ctx.ellipse(dir * 46, 0, 50, 24, 0, 0, 7);
      ctx.fillStyle = `hsla(${d.hue} 60% 55% / 0.75)`; ctx.fill(); ctx.strokeStyle = lite; ctx.stroke();
      ctx.beginPath(); ctx.arc(dir * 62, -4, 9, 0, 7); ctx.fillStyle = '#ffe9a8'; ctx.fill();
      ctx.restore();
      ctx.save(); ctx.translate(dir * 14, -88); ctx.rotate(dir * (0.5 - flap));
      ctx.beginPath(); ctx.ellipse(dir * 36, 0, 38, 18, 0, 0, 7);
      ctx.fillStyle = `hsla(${d.hue} 55% 45% / 0.65)`; ctx.fill(); ctx.strokeStyle = lite; ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(0, -92, 30, 56, 0, 0, 7); ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = lite; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -152, 24, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.stroke();
    eye(-9, -156); eye(9, -156);
    ctx.strokeStyle = lite; ctx.lineWidth = 3;
    for (const dir of [-1, 1]) { ctx.beginPath(); ctx.moveTo(dir * 8, -172); ctx.quadraticCurveTo(dir * 30, -202, dir * 44, -192); ctx.stroke(); }
  } else if (e.kind === 'hound') {
    ctx.beginPath(); ctx.ellipse(0, -78, 72, 40, 0, 0, 7); ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = lite; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-72, -112, 34, 27, -0.3, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-100, -104); ctx.lineTo(-128, -92); ctx.lineTo(-98, -84); ctx.closePath(); ctx.fillStyle = dark; ctx.fill();
    for (const dir of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-72 + dir * 16, -136); ctx.lineTo(-64 + dir * 22, -168); ctx.lineTo(-48 + dir * 14, -138); ctx.closePath(); ctx.fillStyle = body; ctx.fill(); }
    eye(-84, -116, 5);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-122 + i * 9, -94); ctx.lineTo(-118 + i * 9, -82); ctx.lineTo(-114 + i * 9, -94); ctx.fill(); }
    ctx.strokeStyle = dark; ctx.lineWidth = 11; ctx.lineCap = 'round';
    for (const lx of [-44, -18, 34, 58]) { ctx.beginPath(); ctx.moveTo(lx, -48); ctx.lineTo(lx + (lx < 0 ? -6 : 6), 0); ctx.stroke(); }
    ctx.strokeStyle = lite; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(68, -96); ctx.quadraticCurveTo(104, -130, 96, -84); ctx.stroke();
    ctx.fillStyle = '#57c7a3'; ctx.beginPath(); ctx.arc(-30, -92, 12, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(26, -70, 9, 0, 7); ctx.fill();
  } else if (e.kind === 'warden' || e.kind === 'golem') {
    // a walking bell
    const g = ctx.createLinearGradient(0, -230, 0, 0);
    g.addColorStop(0, lite); g.addColorStop(0.6, body); g.addColorStop(1, dark);
    ctx.beginPath();
    ctx.moveTo(-26, -228); ctx.quadraticCurveTo(0, -244, 26, -228);
    ctx.quadraticCurveTo(58, -170, 66, -66); ctx.quadraticCurveTo(88, -34, 92, -16);
    ctx.lineTo(-92, -16); ctx.quadraticCurveTo(-88, -34, -66, -66);
    ctx.quadraticCurveTo(-58, -170, -26, -228); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,233,168,0.65)'; ctx.lineWidth = 4;
    for (const yy of [-64, -96, -170]) { ctx.beginPath(); ctx.moveTo(-70, yy); ctx.quadraticCurveTo(0, yy + 16, 70, yy); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, -8, 17, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.strokeStyle = '#ffe9a8'; ctx.stroke();
    eye(-24, -142, 7); eye(24, -142, 7);
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -108, 20, 0.25, Math.PI - 0.25); ctx.stroke();
    if (e.kind === 'warden') {
      ctx.fillStyle = '#ffd166';
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 22 - 9, -238); ctx.lineTo(i * 22, -258 - (2 - Math.abs(i)) * 6); ctx.lineTo(i * 22 + 9, -238); ctx.fill(); }
      ctx.strokeStyle = dark; ctx.lineWidth = 15; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-70, -130); ctx.lineTo(-116, -70); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(70, -130); ctx.lineTo(116, -86); ctx.stroke();
    }
  } else if (e.kind === 'knight') {
    ctx.beginPath(); ctx.moveTo(-38, 0); ctx.lineTo(-30, -128); ctx.quadraticCurveTo(0, -150, 30, -128); ctx.lineTo(38, 0); ctx.closePath();
    ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = lite; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -168, 30, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0d1526'; rr(-24, -178, 48, 9, 4); ctx.fill();
    eye(-11, -173, 3.6); eye(11, -173, 3.6);
    ctx.strokeStyle = lite; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, -198); ctx.quadraticCurveTo(34, -228, 52, -196); ctx.stroke();
    // shield + sword
    ctx.beginPath(); ctx.moveTo(-86, -150); ctx.lineTo(-38, -150); ctx.lineTo(-42, -70); ctx.quadraticCurveTo(-62, -44, -82, -70); ctx.closePath();
    ctx.fillStyle = dark; ctx.fill(); ctx.strokeStyle = '#ffd166'; ctx.stroke();
    text('🔔', -62, -108, { size: 26 });
    ctx.strokeStyle = '#dfe7ff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(44, -116); ctx.lineTo(102, -178); ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(38, -104); ctx.lineTo(56, -122); ctx.stroke();
  } else {
    // husk / acolyte / wraith: robed figure, hood, glowing eyes
    const g = ctx.createLinearGradient(0, -200, 0, 0);
    g.addColorStop(0, body); g.addColorStop(1, dark);
    ctx.beginPath();
    ctx.moveTo(0, -198);
    ctx.quadraticCurveTo(52, -150, 46, -40);
    for (let i = 0; i <= 4; i++) ctx.quadraticCurveTo(34 - i * 17, -14 + (i % 2) * 14, 20 - i * 17, -26);
    ctx.quadraticCurveTo(-52, -150, 0, -198);
    ctx.closePath(); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = lite; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -168, 27, 0, 7); ctx.fillStyle = '#0b0f22'; ctx.fill();
    eye(-10, -170); eye(10, -170);
    ctx.strokeStyle = lite; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-36, -120); ctx.lineTo(-70, -72); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(36, -120); ctx.lineTo(70, -84); ctx.stroke();
    if (e.kind === 'husk') { ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(0, -108, 13, 0, 7); ctx.fill(); text('♪', 0, -107, { size: 17, color: '#5a3d05' }); }
    if (e.kind === 'acolyte') { ctx.beginPath(); ctx.arc(74, -92, 13, 0, 7); ctx.fillStyle = '#9be15d'; ctx.fill(); }
    if (e.kind === 'wraith') { ctx.strokeStyle = 'rgba(160,230,255,0.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -120, 58, 0.4, 2.6); ctx.stroke(); }
  }
  ctx.restore();
  e.flash = Math.max(0, e.flash - 0.04);
}

function chips(x, y, list) {
  let cx = x;
  for (const [label, color] of list) {
    ctx.font = '700 14px Georgia, serif';
    const w = ctx.measureText(label).width + 16;
    rr(cx, y, w, 24, 12); ctx.fillStyle = 'rgba(8,12,28,0.85)'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
    text(label, cx + w / 2, y + 13, { size: 14, color, weight: 700 });
    cx += w + 6;
  }
}

function drawCombat(t) {
  const C = S.combat;
  background(t, C.kind === 'boss' ? 2 : 0);
  const foes = alive();
  // lay enemies out
  const slots = foes.length === 1 ? [880] : foes.length === 2 ? [800, 1050] : [700, 920, 1140];
  foes.forEach((e, i) => { e.x = slots[i]; e.y = 520; });
  drawPlayer(t);
  // player status
  const pChips = [];
  if (C.block > 0) pChips.push([`⛨ ${C.block}`, '#a8c5e8']);
  if (C.str) pChips.push([`💪 ${C.str}`, '#ffd166']);
  if (C.dex) pChips.push([`👣 ${C.dex}`, '#7be495']);
  if (C.vuln) pChips.push([`🎯 Vuln ${C.vuln}`, '#ff9e9e']);
  if (C.weak) pChips.push([`💤 Weak ${C.weak}`, '#c3a6ff']);
  if (C.poison) pChips.push([`☠ ${C.poison}`, '#9be15d']);
  for (const p of C.powers) pChips.push([`${CARDS[p.id].icon} ${CARDS[p.id].name}`, '#ffd166']);
  chips(118, 592, pChips);
  for (const e of foes) {
    drawEnemy(e, t);
    const d = ENEMIES[e.kind];
    const topY = 520 - 235 * d.scale;
    // intent bubble
    const it = intentText(e);
    const targeted = C.selected >= 0 && C.target === e.idx;
    ctx.beginPath(); ctx.arc(e.x, topY - 34, 27, 0, 7);
    ctx.fillStyle = targeted ? '#7a2d1e' : 'rgba(8,12,28,0.88)'; ctx.fill();
    ctx.strokeStyle = targeted ? '#ffd166' : '#ff9e6b'; ctx.lineWidth = targeted ? 3.5 : 2; ctx.stroke();
    text(it.icon, e.x, topY - 44, { size: 19 });
    text(it.label, e.x, topY - 20, { size: 16, color: '#ffb3b3', weight: 800 });
    if (Math.hypot(mouse.x - e.x, mouse.y - (topY - 34)) < 30) tooltip(`${e.name} intends: ${it.tip}`, e.x - 150, topY - 118);
    text(e.name, e.x, 552, { size: 17, color: '#eef2ff', weight: 700 });
    // hp bar
    const bw = 170;
    rr(e.x - bw / 2, 562, bw, 20, 7); ctx.fillStyle = '#2a1220'; ctx.fill();
    rr(e.x - bw / 2, 562, bw * Math.max(0, e.hp / e.maxHp), 20, 7); ctx.fillStyle = '#c0394f'; ctx.fill();
    text(`${e.hp} / ${e.maxHp}`, e.x, 573, { size: 14, weight: 800 });
    const eChips = [];
    if (e.block > 0) eChips.push([`⛨ ${e.block}`, '#a8c5e8']);
    if (e.str) eChips.push([`💪 ${e.str}`, '#ffd166']);
    if (e.vuln) eChips.push([`🎯 ${e.vuln}`, '#ff9e9e']);
    if (e.weak) eChips.push([`💤 ${e.weak}`, '#c3a6ff']);
    if (e.poison) eChips.push([`☠ ${e.poison}`, '#9be15d']);
    chips(e.x - bw / 2, 588, eChips);
    // click target zone
    if (!C.busy) buttons.push({ x: e.x - 95, y: topY - 10, w: 190, h: 520 - topY + 30, fn: () => {
      if (C.selected >= 0) { C.target = e.idx; playCard(C.selected, e); }
      else float(e.x, topY - 80, it.tip, '#ffd9a8', 18);
    } });
  }
  // energy orbs
  for (let i = 0; i < Math.max(C.maxEnergy, C.energy); i++) {
    const x = 66 + i * 46, y = 640;
    ctx.beginPath(); ctx.arc(x, y, 20, 0, 7);
    ctx.fillStyle = i < C.energy ? '#f5a623' : '#2a2f42'; ctx.fill();
    ctx.strokeStyle = i < C.energy ? '#fff2cf' : '#4a5170'; ctx.lineWidth = 2.5; ctx.stroke();
    if (i < C.energy) text('⚡', x, y + 1, { size: 18 });
  }
  text(`Energy ${C.energy}/${C.maxEnergy}`, 66 + Math.max(C.maxEnergy, C.energy) * 23 - 23, 682, { size: 15, color: '#ffd166', weight: 700 });
  // piles
  pileIcon(56, 462, C.draw.length, 'Draw', () => { S.overlay = 'draw'; });
  pileIcon(56, 336, C.discard.length, 'Discard', () => { S.overlay = 'discard'; });
  if (C.exhaust.length) pileIcon(1224, 452, C.exhaust.length, 'Exhaust', () => { S.overlay = 'exhaust'; });
  // hand fan
  const n = C.hand.length;
  const cw = 134, ch = 190;
  const spread = Math.min(118, 760 / Math.max(1, n));
  C.hand.forEach((c, i) => {
    const cx = 515 + (i - (n - 1) / 2) * spread;
    const angle = (i - (n - 1) / 2) * 0.055;
    const hot = Math.abs(mouse.x - cx) < cw / 2 && mouse.y > 470;
    const lift = hot || C.selected === i ? 44 : 0;
    const cy = 634 + Math.abs(i - (n - 1) / 2) * 7 - lift;
    drawCard(c, cx, cy, cw, ch, angle, {
      dim: CARDS[c.id].cost > C.energy, selected: C.selected === i,
      onClick: C.busy ? null : () => tryPlay(i),
    });
    text(String(i + 1), cx - cw / 2 + 8, cy + ch / 2 - 12, { size: 13, color: 'rgba(255,255,255,0.55)', weight: 700 });
  });
  if (C.selected >= 0) {
    const c = C.hand[C.selected];
    if (c) {
      text(`Choose a target for ${CARDS[c.id].name} — click an enemy, Tab to switch, Enter to play`, W / 2, 92,
        { size: 19, color: '#ffd166', weight: 700 });
      ctx.strokeStyle = 'rgba(255,209,102,0.75)'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.moveTo(W / 2, 540);
      ctx.quadraticCurveTo((W / 2 + mouse.x) / 2, 380, mouse.x, mouse.y); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  text(`Turn ${C.turn}`, 1196, 92, { size: 18, color: '#a8c5e8', weight: 700 });
  button(1096, 636, 156, 52, C.busy ? 'Enemy turn…' : 'End Turn ⏎', () => endTurn(), { size: 20, disabled: C.busy, fill: '#6b3410' });
  // combat log
  logLines.forEach((l, i) => text(l, 18, 96 + i * 21, { size: 14.5, color: '#b9c8ea', align: 'left', weight: 500, alpha: 0.55 + i * 0.11 }));
}
function pileIcon(x, y, count, label, fn) {
  rr(x - 34, y - 44, 68, 88, 10);
  ctx.fillStyle = '#1c2a52'; ctx.fill(); ctx.strokeStyle = '#5a6ea6'; ctx.lineWidth = 2; ctx.stroke();
  text('🂠', x, y - 12, { size: 30 });
  text(String(count), x, y + 16, { size: 18, weight: 800 });
  text(label, x, y + 58, { size: 13.5, color: '#a8c5e8' });
  buttons.push({ x: x - 34, y: y - 44, w: 68, h: 88, fn });
}

// ---------- map ----------
const NODE_STYLE = {
  battle: { icon: '⚔', label: 'Battle', color: '#e06c75' },
  elite:  { icon: '💀', label: 'Elite — relic', color: '#c678dd' },
  rest:   { icon: '🔥', label: 'Rest site', color: '#7be495' },
  shop:   { icon: '🪙', label: 'Shop', color: '#ffd166' },
  event:  { icon: '❓', label: 'Unknown', color: '#6fd3e7' },
  boss:   { icon: '🔔', label: 'THE WARDEN', color: '#ff9e6b' },
};
function nodePos(node) {
  const row = S.map[node.floor];
  const x = row.length === 1 ? 640 : 400 + (node.i / (row.length - 1)) * 480;
  const y = 664 - node.floor * 36;
  return { x, y };
}
function drawMap(t, interactive = true) {
  background(t);
  text('The Drowned Tower', 640, 84, { size: 34, color: '#ffd166', weight: 700 });
  text(interactive ? 'Choose your next room — every path ends at the Warden' : 'Your climb so far', 640, 116, { size: 17, color: '#a8c5e8' });
  const avail = interactive ? available() : [];
  // edges
  for (const row of S.map) for (const n of row) for (const j of n.next) {
    const a = nodePos(n), b = nodePos(S.map[n.floor + 1][j]);
    const onPath = S.path.includes(n) && S.path.includes(S.map[n.floor + 1][j]);
    ctx.strokeStyle = onPath ? '#ffd166' : 'rgba(150,175,230,0.4)';
    ctx.lineWidth = onPath ? 3.5 : 2; ctx.setLineDash(onPath ? [] : [5, 6]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const row of S.map) for (const n of row) {
    const { x, y } = nodePos(n);
    const st = NODE_STYLE[n.type];
    const isAvail = avail.includes(n);
    const r = n.type === 'boss' ? 25 : 19;
    if (isAvail) {
      ctx.beginPath(); ctx.arc(x, y, r + 8 + Math.sin(t / 260) * 3, 0, 7);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = n.done ? '#3d5291' : isAvail ? '#24335e' : 'rgba(16,24,50,0.85)';
    ctx.fill(); ctx.strokeStyle = st.color; ctx.lineWidth = isAvail || n.done ? 3 : 1.8; ctx.stroke();
    text(n.done ? '✓' : st.icon, x, y + 1, { size: n.type === 'boss' ? 24 : 18 });
    if (isAvail) buttons.push({ x: x - r - 6, y: y - r - 6, w: (r + 6) * 2, h: (r + 6) * 2, fn: () => enterNode(n) });
    if (Math.hypot(mouse.x - x, mouse.y - y) < r + 4)
      tooltip(`Floor ${n.floor + 1}: ${st.label}${isAvail ? ' — click to enter' : ''}`, Math.min(x + 26, W - 360), y - 16);
  }
  text('start', 640, 690, { size: 14, color: '#7d92bd' });
  // legend
  let ly = 180;
  text('Rooms', 150, ly - 34, { size: 20, color: '#ffd166', weight: 700, align: 'left' });
  for (const k of Object.keys(NODE_STYLE)) {
    text(`${NODE_STYLE[k].icon}  ${NODE_STYLE[k].label}`, 150, ly, { size: 17, color: '#d7deee', align: 'left' });
    ly += 34;
  }
  wrap('Win fights to draft new cards. Elites drop relics. Rest to heal or upgrade. Death ends the run — the tower reshuffles.',
    150, ly + 26, 220, 15.5, '#a8c5e8', 21);
  wrap(`Deck: ${S.deck.length} cards · Relics: ${S.relics.length} · Kills: ${S.kills}`,
    1070, 220, 240, 16, '#d7deee', 23);
}

// ---------- other screens ----------
function panel(x, y, w, h) {
  rr(x, y, w, h, 20);
  ctx.fillStyle = 'rgba(9,14,34,0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.5)'; ctx.lineWidth = 2; ctx.stroke();
}
function drawTitle(t) {
  background(t);
  drawPlayer(t);
  // a looming warden silhouette on the right
  const ghost = { kind: 'warden', idx: 0, x: 950, y: 540, flash: 0 };
  ctx.save(); ctx.globalAlpha = 0.9; drawEnemy(ghost, t); ctx.restore();
  text('THE NINTH BELL', 640, 150, { size: 74, color: '#ffd166', weight: 800 });
  text('a roguelike deckbuilder in a drowned bell tower', 640, 202, { size: 23, color: '#cfe0ff' });
  panel(390, 238, 500, 196);
  wrap('Climb 15 floors of flooded rooms. Read each enemy’s intent, spend your energy wisely, draft a stronger deck after every fight — and ring the ninth bell past the Warden.',
    640, 278, 440, 18, '#e8ecfa', 25);
  wrap('Click cards to play them · click an enemy to target · Space ends your turn',
    640, 392, 440, 15.5, '#a8c5e8', 21);
  button(515, 470, 250, 62, '🔔  Begin the climb', () => { bell(392); S.screen = 'map'; announce('Choose your first room.'); }, { size: 23, fill: '#6b3410' });
  text('Every run reshuffles the tower. Death is permanent; the deck is not.', 640, 578, { size: 16, color: '#7d92bd' });
}
function drawReward(t) {
  background(t);
  text('Victory!', 640, 118, { size: 52, color: '#ffd166', weight: 800 });
  text(`The flood gives up 🪙 ${S.reward.gold} gold${S.reward.relic ? ` and the ${RELICS[S.reward.relic].name} ${RELICS[S.reward.relic].icon}` : ''}. Add a card to your deck:`,
    640, 168, { size: 20, color: '#e8ecfa' });
  S.reward.choices.forEach((id, i) => {
    const x = 640 + (i - 1) * 230;
    const hot = Math.abs(mouse.x - x) < 95 && mouse.y > 220 && mouse.y < 520;
    drawCard(card(id), x, 378 - (hot ? 14 : 0), 186, 264, 0, {
      onClick: () => { S.deck.push(card(id)); log(`Drafted ${CARDS[id].name}.`); sfx.gold(); toMap(); },
    });
  });
  button(545, 556, 190, 50, 'Skip card →', () => toMap(), { size: 19 });
}
function drawShop(t) {
  background(t);
  text('🪙 The Sunken Market', 640, 104, { size: 42, color: '#ffd166', weight: 800 });
  text(`"Coin for cards, ringer. No refunds from the deep."   Your gold: 🪙 ${S.gold}`, 640, 146, { size: 19, color: '#e8ecfa' });
  S.shop.cards.forEach((item, i) => {
    const x = 330 + i * 230;
    if (item.sold) { text('SOLD', x, 330, { size: 26, color: '#7d8699', weight: 800 }); return; }
    drawCard(card(item.id), x, 340, 178, 252, 0, {
      price: item.price, dim: S.gold < item.price,
      onClick: () => { if (S.gold >= item.price) { S.gold -= item.price; item.sold = true; S.deck.push(card(item.id)); sfx.gold(); log(`Bought ${CARDS[item.id].name}.`); } },
    });
  });
  const rx = 1020;
  panel(rx - 105, 222, 210, 236);
  if (S.shop.relic && !S.shop.relic.sold) {
    const r = RELICS[S.shop.relic.id];
    text(r.icon, rx, 282, { size: 52 });
    text(r.name, rx, 330, { size: 19, color: '#ffd166', weight: 700 });
    wrap(r.text, rx, 362, 180, 15, '#e8ecfa', 20);
    button(rx - 70, 404, 140, 42, `Buy 🪙 ${S.shop.relic.price}`, () => {
      if (S.gold >= S.shop.relic.price) { S.gold -= S.shop.relic.price; S.shop.relic.sold = true; gainRelic(S.shop.relic.id); sfx.gold(); }
    }, { size: 17, disabled: S.gold < S.shop.relic.price });
  } else text('Relic sold', rx, 340, { size: 20, color: '#7d8699' });
  button(330, 540, 300, 52, S.shop.removed ? 'Card removed ✓' : `Remove a card 🪙 ${S.shop.removePrice}`,
    () => { if (S.gold >= S.shop.removePrice) S.pickFor = 'remove'; },
    { size: 18, disabled: S.shop.removed || S.gold < S.shop.removePrice });
  button(700, 540, 220, 52, 'Leave shop →', () => toMap(), { size: 19 });
}
function drawRest(t) {
  background(t);
  text('🔥 A Dry Landing', 640, 130, { size: 46, color: '#ffd166', weight: 800 });
  text('For once, the water stops below your boots. The bell-rope sways, patient.', 640, 182, { size: 20, color: '#e8ecfa' });
  const healAmt = Math.floor(S.maxHp * 0.3);
  panel(300, 250, 300, 220);
  text('🛌', 450, 320, { size: 56 });
  text('Rest', 450, 382, { size: 26, weight: 700 });
  text(`Heal ${healAmt} HP`, 450, 416, { size: 18, color: '#7be495' });
  button(360, 492, 180, 48, 'Rest', () => { heal(healAmt); toMap(); }, { size: 19 });
  panel(680, 250, 300, 220);
  text('🔨', 830, 320, { size: 56 });
  text('Smith', 830, 382, { size: 26, weight: 700 });
  text('Upgrade a card', 830, 416, { size: 18, color: '#9be15d' });
  button(740, 492, 180, 48, 'Upgrade', () => { S.pickFor = 'upgrade'; }, { size: 19 });
}
function drawEvent(t) {
  background(t);
  const ev = S.event;
  panel(340, 130, 600, 430);
  text(ev.icon, 640, 205, { size: 60 });
  text(ev.title, 640, 272, { size: 36, color: '#ffd166', weight: 800 });
  wrap(ev.body, 640, 322, 510, 19, '#e8ecfa', 26);
  ev.choices.forEach((ch, i) => {
    button(440, 392 + i * 56, 400, 46, ch.label, () => eventAct(ch.act), { size: 17.5 });
  });
}
function drawEventDone(t) {
  background(t);
  panel(390, 220, 500, 240);
  text('🌊', 640, 292, { size: 52 });
  wrap(S.message, 640, 356, 440, 20, '#e8ecfa', 27);
  button(545, 470, 190, 50, 'Climb on →', () => toMap(), { size: 19 });
}
function drawEnd(t, won) {
  background(t, won ? 0 : 2);
  text(won ? '🔔 THE NINTH BELL RINGS' : '🌊 THE FLOOD KEEPS YOU', 640, 170,
    { size: won ? 56 : 50, color: won ? '#ffd166' : '#ff9e9e', weight: 800 });
  wrap(won
    ? 'The Warden kneels as the toll rolls over the water. Somewhere below, a drowned town hears it and remembers its name.'
    : `Your lantern gutters out on floor ${S.floor + 1}. The tower keeps your deck — and waits for the next ringer.`,
    640, 238, 640, 20, '#e8ecfa', 28);
  panel(440, 320, 400, 168);
  const rows = [
    ['Floors climbed', `${S.floor + 1} / ${FLOORS}`],
    ['Enemies dissolved', String(S.kills)],
    ['Cards in deck', String(S.deck.length)],
    ['Relics carried', String(S.relics.length)],
    ['Gold remaining', `🪙 ${S.gold}`],
  ];
  rows.forEach(([k, v], i) => {
    text(k, 478, 352 + i * 30, { size: 17, color: '#a8c5e8', align: 'left' });
    text(v, 802, 352 + i * 30, { size: 17, color: '#fff', align: 'right', weight: 700 });
  });
  button(500, 530, 280, 58, won ? 'Climb again' : 'Try another run', () => { newRun(); S.screen = 'map'; }, { size: 22, fill: '#6b3410' });
}

// ---------- overlays: deck / piles / pick-a-card ----------
function drawCardGrid(cards, title, onPick = null) {
  ctx.fillStyle = 'rgba(4,6,16,0.86)'; ctx.fillRect(0, 0, W, H);
  text(title, 640, 84, { size: 32, color: '#ffd166', weight: 800 });
  const sorted = cards.slice().sort((a, b) => CARDS[a.id].name.localeCompare(CARDS[b.id].name));
  const perRow = 7, cw = 148, ch = 208;
  sorted.forEach((c, i) => {
    const x = 640 + ((i % perRow) - (perRow - 1) / 2) * (cw + 14);
    const y = 232 + Math.floor(i / perRow) * (ch + 16);
    if (y > H - 60) return;
    drawCard(c, x, y, cw, ch, 0, { onClick: onPick ? () => onPick(c) : null });
  });
  button(565, 648, 150, 46, 'Close ✕', () => { S.overlay = null; S.pickFor = null; }, { size: 18 });
}
function drawOverlays(t) {
  if (S.pickFor) {
    const mode = S.pickFor;
    const cards = mode === 'upgrade' ? S.deck.filter((c) => !c.up) : S.deck;
    drawCardGrid(cards, mode === 'upgrade' ? 'Choose a card to upgrade' : 'Choose a card to remove', (c) => {
      if (mode === 'upgrade') { c.up = true; log(`Upgraded ${CARDS[c.id].name}.`); S.pickFor = null; toMap(); }
      else {
        S.gold -= S.shop.removePrice; S.shop.removed = true;
        S.deck = S.deck.filter((x) => x.uid !== c.uid);
        log(`Removed ${CARDS[c.id].name}.`); S.pickFor = null; sfx.gold();
      }
    });
    return;
  }
  if (S.overlay === 'map' && S.screen !== 'map') {
    ctx.fillStyle = 'rgba(4,6,16,0.7)'; ctx.fillRect(0, 0, W, H);
    drawMap(t, false);
    button(565, 648, 150, 46, 'Close ✕', () => { S.overlay = null; }, { size: 18 });
  } else if (S.overlay === 'deck') drawCardGrid(S.deck, `Your deck — ${S.deck.length} cards`);
  else if (S.overlay === 'draw' && S.combat) drawCardGrid(S.combat.draw, `Draw pile — ${S.combat.draw.length} cards`);
  else if (S.overlay === 'discard' && S.combat) drawCardGrid(S.combat.discard, `Discard pile — ${S.combat.discard.length} cards`);
  else if (S.overlay === 'exhaust' && S.combat) drawCardGrid(S.combat.exhaust, `Exhausted — ${S.combat.exhaust.length} cards`);
}

// ---------- input ----------
canvas.addEventListener('pointermove', (ev) => {
  mouse.x = (ev.clientX - view.ox) / view.scale;
  mouse.y = (ev.clientY - view.oy) / view.scale;
});
canvas.addEventListener('pointerdown', (ev) => {
  mouse.x = (ev.clientX - view.ox) / view.scale;
  mouse.y = (ev.clientY - view.oy) / view.scale;
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) { b.fn(); return; }
  }
  if (S.combat) S.combat.selected = -1;
});
addEventListener('keydown', (ev) => {
  const C = S.combat;
  if (ev.key === 'Escape') { S.overlay = null; S.pickFor = null; if (C) C.selected = -1; return; }
  if (ev.key === 'd' || ev.key === 'D') { S.overlay = S.overlay === 'deck' ? null : 'deck'; return; }
  if (ev.key === 'm' || ev.key === 'M') { S.overlay = S.overlay === 'map' ? null : 'map'; return; }
  if (S.screen === 'title' && (ev.key === 'Enter' || ev.key === ' ')) { S.screen = 'map'; return; }
  if ((S.screen === 'victory' || S.screen === 'defeat') && ev.key === 'Enter') { newRun(); S.screen = 'map'; return; }
  if (S.screen !== 'combat' || !C || C.busy || S.overlay) return;
  if (ev.key >= '1' && ev.key <= '9') tryPlay(Number(ev.key) - 1);
  else if (ev.key === 'Tab') {
    ev.preventDefault();
    if (C.selected >= 0) {
      const foes = alive();
      const i = foes.findIndex((e) => e.idx === C.target);
      C.target = foes[(i + 1) % foes.length].idx;
    }
  } else if (ev.key === 'Enter') {
    if (C.selected >= 0) {
      const target = alive().find((e) => e.idx === C.target) || alive()[0];
      playCard(C.selected, target);
    }
  } else if (ev.key === ' ' || ev.key === 'e' || ev.key === 'E') { ev.preventDefault(); endTurn(); }
});

// ---------- main loop ----------
let lastT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(50, t - lastT); lastT = t;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.fillStyle = '#070a18'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.translate(view.ox, view.oy); ctx.scale(view.scale, view.scale);
  if (shake > 0.2) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.86; }
  buttons = [];
  if (S.screen === 'title') drawTitle(t);
  else if (S.screen === 'map') drawMap(t);
  else if (S.screen === 'combat') drawCombat(t);
  else if (S.screen === 'reward') drawReward(t);
  else if (S.screen === 'shop') drawShop(t);
  else if (S.screen === 'rest') drawRest(t);
  else if (S.screen === 'event') drawEvent(t);
  else if (S.screen === 'eventDone') drawEventDone(t);
  else if (S.screen === 'victory') drawEnd(t, true);
  else if (S.screen === 'defeat') drawEnd(t, false);
  if (S.screen !== 'title') topBar();
  drawOverlays(t);
  // particles + floating text
  for (const p of sparks) {
    p.t += dt / 1000; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vy += 320 * dt / 1000;
    ctx.globalAlpha = Math.max(0, 1 - p.t * 1.6);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fillStyle = p.color; ctx.fill();
  }
  ctx.globalAlpha = 1;
  sparks = sparks.filter((p) => p.t < 0.7);
  for (const f of floats) {
    f.t += dt / 1000;
    text(f.text, f.x, f.y - f.t * 52, { size: f.size, color: f.color, weight: 800, alpha: Math.max(0, 1 - f.t * 0.85) });
  }
  floats = floats.filter((f) => f.t < 1.2);
}

// ---------- screenshot staging (?shot=cover|map|reward|boss) ----------
function stageShot(name) {
  newRun();
  if (name === 'map') {
    S.floor = 5;
    let node = S.map[0][0];
    S.path = [node];
    for (let f = 0; f < 5; f++) { node.done = true; node = S.map[f + 1][node.next[0]]; S.path.push(node); }
    node.done = true; S.node = node; S.floor = 5;
    S.relics = ['lantern', 'clapper']; S.gold = 132; S.hp = 54; S.kills = 7;
    S.deck.push(card('heavy'), card('resonance'), card('ashlung', true), card('brace'));
    S.screen = 'map';
    return;
  }
  S.relics = ['lantern', 'clapper', 'boots'];
  S.gold = 96; S.hp = name === 'boss' ? 61 : 57;
  S.deck.push(card('heavy'), card('twin'), card('resonance'), card('ashlung', true), card('wardbell'), card('crescendo'));
  if (name === 'reward') {
    S.floor = 6; S.kills = 9;
    S.reward = { gold: 47, choices: ['shatter', 'ironchoir', 'phoenix'], relic: null };
    S.screen = 'reward';
    return;
  }
  S.floor = name === 'boss' ? 14 : 6;
  S.node = S.map[S.floor][0];
  startCombat(name === 'boss' ? 'boss' : 'battle');
  const C = S.combat;
  if (name === 'boss') {
    C.enemies[0].hp = 118; C.enemies[0].vuln = 2; C.enemies[0].poison = 6; C.enemies[0].intentIdx = 2;
    C.block = 11; C.str = 2; C.powers = [{ id: 'crescendo', up: false }];
    C.hand = [card('ninth'), card('strike', true), card('wardbell'), card('kindle'), card('twin')];
    C.energy = 3; C.turn = 4;
    C.draw = [card('guard'), card('strike'), card('brace'), card('toll'), card('guard'), card('strike')];
    C.discard = [card('ashlung', true), card('strike'), card('guard')];
    logLines = ['The Bell Warden wakes.', 'Played Ash Lung+.'];
  } else {
    // a rich mid-fight cover: two foes, intents up, statuses live
    C.enemies = [
      { kind: 'hound', name: 'Rust Hound', hp: 21, maxHp: 36, block: 0, str: 2, vuln: 1, weak: 0, poison: 4, intentIdx: 1, flash: 0, x: 760, y: 520, idx: 0 },
      { kind: 'mother', name: 'Mother of Moths', hp: 58, maxHp: 76, block: 9, str: 0, vuln: 0, weak: 1, poison: 0, intentIdx: 3, flash: 0, x: 1030, y: 520, idx: 1 },
    ];
    C.kind = 'elite';
    C.block = 8; C.str = 1;
    C.hand = [card('heavy'), card('guard'), card('twin'), card('resonance'), card('dart', true)];
    C.energy = 3; C.turn = 3;
    C.draw = [card('guard'), card('strike'), card('brace'), card('toll'), card('guard'), card('strike'), card('sweep')];
    C.discard = [card('toll'), card('strike'), card('guard'), card('strike')];
    logLines = ['An elite bars the stair!', 'Played First Toll.', 'Rust Hound attacks for 10.'];
  }
}

newRun();
const shot = params.get('shot');
if (shot) stageShot(shot);
window.__game = { get S() { return S; }, newRun, enterNode, tryPlay, endTurn, available };
requestAnimationFrame(frame);
