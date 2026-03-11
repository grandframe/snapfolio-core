import React, { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Tab, Nav, Badge, Modal } from 'react-bootstrap';
import { FaUserEdit, FaLock, FaPalette, FaBell, FaExclamationTriangle, FaShieldAlt } from 'react-icons/fa';
import toast from 'react-hot-toast';

const StudioSettings = ({ setStudio }) => {
    const [studioData, setStudioData] = useState(JSON.parse(localStorage.getItem('snapfolio_studio') || '{}'));
    
    // Form States
    const [profileForm, setProfileForm] = useState({ 
        studio_name: studioData.studio_name || '', 
        whatsapp_number: studioData.whatsapp_number || '',
        email: studioData.email || '' // Usually read-only in SaaS
    });
    
    // NEW: Branding State (We will wire this to the DB later!)
   const [brandForm, setBrandForm] = useState({ 
        theme_color: studioData.brand_color || '#0f172a', // <-- MUST BE brand_color
        watermark_text: studioData.watermark_text || studioData.studio_name
    });

    const [securityForm, setSecurityForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });
    
    const [isSaving, setIsSaving] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);

    // --- SUBMIT HANDLERS ---
    const handleProfileSubmit = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        const toastId = toast.loading('Saving profile...');

        try {
            const token = localStorage.getItem('snapfolio_token');
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/settings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(profileForm)
            });

            if (!response.ok) throw new Error('Failed to update profile.');

            toast.success('Profile updated successfully!', { id: toastId });
            const updatedStudio = { ...studioData, ...profileForm };
            localStorage.setItem('snapfolio_studio', JSON.stringify(updatedStudio));
            setStudio(updatedStudio);
        } catch (error) {
            toast.error(error.message, { id: toastId });
        } finally {
            setIsSaving(false);
        }
    };

    const handlePasswordSubmit = async (e) => {
        e.preventDefault();
        if (securityForm.newPassword !== securityForm.confirmPassword) return toast.error("New passwords do not match!");
        if (securityForm.newPassword.length < 6) return toast.error("Password must be at least 6 characters long.");

        setIsSaving(true);
        const toastId = toast.loading('Updating password...');

        try {
            const token = localStorage.getItem('snapfolio_token');
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/settings/password`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ oldPassword: securityForm.oldPassword, newPassword: securityForm.newPassword })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setSecurityForm({ oldPassword: '', newPassword: '', confirmPassword: '' }); 
        } catch (error) {
            toast.error(error.message, { id: toastId });
        } finally {
            setIsSaving(false);
        }
    };

   const handleBrandSubmit = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        const toastId = toast.loading('Saving branding...');

        try {
            const token = localStorage.getItem('snapfolio_token');
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/settings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                // We send both the profile AND brand form so nothing gets overwritten!
                body: JSON.stringify({ ...profileForm, ...brandForm }) 
            });

            if (!response.ok) throw new Error('Failed to update branding.');

            toast.success('Branding preferences saved!', { id: toastId });
            const updatedStudio = { ...studioData, ...brandForm };
            localStorage.setItem('snapfolio_studio', JSON.stringify(updatedStudio));
            setStudio(updatedStudio);
        } catch (error) {
            toast.error(error.message, { id: toastId });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Container className="py-5">
            <Row className="mb-4">
                <Col>
                    <h2 className="fw-bold d-flex align-items-center gap-2">
                        <FaShieldAlt className="text-primary" /> Workspace Settings
                    </h2>
                    <p className="text-muted">Manage your studio identity, branding, and security preferences.</p>
                </Col>
            </Row>

            <Tab.Container defaultActiveKey="general">
                <Row className="g-4">
                    {/* --- SIDEBAR NAVIGATION --- */}
                    <Col lg={3}>
                        <Card className="border-0 shadow-sm rounded-4 overflow-hidden bg-white">
                            <Nav variant="pills" className="flex-column custom-settings-nav p-2">
                                <Nav.Item>
                                    <Nav.Link eventKey="general" className="d-flex align-items-center gap-3 py-3 fw-semibold rounded-3">
                                        <FaUserEdit /> General
                                    </Nav.Link>
                                </Nav.Item>
                                <Nav.Item>
                                    <Nav.Link eventKey="branding" className="d-flex align-items-center gap-3 py-3 fw-semibold rounded-3">
                                        <FaPalette /> Branding <Badge bg="primary" className="ms-auto" style={{fontSize: '0.65rem'}}>PRO</Badge>
                                    </Nav.Link>
                                </Nav.Item>
                                <Nav.Item>
                                    <Nav.Link eventKey="security" className="d-flex align-items-center gap-3 py-3 fw-semibold rounded-3">
                                        <FaLock /> Security
                                    </Nav.Link>
                                </Nav.Item>
                                <Nav.Item>
                                    <Nav.Link eventKey="notifications" className="d-flex align-items-center gap-3 py-3 fw-semibold rounded-3">
                                        <FaBell /> Notifications
                                    </Nav.Link>
                                </Nav.Item>
                            </Nav>
                        </Card>
                    </Col>

                    {/* --- SETTINGS CONTENT AREA --- */}
                    <Col lg={9}>
                        <Tab.Content>
                            
                            {/* 1. GENERAL TAB */}
                            <Tab.Pane eventKey="general">
                                <Card className="border-0 shadow-sm rounded-4 bg-white mb-4">
                                    <Card.Body className="p-4 p-md-5">
                                        <h4 className="fw-bold mb-1">General Information</h4>
                                        <p className="text-muted small mb-4 pb-3 border-bottom">Update your studio's core contact details.</p>
                                        
                                        <Form onSubmit={handleProfileSubmit}>
                                            <Row className="mb-4">
                                                <Col md={6}>
                                                    <Form.Group>
                                                        <Form.Label className="small fw-bold text-muted">Studio Name</Form.Label>
                                                        <Form.Control type="text" value={profileForm.studio_name} onChange={(e) => setProfileForm({...profileForm, studio_name: e.target.value})} required className="bg-light border-0 py-2" />
                                                    </Form.Group>
                                                </Col>
                                                <Col md={6}>
                                                    <Form.Group>
                                                        <Form.Label className="small fw-bold text-muted">Account Email</Form.Label>
                                                        <Form.Control type="email" value={profileForm.email} disabled className="bg-light border-0 py-2 text-muted" />
                                                        <Form.Text className="text-muted" style={{fontSize: '0.75rem'}}>Email cannot be changed directly. Contact support.</Form.Text>
                                                    </Form.Group>
                                                </Col>
                                            </Row>
                                            <Form.Group className="mb-4 w-50">
                                                <Form.Label className="small fw-bold text-muted">Business WhatsApp</Form.Label>
                                                <Form.Control type="text" value={profileForm.whatsapp_number} onChange={(e) => setProfileForm({...profileForm, whatsapp_number: e.target.value})} className="bg-light border-0 py-2" />
                                            </Form.Group>
                                            <Button variant="dark" type="submit" className="px-4 fw-bold rounded-pill" disabled={isSaving}>
                                                {isSaving ? 'Saving...' : 'Save Changes'}
                                            </Button>
                                        </Form>
                                    </Card.Body>
                                </Card>
                            </Tab.Pane>

                            {/* 2. BRANDING TAB */}
                            <Tab.Pane eventKey="branding">
                                <Card className="border-0 shadow-sm rounded-4 bg-white mb-4">
                                    <Card.Body className="p-4 p-md-5">
                                        <h4 className="fw-bold mb-1">Studio Branding</h4>
                                        <p className="text-muted small mb-4 pb-3 border-bottom">Customize how your guest galleries look.</p>
                                        
                                        <Form onSubmit={handleBrandSubmit}>
                                            <Row className="mb-4">
                                                <Col md={6}>
                                                    <Form.Group>
                                                        <Form.Label className="small fw-bold text-muted">Primary Brand Color</Form.Label>
                                                        <div className="d-flex align-items-center gap-3">
                                                            <Form.Control type="color" value={brandForm.theme_color} onChange={(e) => setBrandForm({...brandForm, theme_color: e.target.value})} className="border-0 p-1" style={{ width: '50px', height: '50px', cursor: 'pointer' }} />
                                                            <span className="font-monospace text-muted">{brandForm.theme_color}</span>
                                                        </div>
                                                        <Form.Text className="text-muted mt-2 d-block" style={{fontSize: '0.75rem'}}>This color will be used for buttons on your guest galleries.</Form.Text>
                                                    </Form.Group>
                                                </Col>
                                                <Col md={6}>
                                                    <Form.Group>
                                                        <Form.Label className="small fw-bold text-muted">Gallery Watermark Text</Form.Label>
                                                        <Form.Control type="text" value={brandForm.watermark_text} onChange={(e) => setBrandForm({...brandForm, watermark_text: e.target.value})} className="bg-light border-0 py-2" placeholder="e.g. Snapfolio" />
                                                    </Form.Group>
                                                </Col>
                                            </Row>
                                            <Button variant="dark" type="submit" className="px-4 fw-bold rounded-pill">
                                                Save Branding
                                            </Button>
                                        </Form>
                                    </Card.Body>
                                </Card>
                            </Tab.Pane>

                            {/* 3. SECURITY TAB */}
                            <Tab.Pane eventKey="security">
                                <Card className="border-0 shadow-sm rounded-4 bg-white mb-4">
                                    <Card.Body className="p-4 p-md-5">
                                        <h4 className="fw-bold mb-1">Security Parameters</h4>
                                        <p className="text-muted small mb-4 pb-3 border-bottom">Ensure your account is securely protected.</p>
                                        
                                        <Form onSubmit={handlePasswordSubmit} style={{ maxWidth: '400px' }}>
                                            <Form.Group className="mb-3">
                                                <Form.Label className="small fw-bold text-muted">Current Password</Form.Label>
                                                <Form.Control type="password" value={securityForm.oldPassword} onChange={(e) => setSecurityForm({...securityForm, oldPassword: e.target.value})} required className="bg-light border-0 py-2" />
                                            </Form.Group>
                                            <Form.Group className="mb-3">
                                                <Form.Label className="small fw-bold text-muted">New Password</Form.Label>
                                                <Form.Control type="password" value={securityForm.newPassword} onChange={(e) => setSecurityForm({...securityForm, newPassword: e.target.value})} required className="bg-light border-0 py-2" />
                                            </Form.Group>
                                            <Form.Group className="mb-4">
                                                <Form.Label className="small fw-bold text-muted">Confirm New Password</Form.Label>
                                                <Form.Control type="password" value={securityForm.confirmPassword} onChange={(e) => setSecurityForm({...securityForm, confirmPassword: e.target.value})} required className="bg-light border-0 py-2" />
                                            </Form.Group>
                                            <Button variant="dark" type="submit" className="px-4 fw-bold rounded-pill" disabled={isSaving}>
                                                {isSaving ? 'Updating...' : 'Change Password'}
                                            </Button>
                                        </Form>
                                    </Card.Body>
                                </Card>
                            </Tab.Pane>

                            {/* 4. NOTIFICATIONS TAB */}
                            <Tab.Pane eventKey="notifications">
                                <Card className="border-0 shadow-sm rounded-4 bg-white mb-4">
                                    <Card.Body className="p-4 p-md-5">
                                        <h4 className="fw-bold mb-1">Email Notifications</h4>
                                        <p className="text-muted small mb-4 pb-3 border-bottom">Control what emails Snapfolio sends you.</p>
                                        
                                        <Form>
                                            <Form.Check type="switch" id="notif-1" label="Low Credit Alerts (Recommended)" defaultChecked className="mb-3 fw-semibold text-dark" />
                                            <Form.Check type="switch" id="notif-2" label="Daily Lead Summary" className="mb-3 fw-semibold text-dark" />
                                            <Form.Check type="switch" id="notif-3" label="New Feature Announcements" defaultChecked className="mb-4 fw-semibold text-dark" />
                                            
                                            <Button variant="dark" className="px-4 fw-bold rounded-pill" onClick={() => toast.success("Notification preferences saved!")}>
                                                Save Preferences
                                            </Button>
                                        </Form>
                                    </Card.Body>
                                </Card>
                            </Tab.Pane>

                            {/* THE DANGER ZONE */}
                            <Card className="border border-danger border-opacity-25 shadow-sm rounded-4 bg-white mt-5">
                                <Card.Body className="p-4 d-flex align-items-center justify-content-between">
                                    <div>
                                        <h5 className="fw-bold text-danger mb-1 d-flex align-items-center gap-2">
                                            <FaExclamationTriangle /> Danger Zone
                                        </h5>
                                        <p className="text-muted small mb-0">Permanently delete your studio and all event data.</p>
                                    </div>
                                    <Button variant="outline-danger" className="fw-bold rounded-pill" onClick={() => setShowDeleteModal(true)}>
                                        Delete Studio
                                    </Button>
                                </Card.Body>
                            </Card>

                        </Tab.Content>
                    </Col>
                </Row>
            </Tab.Container>

            {/* Delete Account Modal */}
            <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)} centered>
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold text-danger">Delete Studio Account?</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="text-dark">This action is <strong>irreversible</strong>. This will permanently delete your account, all event workspaces, and all guest leads associated with your studio.</p>
                    <Button variant="danger" className="w-100 fw-bold rounded-pill mt-3" onClick={() => { setShowDeleteModal(false); toast("Account deletion must be processed by Support."); }}>
                        Yes, permanently delete my account
                    </Button>
                </Modal.Body>
            </Modal>

            {/* Custom Styles for the Sidebar */}
            <style dangerouslySetInnerHTML={{__html: `
                .custom-settings-nav .nav-link {
                    color: #6c757d;
                    transition: all 0.2s;
                }
                .custom-settings-nav .nav-link:hover:not(.active) {
                    background-color: #f8f9fa;
                    color: #212529;
                }
                .custom-settings-nav .nav-link.active {
                    background-color: #0f172a;
                    color: white;
                }
            `}} />
        </Container>
    );
};

export default StudioSettings;