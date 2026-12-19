import { useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Button, Icon, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import { MAX_ITEM_MINUTES, MAX_ITEM_NOTES, MAX_TITLE, type AgendaItem } from '../editor-state'
import type { Choice } from './Choices'

export function ItemSheet({
  index,
  entry,
  count,
  ownerName,
  ownerChoices,
  onChange,
  onMove,
  onRemove,
  onClose
}: {
  index: number | null
  entry: AgendaItem | null
  count: number
  ownerName: (key: string | null) => string
  ownerChoices: Choice[]
  onChange: (change: Partial<AgendaItem>) => void
  onMove: (to: number) => void
  onRemove: () => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [choosingOwner, setChoosingOwner] = useState(false)
  if (index === null || !entry) return null
  const step = (by: number) =>
    onChange({ minutes: Math.max(0, Math.min(MAX_ITEM_MINUTES, entry.minutes + by)) })
  const input = {
    fontFamily: fonts[400],
    fontSize: 16,
    color: theme.text,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: theme.android ? 8 : 14,
    backgroundColor: theme.surface,
    paddingHorizontal: 14,
    paddingVertical: 12
  }
  // one sheet for both: iOS can't present a second sheet while one slides away
  return (
    <Sheet visible onClose={() => (choosingOwner ? setChoosingOwner(false) : onClose())}>
      {choosingOwner ? (
        <ScrollView keyboardShouldPersistTaps='handled' style={{ maxHeight: 460 }}>
          <T
            size={13}
            weight={600}
            color={theme.text4}
            accessibilityRole='header'
            style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 }}
          >
            {t('Who leads it')}
          </T>
          {ownerChoices.map((choice) => {
            const on = choice.value === (entry.owner || '')
            return (
              <Pressable
                key={choice.value}
                accessibilityRole='radio'
                accessibilityState={{ checked: on }}
                accessibilityLabel={choice.label}
                onPress={() => {
                  setChoosingOwner(false)
                  onChange({ owner: choice.value || null })
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 52,
                  paddingVertical: 10,
                  paddingHorizontal: 4,
                  borderBottomWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: pressed ? theme.rowPressed : 'transparent'
                })}
              >
                {choice.left}
                <T weight={600} color={on ? theme.accent : theme.text} style={{ flex: 1 }}>
                  {choice.label}
                </T>
                {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
              </Pressable>
            )
          })}
        </ScrollView>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
        >
          <T
            size={13}
            weight={600}
            color={theme.text4}
            style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
          >
            {t('Item {number}', { number: index + 1 })}
          </T>
          <TextInput
            value={entry.title}
            onChangeText={(title) => onChange({ title })}
            maxLength={MAX_TITLE}
            placeholder={t('Topic')}
            placeholderTextColor={theme.text4}
            selectionColor={theme.accent}
            accessibilityLabel={t('Item {number}', { number: index + 1 })}
            autoFocus={!entry.title}
            returnKeyType='done'
            style={input}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T weight={600} style={{ flex: 1 }}>
              {t('Minutes for item {number}', { number: index + 1 })}
            </T>
            <StepButton label='−' onPress={() => step(-5)} />
            <T
              size={16}
              mono
              style={{ minWidth: 64, textAlign: 'center' }}
              accessibilityLiveRegion='polite'
            >
              {t('{count} min', { count: entry.minutes })}
            </T>
            <StepButton label='+' onPress={() => step(5)} />
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Who leads it') + ', ' + ownerName(entry.owner)}
            onPress={() => setChoosingOwner(true)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <T weight={600} style={{ flex: 1 }}>
              {t('Who leads it')}
            </T>
            <T muted>{ownerName(entry.owner)}</T>
            <Icon name='chev-d' size={18} color={theme.text3} />
          </Pressable>
          <TextInput
            value={entry.notes}
            onChangeText={(notes) => onChange({ notes })}
            maxLength={MAX_ITEM_NOTES}
            multiline
            placeholder={t('Notes, links, what to prepare')}
            placeholderTextColor={theme.text4}
            selectionColor={theme.accent}
            accessibilityLabel={t('Notes for item {number}', { number: index + 1 })}
            style={[input, { minHeight: 64, textAlignVertical: 'top' }]}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('Move up')}
              small
              disabled={index === 0}
              onPress={() => onMove(index - 1)}
              style={{ flex: 1 }}
            />
            <Button
              label={t('Move down')}
              small
              disabled={index >= count - 1}
              onPress={() => onMove(index + 1)}
              style={{ flex: 1 }}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('Remove')}
              kind='ghost'
              icon='trash'
              onPress={onRemove}
              style={{ flex: 1, borderColor: theme.dangerBorder }}
            />
            <Button label={t('Done')} kind='primary' onPress={onClose} style={{ flex: 1 }} />
          </View>
        </ScrollView>
      )}
    </Sheet>
  )
}

function StepButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label === '+' ? t('5 more minutes') : t('5 fewer minutes')}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.rowPressed : theme.surface2,
        borderWidth: 1,
        borderColor: theme.borderStrong
      })}
    >
      <T size={20} weight={600}>
        {label}
      </T>
    </Pressable>
  )
}
