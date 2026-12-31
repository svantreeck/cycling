import './fastArrays';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { keepAddress } from './address';
import App from './App';
import { Broken, Guard } from './components/Guard';
import './styles.css';
import './look/look.css';

keepAddress();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard fallback={<Broken />}>
      <App />
    </Guard>
  </StrictMode>,
);
