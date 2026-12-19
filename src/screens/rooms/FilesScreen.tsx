// A room's Files (13.21; the phone's M8·a–d; the desktop's chat/filespanel.js and filesstate.js on
// a phone): the crumbs, "Add to:" the folder this screen shows (the top by default; the "Files"
// crumb goes back to it), the folders then the files, each file's line with its size, its versions
// and what this phone has of it, measured by the worker. + adds from the Files app or the photos;
// a name already here asks first (Add as new version · Keep both · Replace it · Cancel). A row
// opens its menu as a sheet of rows: Download / Save, Versions, Upload a new version…, Move to…
// (a choice sheet: no drag on a phone), Rename, then the removals apart. A secure room has no
// Files (6.3). Nothing here is a guess: sizes, states and speeds are the worker's.
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useRoom, nameOf, type Room } from '../../store/rooms'
import {
  Button,
  CapySays,
  ConfirmSheet,
  GroupHeader,
  Icon,
  IconButton,
  Input,
  MenuSheet,
  Screen,
  Sheet,
  T,
  TopBar,
  type MenuItem
} from '../../ui'
import { TEXT, fitsLimit } from '../../lib/limits'
import { fromFiles, fromLibrary } from '../chat/lib/pick'
import { named, type Picked } from '../chat/lib/files'
import { measuredParts, sizeOf } from '../chat/lib/words'
import { useRoomId } from './parts/roomParam'
import { useDevPress } from '../../dev/press'
import {
  allFolders,
  ask,
  askFiles,
  command,
  folderIn,
  parentOf,
  pathTo,
  stateOf,
  useRoomFiles,
  wire,
  type FileNode,
  type FolderNode,
  type Transfer
} from './lib/roomFiles'

wire()

export function FilesScreen() {
  const room = useRoom(useRoomId())
  if (!room) return <Screen>{null}</Screen>
  if (room.secure) {
    return (
      <Screen>
        <TopBar back={room.name || t('Room')} title={t('Files')} />
        <T muted align='center' style={{ margin: 24 }}>
          {t('Nothing here is kept: a secure room has only its chat.')}
        </T>
      </Screen>
    )
  }
  return <Files room={room} />
}

type Same = { id: string; name: string; size: number; mayReplace: boolean }
type Pending = { picked: Picked[]; same: Same[] } | null

function Files({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const folderId = typeof route.params?.folder === 'string' ? route.params.folder : ''
  const data = useRoomFiles(room.id)
  const [adding, setAdding] = useState(false)
  const [naming, setNaming] = useState<{ id: string | null; parent: string; name: string } | null>(
    null
  )
  const [menu, setMenu] = useState<FileNode | FolderNode | null>(null)
  const [moving, setMoving] = useState<FileNode | FolderNode | null>(null)
  const [versions, setVersions] = useState<FileNode | null>(null)
  const [removing, setRemoving] = useState<FileNode | FolderNode | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [said, setSaid] = useState('')

  useEffect(() => {
    askFiles(room.id)
  }, [room.id])

  const say = (words: string) => {
    setSaid(words)
    setTimeout(() => setSaid((now) => (now === words ? '' : now)), 6000)
  }
  const fail = (err: any) => say(t(String(err?.message || 'Something went wrong. Try again.')))

  const tree = data.tree
  const folder = folderIn(tree, folderId)
  const crumbs = pathTo(tree, folderId)
  const here = folder ? folder.shownAs || folder.name : ''
  const myKey = [...room.members.values()].find((member) => member.me)?.key || ''
  const mayRemove = (node: FileNode | FolderNode) =>
    data.runs || (node.kind === 'file' ? node.by === myKey : allMine(node, myKey))

  // ---- adding: what was picked, asked about first when a name is already here (16.4)

  const pick = async (from: 'files' | 'library') => {
    setAdding(false)
    try {
      const picked = from === 'files' ? await fromFiles() : await fromLibrary(10)
      if (picked.length === 0) return
      await checkThenAdd(picked)
    } catch (err) {
      fail(err)
    }
  }

  const checkThenAdd = async (picked: Picked[]) => {
    try {
      const paths = picked.map((one) => named(one))
      try {
        const answer: any = await ask(
          {
            type: 'check-room-files',
            roomId: room.id,
            parent: folderId,
            paths: paths.map((one) => one.path)
          },
          'room-files-check'
        )
        const same: Same[] = Array.isArray(answer.same) ? answer.same : []
        if (same.length > 0) {
          setPending({ picked, same })
          return
        }
      } finally {
        for (const one of paths) one.done()
      }
      await upload(picked, 'version')
    } catch (err) {
      fail(err)
    }
  }

  // A dev build's add with no system picker (a simulator can't be tapped): the files a check put
  // in the app's Documents/capy-dev-files, as the pickers hand them over
  useDevPress('Dev add files', () => {
    const dir = new Directory(Paths.document, 'capy-dev-files')
    const picked = dir.exists
      ? dir
          .list()
          .filter((entry): entry is File => entry instanceof File)
          .map((file) => ({
            uri: file.uri,
            name: file.name,
            size: file.size ?? 0,
            type: 'application/octet-stream'
          }))
      : []
    if (picked.length) checkThenAdd(picked)
  })

  const upload = async (picked: Picked[], same: 'version' | 'both' | 'replace') => {
    const paths = picked.map((one) => named(one))
    try {
      const answer: any = await ask(
        {
          type: 'add-room-files',
          roomId: room.id,
          parent: folderId,
          paths: paths.map((one) => one.path),
          same
        },
        'room-files-added'
      )
      const identical = Array.isArray(answer.identical) ? answer.identical : []
      if (identical.length > 0) say(t('This exact file is already here'))
    } catch (err) {
      fail(err)
    } finally {
      for (const one of paths) one.done()
    }
  }

  const newVersion = async (file: FileNode) => {
    try {
      const [picked] = await fromFiles()
      if (!picked) return
      const path = named(picked)
      try {
        await ask(
          { type: 'add-file-version', roomId: room.id, id: file.id, path: path.path },
          'room-files-added'
        )
      } finally {
        path.done()
      }
    } catch (err) {
      fail(err)
    }
  }

  // ---- a file's bytes: download, pause, resume, cancel, and Save (the share sheet)

  const control = (transfer: Transfer, action: 'pause' | 'resume' | 'cancel') =>
    command({ type: 'control-download', roomId: room.id, version: transfer.version, action }).catch(
      fail
    )
  const download = (node: FileNode | FolderNode) =>
    command({ type: 'download-room-file', roomId: room.id, id: node.id }).catch(fail)
  const save = async (file: FileNode) => {
    try {
      const dir = new Directory(Paths.cache, 'capy-save', String(Date.now()))
      dir.create({ intermediates: true, idempotent: true })
      const dest = new File(dir, safeName(file.shownAs))
      const path = decodeURIComponent(dest.uri.replace(/^file:\/\//, ''))
      await ask(
        { type: 'save-room-file', roomId: room.id, id: file.id, dest: path },
        'room-file-saved'
      )
      await Sharing.shareAsync(dest.uri, {
        dialogTitle: file.shownAs,
        mimeType: file.type || undefined
      })
    } catch (err) {
      fail(err)
    }
  }

  const removeHere = async (node: FileNode | FolderNode) => {
    try {
      const answer: any = await bus.request(
        { type: 'remove-room-file-here', roomId: room.id, id: node.id },
        'room-file-removed'
      )
      const bytes = Number(answer?.bytes) || 0
      say(
        bytes > 0
          ? t('Removed from this device · {size} freed', { size: sizeOf(bytes) })
          : t('Removed from this device')
      )
    } catch (err) {
      fail(err)
    }
  }

  // ---- the menus

  const fileItems = (file: FileNode): MenuItem[] => {
    const { state, transfer } = stateOf(file, data.transfers)
    const items: MenuItem[] = []
    if (state === 'downloaded') {
      items.push({
        icon: 'download',
        label: t('Save…'),
        hint: sizeOf(file.size),
        run: () => save(file)
      })
    } else if (state === 'downloading' && transfer) {
      items.push({ icon: 'pause', label: t('Pause'), run: () => control(transfer, 'pause') })
      items.push({ icon: 'x', label: t('Cancel download'), run: () => control(transfer, 'cancel') })
    } else if (state === 'paused' && transfer) {
      items.push({ icon: 'play', label: t('Resume'), run: () => control(transfer, 'resume') })
      items.push({ icon: 'x', label: t('Cancel download'), run: () => control(transfer, 'cancel') })
    } else if (state === 'waiting' && transfer) {
      items.push({ icon: 'x', label: t('Cancel download'), run: () => control(transfer, 'cancel') })
    } else {
      items.push({
        icon: 'download',
        label: state === 'failed' ? t('Try again') : t('Download'),
        hint: sizeOf(file.size),
        run: () => download(file)
      })
    }
    items.push(
      {
        icon: 'layers',
        label: t('Versions'),
        hint:
          file.versions > 1
            ? t('{count} versions · each kept in the history', { count: file.versions })
            : undefined,
        run: () => setTimeout(() => setVersions(file), 350)
      },
      { icon: 'upload', label: t('Upload a new version…'), run: () => newVersion(file) },
      { icon: 'folder', label: t('Move to…'), run: () => setTimeout(() => setMoving(file), 350) },
      {
        icon: 'pencil',
        label: t('Rename'),
        run: () => setTimeout(() => setNaming({ id: file.id, parent: '', name: file.name }), 350)
      }
    )
    if (state === 'downloaded') {
      items.push({
        icon: 'trash',
        label: t('Remove from this device'),
        hint: sizeOf(file.size),
        danger: true,
        run: () => removeHere(file)
      })
    }
    if (mayRemove(file)) {
      items.push({
        icon: 'trash',
        label: t('Remove from Files'),
        hint: t(
          'It leaves the room’s Files for everyone; people who downloaded it keep their copy'
        ),
        danger: true,
        run: () => setTimeout(() => setRemoving(file), 350)
      })
    }
    return items
  }

  const folderItems = (node: FolderNode): MenuItem[] => {
    const items: MenuItem[] = [
      { icon: 'download', label: t('Download the folder'), run: () => download(node) },
      {
        icon: 'plus',
        label: t('New folder inside'),
        run: () => setTimeout(() => setNaming({ id: null, parent: node.id, name: '' }), 350)
      },
      { icon: 'folder', label: t('Move to…'), run: () => setTimeout(() => setMoving(node), 350) },
      {
        icon: 'pencil',
        label: t('Rename'),
        run: () => setTimeout(() => setNaming({ id: node.id, parent: '', name: node.name }), 350)
      },
      {
        icon: 'trash',
        label: t('Remove folder from this device'),
        danger: true,
        run: () => removeHere(node)
      }
    ]
    if (mayRemove(node)) {
      items.push({
        icon: 'trash',
        label: t('Remove from Files'),
        danger: true,
        run: () => setTimeout(() => setRemoving(node), 350)
      })
    }
    return items
  }

  const sameOne = pending?.same[0]
  const mayReplace = !!pending && pending.same.every((one) => one.mayReplace)
  const answerSame = (same: 'version' | 'both' | 'replace') => {
    const picked = pending?.picked || []
    setPending(null)
    upload(picked, same)
  }

  return (
    <Screen>
      <TopBar
        back={room.name || t('Room')}
        title={t('Files')}
        actions={
          <IconButton name='plus' label={t('Add to Files')} onPress={() => setAdding(true)} />
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Crumbs
          crumbs={crumbs}
          onTop={() => navigation.navigate('rooms.Files', { roomId: room.id, folder: '' })}
          onFolder={(id) => navigation.navigate('rooms.Files', { roomId: room.id, folder: id })}
        />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginHorizontal: 16,
            marginTop: 6
          }}
        >
          <View
            accessibilityLabel={t('Add to:') + ' ' + (here || t('The top of Files'))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 10,
              minHeight: 28,
              borderRadius: 999,
              backgroundColor: theme.accentSoft,
              borderWidth: 1,
              borderColor: theme.accentBorder
            }}
          >
            <Icon name='folder' size={14} color={theme.accent} />
            <T size={12.5} weight={600} color={theme.accent} numberOfLines={1}>
              {t('Add to:') + ' ' + (here || t('The top of Files'))}
            </T>
          </View>
          {folderId ? (
            <T size={12.5} color={theme.text3} style={{ flexShrink: 1 }}>
              {t('· tap “Files” to add at the top')}
            </T>
          ) : null}
        </View>
        {data.upload ? <UploadLine upload={data.upload} /> : null}
        {said ? (
          <T
            size={13}
            color={theme.text2}
            accessibilityLiveRegion='polite'
            style={{ marginHorizontal: 20, marginTop: 10 }}
          >
            {said}
          </T>
        ) : null}
        {!tree ? (
          <T muted align='center' style={{ marginTop: 40 }}>
            {data.failed ? t('Something went wrong. Try again.') : t('Loading…')}
          </T>
        ) : !folder ? (
          <T muted align='center' style={{ marginTop: 40 }}>
            {t('Removed from Files')}
          </T>
        ) : (
          <>
            {folder.folders.length > 0 ? (
              <>
                <GroupHeader>{t('Folders')}</GroupHeader>
                <Rows>
                  {folder.folders.map((child) => (
                    <Row
                      key={child.id}
                      icon='folder'
                      tint
                      title={child.shownAs}
                      line={
                        child.count === 1 ? t('1 file') : t('{count} files', { count: child.count })
                      }
                      onPress={() =>
                        navigation.push('rooms.Files', { roomId: room.id, folder: child.id })
                      }
                      onLongPress={() => setMenu(child)}
                    />
                  ))}
                </Rows>
              </>
            ) : null}
            {folder.files.length > 0 ? (
              <>
                <GroupHeader>{t('Files')}</GroupHeader>
                <Rows>
                  {folder.files.map((file) => (
                    <FileRow
                      key={file.id}
                      room={room}
                      file={file}
                      transfers={data.transfers}
                      onPress={() => setMenu(file)}
                    />
                  ))}
                </Rows>
              </>
            ) : null}
            {folder.folders.length === 0 && folder.files.length === 0 ? (
              <T muted align='center' style={{ marginTop: 32 }}>
                {t('Nothing yet')}
              </T>
            ) : null}
            <CapySays style={{ marginTop: 20 }}>
              {t(
                'Anyone in the room can add files here. A file comes only over a direct connection to someone who has it.'
              )}
            </CapySays>
          </>
        )}
      </ScrollView>

      <MenuSheet
        visible={adding}
        onClose={() => setAdding(false)}
        items={[
          { icon: 'doc', label: t('Upload files…'), run: () => pick('files') },
          { icon: 'image', label: t('Photos and videos'), run: () => pick('library') },
          {
            icon: 'folder',
            label: t('New folder'),
            run: () => setTimeout(() => setNaming({ id: null, parent: folderId, name: '' }), 350)
          }
        ]}
      />
      <MenuSheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={menu ? menu.shownAs : undefined}
        items={menu ? (menu.kind === 'file' ? fileItems(menu) : folderItems(menu)) : []}
      />
      <MoveSheet
        tree={tree}
        node={moving}
        onClose={() => setMoving(null)}
        onMove={(parent) => {
          const node = moving
          setMoving(null)
          if (node) {
            command({ type: 'move-room-file', roomId: room.id, id: node.id, parent }).catch(fail)
          }
        }}
      />
      <VersionsSheet roomId={room.id} file={versions} onClose={() => setVersions(null)} />
      <NameSheet
        naming={naming}
        onClose={() => setNaming(null)}
        onSave={async (name) => {
          const now = naming
          setNaming(null)
          if (!now) return
          try {
            if (now.id) {
              await command({ type: 'rename-room-file', roomId: room.id, id: now.id, name })
            } else {
              await ask(
                { type: 'add-room-folder', roomId: room.id, parent: now.parent, name },
                'room-folder-added'
              )
            }
          } catch (err) {
            fail(err)
          }
        }}
      />
      <ConfirmSheet
        visible={!!removing}
        title={removing ? t('Remove “{name}” from Files?', { name: removing.shownAs }) : ''}
        body={[
          t(
            'It leaves the room’s Files for everyone and stops being shared from this phone. People who already downloaded it keep their copy.'
          )
        ]}
        confirmLabel={t('Remove')}
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const node = removing
          setRemoving(null)
          if (node) command({ type: 'delete-room-file', roomId: room.id, id: node.id }).catch(fail)
        }}
      />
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
          { label: t('Add as new version'), kind: 'primary', onPress: () => answerSame('version') },
          { label: t('Keep both'), onPress: () => answerSame('both') },
          ...(mayReplace
            ? [
                {
                  label: t('Replace it'),
                  kind: 'danger' as const,
                  onPress: () => answerSame('replace')
                }
              ]
            : [])
        ]}
        onClose={() => setPending(null)}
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
    </Screen>
  )
}

function allMine(folder: FolderNode, key: string): boolean {
  if (!key || folder.by !== key) return false
  return (
    folder.files.every((file) => file.by === key) && folder.folders.every((f) => allMine(f, key))
  )
}

function safeName(name: string) {
  const clean = String(name || 'file')
    // eslint-disable-next-line no-control-regex
    .replace(/[/\\:*?"<>|\u0000-\u001f]+/g, '_')
    .slice(0, 120)
  return clean || 'file'
}

function Crumbs({
  crumbs,
  onTop,
  onFolder
}: {
  crumbs: FolderNode[]
  onTop: () => void
  onFolder: (id: string) => void
}) {
  const theme = useTheme()
  const parts = [
    { id: '', name: t('Files') },
    ...crumbs.map((one) => ({ id: one.id, name: one.shownAs }))
  ]
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 4,
        marginHorizontal: 16,
        marginTop: 2
      }}
    >
      {parts.map((part, i) => {
        const last = i === parts.length - 1
        return (
          <View
            key={part.id || 'top'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            {i > 0 ? <Icon name='chev-r' size={14} color={theme.text4} /> : null}
            <Pressable
              accessibilityRole='button'
              accessibilityState={{ selected: last }}
              disabled={last}
              onPress={() => (part.id ? onFolder(part.id) : onTop())}
              hitSlop={8}
            >
              <T size={13.5} weight={last ? 600 : 500} color={last ? theme.text : theme.text3}>
                {part.name}
              </T>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

function Rows({ children }: { children: React.ReactNode }) {
  const theme = useTheme()
  return (
    <View
      style={
        theme.ios
          ? {
              marginHorizontal: 16,
              marginTop: 8,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface,
              overflow: 'hidden'
            }
          : { marginTop: 4 }
      }
    >
      {children}
    </View>
  )
}

function Row({
  icon,
  tint,
  title,
  line,
  progress,
  onPress,
  onLongPress
}: {
  icon: string
  tint?: boolean
  title: string
  line: string
  progress?: number | null // 0–100, while it downloads
  onPress: () => void
  onLongPress?: () => void
}) {
  const theme = useTheme()
  useDevPress(title, onPress)
  useDevPress('Menu ' + title, onLongPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title + ', ' + line}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingHorizontal: theme.android ? 20 : 14,
        backgroundColor: pressed ? theme.rowPressed : 'transparent',
        borderBottomWidth: 1,
        borderColor: theme.border
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 10,
          backgroundColor: tint ? theme.accentSoft : theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={icon} size={20} color={tint ? theme.accent : theme.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight={600} numberOfLines={1}>
          {title}
        </T>
        <T size={13} color={theme.text3} numberOfLines={2}>
          {line}
        </T>
        {progress !== null && progress !== undefined ? (
          <View
            style={{ height: 3, borderRadius: 2, backgroundColor: theme.borderMuted, marginTop: 3 }}
          >
            <View
              style={{
                width: `${progress}%`,
                height: 3,
                borderRadius: 2,
                backgroundColor: theme.accent
              }}
            />
          </View>
        ) : null}
      </View>
      <Icon name='chev-r' size={18} color={theme.text4} />
    </Pressable>
  )
}

// A file's line (the desktop's statusOf): its size, then what this phone has of it, measured
function FileRow({
  room,
  file,
  transfers,
  onPress
}: {
  room: Room
  file: FileNode
  transfers: Transfer[]
  onPress: () => void
}) {
  const { state, transfer } = stateOf(file, transfers)
  const parts = [sizeOf(file.size)]
  let progress: number | null = null
  if (state === 'downloading' && transfer) {
    progress = transfer.total
      ? Math.min(100, Math.floor((100 * transfer.bytes) / transfer.total))
      : 0
    parts.push(
      [
        t('{got} of {size}', { got: sizeOf(transfer.bytes), size: sizeOf(transfer.total) }),
        ...measuredParts({ speed: transfer.speed, left: transfer.left, sources: transfer.sources })
      ].join(' · ')
    )
  } else if (state === 'waiting' && transfer) {
    parts.push(
      transfer.needsKey
        ? t('Waiting for its key from a member')
        : transfer.relayed
          ? t('Waiting for a direct connection to {name}', { name: nameOf(room, transfer.from) })
          : t('No direct connection to anyone who has it')
    )
  } else if (state === 'paused' && transfer) {
    parts.push(
      t('Paused') +
        ' · ' +
        t('{got} of {size}', { got: sizeOf(transfer.bytes), size: sizeOf(transfer.total) })
    )
  } else if (state === 'failed' && transfer) {
    parts.push(t('Didn’t finish: {reason}', { reason: t(transfer.error || 'it stopped') }))
  } else if (state === 'downloaded') {
    parts.push(t('On this phone'))
  } else if (file.removed) {
    parts.push(t('Removed from this device'))
  }
  if (file.versions > 1) parts.push(t('{count} versions', { count: file.versions }))
  return (
    <Row
      icon={/^image\//.test(file.type) ? 'image' : /^video\//.test(file.type) ? 'video' : 'doc'}
      title={file.shownAs}
      line={parts.join(' · ')}
      progress={progress}
      onPress={onPress}
    />
  )
}

function UploadLine({
  upload
}: {
  upload: { bytes: number; total: number; speed?: number | null; left?: number | null }
}) {
  const theme = useTheme()
  const percent = upload.total ? Math.min(100, Math.floor((100 * upload.bytes) / upload.total)) : 0
  const words = [
    t('Adding · {got} of {size}', { got: sizeOf(upload.bytes), size: sizeOf(upload.total) }),
    ...measuredParts({ speed: upload.speed ?? null, left: upload.left ?? null })
  ].join(' · ')
  return (
    <View
      accessibilityRole='progressbar'
      accessibilityLabel={words}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ marginHorizontal: 16, marginTop: 12, gap: 6 }}
    >
      <T size={13} color={theme.text2}>
        {words}
      </T>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.borderMuted }}>
        <View
          style={{
            width: `${percent}%`,
            height: 3,
            borderRadius: 2,
            backgroundColor: theme.accent
          }}
        />
      </View>
    </View>
  )
}

// Move to…: the folders as a choice sheet, the top first, where it is now said; a folder is never
// offered itself or what is inside it (M8·d)
function MoveSheet({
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

// A file's versions, newest first: the current one said, any older one made current again
function VersionsSheet({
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

// A new folder's name, or a rename: one field held to the worker's limit (16w)
function NameSheet({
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
