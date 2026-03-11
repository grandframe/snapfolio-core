import React, { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Container, Card, Button, Form, Spinner } from 'react-bootstrap';
import { FaCamera, FaUser, FaCheckCircle, FaArrowRight } from 'react-icons/fa';
import toast from 'react-hot-toast';

const GuestRegistration = () => {
    const { eventId } = useParams();
    const navigate = useNavigate();

    // UI Steps: 1 = Details, 2 = Camera, 3 = Loading
    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState({ name: '', phone: '' });
    const [isProcessing, setIsProcessing] = useState(false);

    // Camera Refs
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const [stream, setStream] = useState(null);

    // Stop the camera completely when they leave the page
    useEffect(() => {
        return () => stopCamera();
    }, []);

    const startCamera = async () => {
        try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user' },
                audio: false
            });
            setStream(mediaStream);
            setStep(2); // Move to step 2 to render the video box
        } catch (err) {
            toast.error("Camera access is required to find your photos.");
        }
    };
    // --- THE NEW FIX: Attach the stream AFTER the video box renders ---
    useEffect(() => {
        if (step === 2 && videoRef.current && stream) {
            videoRef.current.srcObject = stream;
        }
    }, [step, stream]);
    const stopCamera = () => {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            setStream(null);
        }
    };

    const handleCapture = async () => {
        setIsProcessing(true);

        const video = videoRef.current;
        const canvas = canvasRef.current;

        // --- NEW: The Mobile Camera Delay Fix ---
        if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
            setIsProcessing(false);
            return toast.error("Camera is still initializing. Please wait a second and try again!");
        }
        // ----------------------------------------

        // 1. Draw the current video frame onto the hidden canvas
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        // 2. Convert to Base64 String (Highly compressed JPEG)
        const base64Image = canvas.toDataURL('image/jpeg', 0.8);
        stopCamera();

        // 3. Send to our Backend AI Route
        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/register-web`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    eventId: eventId,
                    guestName: formData.name,
                    whatsappNumber: formData.phone,
                    imageB64: base64Image
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success("Face registered successfully!");

            // Instantly redirect them to their personal gallery!
            navigate(`/gallery/${eventId}/${formData.phone}`);

        } catch (err) {
            toast.error(err.message);
            setIsProcessing(false);
            startCamera(); // Let them try taking the photo again
        }
    };

    return (
        <div className="bg-light min-vh-100 d-flex align-items-center justify-content-center py-5 font-sans">
            <Container style={{ maxWidth: '450px' }}>
                <Card className="border-0 shadow-lg rounded-4 overflow-hidden">

                    {/* Header */}
                    <div className="bg-dark text-white text-center py-4 px-3">
                        <FaCamera size={32} className="mb-2 text-primary" />
                        <h4 className="fw-bold mb-0 tracking-tight">AI Photo Check-in</h4>
                        <p className="small text-white-50 mb-0 mt-1">Register to instantly receive your event photos.</p>
                    </div>

                    <Card.Body className="p-4 p-md-5">

                        {/* STEP 1: Details Form */}
                        {step === 1 && (
                            <Form onSubmit={(e) => { e.preventDefault(); startCamera(); }}>
                                <Form.Group className="mb-4">
                                    <Form.Label className="fw-semibold text-muted small text-uppercase tracking-wider">Your Full Name</Form.Label>
                                    <Form.Control
                                        type="text"
                                        required
                                        size="lg"
                                        className="bg-light border-0"
                                        placeholder="e.g. John Doe"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    />
                                </Form.Group>

                                <Form.Group className="mb-4">
                                    <Form.Label className="fw-semibold text-muted small text-uppercase tracking-wider">WhatsApp Number</Form.Label>
                                    <Form.Control
                                        type="tel"
                                        required
                                        size="lg"
                                        className="bg-light border-0"
                                        placeholder="e.g. 919876543210"
                                        value={formData.phone}
                                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                    />
                                    <Form.Text className="text-muted small">
                                        Include your country code. We will never spam you.
                                    </Form.Text>
                                </Form.Group>

                                <Button variant="primary" type="submit" size="lg" className="w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2 mt-4 shadow-sm">
                                    Next Step <FaArrowRight />
                                </Button>
                            </Form>
                        )}

                        {/* STEP 2: The Camera UI */}
                        {(step === 2 || isProcessing) && (
                            <div className="text-center">
                                <h5 className="fw-bold text-dark mb-3">
                                    {isProcessing ? 'Analyzing Facial Vectors...' : 'Position your face in the frame'}
                                </h5>

                                {/* The Live Video Feed */}
                                <div className="position-relative mx-auto rounded-circle overflow-hidden shadow-sm mb-4" style={{ width: '250px', height: '250px', backgroundColor: '#e2e8f0' }}>
                                    {!isProcessing ? (
                                        <video
                                            ref={videoRef}
                                            autoPlay
                                            playsInline
                                            muted
                                            className="w-100 h-100 object-fit-cover"
                                            style={{ transform: 'scaleX(-1)' }} // Mirror the camera for a natural selfie feel
                                        />
                                    ) : (
                                        <div className="w-100 h-100 d-flex flex-column justify-content-center align-items-center bg-dark text-white opacity-75">
                                            <Spinner animation="grow" variant="primary" />
                                        </div>
                                    )}
                                </div>

                                {/* Hidden Canvas for capturing the frame */}
                                <canvas ref={canvasRef} style={{ display: 'none' }} />

                                {!isProcessing ? (
                                    <Button onClick={handleCapture} variant="dark" size="lg" className="w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm">
                                        <FaCamera /> Capture & Map Face
                                    </Button>
                                ) : (
                                    <p className="text-muted small fw-semibold">Please wait a moment. We do not store this image.</p>
                                )}
                            </div>
                        )}
                    </Card.Body>
                </Card>
            </Container>
        </div>
    );
};

export default GuestRegistration;