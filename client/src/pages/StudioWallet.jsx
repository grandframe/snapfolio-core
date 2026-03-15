import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Table, Badge, Form, InputGroup } from 'react-bootstrap';
import { FaCoins, FaCreditCard, FaHistory, FaTag, FaCheckCircle, FaCrown } from 'react-icons/fa';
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
    const studioData = localStorage.getItem('picfolio_studio');
    const studioId = studioData ? JSON.parse(studioData).id : null;

    const [credits, setCredits] = useState(0);
    const [transactions, setTransactions] = useState([]);
    
    // --- NEW: Studio Tier State ---
    const [studioTier, setStudioTier] = useState('starter'); // 'starter', 'pro', or 'vip'

    const [packs, setPacks] = useState([]);
    const [selectedPackId, setSelectedPackId] = useState(null);
    const [couponCode, setCouponCode] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState(null);
    const [isApplying, setIsApplying] = useState(false);      

    useEffect(() => {
        const fetchData = async () => {
            const token = localStorage.getItem('picfolio_token');

            try {
                // 1. Fetch Wallet, Transactions & Tier
                const walletRes = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/${studioId}/wallet`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const walletData = await walletRes.json();
                if (walletRes.ok) {
                    setCredits(walletData.credits);
                    setTransactions(walletData.transactions);
                    setStudioTier(walletData.tier || 'starter'); // Capture their VIP status!
                }

                // 2. Fetch Active Credit Packs for the Storefront
                const packsRes = await fetch(`${import.meta.env.VITE_API_URL}/api/store/packs`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const packsData = await packsRes.json();
                if (packsRes.ok) {
                    setPacks(packsData);
                    if (packsData.length > 0) setSelectedPackId(packsData[0].id); // Auto-select the first pack
                }
            } catch (error) {
                toast.error("Failed to load wallet data.");
            }
        };
        fetchData();
    }, [studioId]);

    // If they change their pack, clear the applied coupon so the math doesn't look weird!
    useEffect(() => {
        setAppliedCoupon(null);
        setCouponCode('');
    }, [selectedPackId]);

    const handleApplyCoupon = async () => {
        if (!couponCode) return;
        setIsApplying(true);
        const token = localStorage.getItem('picfolio_token');

        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/verify-coupon`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ packId: selectedPackId, couponCode })
            });
            const data = await res.json();

            if (!res.ok) {
                toast.error(data.error);
                setAppliedCoupon(null);
            } else {
                toast.success("Coupon applied!");
                setAppliedCoupon(data); 
            }
        } catch (error) {
            toast.error("Failed to verify coupon.");
        } finally {
            setIsApplying(false);
        }
    };

    const handleBuyCredits = async () => {
        if (!selectedPackId) return toast.error("Please select a credit pack.");

        const res = await loadRazorpayScript();
        if (!res) return toast.error("Razorpay SDK failed to load. Check your connection.");

        const token = localStorage.getItem('picfolio_token');
        const loadingToast = toast.loading('Initializing secure checkout...');

        try {
            const orderResponse = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/create-order`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ packId: selectedPackId, couponCode: couponCode })
            });
            const orderData = await orderResponse.json();

            if (!orderResponse.ok) {
                toast.dismiss(loadingToast);
                return toast.error(orderData.error || 'Failed to create order.');
            }

            // FREE ORDER BYPASS
            if (orderData.isFree) {
                const updatedStudio = { ...studio, event_credits: studio.event_credits + orderData.creditsToAdd };
                localStorage.setItem('picfolio_studio', JSON.stringify(updatedStudio));
                setStudio(updatedStudio);
                setCredits(updatedStudio.event_credits);

                toast.dismiss(loadingToast);
                toast.success(`VIP Code Accepted! Added ${orderData.creditsToAdd} free credits. 🎉`, { duration: 5000 });
                setTimeout(() => window.location.reload(), 1500);
                return;
            }

            toast.dismiss(loadingToast);

            const options = {
                key: import.meta.env.VITE_RAZORPAY_KEY_ID,
                amount: orderData.amount,
                currency: orderData.currency,
                name: "Picfolio SaaS",
                description: `Purchase: ${orderData.packDetails.name}`,
                order_id: orderData.id,
                handler: async function (response) {
                    const verifyToast = toast.loading('Verifying payment...');
                    const verifyRes = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/verify-payment`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                            packId: selectedPackId, 
                            couponCode: couponCode  
                        })
                    });

                    const verifyData = await verifyRes.json();

                    if (verifyRes.ok) {
                        const updatedStudio = { ...studio, event_credits: studio.event_credits + verifyData.creditsAdded };
                        localStorage.setItem('picfolio_studio', JSON.stringify(updatedStudio));
                        setStudio(updatedStudio);
                        setCredits(updatedStudio.event_credits);

                        toast.success(verifyData.message, { id: verifyToast, duration: 4000 });
                        setTimeout(() => window.location.reload(), 1500);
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
    
    return (
        <Container className="py-5">
            <Row className="mb-4">
                <Col>
                    <h2 className="fw-bold">Billing & Credits</h2>
                    <p className="text-muted">Manage your AI processing power and purchase new packages.</p>
                </Col>
            </Row>

            {/* --- NEW: VIP STATUS BANNER --- */}
            <Row className="mb-4">
                <Col>
                    {studioTier === 'vip' ? (
                        <div className="bg-warning bg-opacity-10 border border-warning rounded-4 p-3 d-flex align-items-center justify-content-center gap-2 shadow-sm">
                            <FaCrown className="text-warning fs-4" />
                            <h6 className="fw-bold text-dark mb-0">Agency VIP Status Active: You unlock our absolute lowest credit pricing.</h6>
                        </div>
                    ) : (
                        <div className="bg-white border rounded-4 p-3 text-center shadow-sm">
                            <span className="text-muted fw-semibold small">
                                High-volume studio? Contact us to upgrade to <strong className="text-dark"><FaCrown className="text-warning mb-1"/> Agency VIP</strong> for 250GB of Proofing storage and heavily discounted credits.
                            </span>
                        </div>
                    )}
                </Col>
            </Row>

            <Row>
                {/* Left Column: Wallet & Storefront */}
                <Col lg={5} className="mb-4">
                    {/* The Wallet Balance */}
                    <Card className="event-card border-0 shadow-sm bg-dark text-white p-3 mb-4">
                        <Card.Body className="text-center">
                            <FaCoins size={40} className="text-warning mb-2 mx-auto" />
                            <p className="text-white-50 text-uppercase tracking-wider mb-0 small fw-bold">Available Balance</p>
                            <h1 className="display-4 fw-bold mb-0">{credits} <span className="fs-5 text-white-50">CR</span></h1>
                        </Card.Body>
                    </Card>

                    {/* The Storefront Checkout */}
                    <Card className="event-card border-0 shadow-sm p-4">
                        <h5 className="fw-bold mb-3 d-flex align-items-center gap-2">
                            <FaCheckCircle className="text-success" /> Select a Package
                        </h5>

                        <div className="d-flex flex-column gap-3 mb-4">
                            {packs.map(pack => {
                                // NEW: Determine if VIP pricing should be shown for this pack
                                const isVipPricing = studioTier === 'vip' && pack.vip_price_in_inr;

                                return (
                                    <div
                                        key={pack.id}
                                        onClick={() => setSelectedPackId(pack.id)}
                                        className={`p-3 border rounded-3 position-relative ${selectedPackId === pack.id ? 'border-primary bg-primary bg-opacity-10 shadow-sm' : 'border-light bg-light hover-shadow'}`}
                                        style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                                    >
                                        {pack.badge_text && (
                                            <Badge bg="primary" className="position-absolute top-0 end-0 translate-middle-y me-3 shadow-sm">
                                                {pack.badge_text}
                                            </Badge>
                                        )}
                                        <div className="d-flex justify-content-between align-items-center">
                                            <div>
                                                <h6 className="fw-bold mb-0 text-dark">{pack.name}</h6>
                                                <small className="text-muted">{pack.credits} Event Credits</small>
                                            </div>
                                            
                                            {/* --- DYNAMIC PRICING DISPLAY --- */}
                                            <div className="text-end">
                                                {isVipPricing ? (
                                                    <div>
                                                        <small className="text-muted text-decoration-line-through me-2">₹{pack.price_in_inr}</small>
                                                        <h5 className="fw-bold text-success mb-0 d-inline-block">₹{pack.vip_price_in_inr}</h5>
                                                        <div className="mt-1"><Badge bg="warning" text="dark" style={{fontSize: '0.65rem'}}><FaCrown /> VIP Rate</Badge></div>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <h5 className="fw-bold text-primary mb-0">₹{pack.price_in_inr}</h5>
                                                        {pack.vip_price_in_inr && (
                                                            <div className="mt-1 text-warning fw-bold" style={{ fontSize: '0.65rem' }}>
                                                                <FaCrown /> VIPs pay ₹{pack.vip_price_in_inr}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <Form.Group className="mb-4">
                            <Form.Label className="small fw-bold text-muted">Promo Code</Form.Label>
                            <InputGroup>
                                <InputGroup.Text className="bg-white border-end-0"><FaTag className="text-muted" /></InputGroup.Text>
                                <Form.Control 
                                    type="text" 
                                    placeholder="Enter discount code" 
                                    className="border-start-0 ps-0 text-uppercase"
                                    value={couponCode}
                                    onChange={(e) => {
                                        setCouponCode(e.target.value.toUpperCase());
                                        setAppliedCoupon(null); 
                                    }}
                                />
                                <Button 
                                    variant="outline-dark" 
                                    onClick={handleApplyCoupon}
                                    disabled={!couponCode || isApplying}
                                >
                                    {isApplying ? '...' : 'Apply'}
                                </Button>
                            </InputGroup>
                        </Form.Group>

                        {/* THE MINI RECEIPT */}
                        {appliedCoupon && (
                            <div className="bg-success bg-opacity-10 border border-success rounded-3 p-3 mb-4">
                                <div className="d-flex justify-content-between text-muted small mb-1">
                                    <span>Original Price:</span>
                                    <span>₹{appliedCoupon.originalPrice}</span>
                                </div>
                                <div className="d-flex justify-content-between text-success fw-bold small mb-2">
                                    <span>Discount Applied:</span>
                                    <span>- ₹{appliedCoupon.discountAmount}</span>
                                </div>
                                <hr className="my-2 border-success border-opacity-25" />
                                <div className="d-flex justify-content-between fw-bold fs-5 text-dark">
                                    <span>Final Total:</span>
                                    <span>₹{appliedCoupon.finalPrice}</span>
                                </div>
                            </div>
                        )}

                        <Button
                            variant="dark"
                            onClick={handleBuyCredits}
                            className="w-100 py-3 fw-bold rounded-pill shadow-sm"
                        >
                            <FaCreditCard className="me-2" /> 
                            {appliedCoupon ? `Pay ₹${appliedCoupon.finalPrice} Securely` : 'Secure Checkout'}
                        </Button>
                    </Card>
                </Col>

                {/* Right Column: Transaction History */}
                <Col lg={7} className="mb-4">
                    <Card className="event-card border-0 shadow-sm p-3 h-100">
                        <Card.Body>
                            <h5 className="fw-bold mb-4 d-flex align-items-center gap-2">
                                <FaHistory className="text-primary" /> Transaction Ledger
                            </h5>

                            {transactions.length === 0 ? (
                                <p className="text-muted text-center py-4">No transactions yet.</p>
                            ) : (
                                <div className="table-responsive">
                                    <Table hover className="align-middle">
                                        <thead className="table-light">
                                            <tr>
                                                <th>Date</th>
                                                <th>Description</th>
                                                <th className="text-end">Amount</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {transactions.map((tx, idx) => (
                                                <tr key={idx}>
                                                    <td className="text-muted small">
                                                        {new Date(tx.created_at).toLocaleDateString()}
                                                    </td>
                                                    <td className="fw-semibold text-dark">{tx.description}</td>
                                                    <td className={`text-end fw-bold ${tx.amount > 0 ? 'text-success' : 'text-danger'}`}>
                                                        {tx.amount > 0 ? '+' : ''}{tx.amount} CR
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            )}
                        </Card.Body>
                    </Card>
                </Col>
            </Row>

            <style dangerouslySetInnerHTML={{__html: `
                .hover-shadow:hover { box-shadow: 0 4px 12px rgba(0,0,0,0.05); border-color: #dee2e6 !important; }
            `}} />
        </Container>
    );
};

export default StudioWallet;