import Brand from "../Brand";
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <main className="login">
      <form action="/api/login" method="POST" className="card login-card">
        <Brand />
        <h1>Sign in to the <em>demo</em></h1>
        <p className="muted small">AccelPro Digital Marketing Academy · IYA Buildathon demo</p>
        <input type="hidden" name="next" value={next || ""} />
        <label>Demo password<input name="password" type="password" autoFocus required /></label>
        {error && <p className="err">Wrong password.</p>}
        <button className="btn primary" type="submit">Sign in</button>
      </form>
    </main>
  );
}
