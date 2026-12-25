import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { authApi } from './api';
import { Landing, Login, Register } from './pages/Public';
import { Dashboard, MonitorDetail, Monitors, Incidents } from './pages/AppPages';
import './styles.css';

function Protected({ user, children }) { return user ? children : <Navigate to="/login" replace />; }
function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  useEffect(() => {
    const onUnauthorized = () => { localStorage.removeItem('pulseops_token'); setUser(null); navigate('/login'); };
    window.addEventListener('pulseops:unauthorized', onUnauthorized);
    const token = localStorage.getItem('pulseops_token');
    if (token) authApi.me().then(({ data }) => setUser(data.user)).catch(onUnauthorized).finally(() => setLoading(false));
    else setLoading(false);
    return () => window.removeEventListener('pulseops:unauthorized', onUnauthorized);
  }, [navigate]);
  if (loading) return <div className="page-loader">Loading PulseOps<span>.</span></div>;
  const saveAuth = (data) => { localStorage.setItem('pulseops_token', data.token); setUser(data.user); navigate('/app'); };
  const logout = () => { localStorage.removeItem('pulseops_token'); setUser(null); navigate('/'); };
  return <Routes>
    <Route path="/" element={<Landing user={user} />} />
    <Route path="/login" element={<Login onAuth={saveAuth} />} />
    <Route path="/register" element={<Register onAuth={saveAuth} />} />
    <Route path="/app" element={<Protected user={user}><Dashboard user={user} onLogout={logout} /></Protected>} />
    <Route path="/app/monitors" element={<Protected user={user}><Monitors user={user} onLogout={logout} /></Protected>} />
    <Route path="/app/monitors/:id" element={<Protected user={user}><MonitorDetail user={user} onLogout={logout} /></Protected>} />
    <Route path="/app/incidents" element={<Protected user={user}><Incidents user={user} onLogout={logout} /></Protected>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
