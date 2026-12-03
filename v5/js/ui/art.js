// Which plate illustrates which card. The plates are small sepia JPEGs in assets/art/, made by tools/make_art.py
// from public-domain works and a few pictures made for the game (sources: art/README.md in the project).
const BY_EVENT = {
  landfall: 'landfall', severance_hindsight: 'greenland', last_shipwright: 'shipyard', herd_failing: 'horses', foal: 'horses',
  hrossreka: 'hrossreka', hrossreka_defiance: 'hrossreka', mounted_nation: 'riders', peacemaker: 'hochelaga', cahokia_fall: 'mound',
  faith_folk: 'stave', faith_oldgods: 'blot', faith_fusion: 'conjuror', oligarchy: 'feast', strongman: 'feast', feud: 'feud',
  lawspeaker: 'speaker', thing: 'althing', ore_walkers: 'jarnhof', smelt: 'jarnhof', iron_dowry: 'smith', saga_feast: 'hearth',
  good_fishing: 'canoes', interpreters: 'canoes', hard_winter: 'winter', pigs: 'planting', skraeling_trade: 'trade', mixed_chief: 'twopeoples',
  colony_proposal: 'loading', colony_loosens: 'harbour', severed: 'sailing', join_us: 'village', covenant_offer: 'covenant',
  columbus: 'columbus', cabot: 'cabot', grand_banks: 'fleets', recognition: 'chart', news: 'chart', legacy: 'chart', cortes: 'tlaxcala',
  verrazzano: 'meeting', cartier: 'cartier', desoto: 'entrada', turning: 'palisade', epidemic_north: 'sickness', remnant: 'sunnureyjar',
  chiefs_demand: 'althing', smiths_demand: 'smith', keepers_demand: 'hearth', fosterage: 'village', hunger_winter: 'winter', raid: 'feud',
  peace_terms: 'covenant',
};
export const SCENARIO_ART = { 1000: 'landfall', 1200: 'greenland', 1350: 'loading', 1490: 'columbus' };
export const artKey = (eid) => BY_EVENT[eid] || null;
export const artUrl = (key) => `assets/art/${key}.jpg`;

// The picture at the head of a card: the plate if there is one (and it loads), else the old ornament glyph.
export function artNode(key, glyph) {
  const box = document.createElement('div');
  box.className = 'art';
  box.textContent = glyph || '';
  if (!key) return box;
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  img.onload = () => { box.textContent = ''; box.classList.add('plate'); box.append(img); };
  img.src = artUrl(key);
  return box;
}
