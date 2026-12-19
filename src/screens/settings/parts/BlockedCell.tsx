// Privacy & security's row for the people this account blocked (0.0.4, D2), with how many: it opens
// settings.Blocked, where each is unblocked. A row of its own so the page only places it
import { useNavigation } from '@react-navigation/native'
import { Cell, Group, GroupHeader } from '../../../ui'
import { t } from '../../../i18n'
import { useBlocked } from '../Blocked'

export function BlockedCell() {
  const navigation = useNavigation<any>()
  const people = useBlocked()
  return (
    <>
      <GroupHeader>{t('People')}</GroupHeader>
      <Group>
        <Cell
          icon='eye-off'
          title={t('Blocked people')}
          subtitle={t('Hidden on all your devices and kept out of the rooms you run')}
          value={people === null ? undefined : String(people.length)}
          chevron
          onPress={() => navigation.navigate('settings.Blocked')}
        />
      </Group>
    </>
  )
}
