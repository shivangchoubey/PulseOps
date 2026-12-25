import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CircleGauge, Menu, ShieldCheck, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api';

const Brand = ({ light = false }) => <Link className={`brand ${light ? 'brand-light' : ''}`} to="/"><span>Pulse</span><b>Ops</b><i>.</i></Link>;
function MagneticTitle() {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const chars = [...node.querySelectorAll('.magnetic-char')];
    const pointer = { x: 0, y: 0, active: false };
    const positions = chars.map(() => ({ x: 0, y: 0 }));
    const radius = 120;
    const maxDisplacement = 10;
    let frame;

    const animate = () => {
      chars.forEach((char, index) => {
        const bounds = char.getBoundingClientRect();
        const centerX = bounds.left + bounds.width / 2;
        const centerY = bounds.top + bounds.height / 2;
        const dx = centerX - pointer.x;
        const dy = centerY - pointer.y;
        const distance = Math.hypot(dx, dy);
        const strength = pointer.active && distance < radius ? (1 - distance / radius) ** 2 : 0;
        const targetX = distance ? (dx / distance) * maxDisplacement * strength : 0;
        const targetY = distance ? (dy / distance) * maxDisplacement * strength : 0;
        positions[index].x += (targetX - positions[index].x) * 0.18;
        positions[index].y += (targetY - positions[index].y) * 0.18;
        char.style.transform = `translate3d(${positions[index].x.toFixed(2)}px, ${positions[index].y.toFixed(2)}px, 0)`;
      });
      frame = requestAnimationFrame(animate);
    };
    const move = (event) => { if (event.pointerType === 'touch') return; pointer.x = event.clientX; pointer.y = event.clientY; pointer.active = true; };
    const leave = () => { pointer.active = false; };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', leave);
    frame = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(frame); node.removeEventListener('pointermove', move); node.removeEventListener('pointerleave', leave); chars.forEach((char) => { char.style.transform = ''; }); };
  }, []);
  return <h1 ref={ref} className="hero-title">{[...'PulseOps'].map((char, i) => <span key={`${char}-${i}`} className={`magnetic-char ${i < 5 ? 'pulse-letter' : ''}`}>{char}</span>)}<i>.</i></h1>;
}
function PublicNav() {
  const [open, setOpen] = useState(false);
  return <nav className="public-nav"><Brand light /><button className="icon-button mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle menu">{open ? <X /> : <Menu />}</button><div className={`nav-links ${open ? 'nav-open' : ''}`}><a href="#home">Home</a><a href="#features">Features</a><a href="#how">How it works</a><Link to="/login">Login</Link><Link className="nav-cta" to="/register">Get started <ArrowRight size={15} /></Link></div></nav>;
}
export function Landing({ user }) {
  const hero = useRef(null); const [spot, setSpot] = useState({ x: 50, y: 50 });
  useEffect(() => { const node = hero.current; if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined; const move = (e) => { const r = node.getBoundingClientRect(); setSpot({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }; node.addEventListener('pointermove', move); return () => node.removeEventListener('pointermove', move); }, []);
  return <div className="landing"><PublicNav /><main><section id="home" ref={hero} className="hero" style={{ '--spot-x': `${spot.x}%`, '--spot-y': `${spot.y}%` }}><div className="hero-copy"><p className="eyebrow">Deployment-aware observability</p><MagneticTitle /><p className="hero-tagline">Infrastructure visibility.<br /><em>Without the guesswork.</em></p><p className="hero-text">Monitor websites and APIs, track infrastructure health and manage incidents from one unified platform.</p><div className="hero-actions"><Link className="button button-blue" to={user ? '/app' : '/register'}>Get started <ArrowRight size={17} /></Link><a className="button button-quiet" href="#features">Explore features</a></div></div><div className="activity-art"><div className="orb"><CircleGauge size={34} /></div><div className="signal signal-one"><span>UP</span><b>200</b><small>142ms</small></div><div className="signal signal-two"><span>UP</span><b>99.98%</b><small>uptime trend</small></div><div className="art-caption">Live health signal <i /></div></div></section><section id="features" className="section section-light"><div className="section-heading"><p className="eyebrow">One clear view</p><h2>Know what is healthy<br /><em>before it becomes urgent.</em></h2></div><div className="feature-grid"><Feature icon={<ShieldCheck />} title="Safe by design" text="DNS revalidation, pinned connections and bounded requests protect every check." /><Feature icon={<CircleGauge />} title="Built for signal" text="Response time, status and history stay together in an operationally calm view." /><Feature icon={<Check />} title="Incidents with context" text="Two consecutive failures open an incident; recovery closes the loop automatically." /></div></section><section id="how" className="section how-section"><div className="how-number">03</div><div><p className="eyebrow">How it works</p><h2>From endpoint<br /><em>to confidence.</em></h2><div className="steps"><Step n="01" title="Register" text="Tell PulseOps what to watch and where it is deployed." /><Step n="02" title="Observe" text="Scheduled GET checks record status, latency and safe failure details." /><Step n="03" title="Respond" text="Incidents open and resolve from consecutive signals, not guesswork." /></div></div></section><section className="final-cta"><p className="eyebrow">Ready when you are</p><h2>A quieter way to<br /><em>run infrastructure.</em></h2><Link className="button button-dark" to={user ? '/app' : '/register'}>Enter PulseOps <ArrowRight size={17} /></Link></section></main><footer><Brand /><span>Infrastructure visibility, made clear.</span><span>© 2025 PulseOps</span></footer></div>;
}
function Feature({ icon, title, text }) { return <article className="feature-card"><div className="feature-icon">{icon}</div><h3>{title}</h3><p>{text}</p></article>; }
function Step({ n, title, text }) { return <div className="step"><b>{n}</b><div><h3>{title}</h3><p>{text}</p></div></div>; }
function AuthPage({ mode, onAuth }) {
  const isRegister = mode === 'register'; const [form, setForm] = useState({ name: '', email: '', password: '' }); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const navigate = useNavigate();
  const submit = async (e) => { e.preventDefault(); setError(''); setBusy(true); try { const { data } = await (isRegister ? authApi.register(form) : authApi.login({ email: form.email, password: form.password })); onAuth(data); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  return <div className="auth-page"><div className="auth-aside"><Brand light /><div><p className="eyebrow">PulseOps</p><h1>See the signal.<br /><em>Trust the system.</em></h1><p>Deployment-aware monitoring for the things your team depends on.</p></div></div><div className="auth-panel"><Link className="back-link" to="/">← Back to home</Link><div className="auth-form"><p className="eyebrow">{isRegister ? 'Create your workspace' : 'Welcome back'}</p><h2>{isRegister ? 'Start with clarity.' : 'Good to see you.'}</h2><p className="muted">{isRegister ? 'Register a PulseOps account to begin monitoring.' : 'Sign in to see your infrastructure signal.'}</p><form onSubmit={submit}>{isRegister && <label>Name<input required minLength="1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" /></label>}<label>Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.com" /></label><label>Password<input required minLength="8" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" /></label>{error && <div className="form-error">{error}</div>}<button className="button button-blue full" disabled={busy}>{busy ? 'Working…' : isRegister ? 'Create account' : 'Sign in'} <ArrowRight size={16} /></button></form><p className="switch-auth">{isRegister ? 'Already have an account?' : 'New to PulseOps?'} <button onClick={() => navigate(isRegister ? '/login' : '/register')}>{isRegister ? 'Sign in' : 'Create one'}</button></p></div></div></div>;
}
export const Login = ({ onAuth }) => <AuthPage mode="login" onAuth={onAuth} />;
export const Register = ({ onAuth }) => <AuthPage mode="register" onAuth={onAuth} />;
