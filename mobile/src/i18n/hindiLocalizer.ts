import type { AppLanguage } from './translations'

const DEVANAGARI_RE = /[\u0900-\u097F]/

const PRODUCT_PHRASES: Array<[RegExp, string]> = [
  [/\bsona masoori\b/gi, 'सोना मसूरी'],
  [/\bwheat flour\b/gi, 'आटा'],
  [/\btoor dal\b/gi, 'तूर दाल'],
  [/\bmoong dal\b/gi, 'मूंग दाल'],
  [/\bchana dal\b/gi, 'चना दाल'],
  [/\burad dal\b/gi, 'उड़द दाल'],
  [/\bsunflower oil\b/gi, 'सनफ्लावर तेल'],
  [/\bcooking oil\b/gi, 'खाना पकाने का तेल'],
  [/\bchilli powder\b/gi, 'मिर्च पाउडर'],
  [/\bcold drink\b/gi, 'कोल्ड ड्रिंक'],
  [/\bsurf excel\b/gi, 'सर्फ एक्सेल'],
  [/\bred label\b/gi, 'रेड लेबल'],
  [/\btaj mahal\b/gi, 'ताजमहल'],
  [/\bparle-g\b/gi, 'पारले-जी'],
]

const PRODUCT_WORDS: Record<string, string> = {
  basmati: 'बासमती',
  rice: 'चावल',
  atta: 'आटा',
  maida: 'मैदा',
  rava: 'सूजी',
  sooji: 'सूजी',
  sugar: 'चीनी',
  jaggery: 'गुड़',
  salt: 'नमक',
  dal: 'दाल',
  oil: 'तेल',
  ghee: 'घी',
  milk: 'दूध',
  curd: 'दही',
  paneer: 'पनीर',
  butter: 'मक्खन',
  tea: 'चाय',
  chai: 'चाय',
  coffee: 'कॉफी',
  biscuit: 'बिस्किट',
  biscuits: 'बिस्किट',
  soap: 'साबुन',
  detergent: 'डिटर्जेंट',
  surf: 'डिटर्जेंट',
  shampoo: 'शैम्पू',
  toothpaste: 'टूथपेस्ट',
  masala: 'मसाला',
  turmeric: 'हल्दी',
  haldi: 'हल्दी',
  jeera: 'जीरा',
  cumin: 'जीरा',
  onion: 'प्याज',
  potato: 'आलू',
  tomato: 'टमाटर',
  bread: 'ब्रेड',
  eggs: 'अंडे',
  noodles: 'मैगी नूडल्स',
  maggi: 'मैगी नूडल्स',
  tata: 'टाटा',
  amul: 'अमूल',
  aashirvaad: 'आशीर्वाद',
  fortune: 'फॉर्च्यून',
  parle: 'पारले',
  britannia: 'ब्रिटानिया',
  colgate: 'कोलगेट',
  lifebuoy: 'लाइफबॉय',
  dove: 'डव',
  dabur: 'डाबर',
  patanjali: 'पतंजलि',
  haldiram: 'हल्दीराम',
  nestle: 'नेस्ले',
}

const CATEGORY_MAP: Record<string, string> = {
  'grains & dal': 'अनाज व दाल',
  'oil & ghee': 'तेल व घी',
  'dairy & tea': 'डेयरी व चाय',
  'spices & masala': 'मसाले',
  'snacks & biscuits': 'नाश्ता व बिस्किट',
  'soap & home': 'साबुन व घरेलू',
  grains: 'अनाज',
  pulses: 'दालें',
  dairy: 'डेयरी',
  spices: 'मसाले',
  snacks: 'नाश्ता',
  beverages: 'पेय',
  'personal care': 'पर्सनल केयर',
  household: 'घरेलू सामान',
  general: 'सामान्य',
}

const UNIT_MAP: Record<string, string> = {
  kg: 'किलो',
  gm: 'ग्राम',
  g: 'ग्राम',
  ltr: 'लीटर',
  l: 'लीटर',
  ml: 'मिली',
  pcs: 'पीस',
  pc: 'पीस',
  pkt: 'पैकेट',
  pack: 'पैकेट',
  box: 'डिब्बा',
  bottle: 'बोतल',
  unit: 'पीस',
}

const INDEP_VOWELS: Array<[string, string]> = [
  ['aa', 'आ'],
  ['ai', 'ऐ'],
  ['au', 'औ'],
  ['ee', 'ई'],
  ['oo', 'ऊ'],
  ['a', 'अ'],
  ['i', 'इ'],
  ['u', 'उ'],
  ['e', 'ए'],
  ['o', 'ओ'],
]

const MATRAS: Array<[string, string]> = [
  ['aa', 'ा'],
  ['ai', 'ै'],
  ['au', 'ौ'],
  ['ee', 'ी'],
  ['oo', 'ू'],
  ['i', 'ि'],
  ['u', 'ु'],
  ['e', 'े'],
  ['o', 'ो'],
]

const CONSONANTS: Array<[string, string]> = [
  ['ksh', 'क्ष'],
  ['gya', 'ज्ञ'],
  ['chh', 'छ'],
  ['sh', 'श'],
  ['ch', 'च'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['bh', 'भ'],
  ['ph', 'फ'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['jh', 'झ'],
  ['ng', 'ंग'],
  ['nj', 'ंज'],
  ['k', 'क'],
  ['g', 'ग'],
  ['j', 'ज'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['c', 'क'],
  ['q', 'क'],
  ['x', 'क्स'],
  ['z', 'ज़'],
]

function matchPrefix(str: string, idx: number, table: Array<[string, string]>): [string, string] | null {
  for (const [lat, dev] of table) {
    if (str.startsWith(lat, idx)) return [lat, dev]
  }
  return null
}

function isVowelChar(ch: string | undefined): boolean {
  return ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u'
}

export function transliterateWordToHindi(word: string): string {
  const lower = word.toLowerCase()
  if (!/^[a-z]+$/.test(lower)) return word

  let out = ''
  let i = 0
  let prevWasVowel = true

  while (i < lower.length) {
    if (prevWasVowel) {
      const vMatch = matchPrefix(lower, i, INDEP_VOWELS)
      if (vMatch) {
        out += vMatch[1]
        i += vMatch[0].length
        prevWasVowel = true
        continue
      }
    }

    if ((lower[i] === 'n' || lower[i] === 'm') && i > 0 && i + 1 < lower.length && !isVowelChar(lower[i + 1])) {
      const nextCons = matchPrefix(lower, i + 1, CONSONANTS)
      if (nextCons && !prevWasVowel) {
        out += 'ं'
        i += 1
        continue
      }
    }

    const cMatch = matchPrefix(lower, i, CONSONANTS)
    if (cMatch) {
      out += cMatch[1]
      i += cMatch[0].length
      prevWasVowel = false

      if (i >= lower.length) break

      const mMatch = matchPrefix(lower, i, MATRAS)
      if (mMatch) {
        out += mMatch[1]
        i += mMatch[0].length
        prevWasVowel = true
      } else if (lower[i] === 'a') {
        if (i + 1 === lower.length) {
          out += 'ा'
        }
        i += 1
        prevWasVowel = true
      } else if (matchPrefix(lower, i, CONSONANTS)) {
        out += '्'
      }
      continue
    }

    const fallbackV = matchPrefix(lower, i, INDEP_VOWELS)
    if (fallbackV) {
      out += fallbackV[1]
      i += fallbackV[0].length
      prevWasVowel = true
      continue
    }

    out += lower[i]
    i += 1
  }

  return out
}

export function localizePersonName(name: string, lang: AppLanguage): string {
  if (lang !== 'hi' || !name || DEVANAGARI_RE.test(name)) return name
  return name.replace(/[A-Za-z]+/g, (word) => transliterateWordToHindi(word))
}

export function localizeProductName(text: string, lang: AppLanguage): string {
  if (lang !== 'hi' || !text || DEVANAGARI_RE.test(text)) return text
  let result = text
  for (const [pattern, replacement] of PRODUCT_PHRASES) {
    result = result.replace(pattern, replacement)
  }
  return result.replace(/[A-Za-z]+/g, (word) => {
    const mapped = PRODUCT_WORDS[word.toLowerCase()]
    return mapped ?? transliterateWordToHindi(word)
  })
}

export function localizeCategory(cat: string, lang: AppLanguage): string {
  if (lang !== 'hi' || !cat || DEVANAGARI_RE.test(cat)) return cat
  return CATEGORY_MAP[cat.trim().toLowerCase()] ?? localizeProductName(cat, lang)
}

export function localizeUnit(unit: string, lang: AppLanguage): string {
  if (lang !== 'hi' || !unit || DEVANAGARI_RE.test(unit)) return unit
  return UNIT_MAP[unit.trim().toLowerCase()] ?? transliterateWordToHindi(unit)
}

