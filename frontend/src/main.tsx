import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import SecureApp from './SecureApp';
import './index.css';

if (typeof document !== 'undefined') {
  const saved = localStorage.getItem('ghostpaper_theme');
  if (saved === 'light') {
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.classList.add('dark');
  }
}

registerSW({ immediate: true });

createRoot(
  document.getElementById('root')!
).render(<SecureApp />);
