import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { api, useAuth } from '../app/auth';
import { BrandMark } from '../components/BrandMark';

type Mode = 'login' | 'register' | 'forgot' | 'reset';
export function AuthPage({ mode }: { mode: Mode }) {
  const { reload } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const token = new URLSearchParams(location.search).get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [values, setValues] = useState({ email: '', password: '', displayName: '', businessName: '', newPassword: '' });
  const update = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [key]: event.target.value });
  const title = mode === 'login' ? 'Welcome back.' : mode === 'register' ? 'Make room to grow.' : mode === 'forgot' ? 'Reset your password.' : 'Choose a new password.';
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'login' || mode === 'register') {
        await api(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(mode === 'register' ? { email: values.email, password: values.password, displayName: values.displayName, businessName: values.businessName } : { email: values.email, password: values.password }) });
        await reload(); navigate('/', { replace: true });
      } else if (mode === 'forgot') {
        const result = await api<{ message: string; developmentResetUrl?: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: values.email }) });
        setMessage(result.developmentResetUrl ? `${result.message} Local reset link: ${result.developmentResetUrl}` : result.message);
      } else {
        const result = await api<{ message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password: values.newPassword }) });
        setMessage(result.message);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  return <div className="auth-shell">
    <section className="auth-story"><div className="auth-story__brand"><BrandMark /></div><div className="auth-story__body"><span className="auth-overline">A CLEARER WAY TO SELL</span><h1>Your business,<br /><em>one hub.</em></h1><p>Keep the moving parts of your business in view, and make the next good decision with confidence.</p><div className="auth-proof"><ShieldCheck size={17} /><span>Private by design. Built for Nigerian merchants.</span></div></div><div className="auth-story__foot">SELLHUB <span>·</span> YOUR BUSINESS, ONE HUB</div></section>
    <section className="auth-form-side"><div className="auth-form-wrap"><span className="auth-overline">{mode === 'register' ? 'GET STARTED' : mode === 'login' ? 'MERCHANT WORKSPACE' : 'ACCOUNT ACCESS'}</span><h2>{title}</h2><p className="auth-lead">{mode === 'register' ? 'Create your account and set up your business workspace.' : mode === 'login' ? 'Sign in to continue to your workspace.' : mode === 'forgot' ? 'Enter your email and we’ll help you get back in.' : 'Your new password must be at least 10 characters.'}</p>
      <form className="auth-form" onSubmit={submit}>
        {mode === 'register' && <label>Your name<input autoComplete="name" required minLength={2} maxLength={100} value={values.displayName} onChange={update('displayName')} /></label>}
        {mode === 'register' && <label>Business name<input autoComplete="organization" required minLength={2} maxLength={120} value={values.businessName} onChange={update('businessName')} /></label>}
        {mode !== 'reset' && <label>Email address<input type="email" autoComplete="email" required value={values.email} onChange={update('email')} /></label>}
        {(mode === 'login' || mode === 'register') && <label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 10 : 1} maxLength={128} required value={values.password} onChange={update('password')} /></label>}
        {mode === 'reset' && <label>New password<input type="password" autoComplete="new-password" minLength={10} maxLength={128} required value={values.newPassword} onChange={update('newPassword')} /></label>}
        {error && <div className="auth-alert auth-alert--error" role="alert">{error}</div>}{message && <div className="auth-alert" role="status">{message}</div>}
        <button className="auth-submit" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create workspace' : mode === 'forgot' ? 'Send reset link' : 'Update password'} <ArrowRight size={16} /></button>
      </form>
      <div className="auth-links">{mode === 'login' && <><Link to="/forgot-password">Forgot password?</Link><span>New to SellHub? <Link to="/register">Create an account</Link></span></>}{mode === 'register' && <span>Already have an account? <Link to="/login">Sign in</Link></span>}{(mode === 'forgot' || mode === 'reset') && <Link to="/login">Back to sign in</Link>}</div>
      <div className="auth-quiet">Your workspace is protected with encrypted passwords and private sessions.</div>
    </div></section>
  </div>;
}
