import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { getMyJobs, saveJobApplicationForm, getJobApplicationForm } from '../../api/jobs';
import { Job, ApplicationQuestion, FieldType } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { Select } from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';

function jobShortId(id: string) {
  return 'NMK-' + (id ?? '').replace(/-/g, '').toUpperCase().slice(0, 6);
}

// A working question can be a saved one (has id) or an unsaved new one
type WorkingQuestion = ApplicationQuestion & { _dirty?: boolean };

const BLANK_NEW = (): Omit<WorkingQuestion, 'id' | 'order_index'> => ({
  question_text: '',
  field_type: 'text',
  is_required: false,
  options: [],
  _dirty: true,
});

export default function ApplicationFormBuilder() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [questions, setQuestions] = useState<WorkingQuestion[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // New question form state
  const [newQ, setNewQ] = useState(BLANK_NEW());
  // Raw string for the new-question dropdown options input (avoid immediate split)
  const [newOptionsStr, setNewOptionsStr] = useState('');

  // Inline edit: index of question being edited (-1 = none)
  const [editingIdx, setEditingIdx] = useState<number>(-1);
  const [editForm, setEditForm] = useState<Omit<WorkingQuestion, 'id' | 'order_index'>>(BLANK_NEW());
  // Raw string for the edit dropdown options input
  const [editOptionsStr, setEditOptionsStr] = useState('');

  function showAlert(type: 'success' | 'error', msg: string) {
    setAlert({ type, msg });
    setTimeout(() => setAlert(null), 4000);
  }

  // Fetch existing questions for the selected job
  const loadQuestions = useCallback(async (jobId: string) => {
    if (!jobId) { setQuestions([]); return; }
    setLoadingQuestions(true);
    setEditingIdx(-1);
    try {
      const data = await getJobApplicationForm(jobId);
      setQuestions(data as WorkingQuestion[]);
    } catch {
      showAlert('error', 'Failed to load existing questions');
      setQuestions([]);
    } finally {
      setLoadingQuestions(false);
    }
  }, []);

  useEffect(() => {
    getMyJobs()
      .then((data) => {
        setJobs(data);
        if (data.length) {
          setSelectedJobId(data[0].id);
          loadQuestions(data[0].id);
        }
      })
      .catch(() => showAlert('error', 'Failed to load jobs'))
      .finally(() => setLoadingJobs(false));
  }, [loadQuestions]);

  function handleJobChange(jobId: string) {
    setSelectedJobId(jobId);
    loadQuestions(jobId);
  }

  function addQuestion() {
    if (!newQ.question_text.trim()) { showAlert('error', 'Question text is required'); return; }
    const q: WorkingQuestion = {
      id: `__new__${Date.now()}`,
      question_text: newQ.question_text.trim(),
      field_type: newQ.field_type,
      is_required: newQ.is_required,
      order_index: questions.length,
      options: newQ.field_type === 'select'
        ? newOptionsStr.split(',').map((o) => o.trim()).filter(Boolean)
        : [],
      _dirty: true,
    };
    setQuestions([...questions, q]);
    setNewQ(BLANK_NEW());
    setNewOptionsStr('');
  }

  function removeQuestion(idx: number) {
    setQuestions(questions.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(-1);
  }

  function startEdit(idx: number) {
    const q = questions[idx];
    setEditForm({
      question_text: q.question_text,
      field_type: q.field_type,
      is_required: q.is_required,
      options: Array.isArray(q.options) ? q.options : [],
      _dirty: true,
    });
    setEditOptionsStr(Array.isArray(q.options) ? q.options.join(', ') : '');
    setEditingIdx(idx);
  }

  function saveEdit(idx: number) {
    if (!editForm.question_text.trim()) { showAlert('error', 'Question text is required'); return; }
    const updated = questions.map((q, i) =>
      i === idx
        ? {
            ...q,
            question_text: editForm.question_text.trim(),
            field_type: editForm.field_type,
            is_required: editForm.is_required,
            options: editForm.field_type === 'select'
              ? editOptionsStr.split(',').map((o) => o.trim()).filter(Boolean)
              : [],
            _dirty: true,
          }
        : q
    );
    setQuestions(updated);
    setEditingIdx(-1);
  }

  async function handleSave() {
    if (!questions.length) { showAlert('error', 'Add at least one question before saving'); return; }
    setSaving(true);
    try {
      const payload = questions.map((q, i) => ({
        question_text: q.question_text,
        field_type: q.field_type,
        is_required: q.is_required,
        order_index: i,
        options: q.field_type === 'select' ? (q.options ?? []) : null,
      }));
      await saveJobApplicationForm(selectedJobId, payload);
      showAlert('success', 'Application form saved successfully');
      // Reload from server to get official IDs
      await loadQuestions(selectedJobId);
    } catch {
      showAlert('error', 'Failed to save form');
    } finally {
      setSaving(false);
    }
  }

  if (loadingJobs) return <Layout><PageSpinner /></Layout>;

  if (!jobs.length) {
    return (
      <Layout>
        <Alert type="info">You have not posted any jobs yet. Post a job first to create an application form.</Alert>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Application Form Builder</h1>
          <p className="text-gray-500 mt-1">Create and manage customizable application forms for each job</p>
        </div>

        {alert && <Alert type={alert.type}>{alert.msg}</Alert>}

        {/* Job selector */}
        <Card>
          <Select
            label="Select Job"
            value={selectedJobId}
            onChange={(e) => handleJobChange(e.target.value)}
            options={jobs.map((j) => ({ value: j.id, label: `${jobShortId(j.id)}: ${j.title}` }))}
          />
        </Card>

        {/* Existing + new questions list */}
        <Card>
          <CardHeader
            title={loadingQuestions ? 'Loading questions…' : `Form Questions (${questions.length})`}
            action={
              questions.length > 0
                ? <Button size="sm" onClick={handleSave} loading={saving}>Save Form</Button>
                : null
            }
          />

          {loadingQuestions ? (
            <div className="py-4 text-center text-sm text-gray-400">Loading…</div>
          ) : questions.length === 0 ? (
            <p className="text-sm text-gray-400 py-2">No questions added yet. Use the form below to add questions.</p>
          ) : (
            <div className="space-y-3 mb-6">
              {questions.map((q, i) => (
                <div key={q.id} className="border border-gray-200 rounded-xl overflow-hidden">
                  {editingIdx === i ? (
                    /* ── Inline edit form ── */
                    <div className="p-4 bg-blue-50 space-y-3">
                      <Input
                        label="Question Text *"
                        value={editForm.question_text}
                        onChange={(e) => setEditForm((f) => ({ ...f, question_text: e.target.value }))}
                      />
                      <div className="grid sm:grid-cols-2 gap-3">
                        <Select
                          label="Field Type"
                          value={editForm.field_type}
                          onChange={(e) => {
                            const ft = e.target.value as FieldType;
                            setEditForm((f) => ({ ...f, field_type: ft }));
                            if (ft !== 'select') setEditOptionsStr('');
                          }}
                          options={[
                            { value: 'text', label: 'Short Text' },
                            { value: 'textarea', label: 'Long Text' },
                            { value: 'select', label: 'Dropdown' },
                            { value: 'boolean', label: 'Yes / No' },
                          ]}
                        />
                        <label className="flex items-center gap-2 text-sm text-gray-700 mt-6">
                          <input
                            type="checkbox"
                            checked={editForm.is_required}
                            onChange={(e) => setEditForm((f) => ({ ...f, is_required: e.target.checked }))}
                          />
                          Mandatory
                        </label>
                      </div>
                      {editForm.field_type === 'select' && (
                        <Input
                          label="Dropdown Options (comma separated)"
                          value={editOptionsStr}
                          onChange={(e) => setEditOptionsStr(e.target.value)}
                          placeholder="Option A, Option B, Option C"
                        />
                      )}
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => saveEdit(i)}><Check size={13} />Update</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingIdx(-1)}><X size={13} />Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    /* ── Read view ── */
                    <div className="flex items-start gap-3 p-4 bg-gray-50">
                      <span className="text-xs text-gray-400 font-mono mt-0.5 shrink-0">{i + 1}.</span>
                      <div className="flex-1">
                        <p className="font-medium text-gray-900">{q.question_text}</p>
                        <div className="flex gap-2 mt-1.5 flex-wrap">
                          <Badge variant="blue">{q.field_type}</Badge>
                          {q.is_required && <Badge variant="red">Required</Badge>}
                          {q.id?.startsWith('__new__') && <Badge variant="yellow">Unsaved</Badge>}
                        </div>
                        {q.field_type === 'select' && q.options && q.options.length > 0 && (
                          <p className="text-xs text-gray-500 mt-1">Options: {q.options.join(', ')}</p>
                        )}
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button
                          onClick={() => startEdit(i)}
                          className="text-gray-400 hover:text-brand-600 p-1"
                          title="Edit question"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => removeQuestion(i)}
                          className="text-gray-400 hover:text-red-500 p-1"
                          title="Remove question"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Save button at the bottom too if many questions */}
          {questions.length > 3 && (
            <div className="mt-2 mb-4 flex justify-end">
              <Button size="sm" onClick={handleSave} loading={saving}>Save Form</Button>
            </div>
          )}

          {/* ── Add new question ── */}
          <div className="border-t border-gray-200 pt-5 space-y-4">
            <p className="text-sm font-semibold text-gray-700">Add Question</p>
            <Input
              label="Question Text *"
              placeholder="e.g. What is your notice period?"
              value={newQ.question_text}
              onChange={(e) => setNewQ((q) => ({ ...q, question_text: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter') { addQuestion(); e.preventDefault(); } }}
            />
            <div className="grid sm:grid-cols-2 gap-4">
              <Select
                label="Field Type"
                value={newQ.field_type}
                onChange={(e) => {
                  const ft = e.target.value as FieldType;
                  setNewQ((q) => ({ ...q, field_type: ft }));
                  if (ft !== 'select') setNewOptionsStr('');
                }}
                options={[
                  { value: 'text', label: 'Short Text' },
                  { value: 'textarea', label: 'Long Text' },
                  { value: 'select', label: 'Dropdown' },
                  { value: 'boolean', label: 'Yes / No' },
                ]}
              />
              <label className="flex items-center gap-2 text-sm text-gray-700 mt-6">
                <input
                  type="checkbox"
                  checked={newQ.is_required}
                  onChange={(e) => setNewQ((q) => ({ ...q, is_required: e.target.checked }))}
                  className="rounded border-gray-300"
                />
                Mandatory
              </label>
            </div>
            {newQ.field_type === 'select' && (
              <Input
                label="Dropdown Options (comma separated)"
                placeholder="Immediate, 15 days, 30 days, 60 days"
                value={newOptionsStr}
                onChange={(e) => setNewOptionsStr(e.target.value)}
              />
            )}
            <Button onClick={addQuestion}><Plus size={14} />Add Question</Button>
          </div>
        </Card>
      </div>
    </Layout>
  );
}
