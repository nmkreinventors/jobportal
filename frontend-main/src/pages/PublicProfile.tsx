import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Mail, Phone, ExternalLink } from 'lucide-react';
import { getPublicProfile } from '../api/candidate';
import { CandidateProfile } from '../types';
import { PageSpinner } from '../components/ui/Spinner';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import Navbar from '../components/layout/Navbar';

const S3_BUCKET = import.meta.env.VITE_S3_BUCKET_NAME ?? 'candidate-profile-assets';

function profileImageUrl(key?: string) {
  if (!key) return null;
  if (key.startsWith('http')) return key;
  return `https://${S3_BUCKET}.s3.amazonaws.com/${key}`;
}

function fmtDate(d?: string) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export default function PublicProfile() {
  const [params] = useSearchParams();
  const username = params.get('username');
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!username) { setError('Invalid profile link'); setLoading(false); return; }
    getPublicProfile(username)
      .then(setProfile)
      .catch(() => setError('Profile not found or not public'))
      .finally(() => setLoading(false));
  }, [username]);

  if (loading) return <><Navbar /><PageSpinner /></>;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="mx-auto max-w-4xl px-4 py-10 space-y-5">
        {error && <Alert type="error">{error}</Alert>}
        {profile && (
          <>
            {/* Header */}
            <div className="bg-white rounded-2xl border border-gray-200 p-8 flex gap-7 items-start">
              {profileImageUrl(profile.profile_picture) ? (
                <img
                  src={profileImageUrl(profile.profile_picture)!}
                  alt={profile.full_name}
                  className="h-28 w-28 rounded-xl object-cover border border-gray-200 shrink-0"
                />
              ) : (
                <div className="h-28 w-28 rounded-xl bg-brand-600 flex items-center justify-center text-white text-3xl font-bold shrink-0">
                  {profile.full_name?.[0] ?? '?'}
                </div>
              )}
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{profile.full_name}</h1>
                {profile.headline && (
                  <p className="text-brand-600 font-medium mt-1">{profile.headline}</p>
                )}
                <div className="flex flex-wrap gap-4 mt-3 text-sm text-gray-500">
                  {profile.experience_years !== undefined && (
                    <span>{profile.experience_years} years experience</span>
                  )}
                  {profile.location && (
                    <span className="flex items-center gap-1"><MapPin size={14} />{profile.location}</span>
                  )}
                  {profile.email && (
                    <span className="flex items-center gap-1"><Mail size={14} />{profile.email}</span>
                  )}
                  {profile.phone_number && (
                    <span className="flex items-center gap-1"><Phone size={14} />{profile.phone_number}</span>
                  )}
                </div>
              </div>
            </div>

            {/* About */}
            {profile.summary && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-3">About</h2>
                <p className="text-gray-600 leading-relaxed">{profile.summary}</p>
              </div>
            )}

            {/* Skills */}
            {profile.skills?.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Skills</h2>
                <div className="flex flex-wrap gap-2">
                  {profile.skills.map((s, i) => (
                    <Badge key={i} variant="blue">{s.name}</Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Experience */}
            {profile.experience?.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Experience</h2>
                <div className="space-y-5">
                  {profile.experience.map((e, i) => (
                    <div key={i} className="border-b border-gray-100 last:border-0 pb-4 last:pb-0">
                      <p className="font-semibold text-gray-900">{e.role}</p>
                      <p className="text-sm text-gray-600">{e.company_name}</p>
                      <p className="text-xs text-gray-400 mb-1">
                        {fmtDate(e.start_date)} – {e.is_current ? 'Present' : fmtDate(e.end_date)}
                      </p>
                      {e.description && <p className="text-sm text-gray-600">{e.description}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Education */}
            {profile.education?.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Education</h2>
                <div className="space-y-4">
                  {profile.education.map((e, i) => (
                    <div key={i} className="border-b border-gray-100 last:border-0 pb-4 last:pb-0">
                      <p className="font-semibold text-gray-900">{e.degree}</p>
                      <p className="text-sm text-gray-600">{e.institution}</p>
                      <p className="text-xs text-gray-400">{e.start_year} – {e.end_year ?? 'Present'}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Projects */}
            {profile.projects?.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Projects</h2>
                <div className="space-y-4">
                  {profile.projects.map((p, i) => (
                    <div key={i} className="border-b border-gray-100 last:border-0 pb-4 last:pb-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-gray-900">{p.title}</p>
                        {p.project_url && (
                          <a href={p.project_url} target="_blank" rel="noreferrer" className="text-brand-600">
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                      {p.description && <p className="text-sm text-gray-600 mt-1">{p.description}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-center text-xs text-gray-400 pb-4">Public profile · NMK Recruitment Portal</p>
          </>
        )}
      </div>
    </div>
  );
}
