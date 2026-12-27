import { View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { FLAGS, FLAG_LABELS } from '../screens/settings/parts/flags'

export function Flag({ code, size = 22 }: { code: string; size?: number }) {
  const art = FLAGS[code] || FLAGS.en
  const label = FLAG_LABELS[code]
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}
      accessible={Boolean(label)}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
    >
      <SvgXml
        xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${art}</svg>`}
        width={size}
        height={size}
      />
    </View>
  )
}
