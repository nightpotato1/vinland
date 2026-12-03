// Every value a card or tip can name, in one place: what it is now, what it drives, and where it is shown.
// Cards call notesFor(state, pid, text) and print the notes under their options, so no card names a number
// the player cannot look up. The figures quoted are computed from the same rules the simulation uses.
import { UPKEEP } from '../sim/core.js';
import { armyCap } from '../sim/war.js';
import { faithName, familyNames, faithOf } from '../sim/faith.js';
import { ESTATES } from '../sim/content.js';
import { TIES, lordOf, tributariesOf, leagueHeadOf } from '../sim/ties.js';
import { polityName } from '../sim/util.js';

const r0 = (x) => Math.round(x);
const x2 = (x) => x.toFixed(2);

// tab: the Ledger tab where the value is broken down (G.open('reckon', null, tab)).
export const TERMS = [
  { key: 'chiefs', re: /chief(s|ly houses)?[’']?\s*(loyalty|influence)|chiefs\b|chiefly houses/i, tab: 'estates',
    note: (s, p) => p.estates && `${ESTATES.chiefs.name}: loyalty ${r0(p.estates.chiefs.loy)}, influence ${r0(p.estates.chiefs.inf)}. Their loyalty sets the levy (now ×${x2(0.7 + 0.6 * p.estates.chiefs.loy / 100)}) and how often feuds break out; below 30 loyalty with over 40 influence a strongman rises. Loyalty drifts back toward 50 by 4% of the gap a year.` },
  { key: 'keepers', re: /keepers\b|law-speakers\b/i, tab: 'estates',
    note: (s, p) => p.estates && `${ESTATES.keepers.name}: loyalty ${r0(p.estates.keepers.loy)}, influence ${r0(p.estates.keepers.inf)}. Saga-memory settles toward 25 + 0.4 × their loyalty + 0.6 × their influence (less for intermarriage), and their influence slows the drift of faith. Loyalty drifts back toward 50 by 4% of the gap a year.` },
  { key: 'smiths', re: /smiths\b|ore-walkers\b/i, tab: 'estates',
    note: (s, p) => p.estates && `${ESTATES.smiths.name}: loyalty ${r0(p.estates.smiths.loy)}, influence ${r0(p.estates.smiths.inf)}. Their loyalty sets every autumn’s smelt (now ×${x2(0.6 + 0.8 * p.estates.smiths.loy / 100)}). Loyalty drifts back toward 50 by 4% of the gap a year.` },
  { key: 'farmers', re: /farmers\b|fishers\b/i, tab: 'estates',
    note: (s, p) => p.estates && `${ESTATES.farmers.name}: loyalty ${r0(p.estates.farmers.loy)}, influence ${r0(p.estates.farmers.inf)}. Their loyalty sets production of goods (now ×${x2(0.8 + 0.4 * p.estates.farmers.loy / 100)}). Loyalty drifts back toward 50 by 4% of the gap a year.` },
  { key: 'saga', re: /saga-memory|saga memory/i, tab: 'people',
    note: (s, p) => `Saga-memory: ${r0(p.saga)} of 100. Each point slows the drift of speech by 0.0009 a year (now ${x2(p.saga * 0.0009)} a year off a drift of ${x2(p.langRate || 0)}). It is pulled 3% a year toward the level the saga-keepers can hold, so a gain fades in a generation unless they are honoured. 75 or more counts in the Legacy.` },
  { key: 'speech', re: /\bspeech\b|\btongue\b/i, tab: 'people',
    note: (s, p) => `Speech: ${r0(p.lang)}% intelligible with ${p.homeland ? 'Old Norse' : 'the homeland'}, drifting ${x2(p.langRate || 0)} a year. ${p.homeland ? 'At 60 or more the strangers of 1515–1530 know you for kin.' : 'Each point lost costs a daughter 0.016 Bond a year.'}` },
  { key: 'renown', re: /\brenown\b/i, tab: 'realm',
    note: (s, p) => `Renown: ${r0(p.prestige)}. It is spent: a marriage 5, a condolence 3, a call to arms 3, a mediation 5. It fades 2% a year.` },
  { key: 'goods', re: /\bgoods\b/i, tab: 'goods',
    note: (s, p) => `Goods: ${r0(p.goods)}, ${(p.income || 0) >= 0 ? '+' : ''}${(12 * (p.income || 0)).toFixed(1)} a year. They pay for buildings, gifts, settling and men under arms (${UPKEEP} a man a month); above 100 the store spoils 15% a year.` },
  { key: 'iron', re: /\biron\b/i, tab: 'realm',
    note: (s, p) => `Iron: ${r0(p.iron)} kg in store; the farms wear away ${r0(p.ironNeed || 0)} kg a year and last autumn’s smelt made ${p.lastSmelt || 0} kg. Short of iron, production falls by up to 20%.` },
  { key: 'levy', re: /\blev(y|ies)\b|\bmuster\b/i, tab: 'war',
    note: (s, p) => `The levy: ${r0(p.manpower || 0)} men can answer now, of a pool of ${r0(p.maxMp || 0)} that refills over ten years. At most ${r0(armyCap(s, p))} can be under arms at once.` },
  { key: 'settlers', re: /\bsettlers\b/i, tab: 'realm',
    note: (s, p) => `Settlers: ${Math.floor(p.settlers || 0)} households waiting for land. Settling and founding colonies spends them.` },
  { key: 'bond', re: /\bBond\b/, tab: 'bond',
    note: () => 'The Bond: 0–100 between a daughter colony and its parent. 60 or more is a bound colony (it pays 6% of its goods a year and fights beside us), 35–59 autonomous, below 35 estranged, below 12 it is severed.' },
  { key: 'colony', re: /\bcolon(y|ies)\b|\bdaughter\b/i, tab: 'bond',
    note: () => 'A colony is a daughter people founded on land that does not touch ours: it has its own goods, levy and Bond to us. (Settling a neighbouring land instead adds it to our own realm.)' },
  { key: 'kin', re: /\bkin\b|\bmarriage\b|\bmarry\b/i, tab: 'peoples',
    note: () => 'Kin: bound by marriage. Each marriage adds 8 to the opinion they drift toward (up to 30), they will not attack us while it lasts, and kin are the ones who grant land. The peoples marry each other too: each people married into both of two peoples draws those two 5 closer (10 at most), and to be at war with a people’s marriage-kin sets it 8 against us (16 at most). It fades after 40 years unless renewed. Marriages between a colony and its parent add up to 1.2 Bond a year.' },
  { key: 'tribute', re: /\btribute\b|\blord\b/i, tab: 'peoples',
    note: (s, p) => { const l = lordOf(s, p.id), t = tributariesOf(s, p.id); return `Tribute: a tenth of the payer’s yearly income, 5 goods at the least, every year. The one paid is the payer’s lord: it joins their defence and makes no war on them, and other peoples do not attack a people whose lord is stronger than they are. Tribute taken by threat sets opinion ${TIES.yoke} lower; freely offered, 12 higher. A people pays only while its lord is at least ${TIES.hold} times as strong; a lord beaten in war loses its tributaries. ${l ? `We pay ${polityName(s, s.pol[l])}.` : 'We pay no one.'} ${t.length ? `${t.map((x) => polityName(s, s.pol[x.id])).join(', ')} pay${t.length === 1 ? 's' : ''} us.` : 'No one pays us.'}`; } },
  { key: 'league', re: /\bleague\b|council fire|member nation|\bcovenant\b/i, tab: 'peoples',
    note: (s, p) => { const h = leagueHeadOf(s, p.id); return `A league: peoples who sit at one council fire. No war among them; each joins the defence of every other; a member sends 10% of its income to the council and begins a war of its own only at opinion 60 or more with it. Native peoples form one when a neighbour ${TIES.threat} times as strong as them is hostile and a friend of their own kind or faith will have them. ${h ? `We sit at the council fire of ${polityName(s, s.pol[h])}.` : 'We sit at no council fire.'}`; } },
  { key: 'opinion', re: /\bopinion\b/i, tab: 'peoples',
    note: () => 'Opinion: −100 to 100 with each people. Each year it closes a twentieth of the gap to a level set by ties, quarrels and faith. Trade needs 5, an alliance 40, a covenant 55; each point adds one in a hundred to the chance an offer is taken.' },
  { key: 'faith', re: /\bfaith\b/i, tab: 'people',
    note: (s, p) => `Faith: ${faithName(faithOf(s, p))} (${familyNames(faithOf(s, p))}). Peoples of one faith drift 10 opinion closer than kin in faith, and kin 10 closer than strangers.` },
  { key: 'weariness', re: /war-weariness|exhaustion/i, tab: 'war',
    note: (s, p) => `War-weariness: ${r0(p.exhaustion || 0)} of 100. It rises 0.25 a month at war; a weary people accepts worse terms.` },
];

// The terms named in a piece of text, in the order above, each once.
export function termsIn(text) { return TERMS.filter((t) => t.re.test(text || '')); }

// [{ key, tab, text }] for every value named in `text`, as it stands for polity `pid`.
export function notesFor(state, pid, text) {
  const p = state.pol[pid];
  if (!p) return [];
  const out = [];
  for (const t of termsIn(text)) {
    let n = null;
    try { n = t.note(state, p); } catch (e) { n = null; }
    if (n) out.push({ key: t.key, tab: t.tab, text: n });
  }
  return out;
}
