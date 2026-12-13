import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

export type ChotuBotState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING'

interface ChotuBotAvatarProps {
  size?: number
  state?: ChotuBotState
}

export default function ChotuBotAvatar({ size = 56, state = 'IDLE' }: ChotuBotAvatarProps) {
  const hoverY = useSharedValue(0)
  const gazeX = useSharedValue(0)
  const tiltDeg = useSharedValue(0)
  const eyeScaleY = useSharedValue(1)
  const eyeScaleX = useSharedValue(1)
  const leftEyeY = useSharedValue(0)
  const rightEyeY = useSharedValue(0)
  const ringScale = useSharedValue(1)
  const ringOpacity = useSharedValue(0)

  const bobAmp = Math.max(1.5, size * 0.08)

  useEffect(() => {
    cancelAnimation(hoverY)
    cancelAnimation(gazeX)
    cancelAnimation(tiltDeg)
    cancelAnimation(eyeScaleY)
    cancelAnimation(eyeScaleX)
    cancelAnimation(leftEyeY)
    cancelAnimation(rightEyeY)
    cancelAnimation(ringScale)
    cancelAnimation(ringOpacity)

    gazeX.value = 0
    tiltDeg.value = 0
    eyeScaleX.value = 1
    eyeScaleY.value = 1
    leftEyeY.value = 0
    rightEyeY.value = 0
    ringScale.value = 1
    ringOpacity.value = 0

    if (state === 'IDLE') {
      hoverY.value = withRepeat(
        withSequence(
          withTiming(-bobAmp, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
          withTiming(bobAmp, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      )
      const scanDist = Math.max(1.5, size * 0.065)
      gazeX.value = withRepeat(
        withSequence(
          withDelay(1800, withTiming(-scanDist, { duration: 450, easing: Easing.out(Easing.quad) })),
          withDelay(900, withTiming(scanDist, { duration: 650, easing: Easing.inOut(Easing.quad) })),
          withDelay(900, withTiming(0, { duration: 450, easing: Easing.out(Easing.quad) })),
        ),
        -1,
        false,
      )
      tiltDeg.value = withRepeat(
        withSequence(
          withDelay(1800, withTiming(-4, { duration: 450 })),
          withDelay(900, withTiming(4, { duration: 650 })),
          withDelay(900, withTiming(0, { duration: 450 })),
        ),
        -1,
        false,
      )
      eyeScaleY.value = withRepeat(
        withSequence(
          withDelay(3200, withTiming(0.1, { duration: 80 })),
          withTiming(1, { duration: 110 }),
        ),
        -1,
        false,
      )
    } else if (state === 'LISTENING') {
      hoverY.value = withRepeat(
        withSequence(
          withTiming(-bobAmp * 1.2, { duration: 550, easing: Easing.inOut(Easing.sin) }),
          withTiming(bobAmp * 0.6, { duration: 550, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      )
      eyeScaleX.value = withTiming(1.14, { duration: 220 })
      eyeScaleY.value = withTiming(1.14, { duration: 220 })
      ringScale.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 0 }),
          withTiming(1.48, { duration: 1100, easing: Easing.out(Easing.quad) }),
        ),
        -1,
        false,
      )
      ringOpacity.value = withRepeat(
        withSequence(
          withTiming(0.45, { duration: 0 }),
          withTiming(0, { duration: 1100, easing: Easing.out(Easing.quad) }),
        ),
        -1,
        false,
      )
    } else if (state === 'THINKING') {
      hoverY.value = withRepeat(
        withSequence(
          withTiming(-bobAmp, { duration: 700, easing: Easing.inOut(Easing.sin) }),
          withTiming(bobAmp * 0.5, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      )
      tiltDeg.value = withRepeat(
        withSequence(
          withTiming(-8, { duration: 550, easing: Easing.inOut(Easing.sin) }),
          withTiming(8, { duration: 550, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      )
      const eyeBob = Math.max(1.5, size * 0.04)
      leftEyeY.value = withRepeat(
        withSequence(
          withTiming(-eyeBob, { duration: 350 }),
          withTiming(eyeBob, { duration: 350 }),
        ),
        -1,
        true,
      )
      rightEyeY.value = withRepeat(
        withSequence(
          withTiming(eyeBob, { duration: 350 }),
          withTiming(-eyeBob, { duration: 350 }),
        ),
        -1,
        true,
      )
    } else if (state === 'SPEAKING') {
      hoverY.value = withRepeat(
        withSequence(
          withTiming(-bobAmp * 1.15, { duration: 240, easing: Easing.inOut(Easing.sin) }),
          withTiming(bobAmp * 0.4, { duration: 240, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      )
      eyeScaleY.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 200 }),
          withTiming(0.88, { duration: 200 }),
        ),
        -1,
        true,
      )
    }
  }, [state, bobAmp, size, hoverY, gazeX, tiltDeg, eyeScaleX, eyeScaleY, leftEyeY, rightEyeY, ringScale, ringOpacity])

  const headStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: hoverY.value },
      { translateX: gazeX.value * 0.4 },
      { rotate: `${tiltDeg.value}deg` },
    ],
  }))

  const shadowStyle = useAnimatedStyle(() => {
    const scale = 1 - (hoverY.value / (bobAmp * 2)) * 0.12
    return {
      transform: [{ scaleX: Math.max(0.75, Math.min(1.15, scale)) }],
      opacity: Math.max(0.1, Math.min(0.26, 0.18 + (hoverY.value / (bobAmp * 2)) * 0.06)),
    }
  })

  const leftEyeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: gazeX.value },
      { translateY: leftEyeY.value },
      { scaleX: eyeScaleX.value },
      { scaleY: eyeScaleY.value },
    ],
  }))

  const rightEyeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: gazeX.value },
      { translateY: rightEyeY.value },
      { scaleX: eyeScaleX.value },
      { scaleY: eyeScaleY.value },
    ],
  }))

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
    opacity: ringOpacity.value,
  }))

  const eyeW = Math.max(3, Math.round(size * 0.135))
  const eyeH = Math.max(6, Math.round(size * 0.3))
  const eyeGap = Math.max(3, Math.round(size * 0.14))
  const showShadow = size >= 32

  return (
    <View style={[styles.wrap, { width: size, height: showShadow ? size + 10 : size }]}>
      {state === 'LISTENING' && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.waveRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
            },
            ringStyle,
          ]}
        />
      )}

      <Animated.View
        style={[
          styles.head,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
          headStyle,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.glowHalo,
            {
              width: size + 8,
              height: size + 8,
              borderRadius: (size + 8) / 2,
            },
          ]}
        />
        <View
          style={[
            styles.specular,
            {
              width: size * 0.34,
              height: size * 0.2,
              borderRadius: size * 0.16,
              top: size * 0.1,
              left: size * 0.16,
            },
          ]}
        />
        <View style={[styles.eyesRow, { gap: eyeGap }]}>
          <Animated.View
            style={[
              styles.eye,
              { width: eyeW, height: eyeH, borderRadius: eyeW / 2 },
              leftEyeStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.eye,
              { width: eyeW, height: eyeH, borderRadius: eyeW / 2 },
              rightEyeStyle,
            ]}
          />
        </View>
      </Animated.View>

      {showShadow && (
        <Animated.View
          style={[
            styles.shadow,
            {
              width: size * 0.62,
              height: Math.max(4, size * 0.11),
              borderRadius: size * 0.3,
              marginTop: 4,
            },
            shadowStyle,
          ]}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveRing: {
    position: 'absolute',
    top: 0,
    borderWidth: 2,
    borderColor: '#5478E4',
  },
  head: {
    backgroundColor: '#5478E4',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(20, 24, 40, 0.14)',
    shadowColor: '#5478E4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  glowHalo: {
    position: 'absolute',
    backgroundColor: 'rgba(84, 120, 228, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(84, 120, 228, 0.25)',
  },
  specular: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    transform: [{ rotate: '-20deg' }],
  },
  eyesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eye: {
    backgroundColor: '#181A22',
  },
  shadow: {
    backgroundColor: '#141413',
  },
})
