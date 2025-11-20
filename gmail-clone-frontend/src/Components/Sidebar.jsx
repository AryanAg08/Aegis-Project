import React from 'react';
import { Link } from 'react-router-dom';
import { Home, Mail, User, X } from 'lucide-react';

export default function Sidebar({
  open,
  onClose,
  onSelectFolder = () => {},
  onSelectCategory = () => {},
  categories = [],
  selectedCategory = 'all'
}) {
  const items = [
    { key: 'inbox', label: 'Inbox', icon: Home, to: '/' },
    { key: 'sent', label: 'Sent', icon: Mail, to: '/sent' },
    { key: 'profile', label: 'Profile', icon: User, to: '/profile' }
  ];

  // helper when clicking folder entry
  function handleFolderClick(key) {
    onSelectFolder(key);
    // close on mobile
    if (onClose) onClose();
  }

  
  function formatLabel(label) {
  const clean = label.replace(/^CATEGORY_/, '');
  
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}


  return (
    <>
      <div className={`${open ? 'fixed inset-0 z-30 bg-black/40 md:hidden' : 'hidden'}`} onClick={onClose} />

      <aside className={`fixed z-40 inset-y-0 left-0 w-64 transform md:transform-none md:static bg-white border-r shadow-lg md:shadow-none transition-transform duration-200 ${open ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold">IN</div>
            <div>
              <div className="font-semibold">Aegis</div>
              <div className="text-xs text-gray-500">Quick links</div>
            </div>
          </div>

          <button className="md:hidden p-2 rounded-md hover:bg-gray-100" onClick={onClose} aria-label="Close sidebar"><X size={16} /></button>
        </div>

        <nav className="p-4 space-y-1">
          {items.map(i => (
            <button
              key={i.key}
              onClick={() => handleFolderClick(i.key)}
              className="w-full text-left flex items-center gap-3 p-2 rounded-md hover:bg-gray-50">
              <i.icon size={16} />
              <span className="text-sm font-medium">{i.label}</span>
            </button>
          ))}
        </nav>

        <div className="px-4 pt-4 pb-6 border-t">
          <div className="text-xs text-gray-500 mb-2">Categories</div>

          <select
            value={selectedCategory}
            onChange={(e) => onSelectCategory(e.target.value)}
            className="w-full text-sm border rounded-md px-2 py-1">
            <option value="all">All</option>
            {categories.map(c => <option key={c} value={c}>{formatLabel(c)}</option>)}
          </select>

          {/* quick chips (optional) */}
          <div className="mt-3 flex flex-wrap gap-2">
            {categories.slice(0, 5).map(c => (
              <button
                key={c}
                onClick={() => onSelectCategory(c)}
                className={`text-xs px-2 py-0.5 rounded ${selectedCategory === c ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-700'}`}>
                {formatLabel(c)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-auto p-4 border-t">
          <div className="text-xs text-gray-500">Storage</div>
          <div className="text-sm mt-1">45% used</div>
          <div className="w-full bg-gray-100 h-2 rounded mt-2 overflow-hidden">
            <div className="h-2 bg-indigo-500 w-1/2" />
          </div>
        </div>
      </aside>
    </>
  );
}
