import { Image, Pressable, ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t, lang } from '../../../i18n'
import type { Member } from '../../../store/rooms'
import { Avatar, Icon, T } from '../../../ui'
import type { Picked } from '../lib/files'
import type { useLinkPreview } from '../lib/linkpreview'
import { nameOfMember } from '../lib/mentions'
import { summaryOf, sizeOf, PHOTO, VIDEO } from '../lib/words'
import { LinkCard } from './LinkCard'
import { FileIcon } from './FilesView'

export function VoiceNote({ text, warn }: { text: string; warn: boolean }) {
  const theme = useTheme()
  return (
    <View
      pointerEvents='none'
      accessibilityLiveRegion='polite'
      style={{
        position: 'absolute',
        bottom: '100%',
        left: 0,
        right: 0,
        height: 22,
        justifyContent: 'center',
        backgroundColor: theme.bg,
        zIndex: 1
      }}
    >
      <T size={12.5} align='center' color={warn ? theme.warning : theme.text3} numberOfLines={1}>
        {text}
      </T>
    </View>
  )
}

export function Tip({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        position: 'absolute',
        bottom: '100%',
        left: 12,
        right: 12,
        marginBottom: 6,
        padding: 10,
        borderRadius: 12,
        backgroundColor: theme.surface2,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        zIndex: 2
      }}
    >
      <T size={13} color={theme.text2}>
        {text}
      </T>
    </View>
  )
}

export function MentionList({
  items,
  onPick
}: {
  items: Member[]
  onPick: (member: Member) => void
}) {
  const theme = useTheme()
  return (
    <View
      accessibilityLabel={t('People in this room')}
      style={{
        marginHorizontal: 12,
        marginBottom: 6,
        paddingVertical: 6,
        borderRadius: 14,
        backgroundColor: theme.panel,
        borderWidth: 1,
        borderColor: theme.borderStrong
      }}
    >
      <T
        size={11}
        weight={700}
        muted
        style={{ paddingHorizontal: 12, paddingBottom: 4, letterSpacing: 0.6 }}
      >
        {t('Mention someone').toLocaleUpperCase(lang)}
      </T>
      {items.map((member) => (
        <Pressable
          key={member.key}
          accessibilityRole='button'
          accessibilityLabel={nameOfMember(member)}
          onPress={() => onPick(member)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 44,
            paddingHorizontal: 12,
            backgroundColor: pressed ? theme.surface2 : 'transparent'
          })}
        >
          <Avatar
            name={nameOfMember(member)}
            look={member.look}
            photo={member.photo}
            size={28}
            presence={member.online ? member.presence || 'active' : null}
            background={theme.panel}
          />
          <T size={15} weight={600} numberOfLines={1}>
            {nameOfMember(member)}
          </T>
        </Pressable>
      ))}
    </View>
  )
}

export function EditStrip({
  title,
  error,
  onCancel
}: {
  title: string
  error: string
  onCancel: () => void
}) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        marginHorizontal: 12,
        marginBottom: 6,
        paddingVertical: 10,
        paddingStart: 12,
        paddingEnd: 6,
        borderRadius: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        borderStartWidth: 3,
        borderStartColor: theme.accent
      }}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name='pencil' size={18} color={theme.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={12.5} weight={700} color={theme.accent} numberOfLines={1}>
          {t(title)}
        </T>
        <T size={13} lineHeight={17.5} color={error ? theme.danger : theme.text3} numberOfLines={2}>
          {error
            ? t("Couldn't save the edit: {reason}", { reason: error })
            : t(
                'Someone on a Capy before 1.0.21 or a phone before 0.0.11 keeps seeing the first text.'
              )}
        </T>
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Cancel editing')}
        onPress={onCancel}
        style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name='x' size={18} color={theme.text3} />
      </Pressable>
    </View>
  )
}

export function ReplyStrip({
  name,
  reply,
  onCancel
}: {
  name: string
  reply: any
  onCancel: () => void
}) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginHorizontal: 12,
        marginBottom: 6,
        paddingVertical: 6,
        paddingStart: 12,
        paddingEnd: 6,
        borderRadius: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        borderStartWidth: 3,
        borderStartColor: theme.accent
      }}
    >
      <Icon name='reply' size={18} color={theme.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={12.5} weight={700} color={theme.accent} numberOfLines={1}>
          {t('Replying to {name}', { name })}
        </T>
        <T size={13} muted numberOfLines={1}>
          {summaryOf(reply)}
        </T>
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Cancel reply')}
        onPress={onCancel}
        style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name='x' size={18} color={theme.text3} />
      </Pressable>
    </View>
  )
}

export function LinkBar({ link }: { link: ReturnType<typeof useLinkPreview> }) {
  const theme = useTheme()
  if (!link.state) return null
  return (
    <View style={{ marginHorizontal: 12, marginBottom: 6 }}>
      <LinkCard
        bar
        open={false}
        loading={!link.state.card}
        preview={{ url: link.state.url, ...link.state.card, image: link.state.thumb }}
      />
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Remove link preview')}
        onPress={link.drop}
        style={{
          position: 'absolute',
          end: 4,
          top: 13,
          width: 40,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='x' size={18} color={theme.text3} />
      </Pressable>
    </View>
  )
}

export function AttachTray({
  files,
  notice,
  onRemove
}: {
  files: Picked[]
  notice: string
  onRemove: (at: number) => void
}) {
  const theme = useTheme()
  return (
    <View style={{ marginHorizontal: 12, marginBottom: 6, gap: 6 }}>
      {files.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {files.map((file, i) => (
            <View
              key={file.uri + i}
              style={{
                width: 72,
                height: 72,
                borderRadius: 12,
                overflow: 'hidden',
                backgroundColor: theme.surface2,
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {PHOTO.test(file.type) ? (
                <Image source={{ uri: file.uri }} style={{ width: 72, height: 72 }} />
              ) : VIDEO.test(file.type) ? (
                <Icon name='video' color={theme.text3} />
              ) : (
                <FileIcon name={file.name} type={file.type} />
              )}
              <View style={{ position: 'absolute', bottom: 2, left: 4, right: 4 }}>
                <T
                  size={9.5}
                  mono
                  color={PHOTO.test(file.type) ? '#fff' : theme.text3}
                  numberOfLines={1}
                >
                  {sizeOf(file.size)}
                </T>
              </View>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Remove {name}', { name: file.name })}
                onPress={() => onRemove(i)}
                hitSlop={6}
                style={{
                  position: 'absolute',
                  top: 3,
                  end: 3,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: 'rgba(5,4,12,0.62)',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Icon name='x' size={13} color='#fff' />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      {notice ? (
        <T size={12.5} color={theme.warning}>
          {notice}
        </T>
      ) : null}
    </View>
  )
}
