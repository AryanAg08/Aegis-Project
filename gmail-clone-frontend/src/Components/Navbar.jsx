import React, { useEffect, useState } from 'react';
import { RefreshCw, LogOut, Menu } from 'lucide-react';
import { fetchJSON } from '../api';

export default function Navbar({ onToggleSidebar, onSync, syncing }) {
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    async function loadProfile() {
      try {
        const res = await fetchJSON('/api/user/me');
        setProfile(res.user);
      } catch (err) {
        console.error('Failed to load profile', err);
      }
    }
    loadProfile();
  }, []);

  const avatar = profile?.picture

  return (
    <header className="flex items-center justify-between px-4 md:px-6 py-3 border-b bg-white">
      <div className="flex items-center gap-3">
        <button
          aria-label="Toggle sidebar"
          onClick={onToggleSidebar}
          className="md:hidden p-2 rounded-md hover:bg-gray-100">
          <Menu size={18} />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold">IN</div>
          <div className="hidden sm:block">
            <h1 className="text-lg font-semibold">Aegis</h1>
            <div className="text-xs text-gray-500">Your messages, neatly organised & protected</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* Sync */}
        <button
          onClick={onSync}
          disabled={syncing}
          className="flex items-center gap-2 px-3 py-2 rounded-md border hover:shadow-sm transition disabled:opacity-60">
          <RefreshCw className={syncing ? 'animate-spin' : ''} size={16} />
          <span className="text-sm hidden sm:inline">{syncing ? 'Syncing…' : 'Sync'}</span>
        </button>

        {/* Profile */}
        <div className="flex items-center gap-2 cursor-pointer p-1 px-2 rounded-lg hover:bg-gray-100 transition">
          <div className="w-9 h-9 flex items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-medium text-sm">
           <img className='rounded-full' src={avatar} />
          </div>
          <div className="hidden sm:block text-sm font-medium text-gray-800 truncate max-w-[120px]">
            {profile?.name || 'User'}
          </div>
        </div>

        {/* Logout icon (mobile+desktop) */}
        <button
          onClick={() => { document.cookie = 'token=; Max-Age=0; path=/'; window.location.href='/login'; }}
          className="flex items-center gap-2 px-3 py-2 rounded-md bg-red-50 text-red-700 border border-red-100 hover:bg-red-100 transition">
          <LogOut size={14} />
        </button>
      </div>
    </header>
  );
}
