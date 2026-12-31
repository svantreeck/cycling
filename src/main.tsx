import './fastArrays';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { keepAddress } from './address';
import App from './App';
import { Broken, Guard } from './components/Guard';
import { getReadyForPortraits } from './portraits';
import './styles.css';

keepAddress();
// there's one on the first page
if (navigator.gpu) getReadyForPortraits().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard fallback={<Broken />}>
      <App />
    </Guard>
  </StrictMode>,
);
