import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import '@fontsource-variable/inter';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 3200,
          style: {
            borderRadius: '16px',
            background: '#0C0C0C',
            color: '#fff',
            fontSize: '13px',
            fontWeight: 600,
            padding: '12px 16px',
            boxShadow: '0 10px 30px -10px rgba(0,0,0,0.5)',
          },
          success: { iconTheme: { primary: '#FFD400', secondary: '#0C0C0C' } },
        }}
      />
    </BrowserRouter>
  </React.StrictMode>
);
