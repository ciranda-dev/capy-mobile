// The language as a select with flags (the first screen's, as the desktop's onboarding has it):
// closed, the current language's flag, its name in itself and a chevron; open, a sheet (the grabber
// on iOS, the drag handle on Android) with the four, each with its flag, its name in itself and a
// check on the current one. A pick is setLanguage(): the app redraws in it, and Arabic turns the
// layout right to left (a reload)
import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../theme/theme'
import { LANGUAGES, lang, setLanguage, t } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { Flag } from './Flag'
import { Sheet } from './Chrome'

export function LanguageSelect({ background, border }: { background?: string; border?: string }) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  // the language picked, switched to once the sheet is gone (a redraw under a sheet still sliding
  // away would tear it down mid-way: ui/present.ts)
  const picked = useRef<string | null>(null)
  const current = LANGUAGES.find((item) => item.code === lang) || LANGUAGES[0]
  return (
    <>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Language') + ': ' + current.name}
        accessibilityHint={t('Pick the app’s language')}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          alignSelf: 'center',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 44,
          paddingStart: 8,
          paddingEnd: 12,
          borderRadius: 999,
          backgroundColor: pressed ? theme.rowPressed : (background ?? theme.surface),
          borderWidth: 1,
          borderColor: border ?? theme.border
        })}
      >
        <Flag code={current.code} size={26} />
        {/* as wide as the widest language's name, whichever is shown (10.8) */}
        <View>
          {LANGUAGES.map((item) => (
            <View
              key={item.code}
              style={{ height: 0, overflow: 'hidden', opacity: 0 }}
              accessibilityElementsHidden
              importantForAccessibility='no-hide-descendants'
            >
              <T size={15} weight={600}>
                {item.name}
              </T>
            </View>
          ))}
          <T
            size={15}
            weight={600}
            align='center'
            color={theme.isDark || background ? '#ece9f7' : theme.text}
          >
            {current.name}
          </T>
        </View>
        <Icon
          name='chev-d'
          size={18}
          color={theme.isDark || background ? '#a9a3c4' : theme.text3}
        />
      </Pressable>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        onClosed={() => {
          const code = picked.current
          picked.current = null
          if (code) setLanguage(code)
        }}
      >
        <T
          size={17}
          weight={700}
          align='center'
          style={{ marginBottom: 8 }}
          accessibilityRole='header'
        >
          {t('Language')}
        </T>
        <View accessibilityRole='radiogroup'>
          {LANGUAGES.map((item) => {
            const on = item.code === current.code
            return (
              <Pressable
                key={item.code}
                accessibilityRole='radio'
                accessibilityState={{ checked: on }}
                accessibilityLabel={item.name}
                onPress={() => {
                  if (!on) picked.current = item.code
                  setOpen(false)
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  minHeight: 56,
                  paddingHorizontal: 8,
                  borderRadius: 14,
                  backgroundColor: on
                    ? theme.surfaceSelected
                    : pressed
                      ? theme.surface2
                      : 'transparent'
                })}
              >
                <Flag code={item.code} size={30} />
                <T size={17} weight={on ? 700 : 500} style={{ flex: 1 }}>
                  {item.name}
                </T>
                {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
              </Pressable>
            )
          })}
        </View>
      </Sheet>
    </>
  )
}
