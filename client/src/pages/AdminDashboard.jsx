import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Button, Badge, Spinner, Modal, Form, Tab, Nav } from 'react-bootstrap';
import { FaShieldAlt, FaUsers, FaBoxOpen, FaTicketAlt, FaPlus, FaEdit, FaGift, FaCopy } from 'react-icons/fa';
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
    const [packForm, setPackForm] = useState({ name: '', credits: '', price_in_inr: '', badge_text: '', is_active: true });
    // NEW: Added allowed_pack_id to form state
    const [couponForm, setCouponForm] = useState({ code: '', discount_percent: '', max_uses: '', allowed_studio_id: '', allowed_pack_id: '', is_active: true });

    const fetchAdminData = async () => {
        setLoading(true);
        const token = localStorage.getItem('snapfolio_token');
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

    const handleGiftSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Gifting credits...');
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/studios/${selectedStudio.id}/gift`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('snapfolio_token')}` },
                body: JSON.stringify(giftForm)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowGiftModal(false);
            fetchAdminData();
        } catch (err) {
            toast.error(err.message, { id: toastId });
        }
    };

    const handlePackSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Saving package...');
        try {
            const payload = { ...packForm, id: selectedPack?.id };
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/packs`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('snapfolio_token')}` },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowPackModal(false);
            fetchAdminData();
        } catch (err) {
            toast.error(err.message, { id: toastId });
        }
    };

    const handleCouponSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Saving coupon...');
        try {
            const payload = { ...couponForm, id: selectedCoupon?.id };
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/coupons`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('snapfolio_token')}` },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowCouponModal(false);
            fetchAdminData();
        } catch (err) {
            toast.error(err.message, { id: toastId });
        }
    };

    const openPackModal = (pack = null) => {
        setSelectedPack(pack);
        setPackForm(pack || { name: '', credits: '', price_in_inr: '', badge_text: '', is_active: true });
        setShowPackModal(true);
    };

    const openCouponModal = (coupon = null) => {
        setSelectedCoupon(coupon);
        // NEW: Load allowed_pack_id into form
        setCouponForm(coupon || { code: '', discount_percent: '', max_uses: '', allowed_studio_id: '', allowed_pack_id: '', is_active: true });
        setShowCouponModal(true);
    };

    const openGiftModal = (studio) => {
        setSelectedStudio(studio);
        setGiftForm({ amount: '', reason: '' });
        setShowGiftModal(true);
    };

    if (loading) {
        return (
            <Container className="vh-100 d-flex align-items-center justify-content-center">
                <Spinner animation="border" variant="primary" />
            </Container>
        );
    }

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
                                <Nav.Item>
                                    <Nav.Link eventKey="studios" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer">
                                        <FaUsers /> Registered Studios
                                    </Nav.Link>
                                </Nav.Item>
                                <Nav.Item>
                                    <Nav.Link eventKey="packs" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer">
                                        <FaBoxOpen /> Store Packages
                                    </Nav.Link>
                                </Nav.Item>
                                <Nav.Item>
                                    <Nav.Link eventKey="coupons" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer">
                                        <FaTicketAlt /> Promo Codes
                                    </Nav.Link>
                                </Nav.Item>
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
                                                    <th className="py-3">Studio ID (UUID)</th> {/* NEW COLUMN */}
                                                    <th className="py-3">Contact Details</th>
                                                    <th className="py-3 text-center">Wallet Balance</th>
                                                    <th className="py-3 text-center">Joined Date</th>
                                                    <th className="px-4 py-3 text-end">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {studios.map(studio => (
                                                    <tr key={studio.id}>
                                                        <td className="px-4 fw-bold text-dark">{studio.studio_name}</td>

                                                       {/* NEW: Clean "Copy UUID" Button */}
                                                        <td>
                                                            <Button 
                                                                variant="light" 
                                                                size="sm" 
                                                                className="rounded-pill d-inline-flex align-items-center gap-2 text-secondary border shadow-sm"
                                                                style={{ fontSize: '0.8rem', fontWeight: '500' }}
                                                                onClick={() => {
                                                                    navigator.clipboard.writeText(studio.id);
                                                                    toast.success('Studio UUID copied to clipboard!');
                                                                }}
                                                            >
                                                                <FaCopy /> Copy UUID
                                                            </Button>
                                                        </td>

                                                        <td>
                                                            <div>{studio.email}</div>
                                                            <small className="text-muted">{studio.whatsapp_number || 'No WhatsApp'}</small>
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
                                                    <th className="py-3 text-center">Price (INR)</th>
                                                    <th className="py-3 text-center">Status</th>
                                                    <th className="px-4 py-3 text-end">Actions</th>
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

                                {/* --- COUPONS TAB --- */}
                                <Tab.Pane eventKey="coupons">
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
                                                        <td className="text-center text-muted">
                                                            {coupon.current_uses} / {coupon.max_uses === null ? '∞' : coupon.max_uses}
                                                        </td>
                                                        <td className="text-center">
                                                            {/* NEW: Displays Package & Studio restrictions clearly */}
                                                            {coupon.allowed_studio_name && <Badge bg="info" className="d-block mb-1">Studio: {coupon.allowed_studio_name}</Badge>}
                                                            {coupon.allowed_pack_name && <Badge bg="secondary" className="d-block">Pack: {coupon.allowed_pack_name}</Badge>}
                                                            {!coupon.allowed_studio_name && !coupon.allowed_pack_name && <span className="text-muted small">None (Public)</span>}
                                                        </td>
                                                        <td className="text-center">
                                                            <Badge bg={coupon.is_active ? "success" : "danger"} className="rounded-pill">
                                                                {coupon.is_active ? 'Active' : 'Disabled'}
                                                            </Badge>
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
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">Gift Credits</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="text-muted mb-4">You are gifting credits to <strong className="text-dark">{selectedStudio?.studio_name}</strong>.</p>
                    <Form onSubmit={handleGiftSubmit}>
                        <Form.Group className="mb-3">
                            <Form.Label className="fw-semibold small">Amount to Gift</Form.Label>
                            <Form.Control type="number" min="1" required value={giftForm.amount} onChange={(e) => setGiftForm({ ...giftForm, amount: e.target.value })} placeholder="e.g. 10" />
                        </Form.Group>
                        <Form.Group className="mb-4">
                            <Form.Label className="fw-semibold small">Reason (For Audit Logs)</Form.Label>
                            <Form.Control type="text" required value={giftForm.reason} onChange={(e) => setGiftForm({ ...giftForm, reason: e.target.value })} placeholder="e.g. Customer Support Apology" />
                        </Form.Group>
                        <Button type="submit" variant="primary" className="w-100 rounded-pill fw-bold py-2">Confirm Gift</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            <Modal show={showPackModal} onHide={() => setShowPackModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">{selectedPack ? 'Edit Package' : 'Create New Package'}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handlePackSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Display Name</Form.Label>
                                    <Form.Control type="text" required value={packForm.name} onChange={(e) => setPackForm({ ...packForm, name: e.target.value })} placeholder="e.g. Starter Pack" />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Promo Badge (Optional)</Form.Label>
                                    <Form.Control type="text" value={packForm.badge_text} onChange={(e) => setPackForm({ ...packForm, badge_text: e.target.value })} placeholder="e.g. Best Value" />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Credits Provided</Form.Label>
                                    <Form.Control type="number" required value={packForm.credits} onChange={(e) => setPackForm({ ...packForm, credits: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Price (₹ INR)</Form.Label>
                                    <Form.Control type="number" required value={packForm.price_in_inr} onChange={(e) => setPackForm({ ...packForm, price_in_inr: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Check type="switch" id="active-switch-pack" label="Package is Active (Visible in Store)" checked={packForm.is_active} onChange={(e) => setPackForm({ ...packForm, is_active: e.target.checked })} />
                            </Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Package</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            <Modal show={showCouponModal} onHide={() => setShowCouponModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">{selectedCoupon ? 'Edit Promo Code' : 'Create Promo Code'}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleCouponSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Code (e.g. SUMMER50)</Form.Label>
                                    <Form.Control type="text" required value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Discount Percentage (%)</Form.Label>
                                    <Form.Control type="number" min="1" max="100" required value={couponForm.discount_percent} onChange={(e) => setCouponForm({ ...couponForm, discount_percent: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Max Uses (Leave blank for unlimited)</Form.Label>
                                    <Form.Control type="number" min="1" value={couponForm.max_uses} onChange={(e) => setCouponForm({ ...couponForm, max_uses: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Lock to Studio ID (Optional)</Form.Label>
                                    <Form.Control type="text" value={couponForm.allowed_studio_id} onChange={(e) => setCouponForm({ ...couponForm, allowed_studio_id: e.target.value })} placeholder="Paste exact Studio UUID" />
                                </Form.Group>
                            </Col>
                            {/* NEW: Dropdown selector for locking to a specific package */}
                            <Col md={12}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Lock to Specific Package (Optional)</Form.Label>
                                    <Form.Select
                                        value={couponForm.allowed_pack_id || ''}
                                        onChange={(e) => setCouponForm({ ...couponForm, allowed_pack_id: e.target.value })}
                                    >
                                        <option value="">No Restriction (Applies to all packages)</option>
                                        {packs.map(pack => (
                                            <option key={pack.id} value={pack.id}>{pack.name} (₹{pack.price_in_inr})</option>
                                        ))}
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Check type="switch" id="active-switch-coupon" label="Coupon is Active" checked={couponForm.is_active} onChange={(e) => setCouponForm({ ...couponForm, is_active: e.target.checked })} />
                            </Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Promo Code</Button>
                    </Form>
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default AdminDashboard;