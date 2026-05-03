import { NavLink } from 'react-router-dom';
import {
  User,
  Briefcase,
  FileText,
  ClipboardList,
  BarChart2,
  Bell,
  LayoutDashboard,
  FormInput,
  TrendingUp,
  Shield,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface NavItem {
  to: string;
  icon: React.ReactNode;
  label: string;
}

const candidateNav: NavItem[] = [
  { to: '/profile',            icon: <User size={18} />,          label: 'My Profile' },
  { to: '/profile-analytics',  icon: <BarChart2 size={18} />,     label: 'Analytics' },
  { to: '/jobs',               icon: <Briefcase size={18} />,     label: 'Job Search' },
  { to: '/resumes',            icon: <FileText size={18} />,      label: 'Resumes' },
  { to: '/applications',       icon: <ClipboardList size={18} />, label: 'My Applications' },
  { to: '/notifications',      icon: <Bell size={18} />,          label: 'Notifications' },
];

const recruiterNav: NavItem[] = [
  { to: '/recruiter/dashboard', icon: <LayoutDashboard size={18} />, label: 'Job Postings' },
  { to: '/recruiter/form-builder', icon: <FormInput size={18} />,   label: 'Application Forms' },
  { to: '/recruiter/analytics', icon: <TrendingUp size={18} />,     label: 'Analytics' },
  { to: '/notifications',       icon: <Bell size={18} />,            label: 'Notifications' },
];

const adminNav: NavItem[] = [
  { to: '/admin/dashboard', icon: <Shield size={18} />, label: 'Admin Dashboard' },
];

export default function Sidebar() {
  const { user } = useAuth();
  if (!user) return null;

  const items =
    user.role === 'recruiter'
      ? recruiterNav
      : user.role === 'admin'
      ? adminNav
      : candidateNav;

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-gray-200/60 bg-gradient-sidebar min-h-[calc(100vh-64px)] pt-6 pb-8 px-3">
      {/* Role label */}
      <div className="mb-5 px-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-brand-600 bg-brand-50 border border-brand-100 rounded-full px-3 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500 animate-pulse inline-block" />
          {user.role === 'recruiter'
            ? 'Recruiter Panel'
            : user.role === 'admin'
            ? 'Admin Panel'
            : 'Candidate Panel'}
        </span>
      </div>

      <nav className="flex flex-col gap-0.5">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 relative',
                isActive
                  ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-md shadow-brand-200'
                  : 'text-gray-600 hover:bg-brand-50 hover:text-brand-700',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <span className={[
                  'flex items-center justify-center h-7 w-7 rounded-lg transition-all duration-150',
                  isActive ? 'bg-white/20' : 'bg-gray-100 group-hover:bg-brand-100',
                ].join(' ')}>
                  {item.icon}
                </span>
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
