import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Spinner, Modal, Form, Badge, Dropdown } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { FaFolderOpen, FaArchive, FaWallet, FaUsers, FaCameraRetro, FaLink, FaEllipsisV, FaTrash, FaPlus, FaArrowRight, FaCalendarAlt, FaClock, FaLock, FaCheckCircle, FaCrown } from 'react-icons/fa';
import toast from 'react-hot-toast';

const Dashboard = ({ studio, setStudio }) => {
    const [events, setEvents] = useState([]);
    const [wallet, setWallet] = useState(0);
    const [tier, setTier] = useState('starter');
    const [totalGuests, setTotalGuests] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    
    // UI States
    const [activeTab, setActiveTab] = useState('ai_match'); // 'ai_match' or 'proofing'
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newProjectType, setNewProjectType] = useState('ai_match');
    const [newEventName, setNewEventName] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    const navigate = useNavigate();
    const studioData = studio || JSON.parse(localStorage.getItem('picfolio_studio') || '{}');

    useEffect(() => {
        fetchDashboardData();
    }, []);

    const fetchDashboardData = async () => {
        const token = localStorage.getItem('picfolio_token');
        try {
            const [eventsRes, walletRes, leadsRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/api/events`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${import.meta.env.VITE_API_URL}/api/studios/${studioData.id}/wallet`, { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch(`${import.meta.env.VITE_API_URL}/api/studios/leads`, { headers: { 'Authorization': `Bearer ${token}` } })
            ]);

            if (eventsRes.ok) setEvents(await eventsRes.json());

            if (walletRes.ok) {
                const walletData = await walletRes.json();
                setWallet(walletData.credits);
                setTier(walletData.tier || 'starter'); // <-- Capture the tier!
            }

            if (leadsRes.ok) {
                const leadsData = await leadsRes.json();
                setTotalGuests(leadsData.length);
            }
        } catch (error) {
            toast.error("Failed to load dashboard data.");
        } finally {
            setIsLoading(false);
        }
    };

    // --- SMART STATUS ENGINE (Adapts to Project Type) ---
    const renderStatusBadge = (event) => {
        const type = event.project_type || 'ai_match';

        // 1. STATUS LOGIC FOR PROOFING GALLERIES
        if (type === 'proofing') {
            const status = event.proofing_status || 'disabled';
            if (status === 'open') return <Badge bg="primary" className="px-3 py-2 rounded-pill shadow-sm"><FaFolderOpen className="me-1"/> Client Selecting</Badge>;
            if (status === 'submitted') return <Badge bg="success" className="px-3 py-2 rounded-pill shadow-sm"><FaCheckCircle className="me-1"/> Selection Done</Badge>;
            if (status === 'unlock_requested') return <Badge bg="warning" text="dark" className="px-3 py-2 rounded-pill shadow-sm"><FaLock className="me-1"/> Unlock Requested</Badge>;
            return <Badge bg="secondary" className="px-3 py-2 rounded-pill shadow-sm">Draft Mode</Badge>;
        }

        // 2. STATUS LOGIC FOR AI EVENTS
        if (event.status === 'expired') {
            return <Badge bg="secondary" className="px-3 py-2 rounded-pill shadow-sm"><FaArchive className="me-1" /> Archived</Badge>;
        }
        if (!event.ai_started_at) {
            return <Badge bg="primary" className="px-3 py-2 rounded-pill shadow-sm"><FaFolderOpen className="me-1" /> Active</Badge>;
        }

        const hoursPassed = (Date.now() - new Date(event.ai_started_at).getTime()) / (1000 * 60 * 60);
        if (hoursPassed < 24) {
            return <Badge bg="warning" text="dark" className="px-3 py-2 rounded-pill shadow-sm"><FaClock className="me-1" /> Locking Soon</Badge>;
        }
        
        return <Badge bg="success" className="px-3 py-2 rounded-pill shadow-sm"><FaLock className="me-1" /> Delivered</Badge>;
    };

    const handleCreateEvent = async (e) => {
        e.preventDefault();
        
        // Block creation if it's an AI match and they have no credits
        if (newProjectType === 'ai_match' && wallet < 1) {
            return toast.error("You need at least 1 Event Credit to create an AI Matchmaking Event.");
        }

        setIsCreating(true);
        const toastId = toast.loading('Provisioning workspace...');

        try {
            const token = localStorage.getItem('picfolio_token');
            const todayDate = new Date().toISOString().split('T')[0];

            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    name: newEventName,
                    date: todayDate,
                    project_type: newProjectType // Sends the new selection to the backend!
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success("Workspace created successfully!", { id: toastId });

            // Only deduct local credit state if it was an AI Match event
            if (newProjectType === 'ai_match') {
                const updatedStudio = { ...studioData, event_credits: studioData.event_credits - 1 };
                localStorage.setItem('picfolio_studio', JSON.stringify(updatedStudio));
                setStudio(updatedStudio);
                setWallet(updatedStudio.event_credits);
            }

            setShowCreateModal(false);
            setNewEventName('');
            
            navigate(`/event/${data.eventId}`);
        } catch (error) {
            toast.error(error.message, { id: toastId });
            setIsCreating(false);
        }
    };

    const copyToClipboard = (event) => {
        const type = event.project_type || 'ai_match';
        const link = type === 'proofing' 
            ? `${window.location.origin}/proof/${event.id}` 
            : `${window.location.origin}/collection/${event.id}`;
            
        navigator.clipboard.writeText(link);
        toast.success(`${type === 'proofing' ? 'Proofing' : 'Collection'} link copied!`);
    };

    const handleDeleteEvent = async (eventId, eventName) => {
        if (!window.confirm(`Are you sure you want to delete "${eventName}"?\n\nThis will remove all photos, but your guest leads will be saved in your CRM.`)) return;

        const toastId = toast.loading('Deleting project...');
        const token = localStorage.getItem('picfolio_token');

        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${eventId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error((await res.json()).error);

            toast.success("Project deleted successfully!", { id: toastId });
            setEvents(events.filter(e => e.id !== eventId));
        } catch (error) {
            toast.error(error.message, { id: toastId });
        }
    };

    if (isLoading) {
        return (
            <div className="d-flex flex-column align-items-center justify-content-center vh-100 bg-light">
                <Spinner animation="border" variant="dark" className="mb-3" />
                <h5 className="text-muted fw-bold">Loading Workspace...</h5>
            </div>
        );
    }

    // Filter events based on the active tab
    const displayedEvents = events.filter(e => (e.project_type || 'ai_match') === activeTab);

    return (
        <Container className="py-5 d-flex flex-column min-vh-100 font-sans">
            <div className="flex-grow-1">
                {/* --- HERO SECTION --- */}
               {/* --- HERO SECTION --- */}
                <Row className="mb-5 align-items-center">
                    <Col lg={8}>
                        <div className="d-flex align-items-center gap-3 flex-wrap mb-1">
                            <h1 className="fw-bold text-dark mb-0">Welcome back, {studioData.studio_name}</h1>
                            
                            {/* --- THE SAAS TIER BADGES --- */}
                            {tier === 'vip' && <Badge bg="warning" text="dark" className="fs-6 rounded-pill shadow-sm py-2 px-3"><FaCrown className="me-1"/> Agency VIP</Badge>}
                            {tier === 'pro' && <Badge bg="primary" className="fs-6 rounded-pill shadow-sm py-2 px-3">Studio Pro</Badge>}
                            {tier === 'starter' && <Badge bg="secondary" className="fs-6 rounded-pill shadow-sm py-2 px-3">Starter</Badge>}
                        </div>
                        
                        <p className="text-muted fs-5 mt-2">Manage your AI galleries and client selections.</p>
                    </Col>
                    <Col lg={4} className="text-lg-end mt-3 mt-lg-0">
                        <Button
                            variant="dark"
                            size="lg"
                            className="rounded-pill px-4 fw-bold shadow-sm d-flex align-items-center justify-content-center gap-2 ms-auto"
                            onClick={() => setShowCreateModal(true)}
                        >
                            <FaPlus /> Create New Project
                        </Button>
                    </Col>
                </Row>

                {/* --- ANALYTICS RIBBON --- */}
                <Row className="mb-5 g-4">
                    <Col md={4}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 overflow-hidden" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' }}>
                            <Card.Body className="p-4 text-white d-flex flex-column justify-content-between">
                                <div className="d-flex justify-content-between align-items-start mb-3">
                                    <div>
                                        <p className="text-white-50 text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>AI Event Credits</p>
                                        <h2 className="display-5 fw-bold mb-0">{wallet}</h2>
                                    </div>
                                    <div className="p-3 bg-white bg-opacity-10 rounded-circle"><FaWallet size={24} className="text-warning" /></div>
                                </div>
                                <Link to="/wallet" className="text-info text-decoration-none fw-semibold small d-flex align-items-center gap-1 mt-2">
                                    Buy more packages <FaArrowRight />
                                </Link>
                            </Card.Body>
                        </Card>
                    </Col>
                    <Col md={4}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 bg-white">
                            <Card.Body className="p-4 d-flex flex-column justify-content-between">
                                <div className="d-flex justify-content-between align-items-start mb-3">
                                    <div>
                                        <p className="text-muted text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>Active Projects</p>
                                        <h2 className="display-5 fw-bold text-dark mb-0">{events.length}</h2>
                                    </div>
                                    <div className="p-3 bg-primary bg-opacity-10 rounded-circle"><FaCalendarAlt size={24} className="text-primary" /></div>
                                </div>
                            </Card.Body>
                        </Card>
                    </Col>
                    <Col md={4}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 bg-white">
                            <Card.Body className="p-4 d-flex flex-column justify-content-between">
                                <div className="d-flex justify-content-between align-items-start mb-3">
                                    <div>
                                        <p className="text-muted text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>Guests Synced</p>
                                        <h2 className="display-5 fw-bold text-dark mb-0">{totalGuests}</h2>
                                    </div>
                                    <div className="p-3 bg-success bg-opacity-10 rounded-circle"><FaUsers size={24} className="text-success" /></div>
                                </div>
                                <Link to="/leads" className="text-success text-decoration-none fw-semibold small d-flex align-items-center gap-1 mt-2">
                                    View CRM <FaArrowRight />
                                </Link>
                            </Card.Body>
                        </Card>
                    </Col>
                </Row>

                {/* --- TABBED NAVIGATION --- */}
                <div className="d-flex justify-content-between align-items-end mb-4 flex-wrap gap-3 border-bottom pb-3">
                    <div className="d-flex gap-2 p-1 bg-light rounded-pill border">
                        <Button 
                            variant={activeTab === 'ai_match' ? 'dark' : 'transparent'} 
                            className={`rounded-pill px-4 fw-bold ${activeTab !== 'ai_match' && 'text-muted'}`}
                            onClick={() => setActiveTab('ai_match')}
                        >
                            ⚡ AI Match Events
                        </Button>
                        <Button 
                            variant={activeTab === 'proofing' ? 'dark' : 'transparent'} 
                            className={`rounded-pill px-4 fw-bold ${activeTab !== 'proofing' && 'text-muted'}`}
                            onClick={() => setActiveTab('proofing')}
                        >
                            📸 Proofing Galleries
                        </Button>
                    </div>
                </div>

                {/* --- PROJECTS GRID --- */}
                {displayedEvents.length === 0 ? (
                    <Card className="border-0 shadow-sm rounded-4 text-center py-5 bg-white mb-5">
                        <Card.Body className="py-5">
                            <div className="mb-4">
                                <div className="d-inline-flex p-4 bg-light rounded-circle text-muted">
                                    {activeTab === 'ai_match' ? <FaCameraRetro size={48} /> : <FaFolderOpen size={48} />}
                                </div>
                            </div>
                            <h4 className="fw-bold text-dark mb-2">
                                {activeTab === 'ai_match' ? 'No AI Events yet' : 'No Proofing Galleries yet'}
                            </h4>
                            <p className="text-muted mb-4 mx-auto" style={{ maxWidth: '500px' }}>
                                {activeTab === 'ai_match' 
                                    ? 'Create an event, upload your photos, and let the facial recognition engine do the heavy lifting.' 
                                    : 'Create a private gallery for your clients to select their favorite photos for final delivery or albums.'}
                            </p>
                            <Button variant="primary" size="lg" className="rounded-pill px-5 fw-bold shadow-sm" onClick={() => {
                                setNewProjectType(activeTab); // Automatically pre-select the correct type
                                setShowCreateModal(true);
                            }}>
                                Create New Project
                            </Button>
                        </Card.Body>
                    </Card>
                ) : (
                    <Row xs={1} md={2} lg={3} className="g-4 mb-5">
                        {displayedEvents.map(event => (
                            <Col key={event.id}>
                                <Card className="border-0 shadow-sm rounded-4 h-100 event-card-hover transition-all">
                                    <Card.Body className="p-4">
                                        <div className="d-flex justify-content-between align-items-start mb-3">
                                            <div>{renderStatusBadge(event)}</div>
                                            <Dropdown align="end">
                                                <Dropdown.Toggle variant="light" className="btn-sm rounded-circle shadow-sm border-0 d-flex align-items-center justify-content-center" style={{ width: '35px', height: '35px', padding: 0 }}>
                                                    <FaEllipsisV className="text-muted" />
                                                </Dropdown.Toggle>
                                                <Dropdown.Menu className="shadow-sm border-0 rounded-3 mt-1">
                                                    <Dropdown.Item onClick={(e) => { e.stopPropagation(); copyToClipboard(event); }} className="d-flex align-items-center gap-2 py-2">
                                                        <FaLink className="text-secondary" /> Copy Client Link
                                                    </Dropdown.Item>
                                                    <Dropdown.Divider className="my-1" />
                                                    <Dropdown.Item onClick={(e) => { e.stopPropagation(); handleDeleteEvent(event.id, event.name); }} className="d-flex align-items-center gap-2 text-danger py-2">
                                                        <FaTrash /> Delete Project
                                                    </Dropdown.Item>
                                                </Dropdown.Menu>
                                            </Dropdown>
                                        </div>
                                        <h5 className="fw-bold text-dark mb-1 text-truncate" title={event.name}>{event.name}</h5>
                                        <p className="text-muted small mb-4">Created {new Date(event.created_at).toLocaleDateString()}</p>
                                        <div className="d-flex gap-2">
                                            <Button as={Link} to={`/event/${event.id}`} variant="dark" className="w-100 fw-bold rounded-pill">
                                                Open Workspace
                                            </Button>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                )}
            </div>

            {/* --- DASHBOARD FOOTER --- */}
            <div className="border-top mt-auto pt-4 pb-2 d-flex flex-column flex-md-row justify-content-between align-items-center text-muted small">
                <div className="mb-3 mb-md-0 fw-semibold">&copy; {new Date().getFullYear()} Picfolio. All rights reserved.</div>
                <div className="d-flex gap-4 fw-semibold">
                    <span className="footer-link" style={{ cursor: 'pointer' }}>Help & Support</span>
                    <span className="footer-link" style={{ cursor: 'pointer' }}>Request a Feature</span>
                </div>
            </div>

            {/* --- SMART CREATE PROJECT MODAL --- */}
            <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">Create New Project</Modal.Title>
                </Modal.Header>
                <Modal.Body className="px-4 pb-4 pt-2">
                    <Form onSubmit={handleCreateEvent}>
                        
                        {/* STEP 1: Choose Type */}
                        <h6 className="fw-bold text-dark mb-3">1. Select Project Type</h6>
                        <Row className="g-3 mb-4">
                            <Col md={6}>
                                <div 
                                    className={`p-3 rounded-4 border transition-all h-100 ${newProjectType === 'ai_match' ? 'border-primary bg-primary bg-opacity-10 shadow-sm' : 'border-secondary border-opacity-25 bg-light hover-bg-white'}`}
                                    onClick={() => setNewProjectType('ai_match')}
                                    style={{ cursor: 'pointer' }}
                                >
                                    <div className="d-flex align-items-center gap-3 mb-2">
                                        <div className={`p-2 rounded-circle ${newProjectType === 'ai_match' ? 'bg-primary text-white' : 'bg-white text-muted border'}`}>
                                            <FaUsers size={20} />
                                        </div>
                                        <h6 className="fw-bold text-dark mb-0">AI Matchmaking</h6>
                                    </div>
                                    <p className="small text-muted mb-0">For live events. Uses facial recognition to instantly deliver photos to guests via WhatsApp.</p>
                                    <div className="mt-3 pt-2 border-top border-secondary border-opacity-25">
                                        <Badge bg={newProjectType === 'ai_match' ? 'primary' : 'secondary'} className="rounded-pill">Costs 1 Credit</Badge>
                                    </div>
                                </div>
                            </Col>
                            <Col md={6}>
                                <div 
                                    className={`p-3 rounded-4 border transition-all h-100 ${newProjectType === 'proofing' ? 'border-success bg-success bg-opacity-10 shadow-sm' : 'border-secondary border-opacity-25 bg-light hover-bg-white'}`}
                                    onClick={() => setNewProjectType('proofing')}
                                    style={{ cursor: 'pointer' }}
                                >
                                    <div className="d-flex align-items-center gap-3 mb-2">
                                        <div className={`p-2 rounded-circle ${newProjectType === 'proofing' ? 'bg-success text-white' : 'bg-white text-muted border'}`}>
                                            <FaFolderOpen size={20} />
                                        </div>
                                        <h6 className="fw-bold text-dark mb-0">Client Proofing</h6>
                                    </div>
                                    <p className="small text-muted mb-0">Private selection gallery. Clients choose their favorite photos for final delivery or albums.</p>
                                    <div className="mt-3 pt-2 border-top border-secondary border-opacity-25">
                                        <Badge bg={newProjectType === 'proofing' ? 'success' : 'secondary'} className="rounded-pill">Requires Subscription</Badge>
                                    </div>
                                </div>
                            </Col>
                        </Row>

                        {/* STEP 2: Name */}
                        <h6 className="fw-bold text-dark mb-3">2. Project Details</h6>
                        <Form.Group className="mb-4">
                            <Form.Control
                                type="text"
                                size="lg"
                                placeholder={newProjectType === 'ai_match' ? "e.g., The Sharma Wedding" : "e.g., Engagement Shoot - Sarah & John"}
                                value={newEventName}
                                onChange={(e) => setNewEventName(e.target.value)}
                                required
                                className="bg-light border-secondary border-opacity-25"
                            />
                        </Form.Group>

                        <Button
                            variant={newProjectType === 'ai_match' ? 'primary' : 'success'}
                            type="submit"
                            size="lg"
                            className="w-100 fw-bold rounded-pill shadow-sm"
                            disabled={isCreating}
                        >
                            {isCreating ? 'Provisioning Workspace...' : `Create ${newProjectType === 'ai_match' ? 'AI Event' : 'Proofing Gallery'}`}
                        </Button>
                    </Form>
                </Modal.Body>
            </Modal>

            <style dangerouslySetInnerHTML={{
                __html: `
                .event-card-hover:hover { transform: translateY(-5px); box-shadow: 0 10px 20px rgba(0,0,0,0.08) !important; }
                .transition-all { transition: all 0.3s ease; }
                .hover-bg-white:hover { background-color: #fff !important; }
                .footer-link { transition: color 0.2s ease; }
                .footer-link:hover { color: #0f172a !important; }
            `}} />
        </Container>
    );
};

export default Dashboard;