// The Expo modules the chat uses, in one place: the image picker and the document picker (the +
// menu), the screen capture guard (a secure room), the image manipulator (a link preview's
// picture), sharing (Save on a file), haptics (a long press, a recording). Each is used as its
// docs show (docs.expo.dev/versions/v55.0.0/sdk/<module>).
import * as Haptics from 'expo-haptics'

export * as ImagePicker from 'expo-image-picker'
export * as DocumentPicker from 'expo-document-picker'
export * as ScreenCapture from 'expo-screen-capture'
export * as Sharing from 'expo-sharing'

// A light tick under the finger (a long press, a recording that starts or locks)
export function tick(kind: 'light' | 'medium' = 'light') {
  Haptics.impactAsync(
    kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
  ).catch(() => {})
}
