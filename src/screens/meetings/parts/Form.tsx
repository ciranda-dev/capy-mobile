import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, Segmented, T } from '../../../ui'
import { t } from '../../../i18n'
import { lengthName, timeOf } from '../time'
import { fonts } from '../../../theme/tokens'
import { MAX_DESCRIPTION, TEMPLATES, type TemplateId } from '../editor-state'

export function timeText(time: string) {
  const [h, m] = time.split(':').map(Number)
  return timeOf(new Date().setHours(h, m, 0, 0))
}

export function rowStyle(theme: ReturnType<typeof useTheme>) {
  return {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    minHeight: 52,
    paddingVertical: theme.android ? 14 : 10,
    paddingHorizontal: theme.android ? 20 : 16,
    backgroundColor: theme.ios ? theme.surface : 'transparent'
  }
}

export function FormGroup({ children }: { children: React.ReactNode }) {
  const theme = useTheme()
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean)
  return (
    <View
      style={
        theme.ios
          ? {
              marginHorizontal: 16,
              marginTop: 12,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              borderRadius: 16,
              overflow: 'hidden'
            }
          : { marginTop: 8 }
      }
    >
      {items.map((child, i) => (
        <View
          key={i}
          style={
            i < items.length - 1 ? { borderBottomWidth: 1, borderColor: theme.border } : undefined
          }
        >
          {child}
        </View>
      ))}
    </View>
  )
}

export function Row({
  label,
  value,
  mono,
  chevron,
  disabled,
  onPress
}: {
  label: string
  value: string
  mono?: boolean
  chevron?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label + ', ' + value}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        rowStyle(theme),
        pressed ? { backgroundColor: theme.rowPressed } : null
      ]}
    >
      <T weight={600} color={disabled ? theme.btn2InkOff : theme.text} style={{ flex: 1 }}>
        {label}
      </T>
      <T
        size={15}
        mono={mono}
        color={disabled ? theme.btn2InkOff : theme.text3}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {value}
      </T>
      {chevron ? <Icon name='chev-d' size={18} color={theme.text3} /> : null}
    </Pressable>
  )
}

export function Templates({
  value,
  onPick
}: {
  value: TemplateId
  onPick: (id: TemplateId) => void
}) {
  const theme = useTheme()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 4 }}
      accessibilityRole='radiogroup'
      accessibilityLabel={t('Start from')}
    >
      {(Object.keys(TEMPLATES) as TemplateId[]).map((id) => {
        const template = TEMPLATES[id]
        const on = value === id
        const meta =
          lengthName(template.minutes) +
          (template.agenda.length
            ? ' · ' +
              (template.agenda.length === 1
                ? t('1 item')
                : t('{count} items', { count: template.agenda.length }))
            : '')
        return (
          <Pressable
            key={id}
            accessibilityRole='radio'
            accessibilityState={{ checked: on }}
            accessibilityLabel={template.label() + ', ' + meta}
            onPress={() => onPick(id)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 44,
              paddingHorizontal: 14,
              borderRadius: 999,
              borderWidth: 1,
              backgroundColor: pressed ? theme.rowPressed : on ? theme.accentSoft : theme.surface2,
              borderColor: on ? theme.accentBorder : theme.border
            })}
          >
            <T size={14} weight={600} color={on ? theme.accent : theme.text2}>
              {template.label() + ' · ' + meta}
            </T>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

export function WhenSwitch({
  mode,
  onChange
}: {
  mode: 'one' | 'propose'
  onChange: (value: string) => void
}) {
  const theme = useTheme()
  return (
    <View style={{ marginTop: 12 }}>
      <T
        size={12}
        weight={600}
        color={theme.text4}
        style={{
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          marginHorizontal: 20,
          marginBottom: 6
        }}
      >
        {t('When')}
      </T>
      <Segmented
        value={mode}
        onChange={onChange}
        options={[
          { value: 'one', label: t('One time') },
          { value: 'propose', label: t('Propose times') }
        ]}
      />
    </View>
  )
}

export function Summary({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 6,
        marginTop: 8,
        marginHorizontal: 20,
        paddingHorizontal: theme.ios ? 20 : 0
      }}
    >
      <Icon name='clock' size={18} color={theme.text3} />
      <T size={13} muted style={{ flex: 1 }} accessibilityLiveRegion='polite'>
        {text}
      </T>
    </View>
  )
}

export function Description({
  value,
  onChange
}: {
  value: string
  onChange: (value: string) => void
}) {
  const theme = useTheme()
  return (
    <FormGroup>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={MAX_DESCRIPTION}
        multiline
        placeholder={t('Add a description, a link or what to prepare')}
        placeholderTextColor={theme.text4}
        selectionColor={theme.accent}
        accessibilityLabel={t('Description')}
        style={{
          minHeight: 72,
          textAlignVertical: 'top',
          fontFamily: fonts[400],
          fontSize: 15,
          color: theme.text,
          paddingVertical: 12,
          paddingHorizontal: theme.android ? 20 : 16,
          backgroundColor: theme.ios ? theme.surface : 'transparent'
        }}
      />
    </FormGroup>
  )
}
