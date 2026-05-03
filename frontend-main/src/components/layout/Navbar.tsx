import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, User, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import Button from '../ui/Button';
import nmkimage from '../../static/nmkimage.png';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-gray-200/60 shadow-nav">
      <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <img src={nmkimage} alt="NMK" className="h-8 w-8 rounded-lg object-contain transition-transform duration-200 group-hover:scale-105" />
            <span className="font-extrabold text-gray-900 text-lg hidden sm:block tracking-tight">
              NMK <span className="text-brand-600">Recruitment</span>
            </span>
          </Link>

          {/* Desktop right actions */}
          <div className="hidden md:flex items-center gap-2">
            {user ? (
              <>
                {user.role === 'recruiter' && (
                  <Link
                    to="/recruiter/profile"
                    className="p-2 text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-all duration-150"
                    title="My Profile"
                  >
                    <User size={19} />
                  </Link>
                )}
                <Link
                  to="/notifications"
                  className="p-2 text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-all duration-150"
                >
                  <Bell size={19} />
                </Link>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-brand-50 to-indigo-50 border border-brand-100">
                  <div className="h-7 w-7 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center shrink-0 shadow-sm">
                    <span className="text-white text-xs font-bold uppercase">
                      {(user.full_name ?? user.role).slice(0, 2)}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-brand-800 max-w-[120px] truncate">
                    {user.full_name ?? user.role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all duration-150"
                >
                  <LogOut size={15} />
                  Logout
                </button>
              </>
            ) : (
              <>
                <Button variant="secondary" size="sm" onClick={() => navigate('/login')}>
                  Login
                </Button>
                <Button size="sm" onClick={() => navigate('/signup')}>
                  Get Started
                </Button>
              </>
            )}
          </div>

          {/* Mobile toggle */}
          <button
            className="md:hidden p-2 rounded-lg text-gray-500 hover:bg-brand-50 hover:text-brand-600 transition-colors"
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-gray-100 bg-white/95 backdrop-blur-sm px-4 py-3 flex flex-col gap-2 animate-fade-in">
          {user ? (
            <>
              <Link
                to="/notifications"
                className="text-sm font-medium text-gray-700 py-2 hover:text-brand-600 transition-colors"
                onClick={() => setMobileOpen(false)}
              >
                Notifications
              </Link>
              <button
                onClick={handleLogout}
                className="text-left text-sm font-medium text-red-500 py-2"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Button fullWidth variant="secondary" onClick={() => { navigate('/login'); setMobileOpen(false); }}>
                Login
              </Button>
              <Button fullWidth onClick={() => { navigate('/signup'); setMobileOpen(false); }}>
                Get Started
              </Button>
            </>
          )}
        </div>
      )}
    </header>
  );
}
