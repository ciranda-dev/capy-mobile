import { Button, EmptyState, Screen, Spinner, TopBar } from '../../../ui'
import { t } from '../../../i18n'
import { refreshContacts, useContactsFailure } from '../../../store/contacts'

export function ContactsWait({ back, title }: { back: string; title: string }) {
  const failed = useContactsFailure()
  return (
    <Screen>
      <TopBar back={back} title={title} />
      {failed ? (
        <EmptyState title={t('Couldn’t load your contacts')} text={t(failed)}>
          <Button
            small
            kind='primary'
            label={t('Try again')}
            onPress={refreshContacts}
            style={{ marginTop: 10 }}
          />
        </EmptyState>
      ) : (
        <Spinner size={24} />
      )}
    </Screen>
  )
}
