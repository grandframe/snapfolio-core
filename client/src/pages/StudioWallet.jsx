import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Table, Badge, Form, InputGroup, Nav, Spinner } from 'react-bootstrap';
import { FaCoins, FaCreditCard, FaHistory, FaTag, FaCrown, FaServer, FaCheckCircle } from 'react-icons/fa';
import toast from 'react-hot-toast';

const loadRazorpayScript = () => {
    return new Promise((resolve) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
};

const StudioWallet = ({ studio, setStudio }) => {
    const studioData = JSON.parse(localStorage.getItem('picfolio_studio') || '{}');
    const studioId = studioData.id;

    // --- State Management ---
    const [loading, setLoading] = useState(true);
    const [credits, setCredits] = useState(0);
    const [studioTier, setStudioTier] = useState('starter');
    const [expiresAt, setExpiresAt] = useState(null);
    const [transactions, setTransactions] = useState([]);

    // Storefront State
    const [activeTab, setActiveTab] = useState('plans'); // 'plans' or 'credits'
    const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' or 'yearly'
    
    const [plans, setPlans] = useState([]);
    const [packs, setPacks] = useState([]);
    
    const [couponCode, setCouponCode] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState(null);
    const [isApplying, setIsApplying] = useState(false);

    useEffect(() => {
        fetchWalletAndStore();
    }, []);

    const fetchWalletAndStore = async () => {
        setLoading(true);
        const token = localStorage.getItem('picfolio_token');
        const headers = { 'Authorization': `Bearer ${token}` };

        try {
            const [walletRes, packsRes, plansRes] = await Promise.all([
                fetch(`${import.meta.env.VITE_API_URL}/api/studios/${studioId}/wallet`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/store/packs`, { headers }),
                fetch(`${import.meta.env.VITE_API_URL}/api/store/subscriptions`, { headers })
            ]);

            if (walletRes.ok) {
                const data = await walletRes.json();
                setCredits(data.credits);
                setStudioTier(data.tier || 'starter');
                setExpiresAt(data.expiresAt);
                setTransactions(data.transactions);
            }
            if (packsRes.ok) setPacks(await packsRes.json());
            if (plansRes.ok) setPlans(await plansRes.json());

        } catch (error) {
            toast.error("Failed to load storefront data.");
        } finally {
            setLoading(false);
        }
    };

    const handleApplyCoupon = async (packId) => {
        if (!couponCode) return;
        setIsApplying(true);
        const token = localStorage.getItem('picfolio_token');

        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/verify-coupon`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ packId, couponCode })
            });
            const data = await res.json();

            if (!res.ok) {
                toast.error(data.error);
                setAppliedCoupon(null);
            } else {
                toast.success("Coupon applied!");
                setAppliedCoupon({ ...data, packId }); 
            }
        } catch (error) {
            toast.error("Failed to verify coupon.");
        } finally {
            setIsApplying(false);
        }
    };

    // THE HYBRID CHECKOUT ENGINE (Handles both Packs and Plans)
    const handleCheckout = async (item, type) => {
        const res = await loadRazorpayScript();
        if (!res) return toast.error("Razorpay SDK failed to load. Check your connection.");

        const token = localStorage.getItem('picfolio_token');
        const loadingToast = toast.loading('Initializing secure checkout...');

        // Build Payload based on what they clicked
        const payload = type === 'plan' 
            ? { planId: item.id } 
            : { packId: item.id, couponCode: appliedCoupon?.packId === item.id ? couponCode : '' };

        try {
            // 1. Create Order
            const orderResponse = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/create-order`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(payload)
            });
            const orderData = await orderResponse.json();

            if (!orderResponse.ok) {
                toast.dismiss(loadingToast);
                return toast.error(orderData.error || 'Failed to create order.');
            }

            toast.dismiss(loadingToast);

            // 2. Open Razorpay
            const options = {
                key: import.meta.env.VITE_RAZORPAY_KEY_ID,
                amount: orderData.amount,
                currency: orderData.currency,
                name: "Picfolio SaaS",
                description: `Purchase: ${orderData.itemName}`,
                order_id: orderData.id,
                handler: async function (response) {
                    const verifyToast = toast.loading('Verifying payment...');
                    
                    // 3. Verify Payment
                    const verifyRes = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/verify-payment`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                        body: JSON.stringify({
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature
                        })
                    });

                    const verifyData = await verifyRes.json();

                    if (verifyRes.ok) {
                        toast.success(verifyData.message, { id: verifyToast, duration: 4000 });
                        
                        // Instantly update UI without reloading
                        const updatedStudio = { ...studio };
                        if (verifyData.creditsAdded) updatedStudio.event_credits += verifyData.creditsAdded;
                        if (verifyData.newTier) updatedStudio.tier = verifyData.newTier;
                        
                        localStorage.setItem('picfolio_studio', JSON.stringify(updatedStudio));
                        setStudio(updatedStudio);
                        
                        // Refresh data to get new transactions and expiration dates
                        fetchWalletAndStore();
                    } else {
                        toast.error(verifyData.error || "Verification failed.", { id: verifyToast });
                    }
                },
                theme: { color: "#0f172a" }
            };

            const paymentObject = new window.Razorpay(options);
            paymentObject.open();

        } catch (error) {
            toast.dismiss(loadingToast);
            toast.error("Failed to start checkout process.");
        }
    };

    if (loading) return <Container className="vh-100 d-flex align-items-center justify-content-center"><Spinner animation="border" variant="primary" /></Container>;

    // Filter plans based on the selected cycle (1 month vs 12 months)
    const visiblePlans = plans.filter(p => p.duration_months === (billingCycle === 'monthly' ? 1 : 12));

    return (
        <Container className="py-5 font-sans">
            <h2 className="fw-bold mb-4">Billing & Subscriptions</h2>

            {/* --- SECTION 1: DUAL DASHBOARD --- */}
            <Row className="g-4 mb-5">
                <Col md={6}>
                    <Card className="border-0 shadow-sm h-100 bg-dark text-white rounded-4 overflow-hidden">
                        <Card.Body className="d-flex flex-column justify-content-center p-4">
                            <div className="d-flex align-items-center gap-3 mb-3">
                                <div className="p-3 bg-white bg-opacity-10 rounded-circle text-warning"><FaCoins size={24} /></div>
                                <div>
                                    <p className="text-white-50 text-uppercase tracking-wider mb-0 small fw-bold">Event Credits</p>
                                    <h2 className="fw-bold mb-0">{credits} <span className="fs-6 text-white-50 fw-normal">Available</span></h2>
                                </div>
                            </div>
                            <p className="small text-white-50 mb-0">1 Credit = 1 AI Event (Face Matching & WhatsApp Delivery).</p>
                        </Card.Body>
                    </Card>
                </Col>
                <Col md={6}>
                    <Card className="border-0 shadow-sm h-100 bg-white rounded-4 border">
                        <Card.Body className="d-flex flex-column justify-content-center p-4">
                            <div className="d-flex align-items-center gap-3 mb-3">
                                <div className={`p-3 rounded-circle ${studioTier === 'vip' ? 'bg-warning bg-opacity-10 text-warning' : studioTier === 'pro' ? 'bg-primary bg-opacity-10 text-primary' : 'bg-secondary bg-opacity-10 text-secondary'}`}>
                                    {studioTier === 'vip' ? <FaCrown size={24} /> : <FaServer size={24} />}
                                </div>
                                <div>
                                    <p className="text-muted text-uppercase tracking-wider mb-0 small fw-bold">Current Plan</p>
                                    <h2 className="fw-bold mb-0 text-dark">
                                        {studioTier === 'vip' ? 'Agency VIP' : studioTier === 'pro' ? 'Studio Pro' : 'Starter (Free)'}
                                    </h2>
                                </div>
                            </div>
                            {expiresAt && studioTier !== 'starter' ? (
                                <p className="small text-muted mb-0 fw-semibold">Renews / Expires on: <span className="text-dark">{new Date(expiresAt).toLocaleDateString()}</span></p>
                            ) : (
                                <p className="small text-muted mb-0">Upgrade to Pro to unlock Client Proofing Galleries.</p>
                            )}
                        </Card.Body>
                    </Card>
                </Col>
            </Row>

            {/* --- SECTION 2: THE STOREFRONT TABS --- */}
            <div className="d-flex justify-content-center mb-5">
                <div className="bg-white p-1 rounded-pill shadow-sm border d-inline-flex">
                    <Button 
                        variant={activeTab === 'plans' ? 'dark' : 'light'} 
                        className="rounded-pill px-4 fw-bold border-0"
                        onClick={() => setActiveTab('plans')}
                    >
                        Subscription Plans
                    </Button>
                    <Button 
                        variant={activeTab === 'credits' ? 'dark' : 'light'} 
                        className="rounded-pill px-4 fw-bold border-0"
                        onClick={() => setActiveTab('credits')}
                    >
                        AI Event Credits
                    </Button>
                </div>
            </div>

            {/* --- TAB CONTENT: SUBSCRIPTION PLANS --- */}
            {activeTab === 'plans' && (
                <div className="animation-fade-in">
                    <div className="d-flex justify-content-center align-items-center gap-3 mb-5">
                        <span className={`fw-bold ${billingCycle === 'monthly' ? 'text-dark' : 'text-muted'}`}>Monthly</span>
                        <Form.Check 
                            type="switch" 
                            id="billing-switch" 
                            className="fs-4"
                            checked={billingCycle === 'yearly'}
                            onChange={(e) => setBillingCycle(e.target.checked ? 'yearly' : 'monthly')}
                        />
                        <span className={`fw-bold ${billingCycle === 'yearly' ? 'text-dark' : 'text-muted'}`}>
                            Yearly <Badge bg="success" className="rounded-pill ms-1" style={{fontSize:'0.65rem'}}>Save 16%</Badge>
                        </span>
                    </div>

                    <Row className="g-4 justify-content-center">
                        {visiblePlans.map(plan => (
                            <Col lg={4} md={6} key={plan.id}>
                                <Card className={`border-0 shadow-sm rounded-4 h-100 position-relative ${plan.tier === 'vip' ? 'border border-warning border-2' : ''}`}>
                                    {plan.badge_text && (
                                        <Badge bg={plan.tier === 'vip' ? 'warning' : 'dark'} text={plan.tier === 'vip' ? 'dark' : 'light'} className="position-absolute top-0 start-50 translate-middle-x px-3 py-2 rounded-pill shadow-sm text-uppercase tracking-wider" style={{ marginTop: '-12px', fontSize: '0.7rem' }}>
                                            {plan.badge_text}
                                        </Badge>
                                    )}
                                    <Card.Body className="p-4 p-md-5 d-flex flex-column">
                                        <div className="text-center mb-4">
                                            <h4 className="fw-bold text-dark mb-1">{plan.name.split(' - ')[0]}</h4>
                                            <div className="d-flex justify-content-center align-items-baseline gap-1 mt-3">
                                                <h1 className="display-5 fw-bold text-dark mb-0 lh-1">₹{plan.price_in_inr}</h1>
                                                <span className="text-muted fw-bold">/{billingCycle === 'monthly' ? 'mo' : 'yr'}</span>
                                            </div>
                                        </div>

                                        <ul className="list-unstyled text-muted small mb-4 flex-grow-1">
                                            <li className="mb-3 d-flex gap-2"><FaCheckCircle className="text-success mt-1"/> <span><strong>{plan.tier === 'vip' ? '250GB' : '100GB'}</strong> Global Proofing Storage</span></li>
                                            <li className="mb-3 d-flex gap-2"><FaCheckCircle className="text-success mt-1"/> <span>Unlimited Client Galleries</span></li>
                                            <li className="mb-3 d-flex gap-2"><FaCheckCircle className="text-success mt-1"/> <span>Lightroom Selection Export</span></li>
                                            {plan.tier === 'vip' && <li className="mb-3 d-flex gap-2"><FaCrown className="text-warning mt-1"/> <span className="text-dark fw-bold">Heavily Discounted AI Credits</span></li>}
                                        </ul>

                                        <Button 
                                            variant={studioTier === plan.tier ? 'outline-secondary' : plan.tier === 'vip' ? 'warning' : 'dark'} 
                                            size="lg" 
                                            className={`w-100 rounded-pill fw-bold shadow-sm ${plan.tier === 'vip' ? 'text-dark' : ''}`}
                                            disabled={studioTier === plan.tier}
                                            onClick={() => handleCheckout(plan, 'plan')}
                                        >
                                            {studioTier === plan.tier ? 'Current Plan' : studioTier === 'vip' ? 'Downgrade' : 'Upgrade Plan'}
                                        </Button>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                </div>
            )}

            {/* --- TAB CONTENT: EVENT CREDITS --- */}
            {activeTab === 'credits' && (
                <div className="animation-fade-in">
                    <Row xs={1} md={2} lg={3} className="g-4 justify-content-center mb-5">
                        {packs.map(pack => {
                            const isVipPricing = studioTier === 'vip' && pack.vip_price_in_inr;
                            const isCouponAppliedToThis = appliedCoupon && appliedCoupon.packId === pack.id;

                            return (
                                <Col key={pack.id}>
                                    <Card className={`border-0 shadow-sm rounded-4 h-100 transition-all hover-lift ${isVipPricing ? 'border border-warning border-2' : ''}`}>
                                        <Card.Body className="p-4 text-center d-flex flex-column">
                                            <h5 className="fw-bold text-dark mb-3">{pack.name}</h5>
                                            
                                            <div className="mb-4">
                                                <h1 className="display-4 fw-bold text-primary mb-0 lh-1">{pack.credits}</h1>
                                                <p className="text-muted fw-bold tracking-widest text-uppercase small mt-2">Credits</p>
                                            </div>

                                            <div className="mb-4 bg-light rounded-4 p-3">
                                                {isVipPricing ? (
                                                    <div>
                                                        <small className="text-muted text-decoration-line-through mb-1 d-block">₹{pack.price_in_inr}</small>
                                                        <h3 className="fw-bold text-success mb-0">₹{pack.vip_price_in_inr}</h3>
                                                        <Badge bg="warning" text="dark" className="mt-1 rounded-pill" style={{fontSize:'0.65rem'}}><FaCrown /> VIP Rate</Badge>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <h3 className="fw-bold text-dark mb-0">₹{pack.price_in_inr}</h3>
                                                        {pack.vip_price_in_inr && <div className="mt-1 text-warning fw-bold" style={{ fontSize: '0.7rem' }}><FaCrown /> VIPs pay ₹{pack.vip_price_in_inr}</div>}
                                                    </div>
                                                )}
                                            </div>

                                            {/* MINI COUPON INPUT */}
                                            <div className="mt-auto mb-3">
                                                {isCouponAppliedToThis ? (
                                                    <div className="bg-success bg-opacity-10 border border-success rounded-pill p-2 text-success small fw-bold">
                                                        Code Applied! Total: ₹{appliedCoupon.finalPrice}
                                                    </div>
                                                ) : (
                                                    <InputGroup size="sm" className="opacity-75 hover-opacity-100 transition-all">
                                                        <Form.Control type="text" placeholder="Promo Code" className="text-uppercase border-end-0" value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setAppliedCoupon(null); }} />
                                                        <Button variant="outline-secondary" onClick={() => handleApplyCoupon(pack.id)} disabled={!couponCode || isApplying}>Apply</Button>
                                                    </InputGroup>
                                                )}
                                            </div>

                                            <Button variant="dark" className="w-100 rounded-pill fw-bold shadow-sm" onClick={() => handleCheckout(pack, 'pack')}>
                                                Buy Pack
                                            </Button>
                                        </Card.Body>
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                </div>
            )}

            {/* --- SECTION 3: TRANSACTION LEDGER --- */}
            <Card className="border-0 shadow-sm p-3 mt-5 rounded-4 bg-white">
                <Card.Body>
                    <h5 className="fw-bold mb-4 d-flex align-items-center gap-2">
                        <FaHistory className="text-primary" /> Billing History
                    </h5>
                    {transactions.length === 0 ? (
                        <p className="text-muted text-center py-4">No transactions yet.</p>
                    ) : (
                        <div className="table-responsive">
                            <Table hover className="align-middle mb-0">
                                <thead className="bg-light text-muted" style={{ fontSize: '0.85rem', textTransform: 'uppercase' }}>
                                    <tr>
                                        <th className="py-3 px-4">Date</th>
                                        <th className="py-3">Description</th>
                                        <th className="py-3 text-end px-4">Impact</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {transactions.map((tx, idx) => (
                                        <tr key={idx}>
                                            <td className="text-muted small px-4">{new Date(tx.created_at).toLocaleDateString()}</td>
                                            <td className="fw-semibold text-dark">{tx.description}</td>
                                            <td className={`text-end fw-bold px-4 ${tx.transaction_type === 'SUBSCRIPTION' ? 'text-primary' : tx.amount > 0 ? 'text-success' : 'text-danger'}`}>
                                                {tx.transaction_type === 'SUBSCRIPTION' ? 'PLAN ACTIVE' : `${tx.amount > 0 ? '+' : ''}${tx.amount} CR`}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </div>
                    )}
                </Card.Body>
            </Card>

            <style dangerouslySetInnerHTML={{__html: `
                .hover-lift { transition: transform 0.3s ease, box-shadow 0.3s ease; }
                .hover-lift:hover { transform: translateY(-8px); box-shadow: 0 15px 30px rgba(0,0,0,0.1) !important; }
                .tracking-widest { letter-spacing: 0.15em; }
                .animation-fade-in { animation: fadeIn 0.4s ease-in-out; }
                @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
                .hover-opacity-100:hover { opacity: 1 !important; }
            `}} />
        </Container>
    );
};

export default StudioWallet;