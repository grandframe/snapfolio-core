import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Container, Button, Spinner, Modal, Form } from 'react-bootstrap';
import { FaCheck, FaLock, FaPaperPlane, FaUnlock, FaFilter, FaChevronLeft, FaChevronRight, FaTimes } from 'react-icons/fa';
import toast from 'react-hot-toast';

const ClientProofing = () => {
    const { id } = useParams();
    const [event, setEvent] = useState(null);
    const [photos, setPhotos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    
    // UI & UX States
    const [showSubmitModal, setShowSubmitModal] = useState(false);
    const [showUnlockModal, setShowUnlockModal] = useState(false);
    const [unlockReason, setUnlockReason] = useState('');
    const [filterSelected, setFilterSelected] = useState(false);
    const [previewPhoto, setPreviewPhoto] = useState(null);

    useEffect(() => {
        fetchProofingData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const fetchProofingData = async () => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/proofing/${id}`);
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to load gallery');
            setEvent(data.event);
            setPhotos(data.photos);
        } catch (err) { 
            setError(err.message); 
        } finally { 
            setLoading(false); 
        }
    };

    const handleToggleSelection = async (photoId, isCurrentlySelected, e) => {
        // Prevent the click from accidentally opening/closing the lightbox
        if (e) {
            e.preventDefault();
            e.stopPropagation(); 
        }

        // SECURITY: If the gallery is locked, tell the user WHY it's not clicking!
        if (event.proofing_status !== 'open') {
            toast.error("Gallery is locked! Please request an unlock to make changes.", { style: { background: '#1a1a1a', color: '#fff' }});
            return;
        }
        
        // Calculate the new boolean state
        const newStatus = !isCurrentlySelected;

        // 1. Optimistic UI Update (Instant Visual Feedback)
        setPhotos(prevPhotos => prevPhotos.map(p => p.id === photoId ? { ...p, is_proof_selected: newStatus } : p));
        if (previewPhoto && previewPhoto.id === photoId) {
            setPreviewPhoto(prev => ({...prev, is_proof_selected: newStatus}));
        }

        // 2. Background Server Save
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/proofing/${id}/toggle`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ photoId })
            });
            if (!res.ok) throw new Error('Failed to save');
        } catch (err) {
            toast.error("Network error. Selection not saved.");
            // Revert on failure
            setPhotos(prevPhotos => prevPhotos.map(p => p.id === photoId ? { ...p, is_proof_selected: isCurrentlySelected } : p));
            if (previewPhoto && previewPhoto.id === photoId) {
                setPreviewPhoto(prev => ({...prev, is_proof_selected: isCurrentlySelected}));
            }
        }
    };

    const handleSubmitSelection = async () => {
        setShowSubmitModal(false);
        const toastId = toast.loading('Locking your gallery...', { style: { background: '#1a1a1a', color: '#fff' }});
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/proofing/${id}/submit`, { method: 'POST' });
            if (!res.ok) throw new Error('Submission failed');
            toast.success('Gallery securely submitted.', { id: toastId });
            setEvent(prev => ({ ...prev, proofing_status: 'submitted' }));
            setFilterSelected(false); 
            setPreviewPhoto(null); // Close lightbox if open
        } catch (err) { toast.error('Could not submit selection.', { id: toastId }); }
    };

    const handleRequestUnlock = async () => {
        if (!unlockReason.trim()) return toast.error("Please provide a reason.");
        setShowUnlockModal(false);
        const toastId = toast.loading('Contacting studio...', { style: { background: '#1a1a1a', color: '#fff' }});
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/proofing/${id}/unlock`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason: unlockReason })
            });
            if (!res.ok) throw new Error('Request failed');
            toast.success('Unlock request sent.', { id: toastId });
            setEvent(prev => ({ ...prev, proofing_status: 'unlock_requested' }));
            setUnlockReason('');
        } catch (err) { toast.error('Could not send request.', { id: toastId }); }
    };

    // Slider Logic
    const displayPhotos = filterSelected ? photos.filter(p => p.is_proof_selected) : photos;
    const currentIndex = previewPhoto ? displayPhotos.findIndex(p => p.id === previewPhoto.id) : -1;

    const handleNext = (e) => {
        if (e) e.stopPropagation();
        if (currentIndex < displayPhotos.length - 1) setPreviewPhoto(displayPhotos[currentIndex + 1]);
    };
    const handlePrev = (e) => {
        if (e) e.stopPropagation();
        if (currentIndex > 0) setPreviewPhoto(displayPhotos[currentIndex - 1]);
    };

    // Keyboard Shortcuts
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!previewPhoto) return;
            if (e.key === 'ArrowRight') handleNext();
            if (e.key === 'ArrowLeft') handlePrev();
            if (e.key === 'Escape') setPreviewPhoto(null);
            if (e.key === ' ' && event.proofing_status === 'open') {
                e.preventDefault();
                handleToggleSelection(previewPhoto.id, previewPhoto.is_proof_selected);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [previewPhoto, displayPhotos, currentIndex, event]);

    const getImageUrl = (photo) => photo.web_url || photo.drive_url || photo.url;

    if (loading) return <Container className="vh-100 d-flex flex-column justify-content-center align-items-center bg-cinematic"><Spinner animation="grow" variant="light" /><p className="text-white-50 mt-3 font-monospace tracking-widest text-uppercase small">Initializing Workspace</p></Container>;
    if (error) return <Container className="vh-100 d-flex justify-content-center align-items-center bg-cinematic"><div className="glass-panel p-5 rounded-4 text-center"><FaLock size={48} className="text-danger mb-3"/><h4 className="text-white fw-bold">Access Denied</h4><p className="text-white-50">{error}</p></div></Container>;

    const selectedCount = photos.filter(p => p.is_proof_selected).length;
    const isLocked = event.proofing_status === 'submitted' || event.proofing_status === 'unlock_requested';
    const brandColor = event.brand_color || '#3b82f6'; 

    return (
        <div className="bg-cinematic min-vh-100 font-sans" style={{ paddingBottom: '140px' }}>
            <style dangerouslySetInnerHTML={{__html: `
                :root { --brand-color: ${brandColor}; --brand-glow: ${brandColor}80; }
                .bg-cinematic { background-color: #0a0a0c; color: #ffffff; }
                .tracking-widest { letter-spacing: 0.2em; }
                
                .glass-panel { background: rgba(20, 20, 25, 0.65); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); border: 1px solid rgba(255, 255, 255, 0.08); }
                .glass-nav { background: rgba(10, 10, 12, 0.75); backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); border-bottom: 1px solid rgba(255, 255, 255, 0.05); }

                .photo-wrapper { position: relative; border-radius: 8px; overflow: hidden; aspect-ratio: 1/1; cursor: pointer; transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1); background: #1a1a1a; }
                .photo-wrapper img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.7s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.5s ease; }
                .photo-wrapper:hover img { transform: scale(1.04); }
                
                .photo-wrapper.selected { transform: scale(0.92); border-radius: 16px; box-shadow: 0 0 0 2px var(--brand-color), 0 20px 40px rgba(0,0,0,0.8); }
                .photo-wrapper.selected img { opacity: 0.85; }

                .indicator-ring {
                    position: absolute; top: 12px; right: 12px; width: 28px; height: 28px; border-radius: 50%;
                    border: 1.5px solid rgba(255,255,255,0.4); background: rgba(0,0,0,0.2); backdrop-filter: blur(4px);
                    transition: all 0.3s ease; display: flex; align-items: center; justify-content: center; z-index: 10;
                }
                .photo-wrapper.selected .indicator-ring { background: var(--brand-color); border-color: var(--brand-color); box-shadow: 0 0 15px var(--brand-glow); transform: scale(1.1); }
                .indicator-icon { opacity: 0; transform: scale(0.5); transition: all 0.3s ease; color: #fff; font-size: 12px; }
                .photo-wrapper.selected .indicator-icon { opacity: 1; transform: scale(1); }

                .premium-fab {
                    position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%); z-index: 1050; width: calc(100% - 30px); max-width: 600px;
                    border-radius: 100px; padding: 8px 8px 8px 24px; display: flex; align-items: center; justify-content: space-between;
                    box-shadow: 0 20px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.1);
                }
                
                .btn-brand { background: var(--brand-color); color: #fff; border: none; transition: all 0.3s ease; }
                .btn-brand:hover:not(:disabled) { filter: brightness(1.1); box-shadow: 0 0 20px var(--brand-glow); transform: translateY(-1px); }
                
                .lightbox-nav { color: rgba(255,255,255,0.5); transition: all 0.3s ease; text-decoration: none; }
                .lightbox-nav:hover:not(:disabled) { color: #fff; transform: scale(1.1); }
            `}} />

            {/* HEADER */}
            <div className="glass-nav sticky-top py-3 px-3 px-md-5 d-flex justify-content-between align-items-center z-3">
                <div>
                    <h5 className="fw-bold mb-0 tracking-widest text-uppercase" style={{ fontSize: '0.9rem', color: brandColor }}>{event.studio_name || 'Studio Gallery'}</h5>
                    <p className="text-white-50 small mb-0 font-serif fst-italic">{event.name}</p>
                </div>
                {isLocked ? (
                    <div className="d-flex align-items-center gap-2 text-white-50 px-3 py-1 rounded-pill" style={{ background: 'rgba(255,255,255,0.05)' }}>
                        <FaLock size={12} /> <span className="small tracking-widest text-uppercase" style={{ fontSize: '0.7rem' }}>Locked</span>
                    </div>
                ) : (
                    <div className="d-flex align-items-center gap-2 text-white px-3 py-1 rounded-pill" style={{ background: 'rgba(255,255,255,0.1)' }}>
                        <div className="rounded-circle" style={{ width: '8px', height: '8px', background: brandColor, boxShadow: `0 0 8px ${brandColor}` }}></div>
                        <span className="small tracking-widest text-uppercase" style={{ fontSize: '0.7rem' }}>Live Session</span>
                    </div>
                )}
            </div>

            {/* LOCK WARNING */}
            {event.proofing_status === 'submitted' && (
                <div className="bg-success bg-opacity-10 py-3 text-center border-bottom border-success border-opacity-25">
                    <p className="text-success small tracking-widest text-uppercase mb-0">Selection Sent Successfully</p>
                    <Button variant="link" className="text-white small p-0 mt-1" onClick={() => setShowUnlockModal(true)}>Request Changes</Button>
                </div>
            )}

            {/* CINEMATIC GRID */}
            <Container fluid className="px-2 px-md-4 py-4">
                {filterSelected && displayPhotos.length === 0 && (
                    <div className="text-center py-5 my-5">
                        <p className="text-white-50 tracking-widest text-uppercase">No selections yet</p>
                        <Button variant="outline-light" className="rounded-pill px-4 mt-3" onClick={() => setFilterSelected(false)}>Return to Gallery</Button>
                    </div>
                )}

                <div className="row g-1 g-md-2 row-cols-3 row-cols-md-4 row-cols-lg-5 row-cols-xl-6">
                    {displayPhotos.map(photo => {
                        const isSelected = photo.is_proof_selected;
                        return (
                            <div key={photo.id} className="col">
                                <div 
                                    className={`photo-wrapper ${isSelected ? 'selected' : ''}`}
                                    style={{ opacity: isLocked && !isSelected ? 0.3 : 1 }}
                                    onClick={() => setPreviewPhoto(photo)}
                                >
                                    <img src={getImageUrl(photo)} alt="Proof" loading="lazy" />
                                    
                                    {/* The Clickable Checkmark Circle */}
                                    <div 
                                        className="indicator-ring"
                                        onClick={(e) => handleToggleSelection(photo.id, isSelected, e)}
                                        style={{ cursor: isLocked ? 'default' : 'pointer' }}
                                    >
                                        <FaCheck className="indicator-icon" />
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </Container>

            {/* FULLSCREEN LIGHTBOX */}
            {previewPhoto && currentIndex !== -1 && (
                <div className="position-fixed top-0 start-0 w-100 h-100 bg-cinematic d-flex flex-column" style={{ zIndex: 1100 }}>
                    
                    {/* Top Controls */}
                    <div className="w-100 p-3 p-md-4 d-flex justify-content-between align-items-center position-absolute top-0 start-0 z-3" style={{ background: 'linear-gradient(to bottom, rgba(10,10,12,0.8), transparent)' }}>
                        <span className="text-white font-monospace tracking-widest text-uppercase small">
                            {currentIndex + 1} <span className="text-white-50">/ {displayPhotos.length}</span>
                        </span>
                        <Button variant="link" className="text-white p-0 opacity-75 hover-opacity-100 border-0" onClick={() => setPreviewPhoto(null)}>
                            <FaTimes size={28} />
                        </Button>
                    </div>

                    {/* Image & Navigation */}
                    <div className="flex-grow-1 d-flex justify-content-between align-items-center px-1 px-md-5 w-100 h-100" onClick={() => setPreviewPhoto(null)}>
                        <Button variant="link" className="lightbox-nav p-2 p-md-4 border-0" onClick={handlePrev} disabled={currentIndex === 0}>
                            <FaChevronLeft size={32} />
                        </Button>
                        
                        <div className="h-100 d-flex justify-content-center align-items-center flex-grow-1 p-2 p-md-4">
                            <img 
                                src={getImageUrl(previewPhoto)} 
                                alt="Preview" 
                                className="img-fluid"
                                style={{ maxHeight: '75vh', maxWidth: '100%', objectFit: 'contain', filter: 'drop-shadow(0 20px 40px rgba(0,0,0,0.5))' }}
                                onClick={(e) => e.stopPropagation()} 
                            />
                        </div>

                        <Button variant="link" className="lightbox-nav p-2 p-md-4 border-0" onClick={handleNext} disabled={currentIndex === displayPhotos.length - 1}>
                            <FaChevronRight size={32} />
                        </Button>
                    </div>

                    {/* Bottom Selection Bar */}
                    {!isLocked && (
                        <div className="position-absolute bottom-0 start-0 w-100 p-4 pb-5 p-md-5 d-flex justify-content-center" style={{ background: 'linear-gradient(to top, rgba(10,10,12,0.9), transparent)', pointerEvents: 'none' }}>
                            <Button 
                                className={`rounded-pill fw-bold shadow-lg px-4 px-md-5 py-3 d-flex align-items-center gap-3 transition-all ${previewPhoto.is_proof_selected ? 'btn-brand' : 'glass-panel text-white'}`}
                                onClick={(e) => handleToggleSelection(previewPhoto.id, previewPhoto.is_proof_selected, e)}
                                style={{ pointerEvents: 'auto' }}
                            >
                                <div className={`indicator-ring position-relative top-0 right-0 ${previewPhoto.is_proof_selected ? 'bg-white border-white text-dark' : ''}`} style={{ width: '24px', height: '24px', transform: 'none', boxShadow: 'none' }}>
                                    <FaCheck className={`indicator-icon ${previewPhoto.is_proof_selected ? 'text-dark opacity-100 transform-none' : ''}`} style={{ transform: previewPhoto.is_proof_selected ? 'scale(1)' : 'scale(0)' }}/>
                                </div>
                                {previewPhoto.is_proof_selected ? 'Selected for Delivery' : 'Select Image'}
                            </Button>
                        </div>
                    )}
                </div>
            )}

            {/* PREMIUM FLOATING ACTION BAR */}
            {event.proofing_status === 'open' && (
                <div className="glass-panel premium-fab">
                    <div className="d-flex align-items-center gap-3 gap-md-4">
                        <div>
                            <div className="text-white fs-4 fw-bold lh-1">{selectedCount}</div>
                            <div className="text-white-50 tracking-widest text-uppercase" style={{ fontSize: '0.6rem' }}>Selected</div>
                        </div>
                        
                        <div className="vr bg-white opacity-25" style={{ height: '30px' }}></div>
                        
                        <Button 
                            variant="link"
                            className="text-decoration-none p-0 d-flex flex-column align-items-start border-0"
                            style={{ color: filterSelected ? brandColor : 'rgba(255,255,255,0.7)' }}
                            onClick={() => setFilterSelected(!filterSelected)}
                        >
                            <div className="d-flex align-items-center gap-2">
                                <FaFilter size={12} />
                                <span className="tracking-widest text-uppercase fw-bold" style={{ fontSize: '0.7rem' }}>Review</span>
                            </div>
                        </Button>
                    </div>

                    <Button 
                        className="btn-brand rounded-pill px-4 py-2 d-flex align-items-center gap-2 fw-bold"
                        onClick={() => setShowSubmitModal(true)}
                        disabled={selectedCount === 0}
                    >
                        Send <FaPaperPlane size={12} />
                    </Button>
                </div>
            )}

            {/* SUBMIT MODAL */}
            <Modal show={showSubmitModal} onHide={() => setShowSubmitModal(false)} centered contentClassName="bg-cinematic border border-secondary border-opacity-25 rounded-4 shadow-lg">
                <Modal.Body className="text-center p-5">
                    <div className="rounded-circle d-inline-flex p-4 mb-4" style={{ background: `radial-gradient(circle, ${brandColor}40 0%, transparent 70%)` }}>
                        <FaPaperPlane size={32} style={{ color: brandColor }} />
                    </div>
                    <h4 className="text-white fw-bold mb-3">Finalize Selection</h4>
                    <p className="text-white-50 mb-4 px-3">
                        You have curated <strong>{selectedCount}</strong> images. Submitting will lock the session and notify the studio.
                    </p>
                    <div className="d-flex gap-3 w-100">
                        <Button variant="outline-light" className="w-50 rounded-pill" onClick={() => setShowSubmitModal(false)}>Cancel</Button>
                        <Button className="btn-brand w-50 rounded-pill" onClick={handleSubmitSelection}>Confirm</Button>
                    </div>
                </Modal.Body>
            </Modal>

            {/* UNLOCK MODAL */}
            <Modal show={showUnlockModal} onHide={() => setShowUnlockModal(false)} centered contentClassName="bg-cinematic border border-secondary border-opacity-25 rounded-4 shadow-lg">
                <Modal.Body className="p-5">
                    <h5 className="text-white fw-bold mb-4 d-flex align-items-center gap-3">
                        <FaUnlock className="text-warning"/> Request Access
                    </h5>
                    <p className="text-white-50 small mb-4">Request a temporary unlock from the studio to modify your selections.</p>
                    <Form.Group className="mb-4">
                        <Form.Control 
                            as="textarea" 
                            rows={3} 
                            className="bg-dark text-white border-secondary border-opacity-25 shadow-none"
                            placeholder="Briefly explain what needs changing..." 
                            value={unlockReason} 
                            onChange={(e) => setUnlockReason(e.target.value)} 
                        />
                    </Form.Group>
                    <div className="d-flex gap-3 justify-content-end">
                        <Button variant="link" className="text-white-50 text-decoration-none border-0" onClick={() => setShowUnlockModal(false)}>Cancel</Button>
                        <Button className="btn-brand rounded-pill px-4" onClick={handleRequestUnlock}>Send Request</Button>
                    </div>
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default ClientProofing;