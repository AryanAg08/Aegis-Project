import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

// Simple wrapper: if you want a dedicated route (/sent) that opens Inbox in sent mode,
// you can navigate to Inbox and pass state, or set a global store. To keep it simple
// this wrapper redirects to the inbox route and sets a query param or history state.
// If your routing supports search params, you can do: /?folder=sent

export default function SentWrapper() {
  const nav = useNavigate();

  useEffect(() => {
    // navigate to root and set folder via query param so Inbox can pick it up if you read search
    nav('/?folder=sent', { replace: true });
  }, [nav]);

  return null;
}
