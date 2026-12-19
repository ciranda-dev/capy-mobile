/* global __DEV__ */
// Dev builds only: notes where a box lands on screen (measureInWindow) each time it's laid out, as
// "layout <name> x=… y=… w=… h=…", to check that nothing moves between languages or states (the
// 10.8 rule). The line goes to the JS log and to Documents/capy-layout.log in the app's container,
// which a check reads from the Mac (xcrun simctl get_app_container … data). In a release build it's
// just the View
import { useRef, type ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'
import { File, Paths } from 'expo-file-system'
import { lang } from '../i18n'

function note(line: string) {
  console.log(line)
  try {
    const file = new File(Paths.document, 'capy-layout.log')
    const before = file.exists ? file.textSync() : ''
    file.write(before.split('\n').slice(-200).join('\n') + line + '\n')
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
  const ref = useRef<View>(null)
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
