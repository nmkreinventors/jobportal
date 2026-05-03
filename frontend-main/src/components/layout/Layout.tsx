import React from 'react';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import { useAuth } from '../../context/AuthContext';

interface LayoutProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
}

export default function Layout({ children, hideSidebar = false }: LayoutProps) {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <div className="flex flex-1 mx-auto w-full max-w-screen-xl">
        {user && !hideSidebar && <Sidebar />}
        <main className="flex-1 px-4 sm:px-6 py-6 overflow-auto animate-fade-in">
          {children}
        </main>
      </div>
    </div>
  );
}
