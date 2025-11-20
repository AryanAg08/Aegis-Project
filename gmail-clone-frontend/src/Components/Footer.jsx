import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import { fetchJSON } from '../api';

export default function Footer() {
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

  return (
    <footer className="px-4 md:px-6 py-3 border-t bg-white text-sm text-gray-600 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <User size={14} />
        <span className="truncate">Signed in as <span className="font-medium">{profile?.email || 'loading...'}</span></span>
      </div>

      <div className="text-xs text-gray-400 hidden sm:block">Built with ❤️</div>
    </footer>
  );
}
