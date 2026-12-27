import * as THREE from 'three';
import { BALL, GOAL, MATCH_PITCH } from '../core/constants';
import type { FormationSlot, TacticalProfile, TeamSide } from '../data/formations';
import type { SoccerBall } from './ball';
import {
  assembleR15Rig,
  computeGroundShiftY,
  getHairMaterial,
  getRichJerseyMaterial,
  getSkinMaterial,
  sampleLocomotionPose,
  sampleReceivePose,
  SHARED_PLAYER_GEO as SCULPTED_PLAYER_GEO,
  type FaceExpression,
} from './playerModel';
import { getClubKitUrl } from './realKitLoader';

export const SHARED_PLAYER_GEO = SCULPTED_PLAYER_GEO;
const SHARED_GEO = SHARED_PLAYER_GEO;

const EXPRESSIONS: FaceExpression[] = ['determined', 'smile', 'focused', 'smirk'];
export function pickExpression(seed: string): FaceExpression {
  return EXPRESSIONS[hashString(seed) % EXPRESSIONS.length];
}

export type PlayerOrigin = 'east_asian' | 'nordic_central' | 'latin' | 'mena' | 'african';
type HairStyle = 'short' | 'buzz' | 'spiky' | 'swept' | 'sidepart' | 'afro' | 'bun';

const ORIGIN_PALETTES: Record<
  PlayerOrigin,
  {
    skins: number[];
    hairs: number[];
    rareHairs?: number[];
    styles: HairStyle[];
    beardChance: number;
  }
> = {
  east_asian: {
    skins: [0xf2d4bc, 0xebd0b6, 0xe4c2a2, 0xd9b38c],
    hairs: [0x121317, 0x15161b, 0x19181d, 0x241d19, 0x2c221c],
    rareHairs: [0x4c3523, 0x7b5b3b],
    styles: ['short', 'swept', 'sidepart', 'spiky', 'short', 'swept'],
    beardChance: 0.06,
  },
  nordic_central: {
    skins: [0xf7d8c4, 0xf2ccb2, 0xebbfa0, 0xe2b18d],
    hairs: [0xd6b872, 0xc39c57, 0x9e7744, 0x765336, 0x4b3220, 0x2e2118, 0x8f4324],
    styles: ['short', 'swept', 'sidepart', 'spiky', 'buzz'],
    beardChance: 0.32,
  },
  latin: {
    skins: [0xe8be9e, 0xdda880, 0xd0966a, 0xc08256, 0xac6f47],
    hairs: [0x151519, 0x1e1916, 0x2c2017, 0x432e1e, 0x5c3e26],
    rareHairs: [0xcdb37a],
    styles: ['short', 'swept', 'sidepart', 'spiky', 'buzz', 'bun'],
    beardChance: 0.38,
  },
  mena: {
    skins: [0xe3b896, 0xd7a379, 0xc99065, 0xb67b51],
    hairs: [0x111216, 0x181515, 0x241c17, 0x332419],
    styles: ['short', 'buzz', 'swept', 'spiky'],
    beardChance: 0.58,
  },
  african: {
    skins: [0x9a6643, 0x835234, 0x6b4128, 0x56321e, 0x442616],
    hairs: [0x0f1014, 0x151519, 0x1d1917],
    rareHairs: [0xbfa15c],
    styles: ['buzz', 'afro', 'short', 'buzz', 'afro'],
    beardChance: 0.32,
  },
};

const BOOT_COLORS = [0x171b20, 0xff5a1f, 0xc4ff2c, 0x2d8cff, 0xffd147, 0xf4f7f2, 0xe0314b];

const MAT_COLLAR_TRIM = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.65 });
const MAT_BOOT_SOLE = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.85 });
const MAT_CAPTAIN_BAND = new THREE.MeshStandardMaterial({ color: 0xffcf33, roughness: 0.42 });
const MAT_SHADOW = new THREE.MeshBasicMaterial({
  color: 0x0b1f0d,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
const MAT_STUN = new THREE.MeshBasicMaterial({ color: 0xffe042 });

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function getCachedStdMat(key: string, color: number, roughness: number): THREE.MeshStandardMaterial {
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness });
    matCache.set(key, m);
  }
  return m;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function normalizeName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EAST_ASIAN_STRONG = new Set([
  'kim', 'jung', 'jeong', 'kang', 'yoon', 'yun', 'jang', 'kwon', 'hwang', 'ahn', 'song', 'jeon',
  'hong', 'yoo', 'moon', 'baek', 'heo', 'nam', 'kwak', 'sung', 'ryu', 'eom', 'cheon', 'hyun',
  'byeon', 'byun', 'yeom', 'seol', 'seok', 'hyeon', 'kyeong', 'kyung', 'seung', 'hyung', 'myeong',
  'geun', 'hwan', 'gyu', 'hoon', 'joon', 'sung', 'tae', 'dong', 'woong', 'beom', 'suk', 'hyuk',
  'kubo', 'mitoma', 'endo', 'tomiyasu', 'minamino', 'kamada', 'doan', 'furuhashi', 'maeda',
  'hatate', 'nakamura', 'takahashi', 'watanabe', 'tanaka', 'sato', 'suzuki', 'yoshida', 'asano',
  'ogawa', 'morita', 'sugawara', 'ueda', 'machida', 'itou', 'ito', 'kengo',
  'shimizu', 'honda', 'kagawa', 'zhang', 'wang', 'zhao', 'huang', 'zhou', 'xie', 'zheng', 'liang',
  'deng', 'feng', 'jiang', 'chen', 'liu', 'yang', 'zhu', 'guo', 'erjiniao', 'lei',
]);

const EAST_ASIAN_SOFT = new Set([
  'lee', 'park', 'choi', 'cho', 'jo', 'lim', 'han', 'oh', 'seo', 'shin', 'ko', 'go', 'son', 'bae',
  'sim', 'no', 'noh', 'ha', 'cha', 'ju', 'woo', 'min', 'na', 'jin', 'ji', 'won', 'bang', 'gong',
  'ham', 'do', 'ma', 'wu', 'li', 'xu', 'sun', 'hu', 'lin', 'wei', 'sai', 'yan', 'yu', 'gao',
]);

const AFRICAN_TOKENS = new Set([
  'koulibaly', 'mane', 'osimhen', 'ndiaye', 'sarr', 'guirassy', 'camara', 'kamara', 'sangare',
  'fofana', 'traore', 'diallo', 'diaby', 'konate', 'upamecano', 'dembele', 'tchouameni',
  'camavinga', 'mbappe', 'kante', 'onana', 'mendy', 'zambo', 'anguissa', 'iwobi', 'ndidi',
  'lookman', 'chukwueze', 'kudus', 'partey', 'ayew', 'acheampong', 'ngadeu', 'amadou', 'malele',
  'akolo', 'dimata', 'kayode', 'kroupi', 'diakite', 'gueye', 'cisse', 'keita', 'toure', 'kessie',
  'aurier', 'ndicka', 'bisseck', 'dumfries', 'frimpong', 'saka', 'bellingham', 'sterling',
  'rashford', 'toney', 'eze', 'olise', 'wan-bissaka', 'tomori', 'guehi', 'adeyemi', 'moukoko',
  'tapsoba', 'kossounou', 'singo', 'lukaku', 'doku', 'openda', 'bakayoko', 'diop', 'kone',
  'bamba', 'zaha', 'drogba', 'etoo', 'mbeumo', 'wissa', 'rudiger', 'tah', 'simakan', 'muani',
  'thuram', 'nkunku', 'mateta', 'lacazette', 'semedo', 'alaba', 'mavididi', 'iling-junior',
  'ekitike', 'barcola', 'zaire-emery', 'doue', 'madueke', 'mainoo', 'chalobah', 'badiashile',
  'disasi', 'gusto', 'militao', 'diouf', 'mbaye', 'ndoye', 'sissoko', 'doucoure', 'lemina',
  'bissouma', 'malacia', 'gravenberch', 'gakpo', 'aboubakar', 'awoniyi', 'boniface', 'aubameyang',
  'boey', 'mukiele', 'lacroix', 'kalulu', 'solanke', 'sancho', 'hudson-odoi', 'nwaneri', 'elanga',
  'mbemba', 'bailly', 'boly', 'youssouf', 'abdoulaye', 'mamadou', 'boubacar', 'sekou', 'moussa',
  'cheikhou', 'idrissa', 'ousmane', 'chadrac', 'cephas', 'embolo', 'zakaria', 'akanji', 'mvogo',
  'leao', 'tavares', 'sane', 'nunez', 'kolo',
]);

const MENA_TOKENS = new Set([
  'yazan', 'hakimi', 'salah', 'mahrez', 'marmoush', 'ziyech', 'mazraoui', 'amrabat', 'bennacer',
  'en-nesyri', 'saiss', 'bounou', 'aguerd', 'guendouzi', 'boufal', 'gundogan', 'ozil',
  'calhanoglu', 'guler', 'yildiz', 'kokcu', 'yilmaz', 'kaya', 'demir', 'sahin', 'celik', 'ayhan',
  'soyuncu', 'demiral', 'kadioglu', 'tosun', 'yazici', 'kahveci', 'akgun', 'elmali', 'bayindir',
  'cakir', 'gunok', 'morsy', 'taremi', 'azmoun', 'ghoddos', 'dawsari', 'kanno', 'tambakti',
  'bulayhi', 'brikan', 'ghareeb', 'hassan', 'ahmed', 'mohamed', 'mohammed', 'mustafa', 'omar',
  'youssef', 'yusuf', 'karim', 'mehdi', 'riyad', 'achraf', 'sofyan', 'ismael', 'nabil', 'hamza',
  'ramy', 'walid', 'bilal', 'munir', 'khalid', 'fahad', 'nawaf', 'turki', 'nasser', 'saud',
  'abdul', 'abdullah', 'rahman', 'mansour', 'faisal', 'sultan', 'majed', 'kerem', 'arda', 'hakan',
  'orkun', 'merih', 'caglar', 'ugurcan', 'ferdi', 'baris', 'kenan', 'semih', 'ismail', 'yunus',
  'ait-nouri', 'adli', 'merghem', 'benzema', 'khedira',
]);

const LATIN_TOKENS = new Set([
  'silva', 'santos', 'oliveira', 'souza', 'costa', 'pereira', 'ferreira', 'alves', 'rodrigues',
  'lima', 'gomes', 'ribeiro', 'martins', 'carvalho', 'almeida', 'lopes', 'soares', 'fernandes',
  'vieira', 'barbosa', 'rocha', 'dias', 'nascimento', 'andrade', 'moreira', 'nunes', 'marques',
  'machado', 'mendes', 'freitas', 'cardoso', 'ramos', 'teixeira', 'moura', 'garcia', 'rodriguez',
  'martinez', 'hernandez', 'lopez', 'gonzalez', 'perez', 'sanchez', 'ramirez', 'torres', 'flores',
  'rivera', 'gomez', 'diaz', 'reyes', 'morales', 'ortiz', 'gutierrez', 'chavez', 'ruiz', 'alvarez',
  'castillo', 'romero', 'jimenez', 'mendoza', 'vargas', 'navarro', 'dominguez', 'serrano', 'molina',
  'suarez', 'blanco', 'castro', 'delgado', 'cruz', 'fernandez', 'herrera', 'vega', 'aguirre',
  'medina', 'benitez', 'acosta', 'rossi', 'russo', 'ferrari', 'esposito', 'bianchi', 'romano',
  'colombo', 'ricci', 'marino', 'greco', 'bruno', 'gallo', 'conti', 'mancini', 'lombardi',
  'moretti', 'barbieri', 'fontana', 'santoro', 'mariani', 'rinaldi', 'caruso', 'ferrara', 'galli',
  'leone', 'longo', 'gentile', 'martinelli', 'vitale', 'lombardo', 'serra', 'coppola', 'marchetti',
  'parisi', 'conte', 'ferri', 'fabbri', 'bianco', 'marini', 'grasso', 'valentini', 'messina',
  'gatti', 'pellegrini', 'palumbo', 'soria', 'matheus', 'gabriel', 'rafael', 'thiago', 'igor',
  'lucas', 'felipe', 'caio', 'guilherme', 'joao', 'pedro', 'miguel', 'diego', 'carlos', 'javier',
  'sergio', 'alejandro', 'alvaro', 'pablo', 'jorge', 'marcos', 'lorenzo', 'matteo', 'marco',
  'alessandro', 'federico', 'nicolo', 'gianluigi', 'simone', 'giacomo', 'francesco', 'antonio',
  'cristiano', 'diogo', 'bernardo', 'ruben', 'goncalo', 'inacio', 'vitinha', 'pedri', 'gavi',
  'rodri', 'olmo', 'morata', 'cucurella', 'carvajal', 'grimaldo', 'unai', 'laporte', 'galego',
  'romulo', 'airton', 'moises', 'fabio', 'abreu', 'vicente', 'larrazabal', 'lautaro', 'julian',
  'enzo', 'paredes', 'otamendi', 'messi', 'neymar', 'raphinha', 'richarlison', 'paqueta',
  'alisson', 'ederson', 'casemiro', 'marquinhos', 'danilo', 'bremer', 'savinho', 'endrick',
  'estevao', 'valverde', 'araujo', 'gimenez', 'bentancur', 'raya', 'william', 'emiliano',
  'lozano', 'ochoa', 'vinicius', 'rodrygo', 'nico', 'xavier', 'pau', 'jordi', 'ferran', 'lamine',
  'yamal',
]);

const NORDIC_CENTRAL_TOKENS = new Set([
  'haaland', 'odegaard', 'sorloth', 'ryerson', 'berge', 'hauge', 'strand', 'larsen', 'hansen',
  'nielsen', 'jensen', 'eriksen', 'hojlund', 'schmeichel', 'christensen', 'kjaer', 'damsgaard',
  'maehle', 'skov', 'isaksen', 'kulusevski', 'gyokeres', 'forsberg', 'olsen', 'larsson',
  'svensson', 'berg', 'karlsson', 'nilsson', 'andersson', 'johansson', 'persson', 'eriksson',
  'magnusson', 'muller', 'schmidt', 'schneider', 'fischer', 'weber', 'meyer', 'wagner', 'becker',
  'schulz', 'hoffmann', 'schafer', 'koch', 'bauer', 'richter', 'klein', 'wolf', 'schroder',
  'neumann', 'schwarz', 'zimmermann', 'braun', 'kruger', 'hofmann', 'hartmann', 'lange', 'schmitt',
  'werner', 'schmitz', 'krause', 'meier', 'lehmann', 'kimmich', 'goretzka', 'musiala', 'wirtz',
  'havertz', 'neuer', 'kroos', 'reus', 'brandt', 'schlotterbeck', 'raum', 'mittelstadt',
  'fullkrug', 'ducksch', 'klarer', 'kane', 'foden', 'rice', 'grealish', 'maddison', 'bowen',
  'pickford', 'ramsdale', 'pope', 'henderson', 'stones', 'maguire', 'walker', 'trippier', 'shaw',
  'chilwell', 'gallagher', 'mount', 'ward-prowse', 'scott', 'mcginn', 'robertson', 'tierney',
  'mctominay', 'mcgregor', 'mcloughlin', 'dickie', 'atkinson', 'twine', 'cantwell', 'wright',
  'murray', 'ferry', 'randall', 'sheehan', 'jong', 'ligt', 'dijk', 'koopmeiners', 'reijnders',
  'simons', 'blind', 'bakker', 'berghuis', 'vrij', 'weghorst', 'schouten', 'veerman', 'timber',
  'jorgensen', 'lewandowski', 'szczesny', 'zielinski', 'kiwior', 'bednarek', 'zalewski', 'modric',
  'kovacic', 'brozovic', 'perisic', 'gvardiol', 'stanisic', 'majer', 'kramaric', 'livakovic',
  'babec', 'vlahovic', 'milinkovic', 'mitrovic', 'tadic', 'pavlovic', 'oblak', 'sesko', 'stanciu',
  'dragusin', 'szoboszlai', 'kerkez', 'orban', 'soucek', 'coufal', 'schick', 'hlozek', 'dovbyk',
  'mudryk', 'zinchenko', 'trubin', 'zabarnyi', 'skriniar', 'hancko', 'lobotka', 'dubravka',
  'sabitzer', 'laimer', 'baumgartner', 'arnautovic', 'xhaka', 'sommer', 'kobel', 'schar',
  'freuler', 'palmer', 'colwill', 'declan', 'john', 'sean', 'rob', 'josh', 'marvin', 'todd',
  'christoph', 'danny', 'hrovje', 'nicolae', 'adrien', 'truffert',
]);

function pickLeagueFallbackOrigin(league: string | undefined, r: number): PlayerOrigin {
  switch (league) {
    case 'K League 1':
    case 'CSL':
      if (r < 0.72) return 'east_asian';
      if (r < 0.88) return 'latin';
      if (r < 0.95) return 'african';
      return 'nordic_central';
    case 'ROSHN Saudi League':
      if (r < 0.62) return 'mena';
      if (r < 0.80) return 'latin';
      if (r < 0.92) return 'african';
      return 'nordic_central';
    case 'Trendyol Süper Lig':
      if (r < 0.55) return 'mena';
      if (r < 0.75) return 'latin';
      if (r < 0.88) return 'african';
      return 'nordic_central';
    case 'LALIGA EA SPORTS':
    case 'Liga Portugal':
    case 'Serie A Enilive':
      if (r < 0.55) return 'latin';
      if (r < 0.75) return 'nordic_central';
      if (r < 0.90) return 'african';
      return 'mena';
    case 'Bundesliga':
    case 'Eredivisie':
    case 'Scottish Premiership':
    case 'EFL Championship':
      if (r < 0.60) return 'nordic_central';
      if (r < 0.78) return 'african';
      if (r < 0.90) return 'latin';
      return 'mena';
    case 'MLS':
      if (r < 0.38) return 'latin';
      if (r < 0.72) return 'nordic_central';
      if (r < 0.94) return 'african';
      if (r < 0.98) return 'east_asian';
      return 'mena';
    case 'Premier League':
    case "Ligue 1 McDonald's":
    default:
      if (r < 0.36) return 'nordic_central';
      if (r < 0.64) return 'african';
      if (r < 0.88) return 'latin';
      if (r < 0.98) return 'mena';
      return 'east_asian';
  }
}

export function classifyPlayerOrigin(rawName: string, league?: string, seedRoll = 0.5): PlayerOrigin {
  const norm = normalizeName(rawName);
  const tokens = norm.split(' ').filter(Boolean);
  const isEastAsianLeague = league === 'K League 1' || league === 'CSL';

  // Detect Hangul characters directly (e.g., user-typed Korean striker name!)
  if (/[\uac00-\ud7af]/.test(rawName)) return 'east_asian';

  if (/\b(al|el|ben|ait|abu|bin)\s+[a-z]{3,}/.test(norm) || norm.startsWith('al-') || norm.startsWith('el-')) {
    return 'mena';
  }

  let eastSoftHits = 0;
  for (const t of tokens) {
    if (AFRICAN_TOKENS.has(t)) return 'african';
    if (MENA_TOKENS.has(t)) return 'mena';
    if (EAST_ASIAN_STRONG.has(t)) return 'east_asian';
    if (EAST_ASIAN_SOFT.has(t)) eastSoftHits++;
  }

  // Korean 3-syllable romanized pattern (e.g., "Kim Moon Hwan", "Lee Chang Geun", "Song Min Kyu")
  if (eastSoftHits >= 2 || (eastSoftHits >= 1 && (isEastAsianLeague || (tokens.length === 3 && tokens[1].length <= 6 && tokens[2].length <= 6)))) {
    return 'east_asian';
  }

  for (const t of tokens) {
    if (LATIN_TOKENS.has(t)) return 'latin';
    if (NORDIC_CENTRAL_TOKENS.has(t)) return 'nordic_central';
  }

  // Linguistic suffix hints when surname isn't in token lists
  for (const t of tokens) {
    if (t.length >= 6 && /(sen|sson|gaard|berg|mann|stein|hoff|wald|ovic|evic|ski|cki|czyk|enko|chuk|escu)$/.test(t)) {
      return 'nordic_central';
    }
    if (t.length >= 5 && /(ez|inho|ao|es|oz|ini|etti|ucci|elli|azzo|one|gio|eiro|eira)$/.test(t)) {
      return 'latin';
    }
  }

  return pickLeagueFallbackOrigin(league, seedRoll);
}

export interface PlayerAppearance {
  origin: PlayerOrigin;
  heightScale: number;
  widthScale: number;
  skinColor: number;
  hairColor: number;
  hairStyle: HairStyle;
  bootColor: number;
  hasBeard: boolean;
}

export function generateAppearance(
  seed: string,
  role: FormationSlot['role'],
  league?: string
): PlayerAppearance {
  const h = hashString(seed);
  const r0 = (h % 1000) / 1000;
  const r1 = ((h >> 4) % 1000) / 1000;
  const r2 = ((h >> 8) % 1000) / 1000;
  const r3 = ((h >> 12) % 1000) / 1000;
  const r4 = ((h >> 16) % 1000) / 1000;
  const r5 = ((h >> 20) % 1000) / 1000;
  const r6 = ((h >> 3) % 1000) / 1000;

  const origin = classifyPlayerOrigin(seed, league, r6);
  const palette = ORIGIN_PALETTES[origin];

  // Position-aware realistic height & build variety!
  let hBase = 0.96;
  let wBase = 0.97;
  if (role === 'GK') {
    hBase = 1.04;
    wBase = 1.03;
  } else if (role === 'DF') {
    hBase = 0.98;
    wBase = 1.01;
  } else if (role === 'MF') {
    hBase = 0.94;
    wBase = 0.96;
  } else {
    hBase = 0.95;
    wBase = 0.97;
  }

  const useRareHair = palette.rareHairs && palette.rareHairs.length > 0 && r5 > 0.94;
  const hairPool = useRareHair ? palette.rareHairs! : palette.hairs;
  const beardChance = role === 'GK' || role === 'DF' ? palette.beardChance * 1.15 : palette.beardChance;

  return {
    origin,
    heightScale: hBase + r0 * 0.1, // GK up to 1.14, MF/FW 0.94..1.05 (~168cm .. ~196cm!)
    widthScale: wBase + r1 * 0.08,
    skinColor: palette.skins[Math.floor(r2 * palette.skins.length) % palette.skins.length],
    hairColor: hairPool[Math.floor(r3 * hairPool.length) % hairPool.length],
    hairStyle: palette.styles[Math.floor(r4 * palette.styles.length) % palette.styles.length],
    bootColor: BOOT_COLORS[(h >> 5) % BOOT_COLORS.length],
    hasBeard: r5 < beardChance,
  };
}

const backPrintMatCache = new Map<string, THREE.MeshStandardMaterial>();
export function createBackPrintMaterial(
  jerseyHex: number,
  playerName: string,
  shirtNumber: number
): THREE.MeshStandardMaterial {
  const surname = (playerName.trim().split(/\s+/).pop() || playerName || 'PLAYER')
    .toUpperCase()
    .slice(0, 11);
  const key = `bp_${jerseyHex}_${shirtNumber}_${surname}`;
  const existing = backPrintMatCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Compute perceived brightness of jersey so print always has crisp contrast
  const r = (jerseyHex >> 16) & 255;
  const g = (jerseyHex >> 8) & 255;
  const b = jerseyHex & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = lum > 0.66 ? '#171a1f' : '#f4f6f2';
  const outline = lum > 0.66 ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp readable surname across upper shoulders (TV broadcast clarity!)
  ctx.font = '700 40px "Oswald", "Noto Sans KR", sans-serif';
  ctx.lineWidth = 5;
  ctx.strokeStyle = outline;
  ctx.strokeText(surname, 128, 52, 236);
  ctx.fillStyle = ink;
  ctx.fillText(surname, 128, 52, 236);

  // Bold athletic squad number
  ctx.font = '700 138px "Oswald", sans-serif';
  ctx.lineWidth = 7;
  ctx.strokeStyle = outline;
  ctx.strokeText(String(shirtNumber), 128, 158);
  ctx.fillStyle = ink;
  ctx.fillText(String(shirtNumber), 128, 158);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    roughness: 0.82,
    metalness: 0.02,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  backPrintMatCache.set(key, mat);
  return mat;
}

export function getJerseyFabricMaterial(jerseyHex: number): THREE.MeshStandardMaterial {
  return getRichJerseyMaterial(jerseyHex);
}

export interface TeamKitMats {
  jersey: THREE.MeshStandardMaterial;
  shorts: THREE.MeshStandardMaterial;
  sock: THREE.MeshStandardMaterial;
  glove?: THREE.MeshStandardMaterial;
}

export function createTeamKitMats(colors: { jersey: number; shorts: number; sock: number }): TeamKitMats {
  return {
    jersey: getJerseyFabricMaterial(colors.jersey),
    shorts: new THREE.MeshStandardMaterial({ color: colors.shorts, roughness: 0.74 }),
    sock: new THREE.MeshStandardMaterial({ color: colors.sock, roughness: 0.78 }),
  };
}

function makeNameSprite(name: string, ovr: number | undefined, team: TeamSide): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d')!;
  const label = name.length > 14 ? name.split(' ').slice(-1)[0] : name;
  const text = ovr ? `${label} ${ovr}` : label;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 24px "Noto Sans KR", sans-serif';
  const tw = Math.min(234, Math.max(96, ctx.measureText(text).width + 30));
  const x = (canvas.width - tw) / 2;
  const y = 8;
  const h = 38;
  const r = 19;

  ctx.fillStyle = team === 'home' ? 'rgba(14, 34, 62, 0.78)' : 'rgba(56, 16, 20, 0.78)';
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + tw - r, y);
  ctx.quadraticCurveTo(x + tw, y, x + tw, y + r);
  ctx.lineTo(x + tw, y + h - r);
  ctx.quadraticCurveTo(x + tw, y + h, x + tw - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = team === 'home' ? 'rgba(115, 190, 255, 0.65)' : 'rgba(255, 120, 128, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, y + h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.38, 1);
  sprite.position.y = 2.18;
  return sprite;
}

const TEAM_MATS: Record<string, TeamKitMats> = {
  home: {
    jersey: new THREE.MeshStandardMaterial({ color: 0x1e6de6, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0xf4f7f2, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0x1e6de6, roughness: 0.7 }),
  },
  away: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x1e272e, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.7 }),
  },
  home_gk: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xc4ff2c, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x162229, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xc4ff2c, roughness: 0.7 }),
    glove: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45 }),
  },
  away_gk: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xff9f1a, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x162229, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xff9f1a, roughness: 0.7 }),
    glove: new THREE.MeshStandardMaterial({ color: 0xf4f7f2, roughness: 0.45 }),
  },
};

export interface MatchActionEvent {
  kind: 'pass' | 'shot' | 'save' | 'tackle' | 'beat' | 'clear';
  team: TeamSide;
  speed: number;
  toUser?: boolean;
  isThrough?: boolean;
}

export interface MatchAIContext {
  possession: TeamSide | null;
  ballCarrier: MatchAIPlayer | 'user' | null;
  userPos: THREE.Vector3;
  userVel: THREE.Vector3;
  userHasBall: boolean;
  homePlayers: MatchAIPlayer[];
  awayPlayers: MatchAIPlayer[];
  allPlayers: MatchAIPlayer[];
  role: 'press' | 'cover' | 'shape';
  markTarget: { x: number; z: number } | null;
  userCalledPass: boolean;
  lastPasser?: MatchAIPlayer | null;
  elapsedTotal: number;
  teamTactics?: TacticalProfile;
  scoreDiff?: number; // myTeamGoals - oppTeamGoals
  matchMinute?: number; // 0..90+
}

/** Perpendicular distance from point (px, pz) to line segment (ax, az)-(bx, bz) */
function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/**
 * Smart articulated 3D match player for 11v11 full-pitch football:
 * - Dynamic Attacking vs Defending phase positioning + offside-aware forward runs
 * - Boids personal-space separation (eliminates swarming clumps!)
 * - Real close-control dribbling that steers away from oncoming tacklers
 * - Evaluated passing brain (checks open lanes, forward gain, receiver openness, & lead through-balls!)
 * - Smart shooting brain (checks clear lane, picks opposite corner away from opponent GK, curls diagonally!)
 * - Pro bisector + trajectory-predicting Goalkeeper with smart wide distribution
 */
export class MatchAIPlayer {
  readonly slot: FormationSlot;
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  /** Waist pivot at y=0.84 so torso lean & counter-rotation NEVER tilt/drag the grounded legs! */
  readonly upperBody = new THREE.Group();
  readonly leftLeg = new THREE.Group();
  readonly rightLeg = new THREE.Group();
  readonly leftShin = new THREE.Group();
  readonly rightShin = new THREE.Group();
  readonly leftArm = new THREE.Group();
  readonly rightArm = new THREE.Group();
  readonly leftFore = new THREE.Group();
  readonly rightFore = new THREE.Group();
  private readonly stunRing: THREE.Mesh;
  private readonly ownerRing: THREE.Mesh;
  private readonly nameSprite: THREE.Sprite | null = null;
  private readonly appearance: PlayerAppearance;

  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  private strideTime = 0;
  private stunnedTimer = 0;
  private actionCooldown = 0;
  private tackleCooldown = 0;
  private holdTime = 0;
  private diveTimer = 0;
  private diveDir = 0;
  private diveKind: 'low' | 'mid' | 'high' = 'mid';
  private gkRecoverTimer = 0;
  private gkSpreadActive = false;
  private diveTargetX = 0;
  private diveTargetY = 0;
  private gkReactionTimer = 0;
  private gkLastKickTime = -999;
  private decisionTimer = 0;
  private runCommandTimer = 0;
  private kickAnimTimer = 0;
  private kickAnimDur = 0.34;
  private kickUseLeft = false;
  private kickPower = 0.5;
  private receiveAnimTimer = 0;
  private aiDribbleTouchTimer = 0;
  private receiveAnimDur = 0.42;
  private receiveIsAerial = false;
  private prevYaw = 0;
  private breathOffset = 0;
  private readonly armSpreadOffset: number;
  private readonly leanOffset: number;

  constructor(slot: FormationSlot, customKit?: TeamKitMats) {
    this.slot = slot;
    const isGk = slot.role === 'GK';
    const kitKey = isGk ? `${slot.team}_gk` : slot.team;
    const kit = !isGk && customKit ? customKit : TEAM_MATS[kitKey];
    this.appearance = generateAppearance(slot.playerName || slot.id, slot.role, slot.league);
    const idHash = hashString(slot.id);
    this.breathOffset = (idHash % 100) * 0.06;
    this.strideTime = (idHash % 100) * 0.01;
    this.armSpreadOffset = ((idHash % 7) - 3) * 0.018;
    this.leanOffset = (((idHash >> 3) % 7) - 3) * 0.014;

    const skinMat = getSkinMaterial(this.appearance.skinColor);
    const hairMat = getHairMaterial(this.appearance.hairColor);
    const bootMat = getCachedStdMat(`boot_${this.appearance.bootColor}`, this.appearance.bootColor, 0.32);
    const accentHex = this.appearance.bootColor === 0xf4f7f2 ? 0x1e293b : 0xf4f7f2;
    const bootAccentMat = getCachedStdMat(`bootAcc_${accentHex}`, accentHex, 0.4);

    // Apply individual player height & shoulder build!
    this.body.scale.set(this.appearance.widthScale, this.appearance.heightScale, this.appearance.widthScale);
    this.group.add(this.body);

    const shadow = new THREE.Mesh(SHARED_GEO.shadow, MAT_SHADOW);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.018;
    this.group.add(shadow);

    // Subtle ground highlight ring when this AI is currently holding the ball
    this.ownerRing = new THREE.Mesh(
      SHARED_GEO.ownerRing,
      new THREE.MeshBasicMaterial({
        color: slot.team === 'home' ? 0x3d9dff : 0xff4757,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ownerRing.rotation.x = -Math.PI / 2;
    this.ownerRing.position.y = 0.026;
    this.ownerRing.visible = false;
    this.group.add(this.ownerRing);

    assembleR15Rig({
      jerseyMat: kit.jersey,
      shortsMat: kit.shorts,
      sockMat: kit.sock,
      skinMat,
      hairMat,
      bootMat,
      accentMat: bootAccentMat,
      trimMat: MAT_COLLAR_TRIM,
      soleMat: MAT_BOOT_SOLE,
      gloveMat: kit.glove,
      backPrintMat: createBackPrintMaterial(kit.jersey.color.getHex(), slot.playerName || slot.label, slot.number),
      hairStyle: this.appearance.hairStyle,
      expression: pickExpression(slot.playerName || slot.id),
      hairHex: this.appearance.hairColor,
      hasBeard: this.appearance.hasBeard,
      isGk,
      isCaptain: slot.number === 4 && !isGk,
      captainMat: MAT_CAPTAIN_BAND,
      kitUrl: !isGk && slot.clubId ? getClubKitUrl(slot.clubId, slot.kitType ?? 0) : undefined,
      body: this.body,
      upperBody: this.upperBody,
      leftLeg: this.leftLeg,
      rightLeg: this.rightLeg,
      leftShin: this.leftShin,
      rightShin: this.rightShin,
      leftArm: this.leftArm,
      rightArm: this.rightArm,
      leftFore: this.leftFore,
      rightFore: this.rightFore,
    });

    this.stunRing = new THREE.Mesh(SHARED_GEO.stunRing, MAT_STUN);
    this.stunRing.rotation.x = Math.PI / 2;
    this.stunRing.position.y = 2.02 * this.appearance.heightScale;
    this.stunRing.visible = false;
    this.group.add(this.stunRing);

    if (slot.playerName) {
      this.nameSprite = makeNameSprite(slot.playerName, slot.ovr, slot.team);
      this.nameSprite.position.y = 2.18 * this.appearance.heightScale;
      this.nameSprite.visible = false;
      this.group.add(this.nameSprite);
    }

    this.reset();
  }

  triggerKickAnim(power = 0.6): void {
    this.kickAnimDur = 0.46;
    this.kickAnimTimer = this.kickAnimDur;
    this.kickPower = Math.max(0.45, Math.min(1, power));
    this.kickUseLeft = Math.random() < 0.25;
  }

  /** Plays a dedicated first-touch ball receiving animation (foot cushion OR chest trap!). */
  triggerReceiveAnim(isAerial = false): void {
    if (this.kickAnimTimer > 0.08) return;
    this.receiveAnimDur = isAerial ? 0.46 : 0.40;
    this.receiveAnimTimer = this.receiveAnimDur;
    this.receiveIsAerial = isAerial;
  }

  getKickAnimProgress(): number {
    if (this.kickAnimTimer <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - this.kickAnimTimer / this.kickAnimDur));
  }

  /**
   * Compact action code for slow-mo replay playback:
   * 0 = locomotion, 1 = kick R, 2 = kick L, 3 = receive ground, 4 = receive aerial,
   * ±5 = GK dive low (sign = diveDir), ±6 = GK dive mid, ±7 = GK dive high,
   * 8 = GK 1v1 spread block, 9 = stunned stagger
   */
  getReplayActionSnapshot(): { code: number; progress: number } {
    if (this.slot.role === 'GK') {
      if (this.diveTimer > 0) {
        const base = this.diveKind === 'low' ? 5 : this.diveKind === 'high' ? 7 : 6;
        const dir = this.diveDir >= 0 ? 1 : -1;
        return {
          code: dir * base,
          progress: Math.max(0, Math.min(1, 1 - this.diveTimer / 0.56)),
        };
      }
      if (this.gkSpreadActive) {
        return { code: 8, progress: 1 };
      }
    }
    if (this.kickAnimTimer > 0) {
      return {
        code: this.kickUseLeft ? 2 : 1,
        progress: Math.max(0, Math.min(1, 1 - this.kickAnimTimer / this.kickAnimDur)),
      };
    }
    if (this.receiveAnimTimer > 0) {
      return {
        code: this.receiveIsAerial ? 4 : 3,
        progress: Math.max(0, Math.min(1, 1 - this.receiveAnimTimer / this.receiveAnimDur)),
      };
    }
    if (this.stunnedTimer > 0) {
      return { code: 9, progress: Math.max(0, Math.min(1, this.stunnedTimer)) };
    }
    return { code: 0, progress: 0 };
  }

  applyReplayPose(moveDist: number, actCode: number, actProg: number, replayDt = 0.016, sampleInterval = 0.033): void {
    const absCode = Math.abs(actCode);
    // Reset body roll/offset cleanly before applying any action
    this.body.rotation.set(0, 0, 0);

    // 1. GK Diving saves (low / mid / high)
    if (absCode === 5 || absCode === 6 || absCode === 7) {
      const diveDir = actCode >= 0 ? 1 : -1;
      const isRight = diveDir > 0;
      const p = actProg;
      const arc = Math.sin(p * Math.PI);
      if (absCode === 5) {
        this.body.rotation.z = -diveDir * Math.min(1.05, p * 2.2) * (p < 0.85 ? 1 : (1 - p) / 0.15);
        this.body.position.y = 0.08 + arc * 0.08;
        this.upperBody.rotation.set(0.12, 0, 0);
        this.leftArm.rotation.set(-0.22, 0, isRight ? 2.75 : -2.65);
        this.rightArm.rotation.set(-0.22, 0, isRight ? 2.65 : -2.75);
      } else if (absCode === 7) {
        this.body.rotation.z = -diveDir * arc * 0.86;
        this.body.position.y = arc * 0.34;
        this.upperBody.rotation.set(-0.06, 0, 0);
        this.leftArm.rotation.set(-0.24, 0, isRight ? 2.86 : -2.72);
        this.rightArm.rotation.set(-0.24, 0, isRight ? 2.72 : -2.86);
      } else {
        this.body.rotation.z = -diveDir * arc * 0.96;
        this.body.position.y = 0.06 + arc * 0.22;
        this.upperBody.rotation.set(0.06, 0, 0);
        this.leftArm.rotation.set(-0.22, 0, isRight ? 2.8 : -2.7);
        this.rightArm.rotation.set(-0.22, 0, isRight ? 2.7 : -2.8);
      }
      this.leftFore.rotation.set(-0.18, 0, 0);
      this.rightFore.rotation.set(-0.18, 0, 0);
      this.leftLeg.rotation.set(-0.14 * arc, 0, isRight ? -0.06 : -0.12);
      this.rightLeg.rotation.set(0.12 * arc, 0, isRight ? 0.12 : 0.06);
      this.leftShin.rotation.set(0.32 * arc, 0, 0);
      this.rightShin.rotation.set(0.32 * arc, 0, 0);
      return;
    }

    // 2. GK 1v1 Star Spread block
    if (absCode === 8) {
      this.body.position.y = -0.12;
      this.upperBody.rotation.set(0.24, 0, 0);
      this.leftLeg.rotation.set(-0.18, 0, -0.44);
      this.rightLeg.rotation.set(-0.18, 0, 0.44);
      this.leftShin.rotation.set(0.36, 0, 0);
      this.rightShin.rotation.set(0.36, 0, 0);
      this.leftArm.rotation.set(-0.35, 0, -1.25);
      this.rightArm.rotation.set(-0.35, 0, 1.25);
      this.leftFore.rotation.set(-0.35, 0, 0);
      this.rightFore.rotation.set(-0.35, 0, 0);
      return;
    }

    // 3. Kick (Right or Left foot — big wind-up & explosive follow-through!)
    if ((absCode === 1 || absCode === 2) && actProg > 0.01) {
      const useLeft = absCode === 2;
      const sideSign = useLeft ? -1 : 1;
      const p = actProg;
      let legX = 0;
      let shinX = 0.14;
      if (p < 0.32) {
        const k = p / 0.32;
        const e = k * k * (3 - 2 * k);
        legX = e * 1.16;
        shinX = 0.14 + e * 1.48;
      } else if (p < 0.60) {
        const k = (p - 0.32) / 0.28;
        const e = k * k * (3 - 2 * k);
        legX = 1.16 - e * 2.58;
        shinX = 1.62 - e * 1.56;
      } else {
        const k = (p - 0.60) / 0.40;
        const e = k * k * (3 - 2 * k);
        legX = -1.42 * (1 - e);
        shinX = 0.06 + e * 0.10;
      }
      const kickLeg = useLeft ? this.leftLeg : this.rightLeg;
      const kickShin = useLeft ? this.leftShin : this.rightShin;
      const plantLeg = useLeft ? this.rightLeg : this.leftLeg;
      const plantShin = useLeft ? this.rightShin : this.leftShin;
      const kickArm = useLeft ? this.leftArm : this.rightArm;
      const oppArm = useLeft ? this.rightArm : this.leftArm;
      const kickFore = useLeft ? this.leftFore : this.rightFore;
      const oppFore = useLeft ? this.rightFore : this.leftFore;
      const flare = Math.sin(p * Math.PI);

      kickLeg.rotation.set(legX, 0, sideSign * -0.06);
      kickShin.rotation.set(shinX, 0, 0);
      plantLeg.rotation.set(-0.1, 0, -sideSign * 0.08);
      plantShin.rotation.set(0.24, 0, 0);
      oppArm.rotation.set(-0.38 * flare, 0, -sideSign * (0.28 + flare * 0.88));
      oppFore.rotation.set(-0.78, 0, 0);
      kickArm.rotation.set(0.42 * flare, 0, sideSign * (0.20 + flare * 0.32));
      kickFore.rotation.set(-0.66, 0, 0);
      this.upperBody.rotation.set(p < 0.32 ? 0.18 : p < 0.64 ? -0.18 : 0.02, sideSign * (p < 0.38 ? -0.26 : 0.30) * flare, -sideSign * 0.14 * flare);
      this.body.position.y = computeGroundShiftY(this.leftLeg.rotation.x, this.leftShin.rotation.x, this.rightLeg.rotation.x, this.rightShin.rotation.x);
      return;
    }

    // 4. First-touch Receive (ground foot cushion OR aerial chest trap)
    if (absCode === 3 || absCode === 4) {
      const rPose = sampleReceivePose(actProg, absCode === 4);
      this.leftLeg.rotation.set(rPose.leftLegRx, 0, -0.04);
      this.rightLeg.rotation.set(rPose.rightLegRx, 0, 0.04);
      this.leftShin.rotation.set(rPose.leftShinRx, 0, 0);
      this.rightShin.rotation.set(rPose.rightShinRx, 0, 0);
      this.leftArm.rotation.set(rPose.leftArmRx, 0, rPose.leftArmRz);
      this.rightArm.rotation.set(rPose.rightArmRx, 0, rPose.rightArmRz);
      this.leftFore.rotation.set(rPose.leftForeRx, 0, 0);
      this.rightFore.rotation.set(rPose.rightForeRx, 0, 0);
      this.upperBody.rotation.set(rPose.torsoLeanX, 0, 0);
      this.body.position.y = rPose.groundShiftY;
      return;
    }

    // 5. Stunned / fooled by skill move
    if (absCode === 9) {
      this.body.rotation.z = Math.sin(actProg * 16) * 0.14;
      this.upperBody.rotation.set(0.14, 0, Math.sin(actProg * 12) * 0.12);
      this.leftArm.rotation.set(-0.2, 0, -0.58);
      this.rightArm.rotation.set(-0.2, 0, 0.58);
      this.leftFore.rotation.set(-0.5, 0, 0);
      this.rightFore.rotation.set(-0.5, 0, 0);
      this.leftLeg.rotation.set(-0.14, 0, -0.08);
      this.rightLeg.rotation.set(0.16, 0, 0.08);
      this.leftShin.rotation.set(0.28, 0, 0);
      this.rightShin.rotation.set(0.22, 0, 0);
      this.body.position.y = computeGroundShiftY(-0.14, 0.28, 0.16, 0.22);
      return;
    }

    const estSpd = moveDist / Math.max(0.01, sampleInterval);
    if (estSpd > 0.35) {
      const probe = sampleLocomotionPose(this.strideTime, estSpd, false);
      this.strideTime += replayDt * probe.cadenceCyclesPerSec;
      const pose = sampleLocomotionPose(this.strideTime, estSpd, false);
      this.leftLeg.rotation.set(pose.leftLegRx, 0, -0.045);
      this.rightLeg.rotation.set(pose.rightLegRx, 0, 0.045);
      this.leftShin.rotation.set(pose.leftShinRx, 0, 0);
      this.rightShin.rotation.set(pose.rightShinRx, 0, 0);
      this.leftArm.rotation.set(pose.leftArmRx, 0, -0.12);
      this.rightArm.rotation.set(pose.rightArmRx, 0, 0.12);
      this.leftFore.rotation.set(pose.leftForeRx, 0, 0);
      this.rightFore.rotation.set(pose.rightForeRx, 0, 0);
      this.upperBody.rotation.set(pose.torsoLeanX, pose.torsoTwistY, pose.torsoRollZ);
      this.body.position.y = pose.groundShiftY;
      return;
    }
    this.leftLeg.rotation.set(-0.03, 0, -0.04);
    this.rightLeg.rotation.set(0.03, 0, 0.04);
    this.leftShin.rotation.set(0.08, 0, 0);
    this.rightShin.rotation.set(0.08, 0, 0);
    this.leftArm.rotation.set(-0.05, 0, -0.12);
    this.rightArm.rotation.set(-0.05, 0, 0.12);
    this.leftFore.rotation.set(-0.24, 0, 0);
    this.rightFore.rotation.set(-0.24, 0, 0);
    this.upperBody.rotation.set(0.02, 0, 0);
    this.body.position.y = 0;
  }

  get isStunned(): boolean {
    return this.stunnedTimer > 0;
  }

  get hasActionCooldown(): boolean {
    return this.actionCooldown > 0;
  }

  get hasTackleCooldown(): boolean {
    return this.tackleCooldown > 0;
  }

  get canTackle(): boolean {
    return this.stunnedTimer <= 0 && this.tackleCooldown <= 0 && this.actionCooldown <= 0;
  }

  setActionCooldown(duration: number): void {
    this.actionCooldown = Math.max(this.actionCooldown, duration);
  }

  setTackleCooldown(duration: number): void {
    this.tackleCooldown = Math.max(this.tackleCooldown, duration);
  }

  commandMakeRun(duration = 3.2): void {
    this.runCommandTimer = Math.max(this.runCommandTimer, duration);
  }

  get isMakingCommandedRun(): boolean {
    return this.runCommandTimer > 0;
  }

  onDispossessed(awayFromX: number, awayFromZ: number, lockDuration = 1.15): void {
    this.actionCooldown = Math.max(this.actionCooldown, lockDuration);
    this.tackleCooldown = Math.max(this.tackleCooldown, lockDuration + 0.35);
    this.holdTime = 0;
    const dx = this.pos.x - awayFromX;
    const dz = this.pos.z - awayFromZ;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    // Step back crisply so the dispossessed player cannot immediately overlap or re-steal
    this.pos.x += nx * 0.45;
    this.pos.z += nz * 0.45;
    this.vel.x = nx * 4.2;
    this.vel.z = nz * 4.2;
  }

  onWonTackle(decisionPause = 0.22): void {
    this.holdTime = 0;
    this.tackleCooldown = Math.max(this.tackleCooldown, 0.55);
    this.decisionTimer = Math.max(this.decisionTimer, decisionPause);
  }

  reset(): void {
    this.pos.set(this.slot.x, 0, this.slot.z);
    this.vel.set(0, 0, 0);
    this.stunnedTimer = 0;
    this.actionCooldown = 0;
    this.tackleCooldown = 0;
    this.holdTime = 0;
    this.diveTimer = 0;
    this.diveDir = 0;
    this.diveKind = 'mid';
    this.gkRecoverTimer = 0;
    this.gkSpreadActive = false;
    this.gkReactionTimer = 0;
    this.decisionTimer = Math.random() * 0.15;
    this.stunRing.visible = false;
    this.ownerRing.visible = false;
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.upperBody.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftShin.rotation.set(0, 0, 0);
    this.rightShin.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, -0.12);
    this.rightArm.rotation.set(0, 0, 0.12);
    this.leftFore.rotation.set(-0.22, 0, 0);
    this.rightFore.rotation.set(-0.22, 0, 0);
    this.kickAnimTimer = 0;
    this.receiveAnimTimer = 0;
    this.aiDribbleTouchTimer = 0;
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.slot.team === 'home' ? Math.PI : 0;
    this.prevYaw = this.group.rotation.y;
  }

  stun(duration = 1.1): void {
    this.stunnedTimer = Math.max(this.stunnedTimer, duration);
    this.actionCooldown = Math.max(this.actionCooldown, duration + 0.25);
    this.tackleCooldown = Math.max(this.tackleCooldown, duration + 0.35);
    this.holdTime = 0;
  }

  update(dt: number, elapsed: number, ball: SoccerBall, ctx: MatchAIContext): MatchActionEvent | null {
    if (this.actionCooldown > 0) this.actionCooldown = Math.max(0, this.actionCooldown - dt);
    if (this.tackleCooldown > 0) this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    if (this.runCommandTimer > 0) this.runCommandTimer = Math.max(0, this.runCommandTimer - dt);
    if (this.decisionTimer > 0) this.decisionTimer = Math.max(0, this.decisionTimer - dt);

    const isCarrier = ctx.ballCarrier === this;
    this.ownerRing.visible = isCarrier && this.stunnedTimer <= 0;
    if (this.nameSprite) {
      const distToUser = Math.hypot(this.pos.x - ctx.userPos.x, this.pos.z - ctx.userPos.z);
      this.nameSprite.visible = distToUser > 2.8 && (isCarrier || distToUser < 18);
    }

    if (this.stunnedTimer > 0) {
      this.stunnedTimer = Math.max(0, this.stunnedTimer - dt);
      this.stunRing.visible = true;
      this.stunRing.rotation.z = elapsed * 6;
      this.body.rotation.z = Math.sin(elapsed * 16) * 0.14;
      this.group.position.copy(this.pos);
      this.holdTime = 0;
      return null;
    }
    this.stunRing.visible = false;
    this.body.rotation.z *= Math.max(0, 1 - dt * 9);

    if (this.slot.role === 'GK') {
      return this.updateGoalkeeper(dt, ball, ctx);
    }

    const attackDir = this.slot.team === 'home' ? -1 : 1; // Home attacks -Z, Away attacks +Z
    const oppGoalZ = attackDir * MATCH_PITCH.HALF_LENGTH;
    const myTeam = this.slot.team === 'home' ? ctx.homePlayers : ctx.awayPlayers;
    const oppTeam = this.slot.team === 'home' ? ctx.awayPlayers : ctx.homePlayers;
    const distToBall = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);

    // 1. ONLY the exclusive ballCarrier runs dribbling/passing/shooting!
    // This completely eliminates two overlapping AIs fighting over ball.vel on the same frame.
    const teamHasBall = ctx.possession === this.slot.team;
    const oppHasBall = ctx.possession !== null && ctx.possession !== this.slot.team;
    const touchRadius = this.slot.team === 'home' && ctx.userCalledPass ? 2.05 : 1.7;
    const canTouch =
      isCarrier &&
      this.actionCooldown <= 0 &&
      ball.kickCooldown <= 0 &&
      distToBall < touchRadius &&
      ball.pos.y < 1.25;

    let event: MatchActionEvent | null = null;
    if (canTouch) {
      this.holdTime += dt;
      event = this.playBallBrain(dt, ball, ctx, myTeam, oppTeam, attackDir, oppGoalZ);
      if (event && event.kind !== 'tackle') {
        this.holdTime = 0;
      }
    } else if (!isCarrier) {
      this.holdTime = 0;
    }

    // 2. Compute smart off-the-ball movement target (Attack vs Defend vs Press vs Cover!)
    const { targetX, targetZ, moveSpeed } = this.computeTarget(
      ball,
      ctx,
      myTeam,
      oppTeam,
      attackDir,
      teamHasBall,
      oppHasBall,
      isCarrier
    );

    // Boids-style personal space separation (never repel a presser away from the ball/carrier — including human user!)
    let sepX = 0;
    let sepZ = 0;
    const pressingCarrier = ctx.role === 'press' && oppHasBall && this.canTackle;
    const goingForBall = (isCarrier && distToBall > 0.85) || (pressingCarrier && distToBall < 4.5);
    if (!goingForBall) {
      const minSpace = ctx.role === 'press' ? 1.45 : 3.85;
      for (const other of ctx.allPlayers) {
        if (other === this || other.slot.role === 'GK') continue;
        // Never let boids push a pressing defender away from the opposing ball carrier!
        if (pressingCarrier && other === ctx.ballCarrier) continue;
        const sx = this.pos.x - other.pos.x;
        const sz = this.pos.z - other.pos.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < minSpace) {
          const push = (1 - sd / minSpace) * (other.slot.team === this.slot.team ? 4.0 : 2.2);
          sepX += (sx / sd) * push;
          sepZ += (sz / sd) * push;
        }
      }
      // Respect human user's personal space when teammate
      if (this.slot.team === 'home' && !isCarrier) {
        const ux = this.pos.x - ctx.userPos.x;
        const uz = this.pos.z - ctx.userPos.z;
        const ud = Math.hypot(ux, uz);
        if (ud > 0.01 && ud < 3.4) {
          const push = (1 - ud / 3.4) * 3.2;
          sepX += (ux / ud) * push;
          sepZ += (uz / ud) * push;
        }
      }
    }

    const dx = targetX - this.pos.x;
    const dz = targetZ - this.pos.z;
    const d = Math.hypot(dx, dz);
    let wishVx = sepX;
    let wishVz = sepZ;
    if (d > 0.12) {
      // Pressers drive at full speed straight into tackle contact (against AI OR human user)!
      const desired = pressingCarrier ? moveSpeed : Math.min(moveSpeed, d * 2.5);
      wishVx += (dx / d) * desired;
      wishVz += (dz / d) * desired;
    }

    const wishMag = Math.hypot(wishVx, wishVz);
    if (wishMag > moveSpeed) {
      wishVx = (wishVx / wishMag) * moveSpeed;
      wishVz = (wishVz / wishMag) * moveSpeed;
    }

    const accel = ctx.role === 'press' || isCarrier ? 11.0 : 7.5;
    this.vel.x += (wishVx - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (wishVz - this.vel.z) * Math.min(1, dt * accel);

    this.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH + 1.2, Math.min(MATCH_PITCH.HALF_WIDTH - 1.2, this.pos.x + this.vel.x * dt));
    this.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH + 1.4, Math.min(MATCH_PITCH.HALF_LENGTH - 1.4, this.pos.z + this.vel.z * dt));

    // Defenders pressing the ball or covering near it ALWAYS face the ball — never turn their back!
    const spd = Math.hypot(this.vel.x, this.vel.z);
    const faceBall =
      (pressingCarrier && distToBall < 9.0) ||
      (ctx.role === 'cover' && oppHasBall && distToBall < 9.5);
    const targetYaw =
      faceBall || spd <= 0.3
        ? Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z)
        : Math.atan2(this.vel.x, this.vel.z);

    let yawDiff = targetYaw - this.prevYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const smoothYaw = this.prevYaw + yawDiff * Math.min(1, dt * 11);
    const turnRate = Math.max(-1, Math.min(1, yawDiff * 1.4));
    this.prevYaw = smoothYaw;
    this.group.rotation.y = smoothYaw;

    // 1. Kick wind-up & follow-through animation (big backswing, explosive whip through ball!)
    if (this.kickAnimTimer > 0) {
      this.kickAnimTimer = Math.max(0, this.kickAnimTimer - dt);
      const p = 1 - this.kickAnimTimer / this.kickAnimDur;
      const amp = 0.88 + this.kickPower * 0.42;
      let legX = 0;
      let shinX = 0.14;
      if (p < 0.32) {
        const k = p / 0.32;
        const e = k * k * (3 - 2 * k);
        legX = e * 1.05 * amp;        // pull thigh way back (+X)
        shinX = 0.14 + e * 1.48;      // fold calf tightly behind knee
      } else if (p < 0.60) {
        const k = (p - 0.32) / 0.28;
        const e = k * k * (3 - 2 * k);
        legX = (1.05 - e * 2.38) * amp; // explosive forward whip (-X)
        shinX = 1.62 - e * 1.56;        // knee snaps straight through ball!
      } else {
        const k = (p - 0.60) / 0.40;
        const e = k * k * (3 - 2 * k);
        legX = -1.33 * amp * (1 - e);
        shinX = 0.06 + e * 0.10;
      }

      const kickLeg = this.kickUseLeft ? this.leftLeg : this.rightLeg;
      const kickShin = this.kickUseLeft ? this.leftShin : this.rightShin;
      const plantLeg = this.kickUseLeft ? this.rightLeg : this.leftLeg;
      const plantShin = this.kickUseLeft ? this.rightShin : this.leftShin;
      const kickArm = this.kickUseLeft ? this.leftArm : this.rightArm;
      const oppArm = this.kickUseLeft ? this.rightArm : this.leftArm;
      const kickFore = this.kickUseLeft ? this.leftFore : this.rightFore;
      const oppFore = this.kickUseLeft ? this.rightFore : this.leftFore;
      const sideSign = this.kickUseLeft ? -1 : 1;

      kickLeg.rotation.set(legX, 0, sideSign * -0.06);
      kickShin.rotation.set(shinX, 0, 0);
      // Planted support leg grounded firmly slightly ahead with athletic knee bend
      plantLeg.rotation.set(-0.10, 0, -sideSign * 0.08);
      plantShin.rotation.set(0.26, 0, 0);

      // Opposite arm flares out wide for natural shooting balance
      const flare = Math.sin(p * Math.PI);
      oppArm.rotation.set(-0.36 * flare, 0, -sideSign * (0.28 + flare * 0.88));
      oppFore.rotation.set(-0.78, 0, 0);
      kickArm.rotation.set(0.40 * flare, 0, sideSign * (0.20 + flare * 0.30));
      kickFore.rotation.set(-0.66, 0, 0);

      // Lean ONLY the waist-up upperBody! Legs stay solidly planted on turf!
      const targetBodyRx = p < 0.32 ? 0.16 : p < 0.64 ? -0.18 * this.kickPower : 0.02;
      this.body.rotation.set(0, 0, 0);
      this.upperBody.rotation.x += (targetBodyRx - this.upperBody.rotation.x) * Math.min(1, dt * 16);
      this.upperBody.rotation.z += (-sideSign * 0.14 * flare - this.upperBody.rotation.z) * Math.min(1, dt * 14);
      this.upperBody.rotation.y = sideSign * (p < 0.38 ? -0.24 : 0.28) * flare;
      this.body.position.y = computeGroundShiftY(
        this.leftLeg.rotation.x,
        this.leftShin.rotation.x,
        this.rightLeg.rotation.x,
        this.rightShin.rotation.x
      );
    } else if (this.receiveAnimTimer > 0) {
      // 1b. Dedicated first-touch ball receiving animation (foot cushion OR chest trap!)
      this.receiveAnimTimer = Math.max(0, this.receiveAnimTimer - dt);
      const p = 1 - this.receiveAnimTimer / this.receiveAnimDur;
      const rPose = sampleReceivePose(p, this.receiveIsAerial);
      const damp = Math.min(1, dt * 18);
      this.leftLeg.rotation.x += (rPose.leftLegRx - this.leftLeg.rotation.x) * damp;
      this.rightLeg.rotation.x += (rPose.rightLegRx - this.rightLeg.rotation.x) * damp;
      this.leftShin.rotation.x += (rPose.leftShinRx - this.leftShin.rotation.x) * damp;
      this.rightShin.rotation.x += (rPose.rightShinRx - this.rightShin.rotation.x) * damp;
      this.leftArm.rotation.x += (rPose.leftArmRx - this.leftArm.rotation.x) * damp;
      this.rightArm.rotation.x += (rPose.rightArmRx - this.rightArm.rotation.x) * damp;
      this.leftArm.rotation.z += (rPose.leftArmRz - this.leftArm.rotation.z) * damp;
      this.rightArm.rotation.z += (rPose.rightArmRz - this.rightArm.rotation.z) * damp;
      this.leftFore.rotation.x += (rPose.leftForeRx - this.leftFore.rotation.x) * damp;
      this.rightFore.rotation.x += (rPose.rightForeRx - this.rightFore.rotation.x) * damp;
      this.body.rotation.set(0, 0, 0);
      this.upperBody.rotation.x += (rPose.torsoLeanX - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.y *= Math.max(0, 1 - damp);
      this.upperBody.rotation.z *= Math.max(0, 1 - damp);
      this.body.position.y += (rPose.groundShiftY - this.body.position.y) * damp;
    } else if (spd > 0.35) {
      // 2. Keyframe-based WALK -> JOG -> SPRINT with TRUE forward knee drive & foot grounding!
      const probe = sampleLocomotionPose(this.strideTime, spd, isCarrier);
      this.strideTime += dt * probe.cadenceCyclesPerSec;
      const pose = sampleLocomotionPose(this.strideTime, spd, isCarrier);
      const damp = Math.min(1, dt * 14);

      this.leftLeg.rotation.x += (pose.leftLegRx - this.leftLeg.rotation.x) * damp;
      this.leftLeg.rotation.z += (-0.045 - this.leftLeg.rotation.z) * damp;
      this.rightLeg.rotation.x += (pose.rightLegRx - this.rightLeg.rotation.x) * damp;
      this.rightLeg.rotation.z += (0.045 - this.rightLeg.rotation.z) * damp;
      this.leftShin.rotation.x += (pose.leftShinRx - this.leftShin.rotation.x) * damp;
      this.rightShin.rotation.x += (pose.rightShinRx - this.rightShin.rotation.x) * damp;

      this.leftArm.rotation.x += (pose.leftArmRx - this.leftArm.rotation.x) * damp;
      this.leftArm.rotation.z += ((isCarrier ? -0.22 : -0.12 - Math.abs(this.armSpreadOffset)) - this.leftArm.rotation.z) * damp;
      this.rightArm.rotation.x += (pose.rightArmRx - this.rightArm.rotation.x) * damp;
      this.rightArm.rotation.z += ((isCarrier ? 0.22 : 0.12 + Math.abs(this.armSpreadOffset)) - this.rightArm.rotation.z) * damp;
      this.leftFore.rotation.x += (pose.leftForeRx - this.leftFore.rotation.x) * damp;
      this.rightFore.rotation.x += (pose.rightForeRx - this.rightFore.rotation.x) * damp;

      // Rotate ONLY upperBody at the waist pivot — crisp forward sprint crouch, zero mochi wobble!
      this.body.rotation.set(0, 0, 0);
      this.upperBody.rotation.x += (pose.torsoLeanX + this.leanOffset - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.z += (pose.torsoRollZ - turnRate * 0.045 - this.upperBody.rotation.z) * damp;
      this.upperBody.rotation.y += (pose.torsoTwistY - this.upperBody.rotation.y) * damp;
      this.body.position.y += (pose.groundShiftY - this.body.position.y) * Math.min(1, dt * 18);
    } else {
      // 3. Natural alive athletic idle breathing stance (smoothly damped from run/kick!)
      const br = Math.sin(elapsed * 2.4 + this.breathOffset);
      const damp = Math.min(1, dt * 10);
      this.body.rotation.set(0, 0, 0);
      this.upperBody.rotation.x += (0.04 + br * 0.015 - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.z *= Math.max(0, 1 - damp);
      this.upperBody.rotation.y *= Math.max(0, 1 - damp);
      this.leftLeg.rotation.x += (-0.03 - this.leftLeg.rotation.x) * damp;
      this.leftLeg.rotation.z += (-0.04 - this.leftLeg.rotation.z) * damp;
      this.rightLeg.rotation.x += (0.03 - this.rightLeg.rotation.x) * damp;
      this.rightLeg.rotation.z += (0.04 - this.rightLeg.rotation.z) * damp;
      this.leftShin.rotation.x += (0.08 - this.leftShin.rotation.x) * damp;
      this.rightShin.rotation.x += (0.08 - this.rightShin.rotation.x) * damp;
      this.leftArm.rotation.x += (-0.06 + br * 0.025 - this.leftArm.rotation.x) * damp;
      this.leftArm.rotation.z += (-0.12 - this.leftArm.rotation.z) * damp;
      this.rightArm.rotation.x += (-0.06 + br * 0.025 - this.rightArm.rotation.x) * damp;
      this.rightArm.rotation.z += (0.12 - this.rightArm.rotation.z) * damp;
      this.leftFore.rotation.x += (-0.24 - this.leftFore.rotation.x) * damp;
      this.rightFore.rotation.x += (-0.24 - this.rightFore.rotation.x) * damp;
      const gY = computeGroundShiftY(
        this.leftLeg.rotation.x,
        this.leftShin.rotation.x,
        this.rightLeg.rotation.x,
        this.rightShin.rotation.x
      );
      this.body.position.y += (gY - this.body.position.y) * damp;
    }
    this.group.position.copy(this.pos);

    return event;
  }

  /** Computes smart football target based on Possession, Role, Triangle Support & Marking! */
  private computeTarget(
    ball: SoccerBall,
    ctx: MatchAIContext,
    _myTeam: MatchAIPlayer[],
    oppTeam: MatchAIPlayer[],
    attackDir: number,
    teamHasBall: boolean,
    oppHasBall: boolean,
    isCarrier: boolean
  ): { targetX: number; targetZ: number; moveSpeed: number } {
    // Fatigue + tactical mentality modifiers (silent, organic!)
    const tac = ctx.teamTactics;
    const minNow = ctx.matchMinute ?? 0;
    const sDiff = ctx.scoreDiff ?? 0;
    const chasingLate = minNow >= 68 && sDiff < 0;
    const protectingLate = minNow >= 70 && sDiff > 0;
    const tacLineShift =
      (tac?.lineShift ?? 0) + (chasingLate ? 7.5 : protectingLate ? -6.5 : 0);
    const tacPress =
      (tac?.pressIntensity ?? 1.0) * (chasingLate ? 1.18 : protectingLate ? 0.88 : 1.0);
    const tacWidth = tac?.widthScale ?? 1.0;
    const fatigueSpeed = Math.max(0.84, 1.0 - Math.max(0, minNow - 52) * 0.004);
    const effSpeed = this.slot.speed * fatigueSpeed;
    // Carrying the ball: if ball is slightly out of foot reach (>0.95m), step directly onto it first!
    if (isCarrier) {
      const distBallNow = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      if (distBallNow > 0.95) {
        return {
          targetX: ball.pos.x,
          targetZ: ball.pos.z,
          moveSpeed: effSpeed * 1.05,
        };
      }

      const oppGoalZ = attackDir * MATCH_PITCH.HALF_LENGTH;
      let aimX = 0;
      let aimZ = oppGoalZ;

      let closestOpp: { x: number; z: number; d: number } | null = null;
      for (const o of oppTeam) {
        if (o.slot.role === 'GK' || o.isStunned) continue;
        const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
        if (!closestOpp || d < closestOpp.d) closestOpp = { x: o.pos.x, z: o.pos.z, d };
      }
      if (this.slot.team === 'away') {
        const ud = Math.hypot(ctx.userPos.x - this.pos.x, ctx.userPos.z - this.pos.z);
        if (!closestOpp || ud < closestOpp.d) closestOpp = { x: ctx.userPos.x, z: ctx.userPos.z, d: ud };
      }

      if (closestOpp && closestOpp.d < 6.5) {
        // Angle away sideways from nearest defender to protect the ball!
        const awayX = this.pos.x >= closestOpp.x ? 1 : -1;
        aimX = Math.max(-22, Math.min(22, this.pos.x + awayX * 9));
        aimZ = this.pos.z + attackDir * 11;
      }
      // Away counter-attack urgency: carry briskly & thread forward balls into Home's final third!
      const openSpace = !closestOpp || closestOpp.d > 6.5;
      const carryMult = openSpace ? (this.slot.team === 'away' ? 1.28 : 1.22) : 1.17;
      return { targetX: aimX, targetZ: aimZ, moveSpeed: effSpeed * carryMult };
    }

    // Zone-based pressing intensity (calm in safe opposing half, intense in final third & penalty box!)
    const dangerZ = this.slot.team === 'away' ? -ball.pos.z : ball.pos.z;
    const inBoxAlert = dangerZ >= 32 && Math.abs(ball.pos.x) < 21.5;
    const inFinalThird = dangerZ >= 16 && !inBoxAlert;
    const inSafeZone = dangerZ < -12;

    if (ctx.role === 'press') {
      const defendDir = -attackDir; // toward my own goal
      const isLooseBall = ctx.possession === null;

      // Loose rolling ball (e.g. through pass!): sprint straight onto its forward landing path!
      if (isLooseBall) {
        const ballSpd = Math.hypot(ball.vel.x, ball.vel.z);
        const leadSec = ballSpd > 3.5 ? Math.min(0.62, ballSpd * 0.026) : 0.14;
        const interceptX = Math.max(-MATCH_PITCH.HALF_WIDTH + 2, Math.min(MATCH_PITCH.HALF_WIDTH - 2, ball.pos.x + ball.vel.x * leadSec));
        const interceptZ = Math.max(-MATCH_PITCH.HALF_LENGTH + 2, Math.min(MATCH_PITCH.HALF_LENGTH - 2, ball.pos.z + ball.vel.z * leadSec));
        return {
          targetX: interceptX,
          targetZ: interceptZ,
          moveSpeed: this.slot.speed * 1.28,
        };
      }

      // Recovering from tackle: hold goal-side jockey scaled to danger zone!
      if (this.tackleCooldown > 0 || this.actionCooldown > 0) {
        const recBuf = inBoxAlert ? 1.1 : inFinalThird ? 1.8 : inSafeZone ? 3.8 : 2.6;
        return {
          targetX: ball.pos.x,
          targetZ: ball.pos.z + defendDir * recBuf,
          moveSpeed: this.slot.speed * (inBoxAlert ? 0.98 : inFinalThird ? 0.86 : 0.7),
        };
      }

      const distBallNow = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      const ovrBoost = Math.max(0, ((this.slot.ovr ?? 68) - 64) * 0.0085);

      // Horizontal leash so defenders never follow the ball across the entire pitch to the opposite sideline!
      const maxDriftX = inBoxAlert ? 18 : this.slot.role === 'DF' ? 14 : 18;
      const leashX = (x: number) => Math.max(this.slot.x - maxDriftX, Math.min(this.slot.x + maxDriftX, x));

      // Safe build-up half: active containment (higher OVR teams press noticeably higher!)
      if (inSafeZone) {
        return {
          targetX: leashX(ball.pos.x * 0.85 + this.slot.x * 0.15),
          targetZ: ball.pos.z + defendDir * (4.2 / Math.max(0.85, tacPress)),
          moveSpeed: effSpeed * (0.78 + ovrBoost * 0.6) * Math.min(1.16, tacPress),
        };
      }

      // Penalty box: aggressive close-down so attackers can't stroll through
      if (inBoxAlert) {
        return {
          targetX: leashX(ball.pos.x + ball.vel.x * 0.09),
          targetZ: ball.pos.z + defendDir * 0.35 + ball.vel.z * 0.09,
          moveSpeed: effSpeed * (1.18 + ovrBoost),
        };
      }

      // Final third: firm press within lane
      if (inFinalThird) {
        return {
          targetX: leashX(ball.pos.x + ball.vel.x * 0.1),
          targetZ: ball.pos.z + defendDir * 0.65 + ball.vel.z * 0.1,
          moveSpeed: effSpeed * (1.08 + ovrBoost) * Math.min(1.15, tacPress),
        };
      }

      // Midfield battle zone: tight jockey & active closing down
      const midBuf = distBallNow < 4.0 ? 1.55 : 0.95;
      return {
        targetX: leashX(ball.pos.x + ball.vel.x * 0.1),
        targetZ: ball.pos.z + defendDir * midBuf,
        moveSpeed: effSpeed * ((this.slot.team === 'home' ? 0.9 : 1.02) + ovrBoost) * Math.min(1.12, tacPress),
      };
    }

    // Cover: relaxed deep cover in safe/midfield, tight shot-blocking & double-team inside penalty box!
    if (ctx.role === 'cover' && ctx.markTarget) {
      const defendDir = -attackDir;
      if (inBoxAlert) {
        // Emergency box cover: actively step up and squeeze the shooter!
        return {
          targetX: ball.pos.x + (this.pos.x >= ball.pos.x ? 1.05 : -1.05),
          targetZ: ball.pos.z + defendDir * 1.25,
          moveSpeed: this.slot.speed * 1.2,
        };
      }
      if (inFinalThird) {
        return {
          targetX: ctx.markTarget.x * 0.72 + ball.pos.x * 0.28,
          targetZ: ctx.markTarget.z + defendDir * 2.8,
          moveSpeed: this.slot.speed * 1.08,
        };
      }
      if (inSafeZone) {
        return {
          targetX: ctx.markTarget.x * 0.65 + ball.pos.x * 0.35,
          targetZ: ctx.markTarget.z + defendDir * 6.8,
          moveSpeed: this.slot.speed * 0.76,
        };
      }
      return {
        targetX: ctx.markTarget.x * 0.78 + ball.pos.x * 0.22,
        targetZ: ctx.markTarget.z + defendDir * 4.8,
        moveSpeed: this.slot.speed * 0.88,
      };
    }

    // User-commanded "침투!" (T): sprint aggressively straight in behind the defensive line!
    if (this.runCommandTimer > 0 && !isCarrier) {
      const targetZ = Math.max(-MATCH_PITCH.HALF_LENGTH + 4.5, Math.min(ball.pos.z - 22, this.pos.z - 16));
      const targetX = Math.max(-MATCH_PITCH.HALF_WIDTH + 6, Math.min(MATCH_PITCH.HALF_WIDTH - 6, this.slot.x * 0.65 + ball.pos.x * 0.35));
      return {
        targetX,
        targetZ,
        moveSpeed: this.slot.speed * 1.38,
      };
    }

    // Off-the-ball Tactical Shape (Attack Phase vs Defend Phase)
    let shiftZ = ball.pos.z * 0.45 + attackDir * tacLineShift * 0.45;
    let widthScale = tacWidth;

    if (teamHasBall) {
      // ATTACKING: aggressive runs in behind, box-crashing MFs, and overlapping fullbacks!
      if (this.slot.role === 'FW') {
        const oppDefZ = oppTeam
          .filter((o) => o.slot.role === 'DF')
          .map((o) => o.pos.z)
          .sort((a, b) => (attackDir === -1 ? a - b : b - a));
        // Real offside line matches deepest outfield defender (GK is behind) OR the ball itself!
        const defLine = oppDefZ[0] ?? attackDir * 34;
        const effectiveLine =
          attackDir === -1 ? Math.min(defLine, ball.pos.z) : Math.max(defLine, ball.pos.z);
        const desiredZ = ball.pos.z + attackDir * 28;
        // Play right on the defender's shoulder and actively burst in behind instead of stopping!
        const targetRunZ =
          attackDir === -1
            ? Math.max(effectiveLine - 0.15, Math.max(-49.0, desiredZ))
            : Math.min(effectiveLine + 0.15, Math.min(49.0, desiredZ));
        shiftZ = targetRunZ - this.slot.z;
        widthScale = 0.86;
      } else if (this.slot.role === 'MF') {
        // Midfielders crash aggressively into the box & half-spaces for attacking overload!
        const mfRunZ = ball.pos.z + attackDir * 25;
        shiftZ = Math.max(-47, Math.min(47, mfRunZ)) - this.slot.z;
        widthScale = 0.78;
      } else if (Math.abs(this.slot.x) > 16) {
        // Fullbacks overlap aggressively down the touchlines!
        shiftZ = ball.pos.z * 0.76 + attackDir * 20;
        widthScale = 0.98;
      } else {
        // CBs push higher to sustain attacking pressure
        shiftZ = ball.pos.z * 0.56 + attackDir * 13;
        widthScale = 0.85;
      }
    } else if (oppHasBall) {
      // Disciplined synchronized flat back-4 line + high-staying FWs + compact MF screen!
      const defendDir = -attackDir; // -1 for Away (north goal), +1 for Home (south goal)
      const sharedBackLineZ =
        this.slot.team === 'away'
          ? Math.max(-MATCH_PITCH.HALF_LENGTH + 7.5, Math.min(-12, ball.pos.z - (inBoxAlert ? 3.8 : 7.0) + tacLineShift * 0.7))
          : Math.min(MATCH_PITCH.HALF_LENGTH - 7.5, Math.max(12, ball.pos.z + (inBoxAlert ? 3.8 : 7.0) - tacLineShift * 0.7));

      if (this.slot.role === 'DF') {
        const isFB = Math.abs(this.slot.x) > 16;
        if (isFB) {
          // Fullback holds their own flank and tucks in slightly on the far side — NEVER crosses to the opposite wing!
          const sameSide = Math.sign(this.slot.x) === Math.sign(ball.pos.x) || Math.abs(ball.pos.x) < 5;
          const flankX = sameSide
            ? this.slot.x * 0.78 + ball.pos.x * 0.22
            : Math.sign(this.slot.x) * (11.5 + Math.max(0, 6 - Math.abs(ball.pos.x) * 0.15));
          return {
            targetX: Math.max(-MATCH_PITCH.HALF_WIDTH + 3.5, Math.min(MATCH_PITCH.HALF_WIDTH - 3.5, flankX)),
            targetZ: sharedBackLineZ + (sameSide ? 0 : defendDir * 0.8),
            moveSpeed: this.slot.speed * (inBoxAlert ? 1.12 : 0.94),
          };
        }
        // Center backs maintain a flat compact central pair without breaking the line individually!
        const cbX = this.slot.x * 0.56 + Math.max(-9, Math.min(9, ball.pos.x * 0.34));
        return {
          targetX: cbX,
          targetZ: sharedBackLineZ,
          moveSpeed: this.slot.speed * (inBoxAlert ? 1.15 : inFinalThird ? 1.02 : 0.88),
        };
      }

      if (this.slot.role === 'MF') {
        // Compact midfield screen line ~10m ahead of the back-4!
        const mfLineZ =
          this.slot.team === 'away'
            ? Math.min(18, sharedBackLineZ + 11.5)
            : Math.max(-18, sharedBackLineZ - 11.5);
        const mfX = this.slot.x * 0.72 + Math.max(-12, Math.min(12, ball.pos.x * 0.26));
        return {
          targetX: Math.max(-MATCH_PITCH.HALF_WIDTH + 5, Math.min(MATCH_PITCH.HALF_WIDTH - 5, mfX)),
          targetZ: mfLineZ,
          moveSpeed: this.slot.speed * (inFinalThird ? 1.0 : 0.84),
        };
      }

      // Strikers & Wingers (FW): stay HIGH for counterattacks — NEVER drop into their own box to cling!
      const fwHoldZ =
        this.slot.team === 'away'
          ? Math.max(-14, Math.min(28, ball.pos.z + 20))
          : Math.min(14, Math.max(-28, ball.pos.z - 20));
      const fwX = this.slot.x * 0.8 + Math.max(-10, Math.min(10, ball.pos.x * 0.18));
      return {
        targetX: Math.max(-MATCH_PITCH.HALF_WIDTH + 6, Math.min(MATCH_PITCH.HALF_WIDTH - 6, fwX)),
        targetZ: fwHoldZ,
        moveSpeed: this.slot.speed * 0.72,
      };
    }

    const ballPullX = ball.pos.x * (oppHasBall ? 0.36 : 0.25);
    const tx = Math.max(-MATCH_PITCH.HALF_WIDTH + 3.5, Math.min(MATCH_PITCH.HALF_WIDTH - 3.5, this.slot.x * widthScale + ballPullX));
    const tz = Math.max(-MATCH_PITCH.HALF_LENGTH + 4, Math.min(MATCH_PITCH.HALF_LENGTH - 4, this.slot.z + shiftZ));
    // Athletic football pacing: teammates actively sprint into attacks and onto loose balls/through passes!
    const distToAnchor = Math.hypot(tx - this.pos.x, tz - this.pos.z);
    const distToBallNow = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
    const looseForwardPass =
      ctx.possession === null &&
      ((this.slot.team === 'home' && ball.vel.z < -3.0) || (this.slot.team === 'away' && ball.vel.z > 3.0));
    let runMult: number;
    if (looseForwardPass && (this.slot.role === 'FW' || this.slot.role === 'MF')) {
      runMult = 1.28; // both teams sprint forward aggressively onto through passes!
    } else if (distToAnchor < 4.5 && distToBallNow > 22) {
      runMult = 0.62;
    } else if (distToBallNow > 26 && !teamHasBall) {
      runMult = 0.74;
    } else if (teamHasBall) {
      runMult =
        this.slot.role === 'FW'
          ? 1.3
          : this.slot.role === 'MF'
            ? (distToBallNow < 26 ? 1.22 : 0.98)
            : Math.abs(this.slot.x) > 16
              ? 1.18
              : 0.9;
    } else {
      runMult = inBoxAlert ? 1.18 : inFinalThird ? 1.08 : inSafeZone ? 0.72 : (distToBallNow < 16 ? 0.92 : 0.78);
    }
    return { targetX: tx, targetZ: tz, moveSpeed: this.slot.speed * runMult };
  }

  /** Intelligent ball decision tree: Call-for-pass -> Clear Shot -> Scored Pass -> Safe Dribble! */
  private playBallBrain(
    dt: number,
    ball: SoccerBall,
    ctx: MatchAIContext,
    myTeam: MatchAIPlayer[],
    oppTeam: MatchAIPlayer[],
    attackDir: number,
    oppGoalZ: number
  ): MatchActionEvent | null {
    // 1. User called for pass with `F` -> lead forward into space when making a run!
    if (this.slot.team === 'home' && ctx.userCalledPass) {
      const userFwdVel = ctx.userVel.z * attackDir;
      const distAhead = (ctx.userPos.z - this.pos.z) * attackDir;
      const hasRoomAhead = Math.abs(ctx.userPos.z + attackDir * 7.0) < MATCH_PITCH.HALF_LENGTH - 5.5;
      const isThroughCall = hasRoomAhead && (userFwdVel > 1.5 || distAhead > 8.5);
      const leadSec = isThroughCall ? 0.62 : 0.32;
      const fwdSpace = isThroughCall
        ? Math.min(7.2, Math.max(3.8, 3.0 + Math.max(0, userFwdVel) * 0.55))
        : 0.8;
      const leadX = Math.max(
        -MATCH_PITCH.HALF_WIDTH + 4,
        Math.min(MATCH_PITCH.HALF_WIDTH - 4, ctx.userPos.x + ctx.userVel.x * leadSec)
      );
      const leadZ = Math.max(
        -MATCH_PITCH.HALF_LENGTH + 8.5,
        Math.min(MATCH_PITCH.HALF_LENGTH - 8.5, ctx.userPos.z + ctx.userVel.z * leadSec + attackDir * fwdSpace)
      );
      const px = leadX - ball.pos.x;
      const pz = leadZ - ball.pos.z;
      const pd = Math.hypot(px, pz) || 1;
      const gain = (leadZ - this.pos.z) * attackDir;

      if (pd >= 2.0 && pd <= 52 && gain > -22) {
        let laneBlocked = false;
        for (const o of oppTeam) {
          if (o.slot.role === 'GK' || o.isStunned) continue;
          if (distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, leadX, leadZ) < 1.55) {
            laneBlocked = true;
            break;
          }
        }
        // Compensate exact exponential drag (k = GROUND_FRICTION + AIR_DRAG) so the ball ARRIVES briskly!
        const k = BALL.GROUND_FRICTION + BALL.AIR_DRAG;
        const passScale = this.slot.passing ? 0.95 + (this.slot.passing / 100) * 0.16 : 1.02;
        const useLoft = (laneBlocked && pd >= 9) || pd > 24;
        let passSpeed: number;
        let liftY: number;
        if (useLoft) {
          // Ballistic loft pass that lands ahead of the user's stride!
          passSpeed = Math.min(BALL.MAX_SPEED - 2, Math.max(20.5, pd * 0.92 + 9.0)) * passScale;
          liftY = Math.min(8.6, Math.max(4.6, 3.6 + pd * 0.16));
        } else {
          // Crisp ground pass targeting ~10.8 m/s arrival speed into the user's path!
          passSpeed = Math.min(BALL.MAX_SPEED - 1, Math.max(21.5, 10.8 + k * pd)) * passScale;
          liftY = 0.22;
        }
        ball.kick(px / pd, pz / pd, passSpeed, liftY, ball.pos, false, ctx.elapsedTotal, 0);
        this.triggerKickAnim(0.5);
        this.actionCooldown = 0.68;
        return { kind: 'pass', team: this.slot.team, speed: passSpeed, toUser: true, isThrough: isThroughCall || pd > 16 };
      }
    }

    // Measure closest opposing pressure
    let nearestOppDist = 99;
    let nearestOppX = 0;
    let nearestOppZ = 0;
    for (const o of oppTeam) {
      if (o.isStunned) continue;
      const d = Math.hypot(o.pos.x - ball.pos.x, o.pos.z - ball.pos.z);
      if (d < nearestOppDist) {
        nearestOppDist = d;
        nearestOppX = o.pos.x;
        nearestOppZ = o.pos.z;
      }
    }
    if (this.slot.team === 'away') {
      const ud = Math.hypot(ctx.userPos.x - ball.pos.x, ctx.userPos.z - ball.pos.z);
      if (ud < nearestOppDist) {
        nearestOppDist = ud;
        nearestOppX = ctx.userPos.x;
        nearestOppZ = ctx.userPos.z;
      }
    }

    // 2. Smart Shooting Evaluator: check BOTH corners (far post first, then near post),
    //    and allow dangerous edge-of-box strikes for away attackers!
    const tacShoot = ctx.teamTactics?.shotRangeBonus ?? 0;
    const isHomeTeam = this.slot.team === 'home';
    const distToGoal = Math.hypot(ball.pos.x, oppGoalZ - ball.pos.z);
    const maxShotRange = isHomeTeam
      ? Math.min(22.5, 19.5 + tacShoot * 0.5)
      : Math.min(25.5, 22.0 + tacShoot * 0.65);
    if (distToGoal < maxShotRange && Math.abs(ball.pos.x) < 20.0 && this.decisionTimer <= 0) {
      const oppGk = oppTeam.find((o) => o.slot.role === 'GK');
      const gkX = oppGk ? oppGk.pos.x : 0;
      const ovrShootFactor = Math.max(0.4, 1 - Math.max(0, ((this.slot.ovr ?? 68) - 65) * 0.018));
      const errScale = (isHomeTeam ? 0.42 : 0.24) * ovrShootFactor;
      const rushErr = (nearestOppDist < 2.2 ? (Math.random() - 0.5) * 0.95 : (Math.random() - 0.5) * 0.35) * errScale;
      const farCorner = (gkX >= 0 ? -2.95 : 2.95) + rushErr;
      const nearCorner = (gkX >= 0 ? 2.65 : -2.65) + rushErr;

      const blockWidth = isHomeTeam ? 0.78 : 0.58;
      const isLaneBlocked = (cornerX: number) => {
        for (const o of oppTeam) {
          if (o.slot.role === 'GK' || o.isStunned) continue;
          if (distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, cornerX, oppGoalZ) < blockWidth) {
            const dOpp = Math.hypot(o.pos.x - ball.pos.x, o.pos.z - ball.pos.z);
            if (dOpp < distToGoal) return true;
          }
        }
        return false;
      };

      let targetCornerX: number | null = null;
      if (!isLaneBlocked(farCorner)) {
        targetCornerX = farCorner;
      } else if (!isLaneBlocked(nearCorner)) {
        targetCornerX = nearCorner;
      }

      if (targetCornerX !== null) {
        const sx = targetCornerX - ball.pos.x;
        const sz = oppGoalZ - ball.pos.z;
        const sd = Math.hypot(sx, sz) || 1;
        const shootScale = this.slot.shooting ? 0.96 + (this.slot.shooting / 100) * 0.28 : 1.08;
        const closeBonus = distToGoal < 14 ? 1.5 : 0;
        const shotSpeed = ((isHomeTeam ? 27.5 : 29.8) + closeBonus + Math.random() * 4.5) * shootScale;
        const liftY = distToGoal > 18 ? 1.55 + Math.random() * 0.95 : 1.15 + Math.random() * 0.85;
        const curveSign = isHomeTeam ? 1 : -1;
        const curve = Math.abs(ball.pos.x) > 5 ? (ball.pos.x > 0 ? 3.4 : -3.4) * curveSign : 0;
        ball.kick(sx / sd, sz / sd, shotSpeed, liftY, ball.pos, true, ctx.elapsedTotal, curve);
        this.triggerKickAnim(0.95);
        this.actionCooldown = 0.58;
        this.decisionTimer = isHomeTeam ? 0.24 : 0.16;
        return { kind: 'shot', team: this.slot.team, speed: shotSpeed };
      }
    }

    // 3. Crisp 1-2 touch ground-first passing + REAL THROUGH-PASSES into open space ahead of runners!
    const underPressure = nearestOppDist < (isHomeTeam ? 4.6 : 3.9);
    const holdLimit = isHomeTeam ? 0.36 : 0.54;
    const shouldLookPass = underPressure || this.holdTime > holdLimit;
    if (shouldLookPass && this.decisionTimer <= 0) {
      let bestScore = -999;
      let bestX = 0;
      let bestZ = 0;
      let bestIsUser = false;
      let bestNeedsLoft = false;
      let bestIsThrough = false;

      const evaluateCandidate = (
        mateRef: MatchAIPlayer | null,
        cx: number,
        cz: number,
        vx: number,
        vz: number,
        isUser: boolean
      ) => {
        const dist = Math.hypot(cx - this.pos.x, cz - this.pos.z);
        if (dist < 5.0 || dist > 38) return;

        // Detect forward runner for a true THROUGH-PASS into space ahead of the back line!
        const forwardVel = vz * attackDir;
        const canBeThrough =
          (forwardVel > 1.8 || (mateRef?.slot.role === 'FW' && (cz - this.pos.z) * attackDir > 5.0)) &&
          Math.abs(cz + attackDir * 7.5) < MATCH_PITCH.HALF_LENGTH - 5.5;
        const throughLead = canBeThrough
          ? isUser
            ? Math.min(10.5, Math.max(6.2, 4.6 + Math.max(0, forwardVel) * 0.82))
            : Math.min(8.5, Math.max(4.8, 3.6 + forwardVel * 0.72))
          : 1.1;

        const tryTargets: Array<{ tx: number; tz: number; isThrough: boolean }> = [
          { tx: cx + vx * 0.34, tz: cz + vz * 0.34 + attackDir * 1.1, isThrough: false },
        ];
        if (canBeThrough) {
          tryTargets.push({
            tx: Math.max(-MATCH_PITCH.HALF_WIDTH + 4, Math.min(MATCH_PITCH.HALF_WIDTH - 4, cx + vx * (isUser ? 0.78 : 0.65))),
            tz: cz + attackDir * throughLead,
            isThrough: true,
          });
        }

        const backPassPenalty = mateRef !== null && mateRef === ctx.lastPasser ? 16 : 0;

        for (const cand of tryTargets) {
          const tx = cand.tx;
          const tz = cand.tz;
          const leadDist = Math.hypot(tx - this.pos.x, tz - this.pos.z);
          if (leadDist < 5.0 || leadDist > 42) continue;

          const gain = (tz - this.pos.z) * attackDir;
          // Allow safe recycling / lateral switches instead of forcing blind dribbles into defenders
          if (gain < (underPressure ? -16 : -10)) continue;

          let minLaneClear = 99;
          for (const o of oppTeam) {
            if (o.slot.role === 'GK') continue;
            const ld = distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, tx, tz);
            if (ld < minLaneClear) minLaneClear = ld;
          }
          const rareLongChip = !cand.isThrough && leadDist > 28 && Math.random() < 0.2;
          if (minLaneClear < (cand.isThrough ? 1.25 : 1.3) && !rareLongChip) continue;

          let recOpen = 99;
          for (const o of oppTeam) {
            if (o.slot.role === 'GK') continue;
            const rd = Math.hypot(o.pos.x - tx, o.pos.z - tz);
            if (rd < recOpen) recOpen = rd;
          }
          // Through-balls must lead into genuine space, not straight into a pack of defenders!
          if (cand.isThrough && recOpen < (isUser ? 3.4 : 2.2)) continue;

          let score =
            gain * 1.65 +
            Math.min(7, minLaneClear) * 1.9 +
            Math.min(9, recOpen) * 1.15 -
            leadDist * 0.13 -
            backPassPenalty;
          if (cand.isThrough) score += 5.8;
          if (isUser) score += cand.isThrough ? 6.5 : 4.5;

          if (score > bestScore) {
            bestScore = score;
            bestX = tx;
            bestZ = tz;
            bestIsUser = isUser;
            bestNeedsLoft = rareLongChip;
            bestIsThrough = cand.isThrough;
          }
        }
      };

      for (const mate of myTeam) {
        if (mate === this || mate.slot.role === 'GK') continue;
        evaluateCandidate(mate, mate.pos.x, mate.pos.z, mate.vel.x, mate.vel.z, false);
      }
      if (this.slot.team === 'home') {
        evaluateCandidate(null, ctx.userPos.x, ctx.userPos.z, ctx.userVel.x, ctx.userVel.z, true);
      }

      const crossBias = ctx.teamTactics?.crossBias ?? 0.25;
      const isWideFinalThird = Math.abs(this.pos.x) > 15 && (oppGoalZ - this.pos.z) * attackDir > 0 && Math.abs(oppGoalZ - this.pos.z) < 30;
      if (isWideFinalThird && Math.random() < crossBias * 0.65 && this.holdTime > 0.2) {
        // Whipped aerial cross aimed at an actual attacker in/near the box!
        const boxTarget = myTeam
          .filter((m) => m !== this && (m.slot.role === 'FW' || m.slot.role === 'MF'))
          .sort((a, b) => Math.abs(oppGoalZ - a.pos.z) - Math.abs(oppGoalZ - b.pos.z))[0];
        const cx =
          this.slot.team === 'home'
            ? ctx.userPos.x * 0.65
            : boxTarget
              ? boxTarget.pos.x + boxTarget.vel.x * 0.45
              : (Math.random() - 0.5) * 7;
        const cz =
          boxTarget && this.slot.team !== 'home'
            ? boxTarget.pos.z + boxTarget.vel.z * 0.45
            : oppGoalZ - attackDir * (8.5 + Math.random() * 5.0);
        const px = cx - ball.pos.x;
        const pz = cz - ball.pos.z;
        const pd = Math.hypot(px, pz) || 1;
        const cSpeed = Math.min(24.5, Math.max(17.5, pd * 0.78 + 7.5));
        const cLift = Math.min(7.8, Math.max(4.8, 3.8 + pd * 0.12));
        const swing = (this.pos.x > 0 ? -1 : 1) * (this.slot.team === 'home' ? 2.6 : -2.6);
        ball.kick(px / pd, pz / pd, cSpeed, cLift, ball.pos, false, ctx.elapsedTotal, swing);
        this.triggerKickAnim(0.82);
        this.actionCooldown = 0.76;
        this.decisionTimer = 0.45;
        return { kind: 'pass', team: this.slot.team, speed: cSpeed, toUser: this.slot.team === 'home', isThrough: false };
      }

      if (bestScore > 2.8 || (underPressure && bestScore > 0.2)) {
        const px = bestX - ball.pos.x;
        const pz = bestZ - ball.pos.z;
        const pd = Math.hypot(px, pz) || 1;
        const k = BALL.GROUND_FRICTION + BALL.AIR_DRAG;
        const passScale = this.slot.passing ? 0.95 + (this.slot.passing / 100) * 0.16 : 1.02;
        const teamBoost = 1.02;
        const errAngle = underPressure ? (Math.random() - 0.5) * (0.095 - Math.min(0.05, ((this.slot.passing ?? 68) - 60) * 0.0014)) : (Math.random() - 0.5) * 0.025;
        const cosE = Math.cos(errAngle);
        const sinE = Math.sin(errAngle);
        const dxN = px / pd;
        const dzN = pz / pd;
        const dirX = dxN * cosE - dzN * sinE;
        const dirZ = dxN * sinE + dzN * cosE;
        const arriveSpeed = bestIsThrough ? 11.5 : 9.2;
        const passSpeed = bestNeedsLoft
          ? Math.min(BALL.MAX_SPEED - 2, Math.max(21.0, pd * 0.9 + 9.0)) * passScale
          : Math.min(BALL.MAX_SPEED - 1, Math.max(20.5, arriveSpeed + k * pd)) * passScale * teamBoost;
        const liftY = bestNeedsLoft ? Math.min(6.4, 3.8 + pd * 0.1) : bestIsThrough ? 0.2 : 0.24;
        ball.kick(dirX, dirZ, passSpeed, liftY, ball.pos, false, ctx.elapsedTotal, 0);
        this.triggerKickAnim(bestNeedsLoft ? 0.8 : 0.45);
        this.actionCooldown = 0.72;
        this.decisionTimer = 0.42;
        return { kind: 'pass', team: this.slot.team, speed: passSpeed, toUser: bestIsUser, isThrough: bestIsThrough };
      }
    }

    // 4. Rhythmic Touch-Push Dribble (steer cleanly away from pressing opponent & drive forward diagonally!)
    if (this.aiDribbleTouchTimer > 0) this.aiDribbleTouchTimer = Math.max(0, this.aiDribbleTouchTimer - dt);
    let dirX = -ball.pos.x * 0.04;
    let dirZ = attackDir;
    if (nearestOppDist < 6.0) {
      const dodgeX = ball.pos.x >= nearestOppX ? 0.92 : -0.92;
      const dodgeZ = ball.pos.z - nearestOppZ;
      dirX = dodgeX;
      dirZ = attackDir * 0.8 + Math.sign(dodgeZ) * 0.2;
    }
    const dl = Math.hypot(dirX, dirZ) || 1;
    const ndx = dirX / dl;
    const ndz = dirZ / dl;
    const distBall = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
    const mySpd = Math.hypot(this.vel.x, this.vel.z);
    if (this.aiDribbleTouchTimer <= 0 && distBall < 1.15 && mySpd > 0.4) {
      const push = mySpd + (nearestOppDist > 6 ? 2.1 : 1.35);
      const weave = Math.sin(this.strideTime * 0.5) * 0.09;
      ball.vel.x = (ndx + ndz * weave) * push;
      ball.vel.z = (ndz - ndx * weave) * push;
      ball.vel.y = 0.08;
      this.aiDribbleTouchTimer = 0.36;
    } else if (distBall > 1.35) {
      const leadX = this.pos.x + ndx * 0.62;
      const leadZ = this.pos.z + ndz * 0.62;
      ball.vel.x += ((leadX - ball.pos.x) * 6.5 - ball.vel.x) * Math.min(1, dt * 8);
      ball.vel.z += ((leadZ - ball.pos.z) * 6.5 - ball.vel.z) * Math.min(1, dt * 8);
    }

    return null;
  }

  /** Smart Goalkeeper AI: TRUE angle-bisector positioning, 1v1 arc narrowing, near-post cover & diving saves! */
  private updateGoalkeeper(dt: number, ball: SoccerBall, ctx: MatchAIContext): MatchActionEvent | null {
    const goalZ = this.slot.team === 'home' ? MATCH_PITCH.MAX_Z : MATCH_PITCH.MIN_Z;
    const lineZ = this.slot.team === 'home' ? MATCH_PITCH.MAX_Z - 0.75 : MATCH_PITCH.MIN_Z + 0.75;
    const outward = this.slot.team === 'home' ? -1 : 1;
    const towardMyGoal = this.slot.team === 'home' ? ball.vel.z > 6.0 : ball.vel.z < -6.0;
    const ovr = this.slot.ovr ?? 68;
    const gkSkill = Math.max(0, Math.min(1, (ovr - 58) / 36)); // 0 .. 1

    if (this.diveTimer > 0) {
      this.diveTimer -= dt;
      const diveSpeed = (this.diveKind === 'low' ? 7.4 : this.diveKind === 'high' ? 6.5 : 7.0) + gkSkill * 1.8;
      const dx = this.diveTargetX - this.pos.x;
      this.pos.x = Math.max(
        -GOAL.HALF_WIDTH + 0.85,
        Math.min(GOAL.HALF_WIDTH - 0.85, this.pos.x + Math.sign(dx) * Math.min(Math.abs(dx), diveSpeed * dt))
      );
      const p = 1 - Math.max(0, this.diveTimer) / 0.56;
      const arc = Math.sin(p * Math.PI);
      const isRight = this.diveDir > 0;
      if (this.diveKind === 'low') {
        // Low turf dive: compact diagonal slide toward bottom corner (never clips outside posts!)
        this.body.rotation.z = -this.diveDir * Math.min(1.05, p * 2.2) * (p < 0.85 ? 1 : (1 - p) / 0.15);
        this.body.position.y = 0.08 + arc * 0.08;
        this.upperBody.rotation.set(0.12, 0, 0);
        this.leftArm.rotation.set(-0.22, 0, isRight ? 2.75 : -2.65);
        this.rightArm.rotation.set(-0.22, 0, isRight ? 2.65 : -2.75);
      } else if (this.diveKind === 'high') {
        // Athletic upper-corner reach: both arms together toward the ball, realistic jump height!
        this.body.rotation.z = -this.diveDir * arc * 0.86;
        this.body.position.y = arc * Math.min(0.36, Math.max(0.22, this.diveTargetY * 0.17));
        this.upperBody.rotation.set(-0.06, 0, 0);
        this.leftArm.rotation.set(-0.24, 0, isRight ? 2.86 : -2.72);
        this.rightArm.rotation.set(-0.24, 0, isRight ? 2.72 : -2.86);
      } else {
        // Clean mid-height save with both hands driving toward the shot!
        this.body.rotation.z = -this.diveDir * arc * 0.96;
        this.body.position.y = 0.06 + arc * 0.22;
        this.upperBody.rotation.set(0.06, 0, 0);
        this.leftArm.rotation.set(-0.22, 0, isRight ? 2.8 : -2.7);
        this.rightArm.rotation.set(-0.22, 0, isRight ? 2.7 : -2.8);
      }
      this.leftFore.rotation.set(-0.18, 0, 0);
      this.rightFore.rotation.set(-0.18, 0, 0);
      this.leftLeg.rotation.set(-0.14 * arc, 0, isRight ? -0.06 : -0.12);
      this.rightLeg.rotation.set(0.12 * arc, 0, isRight ? 0.12 : 0.06);
      this.leftShin.rotation.set(0.32 * arc, 0, 0);
      this.rightShin.rotation.set(0.32 * arc, 0, 0);
      if (this.diveTimer <= 0) {
        this.gkRecoverTimer = 0.36;
      }
    } else if (this.gkRecoverTimer > 0) {
      // Smooth push-up recovery back to keeper ready stance!
      this.gkRecoverTimer = Math.max(0, this.gkRecoverTimer - dt);
      const r = this.gkRecoverTimer / 0.36;
      this.body.rotation.z = -this.diveDir * r * 0.65;
      this.body.position.y = -0.12 * r;
      this.upperBody.rotation.set(0.28 * r + 0.16 * (1 - r), 0, 0);
      this.leftLeg.rotation.set(-0.18 * r - 0.1 * (1 - r), 0, -0.22);
      this.rightLeg.rotation.set(-0.18 * r - 0.1 * (1 - r), 0, 0.22);
      this.leftShin.rotation.set(0.55 * r + 0.25 * (1 - r), 0, 0);
      this.rightShin.rotation.set(0.55 * r + 0.25 * (1 - r), 0, 0);
      this.leftArm.rotation.set(-0.65 * r - 0.42 * (1 - r), 0, -0.58);
      this.rightArm.rotation.set(-0.65 * r - 0.42 * (1 - r), 0, 0.58);
      this.leftFore.rotation.set(-0.45, 0, 0);
      this.rightFore.rotation.set(-0.45, 0, 0);
    } else {
      const bx = ball.pos.x;
      const bz = ball.pos.z;
      const distGoal = Math.hypot(bx, bz - goalZ);
      const distToBall = Math.hypot(bx - this.pos.x, bz - this.pos.z);
      const oppHasBallNear =
        distGoal < 13.5 &&
        Math.abs(bx) < 12 &&
        distToBall < 3.6 &&
        ctx.possession !== null &&
        ctx.possession !== this.slot.team;

      this.gkSpreadActive = oppHasBallNear;
      this.body.rotation.z *= Math.max(0, 1 - dt * 10);
      this.body.rotation.x = 0;

      if (this.gkSpreadActive) {
        // 1v1 STAR / SPREAD BLOCK: wide X-barrier lowering hips to smother shots!
        this.body.position.y += (-0.12 - this.body.position.y) * Math.min(1, dt * 14);
        this.upperBody.rotation.set(0.24, 0, 0);
        this.leftLeg.rotation.set(-0.18, 0, -0.44);
        this.rightLeg.rotation.set(-0.18, 0, 0.44);
        this.leftShin.rotation.set(0.36, 0, 0);
        this.rightShin.rotation.set(0.36, 0, 0);
        this.leftArm.rotation.set(-0.18, 0, -1.52);
        this.rightArm.rotation.set(-0.18, 0, 1.52);
        this.leftFore.rotation.set(-0.22, 0, 0);
        this.rightFore.rotation.set(-0.22, 0, 0);
      } else {
        this.body.position.y = -0.02;
        this.upperBody.rotation.set(0.18, 0, 0);
        this.leftLeg.rotation.set(-0.12, 0, -0.18);
        this.rightLeg.rotation.set(-0.12, 0, 0.18);
        this.leftShin.rotation.set(0.28, 0, 0);
        this.rightShin.rotation.set(0.28, 0, 0);
        this.leftArm.rotation.set(-0.46, 0, -0.62);
        this.rightArm.rotation.set(-0.46, 0, 0.62);
        this.leftFore.rotation.set(-0.62, 0, 0);
        this.rightFore.rotation.set(-0.62, 0, 0);
      }

      // TRUE ANGLE BISECTOR: bisect rays from ball to left post (-3.66, goalZ) and right post (+3.66, goalZ)!
      const lDx = -GOAL.HALF_WIDTH - bx;
      const lDz = goalZ - bz;
      const rDx = GOAL.HALF_WIDTH - bx;
      const rDz = goalZ - bz;
      const lLen = Math.hypot(lDx, lDz) || 1;
      const rLen = Math.hypot(rDx, rDz) || 1;
      const bisX = -(lDx / lLen + rDx / rLen);
      const bisZ = -(lDz / lLen + rDz / rLen);
      const bisLen = Math.hypot(bisX, bisZ) || 1;

      const isClose1v1 = distGoal < 18 && Math.abs(bx) < 16;
      const outDist = isClose1v1
        ? Math.min(4.4, Math.max(1.1, 4.9 - distGoal * 0.23))
        : Math.max(0.85, Math.min(2.2, 3.0 - distGoal * 0.04));

      let targetX = (bisX / bisLen) * outDist * 1.15;
      if (Math.abs(bx) > 5.0 && distGoal < 24) {
        const nearPostX = Math.sign(bx) * (GOAL.HALF_WIDTH - 0.58);
        const wideBias = Math.min(0.65, (Math.abs(bx) - 5.0) / 14);
        targetX = targetX * (1 - wideBias * 0.55) + nearPostX * (wideBias * 0.55);
      }
      targetX = Math.max(-GOAL.HALF_WIDTH + 0.52, Math.min(GOAL.HALF_WIDTH - 0.52, targetX));
      let targetZ = goalZ + outward * outDist;

      // 1v1 Rush Out: charge aggressively at attacker inside the box OR sweep loose rolling balls!
      const ballSpd = Math.hypot(ball.vel.x, ball.vel.z);
      if (ctx.ballCarrier && ctx.possession !== this.slot.team && distGoal < 12.5 && Math.abs(bx) < 11.5) {
        targetX = bx;
        targetZ = bz + (goalZ - bz) * 0.22;
      } else if (!ctx.ballCarrier && distGoal < 13.0 && Math.abs(bx) < 12 && ballSpd < 7.0 && ball.pos.y < 1.35) {
        targetX = Math.max(-GOAL.HALF_WIDTH - 2.5, Math.min(GOAL.HALF_WIDTH + 2.5, bx));
        targetZ = bz;
      }

      let moveSpeed = isClose1v1 ? 5.0 + gkSkill * 1.0 : 4.2 + gkSkill * 1.0;

      if (towardMyGoal && distGoal < 42) {
        // Fresh shot/deflection always resets human reaction timer (never pre-reacts off a cross!)
        if (Math.abs(ball.lastKickTime - this.gkLastKickTime) > 0.05) {
          this.gkLastKickTime = ball.lastKickTime;
          this.gkReactionTimer = 0;
        }
        const distZ = Math.abs(bz - lineZ);
        const isCurvedShot = Math.abs(ball.spin.y) > 3.2;
        const isCloseQuick = distGoal < 13.5 && ball.lastKickWasShot;
        const isHomeGk = this.slot.team === 'home';
        const reactDelay =
          Math.max(0.12, 0.24 - gkSkill * 0.11) +
          (isCurvedShot ? (distGoal > 16 ? 0.01 : 0.04) : 0) +
          (isCloseQuick ? 0.08 : 0) +
          (isHomeGk ? 0.07 : 0);
        if (this.gkReactionTimer < reactDelay) {
          this.gkReactionTimer += dt;
        }
        const reacted = this.gkReactionTimer >= reactDelay;
        const vz = Math.abs(ball.vel.z);
        const tHit = distZ / Math.max(1, vz);
        // Strong curve tracking on long-range finesse shots (>16m) so keepers command the box!
        const spinReadFactor = distGoal > 16 ? 0.72 : 0.34;
        const spinShiftX = ball.spin.y * 0.014 * Math.min(1.6, tHit * tHit) * ball.vel.z * spinReadFactor;
        const predX = ball.pos.x + ball.vel.x * tHit + spinShiftX;
        const predY = Math.max(0.2, ball.pos.y + ball.vel.y * tHit - 0.5 * BALL.GRAVITY * tHit * tHit);

        if (reacted && tHit > 0 && tHit < 2.4 && Math.abs(predX) <= GOAL.HALF_WIDTH + 1.8) {
          targetX = Math.max(-GOAL.HALF_WIDTH + 0.55, Math.min(GOAL.HALF_WIDTH - 0.55, predX));
          moveSpeed = (distGoal > 16 ? 6.2 : 5.5) + gkSkill * 1.4;
        }

        if (reacted && tHit > 0 && tHit < 0.94 && Math.abs(predX) <= GOAL.HALF_WIDTH + 0.6 && predY <= GOAL.HEIGHT + 0.75) {
          const curveError = Math.min(distGoal > 16 ? 0.28 : 0.42, Math.abs(ball.spin.y) * 0.04);
          const homeGkNerf = this.slot.team === 'home' ? 0.2 : 0;
          const mistake = (Math.random() - 0.5) * ((0.44 - gkSkill * 0.18) + curveError + homeGkNerf);
          this.diveTargetX = Math.max(-GOAL.HALF_WIDTH + 0.55, Math.min(GOAL.HALF_WIDTH - 0.55, predX + mistake));
          this.diveTargetY = predY;
          const dGoal = this.diveTargetX - this.pos.x;
          if (Math.abs(dGoal) > 0.36) {
            this.diveDir = dGoal > 0 ? 1 : -1;
            this.diveKind = predY < 0.72 ? 'low' : predY > 1.55 ? 'high' : 'mid';
            this.diveTimer = 0.56;
          }
        }
      } else {
        this.gkReactionTimer = 0;
      }

      const dx = targetX - this.pos.x;
      const dz = targetZ - this.pos.z;
      const stepDist = Math.hypot(dx, dz);
      if (stepDist > 0.04) {
        const step = Math.min(stepDist, moveSpeed * dt);
        this.pos.x += (dx / stepDist) * step;
        this.pos.z += (dz / stepDist) * step;
        if (!this.gkSpreadActive) {
          this.strideTime += dt * 3.8;
          const shuf = Math.sin(this.strideTime * Math.PI * 2) * 0.14;
          this.leftLeg.rotation.z = -0.18 + shuf * 0.3;
          this.rightLeg.rotation.z = 0.18 - shuf * 0.3;
          this.body.position.y = -0.02 + Math.abs(shuf) * 0.08;
        }
      }
    }

    this.group.position.copy(this.pos);
    if (this.diveTimer <= 0) {
      this.group.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
    }

    // Strong athletic save hitbox: rewards placement into top corners & blistering power!
    const dx = ball.pos.x - this.pos.x;
    const dz = ball.pos.z - this.pos.z;
    const impactSpeed = ball.vel.length();
    const movingAway = this.slot.team === 'home' ? ball.vel.z < -1.5 : ball.vel.z > 1.5;
    const powerSlip = impactSpeed > 28 ? 0.14 : 0;
    const reachX = Math.max(
      0.56,
      (this.diveTimer > 0
        ? 1.12 + gkSkill * 0.24
        : this.gkSpreadActive
          ? 1.04 + gkSkill * 0.16
          : 0.66 + gkSkill * 0.12) - powerSlip
    );
    const reachY = this.diveTimer > 0 ? 2.18 + gkSkill * 0.16 : 1.92 + gkSkill * 0.1;
    if (!movingAway && this.actionCooldown <= 0 && Math.abs(dx) <= reachX && Math.abs(dz) <= 0.85 && ball.pos.y <= reachY) {
      const myTeam = this.slot.team === 'home' ? ctx.homePlayers : ctx.awayPlayers;
      const roll = Math.random();
      const speedScale = Math.max(0.75, Math.min(1.25, impactSpeed / 22));
      const baseSide = dx !== 0 ? Math.sign(dx) : Math.random() < 0.5 ? 1 : -1;
      // Vary parry side: sometimes matches impact side, sometimes crosses back or deflects opposite
      const parrySide =
        this.diveTimer > 0 && Math.random() < 0.35
          ? this.diveDir >= 0 ? 1 : -1
          : Math.random() < 0.32
            ? -baseSide
            : baseSide;

      if (roll < 0.28) {
        // Short spill / second ball dropped into the box with varied horizontal angle
        const spillX = (Math.random() - 0.5) * 1.1;
        const spillZ = outward * (0.65 + Math.random() * 0.35);
        const spillSpeed = (7.5 + Math.random() * 6.5) * speedScale;
        const spillLift = 1.6 + Math.random() * 2.2;
        ball.kick(spillX, spillZ, spillSpeed, spillLift, ball.pos, false, ctx.elapsedTotal, (Math.random() - 0.5) * 1.2);
      } else if (roll < 0.58) {
        // Angled parry/punch to either side (not locked strictly to dx sign)
        const clearX = parrySide * (0.35 + Math.random() * 0.85);
        const clearZ = outward * (0.45 + Math.random() * 0.55);
        const clearSpeed = (12.5 + Math.random() * 10.5) * speedScale;
        const clearLift = 2.4 + Math.random() * 3.2;
        ball.kick(clearX, clearZ, clearSpeed, clearLift, ball.pos, false, ctx.elapsedTotal, (Math.random() - 0.5) * 1.8);
      } else if (roll < 0.84) {
        // Controlled parry toward a random open DF/MF (not always the single widest player)
        const candidates = myTeam
          .filter((p) => p.slot.role === 'DF' || p.slot.role === 'MF')
          .sort((a, b) => Math.abs(b.pos.x) - Math.abs(a.pos.x))
          .slice(0, 4);
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        if (target) {
          const px = target.pos.x - ball.pos.x + (Math.random() - 0.5) * 5.0;
          const pz = target.pos.z - ball.pos.z + (Math.random() - 0.5) * 4.0;
          const pd = Math.hypot(px, pz) || 1;
          const passSpeed = (14.5 + Math.random() * 8.5) * speedScale;
          const passLift = 1.8 + Math.random() * 2.0;
          ball.kick(px / pd, pz / pd, passSpeed, passLift, ball.pos, false, ctx.elapsedTotal, 0);
        } else {
          const clearX = parrySide * (0.3 + Math.random() * 0.7);
          ball.kick(clearX, outward, 14 + Math.random() * 8, 2.5 + Math.random() * 2.8, ball.pos, false, ctx.elapsedTotal, 0);
        }
      } else {
        // High tipped deflection / looping rebound
        const highX = (Math.random() - 0.5) * 1.4;
        const highZ = outward * (0.4 + Math.random() * 0.6);
        const highSpeed = (9.5 + Math.random() * 7.5) * speedScale;
        const highLift = 4.6 + Math.random() * 2.8;
        ball.kick(highX, highZ, highSpeed, highLift, ball.pos, false, ctx.elapsedTotal, (Math.random() - 0.5) * 1.4);
      }
      this.actionCooldown = 0.72;
      this.gkReactionTimer = 0;
      return { kind: 'save', team: this.slot.team, speed: Math.max(16, impactSpeed) };
    }

    return null;
  }
}
