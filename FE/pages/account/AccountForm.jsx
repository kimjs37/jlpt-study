import { Button, Form } from "../../components/common.jsx";

export function AccountForm({
  name, password, register, busy, onName, onPassword, onSubmit, onToggle,
}) {
  return <>
    <div className="account-bar">
      <h2>{register ? "회원가입" : "로그인"}</h2>
      <Button variant="secondary" disabled={busy} onClick={onToggle}>
        {register ? "로그인으로" : "회원가입"}
      </Button>
    </div>
    <Form id="profileForm" busy={busy} onSubmit={onSubmit}>
      <label htmlFor="username">아이디</label>
      <input id="username" autoComplete="username" type="text" minLength={3} maxLength={32}
        required value={name} onChange={event => onName(event.target.value)} disabled={busy} />
      <label htmlFor="password">비밀번호</label>
      <input id="password" autoComplete={register ? "new-password" : "current-password"} type="password"
        minLength={8} maxLength={128} required value={password}
        onChange={event => onPassword(event.target.value)} disabled={busy} />
      <Button type="submit" disabled={busy}>{register ? "가입하고 시작" : "로그인"}</Button>
    </Form>
  </>;
}
