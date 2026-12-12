import { useCallback, useEffect, useRef, useState } from 'react'
import { requireOptionalNativeModule } from 'expo-modules-core'
import { localizePersonName, localizeProductName } from '../../i18n/hindiLocalizer'
import { localizePersonNameKn, localizeProductNameKn } from '../../i18n/kannadaLocalizer'
import type { Customer, Product } from '../../types/contract'

export interface ParsedVoiceLineItem {
  productId: string
  productName: string
  qty: number
  unitPrice: number
  stockQty: number
  confidence: 'exact' | 'fuzzy'
}

export interface ParsedVoiceResult {
  rawTranscript: string
  intent: 'CREDIT_SALE' | 'CASH_PAYMENT'
  matchedCustomer: Customer | null
  customerAlternatives: Customer[]
  cashAmount: number | null
  items: ParsedVoiceLineItem[]
  unmatchedTokens: string[]
}

interface SpeechModuleLike {
  requestPermissionsAsync?: () => Promise<{ granted?: boolean }>
  start?: (opts: Record<string, unknown>) => void
  stop?: () => void
  addListener?: (
    event: string,
    cb: (ev: Record<string, unknown>) => void,
  ) => { remove?: () => void }
}

function getSpeechModule(): SpeechModuleLike | null {
  if (!requireOptionalNativeModule('ExpoSpeechRecognition')) {
    return null
  }
  try {
    const mod = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule?: SpeechModuleLike
    }
    return mod?.ExpoSpeechRecognitionModule?.start ? mod.ExpoSpeechRecognitionModule : null
  } catch {
    return null
  }
}

const UNAVAILABLE_MSG = 'Native mic needs APK rebuild — type or use keyboard mic below'

export type SpeechLocale = 'en-IN' | 'kn-IN' | 'hi-IN'

export function useEnglishSpeechRecognizer(
  contextualHints: string[],
  speechLocale: SpeechLocale = 'en-IN',
) {
  const modRef = useRef<SpeechModuleLike | null>(getSpeechModule())
  const [isAvailable] = useState<boolean>(() => Boolean(modRef.current))
  const [isListening, setIsListening] = useState(false)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [finalTranscript, setFinalTranscript] = useState('')
  const [error, setError] = useState<string | null>(() =>
    modRef.current ? null : UNAVAILABLE_MSG,
  )

  useEffect(() => {
    const mod = modRef.current
    if (!mod?.addListener) return

    const subs = [
      mod.addListener('start', () => {
        setIsListening(true)
        setError(null)
      }),
      mod.addListener('end', () => {
        setIsListening(false)
      }),
      mod.addListener('result', (ev) => {
        const results = ev.results as Array<{ transcript?: string }> | undefined
        const text = results?.[0]?.transcript ?? String(ev.transcript ?? '')
        if (!text) return
        if (ev.isFinal) {
          setFinalTranscript((prev) => (prev ? `${prev} ${text}`.trim() : text))
          setInterimTranscript('')
        } else {
          setInterimTranscript(text)
        }
      }),
      mod.addListener('error', (ev) => {
        setIsListening(false)
        setError(String(ev.message || ev.error || UNAVAILABLE_MSG))
      }),
    ]

    return () => {
      for (const s of subs) s?.remove?.()
    }
  }, [])

  const startListening = useCallback(async () => {
    const mod = modRef.current
    if (!mod?.start) {
      setError(UNAVAILABLE_MSG)
      return
    }
    try {
      if (mod.requestPermissionsAsync) {
        const perm = await mod.requestPermissionsAsync()
        if (!perm?.granted) {
          setError('Microphone permission denied.')
          return
        }
      }
      setError(null)
      setInterimTranscript('')
      mod.start({
        lang: speechLocale,
        interimResults: true,
        requiresOnDeviceRecognition: true,
        addsPunctuation: false,
        contextualStrings: contextualHints.slice(0, 100),
      })
    } catch {
      setIsListening(false)
      setError(UNAVAILABLE_MSG)
    }
  }, [contextualHints, speechLocale])

  const stopListening = useCallback(() => {
    try {
      modRef.current?.stop?.()
    } catch {
      setIsListening(false)
    }
    setIsListening(false)
  }, [])

  const resetTranscript = useCallback(() => {
    setInterimTranscript('')
    setFinalTranscript('')
    setError(modRef.current ? null : UNAVAILABLE_MSG)
  }, [])

  return {
    isAvailable,
    isListening,
    interimTranscript,
    finalTranscript,
    error,
    startListening,
    stopListening,
    resetTranscript,
  }
}

export const useLocalSpeechRecognizer = useEnglishSpeechRecognizer

const HINGLISH_TO_HINDI: Record<string, string> = {
  ek: 'एक',
  do: 'दो',
  teen: 'तीन',
  char: 'चार',
  panch: 'पांच',
  che: 'छह',
  saat: 'सात',
  aath: 'आठ',
  nau: 'नौ',
  das: 'दस',
  aadha: 'आधा',
  darjan: 'दर्जन',
  one: 'एक',
  two: 'दो',
  three: 'तीन',
  four: 'चार',
  five: 'पांच',
  six: 'छह',
  seven: 'सात',
  eight: 'आठ',
  nine: 'नौ',
  ten: 'दस',
  half: 'आधा',
  dozen: 'दर्जन',
  paid: 'जमा',
  cash: 'नकद',
  received: 'जमा',
  payment: 'भुगतान',
  jama: 'जमा',
  deposit: 'जमा',
  nakad: 'नकद',
  diya: 'दिया',
  aur: 'और',
  and: 'और',
  ka: 'का',
  ki: 'की',
  ke: 'के',
  rupaye: 'रुपये',
  rupees: 'रुपये',
  rupee: 'रुपये',
  rs: 'रुपये',
  chawal: 'चावल',
  tel: 'तेल',
  cheeni: 'चीनी',
  namak: 'नमक',
  doodh: 'दूध',
  dahi: 'दही',
  sabun: 'साबुन',
}

export function toHindiTranscript(text: string): string {
  if (!text) return text
  return text.replace(/[A-Za-z]+/g, (word) => {
    const mapped = HINGLISH_TO_HINDI[word.toLowerCase()]
    return mapped ?? localizeProductName(word, 'hi')
  })
}

const KANGLISH_TO_KANNADA: Record<string, string> = {
  ondu: 'ಒಂದು',
  eradu: 'ಎರಡು',
  mooru: 'ಮೂರು',
  nalku: 'ನಾಲ್ಕು',
  aidu: 'ಐದು',
  aaru: 'ಆರು',
  elu: 'ಏಳು',
  entu: 'ಎಂಟು',
  ombattu: 'ಒಂಬತ್ತು',
  hattu: 'ಹತ್ತು',
  ardha: 'ಅರ್ಧ',
  one: 'ಒಂದು',
  two: 'ಎರಡು',
  three: 'ಮೂರು',
  four: 'ನಾಲ್ಕು',
  five: 'ಐದು',
  six: 'ಆರು',
  seven: 'ಏಳು',
  eight: 'ಎಂಟು',
  nine: 'ಒಂಬತ್ತು',
  ten: 'ಹತ್ತು',
  half: 'ಅರ್ಧ',
  dozen: 'ಡಜನ್',
  paid: 'ಜಮಾ',
  cash: 'ನಗದು',
  received: 'ಜಮಾ',
  payment: 'ಪಾವತಿ',
  jama: 'ಜಮಾ',
  nagadu: 'ನಗದು',
  kottaru: 'ಕೊಟ್ಟರು',
  mattuu: 'ಮತ್ತು',
  and: 'ಮತ್ತು',
  rupayi: 'ರೂಪಾಯಿ',
  rupees: 'ರೂಪಾಯಿ',
  rupee: 'ರೂಪಾಯಿ',
  rs: 'ರೂಪಾಯಿ',
  akki: 'ಅಕ್ಕಿ',
  enne: 'ಎಣ್ಣೆ',
  bele: 'ಬೇಳೆ',
  sakkare: 'ಸಕ್ಕರೆ',
  uppu: 'ಉಪ್ಪು',
  haalu: 'ಹಾಲು',
  mosaru: 'ಮೊಸರು',
  tuppa: 'ತುಪ್ಪ',
}

export function toKannadaDisplayTranscript(text: string): string {
  if (!text) return text
  return text.replace(/[A-Za-z]+/g, (word) => {
    const mapped = KANGLISH_TO_KANNADA[word.toLowerCase()]
    return mapped ?? localizeProductNameKn(word)
  })
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
  '೦': '0',
  '೧': '1',
  '೨': '2',
  '೩': '3',
  '೪': '4',
  '೫': '5',
  '೬': '6',
  '೭': '7',
  '೮': '8',
  '೯': '9',
}

const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  half: '0.5',
  dozen: '12',
  ಒಂದು: '1',
  ondu: '1',
  ಎರಡು: '2',
  eradu: '2',
  ಮೂರು: '3',
  mooru: '3',
  ನಾಲ್ಕು: '4',
  nalku: '4',
  ಐದು: '5',
  aidu: '5',
  ಆರು: '6',
  aaru: '6',
  ಏಳು: '7',
  elu: '7',
  ಎಂಟು: '8',
  entu: '8',
  ಒಂಬತ್ತು: '9',
  ombattu: '9',
  ಹತ್ತು: '10',
  hattu: '10',
  ಅರ್ಧ: '0.5',
  ardha: '0.5',
  ಡಜನ್: '12',
  एक: '1',
  ek: '1',
  दो: '2',
  do: '2',
  तीन: '3',
  teen: '3',
  चार: '4',
  char: '4',
  पाँच: '5',
  पांच: '5',
  panch: '5',
  छह: '6',
  che: '6',
  सात: '7',
  saat: '7',
  आठ: '8',
  aath: '8',
  नौ: '9',
  nau: '9',
  दस: '10',
  das: '10',
  आधा: '0.5',
  aadha: '0.5',
  दर्जन: '12',
  darjan: '12',
}

const PAYMENT_KEYWORDS = new Set([
  'paid',
  'cash',
  'received',
  'payment',
  'jama',
  'deposit',
  'ಜಮಾ',
  'ನಗದು',
  'ಕೊಟ್ಟರು',
  'ಕೊಟ್ಟಿದ್ದಾರೆ',
  'ಪಾವತಿ',
  'ವಾಪಸ್',
  'nagadu',
  'kottaru',
  'जमा',
  'नकद',
  'दिया',
  'दिए',
  'भुगतान',
  'पेमेंट',
  'वापस',
  'nakad',
  'diya',
])

const STOP_WORDS = new Set([
  'and',
  'of',
  'the',
  'a',
  'an',
  'rs',
  'rupees',
  'rupee',
  'kg',
  'pcs',
  'pkt',
  'ltr',
  'ಮತ್ತು',
  'ಹಾಗೂ',
  'ರೂಪಾಯಿ',
  'ರೂ',
  'ಗೆ',
  'ಇಂದ',
  'mattuu',
  'rupayi',
  'और',
  'का',
  'की',
  'के',
  'को',
  'से',
  'रुपये',
  'रुपए',
  'रु',
  'aur',
  'ka',
  'ki',
  'ke',
  'rupaye',
])

function editDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 3) return 4
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = temp
    }
  }
  return dp[n]
}

function scoreNameMatch(token: string, fullName: string): number {
  const t = token.toLowerCase()
  const f = fullName.toLowerCase()
  if (f === t) return 100
  const words = f.split(/\s+/).filter(Boolean)
  if (words.some((w) => w === t)) return 95
  if (words.some((w) => w.startsWith(t) && t.length >= 3)) return 82
  if (f.includes(t) && t.length >= 3) return 75
  if (t.length >= 4) {
    for (const w of words) {
      const dist = editDistance(t, w)
      if (dist <= 2) return 68 - dist * 10
    }
  }
  return 0
}

function scoreCustomerMatch(token: string, customer: Customer): number {
  const hiName = localizePersonName(customer.name, 'hi')
  const knName = localizePersonNameKn(customer.name)
  let best = scoreNameMatch(token, customer.name)
  if (hiName !== customer.name) best = Math.max(best, scoreNameMatch(token, hiName))
  if (knName !== customer.name) best = Math.max(best, scoreNameMatch(token, knName))
  return best
}

function scoreProductMatch(token: string, product: Product): number {
  const hiName = localizeProductName(product.name, 'hi')
  const knName = localizeProductNameKn(product.name)
  let best = scoreNameMatch(token, product.name)
  if (hiName !== product.name) best = Math.max(best, scoreNameMatch(token, hiName))
  if (knName !== product.name) best = Math.max(best, scoreNameMatch(token, knName))
  return best
}

export function parseEnglishVoiceOrder(
  transcript: string,
  customers: Customer[],
  products: Product[],
): ParsedVoiceResult {
  const rawTranscript = transcript.trim()
  if (!rawTranscript) {
    return {
      rawTranscript: '',
      intent: 'CREDIT_SALE',
      matchedCustomer: null,
      customerAlternatives: [],
      cashAmount: null,
      items: [],
      unmatchedTokens: [],
    }
  }

  const normalized = rawTranscript
    .replace(/[०-९೦-೯]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
    .toLowerCase()
    .replace(/[₹,।]/g, ' ')
    .replace(/\b(rupees|rupee|rs)\b/g, ' ')

  const rawTokens = normalized
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => NUMBER_WORDS[tok] ?? tok)

  const intent: ParsedVoiceResult['intent'] = rawTokens.some((t) => PAYMENT_KEYWORDS.has(t))
    ? 'CASH_PAYMENT'
    : 'CREDIT_SALE'

  const tokens = rawTokens.map((tok, idx) => {
    const next = rawTokens[idx + 1] ?? ''
    const nextLooksLikeProduct =
      next.length >= 3 && products.some((p) => scoreProductMatch(next, p) >= 60)
    if (tok === 'for' && nextLooksLikeProduct) return '4'
    if ((tok === 'to' || tok === 'too') && nextLooksLikeProduct) return '2'
    return tok
  })

  const customerScores = customers
    .map((c) => {
      let best = 0
      for (const tok of tokens) {
        if (/^\d/.test(tok) || PAYMENT_KEYWORDS.has(tok) || STOP_WORDS.has(tok)) continue
        best = Math.max(best, scoreCustomerMatch(tok, c))
      }
      if (tokens.length >= 2) {
        for (let i = 0; i < tokens.length - 1; i++) {
          best = Math.max(best, scoreCustomerMatch(`${tokens[i]} ${tokens[i + 1]}`, c))
        }
      }
      return { customer: c, score: best }
    })
    .filter((x) => x.score >= 55)
    .sort((a, b) => b.score - a.score)

  const matchedCustomer = customerScores[0]?.customer ?? null
  const customerAlternatives = customerScores.slice(1, 3).map((x) => x.customer)

  const usedIndices = new Set<number>()
  if (matchedCustomer) {
    tokens.forEach((tok, idx) => {
      if (scoreCustomerMatch(tok, matchedCustomer) >= 65) usedIndices.add(idx)
    })
  }

  if (intent === 'CASH_PAYMENT') {
    const numTok = tokens.find((t, idx) => !usedIndices.has(idx) && /^\d+(?:\.\d+)?$/.test(t))
    const cashAmount = numTok ? Number(numTok) : null
    return {
      rawTranscript,
      intent,
      matchedCustomer,
      customerAlternatives,
      cashAmount,
      items: [],
      unmatchedTokens: [],
    }
  }

  const itemsMap = new Map<string, ParsedVoiceLineItem>()
  const unmatchedTokens: string[] = []

  for (let i = 0; i < tokens.length; i++) {
    if (usedIndices.has(i)) continue
    const tok = tokens[i]
    if (PAYMENT_KEYWORDS.has(tok) || STOP_WORDS.has(tok) || /^\d+(?:\.\d+)?$/.test(tok)) {
      continue
    }

    let bestProd: { product: Product; score: number } | null = null
    let span = 1
    for (const p of products) {
      const s1 = scoreProductMatch(tok, p)
      if (!bestProd || s1 > bestProd.score) bestProd = { product: p, score: s1 }
      if (i + 1 < tokens.length && !usedIndices.has(i + 1)) {
        const s2 = scoreProductMatch(`${tok} ${tokens[i + 1]}`, p)
        if (!bestProd || s2 > bestProd.score) {
          bestProd = { product: p, score: s2 }
          span = 2
        }
      }
    }

    if (bestProd && bestProd.score >= 55) {
      let qty = 1
      const prevTok = tokens[i - 1]
      const nextTok = tokens[i + span]
      if (prevTok && /^\d+(?:\.\d+)?$/.test(prevTok) && !usedIndices.has(i - 1)) {
        qty = Number(prevTok)
        usedIndices.add(i - 1)
      } else if (nextTok && /^\d+(?:\.\d+)?$/.test(nextTok) && !usedIndices.has(i + span)) {
        qty = Number(nextTok)
        usedIndices.add(i + span)
      }
      usedIndices.add(i)
      if (span === 2) usedIndices.add(i + 1)

      const p = bestProd.product
      const existing = itemsMap.get(p.id)
      itemsMap.set(p.id, {
        productId: p.id,
        productName: p.name,
        qty: (existing?.qty ?? 0) + qty,
        unitPrice: p.price,
        stockQty: p.stockQty,
        confidence: bestProd.score >= 85 ? 'exact' : 'fuzzy',
      })
    } else {
      unmatchedTokens.push(tok)
    }
  }

  return {
    rawTranscript,
    intent,
    matchedCustomer,
    customerAlternatives,
    cashAmount: null,
    items: Array.from(itemsMap.values()),
    unmatchedTokens,
  }
}

