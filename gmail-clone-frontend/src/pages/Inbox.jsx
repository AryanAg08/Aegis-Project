import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Clock, ChevronDown, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import Navbar from '../Components/Navbar';
import Footer from '../Components/Footer';
import Sidebar from '../Components/Sidebar';
import { fetchJSON, postJSON } from '../api';
import { formatDate } from '../utils/date';

export default function Inbox() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  
  const [page, setPage] = useState(0); 
  const [hasMore, setHasMore] = useState(true); 
  
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [folder, setFolder] = useState('inbox'); 
  const [category, setCategory] = useState('all');
  const [categories, setCategories] = useState([]);
  
  const pageSize = 25;

  function normalize(d) {
    const labels = d.labels || d.labelIds || [];
    return {
      id: d.googleMessageId || d.id || d._id,
      threadId: d.threadId,
      subject: d.subject || '(no subject)',
      from: d.from || '',
      to: d.to || '',
      labels: labels,
      isUnread: labels.includes('UNREAD'), 
      isImportant: labels.includes('IMPORTANT'), 
      snippet: d.snippet || (d.bodyText ? (d.bodyText.slice(0, 120)) : ''),
      date: d.date || d.fetchedAt || d.createdAt,
      folder: d.folder || (d.from && d.from.includes('@yourdomain.com') ? 'sent' : 'inbox')
    };
  }

  const markAsRead = async (id) => {
    const message = messages.find(m => m.id === id);
    if (!message || !message.isUnread) return;

    setMessages(prev => prev.map(m => {
      if (m.id === id) {
        return { 
          ...m, 
          isUnread: false, 
          labels: m.labels.filter(l => l !== 'UNREAD') 
        };
      }
      return m;
    }));

    try {
      await postJSON(`/api/emails/${id}/read`, { read: true });
    } catch (err) {
      console.error("Failed to mark as read on server:", err);
    }
  };

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetchJSON('/api/emails/categories');
      if (res?.categories) setCategories(res.categories);
      else setCategories(['Primary', 'Social', 'Promotions', 'Updates']);
    } catch (err) {
      setCategories(['Primary', 'Social', 'Promotions', 'Updates']);
    }
  }, []);

  const loadPage = useCallback(async (pageToLoad, opts = {}) => {
    setError(null);
    setLoading(true);
    try {
      const folderParam = opts.folder || folder;
      const categoryParam = opts.category || category;
      const q = `?skip=${pageToLoad * pageSize}&limit=${pageSize}&folder=${encodeURIComponent(folderParam)}${categoryParam && categoryParam !== 'all' ? `&category=${encodeURIComponent(categoryParam)}` : ''}`;
      
      const res = await fetchJSON(`/api/emails${q}`);
      const docs = res.messages || [];

      if (docs.length < pageSize) setHasMore(false);
      else setHasMore(true);

      setMessages(docs.map(normalize));
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [folder, category]);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  useEffect(() => {
    loadPage(page, { folder, category });
  }, [page, folder, category, loadPage]);

  useEffect(() => {
    setPage(0);
    setHasMore(true);
  }, [folder, category]);

  async function doSync() {
    setSyncing(true);
    setError(null);
    try {
      await postJSON('/api/sync', { max: 200 });
      await loadPage(page, { folder, category });
    } catch (err) {
      console.error(err);
      setError('Sync failed: ' + (err.message || ''));
    } finally {
      setSyncing(false);
    }
  }

  function avatarFor(nameOrEmail) {
    const name = (nameOrEmail || '').split('<')[0].trim().replace(/"/g, '') || 'U';
    const initials = name.split(' ').filter(Boolean).slice(0,2).map(s => s[0]).join('').toUpperCase().slice(0,2) || 'U';
    return (
      <div className="w-10 h-10 flex items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-medium">{initials}</div>
    );
  }

  function formatLabel(label) {
    const clean = label.replace(/^CATEGORY_/, '');
    return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  }

  const handleLabelClick = (e, label) => {
    e.preventDefault();
    e.stopPropagation();
    setCategory(label);
  };

  // --- CHANGED LOGIC HERE ---
  // Group 1: Important AND Unread (Top Section)
  const importantMsgs = messages.filter(m => m.isImportant && m.isUnread);
  
  // Group 2: Everything else (Read Important + Regular messages)
  // Logic: If it's NOT (Important AND Unread), it goes here.
  const otherMsgs = messages.filter(m => !(m.isImportant && m.isUnread));

  const renderMessageItem = (m) => (
    <li 
      key={m.id} 
      className={`
        rounded-lg transition border relative overflow-hidden
        ${m.isUnread 
          ? 'bg-white border-l-4 border-l-blue-600 shadow-md border-gray-200' 
          : 'bg-gray-50 border-l-4 border-l-transparent shadow-sm border-gray-100 opacity-90 hover:opacity-100 hover:bg-white'}
      `}
    >
      <Link 
        to={`/email/${m.id}`} 
        onClick={() => markAsRead(m.id)}
        className="flex gap-4 p-4 items-start text-current no-underline"
      >
        <div className="shrink-0 relative">
          {avatarFor(folder === 'sent' ? (m.to || m.from) : m.from)}
          {m.isUnread && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-500"></span>
              </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {/* Star Icon still shows for read-important mails in the bottom list */}
              {m.isImportant && <Star size={14} className="fill-yellow-400 text-yellow-400 shrink-0" />}
              
              <div className={`text-sm truncate ${m.isUnread ? 'font-bold text-gray-900' : 'font-medium text-gray-700'}`}>
                {m.subject}
              </div>
              <span className="ml-2 inline-flex items-center text-xs text-gray-400 px-2 py-0.5 rounded bg-gray-100 max-w-xs truncate">
                {folder === 'sent' ? (m.to || '') : m.from}
              </span>
            </div>

            <div className={`text-xs flex items-center gap-1 whitespace-nowrap ${m.isUnread ? 'text-blue-600 font-semibold' : 'text-gray-400'}`}>
              <Clock size={12} />
              <span>{formatDate(m.date)}</span>
            </div>
          </div>

          <div className={`mt-2 text-sm text-ellipsis line-clamp-2 ${m.isUnread ? 'text-gray-800' : 'text-gray-500'}`}>
            {m.snippet}
          </div>

          {m.labels && m.labels.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {m.labels.map(lbl => (
                  (lbl !== 'UNREAD' && lbl !== 'INBOX' && lbl !== 'IMPORTANT') && (
                      <span 
                        key={lbl} 
                        onClick={(e) => handleLabelClick(e, lbl)}
                        className="text-xs bg-gray-100 px-2 py-0.5 rounded text-gray-600 border border-gray-200 hover:bg-gray-200 hover:text-gray-900 cursor-pointer transition-colors"
                      >
                        {formatLabel(lbl)}
                      </span>
                  )
              ))}
            </div>
          )}
        </div>

        <div className="ml-2 flex items-center">
          <ChevronDown size={18} className="text-gray-300" />
        </div>
      </Link>
    </li>
  );

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelectFolder={(f) => setFolder(f)}
        onSelectCategory={(c) => setCategory(c)}
        categories={categories}
        selectedCategory={category}
      />

      <div className="flex-1 flex flex-col">
        <Navbar onToggleSidebar={() => setSidebarOpen(true)} onSync={doSync} syncing={syncing} />

        <div className="px-4 md:px-6 py-3 border-b bg-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold capitalize">{folder === 'sent' ? 'Sent' : 'Inbox'}</h2>
            
            <div className="flex items-center bg-gray-100 rounded-lg p-1 border border-gray-200">
              <button 
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0 || loading}
                className="p-1 rounded hover:bg-white hover:shadow-sm disabled:opacity-30 disabled:hover:bg-transparent disabled:shadow-none transition"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="text-xs font-medium text-gray-500 px-2 min-w-[3rem] text-center">
                 {loading ? '...' : `${page + 1}`}
              </span>
              <button 
                onClick={() => setPage(p => p + 1)}
                disabled={!hasMore || loading}
                className="p-1 rounded hover:bg-white hover:shadow-sm disabled:opacity-30 disabled:hover:bg-transparent disabled:shadow-none transition"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="text-sm border rounded-md px-2 py-1">
              <option value="all">All categories</option>
              {categories.map(c => <option key={c} value={c}>{formatLabel(c)}</option>)}
            </select>
          </div>
        </div>

        {error && <div className="px-4 md:px-6 py-3 text-sm text-red-700 bg-red-50">{error}</div>}

        <main className="flex-1 overflow-auto px-4 md:px-6 py-4">
          
          {loading && (
            <div className="py-8 text-center text-gray-500 animate-pulse">
              Loading page {page + 1}...
            </div>
          )}

          {!loading && messages.length === 0 && (
            <div className="p-8 text-center text-gray-600">
              No messages found. <br/>
              <button onClick={doSync} className="underline text-indigo-600 mt-2">Sync with Gmail</button>
            </div>
          )}

          {!loading && messages.length > 0 && (
            <div className="max-w-4xl mx-auto space-y-6">
              
              {/* IMPORTANT SECTION: Only Unread & Important */}
              {importantMsgs.length > 0 && (
                <section>
                  <div className="flex items-center gap-2 mb-3 pb-2 border-b border-gray-200">
                    <Star size={14} className="text-yellow-500 fill-yellow-500" />
                    <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Important & Unread</h3>
                  </div>
                  <ul className="space-y-3">
                    {importantMsgs.map(renderMessageItem)}
                  </ul>
                </section>
              )}

              {/* EVERYTHING ELSE: Regular mails OR Read Important mails */}
              {otherMsgs.length > 0 && (
                <section>
                  {importantMsgs.length > 0 && (
                    <div className="flex items-center gap-2 mb-3 mt-6 pb-2 border-b border-gray-200">
                      <Mail size={14} className="text-gray-400" />
                      <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Everything Else</h3>
                    </div>
                  )}
                  <ul className="space-y-3">
                    {otherMsgs.map(renderMessageItem)}
                  </ul>
                </section>
              )}
              
            </div>
          )}
        </main>

        <Footer />
      </div>
    </div>
  );
}