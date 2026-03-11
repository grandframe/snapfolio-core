import React from 'react';
import { Navbar, Nav, Container, Button, NavDropdown } from 'react-bootstrap';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { FaCameraRetro, FaAddressBook, FaWallet, FaCog, FaSignOutAlt, FaShieldAlt, FaUserCircle, FaHome } from 'react-icons/fa';

const NavigationBar = ({ studio, setStudio }) => {
    const navigate = useNavigate();
    const location = useLocation();

    const handleLogout = () => {
        localStorage.removeItem('snapfolio_token');
        localStorage.removeItem('snapfolio_studio');
        setStudio(null);
        navigate('/auth');
    };

    // Helper function to highlight the page the user is currently on
    const isActive = (path) => location.pathname === path ? 'active-nav-link text-primary fw-bold' : 'text-muted fw-semibold';

    return (
        <Navbar bg="white" expand="lg" sticky="top" className="shadow-sm py-3 mb-4" style={{ zIndex: 1000 }}>
            <Container>
                {/* BRAND LOGO */}
                <Navbar.Brand as={Link} to="/" className="d-flex align-items-center gap-2 fw-bold fs-4 text-dark">
                    <FaCameraRetro className="text-primary" /> Snapfolio
                </Navbar.Brand>
                
                <Navbar.Toggle aria-controls="basic-navbar-nav" className="border-0 shadow-none" />
                
                <Navbar.Collapse id="basic-navbar-nav">
                    {/* LEFT NAV - Core Workspace Features */}
                    <Nav className="me-auto gap-2 ps-lg-4 mt-3 mt-lg-0">
                        <Nav.Link as={Link} to="/" className={`px-3 py-2 rounded-pill transition-all ${isActive('/')}`}>
                            <FaHome className="me-2 mb-1" /> Dashboard
                        </Nav.Link>
                        <Nav.Link as={Link} to="/leads" className={`px-3 py-2 rounded-pill transition-all ${isActive('/leads')}`}>
                            <FaAddressBook className="me-2 mb-1" /> My Leads
                        </Nav.Link>
                    </Nav>

                    {/* RIGHT NAV - Account, Wallet & Settings */}
                    <Nav className="align-items-lg-center gap-3 mt-4 mt-lg-0 border-top border-lg-0 pt-3 pt-lg-0">
                        
                        {/* The God Mode Button - ONLY visible to ADMINs */}
                        {studio?.role === 'ADMIN' && (
                            <Button as={Link} to="/admin" variant="danger" size="sm" className="rounded-pill fw-bold d-flex align-items-center gap-2 px-3">
                                <FaShieldAlt /> Admin Center
                            </Button>
                        )}

                        {/* Always-Visible Wallet Balance */}
                        <Button as={Link} to="/wallet" variant="light" className="rounded-pill border shadow-sm fw-bold d-flex align-items-center gap-2 px-3 text-dark custom-wallet-btn">
                            <FaWallet className="text-warning" /> 
                            {studio?.event_credits || 0} CR
                        </Button>

                        <div className="d-none d-lg-block border-end h-50 mx-1"></div>

                        {/* Professional User Profile Dropdown */}
                        <NavDropdown 
                            title={
                                <span className="fw-bold text-dark d-inline-flex align-items-center gap-2">
                                    <FaUserCircle size={24} className="text-muted" />
                                    {studio?.studio_name || 'My Studio'}
                                </span>
                            } 
                            id="user-dropdown" 
                            align="end"
                            className="user-dropdown-custom d-none d-lg-block"
                        >
                            <NavDropdown.Item as={Link} to="/settings" className="fw-semibold text-muted py-2 dropdown-item-custom">
                                <FaCog className="me-2" /> Settings & Security
                            </NavDropdown.Item>
                            <NavDropdown.Divider />
                            <NavDropdown.Item onClick={handleLogout} className="fw-semibold text-danger py-2 dropdown-item-custom">
                                <FaSignOutAlt className="me-2" /> Sign Out
                            </NavDropdown.Item>
                        </NavDropdown>

                        {/* Mobile-only menu items (Dropdowns are clunky on phones) */}
                        <Nav.Link as={Link} to="/settings" className="d-lg-none text-muted fw-bold px-3">
                            <FaCog className="me-2 mb-1" /> Settings
                        </Nav.Link>
                        <Nav.Link onClick={handleLogout} className="d-lg-none text-danger fw-bold px-3">
                            <FaSignOutAlt className="me-2 mb-1" /> Sign Out
                        </Nav.Link>

                    </Nav>
                </Navbar.Collapse>
            </Container>

            {/* Custom CSS to give it that polished SaaS feeling */}
            <style dangerouslySetInnerHTML={{__html: `
                .transition-all {
                    transition: all 0.2s ease;
                }
                .active-nav-link {
                    background-color: rgba(13, 110, 253, 0.08); /* Soft primary color background */
                }
                .nav-link:hover:not(.active-nav-link) {
                    background-color: #f8f9fa;
                    color: #212529 !important;
                }
                .custom-wallet-btn:hover {
                    background-color: #f8f9fa;
                    transform: translateY(-1px);
                }
                /* Hide the default Bootstrap dropdown arrow for a cleaner look */
                .user-dropdown-custom .dropdown-toggle::after {
                    display: none;
                }
                .dropdown-menu {
                    border: none;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.08);
                    border-radius: 12px;
                    padding: 0.5rem;
                    margin-top: 15px;
                }
                .dropdown-item-custom {
                    border-radius: 8px;
                    transition: all 0.2s;
                }
                .dropdown-item-custom:hover {
                    background-color: #f8f9fa;
                }
            `}} />
        </Navbar>
    );
};

export default NavigationBar;