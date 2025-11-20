// src/pages/EmailView.jsx
import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { fetchJSON, attachmentDownloadUrl } from '../api';
import { formatDate } from '../utils/date';

export default function EmailView() {
  const { id } = useParams();
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchJSON('/api/emails/' + encodeURIComponent(id));
        // Backwards compatibility: if server returns googleMessageId, set id
        const normalized = {
          id: data.id || data.googleMessageId || data._id,
          subject: data.subject || '',
          from: data.from || '',
          to: data.to || '',
          date: data.date || data.fetchedAt || data.createdAt,
          bodyHtml: data.bodyHtml || data.body || data.snippet || '',
          bodyText: data.bodyText || '',
          attachments: data.attachments || []
        };
        setMsg(normalized);
      } catch (err) {
        console.error(err);
        setError(err.message || 'Failed to load message');
        // optional: redirect to login on 401 - fetchJSON already does
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) return <div style={{padding:20}}>Loading message…</div>;
  if (error) return <div style={{padding:20,color:'red'}}>{error}</div>;
  if (!msg) return <div style={{padding:20}}>No message found</div>;

  return (
    <div style={{padding:20}}>
      <Link to="/inbox">← Back to inbox</Link>
      <h2>{msg.subject}</h2>
      <div style={{color:'#666'}}>{msg.from} • {formatDate(msg.date)}</div>
      <hr/>
      <div style={{marginTop:12}}>
        {msg.bodyHtml ? (
          <div dangerouslySetInnerHTML={{ __html: msg.bodyHtml }} style={{ whiteSpace: 'pre-wrap' }} />
        ) : (
          <pre style={{whiteSpace:'pre-wrap'}}>{msg.bodyText}</pre>
        )}
      </div>

      {msg.attachments && msg.attachments.length > 0 && (
        <>
          <hr/>
          <h4>Attachments</h4>
          <ul>
            {msg.attachments.map((a, idx) => {
              // If backend supports filename + attachmentId, we can download via endpoint.
              const url = attachmentDownloadUrl(msg.id, a.attachmentId || a.attachmentId);
              return (
                <li key={idx} style={{marginBottom:8}}>
                  <a href={url} target="_blank" rel="noreferrer">{a.filename || 'attachment'}</a>
                  <span style={{marginLeft:8,color:'#666'}}>{a.mimeType} {a.size ? `• ${a.size} bytes` : ''}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
