import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Button, Badge, Spinner, Modal, Form, Tab, Nav } from 'react-bootstrap';
import { FaShieldAlt, FaUsers, FaBoxOpen, FaTicketAlt, FaPlus, FaEdit, FaGift, FaCopy, FaCrown } from 'react-icons/fa';
import toast from 'react-hot-toast';

const AdminDashboard = () => {
    const [activeTab, setActiveTab] = useState('studios');
    const [loading, setLoading] = useState(true);

    const [studios, setStudios] = useState([]);
    const [packs, setPacks] = useState([]);
    const [coupons, setCoupons] = useState([]);

    const [showGiftModal, setShowGiftModal] = useState(false);
    const [showPackModal, setShowPackModal] = useState(false);
    const [showCouponModal, setShowCouponModal] = useState(false);

    const [selectedStudio, setSelectedStudio] = useState(null);
    const [selectedPack, setSelectedPack] = useState(null);
    const [selectedCoupon, setSelectedCoupon] = useState(null);

    const [giftForm, setGiftForm] = useState({ amount: '', reason: '' });
    // NEW: Added vip_price_in_inr
    const [packForm, setPackForm] = useState({ name: '', credits: '', price_in_inr: '', vip_price_in_inr: '', badge_text: '', is_active: true });
    const [couponForm, setCouponForm] = useState({ code: '', discount_percent: '', max_uses: '', allowed_studio_id: '', allowed_pack_id: '', is_active: true });

    const fetchAdminData = async () => {
        setLoading(true);
        const token = localStorage.getItem('picfolio_token');
        const headers = { 'Authorization': `Bearer ${token}` };

        try {
            const [studiosRes, packsRes, couponsRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/studios`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/packs`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/coupons`, { headers })
            ]);

            if (studiosRes.ok) setStudios(await studiosRes.json());
            if (packsRes.ok) setPacks(await packsRes.json());
            if (couponsRes.ok) setCoupons(await couponsRes.json());
        } catch (error) {
            toast.error("Failed to load admin data.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAdminData();
    }, []);

    // --- NEW: HANDLE TIER UPGRADE ---
    const handleTierChange = async (studioId, newTier) => {
        const toastId = toast.loading('Updating subscription tier...');
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/studios/${studioId}/tier`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('picfolio_token')}` },
                body: JSON.stringify({ tier: newTier })
            });
            if (!res.ok) throw new Error('Failed to update tier');
            
            toast.success(`Upgraded to ${newTier.toUpperCase()}`, { id: toastId });
            fetchAdminData(); // Refresh table to show new status
        } catch (err) {
            toast.error('Update failed', { id: toastId });
        }
    };

    const handleGiftSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Gifting credits...');
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/studios/${selectedStudio.id}/gift`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('picfolio_token')}` },
                body: JSON.stringify(giftForm)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowGiftModal(false);
            fetchAdminData();
        } catch (err) { toast.error(err.message, { id: toastId }); }
    };

    const handlePackSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Saving package...');
        try {
            const payload = { ...packForm, id: selectedPack?.id };
            // Ensure empty vip price gets sent as null
            if (payload.vip_price_in_inr === '') payload.vip_price_in_inr = null; 

            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/packs`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('picfolio_token')}` },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowPackModal(false);
            fetchAdminData();
        } catch (err) { toast.error(err.message, { id: toastId }); }
    };

    const handleCouponSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Saving coupon...');
        try {
            const payload = { ...couponForm, id: selectedCoupon?.id };
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/coupons`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('picfolio_token')}` },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowCouponModal(false);
            fetchAdminData();
        } catch (err) { toast.error(err.message, { id: toastId }); }
    };

    const openPackModal = (pack = null) => {
        setSelectedPack(pack);
        setPackForm(pack || { name: '', credits: '', price_in_inr: '', vip_price_in_inr: '', badge_text: '', is_active: true });
        setShowPackModal(true);
    };

    const openCouponModal = (coupon = null) => {
        setSelectedCoupon(coupon);
        setCouponForm(coupon || { code: '', discount_percent: '', max_uses: '', allowed_studio_id: '', allowed_pack_id: '', is_active: true });
        setShowCouponModal(true);
    };

    const openGiftModal = (studio) => {
        setSelectedStudio(studio);
        setGiftForm({ amount: '', reason: '' });
        setShowGiftModal(true);
    };

    if (loading) return <Container className="vh-100 d-flex align-items-center justify-content-center"><Spinner animation="border" variant="primary" /></Container>;

    return (
        <div className="bg-light min-vh-100 pb-5">
            <div className="bg-dark text-white py-4 mb-4 shadow-sm">
                <Container className="d-flex align-items-center gap-3">
                    <FaShieldAlt size={32} className="text-warning" />
                    <div>
                        <h2 className="fw-bold mb-0">Admin Control Center</h2>
                        <p className="mb-0 text-white-50">Manage users, storefront packages, and promotions</p>
                    </div>
                </Container>
            </div>

            <Container>
                <Tab.Container activeKey={activeTab} onSelect={(k) => setActiveTab(k)}>
                    <Card className="border-0 shadow-sm rounded-4 overflow-hidden">
                        <Card.Header className="bg-white border-bottom-0 pt-3 pb-0 px-4">
                            <Nav variant="pills" className="gap-2 pb-3">
                                <Nav.Item><Nav.Link eventKey="studios" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaUsers /> Registered Studios</Nav.Link></Nav.Item>
                                <Nav.Item><Nav.Link eventKey="packs" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaBoxOpen /> Store Packages</Nav.Link></Nav.Item>
                                <Nav.Item><Nav.Link eventKey="coupons" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaTicketAlt /> Promo Codes</Nav.Link></Nav.Item>
                            </Nav>
                        </Card.Header>

                        <Card.Body className="p-0">
                            <Tab.Content>
                                {/* --- STUDIOS TAB --- */}
                                <Tab.Pane eventKey="studios">
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Studio Name</th>
                                                    <th className="py-3">Contact Details</th>
                                                    <th className="py-3 text-center">Subscription Tier</th> {/* NEW COLUMN */}
                                                    <th className="py-3 text-center">Wallet Balance</th>
                                                    <th className="py-3 text-center">Joined Date</th>
                                                    <th className="px-4 py-3 text-end">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {studios.map(studio => (
                                                    <tr key={studio.id}>
                                                        <td className="px-4">
                                                            <div className="fw-bold text-dark">{studio.studio_name}</div>
                                                            <Button variant="link" size="sm" className="p-0 text-secondary text-decoration-none d-flex align-items-center gap-1 mt-1" style={{ fontSize: '0.75rem' }} onClick={() => { navigator.clipboard.writeText(studio.id); toast.success('Studio UUID copied!'); }}>
                                                                <FaCopy /> {studio.id.substring(0, 8)}... Copy ID
                                                            </Button>
                                                        </td>
                                                        <td>
                                                            <div>{studio.email}</div>
                                                            <small className="text-muted">{studio.whatsapp_number || 'No WhatsApp'}</small>
                                                        </td>
                                                        <td className="text-center">
                                                            {/* --- NEW: TIER SELECTOR DROPDOWN --- */}
                                                            <Form.Select 
                                                                size="sm"
                                                                value={studio.tier || 'starter'} 
                                                                onChange={(e) => handleTierChange(studio.id, e.target.value)}
                                                                className={`fw-bold d-inline-block shadow-sm ${studio.tier === 'vip' ? 'text-warning bg-dark border-dark' : studio.tier === 'pro' ? 'text-primary border-primary bg-primary bg-opacity-10' : 'text-muted'}`}
                                                                style={{ width: '160px', cursor: 'pointer' }}
                                                            >
                                                                <option value="starter">Starter (Free)</option>
                                                                <option value="pro">Studio Pro (100GB)</option>
                                                                <option value="vip">Agency VIP (250GB)</option>
                                                            </Form.Select>
                                                        </td>
                                                        <td className="text-center">
                                                            <Badge bg={studio.event_credits > 0 ? "success" : "secondary"} className="rounded-pill px-3 py-2">
                                                                {studio.event_credits} Credits
                                                            </Badge>
                                                        </td>
                                                        <td className="text-center text-muted">{new Date(studio.created_at).toLocaleDateString()}</td>
                                                        <td className="px-4 text-end">
                                                            <Button variant="outline-primary" size="sm" className="rounded-pill d-inline-flex align-items-center gap-2 fw-semibold" onClick={() => openGiftModal(studio)}>
                                                                <FaGift /> Gift Credits
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </div>
                                </Tab.Pane>

                                {/* --- PACKAGES TAB --- */}
                                <Tab.Pane eventKey="packs">
                                    <div className="d-flex justify-content-end p-3 bg-light border-bottom">
                                        <Button variant="dark" className="rounded-pill d-flex align-items-center gap-2" onClick={() => openPackModal()}>
                                            <FaPlus /> Create Package
                                        </Button>
                                    </div>
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Package Name</th>
                                                    <th className="py-3 text-center">Credits Given</th>
                                                    <th className="py-3 text-center">Normal Price</th>
                                                    <th className="py-3 text-center text-warning fw-bold"><FaCrown /> VIP Price</th> {/* NEW COLUMN */}
                                                    <th className="py-3 text-center">Status</th>
                                                    <th className="px-4 py-3 text-end">Edit</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {packs.map(pack => (
                                                    <tr key={pack.id}>
                                                        <td className="px-4 fw-bold">
                                                            {pack.name} {pack.badge_text && <Badge bg="warning" text="dark" className="ms-2">{pack.badge_text}</Badge>}
                                                        </td>
                                                        <td className="text-center fw-bold text-primary">{pack.credits}</td>
                                                        <td className="text-center fw-semibold">₹{pack.price_in_inr}</td>
                                                        <td className="text-center fw-bold text-warning">
                                                            {pack.vip_price_in_inr ? `₹${pack.vip_price_in_inr}` : <span className="text-muted small">None</span>}
                                                        </td>
                                                        <td className="text-center">
                                                            <Badge bg={pack.is_active ? "success" : "danger"} className="rounded-pill">
                                                                {pack.is_active ? 'Active' : 'Hidden'}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-4 text-end">
                                                            <Button variant="light" size="sm" className="rounded-circle shadow-sm" onClick={() => openPackModal(pack)}>
                                                                <FaEdit className="text-secondary" />
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </div>
                                </Tab.Pane>

                                {/* --- COUPONS TAB (Unchanged) --- */}
                                <Tab.Pane eventKey="coupons">
                                    {/* ... (Keep your existing coupons mapping here, exactly as it was) ... */}
                                    <div className="d-flex justify-content-end p-3 bg-light border-bottom">
                                        <Button variant="dark" className="rounded-pill d-flex align-items-center gap-2" onClick={() => openCouponModal()}>
                                            <FaPlus /> Create Promo Code
                                        </Button>
                                    </div>
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Code</th>
                                                    <th className="py-3 text-center">Discount</th>
                                                    <th className="py-3 text-center">Usage Limit</th>
                                                    <th className="py-3 text-center">Restrictions</th>
                                                    <th className="py-3 text-center">Status</th>
                                                    <th className="px-4 py-3 text-end">Edit</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {coupons.map(coupon => (
                                                    <tr key={coupon.id}>
                                                        <td className="px-4"><h5 className="mb-0"><Badge bg="dark" className="font-monospace tracking-wider">{coupon.code}</Badge></h5></td>
                                                        <td className="text-center fw-bold text-success">{coupon.discount_percent}% OFF</td>
                                                        <td className="text-center text-muted">{coupon.current_uses} / {coupon.max_uses === null ? '∞' : coupon.max_uses}</td>
                                                        <td className="text-center">
                                                            {coupon.allowed_studio_name && <Badge bg="info" className="d-block mb-1">Studio: {coupon.allowed_studio_name}</Badge>}
                                                            {coupon.allowed_pack_name && <Badge bg="secondary" className="d-block">Pack: {coupon.allowed_pack_name}</Badge>}
                                                            {!coupon.allowed_studio_name && !coupon.allowed_pack_name && <span className="text-muted small">None (Public)</span>}
                                                        </td>
                                                        <td className="text-center">
                                                            <Badge bg={coupon.is_active ? "success" : "danger"} className="rounded-pill">{coupon.is_active ? 'Active' : 'Disabled'}</Badge>
                                                        </td>
                                                        <td className="px-4 text-end">
                                                            <Button variant="light" size="sm" className="rounded-circle shadow-sm" onClick={() => openCouponModal(coupon)}>
                                                                <FaEdit className="text-secondary" />
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </div>
                                </Tab.Pane>
                            </Tab.Content>
                        </Card.Body>
                    </Card>
                </Tab.Container>
            </Container>

            {/* --- MODALS --- */}
            <Modal show={showGiftModal} onHide={() => setShowGiftModal(false)} centered>
                <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">Gift Credits</Modal.Title></Modal.Header>
                <Modal.Body>
                    <p className="text-muted mb-4">You are gifting credits to <strong className="text-dark">{selectedStudio?.studio_name}</strong>.</p>
                    <Form onSubmit={handleGiftSubmit}>
                        <Form.Group className="mb-3"><Form.Label className="fw-semibold small">Amount</Form.Label><Form.Control type="number" min="1" required value={giftForm.amount} onChange={(e) => setGiftForm({ ...giftForm, amount: e.target.value })} /></Form.Group>
                        <Form.Group className="mb-4"><Form.Label className="fw-semibold small">Reason</Form.Label><Form.Control type="text" required value={giftForm.reason} onChange={(e) => setGiftForm({ ...giftForm, reason: e.target.value })} /></Form.Group>
                        <Button type="submit" variant="primary" className="w-100 rounded-pill fw-bold py-2">Confirm Gift</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            {/* --- EDITED: PACK MODAL WITH VIP PRICE --- */}
            <Modal show={showPackModal} onHide={() => setShowPackModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">{selectedPack ? 'Edit Package' : 'Create New Package'}</Modal.Title></Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handlePackSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}>
                                <Form.Group><Form.Label className="fw-semibold small">Display Name</Form.Label><Form.Control type="text" required value={packForm.name} onChange={(e) => setPackForm({ ...packForm, name: e.target.value })} /></Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group><Form.Label className="fw-semibold small">Promo Badge (Optional)</Form.Label><Form.Control type="text" value={packForm.badge_text} onChange={(e) => setPackForm({ ...packForm, badge_text: e.target.value })} /></Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Group><Form.Label className="fw-semibold small">Credits Provided</Form.Label><Form.Control type="number" required value={packForm.credits} onChange={(e) => setPackForm({ ...packForm, credits: e.target.value })} /></Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Normal Price (₹ INR)</Form.Label>
                                    <Form.Control type="number" required value={packForm.price_in_inr} onChange={(e) => setPackForm({ ...packForm, price_in_inr: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small text-warning fw-bold"><FaCrown /> Agency VIP Price (₹ INR)</Form.Label>
                                    <Form.Control type="number" placeholder="Leave blank for no discount" value={packForm.vip_price_in_inr || ''} onChange={(e) => setPackForm({ ...packForm, vip_price_in_inr: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={12} className="mt-4">
                                <Form.Check type="switch" id="active-switch-pack" label="Package is Active (Visible in Store)" checked={packForm.is_active} onChange={(e) => setPackForm({ ...packForm, is_active: e.target.checked })} />
                            </Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Package</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            {/* --- COUPON MODAL (Unchanged) --- */}
            <Modal show={showCouponModal} onHide={() => setShowCouponModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">{selectedCoupon ? 'Edit Promo Code' : 'Create Promo Code'}</Modal.Title></Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleCouponSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Code</Form.Label><Form.Control type="text" required value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Discount Percentage (%)</Form.Label><Form.Control type="number" min="1" max="100" required value={couponForm.discount_percent} onChange={(e) => setCouponForm({ ...couponForm, discount_percent: e.target.value })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Max Uses</Form.Label><Form.Control type="number" min="1" value={couponForm.max_uses} onChange={(e) => setCouponForm({ ...couponForm, max_uses: e.target.value })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Lock to Studio ID</Form.Label><Form.Control type="text" value={couponForm.allowed_studio_id} onChange={(e) => setCouponForm({ ...couponForm, allowed_studio_id: e.target.value })} /></Form.Group></Col>
                            <Col md={12}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Lock to Specific Package</Form.Label>
                                    <Form.Select value={couponForm.allowed_pack_id || ''} onChange={(e) => setCouponForm({ ...couponForm, allowed_pack_id: e.target.value })}>
                                        <option value="">No Restriction</option>
                                        {packs.map(pack => <option key={pack.id} value={pack.id}>{pack.name} (₹{pack.price_in_inr})</option>)}
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={12}><Form.Check type="switch" id="active-switch-coupon" label="Coupon is Active" checked={couponForm.is_active} onChange={(e) => setCouponForm({ ...couponForm, is_active: e.target.checked })} /></Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Promo Code</Button>
                    </Form>
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default AdminDashboard;