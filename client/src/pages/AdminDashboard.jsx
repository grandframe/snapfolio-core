import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Button, Badge, Spinner, Modal, Form, Tab, Nav } from 'react-bootstrap';
import { FaShieldAlt, FaUsers, FaBoxOpen, FaTicketAlt, FaPlus, FaEdit, FaGift, FaCopy, FaCrown, FaRegCalendarAlt, FaChartLine, FaMoneyBillWave } from 'react-icons/fa';
import toast from 'react-hot-toast';

const AdminDashboard = () => {
    // --- NEW: Default to the 'overview' tab ---
    const [activeTab, setActiveTab] = useState('overview');
    const [loading, setLoading] = useState(true);

    const [studios, setStudios] = useState([]);
    const [packs, setPacks] = useState([]);
    const [plans, setPlans] = useState([]); 
    const [coupons, setCoupons] = useState([]);
    
    // --- NEW: Financial State ---
    const [finances, setFinances] = useState({
        totalRevenue: 0,
        estimatedMRR: 0,
        tierBreakdown: { starter: 0, pro: 0, vip: 0 },
        recentTransactions: []
    });

    const [showGiftModal, setShowGiftModal] = useState(false);
    const [showPackModal, setShowPackModal] = useState(false);
    const [showPlanModal, setShowPlanModal] = useState(false); 
    const [showCouponModal, setShowCouponModal] = useState(false);

    const [selectedStudio, setSelectedStudio] = useState(null);
    const [selectedPack, setSelectedPack] = useState(null);
    const [selectedPlan, setSelectedPlan] = useState(null); 
    const [selectedCoupon, setSelectedCoupon] = useState(null);

    const [giftForm, setGiftForm] = useState({ amount: '', reason: '' });
    const [packForm, setPackForm] = useState({ name: '', credits: '', price_in_inr: '', vip_price_in_inr: '', badge_text: '', is_active: true });
    const [planForm, setPlanForm] = useState({ name: '', tier: 'pro', duration_months: 1, price_in_inr: '', badge_text: '', is_active: true });
    const [couponForm, setCouponForm] = useState({ code: '', discount_percent: '', max_uses: '', allowed_studio_id: '', allowed_pack_id: '', is_active: true });

    const fetchAdminData = async () => {
        setLoading(true);
        const token = localStorage.getItem('picfolio_token');
        const headers = { 'Authorization': `Bearer ${token}` };

        try {
            // --- NEW: Added the finances fetch request ---
            const [studiosRes, packsRes, plansRes, couponsRes, financesRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/studios`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/packs`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/subscriptions`, { headers }), 
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/coupons`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/admin/finances`, { headers }) 
            ]);

            if (studiosRes.ok) setStudios(await studiosRes.json());
            if (packsRes.ok) setPacks(await packsRes.json());
            if (plansRes.ok) setPlans(await plansRes.json());
            if (couponsRes.ok) setCoupons(await couponsRes.json());
            if (financesRes.ok) setFinances(await financesRes.json());

        } catch (error) {
            toast.error("Failed to load admin data.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAdminData();
    }, []);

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
            fetchAdminData(); 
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

    const handlePlanSubmit = async (e) => {
        e.preventDefault();
        const toastId = toast.loading('Saving plan...');
        try {
            const payload = { ...planForm, id: selectedPlan?.id };
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/admin/subscriptions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('picfolio_token')}` },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: toastId });
            setShowPlanModal(false);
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

    const openPlanModal = (plan = null) => {
        setSelectedPlan(plan);
        setPlanForm(plan || { name: '', tier: 'pro', duration_months: 1, price_in_inr: '', badge_text: '', is_active: true });
        setShowPlanModal(true);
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

    // Helpers to safely display user counts
    const totalUsers = (finances.tierBreakdown?.starter || 0) + (finances.tierBreakdown?.pro || 0) + (finances.tierBreakdown?.vip || 0);

    return (
        <div className="bg-light min-vh-100 pb-5">
            <div className="bg-dark text-white py-4 mb-4 shadow-sm" style={{ background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)' }}>
                <Container className="d-flex align-items-center gap-3">
                    <div className="p-3 bg-white bg-opacity-10 rounded-circle text-warning">
                        <FaShieldAlt size={32} />
                    </div>
                    <div>
                        <h2 className="fw-bold mb-0">Admin Command Center</h2>
                        <p className="mb-0 text-white-50">Manage SaaS metrics, users, and storefront packages</p>
                    </div>
                </Container>
            </div>

            <Container>
                <Tab.Container activeKey={activeTab} onSelect={(k) => setActiveTab(k)}>
                    <Card className="border-0 shadow-sm rounded-4 overflow-hidden">
                        <Card.Header className="bg-white border-bottom-0 pt-3 pb-0 px-4">
                            <Nav variant="pills" className="gap-2 pb-3 flex-nowrap overflow-auto" style={{ whiteSpace: 'nowrap' }}>
                                <Nav.Item><Nav.Link eventKey="overview" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaChartLine /> Financial Overview</Nav.Link></Nav.Item>
                                <Nav.Item><Nav.Link eventKey="studios" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaUsers /> Registered Studios</Nav.Link></Nav.Item>
                                <Nav.Item><Nav.Link eventKey="plans" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaRegCalendarAlt /> SaaS Plans</Nav.Link></Nav.Item> 
                                <Nav.Item><Nav.Link eventKey="packs" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaBoxOpen /> Store Packages</Nav.Link></Nav.Item>
                                <Nav.Item><Nav.Link eventKey="coupons" className="rounded-pill d-flex align-items-center gap-2 fw-semibold px-4 cursor-pointer"><FaTicketAlt /> Promo Codes</Nav.Link></Nav.Item>
                            </Nav>
                        </Card.Header>

                        <Card.Body className="p-0">
                            <Tab.Content>
                                {/* --- NEW: FINANCIAL OVERVIEW TAB --- */}
                                <Tab.Pane eventKey="overview" className="p-4 bg-light">
                                    <Row className="g-4 mb-4">
                                        {/* Total Revenue Card */}
                                        <Col md={4}>
                                            <Card className="border-0 shadow-sm rounded-4 h-100 bg-white hover-shadow transition-all">
                                                <Card.Body className="p-4">
                                                    <div className="d-flex align-items-center justify-content-between mb-4">
                                                        <h6 className="fw-bold mb-0 text-muted text-uppercase tracking-wider">Total Revenue</h6>
                                                        <div className="p-2 bg-success bg-opacity-10 rounded-circle text-success"><FaMoneyBillWave size={20} /></div>
                                                    </div>
                                                    <h2 className="display-6 fw-bold text-dark mb-0">₹{finances.totalRevenue.toLocaleString('en-IN')}</h2>
                                                    <p className="small text-muted mt-2 mb-0">All-time lifetime earnings</p>
                                                </Card.Body>
                                            </Card>
                                        </Col>

                                        {/* MRR Card */}
                                        <Col md={4}>
                                            <Card className="border-0 shadow-sm rounded-4 h-100 bg-dark text-white hover-shadow transition-all">
                                                <Card.Body className="p-4">
                                                    <div className="d-flex align-items-center justify-content-between mb-4">
                                                        <h6 className="fw-bold mb-0 text-white-50 text-uppercase tracking-wider">Estimated MRR</h6>
                                                        <div className="p-2 bg-white bg-opacity-10 rounded-circle text-info"><FaChartLine size={20} /></div>
                                                    </div>
                                                    <h2 className="display-6 fw-bold text-white mb-0">₹{finances.estimatedMRR.toLocaleString('en-IN')}</h2>
                                                    <p className="small text-white-50 mt-2 mb-0">Subscription revenue in last 30 days</p>
                                                </Card.Body>
                                            </Card>
                                        </Col>

                                        {/* Users Breakdown Card */}
                                        <Col md={4}>
                                            <Card className="border-0 shadow-sm rounded-4 h-100 bg-white hover-shadow transition-all">
                                                <Card.Body className="p-4">
                                                    <div className="d-flex align-items-center justify-content-between mb-4">
                                                        <h6 className="fw-bold mb-0 text-muted text-uppercase tracking-wider">Active Studios</h6>
                                                        <div className="p-2 bg-primary bg-opacity-10 rounded-circle text-primary"><FaUsers size={20} /></div>
                                                    </div>
                                                    
                                                    <div className="d-flex justify-content-between align-items-center mb-2">
                                                        <h2 className="display-6 fw-bold text-dark mb-0">{totalUsers}</h2>
                                                        <div className="text-end">
                                                            <Badge bg="warning" text="dark" className="d-block mb-1 px-3 py-1 shadow-sm"><FaCrown/> {finances.tierBreakdown?.vip || 0} VIP</Badge>
                                                            <Badge bg="primary" className="d-block px-3 py-1 shadow-sm">{finances.tierBreakdown?.pro || 0} Pro</Badge>
                                                        </div>
                                                    </div>
                                                    <p className="small text-muted mt-2 mb-0">{finances.tierBreakdown?.starter || 0} Starter Accounts (Free)</p>
                                                </Card.Body>
                                            </Card>
                                        </Col>
                                    </Row>

                                    <h5 className="fw-bold text-dark mt-5 mb-3 px-1">Recent Revenue Ledger</h5>
                                    <Card className="border-0 shadow-sm rounded-4 overflow-hidden">
                                        <Table hover className="align-middle mb-0 bg-white">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Date</th>
                                                    <th className="py-3">Studio Name</th>
                                                    <th className="py-3">Description</th>
                                                    <th className="py-3 text-center">Type</th>
                                                    <th className="px-4 py-3 text-end">Amount (INR)</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {finances.recentTransactions && finances.recentTransactions.length > 0 ? (
                                                    finances.recentTransactions.map((tx, idx) => (
                                                        <tr key={idx}>
                                                            <td className="px-4 text-muted small">{new Date(tx.created_at).toLocaleString()}</td>
                                                            <td className="fw-bold text-dark">{tx.studio_name}</td>
                                                            <td className="text-muted" style={{ maxWidth: '300px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                                {tx.description}
                                                            </td>
                                                            <td className="text-center">
                                                                <Badge bg={tx.transaction_type === 'SUBSCRIPTION' ? 'primary' : 'success'} className="rounded-pill px-3">
                                                                    {tx.transaction_type}
                                                                </Badge>
                                                            </td>
                                                            <td className="px-4 text-end fw-bold text-success fs-6">+ ₹{tx.amount_inr.toLocaleString('en-IN')}</td>
                                                        </tr>
                                                    ))
                                                ) : (
                                                    <tr><td colSpan="5" className="text-center py-5 text-muted">No revenue data yet. The money will show here soon!</td></tr>
                                                )}
                                            </tbody>
                                        </Table>
                                    </Card>
                                </Tab.Pane>

                                {/* --- STUDIOS TAB --- */}
                                <Tab.Pane eventKey="studios">
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Studio Name</th>
                                                    <th className="py-3">Contact Details</th>
                                                    <th className="py-3 text-center">Subscription Tier</th>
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

                                {/* --- SAAS PLANS TAB --- */}
                                <Tab.Pane eventKey="plans">
                                    <div className="d-flex justify-content-end p-3 bg-light border-bottom">
                                        <Button variant="dark" className="rounded-pill d-flex align-items-center gap-2" onClick={() => openPlanModal()}>
                                            <FaPlus /> Create Plan
                                        </Button>
                                    </div>
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0">
                                            <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                                <tr>
                                                    <th className="px-4 py-3">Plan Name</th>
                                                    <th className="py-3 text-center">Tier Unlock</th>
                                                    <th className="py-3 text-center">Duration</th>
                                                    <th className="py-3 text-center">Price (INR)</th>
                                                    <th className="py-3 text-center">Status</th>
                                                    <th className="px-4 py-3 text-end">Edit</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {plans.map(plan => (
                                                    <tr key={plan.id}>
                                                        <td className="px-4 fw-bold">
                                                            {plan.name} {plan.badge_text && <Badge bg="success" className="ms-2">{plan.badge_text}</Badge>}
                                                        </td>
                                                        <td className="text-center">
                                                            <Badge bg={plan.tier === 'vip' ? 'warning' : 'primary'} text={plan.tier === 'vip' ? 'dark' : 'light'} className="rounded-pill px-3">
                                                                {plan.tier.toUpperCase()}
                                                            </Badge>
                                                        </td>
                                                        <td className="text-center fw-semibold text-muted">{plan.duration_months} Month(s)</td>
                                                        <td className="text-center fw-bold">₹{plan.price_in_inr}</td>
                                                        <td className="text-center">
                                                            <Badge bg={plan.is_active ? "success" : "danger"} className="rounded-pill">
                                                                {plan.is_active ? 'Active' : 'Hidden'}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-4 text-end">
                                                            <Button variant="light" size="sm" className="rounded-circle shadow-sm" onClick={() => openPlanModal(plan)}>
                                                                <FaEdit className="text-secondary" />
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
                                                    <th className="py-3 text-center text-warning fw-bold"><FaCrown /> VIP Price</th>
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
                                                        <td className="text-center text-muted">{coupon.current_uses} / {coupon.max_uses === null ? '∞' : coupon.max_uses}</td>
                                                        <td className="text-center">
                                                            {coupon.allowed_studio_name && <Badge bg="info" className="d-block mb-1 shadow-sm">Studio: {coupon.allowed_studio_name}</Badge>}
                                                            {coupon.allowed_pack_name && <Badge bg="secondary" className="d-block shadow-sm">Pack: {coupon.allowed_pack_name}</Badge>}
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

            {/* --- SUBSCRIPTION PLAN MODAL --- */}
            <Modal show={showPlanModal} onHide={() => setShowPlanModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">{selectedPlan ? 'Edit SaaS Plan' : 'Create SaaS Plan'}</Modal.Title></Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handlePlanSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}>
                                <Form.Group><Form.Label className="fw-semibold small">Plan Display Name</Form.Label><Form.Control type="text" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="e.g. Studio Pro - Yearly" /></Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group><Form.Label className="fw-semibold small">Promo Badge (Optional)</Form.Label><Form.Control type="text" value={planForm.badge_text} onChange={(e) => setPlanForm({ ...planForm, badge_text: e.target.value })} placeholder="e.g. Save 16%" /></Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">Unlocks SaaS Tier</Form.Label>
                                    <Form.Select value={planForm.tier} onChange={(e) => setPlanForm({ ...planForm, tier: e.target.value })}>
                                        <option value="pro">Studio Pro</option>
                                        <option value="vip">Agency VIP</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group><Form.Label className="fw-semibold small">Duration (Months)</Form.Label><Form.Control type="number" required min="1" max="120" value={planForm.duration_months} onChange={(e) => setPlanForm({ ...planForm, duration_months: e.target.value })} /></Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Group><Form.Label className="fw-semibold small">Price (₹ INR)</Form.Label><Form.Control type="number" required value={planForm.price_in_inr} onChange={(e) => setPlanForm({ ...planForm, price_in_inr: e.target.value })} /></Form.Group>
                            </Col>
                            <Col md={12} className="mt-4">
                                <Form.Check type="switch" id="active-switch-plan" label="Plan is Active (Visible on Wallet Page)" checked={planForm.is_active} onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })} />
                            </Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save SaaS Plan</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            {/* --- PACK MODAL --- */}
            <Modal show={showPackModal} onHide={() => setShowPackModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0"><Modal.Title className="fw-bold">{selectedPack ? 'Edit Package' : 'Create New Package'}</Modal.Title></Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handlePackSubmit}>
                        <Row className="g-3 mb-4">
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Display Name</Form.Label><Form.Control type="text" required value={packForm.name} onChange={(e) => setPackForm({ ...packForm, name: e.target.value })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Promo Badge (Optional)</Form.Label><Form.Control type="text" value={packForm.badge_text} onChange={(e) => setPackForm({ ...packForm, badge_text: e.target.value })} /></Form.Group></Col>
                            <Col md={12}><Form.Group><Form.Label className="fw-semibold small">Credits Provided</Form.Label><Form.Control type="number" required value={packForm.credits} onChange={(e) => setPackForm({ ...packForm, credits: e.target.value })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small">Normal Price (₹ INR)</Form.Label><Form.Control type="number" required value={packForm.price_in_inr} onChange={(e) => setPackForm({ ...packForm, price_in_inr: e.target.value })} /></Form.Group></Col>
                            <Col md={6}><Form.Group><Form.Label className="fw-semibold small text-warning fw-bold"><FaCrown /> Agency VIP Price (₹ INR)</Form.Label><Form.Control type="number" placeholder="Leave blank for no discount" value={packForm.vip_price_in_inr || ''} onChange={(e) => setPackForm({ ...packForm, vip_price_in_inr: e.target.value })} /></Form.Group></Col>
                            <Col md={12} className="mt-4"><Form.Check type="switch" id="active-switch-pack" label="Package is Active (Visible in Store)" checked={packForm.is_active} onChange={(e) => setPackForm({ ...packForm, is_active: e.target.checked })} /></Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Package</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            {/* --- COUPON MODAL --- */}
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
                            <Col md={12} className="mt-4"><Form.Check type="switch" id="active-switch-coupon" label="Coupon is Active" checked={couponForm.is_active} onChange={(e) => setCouponForm({ ...couponForm, is_active: e.target.checked })} /></Col>
                        </Row>
                        <Button type="submit" variant="dark" className="w-100 rounded-pill fw-bold py-2">Save Promo Code</Button>
                    </Form>
                </Modal.Body>
            </Modal>

            <style dangerouslySetInnerHTML={{__html: `
                .hover-shadow { transition: all 0.3s ease; }
                .hover-shadow:hover { transform: translateY(-5px); box-shadow: 0 10px 20px rgba(0,0,0,0.08) !important; }
                .tracking-wider { letter-spacing: 0.1em; }
            `}} />
        </div>
    );
};

export default AdminDashboard;