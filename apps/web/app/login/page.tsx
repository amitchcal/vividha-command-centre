import Brand from "../Brand";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <main className="login">
      <form action="/api/login" method="POST" className="card login-card">
        <Brand />
        <h1>CEO <em>sign in</em></h1>
        <p className="muted small">Vividha Enterprise Private Limited</p>
        <input type="hidden" name="next" value={next || ""} />
        <label>Password<input name="password" type="password" autoFocus required /></label>
        {error && <p className="err">Wrong password.</p>}
        <button className="btn primary" type="submit">Sign in</button>
      </form>
    </main>
  );
}
