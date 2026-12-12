import { useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from '../i18n/LanguageContext'
import VoiceVerifyCard from './VoiceVerifyCard'
import { speakText, stopSpeaking } from '../features/voice/ttsSpeaker'
import {
  getAssistantSuggestions,
  queryOfflineStore,
  type AssistantReply,
} from '../features/assistant/storeAssistant'

interface StoreAssistantModalProps {
  visible: boolean
  onClose: () => void
}

interface FeedItem {
  query: string
  reply: AssistantReply
}

const QUICK_CHIPS_EN = [
  'Today Summary',
  'Today vs Yesterday',
  'Low Stock',
  'Stock Value',
  'Pending Dues',
  'High Risk',
  'Limit Advice',
  'Sync & POS',
]

const QUICK_CHIPS_HI = [
  'आज का हिसाब',
  'आज बनाम कल',
  'कम स्टॉक',
  'स्टॉक मूल्य',
  'बकाया सूची',
  'अधिक जोखिम',
  'लिमिट सलाह',
  'सिंक और पीओएस',
]

const QUICK_CHIPS_KN = [
  'ಇಂದಿನ ಲೆಕ್ಕ',
  'ಇಂದು vs ನಿನ್ನೆ',
  'ಕಡಿಮೆ ಸ್ಟಾಕ್',
  'ಸ್ಟಾಕ್ ಮೌಲ್ಯ',
  'ಬಾಕಿ ಪಟ್ಟಿ',
  'ಹೆಚ್ಚು ಅಪಾಯ',
  'ಮಿತಿ ಸಲಹೆ',
  'ಸಿಂಕ್ ಮತ್ತು ಪಿಒಎಸ್',
]

export default function StoreAssistantModal({ visible, onClose }: StoreAssistantModalProps) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { lang, displayName, displayProduct, displayUnit } = useTranslation()
  const isHi = lang === 'hi'
  const isKn = lang === 'kn'
  const quickChips = isKn ? QUICK_CHIPS_KN : isHi ? QUICK_CHIPS_HI : QUICK_CHIPS_EN
  const fmt = { lang, displayName, displayProduct, displayUnit }
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const [input, setInput] = useState('')
  const [feed, setFeed] = useState<FeedItem[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [speakingId, setSpeakingId] = useState<string | null>(null)

  const handleClose = () => {
    stopSpeaking()
    setSpeakingId(null)
    onClose()
  }

  const handleToggleSpeak = (reply: AssistantReply) => {
    if (speakingId === reply.id) {
      stopSpeaking()
      setSpeakingId(null)
      return
    }
    const factsText = reply.facts
      .slice(0, 4)
      .map((f) => `${f.label} ${f.value}`)
      .join('. ')
    const text = [reply.title, reply.summary, factsText].filter(Boolean).join('. ')
    setSpeakingId(reply.id)
    speakText(text, lang, () => setSpeakingId((cur) => (cur === reply.id ? null : cur)))
  }

  useEffect(() => {
    if (input.trim().length < 2) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(() => {
      void getAssistantSuggestions(input, fmt).then(setSuggestions)
    }, 80)
    return () => clearTimeout(timer)
  }, [input, lang])

  const handleAsk = async (raw: string) => {
    const query = raw.trim()
    if (!query || loading) return
    setLoading(true)
    setInput('')
    setSuggestions([])
    try {
      const reply = await queryOfflineStore(query, fmt)
      setFeed((prev) => [...prev, { query, reply }])
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60)
    } finally {
      setLoading(false)
    }
  }

  const handleNavigate = (route: string) => {
    handleClose()
    router.push(route as never)
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.container}
      >
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) }]}>
          <View style={styles.headerLeft}>
            <View style={styles.botAvatar}>
              <Ionicons name="sparkles" size={16} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.title}>
                {isKn ? 'ಅಂಗಡಿ ಸಹಾಯಕ' : isHi ? 'स्टोर सहायक' : 'Chotu'}
              </Text>
              <View style={styles.onlineRow}>
                <View style={styles.onlineDot} />
                <Text style={styles.subtitle}>
                  {isKn
                    ? 'ಆಫ್‌ಲೈನ್ ಸ್ಟೋರ್ ಡೇಟಾ · ತಕ್ಷಣದ ಉತ್ತರ'
                    : isHi
                      ? 'ऑफ़लाइन स्टोर डेटा · तुरंत जवाब'
                      : 'Offline SQLite · Instant'}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.headerActions}>
            {feed.length > 0 && (
              <Pressable onPress={() => setFeed([])} style={styles.closeBtn}>
                <Ionicons name="trash-outline" size={16} color="#141413" />
              </Pressable>
            )}
            <Pressable onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color="#141413" />
            </Pressable>
          </View>
        </View>

        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          style={styles.feed}
          contentContainerStyle={styles.feedContent}
        >
          <View style={styles.botRow}>
            <View style={styles.botMiniAvatar}>
              <Ionicons name="sparkles" size={12} color="#4A5A8A" />
            </View>
            <View style={styles.botBubble}>
              <Text style={styles.botSender}>
                {isKn ? 'ಛೋಟು (ಅಂಗಡಿ ಸಹಾಯಕ)' : isHi ? 'छोटू (स्टोर सहायक)' : 'Chotu'}
              </Text>
              <Text style={styles.cardSummary}>
                {isKn
                  ? 'ನಮಸ್ಕಾರ! ನಿಮ್ಮ ಅಂಗಡಿಯ ಯಾವುದೇ ಲೆಕ್ಕ ಕೇಳಿ — ಸ್ಟಾಕ್, ಬಾಕಿ, ಇಂದಿನ ಮಾರಾಟ ಅಥವಾ ಯಾರು ಏನು ಖರೀದಿಸಿದ್ದಾರೆ.'
                  : isHi
                    ? 'नमस्ते! अपनी दुकान का कोई भी हिसाब पूछें — स्टॉक, बकाया, आज की बिक्री, या किसने क्या खरीदा।'
                    : "Hi! I'm Chotu. Ask me anything about your shop in 1 word or a quick question — stock, pending dues, today's sales, or who bought an item."}
              </Text>
              <View style={styles.followRow}>
                {quickChips.map((chip) => (
                  <Pressable
                    key={chip}
                    onPress={() => void handleAsk(chip)}
                    style={styles.followChip}
                  >
                    <Text style={styles.followChipText}>{chip}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          {feed.map((item) => (
            <View key={item.reply.id} style={styles.turnBlock}>
              <View style={styles.userBubble}>
                <Text style={styles.userText}>{item.query}</Text>
              </View>

              <View style={styles.botRow}>
                <View style={styles.botMiniAvatar}>
                  <Ionicons name="sparkles" size={12} color="#4A5A8A" />
                </View>
                <View style={styles.botBubble}>
                  <View style={styles.cardHeaderRow}>
                    <Text style={[styles.cardTitle, { flex: 1 }]}>{item.reply.title}</Text>
                    <Pressable
                      onPress={() => handleToggleSpeak(item.reply)}
                      style={[
                        styles.listenBtn,
                        speakingId === item.reply.id && styles.listenBtnActive,
                      ]}
                    >
                      <Ionicons
                        name={speakingId === item.reply.id ? 'stop' : 'volume-medium-outline'}
                        size={13}
                        color={speakingId === item.reply.id ? '#FFFFFF' : '#141413'}
                      />
                      <Text
                        style={[
                          styles.listenBtnText,
                          speakingId === item.reply.id && styles.listenBtnTextActive,
                        ]}
                      >
                        {speakingId === item.reply.id
                          ? isKn
                            ? 'ನಿಲ್ಲಿಸಿ'
                            : isHi
                              ? 'रोकें'
                              : 'Stop'
                          : isKn
                            ? 'ಕೇಳಿ'
                            : isHi
                              ? 'सुनें'
                              : 'Listen'}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.cardSummary}>{item.reply.summary}</Text>

                  <View style={styles.factsTable}>
                    {item.reply.facts.map((fact, idx) => (
                      <View
                        key={`${item.reply.id}-f-${idx}`}
                        style={[styles.factRow, idx > 0 && styles.factBorder]}
                      >
                        <Text style={styles.factLabel} numberOfLines={1}>
                          {fact.label}
                        </Text>
                        <Text
                          style={[
                            styles.factValue,
                            fact.tone === 'positive' && styles.tonePositive,
                            fact.tone === 'warning' && styles.toneWarning,
                            fact.tone === 'danger' && styles.toneDanger,
                          ]}
                        >
                          {fact.value}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {item.reply.actionRoute && (
                    <Pressable
                      onPress={() => handleNavigate(item.reply.actionRoute!.route)}
                      style={styles.routeBtn}
                    >
                      <Text style={styles.routeBtnText}>{item.reply.actionRoute.label}</Text>
                      <Ionicons name="arrow-forward" size={13} color="#4A5A8A" />
                    </Pressable>
                  )}

                  {item.reply.followUpChips.length > 0 && (
                    <View style={styles.followRow}>
                      {item.reply.followUpChips.map((chip) => (
                        <Pressable
                          key={chip}
                          onPress={() => void handleAsk(chip)}
                          style={styles.followChip}
                        >
                          <Text style={styles.followChipText}>{chip}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          {voiceOpen && (
            <View style={{ paddingHorizontal: 14 }}>
              <VoiceVerifyCard
                mode="ASSISTANT"
                onConfirmAssistant={(text) => {
                  setVoiceOpen(false)
                  void handleAsk(text)
                }}
                onCancel={() => setVoiceOpen(false)}
              />
            </View>
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipsRow}
          >
            {(suggestions.length > 0 ? suggestions : quickChips).map((chip) => (
              <Pressable
                key={chip}
                onPress={() => void handleAsk(chip)}
                style={[styles.quickChip, suggestions.length > 0 && styles.suggestChip]}
              >
                <Text
                  style={[styles.quickChipText, suggestions.length > 0 && styles.suggestChipText]}
                >
                  {chip}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.inputBar}>
            <Pressable
              onPress={() => setVoiceOpen((prev) => !prev)}
              style={[styles.micIconBtn, voiceOpen && styles.micIconBtnActive]}
            >
              <Ionicons name="mic-outline" size={18} color={voiceOpen ? '#FFFFFF' : '#4A5A8A'} />
            </Pressable>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={
                isKn
                  ? '1 ಪದ ಬರೆಯಿರಿ: ಅಕ್ಕಿ, ರಮೇಶ್, ಕಡಿಮೆ ಸ್ಟಾಕ್, ಇಂದು...'
                  : isHi
                    ? '1 शब्द लिखें: चावल, रमेश, कम स्टॉक, आज...'
                    : 'Ask: rice, ramesh, low, today...'
              }
              placeholderTextColor="#78756E"
              returnKeyType="send"
              onSubmitEditing={() => void handleAsk(input)}
              style={styles.textInput}
            />
            <Pressable
              onPress={() => void handleAsk(input)}
              disabled={loading || !input.trim()}
              style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
            >
              <Ionicons name="send" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  botAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#141413' },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#15803D' },
  subtitle: { fontSize: 11, color: '#6E6B64' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  feed: { flex: 1 },
  feedContent: { padding: 14, gap: 16, paddingBottom: 20 },
  turnBlock: { gap: 12 },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: '#4A5A8A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderBottomRightRadius: 4,
  },
  userText: { fontSize: 13, fontWeight: '600', color: '#FFFFFF', lineHeight: 18 },
  botRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    maxWidth: '94%',
  },
  botMiniAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#ECEEF5',
    borderWidth: 1,
    borderColor: '#C7D0E4',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  botBubble: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 16,
    borderTopLeftRadius: 4,
    padding: 12,
    gap: 8,
  },
  botSender: { fontSize: 11, fontWeight: '700', color: '#4A5A8A', letterSpacing: 0.3 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E2DA',
    backgroundColor: '#F7F6F2',
  },
  listenBtnActive: { backgroundColor: '#D9480F', borderColor: '#D9480F' },
  listenBtnText: { fontSize: 11, fontWeight: '700', color: '#141413' },
  listenBtnTextActive: { color: '#FFFFFF' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#141413' },
  cardSummary: { fontSize: 12, color: '#57544E', lineHeight: 18 },
  factsTable: {
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 8,
    backgroundColor: '#F5F5F7',
  },
  factRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 10,
  },
  factBorder: { borderTopWidth: 1, borderColor: '#DEDEE3' },
  factLabel: { flex: 1, fontSize: 12, fontWeight: '600', color: '#4A4843' },
  factValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#141413',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  tonePositive: { color: '#15803D' },
  toneWarning: { color: '#B45309' },
  toneDanger: { color: '#B91C1C' },
  routeBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
  },
  routeBtnText: { fontSize: 12, fontWeight: '700', color: '#4A5A8A' },
  followRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  followChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
  },
  followChipText: { fontSize: 11, fontWeight: '600', color: '#141413' },
  composerWrap: {
    borderTopWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#FFFFFF',
    paddingTop: 8,
    gap: 8,
  },
  chipsRow: { paddingHorizontal: 14, gap: 6 },
  quickChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    backgroundColor: '#F5F5F7',
  },
  quickChipText: { fontSize: 11, fontWeight: '600', color: '#141413' },
  suggestChip: { borderColor: '#4A5A8A', backgroundColor: '#ECEEF5' },
  suggestChipText: { color: '#4A5A8A' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  textInput: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#DEDEE3',
    borderRadius: 999,
    backgroundColor: '#F5F5F7',
    fontSize: 13,
    color: '#141413',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#4A5A8A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: { opacity: 0.45 },
  micIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#4A5A8A',
    backgroundColor: '#ECEEF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  micIconBtnActive: { backgroundColor: '#4A5A8A' },
})
