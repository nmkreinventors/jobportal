import { useEffect, useState } from 'react';
import { Upload, Star, Eye, Link, Trash2, Pencil } from 'lucide-react';
import {
  uploadResume, getMyResumes, getResumeAccessUrl,
  setResumeAsPrimary, renameResume, deleteResume,
} from '../../api/resume';
import { Resume } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';

export default function ResumeUpload() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  function showAlert(type: 'success' | 'error', msg: string) {
    setAlert({ type, msg });
    setTimeout(() => setAlert(null), 4000);
  }

  async function load() {
    try {
      const { resumes: data } = await getMyResumes();
      setResumes(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      await uploadResume(file);
      showAlert('success', 'Resume uploaded successfully');
      load();
    } catch {
      showAlert('error', 'Failed to upload resume');
    } finally {
      setUploading(false);
    }
  }

  async function handlePreview(resumeId: string) {
    try {
      const url = await getResumeAccessUrl(resumeId);
      setPreviewUrls((p) => ({ ...p, [resumeId]: url }));
      window.open(url, '_blank');
    } catch { showAlert('error', 'Failed to load preview'); }
  }

  async function handleShare(resumeId: string) {
    try {
      const url = await getResumeAccessUrl(resumeId);
      await navigator.clipboard.writeText(url);
      showAlert('success', 'Share link copied to clipboard');
    } catch { showAlert('error', 'Failed to generate share link'); }
  }

  async function handleSetPrimary(resumeId: string) {
    try {
      await setResumeAsPrimary(resumeId);
      showAlert('success', 'Primary resume updated');
      load();
    } catch { showAlert('error', 'Failed to set primary resume'); }
  }

  async function handleRename(resumeId: string) {
    try {
      await renameResume(resumeId, newName);
      showAlert('success', 'Resume renamed');
      setRenaming(null);
      load();
    } catch { showAlert('error', 'Failed to rename resume'); }
  }

  async function handleDelete(resumeId: string) {
    try {
      await deleteResume(resumeId);
      showAlert('success', 'Resume deleted');
      setConfirmDelete(null);
      load();
    } catch { showAlert('error', 'Failed to delete resume'); }
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <h1 className="text-2xl font-bold text-gray-900">My Resumes</h1>
        {alert && <Alert type={alert.type}>{alert.msg}</Alert>}

        {/* Upload */}
        <Card>
          <CardHeader title="Upload Resume" />
          <label className="flex flex-col items-center justify-center gap-3 border-2 border-dashed border-gray-300 rounded-xl p-10 cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition group">
            <Upload size={32} className="text-gray-400 group-hover:text-brand-500 transition" />
            <div className="text-center">
              <p className="font-medium text-gray-700">Click to upload or drag and drop</p>
              <p className="text-sm text-gray-400">PDF, DOC, DOCX — max 5 MB</p>
            </div>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              className="hidden"
              disabled={uploading}
              onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
            />
          </label>
          {uploading && <p className="text-sm text-brand-600 text-center mt-3 animate-pulse">Uploading...</p>}
        </Card>

        {/* List */}
        {loading ? (
          <PageSpinner />
        ) : resumes.length === 0 ? (
          <Alert type="info">No resumes uploaded yet.</Alert>
        ) : (
          <div className="space-y-4">
            {resumes.map((r) => (
              <Card key={r.resume_id}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900 truncate">
                        {r.display_name || r.filename}
                      </p>
                      {r.is_primary && <Badge variant="yellow"><Star size={10} className="inline" /> Primary</Badge>}
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      Uploaded {new Date(r.uploaded_at).toLocaleDateString()} · Shared {r.share_count} times
                    </p>
                    {r.tags && <p className="text-xs text-gray-500 mt-1">Tags: {r.tags}</p>}
                  </div>

                  <div className="flex gap-2 flex-wrap shrink-0">
                    <Button size="sm" variant="ghost" onClick={() => handlePreview(r.resume_id)}>
                      <Eye size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleShare(r.resume_id)}>
                      <Link size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRenaming(r.resume_id); setNewName(r.display_name ?? ''); }}>
                      <Pencil size={14} />
                    </Button>
                    {!r.is_primary && (
                      <Button size="sm" variant="secondary" onClick={() => handleSetPrimary(r.resume_id)}>
                        <Star size={14} />
                      </Button>
                    )}
                    <Button size="sm" variant="danger" onClick={() => setConfirmDelete(r.resume_id)}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>

                {/* Rename inline */}
                {renaming === r.resume_id && (
                  <div className="mt-4 flex gap-2">
                    <Input
                      placeholder="New resume name"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                    <Button size="sm" onClick={() => handleRename(r.resume_id)}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
                  </div>
                )}

                {/* Delete confirmation */}
                {confirmDelete === r.resume_id && (
                  <div className="mt-4">
                    <Alert type="warning">This action cannot be undone.</Alert>
                    <div className="flex gap-2 mt-3">
                      <Button size="sm" variant="danger" onClick={() => handleDelete(r.resume_id)}>Confirm Delete</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
