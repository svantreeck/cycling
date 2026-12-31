import './fastArrays';
// the shared look comes first, so that a page has the last word about what's on it
import './styles.css';
import './look/look.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { keepAddress } from './address';
import App from './App';
import { Broken, Guard } from './components/Guard';

keepAddress();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard fallback={<Broken />}>
      <App />
    </Guard>
  </StrictMode>,
);
