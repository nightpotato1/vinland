// Static, data-driven content. Canon status is noted where it matters.
// Anything marked canon:false is a PROPOSAL (canon packet §12) and easy to change here.

export const START_YEAR = 1000;
export const END_YEAR = 1550;

// Terrain: base density (people per km² for a farming/fishing economy), grass suitability
// for feral horses, movement multiplier, defensive bonus for forest-warfare cultures.
export const TERRAIN = {
  tundra:    { name: 'Tundra',            dens: 0.012, grass: 0.0,  move: 0.8, cover: 1.0, color: '#d9dcd3' },
  boreal:    { name: 'Boreal forest',     dens: 0.08,  grass: 0.05, move: 0.7, cover: 1.25, color: '#b9c4a8' },
  forest:    { name: 'Woodland',          dens: 0.45,  grass: 0.2,  move: 0.8, cover: 1.3, color: '#a9b98f' },
  hills:     { name: 'Hills',             dens: 0.3,   grass: 0.35, move: 0.7, cover: 1.25, color: '#c3b48f' },
  mountains: { name: 'Mountains',         dens: 0.2,   grass: 0.2,  move: 0.5, cover: 1.4, color: '#a99a84' },
  plains:    { name: 'High plains',       dens: 0.05,  grass: 1.0,  move: 1.1, cover: 0.85, color: '#dccfa0' },
  prairie:   { name: 'Tallgrass prairie', dens: 0.35,  grass: 0.9,  move: 1.0, cover: 0.9, color: '#cfd09a' },
  marsh:     { name: 'Marsh & coast',     dens: 0.3,   grass: 0.15, move: 0.6, cover: 1.2, color: '#b3c3b4' },
  desert:    { name: 'Desert',            dens: 0.05,  grass: 0.3,  move: 0.8, cover: 0.9, color: '#e6d3a8' },
  scrub:     { name: 'Scrubland',         dens: 0.08,  grass: 0.6,  move: 0.9, cover: 1.0, color: '#dcc9a0' },
  tropical:  { name: 'Tropical forest',   dens: 1.2,   grass: 0.1,  move: 0.6, cover: 1.3, color: '#9fb59a' },
};

// Trade goods and resources. value = goods weight; food = carrying-capacity bonus
export const RES = {
  fish: { name: 'Fish', food: 0.25, value: 0.5 }, whale: { name: 'Whales', food: 0.1, value: 0.6 },
  seal: { name: 'Seal', food: 0.1, value: 0.4 }, ivory: { name: 'Walrus ivory', food: 0, value: 1.2 },
  timber: { name: 'Timber', food: 0, value: 0.6 }, furs: { name: 'Furs', food: 0, value: 0.9 },
  game: { name: 'Game', food: 0.1, value: 0.3 }, bison: { name: 'Bison', food: 0.3, value: 0.5 },
  bog1: { name: 'Bog iron (poor)', food: 0, value: 0 }, bog2: { name: 'Bog iron', food: 0, value: 0 },
  bog3: { name: 'Bog iron (rich)', food: 0, value: 0 },
  pasture: { name: 'Pasture', food: 0.15, value: 0.3 }, maize: { name: 'Maize land', food: 0.6, value: 0.4 },
  cotton: { name: 'Cotton', food: 0, value: 0.8 }, salt: { name: 'Salt', food: 0, value: 0.7 },
  copper: { name: 'Copper', food: 0, value: 1.0 }, wampum: { name: 'Shell beads', food: 0, value: 1.0 },
  chert: { name: 'Flint & chert', food: 0, value: 0.4 }, pearl: { name: 'Pearls', food: 0, value: 1.0 },
  cacao: { name: 'Cacao', food: 0, value: 1.2 }, obsidian: { name: 'Obsidian', food: 0, value: 0.8 },
  gold: { name: 'Gold', food: 0, value: 1.0 }, silver: { name: 'Silver', food: 0, value: 1.0 },
  jade: { name: 'Jade', food: 0, value: 1.2 }, turquoise: { name: 'Turquoise', food: 0, value: 1.0 },
};

// Faith families (docs/FAITH_SCHEMA.md §2): diplomatic kinship. Faiths of one family are "kin"; the rest are strangers.
// Each family has its own hue, so the religion map reads as families from afar and as faiths up close.
export const FAMILIES = {
  latin: { name: 'Latin Christian' }, norse: { name: 'Norse' }, arctic: { name: 'Arctic' },
  woodlands: { name: 'Northern Woodlands' }, eastern: { name: 'Eastern Ceremonial' }, plains: { name: 'Plains' },
  southwest: { name: 'Southwest' }, meso: { name: 'Mesoamerican' }, carib: { name: 'Island Caribbean' },
};

// Faiths. fam: the family (two for a fusion faith: the Norse family and the partner people's — syncretism made precise).
export const RELIGIONS = {
  catholic: { name: 'Catholic', fam: ['latin'], color: '#e0cf8e' },
  norse_christian: { name: 'Norse Christianity', fam: ['latin'], color: '#d8bf7c' },
  folk_christian: { name: 'Folk Christianity', fam: ['latin'], color: '#cdab6c' },
  old_gods: { name: 'The old gods, with Hvítakristr', fam: ['norse'], color: '#b9706c' },
  fusion_haud: { name: 'Norse–Haudenosaunee fusion', fam: ['norse', 'eastern'], fusion: true, color: '#b08599' },
  fusion_woodland: { name: 'Ancestor-heroes of the eastern water', fam: ['norse', 'eastern'], fusion: true, color: '#bb8794' },
  fusion_inuit: { name: 'Norse–Inuit sea-powers', fam: ['norse', 'arctic'], fusion: true, color: '#b99fa2' },
  fusion_zemi: { name: 'Zemís and the raider’s cult', fam: ['norse', 'carib'], fusion: true, color: '#a4948c' },
  fusion_manitou: { name: 'Norse–manitou rites', fam: ['norse', 'woodlands'], fusion: true, color: '#b09381' },
  fusion_plains: { name: 'Norse–Plains medicine rites', fam: ['norse', 'plains'], fusion: true, color: '#be9a78' },
  fusion_southwest: { name: 'Fused Norse–native rites', fam: ['norse', 'southwest'], fusion: true, color: '#cb9074' },
  fusion_meso: { name: 'Fused Norse–native rites', fam: ['norse', 'meso'], fusion: true, color: '#b97f62' },
  fusion_other: { name: 'Fused Norse–native rites', fam: ['norse'], fusion: true, color: '#bf8f84' },
  tuniit: { name: 'Tuniit ways', fam: ['arctic'], color: '#d6dee0' },
  inuit: { name: 'Inuit (angakkuq)', fam: ['arctic'], color: '#bccbd3' },
  northern: { name: 'Northern hunters’ ways', fam: ['woodlands'], color: '#c3cfb6' },
  algonquian: { name: 'Algonquian traditional', fam: ['woodlands'], color: '#a6b993' },
  iroquoian: { name: 'Iroquoian ceremonial', fam: ['eastern'], color: '#a79fc0' },
  mississippian: { name: 'Mississippian (SECC)', fam: ['eastern'], color: '#b796b6' },
  upper_miss: { name: 'Upper Mississippian', fam: ['eastern'], color: '#c6afc8' },
  glades: { name: 'Glades ceremonial', fam: ['eastern'], color: '#cba4b4' },
  plains: { name: 'Plains traditional', fam: ['plains'], color: '#c4c484' },
  southwest: { name: 'Pueblo & desert ways', fam: ['southwest'], color: '#deb17c' },
  central_mexican: { name: 'Central Mexican', fam: ['meso'], color: '#c08e58' },
  maya: { name: 'Maya', fam: ['meso'], color: '#ad935c' },
  zemi: { name: 'Taíno zemí', fam: ['carib'], color: '#8fb8a8' },
  kalinago: { name: 'Kalinago ways', fam: ['carib'], color: '#a9c9b4' },
};

// Cultures. econ: farm (maize), forage, sea (arctic), pastoral (Norse mixed farming).
// boat: native craft a Norse polity can adopt through intermarriage.
export const CULTURES = {
  vinlandic: { name: 'Vínlandic Norse', group: 'norse', rel: 'norse_christian', color: '#bf9181', econ: 'pastoral' },
  norse: { name: 'Greenland Norse', group: 'norse', rel: 'norse_christian', color: '#c9a596', econ: 'pastoral' },
  beothuk: { name: 'Beothuk', group: 'algonquian', rel: 'northern', color: '#a9b49b', econ: 'forage', boat: 'canoe', homePartner: true },
  mikmaq: { name: 'Mi’kmaq', group: 'algonquian', rel: 'algonquian', color: '#9fae95', econ: 'forage', boat: 'canoe', homePartner: true },
  innu: { name: 'Innu', group: 'algonquian', rel: 'northern', color: '#b2bba6', econ: 'forage', boat: 'canoe', homePartner: true },
  dorset: { name: 'Dorset (Tuniit)', group: 'arctic', rel: 'tuniit', color: '#cdd3cc', econ: 'sea' },
  inuit: { name: 'Inuit (Thule)', group: 'arctic', rel: 'inuit', color: '#d1d5cd', econ: 'sea', boat: 'kayak' },
  dene: { name: 'Dene', group: 'northern', rel: 'northern', color: '#c3c6b1', econ: 'forage' },
  cree: { name: 'Cree', group: 'algonquian', rel: 'northern', color: '#b6bfa2', econ: 'forage', boat: 'canoe' },
  wabanaki: { name: 'Wabanaki', group: 'algonquian', rel: 'algonquian', color: '#a3b192', econ: 'forage', boat: 'canoe' },
  algonquian: { name: 'Coastal Algonquian', group: 'algonquian', rel: 'algonquian', color: '#a7ad8c', econ: 'farm', boat: 'dugout' },
  lenape: { name: 'Lenape', group: 'algonquian', rel: 'algonquian', color: '#a2a987', econ: 'farm', boat: 'dugout' },
  mahican: { name: 'Mahican', group: 'algonquian', rel: 'algonquian', color: '#9ea58a', econ: 'farm', boat: 'canoe' },
  anishinaabe: { name: 'Anishinaabe', group: 'algonquian', rel: 'algonquian', color: '#a6b59c', econ: 'forage', boat: 'canoe' },
  laurentian: { name: 'St. Lawrence Iroquoian', group: 'iroquoian', rel: 'iroquoian', color: '#b3a8ae', econ: 'farm', boat: 'canoe' },
  haudenosaunee: { name: 'Haudenosaunee', group: 'iroquoian', rel: 'iroquoian', color: '#aea5af', econ: 'farm', boat: 'canoe' },
  wendat: { name: 'Wendat', group: 'iroquoian', rel: 'iroquoian', color: '#b7aab0', econ: 'farm', boat: 'canoe' },
  erie: { name: 'Erie', group: 'iroquoian', rel: 'iroquoian', color: '#b1a3a3', econ: 'farm', boat: 'canoe' },
  susquehannock: { name: 'Susquehannock', group: 'iroquoian', rel: 'iroquoian', color: '#ab9fa4', econ: 'farm', boat: 'dugout' },
  cherokee: { name: 'Cherokee', group: 'iroquoian', rel: 'mississippian', color: '#b9a48d', econ: 'farm', boat: 'dugout' },
  siouan: { name: 'Piedmont Siouan', group: 'siouan', rel: 'mississippian', color: '#bba98e', econ: 'farm', boat: 'dugout' },
  mississippian: { name: 'Mississippian', group: 'muskogean', rel: 'mississippian', color: '#c5ab82', econ: 'farm', boat: 'dugout' },
  timucua: { name: 'Timucua', group: 'muskogean', rel: 'mississippian', color: '#bfae8c', econ: 'farm', boat: 'dugout' },
  calusa: { name: 'Calusa', group: 'muskogean', rel: 'glades', color: '#b7a684', econ: 'forage', boat: 'dugout' },
  atakapa: { name: 'Gulf coast peoples', group: 'muskogean', rel: 'mississippian', color: '#c0b394', econ: 'forage', boat: 'dugout' },
  caddo: { name: 'Caddo', group: 'caddoan', rel: 'mississippian', color: '#c1a57c', econ: 'farm', boat: 'dugout' },
  fortancient: { name: 'Fort Ancient', group: 'woodland', rel: 'upper_miss', color: '#b8ae8b', econ: 'farm', boat: 'dugout' },
  monongahela: { name: 'Monongahela', group: 'woodland', rel: 'algonquian', color: '#b4ad8d', econ: 'farm' },
  oneota: { name: 'Oneota', group: 'siouan', rel: 'upper_miss', color: '#b9b08a', econ: 'farm', boat: 'canoe' },
  dakota: { name: 'Dakota', group: 'siouan', rel: 'plains', color: '#bdb796', econ: 'forage', boat: 'canoe' },
  mandan: { name: 'Mandan–Hidatsa', group: 'siouan', rel: 'plains', color: '#c3b68e', econ: 'farm', boat: 'bullboat' },
  pawnee: { name: 'Central Plains villagers', group: 'caddoan', rel: 'plains', color: '#c4b98f', econ: 'farm' },
  plains: { name: 'Plains hunters', group: 'plains', rel: 'plains', color: '#b7b7a0', econ: 'forage' },
  puebloan: { name: 'Ancestral Puebloan', group: 'southwest', rel: 'southwest', color: '#d3b98c', econ: 'farm' },
  mogollon: { name: 'Mogollon', group: 'southwest', rel: 'southwest', color: '#ceb187', econ: 'farm' },
  hohokam: { name: 'Hohokam', group: 'southwest', rel: 'southwest', color: '#d1b384', econ: 'farm' },
  numic: { name: 'Basin & desert foragers', group: 'southwest', rel: 'southwest', color: '#d6c8a6', econ: 'forage' },
  chichimec: { name: 'Chichimeca', group: 'mesoamerica', rel: 'southwest', color: '#d4c29c', econ: 'forage' },
  nahua: { name: 'Nahua', group: 'mesoamerica', rel: 'central_mexican', color: '#c99c6c', econ: 'farm' },
  purepecha: { name: 'P’urhépecha', group: 'mesoamerica', rel: 'central_mexican', color: '#c5a173', econ: 'farm' },
  mixtec: { name: 'Mixtec & Zapotec', group: 'mesoamerica', rel: 'central_mexican', color: '#c7a37a', econ: 'farm' },
  totonac: { name: 'Totonac', group: 'mesoamerica', rel: 'central_mexican', color: '#c3a47b', econ: 'farm' },
  huastec: { name: 'Huastec', group: 'mesoamerica', rel: 'central_mexican', color: '#c1a67e', econ: 'farm' },
  maya: { name: 'Maya', group: 'mesoamerica', rel: 'maya', color: '#bf9d74', econ: 'farm', boat: 'dugout' },
  chibchan: { name: 'Isthmian peoples', group: 'mesoamerica', rel: 'maya', color: '#c2ab85', econ: 'farm', boat: 'dugout' },
  taino: { name: 'Taíno', group: 'arawak', rel: 'zemi', color: '#b3a07a', econ: 'farm', boat: 'dugout' },
  kalinago: { name: 'Kalinago', group: 'arawak', rel: 'kalinago', color: '#ad9a78', econ: 'farm', boat: 'dugout' },
  carib: { name: 'Caribbean coast peoples', group: 'arawak', rel: 'kalinago', color: '#b4a27f', econ: 'farm', boat: 'dugout' },
  castilian: { name: 'Castilian', group: 'european', rel: 'catholic', color: '#dbc796', econ: 'pastoral' },
};

export const NORSE_CULTURES = new Set(['vinlandic', 'norse']);
export const isNorseDescended = (c) => NORSE_CULTURES.has(c) || c.startsWith('h_');

// The fusion faith a daughter colony reaches, by the faith of the people it has married into (docs/FAITH_SCHEMA.md §3).
export const FUSION_BY_FAITH = {
  iroquoian: 'fusion_haud', mississippian: 'fusion_woodland', upper_miss: 'fusion_woodland', glades: 'fusion_woodland',
  inuit: 'fusion_inuit', tuniit: 'fusion_inuit', zemi: 'fusion_zemi', kalinago: 'fusion_zemi',
  northern: 'fusion_manitou', algonquian: 'fusion_manitou', plains: 'fusion_plains',
  southwest: 'fusion_southwest', central_mexican: 'fusion_meso', maya: 'fusion_meso',
};

// Hybrid culture names. The four canonical ones (brief §6.1) are named explicitly.
export const HYBRID_NAMES = {
  haudenosaunee: 'Norse–Haudenosaunee', inuit: 'Norse–Inuit', dorset: 'Norse–Inuit', taino: 'Norse–Taíno',
  kalinago: 'Norse–Taíno', oneota: 'Norse–Oneota',
};

// Polity types → AI personality (brief §6.8)
export const PTYPE = {
  norse: { name: 'Vínlandic polity', aggr: 0.25, stable: 0.6, levy: 0.12 },
  lifeline: { name: 'Norse colony overseas', aggr: 0, stable: 1, levy: 0.05 },
  bands: { name: 'Hunting bands', aggr: 0.15, stable: 0.8, levy: 0.18 },
  chiefdom: { name: 'Chiefdom', aggr: 0.3, stable: 0.6, levy: 0.12 },
  confederacy: { name: 'Confederacy', aggr: 0.3, stable: 0.95, levy: 0.14 },
  paramount: { name: 'Paramount chiefdom', aggr: 0.45, stable: 0.4, levy: 0.1 },
  mounted: { name: 'Mounted nation', aggr: 0.7, stable: 0.7, levy: 0.22 },
  empire: { name: 'Tributary empire', aggr: 0.6, stable: 0.7, levy: 0.06 },
  raiders: { name: 'Raid-captaincies', aggr: 0.05, stable: 0.3, levy: 0.2 },
  european: { name: 'European crown', aggr: 0.9, stable: 1, levy: 0.1 },
};

// Starting polities (year 1000). names: [[fromYear, name], ...]
export const POLITIES = [
  { id: 'vin', names: [[1000, 'Vínland']], type: 'norse', culture: 'vinlandic', color: '#b5766a', cap: 'leifsbudir' },
  { id: 'grl', names: [[1000, 'Greenland']], type: 'lifeline', culture: 'norse', color: '#c9a596', cap: 'eystri' },
  { id: 'beo', names: [[1000, 'Beothuk']], type: 'bands', culture: 'beothuk', color: '#a9b49b', cap: 'exploits' },
  { id: 'mik', names: [[1000, 'Mi’kmaq']], type: 'bands', culture: 'mikmaq', color: '#94a68e', cap: 'capebreton' },
  { id: 'inn', names: [[1000, 'Innu']], type: 'bands', culture: 'innu', color: '#b6bea7', cap: 'septiles' },
  { id: 'dor', names: [[1000, 'Dorset (Tuniit)']], type: 'bands', culture: 'dorset', color: '#cdd2c8', cap: 'nain' },
  { id: 'thu', names: [[1000, 'Thule Inuit']], type: 'bands', culture: 'inuit', color: '#c9cfcf', cap: 'coronation' },
  { id: 'wab', names: [[1000, 'Wabanaki']], type: 'bands', culture: 'wabanaki', color: '#9fae8b', cap: 'kennebec' },
  { id: 'wam', names: [[1000, 'Wampanoag']], type: 'chiefdom', culture: 'algonquian', color: '#a9b08a', cap: 'massbay' },
  { id: 'nar', names: [[1000, 'Narragansett']], type: 'chiefdom', culture: 'algonquian', color: '#9ba585', cap: 'narragansett' },
  { id: 'len', names: [[1000, 'Lenape']], type: 'chiefdom', culture: 'lenape', color: '#aab18c', cap: 'delaware' },
  { id: 'mah', names: [[1000, 'Mahican']], type: 'chiefdom', culture: 'mahican', color: '#a0a98f', cap: 'straumfjord' },
  { id: 'moh', names: [[1000, 'Kanien’kehá:ka (Mohawk)']], type: 'chiefdom', culture: 'haudenosaunee', color: '#aaa0ab', cap: 'mohawk' },
  { id: 'oni', names: [[1000, 'Onʌyoteʔa·ká (Oneida)']], type: 'chiefdom', culture: 'haudenosaunee', color: '#b3a9b2', cap: 'oneida' },
  { id: 'ono', names: [[1000, 'Onöñda’gega’ (Onondaga)']], type: 'chiefdom', culture: 'haudenosaunee', color: '#a69ca8', cap: 'onondaga' },
  { id: 'cay', names: [[1000, 'Gayogo̱hó:nǫ’ (Cayuga)']], type: 'chiefdom', culture: 'haudenosaunee', color: '#b0a5ae', cap: 'cayuga' },
  { id: 'sen', names: [[1000, 'Onöndowa’ga:’ (Seneca)']], type: 'chiefdom', culture: 'haudenosaunee', color: '#a39aa6', cap: 'seneca' },
  { id: 'eri', names: [[1000, 'Erie']], type: 'chiefdom', culture: 'erie', color: '#b5a6a1', cap: 'erie' },
  { id: 'sli', names: [[1000, 'St. Lawrence Iroquoians']], type: 'chiefdom', culture: 'laurentian', color: '#b9aeb3', cap: 'stadacona' },
  { id: 'sus', names: [[1000, 'Susquehanna valley peoples'], [1450, 'Susquehannock']], type: 'chiefdom', culture: 'susquehannock', color: '#ad9fa2', cap: 'lowsusq' },
  { id: 'wen', names: [[1000, 'Ontario Iroquoians'], [1400, 'Huron-Wendat Confederacy']], type: 'chiefdom', culture: 'wendat', color: '#b9a9ad', cap: 'wendake' },
  { id: 'ani', names: [[1000, 'Anishinaabe']], type: 'bands', culture: 'anishinaabe', color: '#a5b49a', cap: 'sault' },
  { id: 'cre', names: [[1000, 'Cree']], type: 'bands', culture: 'cree', color: '#b8c0a5', cap: 'moose' },
  { id: 'dak', names: [[1000, 'Dakota']], type: 'bands', culture: 'dakota', color: '#bcb694', cap: 'millelacs' },
  { id: 'one', names: [[1000, 'Oneota']], type: 'chiefdom', culture: 'oneota', color: '#b8ae86', cap: 'winnebago' },
  { id: 'fta', names: [[1000, 'Fort Ancient']], type: 'chiefdom', culture: 'fortancient', color: '#b6ac88', cap: 'miami' },
  { id: 'cah', names: [[1000, 'Cahokia']], type: 'paramount', culture: 'mississippian', color: '#c19f6e', cap: 'cahokia' },
  { id: 'paw', names: [[1000, 'Central Plains villages']], type: 'chiefdom', culture: 'pawnee', color: '#c6ba8f', cap: 'nebraska' },
  { id: 'man', names: [[1000, 'Middle Missouri villages']], type: 'chiefdom', culture: 'mandan', color: '#c3b48a', cap: 'mandan' },
  { id: 'pln', names: [[1000, 'Northern Plains bands'], [1, 'Mounted Plains nations (north)']], type: 'bands', culture: 'plains', color: '#b7b7a0', cap: 'yellowstone' },
  { id: 'pls', names: [[1000, 'Southern Plains bands'], [1, 'Mounted Plains nations (south)']], type: 'bands', culture: 'plains', color: '#bdb99c', cap: 'panhandle' },
  { id: 'che', names: [[1000, 'Ancestral Cherokee']], type: 'chiefdom', culture: 'cherokee', color: '#b8a184', cap: 'cherokee' },
  { id: 'pow', names: [[1000, 'Tidewater Algonquians']], type: 'chiefdom', culture: 'algonquian', color: '#a5aa86', cap: 'tidewater' },
  { id: 'sec', names: [[1000, 'Secotan']], type: 'chiefdom', culture: 'algonquian', color: '#a1a98a', cap: 'albemarle' },
  { id: 'pie', names: [[1000, 'Piedmont Siouans']], type: 'chiefdom', culture: 'siouan', color: '#bca98a', cap: 'piedmontnc' },
  { id: 'cof', names: [[1000, 'Wateree valley towns'], [1250, 'Cofitachequi']], type: 'paramount', culture: 'mississippian', color: '#c4a77d', cap: 'cofitachequi' },
  { id: 'coo', names: [[1000, 'Etowah'], [1350, 'Coosa']], type: 'paramount', culture: 'mississippian', color: '#c09c70', cap: 'coosa' },
  { id: 'mou', names: [[1000, 'Black Warrior villages'], [1150, 'Moundville']], type: 'paramount', culture: 'mississippian', color: '#c6a678', cap: 'moundville' },
  { id: 'apa', names: [[1000, 'Fort Walton'], [1400, 'Apalachee']], type: 'chiefdom', culture: 'mississippian', color: '#c2a984', cap: 'apalachee' },
  { id: 'tim', names: [[1000, 'Timucua']], type: 'chiefdom', culture: 'timucua', color: '#bba985', cap: 'timucuan' },
  { id: 'cal', names: [[1000, 'Calusa']], type: 'paramount', culture: 'calusa', color: '#b4a07c', cap: 'calusa' },
  { id: 'nat', names: [[1000, 'Plaquemine chiefdoms'], [1400, 'Natchez']], type: 'paramount', culture: 'mississippian', color: '#c3a275', cap: 'natchez' },
  { id: 'cad', names: [[1000, 'Caddo']], type: 'paramount', culture: 'caddo', color: '#bea177', cap: 'caddo' },
  { id: 'pue', names: [[1000, 'Chaco'], [1150, 'Ancestral Pueblos'], [1325, 'Pueblos']], type: 'chiefdom', culture: 'puebloan', color: '#d1b483', cap: 'chaco' },
  { id: 'mog', names: [[1000, 'Mogollon'], [1250, 'Paquimé'], [1450, 'Sierra peoples']], type: 'chiefdom', culture: 'mogollon', color: '#cbae84', cap: 'paquime' },
  { id: 'hoh', names: [[1000, 'Hohokam'], [1450, 'O’odham villages']], type: 'chiefdom', culture: 'hohokam', color: '#cfae7e', cap: 'hohokam' },
  { id: 'hua', names: [[1000, 'Huastec']], type: 'chiefdom', culture: 'huastec', color: '#bea27a', cap: 'huasteca' },
  { id: 'tar', names: [[1000, 'Michoacán peoples'], [1350, 'P’urhépecha']], type: 'chiefdom', culture: 'purepecha', color: '#c19c6d', cap: 'michoacan' },
  { id: 'tol', names: [[1000, 'Toltec (Tollan)'], [1180, 'Valley city-states'], [1325, 'Mexica & the valley cities'], [1428, 'Triple Alliance']], type: 'empire', culture: 'nahua', color: '#b98c5c', cap: 'mexicovalley' },
  { id: 'tot', names: [[1000, 'Totonac']], type: 'chiefdom', culture: 'totonac', color: '#c2a17a', cap: 'veracruz' },
  { id: 'mix', names: [[1000, 'Mixtec & Zapotec kingdoms']], type: 'chiefdom', culture: 'mixtec', color: '#c09d76', cap: 'oaxaca' },
  { id: 'may', names: [[1000, 'Chichén Itzá'], [1220, 'League of Mayapán'], [1450, 'Maya provinces']], type: 'paramount', culture: 'maya', color: '#b9966c', cap: 'chichen' },
  { id: 'kic', names: [[1000, 'Highland Maya'], [1250, 'K’iche’']], type: 'chiefdom', culture: 'maya', color: '#b49471', cap: 'guatemala' },
  { id: 'cam', names: [[1000, 'Isthmian chiefdoms']], type: 'chiefdom', culture: 'chibchan', color: '#bfa77f', cap: 'nicaragua' },
  { id: 'tcu', names: [[1000, 'Taíno of Cuba']], type: 'chiefdom', culture: 'taino', color: '#b6a27c', cap: 'cubaeast' },
  { id: 'tja', names: [[1000, 'Taíno of Xaymaca']], type: 'chiefdom', culture: 'taino', color: '#b19e7b', cap: 'jamaica' },
  { id: 'thi', names: [[1000, 'Taíno of Ayiti']], type: 'paramount', culture: 'taino', color: '#ae9a74', cap: 'maguana' },
  { id: 'tpr', names: [[1000, 'Taíno of Borikén']], type: 'chiefdom', culture: 'taino', color: '#b8a47e', cap: 'boriken' },
  { id: 'luc', names: [[1000, 'Lucayans']], type: 'bands', culture: 'taino', color: '#bcac88', cap: 'lucayannorth' },
  { id: 'kal', names: [[1000, 'Island Arawaks'], [1300, 'Kalinago']], type: 'chiefdom', culture: 'kalinago', color: '#aa9775', cap: 'guadeloupe' },
  { id: 'cho', names: [[1000, 'Cholula']], type: 'chiefdom', culture: 'nahua', color: '#c2986a', cap: 'puebla' },
  { id: 'wmx', names: [[1000, 'West Mexican chiefdoms']], type: 'chiefdom', culture: 'purepecha', color: '#c8a57a', cap: 'jalisco' },
  { id: 'zoq', names: [[1000, 'Chontal & Zoque towns']], type: 'chiefdom', culture: 'maya', color: '#b8996f', cap: 'tabasco' },
  { id: 'ist', names: [[1000, 'Isthmian gold chiefdoms']], type: 'chiefdom', culture: 'chibchan', color: '#c4ad88', cap: 'panama' },
  { id: 'ccc', names: [[1000, 'Caribbean coast chiefdoms']], type: 'chiefdom', culture: 'carib', color: '#b7a582', cap: 'caracas' },
];
// Every native polity, its dates and its numbers are real-history baselines or proposals (canon packet §12.5), NOT canon.
for (const p of POLITIES) if (p.id !== 'vin' && p.id !== 'grl') p.canon = false;

// Canonical colonies and their sites (brief §6.7, canon §4). AI fallback founding dates for
// Norðrsetr and Vatnabygð are PROPOSALS (canon §12.2).
export const CANON_COLONIES = [
  { key: 'nordrsetr', name: 'Norðrsetr', year: 1370, sites: ['okak', 'nain', 'torngat', 'georgeriver', 'ungava', 'metaincognita'], color: '#c9cdc4', partner: 'inuit', canon: false },
  { key: 'vatnabygd', name: 'Vatnabygð', year: 1400, sites: ['vatnabygd', 'door', 'winnebago'], color: '#c38f7f', partner: 'oneota', canon: false },
  { key: 'straumsholmr', name: 'Straumshólmr', year: 1415, sites: ['straumsholmr'], color: '#ce9d8c', partner: 'haudenosaunee', canon: true },
  { key: 'sunnureyjar', name: 'Sunnureyjar', year: 1435, sites: ['virgins', 'leewards', 'turks', 'lucayansouth'], color: '#c7957a', partner: 'taino', canon: true },
];

// Norse lineage names for the chiefly houses (generic Old Norse personal names).
export const HOUSE_NAMES = ['Leifsætt', 'Þorfinnungar', 'Bjarnungar', 'Snorrungar', 'Gudríðarætt', 'Hrafnungar', 'Ketilsætt', 'Ásgeirsætt', 'Hallveigarætt', 'Eyvindungar'];
export const MALE_NAMES = ['Þorfinnr', 'Leifr', 'Snorri', 'Bjarni', 'Ketill', 'Hrafn', 'Ásgeirr', 'Eyvindr', 'Þorvaldr', 'Ormr', 'Kolbeinn', 'Grímr', 'Hallr', 'Steinn', 'Úlfr', 'Ari', 'Sæmundr', 'Gizurr', 'Önundr', 'Þórðr'];
export const FEMALE_NAMES = ['Guðríðr', 'Freydís', 'Hallveig', 'Þórunn', 'Ásdís', 'Ingibjörg', 'Steinunn', 'Ragnhildr', 'Gunnhildr', 'Vigdís'];
export const SWORD_NAMES = ['Leggbítr', 'Fótbítr', 'Gramr', 'Hvítingr', 'Skrýmir', 'Brynjubítr', 'Ættartangi', 'Sæfari', 'Járnglóð', 'Fjarðarljómi'];

export const ESTATES = {
  chiefs: { name: 'The chiefly houses', short: 'Chiefs' },
  keepers: { name: 'Saga-keepers & law-speakers', short: 'Keepers' },
  smiths: { name: 'Smiths & ore-walkers', short: 'Smiths' },
  farmers: { name: 'Free farmers & fishers', short: 'Farmers' },
};

export const SHIP_TRADITIONS = {
  ocean: 'Ocean hull (knarr)', coastal: 'Coastal hull', river: 'River craft', canoe: 'Bark canoe',
  kayak: 'Kayak & umiak', dugout: 'Seagoing dugout', raiding: 'Hybrid raiding canoe', bullboat: 'Bullboat',
};

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
