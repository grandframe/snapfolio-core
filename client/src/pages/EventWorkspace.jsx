import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Container, Row, Col, Card, Form, Button, Breadcrumb, ProgressBar, Modal } from 'react-bootstrap';
import { FaGoogleDrive, FaArrowLeft, FaSync, FaUsers, FaCamera, FaCheckCircle, FaLockOpen } from 'react-icons/fa';
import toast from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';

const EventWorkspace = ({ studio, setStudio }) => {
    const { id } = useParams();

    const [driveLink, setDriveLink] = useState('');
    const [isSyncing, setIsSyncing] = useState(false);
    const [eventName, setEventName] = useState('Loading Project...');
    const [photoCount, setPhotoCount] = useState(0);
    const [photoLimit, setPhotoLimit] = useState(1000); 
    const [isLinked, setIsLinked] = useState(false);
    const [isMatching, setIsMatching] = useState(false);
    const [isUpgrading, setIsUpgrading] = useState(false); 
    const [isLiveMode, setIsLiveMode] = useState(false);
    const [liveStatusMessage, setLiveStatusMessage] = useState('Off');
    const [showQRModal, setShowQRModal] = useState(false);
    const [studioPhone, setStudioPhone] = useState('919876543210');
    const [guests, setGuests] = useState([]);
    const [eventCode, setEventCode] = useState('Loading...');
    
    // --- NEW: QR Toggle State ---
    const [qrType, setQrType] = useState('web'); // 'web' or 'whatsapp'

    const smartEventCode = `EV-${eventCode}`;

    // Links for the QR Codes
    const botPhoneNumber = import.meta.env.VITE_BOT_NUMBER || "97300000000";
    const whatsappMessage = encodeURIComponent(`Hi! I'm here for my photos! (Event Code: ${smartEventCode})`);
    const whatsappQrLink = `https://wa.me/${botPhoneNumber}?text=${whatsappMessage}`;
    const webQrLink = `${window.location.origin}/join/${id}`;

    // Dynamically select which link the QR code renders
    const activeQrLink = qrType === 'whatsapp' ? whatsappQrLink : webQrLink;

    const fetchEventDetails = async () => {
        const token = localStorage.getItem('snapfolio_token'); 
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            if (response.ok) {
                setEventCode(data.event_code);
                setEventName(data.name || 'Event Workspace');
                setPhotoCount(data.photo_count || 0);
                setPhotoLimit(data.photo_limit || 1000);
                if (data.drive_folder_id) setIsLinked(true);
            }
            const guestRes = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/guests`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (guestRes.ok) {
                const guestData = await guestRes.json();
                setGuests(guestData);
            }
        } catch (error) {
            toast.error("Could not load event details.");
        }
    };

    useEffect(() => {
        let intervalId;
        if (isLiveMode) {
            setLiveStatusMessage('Scanning Drive for new photos...');
            intervalId = setInterval(async () => {
                const token = localStorage.getItem('snapfolio_token');
                try {
                    const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/live-sync`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    const data = await response.json();
                    if (response.ok) {
                        if (data.processed > 0) {
                            toast.success(`Live Engine: Processed ${data.processed} new photos!`, { icon: '⚡' });
                            fetchEventDetails();
                        }
                        setLiveStatusMessage(`Listening... Last checked at ${new Date().toLocaleTimeString()}`);
                    } else {
                        if (response.status === 403) {
                            setIsLiveMode(false);
                            toast.error(data.error);
                        }
                    }
                } catch (err) {
                    console.error("Live sync ping failed.");
                }
            }, 60000);
        } else {
            setLiveStatusMessage('Off');
        }
        return () => clearInterval(intervalId);
    }, [isLiveMode, id]);

    useEffect(() => {
        fetchEventDetails();
    }, [id]);

    const handleSyncDrive = async (e) => {
        e.preventDefault();
        const match = driveLink.match(/\/folders\/([a-zA-Z0-9_-]+)/);
        const folderId = match ? match[1] : null;
        const token = localStorage.getItem('snapfolio_token');

        if (!folderId && !isLinked) return toast.error('Invalid Drive link.');

        setIsSyncing(true);
        const syncToast = toast.loading('Syncing Google Drive...');

        try {
            if (!isLinked) {
                await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/drive`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ driveFolderId: folderId })
                });
            }

            const scanResponse = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/sync`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const scanData = await scanResponse.json();

            if (!scanResponse.ok) throw new Error(scanData.error || 'Failed to sync.');

            toast.success(`Success! Synced ${scanData.count} photos.`, { id: syncToast });
            fetchEventDetails(); 
            setIsLinked(true);
            setDriveLink('');
        } catch (error) {
            toast.error(error.message, { id: syncToast, duration: 6000 });
        } finally {
            setIsSyncing(false);
        }
    };

    const handleUpgradeLimit = async () => {
        const studioData = localStorage.getItem('snapfolio_studio');
        if (!studioData) return toast.error("Please log in first.");
        const studio = JSON.parse(studioData);

        const token = localStorage.getItem('snapfolio_token'); 
        setIsUpgrading(true);
        const upgradeToast = toast.loading('Processing 1 Credit...');
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/upgrade`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (!response.ok) throw new Error(data.error || 'Upgrade failed.');

            toast.success('Limit upgraded by 1000 photos!', { id: upgradeToast });
            
            const updatedStudio = { ...studio, event_credits: studio.event_credits - 1 };
            localStorage.setItem('snapfolio_studio', JSON.stringify(updatedStudio));
            setStudio(updatedStudio);
            
            fetchEventDetails();
        } catch (error) {
            toast.error(error.message, { id: upgradeToast });
        } finally {
            setIsUpgrading(false);
        }
    };

    const handleRunMatchmaker = async () => {
        setIsMatching(true);
        const matchToast = toast.loading('Initializing AI Matchmaker...');
        const token = localStorage.getItem('snapfolio_token'); 

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/match`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (!response.ok) throw new Error(data.error);

            toast.success(`Scanning ${data.totalToProcess} photos in the background! You can safely close this page.`, {
                id: matchToast,
                duration: 5000
            });

        } catch (error) {
            toast.error(error.message || 'Error running AI', { id: matchToast });
        } finally {
            setIsMatching(false);
        }
    };

    const usagePercent = Math.min((photoCount / photoLimit) * 100, 100);
    
    const handleDownloadCSV = () => {
        if (guests.length === 0) return toast.error("No guests registered yet.");

        let csvContent = "data:text/csv;charset=utf-8,Date Registered,Guest Name,WhatsApp Number\n";

        guests.forEach(guest => {
            const date = new Date(guest.created_at).toLocaleDateString();
            csvContent += `${date},${guest.guest_name || 'Guest'},${guest.whatsapp_number}\n`;
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `${eventName.replace(/\s+/g, '_')}_Leads.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        toast.success("Lead list downloaded successfully!");
    };

    return (
        <Container className="py-4 font-sans">
            <Breadcrumb className="mb-4">
                <Breadcrumb.Item linkAs={Link} linkProps={{ to: "/" }} className="text-muted text-decoration-none">
                    <FaArrowLeft className="me-2" /> Dashboard
                </Breadcrumb.Item>
                <Breadcrumb.Item active className="fw-semibold text-dark">{eventName}</Breadcrumb.Item>
            </Breadcrumb>

            <Row className="mb-4">
                <Col>
                    <h2 className="fw-bold tracking-tight text-dark">{eventName}</h2>
                    <p className="text-muted fs-5">Upload your source files and monitor AI facial recognition.</p>
                </Col>
            </Row>

            <Row>
                <Col lg={7} className="mb-4">
                    <Card className="event-card h-100 border-0 shadow-sm p-3 rounded-4 bg-white">
                        <Card.Body>
                            <div className="d-flex align-items-center gap-3 mb-4">
                                <div className={`p-3 rounded-circle shadow-sm ${isLinked ? 'bg-success text-white' : 'bg-light text-primary'}`}>
                                    {isLinked ? <FaCheckCircle size={28} /> : <FaGoogleDrive size={28} />}
                                </div>
                                <div>
                                    <h4 className="fw-bold mb-0 text-dark">Google Drive Integration</h4>
                                    <p className="text-muted small mb-0 mt-1">
                                        {isLinked ? "Folder successfully linked and active." : "Paste the folder link containing the high-res event photos."}
                                    </p>
                                </div>
                            </div>

                            {!isLinked && (
                                <Form onSubmit={handleSyncDrive}>
                                    <Form.Group className="mb-4">
                                        <Form.Control
                                            type="url"
                                            placeholder="https://drive.google.com/drive/folders/..."
                                            value={driveLink}
                                            onChange={(e) => setDriveLink(e.target.value)}
                                            className="py-3 bg-light border-0"
                                            required
                                        />
                                    </Form.Group>
                                    <Button variant="dark" type="submit" className="w-100 py-3 fw-bold rounded-pill">Connect Folder</Button>
                                </Form>
                            )}

                            {isLinked && (
                                <div>
                                    <div className="mb-4 p-4 bg-light rounded-4 border">
                                        <div className="d-flex justify-content-between small fw-bold mb-2">
                                            <span className="text-dark">{photoCount} Photos Synced</span>
                                            <span className={usagePercent > 90 ? 'text-danger' : 'text-muted'}>Limit: {photoLimit}</span>
                                        </div>
                                        <ProgressBar variant={usagePercent > 90 ? 'danger' : 'primary'} now={usagePercent} className="mb-2" style={{ height: '8px' }} />
                                        {usagePercent >= 100 && (
                                            <p className="small text-danger fw-semibold mt-2 mb-0">You have hit the FUP limit. Apply 1 Credit to sync more photos.</p>
                                        )}
                                    </div>

                                    <div className="d-flex gap-2">
                                        <Button variant="outline-dark" onClick={handleSyncDrive} disabled={isSyncing} className="w-50 py-2 rounded-pill fw-semibold">
                                            {isSyncing ? 'Syncing...' : 'Re-Sync Folder'}
                                        </Button>
                                        <Button variant="warning" onClick={handleUpgradeLimit} disabled={isUpgrading} className="w-50 py-2 fw-bold rounded-pill shadow-sm text-dark border-0">
                                            <FaLockOpen className="me-2" /> Add +1000 Capacity
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </Card.Body>
                    </Card>
                </Col>

                <Col lg={5} className="mb-4">
                    <Row className="g-3 mb-4">
                        <Col xs={6}>
                            <Card className="event-card border-0 shadow-sm text-center py-4 h-100 rounded-4 bg-white">
                                <FaCamera size={32} className="text-primary mb-3 mx-auto" />
                                <h3 className="fw-bold mb-0 text-dark">{photoCount}</h3>
                                <small className="text-muted fw-semibold text-uppercase tracking-wider" style={{fontSize: '0.75rem'}}>Photos Synced</small>
                            </Card>
                        </Col>
                        <Col xs={6}>
                            <Card className="event-card border-0 shadow-sm text-center py-3 h-100 rounded-4 bg-white d-flex flex-column justify-content-center">
                                <FaUsers size={32} className="text-success mb-2 mx-auto" />
                                <h3 className="fw-bold mb-0 text-dark">{guests.length}</h3>
                                <small className="text-muted fw-semibold text-uppercase tracking-wider mb-2" style={{fontSize: '0.75rem'}}>Guests Found</small>

                                <Button
                                    variant="light"
                                    size="sm"
                                    className="fw-bold mx-3 border rounded-pill"
                                    onClick={handleDownloadCSV}
                                    disabled={guests.length === 0}
                                >
                                    ⬇️ Export CSV
                                </Button>
                            </Card>
                        </Col>
                    </Row>

                    <Button
                        variant="primary"
                        className="w-100 py-3 mb-4 fw-bold shadow-sm rounded-pill"
                        onClick={handleRunMatchmaker}
                        disabled={!isLinked || isMatching || photoCount === 0}
                    >
                        <FaSync className={`${isMatching ? 'fa-spin' : ''} me-2`} />
                        {isMatching ? 'Scanning Photos...' : 'Run Manual AI Matchmaker'}
                    </Button>

                    <Card className={`event-card border-0 shadow-sm p-3 rounded-4 text-white ${isLiveMode ? 'bg-success' : 'bg-dark'}`} style={{ transition: 'all 0.3s' }}>
                        <Card.Body className="text-center d-flex flex-column justify-content-center p-0">
                            <h5 className="fw-bold mb-1">⚡ Live Event Engine</h5>
                            <p className="small text-white-50 mb-4 px-2">
                                {isLiveMode
                                    ? "Auto-processing photos as they upload to Google Drive."
                                    : "Turn on during a live event to automate AI delivery."}
                            </p>

                            <Form.Check
                                type="switch"
                                id="live-mode-switch"
                                label={isLiveMode ? "LIVE MODE ACTIVE" : "ENABLE LIVE MODE"}
                                className={`fs-6 fw-bold mb-3 d-inline-block mx-auto ${isLiveMode ? 'text-white' : 'text-white-50'}`}
                                checked={isLiveMode}
                                onChange={(e) => setIsLiveMode(e.target.checked)}
                                disabled={!isLinked}
                            />

                            <div className="bg-black bg-opacity-25 rounded p-2 small font-monospace mx-3 mb-2">
                                Status: {liveStatusMessage}
                            </div>
                        </Card.Body>
                    </Card>

                    <Card className="event-card border-0 shadow-sm p-2 mt-4 rounded-4 bg-white">
                        <Card.Body className="text-center">
                            <h5 className="fw-bold mb-2 text-dark">🖨️ Print Assets</h5>
                            <p className="small text-muted mb-3">Generate a table card QR code for guests to scan.</p>
                            <Button variant="outline-dark" className="w-100 rounded-pill fw-bold" onClick={() => setShowQRModal(true)}>
                                Generate Table QR
                            </Button>
                        </Card.Body>
                    </Card>
                </Col>
            </Row>

            {/* --- UPGRADED DUAL QR CODE MODAL --- */}
            <Modal show={showQRModal} onHide={() => setShowQRModal(false)} centered size="md">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">Table QR Generator</Modal.Title>
                </Modal.Header>
                <Modal.Body className="text-center pt-2">
                    <p className="small text-muted mb-4">Choose how guests will register to receive their AI photos.</p>

                    {/* QR Type Toggle */}
                    <div className="d-flex justify-content-center gap-2 mb-4 bg-light p-2 rounded-pill border">
                        <Button 
                            variant={qrType === 'web' ? 'dark' : 'transparent'} 
                            className={`rounded-pill flex-fill fw-semibold ${qrType !== 'web' && 'text-muted'}`}
                            onClick={() => setQrType('web')}
                        >
                            Web App (No Download)
                        </Button>
                        <Button 
                            variant={qrType === 'whatsapp' ? 'dark' : 'transparent'} 
                            className={`rounded-pill flex-fill fw-semibold ${qrType !== 'whatsapp' && 'text-muted'}`}
                            onClick={() => setQrType('whatsapp')}
                        >
                            WhatsApp Bot
                        </Button>
                    </div>

                    {/* Conditional Input Fields */}
                    {qrType === 'whatsapp' && (
                        <Form.Group className="mb-4 text-start px-3">
                            <Form.Label className="small fw-bold text-dark">Your WhatsApp Business Number</Form.Label>
                            <Form.Control
                                type="text"
                                className="bg-light border-0"
                                value={studioPhone}
                                onChange={(e) => setStudioPhone(e.target.value)}
                                placeholder="e.g. 919876543210"
                            />
                            <Form.Text className="text-muted" style={{ fontSize: '11px' }}>
                                Include your country code. The QR code updates live as you type.
                            </Form.Text>
                        </Form.Group>
                    )}

                    {qrType === 'web' && (
                        <div className="mb-4 text-start px-3">
                            <Form.Label className="small fw-bold text-dark">Web Registration Link</Form.Label>
                            <Form.Control 
                                type="text" 
                                readOnly 
                                value={webQrLink} 
                                className="bg-light text-muted border-0" 
                            />
                            <Form.Text className="text-muted" style={{ fontSize: '11px' }}>
                                Guests scan the QR to open this link directly in their browser.
                            </Form.Text>
                        </div>
                    )}

                    {/* The QR Canvas */}
                    <div className="bg-white p-4 rounded-4 d-inline-block mb-4 shadow-sm border">
                        <QRCodeCanvas
                            id="qr-gen"
                            value={activeQrLink} 
                            size={200}
                            level={"H"} // High error correction so it scans even if obscured
                            includeMargin={true}
                        />
                    </div>

                    <Button 
                        variant="primary" 
                        className="w-100 py-3 fw-bold rounded-pill shadow-sm" 
                        onClick={() => {
                            const canvas = document.getElementById("qr-gen");
                            const pngUrl = canvas.toDataURL("image/png").replace("image/png", "image/octet-stream");
                            let downloadLink = document.createElement("a");
                            downloadLink.href = pngUrl;
                            downloadLink.download = `${eventName.replace(/\s+/g, '_')}_${qrType === 'web' ? 'WebApp' : 'WhatsApp'}_QR.png`;
                            document.body.appendChild(downloadLink);
                            downloadLink.click();
                            document.body.removeChild(downloadLink);
                            toast.success(`High-Res ${qrType === 'web' ? 'Web' : 'WhatsApp'} QR Downloaded!`);
                        }}
                    >
                        Download {qrType === 'web' ? 'Web App' : 'WhatsApp'} QR (PNG)
                    </Button>
                </Modal.Body>
            </Modal>
        </Container>
    );
};

export default EventWorkspace;