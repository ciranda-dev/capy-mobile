/* global __DEV__ */
import { useRef, type ReactNode } from 'react'
import { View, type ViewStyle, type ViewInstance } from 'react-native'
import { File, Paths } from 'expo-file-system'
import { lang } from '../i18n'

function note(line: string) {
  console.log(line)
  try {
    const file = new File(Paths.document, 'capy-layout.log')
    const before = file.exists ? file.textSync() : ''
    file.writeSync(before.split('\n').slice(-200).join('\n') + line + '\n')
  } catch {}
}

export function Measure({
  name,
  children,
  style
}: {
  name: string
  children: ReactNode
  style?: ViewStyle
}) {
  const ref = useRef<ViewInstance>(null)
  return (
    <View
      ref={ref}
      style={style}
      onLayout={
        __DEV__
          ? () =>
              setTimeout(
                () =>
                  ref.current?.measureInWindow((x, y, w, h) =>
                    note(
                      `layout ${name} x=${Math.round(x)} y=${Math.round(y)} w=${Math.round(w)} h=${Math.round(h)}`
                    )
                  ),
                50
              )
          : undefined
      }
    >
      {children}
    </View>
  )
}
