import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { validateLogin, validateRegister } from '@shared/validation.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { useFormValidation } from '../lib/useFormValidation.js';
import { Field } from '../components/ui.jsx';

/** Only same-site paths, so ?next= can't bounce a user to another origin. */
const safeNext = (next) => (next && next.startsWith('/') && !next.startsWith('//') ? next : null);
const formData = (form) => Object.fromEntries(new FormData(form));
// An empty display name means "use my username", same as the API.
const registerRules = (b) => validateRegister({ ...b, displayName: b.displayName || undefined });

function AuthShell({ title, intro, children, footer }) {
  return (
    <div className="wrap grid min-h-[calc(100dvh-4rem)] place-items-center py-12">
      <div className="w-full max-w-md">
        <h1 className="text-4xl">{title}</h1>
        <p className="mt-2 text-ink-2">{intro}</p>
        <div className="card mt-8 p-5 sm:p-7">{children}</div>
        <p className="mt-6 text-center text-sm text-ink-2">{footer}</p>
      </div>
    </div>
  );
}

/** Shared submit flow: client rules → API → map a 4xx back onto the fields (CONSTRAINTS R1). */
function useAuthForm(rules, send) {
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(/** @type {string|null} */ (null));
  const v = useFormValidation(useCallback((form) => rules(formData(form)).errors, [rules]));
  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setFormError(null);
    if (!v.validateAll(form)) return;
    setBusy(true);
    try {
      await send(formData(form));
    } catch (err) {
      if (Object.keys(err.fields ?? {}).length) v.showServerErrors(err.fields, form);
      else setFormError(err.message);
      setBusy(false);
    }
  }
  return { ...v, busy, formError, onSubmit };
}

function FormError({ message }) {
  return message ? (
    <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

export function LoginPage() {
  const { ready, user, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const f = useAuthForm(validateLogin, async ({ identifier, password }) => {
    const u = await login(identifier, password);
    navigate(next ?? `/profile/${u.username}`, { replace: true });
  });
  if (ready && user && !f.busy) return <Navigate to={next ?? `/profile/${user.username}`} replace />;

  return (
    <AuthShell
      title="Log in to Canon"
      intro="Update your shelf, rate titles and compare taste."
      footer={
        <>
          New to Canon?{' '}
          <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link-underline tap-target font-medium text-ink">
            Create an account
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={f.onSubmit} onBlur={f.onBlur} onInput={f.onInput} className="space-y-5">
        <FormError message={f.formError} />
        <Field label="Username or email" name="identifier" error={f.errors.identifier}>
          <input className="input" type="text" autoComplete="username" autoCapitalize="none" required maxLength={254} {...f.fieldProps('identifier')} />
        </Field>
        <Field label="Password" name="password" error={f.errors.password}>
          <input className="input" type="password" autoComplete="current-password" required {...f.fieldProps('password')} />
        </Field>
        <button type="submit" className="btn btn-primary w-full" disabled={f.busy}>
          {f.busy ? 'Logging in…' : 'Log in'}
        </button>
        {import.meta.env.DEV && (
          <p className="border-t border-line pt-4 text-center text-xs text-muted">
            Dev only: seeded account <span className="font-mono text-ink-2">demo</span> / <span className="font-mono text-ink-2">canon-demo-2026</span>
          </p>
        )}
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { ready, user, register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const f = useAuthForm(registerRules, async (body) => {
    const u = await register({ ...body, displayName: body.displayName || undefined });
    navigate(next ?? `/profile/${u.username}`, { replace: true });
  });
  if (ready && user && !f.busy) return <Navigate to={next ?? `/profile/${user.username}`} replace />;

  return (
    <AuthShell
      title="Join Canon"
      intro="One shelf for your games, films and series. Free, and your data stays yours."
      footer={
        <>
          Already have an account?{' '}
          <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link-underline tap-target font-medium text-ink">
            Log in
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={f.onSubmit} onBlur={f.onBlur} onInput={f.onInput} className="space-y-5">
        <FormError message={f.formError} />
        <Field label="Username" name="username" error={f.errors.username} hint="3–20 characters: lowercase letters, numbers or underscores.">
          <input
            className="input"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            required
            minLength={3}
            maxLength={20}
            pattern="[a-z0-9_]{3,20}"
            data-pattern-message="Use lowercase letters, numbers or underscores"
            {...f.fieldProps('username')}
          />
        </Field>
        <Field label="Display name (optional)" name="displayName" error={f.errors.displayName}>
          <input className="input" type="text" autoComplete="nickname" maxLength={40} {...f.fieldProps('displayName')} />
        </Field>
        <Field label="Email" name="email" error={f.errors.email}>
          <input className="input" type="email" autoComplete="email" required maxLength={254} {...f.fieldProps('email')} />
        </Field>
        <Field label="Password" name="password" error={f.errors.password} hint="At least 8 characters.">
          <input className="input" type="password" autoComplete="new-password" required minLength={8} {...f.fieldProps('password')} />
        </Field>
        <button type="submit" className="btn btn-primary w-full" disabled={f.busy}>
          {f.busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
