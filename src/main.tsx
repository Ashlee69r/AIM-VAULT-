import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {VaultErrorBoundary} from './components/VaultErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <VaultErrorBoundary>
    <App />
  </VaultErrorBoundary>
);
