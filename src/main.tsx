import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { Broken, Guard } from './components/Guard';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Guard fallback={<Broken />}>
      <App />
    </Guard>
  </StrictMode>,
);
