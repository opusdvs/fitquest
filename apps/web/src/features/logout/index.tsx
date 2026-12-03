import { Button, ContentState } from '../../shared/ui'

export function LogoutState({ failed, retry }: { failed: boolean; retry: () => void }) {
  return failed ? (
    <ContentState
      state="error"
      title="Не удалось подтвердить выход"
      message="Повторите выход из аккаунта."
      action={<Button onClick={retry}>Повторить выход</Button>}
    />
  ) : (
    <ContentState state="loading" title="Выходим из аккаунта…" />
  )
}
