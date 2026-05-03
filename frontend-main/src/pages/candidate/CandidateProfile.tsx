import { useEffect, useState, useRef } from 'react';
import { Plus, Trash2, Pencil, Check, X, Globe, Linkedin } from 'lucide-react';
import {
  getCandidateProfile,
  updateBasicInfo,
  updateSkills,
  updateEducation,
  updateExperience,
  updateProjects,
  updateCertifications,
  uploadProfilePicture,
  setProfileVisibility,
} from '../../api/candidate';
import { CandidateProfile as Profile, Skill, Education, Experience, Project, Certification } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input, { TextArea } from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';

// Prefer the presigned URL returned by the backend (profile_picture_url).
// The raw S3 key alone cannot be used directly — the bucket is private.
function profileImageUrl(profile?: { profile_picture?: string; profile_picture_url?: string } | null) {
  if (!profile) return null;
  if (profile.profile_picture_url) return profile.profile_picture_url;
  return null;
}

export default function CandidateProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Edit toggles
  const [editSection, setEditSection] = useState<string | null>(null);

  // Basic info edit state
  const [basicForm, setBasicForm] = useState({
    full_name: '', email: '', phone_number: '', location: '', headline: '', summary: '',
    experience_years: 0, linkedin_url: '',
  });

  // Skills — always editable, auto-saved
  const [skills, setSkills] = useState<Skill[]>([]);
  const [newSkill, setNewSkill] = useState('');
  const [skillsSaving, setSkillsSaving] = useState(false);
  const skillsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Education, experience, projects, certs – managed as arrays
  const [education, setEducation] = useState<Education[]>([]);
  const [experience, setExperience] = useState<Experience[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);

  function showAlert(type: 'success' | 'error', msg: string) {
    setAlert({ type, msg });
    setTimeout(() => setAlert(null), 4000);
  }

  async function load() {
    try {
      const p = await getCandidateProfile();
      setProfile(p);
      setBasicForm({
        full_name: p.full_name ?? '',
        email: p.email ?? '',
        phone_number: p.phone_number ?? '',
        location: p.location ?? '',
        headline: p.headline ?? '',
        summary: p.summary ?? '',
        experience_years: p.experience_years ?? 0,
        linkedin_url: p.linkedin_url ?? '',
      });
      setSkills(p.skills ?? []);
      setEducation(p.education ?? []);
      setExperience(p.experience ?? []);
      setProjects(p.projects ?? []);
      setCertifications(p.certifications ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function saveBasicInfo() {
    setSaving(true);
    try {
      await updateBasicInfo(basicForm);
      setProfile((p) => p ? { ...p, ...basicForm } : p);
      setEditSection(null);
      showAlert('success', 'Profile updated');
    } catch { showAlert('error', 'Failed to update profile'); }
    finally { setSaving(false); }
  }

  // Auto-save skills with debounce — called whenever the skills array changes
  function persistSkills(updated: Skill[]) {
    if (skillsTimer.current) clearTimeout(skillsTimer.current);
    skillsTimer.current = setTimeout(async () => {
      setSkillsSaving(true);
      try {
        await updateSkills(updated);
      } catch {
        showAlert('error', 'Failed to save skills');
      } finally {
        setSkillsSaving(false);
      }
    }, 600);
  }

  function addSkill() {
    const name = newSkill.trim();
    if (!name || skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    const updated = [...skills, { name }];
    setSkills(updated);
    setNewSkill('');
    persistSkills(updated);
  }

  function removeSkill(index: number) {
    const updated = skills.filter((_, j) => j !== index);
    setSkills(updated);
    persistSkills(updated);
  }

  async function saveEducation() {
    setSaving(true);
    try { await updateEducation(education); setEditSection(null); showAlert('success', 'Education updated'); }
    catch { showAlert('error', 'Failed to save education'); }
    finally { setSaving(false); }
  }

  async function saveExperience() {
    setSaving(true);
    try { await updateExperience(experience); setEditSection(null); showAlert('success', 'Experience updated'); }
    catch { showAlert('error', 'Failed to save experience'); }
    finally { setSaving(false); }
  }

  async function saveProjects() {
    setSaving(true);
    try { await updateProjects(projects); setEditSection(null); showAlert('success', 'Projects updated'); }
    catch { showAlert('error', 'Failed to save projects'); }
    finally { setSaving(false); }
  }

  async function saveCertifications() {
    setSaving(true);
    try { await updateCertifications(certifications); setEditSection(null); showAlert('success', 'Certifications updated'); }
    catch { showAlert('error', 'Failed to save certifications'); }
    finally { setSaving(false); }
  }

  async function handlePicUpload(file: File) {
    setSaving(true);
    try { await uploadProfilePicture(file); showAlert('success', 'Profile picture updated'); load(); }
    catch { showAlert('error', 'Failed to upload picture'); }
    finally { setSaving(false); }
  }

  async function toggleVisibility() {
    const next = !profile?.is_public;
    try { await setProfileVisibility(next); setProfile((p) => p ? { ...p, is_public: next } : p); showAlert('success', `Profile is now ${next ? 'public' : 'private'}`); }
    catch { showAlert('error', 'Failed to update visibility'); }
  }

  if (loading) return <Layout><PageSpinner /></Layout>;

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">My Profile</h1>
          <Button
            variant={profile?.is_public ? 'success' : 'secondary'}
            size="sm"
            onClick={toggleVisibility}
          >
            <Globe size={14} />
            {profile?.is_public ? 'Public' : 'Private'}
          </Button>
        </div>

        {alert && <Alert type={alert.type}>{alert.msg}</Alert>}

        {/* ── Basic Info ── */}
        <Card>
          <CardHeader
            title="Basic Information"
            action={
              editSection !== 'basic'
                ? <Button size="sm" variant="ghost" onClick={() => setEditSection('basic')}><Pencil size={14} />Edit</Button>
                : <div className="flex gap-2">
                    <Button size="sm" loading={saving} onClick={saveBasicInfo}><Check size={14} />Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditSection(null)}><X size={14} /></Button>
                  </div>
            }
          />
          {/* Avatar */}
          <div className="flex items-center gap-5 mb-6">
            {profileImageUrl(profile) ? (
              <img src={profileImageUrl(profile)!} alt="" className="h-20 w-20 rounded-xl object-cover border border-gray-200" />
            ) : (
              <div className="h-20 w-20 rounded-xl bg-brand-600 flex items-center justify-center text-white text-2xl font-bold">
                {profile?.full_name?.[0] ?? '?'}
              </div>
            )}
            <label className="cursor-pointer">
              <span className="text-sm text-brand-600 font-medium hover:underline">Change photo</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handlePicUpload(e.target.files[0])} />
            </label>
          </div>

          {editSection === 'basic' ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <Input label="Full Name" value={basicForm.full_name} onChange={(e) => setBasicForm((f) => ({ ...f, full_name: e.target.value }))} />
              <Input label="Email" type="email" value={basicForm.email} onChange={(e) => setBasicForm((f) => ({ ...f, email: e.target.value }))} />
              <Input label="Phone" value={basicForm.phone_number} onChange={(e) => setBasicForm((f) => ({ ...f, phone_number: e.target.value }))} />
              <Input label="Location" value={basicForm.location} onChange={(e) => setBasicForm((f) => ({ ...f, location: e.target.value }))} />
              <Input label="Experience (years)" type="number" value={basicForm.experience_years} onChange={(e) => setBasicForm((f) => ({ ...f, experience_years: +e.target.value }))} />
              <Input label="LinkedIn URL" placeholder="https://linkedin.com/in/yourname" value={basicForm.linkedin_url} onChange={(e) => setBasicForm((f) => ({ ...f, linkedin_url: e.target.value }))} />
              <Input label="Headline" value={basicForm.headline} onChange={(e) => setBasicForm((f) => ({ ...f, headline: e.target.value }))} className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <TextArea label="Summary" value={basicForm.summary} onChange={(e) => setBasicForm((f) => ({ ...f, summary: e.target.value }))} rows={3} />
              </div>
            </div>
          ) : (
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              {[
                ['Name', profile?.full_name],
                ['Email', profile?.email],
                ['Phone', profile?.phone_number],
                ['Location', profile?.location],
                ['Experience', `${profile?.experience_years ?? 0} years`],
                ['Headline', profile?.headline],
              ].map(([l, v]) => v ? (
                <div key={l as string}>
                  <dt className="text-gray-400 text-xs">{l}</dt>
                  <dd className="text-gray-800 font-medium">{v}</dd>
                </div>
              ) : null)}
              {profile?.linkedin_url && (
                <div>
                  <dt className="text-gray-400 text-xs">LinkedIn</dt>
                  <dd>
                    <a href={profile.linkedin_url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline flex items-center gap-1 text-sm">
                      <Linkedin size={13} />{profile.linkedin_url.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//, '')}
                    </a>
                  </dd>
                </div>
              )}
              {profile?.summary && (
                <div className="sm:col-span-2">
                  <dt className="text-gray-400 text-xs">Summary</dt>
                  <dd className="text-gray-700 leading-relaxed">{profile.summary}</dd>
                </div>
              )}
            </dl>
          )}
        </Card>

        {/* ── Skills — always editable, auto-saved ── */}
        <Card>
          <CardHeader
            title="Skills"
            action={
              <span className="text-xs text-gray-400">
                {skillsSaving ? 'Saving…' : 'Auto-saved'}
              </span>
            }
          />
          <div className="flex flex-wrap gap-2 mb-3">
            {skills.map((s, i) => (
              <span key={i} className="flex items-center gap-1">
                <Badge variant="blue">{s.name}</Badge>
                <button onClick={() => removeSkill(i)} className="text-red-400 hover:text-red-600"><X size={12} /></button>
              </span>
            ))}
            {skills.length === 0 && <p className="text-sm text-gray-400">No skills added yet</p>}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Type a skill and press Enter or click Add"
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { addSkill(); e.preventDefault(); } }}
            />
            <Button size="sm" onClick={addSkill}><Plus size={14} />Add</Button>
          </div>
        </Card>

        {/* ── Education ── */}
        <SectionCard
          title="Education"
          editing={editSection === 'education'}
          saving={saving}
          onEdit={() => setEditSection('education')}
          onCancel={() => setEditSection(null)}
          onSave={saveEducation}
        >
          {education.map((e, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-4 relative">
              {editSection === 'education' && (
                <button className="absolute top-3 right-3 text-red-400 hover:text-red-600" onClick={() => setEducation(education.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </button>
              )}
              {editSection === 'education' ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input label="Degree" value={e.degree} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], degree: ev.target.value }; setEducation(a); }} />
                  <Input label="Institution" value={e.institution} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], institution: ev.target.value }; setEducation(a); }} />
                  <Input label="Field of Study" value={e.field_of_study ?? ''} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], field_of_study: ev.target.value }; setEducation(a); }} />
                  <Input label="Grade" value={e.grade ?? ''} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], grade: ev.target.value }; setEducation(a); }} />
                  <Input label="Start Year" type="number" value={e.start_year} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], start_year: +ev.target.value }; setEducation(a); }} />
                  <Input label="End Year" type="number" value={e.end_year ?? ''} onChange={(ev) => { const a = [...education]; a[i] = { ...a[i], end_year: +ev.target.value }; setEducation(a); }} />
                </div>
              ) : (
                <>
                  <p className="font-semibold text-gray-900">{e.degree}</p>
                  <p className="text-sm text-gray-600">{e.institution}</p>
                  <p className="text-xs text-gray-400">{e.start_year} – {e.end_year ?? 'Present'}</p>
                </>
              )}
            </div>
          ))}
          {editSection === 'education' && (
            <Button size="sm" variant="secondary" onClick={() => setEducation([...education, { degree: '', institution: '', start_year: new Date().getFullYear() }])}>
              <Plus size={14} />Add Education
            </Button>
          )}
        </SectionCard>

        {/* ── Experience ── */}
        <SectionCard
          title="Experience"
          editing={editSection === 'experience'}
          saving={saving}
          onEdit={() => setEditSection('experience')}
          onCancel={() => setEditSection(null)}
          onSave={saveExperience}
        >
          {experience.map((e, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-4 relative">
              {editSection === 'experience' && (
                <button className="absolute top-3 right-3 text-red-400" onClick={() => setExperience(experience.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              )}
              {editSection === 'experience' ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input label="Role" value={e.role} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], role: ev.target.value }; setExperience(a); }} />
                  <Input label="Company" value={e.company_name} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], company_name: ev.target.value }; setExperience(a); }} />
                  <Input label="Start Date" type="date" value={e.start_date?.slice(0, 10)} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], start_date: ev.target.value }; setExperience(a); }} />
                  {!e.is_current && <Input label="End Date" type="date" value={e.end_date?.slice(0, 10) ?? ''} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], end_date: ev.target.value }; setExperience(a); }} />}
                  <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                    <input type="checkbox" checked={e.is_current} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], is_current: ev.target.checked }; setExperience(a); }} />
                    Currently working here
                  </label>
                  <div className="sm:col-span-2">
                    <TextArea label="Description" value={e.description ?? ''} onChange={(ev) => { const a = [...experience]; a[i] = { ...a[i], description: ev.target.value }; setExperience(a); }} rows={2} />
                  </div>
                </div>
              ) : (
                <>
                  <p className="font-semibold text-gray-900">{e.role}</p>
                  <p className="text-sm text-gray-600">{e.company_name}</p>
                  <p className="text-xs text-gray-400">{e.start_date?.slice(0, 7)} – {e.is_current ? 'Present' : e.end_date?.slice(0, 7)}</p>
                  {e.description && <p className="text-sm text-gray-600 mt-1">{e.description}</p>}
                </>
              )}
            </div>
          ))}
          {editSection === 'experience' && (
            <Button size="sm" variant="secondary" onClick={() => setExperience([...experience, { role: '', company_name: '', start_date: '', is_current: false }])}>
              <Plus size={14} />Add Experience
            </Button>
          )}
        </SectionCard>

        {/* ── Projects ── */}
        <SectionCard
          title="Projects"
          editing={editSection === 'projects'}
          saving={saving}
          onEdit={() => setEditSection('projects')}
          onCancel={() => setEditSection(null)}
          onSave={saveProjects}
        >
          {projects.map((p, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-4 relative">
              {editSection === 'projects' && (
                <button className="absolute top-3 right-3 text-red-400" onClick={() => setProjects(projects.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              )}
              {editSection === 'projects' ? (
                <div className="space-y-3">
                  <Input label="Project Title" value={p.title} onChange={(ev) => { const a = [...projects]; a[i] = { ...a[i], title: ev.target.value }; setProjects(a); }} />
                  <Input label="Project URL" value={p.project_url ?? ''} onChange={(ev) => { const a = [...projects]; a[i] = { ...a[i], project_url: ev.target.value }; setProjects(a); }} />
                  <TextArea label="Description" value={p.description ?? ''} onChange={(ev) => { const a = [...projects]; a[i] = { ...a[i], description: ev.target.value }; setProjects(a); }} rows={2} />
                </div>
              ) : (
                <>
                  <p className="font-semibold text-gray-900">{p.title}</p>
                  {p.description && <p className="text-sm text-gray-600 mt-1">{p.description}</p>}
                  {p.project_url && <a href={p.project_url} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline">View Project</a>}
                </>
              )}
            </div>
          ))}
          {editSection === 'projects' && (
            <Button size="sm" variant="secondary" onClick={() => setProjects([...projects, { title: '' }])}><Plus size={14} />Add Project</Button>
          )}
        </SectionCard>

        {/* ── Certifications ── */}
        <SectionCard
          title="Certifications"
          editing={editSection === 'certifications'}
          saving={saving}
          onEdit={() => setEditSection('certifications')}
          onCancel={() => setEditSection(null)}
          onSave={saveCertifications}
        >
          {certifications.map((c, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-4 relative">
              {editSection === 'certifications' && (
                <button className="absolute top-3 right-3 text-red-400" onClick={() => setCertifications(certifications.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              )}
              {editSection === 'certifications' ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input label="Certificate Name" value={c.name} onChange={(ev) => { const a = [...certifications]; a[i] = { ...a[i], name: ev.target.value }; setCertifications(a); }} />
                  <Input label="Issuer" value={c.issuer ?? ''} onChange={(ev) => { const a = [...certifications]; a[i] = { ...a[i], issuer: ev.target.value }; setCertifications(a); }} />
                  <Input label="Issued Date" type="date" value={c.issued_date?.slice(0, 10) ?? ''} onChange={(ev) => { const a = [...certifications]; a[i] = { ...a[i], issued_date: ev.target.value }; setCertifications(a); }} />
                  <Input label="Certificate URL" value={c.cert_url ?? ''} onChange={(ev) => { const a = [...certifications]; a[i] = { ...a[i], cert_url: ev.target.value }; setCertifications(a); }} />
                </div>
              ) : (
                <>
                  <p className="font-semibold text-gray-900">{c.name}</p>
                  {c.issuer && <p className="text-sm text-gray-600">{c.issuer}</p>}
                  {c.issued_date && <p className="text-xs text-gray-400">{c.issued_date?.slice(0, 7)}</p>}
                </>
              )}
            </div>
          ))}
          {editSection === 'certifications' && (
            <Button size="sm" variant="secondary" onClick={() => setCertifications([...certifications, { name: '' }])}><Plus size={14} />Add Certification</Button>
          )}
        </SectionCard>
      </div>
    </Layout>
  );
}

// ── Generic editable section wrapper ──────────────────────────────────────────
function SectionCard({
  title, editing, saving, onEdit, onCancel, onSave, children,
}: {
  title: string; editing: boolean; saving: boolean;
  onEdit: () => void; onCancel: () => void; onSave: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        action={
          !editing
            ? <Button size="sm" variant="ghost" onClick={onEdit}><Pencil size={14} />Edit</Button>
            : <div className="flex gap-2">
                <Button size="sm" loading={saving} onClick={onSave}><Check size={14} />Save</Button>
                <Button size="sm" variant="ghost" onClick={onCancel}><X size={14} /></Button>
              </div>
        }
      />
      <div className="space-y-3">{children}</div>
    </Card>
  );
}
