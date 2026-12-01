import { createRoot } from 'react-dom/client';
import { Icon } from './dibh/icons';
import './dibh/style.css';

createRoot(document.getElementById('root')!).render(
  <main className="shell">
    <div className="intro"><h1>Breathing Coach</h1><p>Choose a coaching mode</p></div>
    <nav className="role-grid" aria-label="Coaching modes">
      <a className="role-card mode-link" href="/4dct/">
        <span className="device-icon"><Icon name="normal" /></span>
        <strong>4DCT</strong><span>Guide a steady breathing rhythm.</span>
        <span className="role-action">Open 4DCT coach <Icon name="next" /></span>
      </a>
      <a className="role-card mode-link" href="/dibh/">
        <span className="device-icon remote"><Icon name="inhale" /></span>
        <strong>DIBH</strong><span>Guide a breath hold with a paired patient display.</span>
        <span className="role-action">Open DIBH coaching <Icon name="next" /></span>
      </a>
    </nav>
  </main>,
);
