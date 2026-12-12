import { requireOptionalNativeModule } from 'expo-modules-core'

export type SpeechLang = 'en' | 'kn' | 'hi'

interface ExpoSpeechLike {
  speak?: (
    text: string,
    options?: {
      language?: string
      rate?: number
      onDone?: () => void
      onStopped?: () => void
      onError?: () => void
    },
  ) => void
  stop?: () => Promise<void> | void
}

const LOCALE_MAP: Record<SpeechLang, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
}

function getTtsModule(): ExpoSpeechLike | null {
  try {
    if (!requireOptionalNativeModule('ExpoSpeech')) {
      return null
    }
    const mod = require('expo-speech') as ExpoSpeechLike
    return mod?.speak ? mod : null
  } catch {
    return null
  }
}

export function speakText(text: string, lang: SpeechLang, onDone?: () => void): boolean {
  const cleaned = text.trim()
  if (!cleaned) {
    onDone?.()
    return false
  }
  const mod = getTtsModule()
  if (!mod?.speak) {
    onDone?.()
    return false
  }
  try {
    void mod.stop?.()
    mod.speak(cleaned, {
      language: LOCALE_MAP[lang],
      rate: 0.95,
      onDone,
      onStopped: onDone,
      onError: onDone,
    })
    return true
  } catch {
    onDone?.()
    return false
  }
}

export function stopSpeaking(): void {
  const mod = getTtsModule()
  try {
    void mod?.stop?.()
  } catch {}
}

