import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Button, ConfirmSheet, Icon, Input, Sheet, T } from '../../../ui'
import { TEXT, fitsLimit } from '../../../lib/limits'
import type { Picked } from '../../chat/lib/files'
import { sizeOf } from '../../chat/lib/words'
import { allFolders, command, parentOf, type FileNode, type FolderNode } from '../lib/roomFiles'

export type Same = { id: string; name: string; size: number; mayReplace: boolean }
export type Pending = { picked: Picked[]; same: Same[] } | null

export function SameSheet({
  pending,
  onAnswer,
  onClose
}: {
  pending: Pending
  onAnswer: (same: 'version' | 'both' | 'replace') => void
  onClose: () => void
}) {
  const theme = useTheme()
  const sameOne = pending?.same[0]
  const mayReplace = !!pending && pending.same.every((one) => one.mayReplace)
  return (
    <ConfirmSheet
      visible={!!pending}
      title={t('A file with this name is here')}
      body={[
        t('You already have a file with this name here.') + ' ' + t('Add it as a new version?'),
        ...(mayReplace
          ? [
              t(
                'Replace takes the old file out of the room’s Files for everyone and off this device. People who already downloaded it keep their copy.'
              )
            ]
          : []),
        t('Keep both adds it beside the other, with a number after its name.')
      ]}
      stack={[
        { label: t('Add as new version'), kind: 'primary', onPress: () => onAnswer('version') },
        { label: t('Keep both'), onPress: () => onAnswer('both') },
        ...(mayReplace
          ? [
              {
                label: t('Replace it'),
                kind: 'danger' as const,
                onPress: () => onAnswer('replace')
              }
            ]
          : [])
      ]}
      onClose={onClose}
    >
      {sameOne ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
          <Icon name='doc' size={22} color={theme.text3} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight={600} numberOfLines={1}>
              {sameOne.name}
            </T>
            <T size={12.5} mono color={theme.text3}>
              {sizeOf(sameOne.size)}
            </T>
          </View>
        </View>
      ) : null}
    </ConfirmSheet>
  )
}

export function MoveSheet({
  tree,
  node,
  onClose,
  onMove
}: {
  tree: FolderNode | null
  node: FileNode | FolderNode | null
  onClose: () => void
  onMove: (parent: string) => void
}) {
  const theme = useTheme()
  const now = node ? parentOf(tree, node.id) : ''
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => setPicked(null), [node])
  const choices = [
    { id: '', names: [t('The top of Files')] },
    ...allFolders(tree, node?.kind === 'folder' ? node.id : '')
  ]
  const chosen = picked ?? now
  return (
    <Sheet visible={!!node} onClose={onClose} scroll>
      <T
        size={20}
        weight={700}
        lineHeight={26}
        style={{ paddingHorizontal: 4, paddingBottom: 8 }}
        accessibilityRole='header'
      >
        {node ? t('Move “{name}” to…', { name: node.shownAs }) : ''}
      </T>
      {choices.map((choice) => {
        const on = choice.id === chosen
        return (
          <Pressable
            key={choice.id || 'top'}
            accessibilityRole='radio'
            accessibilityState={{ checked: on }}
            onPress={() => setPicked(choice.id)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 52,
              paddingHorizontal: 12,
              borderRadius: theme.android ? 16 : 12,
              backgroundColor: pressed
                ? theme.rowPressed
                : on
                  ? theme.surfaceSelected
                  : 'transparent'
            })}
          >
            <Icon name='folder' size={22} color={theme.text2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={16} weight={500} numberOfLines={1}>
                {choice.names.join(' › ')}
              </T>
              {choice.id === now ? (
                <T size={13} color={theme.text3}>
                  {t('Where it is now')}
                </T>
              ) : null}
            </View>
            {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
          </Pressable>
        )
      })}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Button label={t('Cancel')} kind='quiet' onPress={onClose} style={{ flex: 1 }} shrink />
        <Button
          label={t('Move here')}
          kind='primary'
          disabled={chosen === now}
          onPress={() => onMove(chosen)}
          style={{ flex: 1 }}
          shrink
        />
      </View>
    </Sheet>
  )
}

export function VersionsSheet({
  roomId,
  file,
  onClose
}: {
  roomId: string
  file: FileNode | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [list, setList] = useState<any[] | null>(null)
  useEffect(() => {
    setList(null)
    if (!file) return
    bus
      .request({ type: 'get-file-versions', roomId, id: file.id }, 'file-versions')
      .then((answer: any) => setList(Array.isArray(answer.versions) ? answer.versions : []))
      .catch(() => setList([]))
  }, [roomId, file])
  return (
    <Sheet visible={!!file} onClose={onClose} scroll>
      <T
        size={20}
        weight={700}
        lineHeight={26}
        style={{ paddingHorizontal: 4, paddingBottom: 4 }}
        accessibilityRole='header'
      >
        {t('Versions')}
      </T>
      <T size={13} color={theme.text3} style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
        {file && file.versions > 1
          ? t('{count} versions · each kept in the history', { count: file.versions })
          : ''}
      </T>
      {(list || []).map((version, i) => {
        const id = String(version.version ?? version.id ?? i)
        const current = i === 0
        return (
          <View
            key={id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 52,
              paddingHorizontal: 12
            }}
          >
            <Icon name='doc' size={22} color={theme.text2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={15} weight={500}>
                {Number(version.at) ? new Date(Number(version.at)).toLocaleString() : '—'}
              </T>
              <T size={12.5} mono color={theme.text3}>
                {sizeOf(Number(version.size) || 0)}
              </T>
            </View>
            {current ? (
              <T size={13} weight={600} color={theme.accent}>
                {t('Current')}
              </T>
            ) : (
              <Button
                small
                label={t('Restore')}
                onPress={() => {
                  onClose()
                  command({
                    type: 'restore-file-version',
                    roomId,
                    id: file!.id,
                    version: id
                  }).catch(() => {})
                }}
              />
            )}
          </View>
        )
      })}
      <Button label={t('Close')} kind='quiet' wide onPress={onClose} style={{ marginTop: 8 }} />
    </Sheet>
  )
}

export function NameSheet({
  naming,
  onClose,
  onSave
}: {
  naming: { id: string | null; parent: string; name: string } | null
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [name, setName] = useState('')
  useEffect(() => setName(naming?.name || ''), [naming])
  const limit = TEXT.fileName
  const ok = name.trim().length > 0 && fitsLimit(name, limit) && name !== naming?.name
  return (
    <Sheet visible={!!naming} onClose={onClose}>
      <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {naming?.id ? t('Rename') : t('New folder')}
        </T>
        <Input
          value={name}
          onChangeText={setName}
          autoFocus
          placeholder={t('Folder name')}
          accessibilityLabel={naming?.id ? t('Rename') : t('Folder name')}
          limit={limit}
          returnKeyType='done'
          onSubmitEditing={() => ok && onSave(name.trim())}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={t('Cancel')} kind='quiet' onPress={onClose} style={{ flex: 1 }} shrink />
          <Button
            label={naming?.id ? t('Save') : t('Create')}
            kind='primary'
            disabled={!ok}
            onPress={() => onSave(name.trim())}
            style={{ flex: 1 }}
            shrink
          />
        </View>
      </View>
    </Sheet>
  )
}
