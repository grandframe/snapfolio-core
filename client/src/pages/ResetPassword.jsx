import React, { useState } from 'react';
import { Container, Card, Form, Button } from 'react-bootstrap';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

const ResetPassword = () => {
    const { token } = useParams(); // Grabs the token from the URL
    const navigate = useNavigate();
    const [newPassword, setNewPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        const toastId = toast.loading('Resetting password...');

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/reset-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, newPassword })
            });
            const data = await response.json();

            if (!response.ok) throw new Error(data.error);

            toast.success('Password reset successful! You can now log in.', { id: toastId });
            navigate('/auth'); // Send them to login
        } catch (error) {
            toast.error(error.message, { id: toastId });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Container className="d-flex align-items-center justify-content-center" style={{ minHeight: '80vh' }}>
            <Card className="p-4 shadow-sm border-0" style={{ maxWidth: '400px', width: '100%' }}>
                <h3 className="fw-bold mb-3">Choose New Password</h3>
                <p className="text-muted small mb-4">Please enter your new secure password below.</p>
                
                <Form onSubmit={handleSubmit}>
                    <Form.Group className="mb-4">
                        <Form.Label className="small fw-bold text-muted">New Password</Form.Label>
                        <Form.Control 
                            type="password" 
                            required 
                            minLength="6"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                        />
                    </Form.Group>
                    <Button variant="dark" type="submit" className="w-100 fw-bold rounded-pill" disabled={isSubmitting}>
                        {isSubmitting ? 'Saving...' : 'Reset Password'}
                    </Button>
                </Form>
            </Card>
        </Container>
    );
};

export default ResetPassword;