const KANNADA_RE = /[\u0C80-\u0CFF]/

const PRODUCT_PHRASES: Array<[RegExp, string]> = [
  [/\bsona masoori\b/gi, 'ಸೋನಾ ಮಸೂರಿ'],
  [/\bwheat flour\b/gi, 'ಗೋಧಿ ಹಿಟ್ಟು'],
  [/\btoor dal\b/gi, 'ತೊಗರಿ ಬೇಳೆ'],
  [/\bmoong dal\b/gi, 'ಹೆಸರು ಬೇಳೆ'],
  [/\bchana dal\b/gi, 'ಕಡಲೆ ಬೇಳೆ'],
  [/\burad dal\b/gi, 'ಉದ್ದಿನ ಬೇಳೆ'],
  [/\bsunflower oil\b/gi, 'ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ'],
  [/\bcooking oil\b/gi, 'ಅಡುಗೆ ಎಣ್ಣೆ'],
  [/\bchilli powder\b/gi, 'ಮೆಣಸಿನ ಪುಡಿ'],
  [/\bcold drink\b/gi, 'ಕೋಲ್ಡ್ ಡ್ರಿಂಕ್'],
  [/\bsurf excel\b/gi, 'ಸರ್ಫ್ ಎಕ್ಸೆಲ್'],
  [/\bred label\b/gi, 'ರೆಡ್ ಲೇಬಲ್'],
  [/\btaj mahal\b/gi, 'ತಾಜ್ ಮಹಲ್'],
  [/\bparle-g\b/gi, 'ಪಾರ್ಲೆ-ಜಿ'],
]

const PRODUCT_WORDS: Record<string, string> = {
  basmati: 'ಬಾಸ್ಮತಿ',
  rice: 'ಅಕ್ಕಿ',
  atta: 'ಗೋಧಿ ಹಿಟ್ಟು',
  maida: 'ಮೈದಾ',
  rava: 'ರವೆ',
  sooji: 'ರವೆ',
  sugar: 'ಸಕ್ಕರೆ',
  jaggery: 'ಬೆಲ್ಲ',
  salt: 'ಉಪ್ಪು',
  dal: 'ಬೇಳೆ',
  oil: 'ಎಣ್ಣೆ',
  ghee: 'ತುಪ್ಪ',
  milk: 'ಹಾಲು',
  curd: 'ಮೊಸರು',
  paneer: 'ಪನೀರ್',
  butter: 'ಬೆಣ್ಣೆ',
  tea: 'ಚಹಾ ಪುಡಿ',
  chai: 'ಚಹಾ ಪುಡಿ',
  coffee: 'ಕಾಫಿ',
  biscuit: 'ಬಿಸ್ಕತ್ತು',
  biscuits: 'ಬಿಸ್ಕತ್ತು',
  soap: 'ಸಾಬೂನು',
  detergent: 'ಡಿಟರ್ಜೆಂಟ್',
  surf: 'ಡಿಟರ್ಜೆಂಟ್',
  shampoo: 'ಶಾಂಪೂ',
  toothpaste: 'ಟೂತ್‌ಪೇಸ್ಟ್',
  masala: 'ಮಸಾಲೆ',
  turmeric: 'ಅರಿಶಿನ',
  haldi: 'ಅರಿಶಿನ',
  jeera: 'ಜೀರಿಗೆ',
  cumin: 'ಜೀರಿಗೆ',
  onion: 'ಈರುಳ್ಳಿ',
  potato: 'ಆಲೂಗಡ್ಡೆ',
  tomato: 'ಟೊಮೆಟೊ',
  bread: 'ಬ್ರೆಡ್',
  eggs: 'ಮೊಟ್ಟೆ',
  noodles: 'ಮ್ಯಾಗಿ ನೂಡಲ್ಸ್',
  maggi: 'ಮ್ಯಾಗಿ ನೂಡಲ್ಸ್',
  tata: 'ಟಾಟಾ',
  amul: 'ಅಮೂಲ್',
  aashirvaad: 'ಆಶೀರ್ವಾದ್',
  fortune: 'ಫಾರ್ಚೂನ್',
  parle: 'ಪಾರ್ಲೆ',
  britannia: 'ಬ್ರಿಟಾನಿಯಾ',
  colgate: 'ಕೋಲ್ಗೇಟ್',
  lifebuoy: 'ಲೈಫ್‌ಬಾಯ್',
  dove: 'ಡವ್',
  dabur: 'ಡಾಬರ್',
  patanjali: 'ಪತಂಜಲಿ',
  haldiram: 'ಹಲ್ದಿರಾಮ್',
  nestle: 'ನೆಸ್ಲೆ',
  nandini: 'ನಂದಿನಿ',
  mtr: 'ಎಂಟಿಆರ್',
}

const CATEGORY_MAP: Record<string, string> = {
  'grains & dal': 'ಧಾನ್ಯ ಮತ್ತು ಬೇಳೆ',
  'oil & ghee': 'ಎಣ್ಣೆ ಮತ್ತು ತುಪ್ಪ',
  'dairy & tea': 'ಹಾಲು ಮತ್ತು ಚಹಾ',
  'spices & masala': 'ಮಸಾಲೆ ಪದಾರ್ಥ',
  'snacks & biscuits': 'ತಿಂಡಿ ಮತ್ತು ಬಿಸ್ಕತ್ತು',
  'soap & home': 'ಸಾಬೂನು ಮತ್ತು ಮನೆ',
  grains: 'ಧಾನ್ಯಗಳು',
  pulses: 'ಬೇಳೆಕಾಳುಗಳು',
  dairy: 'ಹಾಲಿನ ಉತ್ಪನ್ನಗಳು',
  spices: 'ಮಸಾಲೆ ಪದಾರ್ಥಗಳು',
  snacks: 'ತಿಂಡಿಗಳು',
  beverages: 'ಪಾನೀಯಗಳು',
  'personal care': 'ವೈಯಕ್ತಿಕ ಆರೈಕೆ',
  household: 'ಗೃಹೋಪಯೋಗಿ',
  general: 'ಸಾಮಾನ್ಯ',
}

const UNIT_MAP: Record<string, string> = {
  kg: 'ಕೆಜಿ',
  gm: 'ಗ್ರಾಂ',
  g: 'ಗ್ರಾಂ',
  ltr: 'ಲೀಟರ್',
  l: 'ಲೀಟರ್',
  ml: 'ಮಿಲಿ',
  pcs: 'ಪೀಸ್',
  pc: 'ಪೀಸ್',
  pkt: 'ಪ್ಯಾಕೆಟ್',
  pack: 'ಪ್ಯಾಕೆಟ್',
  box: 'ಬಾಕ್ಸ್',
  bottle: 'ಬಾಟಲ್',
  unit: 'ಪೀಸ್',
}

const INDEP_VOWELS: Array<[string, string]> = [
  ['aa', 'ಆ'],
  ['ai', 'ಐ'],
  ['au', 'ಔ'],
  ['ee', 'ಈ'],
  ['oo', 'ಊ'],
  ['a', 'ಅ'],
  ['i', 'ಇ'],
  ['u', 'ಉ'],
  ['e', 'ಎ'],
  ['o', 'ಒ'],
]

const MATRAS: Array<[string, string]> = [
  ['aa', 'ಾ'],
  ['ai', 'ೈ'],
  ['au', 'ೌ'],
  ['ee', 'ೀ'],
  ['oo', 'ೂ'],
  ['i', 'ಿ'],
  ['u', 'ು'],
  ['e', 'ೇ'],
  ['o', 'ೋ'],
]

const CONSONANTS: Array<[string, string]> = [
  ['ksh', 'ಕ್ಷ'],
  ['gya', 'ಜ್ಞ'],
  ['chh', 'ಛ'],
  ['sh', 'ಶ'],
  ['ch', 'ಚ'],
  ['th', 'ಥ'],
  ['dh', 'ಧ'],
  ['bh', 'ಭ'],
  ['ph', 'ಫ'],
  ['kh', 'ಖ'],
  ['gh', 'ಘ'],
  ['jh', 'ಝ'],
  ['ng', 'ಂಗ'],
  ['nj', 'ಂಜ'],
  ['k', 'ಕ'],
  ['g', 'ಗ'],
  ['j', 'ಜ'],
  ['t', 'ತ'],
  ['d', 'ದ'],
  ['n', 'ನ'],
  ['p', 'ಪ'],
  ['f', 'ಫ'],
  ['b', 'ಬ'],
  ['m', 'ಮ'],
  ['y', 'ಯ'],
  ['r', 'ರ'],
  ['l', 'ಲ'],
  ['v', 'ವ'],
  ['w', 'ವ'],
  ['s', 'ಸ'],
  ['h', 'ಹ'],
  ['c', 'ಕ'],
  ['q', 'ಕ'],
  ['x', 'ಕ್ಸ್'],
  ['z', 'ಜ'],
]

function matchPrefix(str: string, idx: number, table: Array<[string, string]>): [string, string] | null {
  for (const [lat, kn] of table) {
    if (str.startsWith(lat, idx)) return [lat, kn]
  }
  return null
}

function isVowelChar(ch: string | undefined): boolean {
  return ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u'
}

export function transliterateWordToKannada(word: string): string {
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
        out += 'ಂ'
        i += 1
        continue
      }
    }

    const cMatch = matchPrefix(lower, i, CONSONANTS)
    if (cMatch) {
      out += cMatch[1]
      i += cMatch[0].length
      prevWasVowel = false

      if (i >= lower.length) {
        out += '್'
        break
      }

      const mMatch = matchPrefix(lower, i, MATRAS)
      if (mMatch) {
        out += mMatch[1]
        i += mMatch[0].length
        prevWasVowel = true
      } else if (lower[i] === 'a') {
        if (i + 1 === lower.length) {
          out += 'ಾ'
        }
        i += 1
        prevWasVowel = true
      } else if (matchPrefix(lower, i, CONSONANTS)) {
        out += '್'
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

export function localizePersonNameKn(name: string): string {
  if (!name || KANNADA_RE.test(name)) return name
  return name.replace(/[A-Za-z]+/g, (word) => transliterateWordToKannada(word))
}

export function localizeProductNameKn(text: string): string {
  if (!text || KANNADA_RE.test(text)) return text
  let result = text
  for (const [pattern, replacement] of PRODUCT_PHRASES) {
    result = result.replace(pattern, replacement)
  }
  return result.replace(/[A-Za-z]+/g, (word) => {
    const mapped = PRODUCT_WORDS[word.toLowerCase()]
    return mapped ?? transliterateWordToKannada(word)
  })
}

export function localizeCategoryKn(cat: string): string {
  if (!cat || KANNADA_RE.test(cat)) return cat
  return CATEGORY_MAP[cat.trim().toLowerCase()] ?? localizeProductNameKn(cat)
}

export function localizeUnitKn(unit: string): string {
  if (!unit || KANNADA_RE.test(unit)) return unit
  return UNIT_MAP[unit.trim().toLowerCase()] ?? transliterateWordToKannada(unit)
}

