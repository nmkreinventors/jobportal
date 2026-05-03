import { useNavigate } from 'react-router-dom';
import { Shield, Zap, BarChart2, Target, Users, Briefcase, Cpu } from 'lucide-react';
import Button from '../components/ui/Button';
import Navbar from '../components/layout/Navbar';

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white">
      <Navbar />

      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 text-white">
        <div className="absolute inset-0 opacity-10"
          style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)', backgroundSize: '40px 40px' }}
        />
        <div className="relative mx-auto max-w-screen-xl px-6 py-24 lg:py-32">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* Left */}
            <div>
              <span className="inline-block bg-white/20 text-white text-xs font-semibold px-3 py-1 rounded-full mb-6">
                Modern Recruitment Platform
              </span>
              <h1 className="text-4xl lg:text-6xl font-extrabold leading-tight mb-6">
                Hire smarter.<br />Grow faster.
              </h1>
              <p className="text-brand-100 text-lg leading-relaxed mb-10 max-w-lg">
                NMK Recruitment Portal connects the right talent with the right
                opportunities — efficiently, securely, and at scale.
              </p>
              <div className="flex flex-wrap gap-4">
                <Button size="lg" variant="secondary" onClick={() => navigate('/jobs')}>
                  <Briefcase size={18} />
                  Explore Jobs
                </Button>
                <Button
                  size="lg"
                  className="bg-white/20 hover:bg-white/30 text-white border border-white/30"
                  onClick={() => navigate('/login')}
                >
                  Recruiter Login
                </Button>
              </div>
            </div>

            {/* Right – feature card */}
            <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-8 border border-white/20">
              <h3 className="font-semibold text-lg mb-5">Why NMK?</h3>
              <ul className="space-y-4">
                {[
                  'Secure AWS Cognito authentication',
                  'Recruiter & candidate role separation',
                  'End-to-end job lifecycle management',
                  'Clean, intuitive dashboards',
                  'Real-time notifications & analytics',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3 text-brand-100">
                    <span className="h-5 w-5 rounded-full bg-white/20 flex items-center justify-center text-xs">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Value strip ── */}
      <section className="border-b border-gray-100 bg-gray-50">
        <div className="mx-auto max-w-screen-xl px-6 py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {[
              { icon: <Shield size={22} className="text-brand-600" />, title: 'Secure', desc: 'AWS Cognito based auth' },
              { icon: <Zap size={22} className="text-brand-600" />, title: 'Fast', desc: 'FastAPI powered backend' },
              { icon: <BarChart2 size={22} className="text-brand-600" />, title: 'Scalable', desc: 'Cloud-ready architecture' },
              { icon: <Target size={22} className="text-brand-600" />, title: 'Reliable', desc: 'Role-based access control' },
            ].map((v) => (
              <div key={v.title} className="flex flex-col items-center text-center gap-2">
                <div className="h-12 w-12 rounded-xl bg-brand-50 flex items-center justify-center">
                  {v.icon}
                </div>
                <p className="font-semibold text-gray-900">{v.title}</p>
                <p className="text-sm text-gray-500">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="mx-auto max-w-screen-xl px-6 py-20">
        <h2 className="text-3xl font-bold text-center text-gray-900 mb-3">
          Built for Candidates & Recruiters
        </h2>
        <p className="text-center text-gray-500 mb-14">
          A unified platform with purpose-built tools for every stakeholder
        </p>
        <div className="grid md:grid-cols-3 gap-8">
          {[
            {
              icon: <Users size={24} className="text-brand-600" />,
              title: 'Candidates',
              items: ['Discover relevant jobs', 'Apply seamlessly', 'Track application status', 'Maintain professional profile'],
            },
            {
              icon: <Briefcase size={24} className="text-brand-600" />,
              title: 'Recruiters',
              items: ['Post and manage jobs', 'Archive & unarchive postings', 'View candidates per job', 'Simplify hiring decisions'],
            },
            {
              icon: <Cpu size={24} className="text-brand-600" />,
              title: 'Platform',
              items: ['PostgreSQL database', 'Secure REST APIs', 'Modular backend', 'Production-ready design'],
            },
          ].map((col) => (
            <div
              key={col.title}
              className="rounded-2xl border border-gray-200 bg-white p-8 hover:shadow-card-hover transition"
            >
              <div className="h-12 w-12 rounded-xl bg-brand-50 flex items-center justify-center mb-5">
                {col.icon}
              </div>
              <h3 className="font-semibold text-lg text-gray-900 mb-4">{col.title}</h3>
              <ul className="space-y-2.5 text-sm text-gray-600">
                {col.items.map((i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-500 shrink-0" />
                    {i}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="bg-gray-50 py-20">
        <div className="mx-auto max-w-screen-xl px-6">
          <h2 className="text-3xl font-bold text-center text-gray-900 mb-14">How it works</h2>
          <div className="grid md:grid-cols-3 gap-10">
            {[
              { step: '01', title: 'Sign Up', desc: 'Register as a candidate or recruiter in minutes' },
              { step: '02', title: 'Apply or Post Jobs', desc: 'Candidates discover & apply; recruiters manage postings' },
              { step: '03', title: 'Track & Hire', desc: 'Review applications and complete the hiring lifecycle' },
            ].map((s) => (
              <div key={s.step} className="flex flex-col items-center text-center">
                <div className="h-14 w-14 rounded-full bg-brand-600 text-white font-bold text-lg flex items-center justify-center mb-5 shadow-lg">
                  {s.step}
                </div>
                <h3 className="font-semibold text-gray-900 text-lg mb-2">{s.title}</h3>
                <p className="text-gray-500 text-sm">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="mx-auto max-w-screen-xl px-6 py-20">
        <div className="rounded-3xl bg-gradient-to-r from-brand-600 to-brand-800 px-10 py-16 text-center text-white">
          <h2 className="text-3xl font-bold mb-4">Start hiring smarter today</h2>
          <p className="text-brand-100 mb-8 text-lg">
            Experience a modern recruitment workflow with NMK Recruitment Portal.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Button
              size="lg"
              variant="secondary"
              onClick={() => navigate('/signup')}
            >
              Get Started Free
            </Button>
            <Button
              size="lg"
              className="bg-white/20 hover:bg-white/30 text-white border border-white/30"
              onClick={() => navigate('/login')}
            >
              Login
            </Button>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-gray-200 bg-white py-8 text-center text-sm text-gray-400">
        © 2026 NMK Recruitment Portal · Designed for modern hiring teams
      </footer>
    </div>
  );
}
