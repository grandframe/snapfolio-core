import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Spinner, Modal, Form, Badge, Dropdown } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { FaCalendarPlus, FaWallet, FaUsers, FaCameraRetro, FaLink, FaEllipsisV, FaTrash, FaPlus, FaArrowRight, FaCalendarAlt } from 'react-icons/fa';
import toast from 'react-hot-toast';

const Dashboard = ({ studio, setStudio }) => {
    const [events, setEvents] = useState([]);
    const [wallet, setWallet] = useState(0);
    const [totalGuests, setTotalGuests] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newEventName, setNewEventName] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    const navigate = useNavigate();
    const studioData = studio || JSON.parse(localStorage.getItem('snapfolio_studio') || '{}');

    useEffect(() => {
        fetchDashboardData();
    }, []);

    const fetchDashboardData = async () => {
        const token = localStorage.getItem('snapfolio_token');
        try {
            const [eventsRes, walletRes, leadsRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/api/events`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`${import.meta.env.VITE_API_URL}/api/studios/${studioData.id}/wallet`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`${import.meta.env.VITE_API_URL}/api/studios/leads`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                })
            ]);

            if (eventsRes.ok) setEvents(await eventsRes.json());

            if (walletRes.ok) {
                const walletData = await walletRes.json();
                setWallet(walletData.credits);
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

    const handleCreateEvent = async (e) => {
        e.preventDefault();
        if (wallet < 1) return toast.error("You need at least 1 Event Credit to create an event.");

        setIsCreating(true);
        const toastId = toast.loading('Provisioning new event...');

        try {
            const token = localStorage.getItem('snapfolio_token');
            const todayDate = new Date().toISOString().split('T')[0];

            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    name: newEventName,
                    date: todayDate
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success("Event created successfully!", { id: toastId });

            const updatedStudio = { ...studioData, event_credits: studioData.event_credits - 1 };
            localStorage.setItem('snapfolio_studio', JSON.stringify(updatedStudio));
            setStudio(updatedStudio);
            setWallet(updatedStudio.event_credits); 

            setShowCreateModal(false);
            setNewEventName(''); 

            fetchDashboardData();
            navigate(`/event/${data.eventId}`); 
        } catch (error) {
            toast.error(error.message, { id: toastId });
            setIsCreating(false);
        }
    };

    const copyToClipboard = (eventId) => {
        const link = `${window.location.origin}/collection/${eventId}`;
        navigator.clipboard.writeText(link);
        toast.success('Client Collection link copied!');
    };

    const handleDeleteEvent = async (eventId, eventName) => {
        if (!window.confirm(`Are you sure you want to delete "${eventName}"?\n\nThis will remove all photos, but your guest leads will be saved in your CRM.`)) return;

        const toastId = toast.loading('Deleting event...');
        const token = localStorage.getItem('snapfolio_token');

        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${eventId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success("Event deleted successfully!", { id: toastId });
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

    return (
        <Container className="py-5 d-flex flex-column min-vh-100">
            <div className="flex-grow-1">
                {/* --- HERO SECTION --- */}
                <Row className="mb-5 align-items-center">
                    <Col lg={8}>
                        <h1 className="fw-bold text-dark mb-1">Welcome back, {studioData.studio_name}</h1>
                        <p className="text-muted fs-5">Here is what is happening with your galleries today.</p>
                    </Col>
                    <Col lg={4} className="text-lg-end mt-3 mt-lg-0">
                        <Button
                            variant="dark"
                            size="lg"
                            className="rounded-pill px-4 fw-bold shadow-sm d-flex align-items-center justify-content-center gap-2 ms-auto"
                            onClick={() => setShowCreateModal(true)}
                        >
                            <FaPlus /> Create New Event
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
                                        <p className="text-white-50 text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>Available Credits</p>
                                        <h2 className="display-5 fw-bold mb-0">{wallet}</h2>
                                    </div>
                                    <div className="p-3 bg-white bg-opacity-10 rounded-circle">
                                        <FaWallet size={24} className="text-warning" />
                                    </div>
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
                                        <p className="text-muted text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>Total Events</p>
                                        <h2 className="display-5 fw-bold text-dark mb-0">{events.length}</h2>
                                    </div>
                                    <div className="p-3 bg-primary bg-opacity-10 rounded-circle">
                                        <FaCalendarAlt size={24} className="text-primary" />
                                    </div>
                                </div>
                            </Card.Body>
                        </Card>
                    </Col>
                    <Col md={4}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 bg-white">
                            <Card.Body className="p-4 d-flex flex-column justify-content-between">
                                <div className="d-flex justify-content-between align-items-start mb-3">
                                    <div>
                                        <p className="text-muted text-uppercase fw-bold tracking-wider mb-1" style={{ fontSize: '0.8rem' }}>Total Guests Synced</p>
                                        <h2 className="display-5 fw-bold text-dark mb-0">{totalGuests}</h2>
                                    </div>
                                    <div className="p-3 bg-success bg-opacity-10 rounded-circle">
                                        <FaUsers size={24} className="text-success" />
                                    </div>
                                </div>
                                <Link to="/leads" className="text-success text-decoration-none fw-semibold small d-flex align-items-center gap-1 mt-2">
                                    View CRM <FaArrowRight />
                                </Link>
                            </Card.Body>
                        </Card>
                    </Col>
                </Row>

                {/* --- EVENTS GRID --- */}
                <div className="d-flex justify-content-between align-items-end mb-4">
                    <h3 className="fw-bold m-0">Your Galleries</h3>
                </div>

                {events.length === 0 ? (
                    <Card className="border-0 shadow-sm rounded-4 text-center py-5 bg-white mb-5">
                        <Card.Body className="py-5">
                            <div className="mb-4">
                                <div className="d-inline-flex p-4 bg-light rounded-circle text-muted">
                                    <FaCameraRetro size={48} />
                                </div>
                            </div>
                            <h4 className="fw-bold text-dark mb-2">No events created yet</h4>
                            <p className="text-muted mb-4 mx-auto" style={{ maxWidth: '500px' }}>
                                Ready to deliver your first AI-powered gallery? Create an event, upload your photos, and let the facial recognition engine do the heavy lifting.
                            </p>
                            <Button variant="primary" size="lg" className="rounded-pill px-5 fw-bold shadow-sm" onClick={() => setShowCreateModal(true)}>
                                Create Your First Event
                            </Button>
                        </Card.Body>
                    </Card>
                ) : (
                    <Row xs={1} md={2} lg={3} className="g-4 mb-5">
                        {events.map(event => (
                            <Col key={event.id}>
                                <Card className="border-0 shadow-sm rounded-4 h-100 event-card-hover transition-all">
                                    <Card.Body className="p-4">
                                        <div className="d-flex justify-content-between align-items-start mb-3">
                                            <Badge bg={event.is_active ? 'success' : 'secondary'} className="rounded-pill px-3 py-2 fw-semibold">
                                                {event.is_active ? 'Active' : 'Archived'}
                                            </Badge>
                                            <Dropdown align="end">
                                                <Dropdown.Toggle 
                                                    variant="light" 
                                                    className="btn-sm rounded-circle shadow-sm border-0 d-flex align-items-center justify-content-center" 
                                                    style={{ width: '35px', height: '35px', padding: 0 }}
                                                >
                                                    <FaEllipsisV className="text-muted" />
                                                </Dropdown.Toggle>

                                                <Dropdown.Menu className="shadow-sm border-0 rounded-3 mt-1">
                                                    <Dropdown.Item 
                                                        onClick={(e) => { e.stopPropagation(); copyToClipboard(event.id); }} 
                                                        className="d-flex align-items-center gap-2 py-2"
                                                    >
                                                        <FaLink className="text-secondary" /> Copy Client Link
                                                    </Dropdown.Item>
                                                    <Dropdown.Divider className="my-1" />
                                                    <Dropdown.Item 
                                                        onClick={(e) => { e.stopPropagation(); handleDeleteEvent(event.id, event.name); }} 
                                                        className="d-flex align-items-center gap-2 text-danger py-2"
                                                    >
                                                        <FaTrash /> Delete Event
                                                    </Dropdown.Item>
                                                </Dropdown.Menu>
                                            </Dropdown>
                                        </div>
                                        <h5 className="fw-bold text-dark mb-1 text-truncate" title={event.name}>{event.name}</h5>
                                        <p className="text-muted small mb-4">Created {new Date(event.created_at).toLocaleDateString()}</p>

                                        <div className="d-flex gap-2">
                                            <Button
                                                as={Link}
                                                to={`/event/${event.id}`}
                                                variant="dark"
                                                className="w-100 fw-bold rounded-pill"
                                            >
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
                <div className="mb-3 mb-md-0 fw-semibold">
                    &copy; {new Date().getFullYear()} Snapfolio. All rights reserved.
                </div>
                <div className="d-flex gap-4 fw-semibold">
                    <span className="footer-link" style={{ cursor: 'pointer' }}>Help & Support</span>
                    <span className="footer-link" style={{ cursor: 'pointer' }}>Request a Feature</span>
                    <span className="footer-link" style={{ cursor: 'pointer' }}>Report a Bug</span>
                </div>
            </div>

            {/* --- CREATE EVENT MODAL --- */}
            <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} centered>
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">Create New Event</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="text-muted small mb-4">This will deduct <strong>1 Event Credit</strong> from your wallet.</p>
                    <Form onSubmit={handleCreateEvent}>
                        <Form.Group className="mb-4">
                            <Form.Label className="fw-semibold">Event Name</Form.Label>
                            <Form.Control
                                type="text"
                                size="lg"
                                placeholder="e.g., The Sharma Wedding"
                                value={newEventName}
                                onChange={(e) => setNewEventName(e.target.value)}
                                required
                                className="bg-light border-0"
                            />
                        </Form.Group>
                        <Button
                            variant="dark"
                            type="submit"
                            size="lg"
                            className="w-100 fw-bold rounded-pill"
                            disabled={isCreating}
                        >
                            {isCreating ? 'Provisioning...' : 'Create & Open Workspace'}
                        </Button>
                    </Form>
                </Modal.Body>
            </Modal>

            <style dangerouslySetInnerHTML={{
                __html: `
                .event-card-hover:hover {
                    transform: translateY(-5px);
                    box-shadow: 0 10px 20px rgba(0,0,0,0.08) !important;
                }
                .transition-all {
                    transition: all 0.3s ease;
                }
                .footer-link {
                    transition: color 0.2s ease;
                }
                .footer-link:hover {
                    color: #0f172a !important;
                }
            `}} />
        </Container>
    );
};

export default Dashboard;