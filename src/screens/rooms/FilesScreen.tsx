import { useEffect, useState } from 'react'
import { ScrollView } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useRoom, type Room } from '../../store/rooms'
import {
  CapySays,
  ConfirmSheet,
  GroupHeader,
  IconButton,
  MenuSheet,
  Screen,
  T,
  TopBar,
  type MenuItem
} from '../../ui'
import { fromFiles, fromLibrary } from '../chat/lib/pick'
import { named, type Picked } from '../chat/lib/files'
import { sizeOf } from '../chat/lib/words'
import { useRoomId } from './parts/roomParam'
import { useDevPress } from '../../dev/press'
import { AddTo, Crumbs, FileRow, Row, Rows, UploadLine } from './parts/FileRows'
import {
  MoveSheet,
  NameSheet,
  SameSheet,
  VersionsSheet,
  type Pending,
  type Same
} from './parts/FileSheets'
import {
  ask,
  askFiles,
  command,
  folderIn,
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
        <AddTo here={here} inFolder={!!folderId} />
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
      <SameSheet pending={pending} onAnswer={answerSame} onClose={() => setPending(null)} />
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
