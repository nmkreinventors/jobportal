import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import client from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input, { TextArea } from '../../components/ui/Input';
import Alert from '../../components/ui/Alert';
import { PageSpinner } from '../../components/ui/Spinner';

interface RecruiterProfileData {
  full_name: string;
  email: string;
  phone_number?: string;
  designation?: string;
  company_name?: string;
  company_industry?: string;
  company_website?: string;
  company_location?: string;
  bio?: string;
  linkedin_url?: string;
  profile_picture_url?: string;
}

export default function RecruiterProfile() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<RecruiterProfileData | null>(null);
  const [form, setForm] = useState<Partial<RecruiterProfileData>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [editMode, setEditMode] = useState(false);

  function showAlert(type: 'success' | 'error', msg: string) {
    setAlert({ type, msg });
    setTimeout(() => setAlert(null), 4000);
  }

  useEffect(() => {
    client.get('/recruiter/profile')
      .then((r) => {
        setProfile(r.data);
        setForm(r.data);
      })
      .catch(() => showAlert('error', 'Failed to load profile'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await client.put('/recruiter/profile', {
        phone_number: form.phone_number,
        designation: form.designation,
        bio: form.bio,
        linkedin_url: form.linkedin_url,
      });
      setProfile(res.data);
      setEditMode(false);
      showAlert('success', 'Profile updated');
    } catch {
      showAlert('error', 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  }

  async function handlePicUpload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await client.post('/recruiter/profile-picture', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setProfile((p) => p ? { ...p, profile_picture_url: res.data.profile_picture_url } : p);
      showAlert('success', 'Profile photo updated');
    } catch {
      showAlert('error', 'Failed to upload photo');
    } finally {
      setUploading(false);
    }
  }

  if (loading) return <Layout><PageSpinner /></Layout>;

  const initials = (profile?.full_name ?? user?.full_name ?? 'R').slice(0, 2).toUpperCase();

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">My Profile</h1>
          {!editMode && (
            <Button variant="secondary" size="sm" onClick={() => setEditMode(true)}>Edit Profile</Button>
          )}
        </div>

        {alert && <Alert type={alert.type}>{alert.msg}</Alert>}

        {/* Photo */}
        <Card>
          <div className="flex items-center gap-5">
            <div className="relative">
              {profile?.profile_picture_url ? (
                <img src={profile.profile_picture_url} alt="Profile" className="h-20 w-20 rounded-full object-cover" />
              ) : (
                <div className="h-20 w-20 rounded-full bg-brand-600 flex items-center justify-center">
                  <span className="text-white text-xl font-bold">{initials}</span>
                </div>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-0 right-0 h-6 w-6 bg-white border border-gray-300 rounded-full flex items-center justify-center shadow hover:bg-gray-50"
                disabled={uploading}
              >
                <Camera size={12} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handlePicUpload(e.target.files[0])}
              />
            </div>
            <div>
              <p className="text-lg font-semibold text-gray-900">{profile?.full_name}</p>
              <p className="text-sm text-gray-500">{profile?.designation ?? 'Recruiter'} {profile?.company_name ? `· ${profile.company_name}` : ''}</p>
              <p className="text-sm text-gray-400">{profile?.email}</p>
            </div>
          </div>
        </Card>

        {/* Details */}
        <Card>
          <CardHeader title="Professional Details" />
          <div className="space-y-4 mt-4">
            {editMode ? (
              <>
                <Input
                  label="Phone Number"
                  value={form.phone_number ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, phone_number: e.target.value }))}
                />
                <Input
                  label="Designation"
                  value={form.designation ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
                />
                <TextArea
                  label="Bio / About"
                  value={form.bio ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
                  rows={3}
                />
                <Input
                  label="LinkedIn URL"
                  placeholder="https://linkedin.com/in/yourprofile"
                  value={form.linkedin_url ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, linkedin_url: e.target.value }))}
                />
                <div className="flex gap-3">
                  <Button onClick={handleSave} loading={saving}>Save Changes</Button>
                  <Button variant="secondary" onClick={() => { setForm(profile ?? {}); setEditMode(false); }}>Cancel</Button>
                </div>
              </>
            ) : (
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div><dt className="text-gray-400 text-xs">Phone</dt><dd className="text-gray-800">{profile?.phone_number ?? '—'}</dd></div>
                <div><dt className="text-gray-400 text-xs">Designation</dt><dd className="text-gray-800">{profile?.designation ?? '—'}</dd></div>
                <div><dt className="text-gray-400 text-xs">Company</dt><dd className="text-gray-800">{profile?.company_name ?? '—'}</dd></div>
                <div><dt className="text-gray-400 text-xs">Industry</dt><dd className="text-gray-800">{profile?.company_industry ?? '—'}</dd></div>
                <div><dt className="text-gray-400 text-xs">Location</dt><dd className="text-gray-800">{profile?.company_location ?? '—'}</dd></div>
                <div><dt className="text-gray-400 text-xs">LinkedIn</dt><dd className="text-gray-800 truncate">{profile?.linkedin_url ? <a href={profile.linkedin_url} target="_blank" rel="noreferrer" className="text-brand-600 underline">{profile.linkedin_url}</a> : '—'}</dd></div>
                {profile?.bio && (
                  <div className="col-span-2"><dt className="text-gray-400 text-xs">Bio</dt><dd className="text-gray-800 whitespace-pre-line">{profile.bio}</dd></div>
                )}
              </dl>
            )}
          </div>
        </Card>
      </div>
    </Layout>
  );
}
