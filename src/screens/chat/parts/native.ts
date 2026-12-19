import * as Haptics from 'expo-haptics'

export * as ImagePicker from 'expo-image-picker'
export * as DocumentPicker from 'expo-document-picker'
export * as ScreenCapture from 'expo-screen-capture'
export * as Sharing from 'expo-sharing'

export function tick(kind: 'light' | 'medium' = 'light') {
  Haptics.impactAsync(
    kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
  ).catch(() => {})
}
