import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import nmkimage from '../static/nmkimage.png';
import logo from '../static/logo.png';
import { cognitoSignUp, cognitoConfirmSignUp } from '../utils/cognito';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { Select } from '../components/ui/Input';
import Alert from '../components/ui/Alert';

type Role = 'user' | 'recruiter';
type View = 'signup' | 'verify' | 'done';

export default function SignupPage() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('signup');
  const [role, setRole] = useState<Role>('user');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  // Recruiter-only
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [designation, setDesignation] = useState('');

  // Verify
  const [verifyEmail, setVerifyEmail] = useState('');
  const [code, setCode] = useState('');

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!fullName.trim() || !email.trim() || !password.trim()) {
      setError('Please fill all required fields (*)');
      return;
    }
    if (role === 'recruiter') {
      if (!email.toLowerCase().endsWith('@nmkglobalinc.com')) {
        setError('Recruiter email must be an @nmkglobalinc.com address');
        return;
      }
      if (!companyName || !industry || !location || !designation) {
        setError('Please fill all mandatory recruiter fields');
        return;
      }
    }

    setLoading(true);
    try {
      await cognitoSignUp(email.trim(), password, {
        email: email.trim(),
        'custom:full_name': fullName.trim(),
        phone_number: phone.trim(),
        'custom:role': role,
        'custom:company_name': companyName.trim(),
        'custom:industry': industry.trim(),
        'custom:website': website.trim(),
        'custom:location': location.trim(),
        'custom:designation': designation.trim(),
      });
      setVerifyEmail(email.trim());
      setView('verify');
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      if (e.code === 'UsernameExistsException') {
        setError('Account already exists. Please verify your email or log in.');
      } else {
        setError(e.message ?? 'Registration failed');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!verifyEmail.trim() || !code.trim()) {
      setError('Please enter both email and verification code');
      return;
    }
    setLoading(true);
    try {
      await cognitoConfirmSignUp(verifyEmail.trim(), code.trim());
      setView('done');
    } catch (err: unknown) {
      setError((err as { message?: string }).message ?? 'Verification failed');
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
      <div className="w-full max-w-2xl">
        {/* Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex h-14 w-14 rounded-2xl shadow-lg mb-4 overflow-hidden">
            <img src={nmkimage} alt="NMK" className="h-full w-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Create Account</h1>
          <p className="text-gray-500 mt-1">Join NMK Recruitment Portal</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-8">
          {error && <Alert type="error" className="mb-5">{error}</Alert>}

          {/* ── Signup form ── */}
          {view === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-5">
              <Select
                label="Role *"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                options={[
                  { value: 'user', label: 'Candidate' },
                  { value: 'recruiter', label: 'Recruiter' },
                ]}
              />

              {role === 'recruiter' && (
                <Alert type="info">
                  Recruiter registration requires an official{' '}
                  <strong>@nmkglobalinc.com</strong> email address.
                </Alert>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <Input
                  label="Full Name *"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Doe"
                  required
                />
                <Input
                  label="Email Address *"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
                <Input
                  label="Phone Number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91XXXXXXXXXX"
                />
                <Input
                  label="Password *"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  required
                />
              </div>

              {role === 'recruiter' && (
                <>
                  <hr className="border-gray-200" />
                  <h3 className="font-semibold text-gray-700">Company Details</h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input label="Company Name *" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
                    <Input label="Industry *" value={industry} onChange={(e) => setIndustry(e.target.value)} required />
                    <Input label="Company Website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." />
                    <Input label="Company Location *" value={location} onChange={(e) => setLocation(e.target.value)} required />
                    <Input label="Your Designation *" value={designation} onChange={(e) => setDesignation(e.target.value)} className="sm:col-span-2" required />
                  </div>
                </>
              )}

              <Button type="submit" fullWidth size="lg" loading={loading}>
                Create Account
              </Button>

              <p className="text-center text-sm text-gray-500">
                Already have an account?{' '}
                <Link to="/login" className="text-brand-600 font-medium hover:underline">
                  Sign in
                </Link>
              </p>
            </form>
          )}

          {/* ── Verify email ── */}
          {view === 'verify' && (
            <form onSubmit={handleVerify} className="space-y-5">
              <Alert type="success">
                Account created! Check your email for a verification code.
              </Alert>
              <Input
                label="Email used during signup"
                type="email"
                value={verifyEmail}
                onChange={(e) => setVerifyEmail(e.target.value)}
                required
              />
              <Input
                label="Verification Code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="6-digit code"
                required
              />
              <Button type="submit" fullWidth loading={loading}>
                Verify Email
              </Button>
              <Button type="button" variant="ghost" fullWidth onClick={() => navigate('/login')}>
                Back to Login
              </Button>
            </form>
          )}

          {/* ── Done ── */}
          {view === 'done' && (
            <div className="text-center space-y-5">
              <Alert type="success">Email verified successfully!</Alert>
              <p className="text-gray-600">You can now log in to NMK Recruitment Portal.</p>
              <Button fullWidth size="lg" onClick={() => navigate('/login')}>
                Go to Login
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
