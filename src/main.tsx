import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary.tsx';
import './index.css';
import { I18nProvider } from './utils/i18n.tsx';

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <I18nProvider>
      <App />
    </I18nProvider>
  </FirebaseErrorBoundary>
);
