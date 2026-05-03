import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, ArrowLeft } from 'lucide-react';
import nmkimage from '../static/nmkimage.png';
import logo from '../static/logo.png';
import { cognitoSignIn, cognitoForgotPassword, cognitoConfirmPassword } from '../utils/cognito';
import { completeLogin } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Alert from '../components/ui/Alert';

type View = 'login' | 'reset-request' | 'reset-confirm';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } })?.from?.pathname ?? '/';

  const [view, setView] = useState<View>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Reset form
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Please enter your email and password');
      return;
    }
    setLoading(true);
    try {
      const { idToken } = await cognitoSignIn(email.trim(), password);
      const userData = await completeLogin(idToken);
      login({ ...userData, id_token: idToken, access_token: idToken });

      if (userData.role === 'recruiter') navigate('/recruiter/dashboard', { replace: true });
      else if (userData.role === 'admin') navigate('/admin/dashboard', { replace: true });
      else navigate('/profile', { replace: true });
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      if (e.code === 'UserNotConfirmedException') setError('Please verify your email before logging in.');
      else if (e.code === 'NotAuthorizedException') setError('Invalid email or password.');
      else setError(e.message ?? 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await cognitoForgotPassword(resetEmail.trim());
      setSuccess('Reset code sent to your email');
      setView('reset-confirm');
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? 'Failed to send reset code');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    setLoading(true);
    try {
      await cognitoConfirmPassword(resetEmail.trim(), resetCode.trim(), newPassword);
      setSuccess('Password reset successful! You can now log in.');
      setView('login');
      setResetCode(''); setNewPassword(''); setConfirmPassword('');
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? 'Reset failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-brand-50 flex items-center justify-center p-4">
      {/* Top-left logo */}
      <div className="absolute top-4 left-4">
        <img src={logo} alt="NMK Global" className="h-10 w-auto rounded-lg object-contain" />
      </div>
      {/* Top-right: back to home */}
      <div className="absolute top-4 right-4">
        <Link
          to="/"
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg shadow-sm hover:text-brand-600 hover:border-brand-200 transition-all duration-150"
        >
          <ArrowLeft size={15} />
          Back to Home
        </Link>
      </div>
      <div className="w-full max-w-md">
        {/* Logo / brand */}
        <div className="text-center mb-8">
          <div className="inline-flex h-14 w-14 rounded-2xl shadow-lg mb-4 overflow-hidden">
            <img src={nmkimage} alt="NMK" className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">NMK Recruitment Portal</h1>
          <p className="text-gray-500 mt-1">
            {view === 'login' ? 'Sign in to your account' : 'Reset your password'}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-8">
          {error && <Alert type="error" className="mb-5">{error}</Alert>}
          {success && <Alert type="success" className="mb-5">{success}</Alert>}

          {/* ── Login form ── */}
          {view === 'login' && (
            <form onSubmit={handleLogin} className="space-y-5">
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-8 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => { setView('reset-request'); setError(''); setSuccess(''); }}
                  className="text-xs text-brand-600 hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <Button type="submit" fullWidth loading={loading} size="lg">
                Sign In
              </Button>

              <p className="text-center text-sm text-gray-500">
                Don't have an account?{' '}
                <Link to="/signup" className="text-brand-600 font-medium hover:underline">
                  Create account
                </Link>
              </p>
            </form>
          )}

          {/* ── Request reset code ── */}
          {view === 'reset-request' && (
            <form onSubmit={handleSendReset} className="space-y-5">
              <Input
                label="Registered Email"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
              <Button type="submit" fullWidth loading={loading}>
                Send Reset Code
              </Button>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                onClick={() => { setView('login'); setError(''); setSuccess(''); }}
              >
                Back to Login
              </Button>
            </form>
          )}

          {/* ── Confirm reset ── */}
          {view === 'reset-confirm' && (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <Input
                label="Registered Email"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                required
              />
              <Input
                label="Verification Code"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                required
              />
              <Input
                label="New Password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Input
                label="Confirm New Password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <Button type="submit" fullWidth loading={loading}>
                Reset Password
              </Button>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                onClick={() => { setView('login'); setError(''); setSuccess(''); }}
              >
                Back to Login
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
