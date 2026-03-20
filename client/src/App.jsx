import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import NavigationBar from './components/NavigationBar';
import EventWorkspace from './pages/EventWorkspace';
import StudioWallet from './pages/StudioWallet';
import Auth from './pages/Auth';
import { Toaster } from 'react-hot-toast';
import GuestRegistration from './pages/GuestRegistration';
import GuestGallery from './pages/GuestGallery';
import ClientGallery from './pages/ClientGallery';
import StudioSettings from './pages/StudioSettings';
import MyLeads from './pages/MyLeads';
import ResetPassword from './pages/ResetPassword';
import AdminDashboard from './pages/AdminDashboard';
import ClientProofing from './pages/ClientProofing';

// A smart layout wrapper so we can use `useLocation` safely inside the Router
const AppLayout = ({ studio, setStudio, children }) => {
  const location = useLocation();

  // Hide the navbar if they are on Auth, Reset Password, or Guest Gallery
  const isPublicRoute = location.pathname.startsWith('/gallery') ||
    location.pathname.startsWith('/collection') ||
    location.pathname.startsWith('/reset-password') ||
    location.pathname === '/auth' ||
    location.pathname.startsWith('/join');
    

  return (
    <div className="App bg-light min-vh-100">
      {!isPublicRoute && studio && <NavigationBar studio={studio} setStudio={setStudio} />}
      {children}
    </div>
  );
};

function App() {
  const [studio, setStudio] = useState(() => {
    const saved = localStorage.getItem('picfolio_studio');
    return saved ? JSON.parse(saved) : null;
  });

  return (
    <Router>
      <Toaster position="top-right" reverseOrder={false} />
      <AppLayout studio={studio} setStudio={setStudio}>
        <Routes>
          {/* --- PUBLIC ROUTES (No login required) --- */}
          <Route path="/join/:eventId" element={<GuestRegistration />} />
          <Route path="/auth" element={!studio ? <Auth setStudio={setStudio} /> : <Navigate to="/" />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/gallery/:eventId/:phone" element={<GuestGallery />} />
          <Route path="/proof/:id" element={<ClientProofing />} />
          <Route path="/collection/:eventId" element={<ClientGallery />} />

          {/* --- PROTECTED ROUTES (The New Gatekeeper) --- */}
          <Route path="/" element={studio ? <Dashboard studio={studio} setStudio={setStudio} /> : <Navigate to="/auth" />} />
          <Route path="/event/:id" element={studio ? <EventWorkspace studio={studio} setStudio={setStudio} /> : <Navigate to="/auth" />} />
          <Route path="/wallet" element={studio ? <StudioWallet studio={studio} setStudio={setStudio} /> : <Navigate to="/auth" />} />
          <Route path="/leads" element={studio ? <MyLeads /> : <Navigate to="/auth" />} />
          <Route path="/settings" element={studio ? <StudioSettings setStudio={setStudio} /> : <Navigate to="/auth" />} />
          <Route path="/admin" element={studio ? <AdminDashboard /> : <Navigate to="/auth" />} />
        </Routes>
      </AppLayout>
    </Router>
  );
}

export default App;