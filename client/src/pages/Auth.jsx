import React, { useState } from 'react';
import { Container, Card, Form, Button } from 'react-bootstrap';
import { FaCameraRetro } from 'react-icons/fa';
import toast from 'react-hot-toast';

const Auth = ({ setStudio }) => {
  // All hooks MUST live inside the component function!
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false); 
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const toastId = toast.loading('Processing...');

    try {
      if (isForgotPassword) {
        // --- FORGOT PASSWORD FLOW ---
        const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: formData.email })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        
        toast.success(data.message, { id: toastId });
        setIsForgotPassword(false); // Go back to login screen
      } else {
        // --- LOGIN / REGISTER FLOW ---
        const endpoint = isLogin ? '/api/studios/login' : '/api/studios/register';
        const response = await fetch(`${import.meta.env.VITE_API_URL}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData)
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);

        toast.success(data.message, { id: toastId });

        if (isLogin) {
          localStorage.setItem('snapfolio_studio', JSON.stringify(data.studio));
          localStorage.setItem('snapfolio_token', data.token);
          setStudio(data.studio);
        } else {
          setIsLogin(true);
          setFormData({ ...formData, password: '' });
        }
      }
    } catch (error) {
      toast.error(error.message, { id: toastId });
    }
  };

  return (
    <Container className="d-flex align-items-center justify-content-center vh-100">
      <Card className="border-0 shadow-lg" style={{ maxWidth: '400px', width: '100%' }}>
        <Card.Body className="p-5">
          <div className="text-center mb-4">
            <FaCameraRetro size={40} className="text-primary mb-2" />
            <h3 className="fw-bold">Snapfolio SaaS</h3>
            <p className="text-muted small">
              {isForgotPassword 
                ? 'Reset your password.' 
                : isLogin 
                  ? 'Welcome back, sign in to your studio.' 
                  : 'Register your photography studio.'}
            </p>
          </div>

          <Form onSubmit={handleSubmit}>
            {!isLogin && !isForgotPassword && (
              <Form.Group className="mb-3">
                <Form.Label className="small fw-semibold text-muted">Studio Name</Form.Label>
                <Form.Control type="text" name="name" value={formData.name} onChange={handleChange} required />
              </Form.Group>
            )}
            
            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold text-muted">Email Address</Form.Label>
              <Form.Control type="email" name="email" value={formData.email} onChange={handleChange} required />
            </Form.Group>
            
            {/* Hide password field if they are trying to reset it */}
            {!isForgotPassword && (
              <Form.Group className="mb-4">
                <Form.Label className="small fw-semibold text-muted">Password</Form.Label>
                <Form.Control type="password" name="password" value={formData.password} onChange={handleChange} required />
              </Form.Group>
            )}

            <Button variant="dark" type="submit" className="w-100 py-2 fw-bold mb-3">
              {isForgotPassword ? 'Send Reset Link' : isLogin ? 'Sign In' : 'Create Studio Account'}
            </Button>
          </Form>

          <div className="text-center d-flex flex-column gap-2">
            {!isForgotPassword && isLogin && (
               <Button variant="link" className="text-muted small text-decoration-none p-0" onClick={() => setIsForgotPassword(true)}>
                 Forgot your password?
               </Button>
            )}
            
            <Button variant="link" className="text-muted small text-decoration-none p-0" 
              onClick={() => {
                setIsForgotPassword(false);
                setIsLogin(!isLogin);
              }}>
              {isForgotPassword 
                ? "Back to Login" 
                : isLogin 
                  ? "Don't have an account? Register here." 
                  : "Already have an account? Sign in."}
            </Button>
          </div>
        </Card.Body>
      </Card>
    </Container>
  );
};

export default Auth;