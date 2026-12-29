import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/fraunces';
import 'leaflet/dist/leaflet.css';
import './styles/base.css';
import './styles/home.css';
import './styles/restaurants.css';
import './styles/checkout.css';
import './styles/account.css';
import './styles/reviews.css';
import './styles/rider.css';
import './styles/responsive.css';
import './styles/editor.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppProvider } from './context/AppContext';
import { UIProvider } from './context/UIContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <UIProvider>
        <AppProvider>
          <App />
        </AppProvider>
      </UIProvider>
    </BrowserRouter>
  </StrictMode>,
);
