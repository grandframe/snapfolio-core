import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Form, InputGroup, Button } from 'react-bootstrap';
import { FaAddressBook, FaSearch, FaFileDownload } from 'react-icons/fa';
import toast from 'react-hot-toast';

const MyLeads = () => {
    const [leads, setLeads] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchLeads = async () => {
            const token = localStorage.getItem('snapfolio_token');
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/api/studios/leads`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                
                if (response.ok) {
                    const data = await response.json();
                    setLeads(data);
                } else {
                    toast.error("Failed to load leads.");
                }
            } catch (error) {
                toast.error("Network error while loading leads.");
            } finally {
                setIsLoading(false);
            }
        };

        fetchLeads();
    }, []);

    // Global Search Filter (Searches Name, Number, and Event Name)
    const filteredLeads = leads.filter(lead => {
        const search = searchTerm.toLowerCase();
        return (
            (lead.guest_name && lead.guest_name.toLowerCase().includes(search)) ||
            (lead.whatsapp_number && lead.whatsapp_number.includes(search)) ||
            (lead.event_name && lead.event_name.toLowerCase().includes(search))
        );
    });

    const exportToCSV = () => {
        if (filteredLeads.length === 0) return toast.error("No leads to export.");

        const headers = ["Guest Name", "WhatsApp Number", "Event Attended", "Date Registered"];
        const csvRows = [
            headers.join(','), // Header row
            ...filteredLeads.map(lead => [
                `"${lead.guest_name || 'Unknown'}"`, 
                `"${lead.whatsapp_number}"`, 
                `"${lead.event_name}"`, 
                `"${new Date(lead.created_at).toLocaleDateString()}"`
            ].join(','))
        ];

        const csvString = csvRows.join('\n');
        const blob = new Blob([csvString], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Snapfolio_Leads_${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
        toast.success("CSV Exported successfully!");
    };

    if (isLoading) return <Container className="py-5 text-center">Loading your CRM...</Container>;

    return (
        <Container className="py-5">
            <Row className="mb-4 align-items-end">
                <Col md={6}>
                    <h2 className="fw-bold d-flex align-items-center gap-2">
                        <FaAddressBook className="text-primary" /> My Leads CRM
                    </h2>
                    <p className="text-muted mb-0">Manage and export all guest contacts across all your events.</p>
                </Col>
                <Col md={6} className="text-md-end mt-3 mt-md-0">
                    <Button variant="success" className="fw-bold rounded-pill shadow-sm px-4" onClick={exportToCSV}>
                        <FaFileDownload className="me-2" /> Export to CSV
                    </Button>
                </Col>
            </Row>

            <Card className="event-card border-0 shadow-sm rounded-4 overflow-hidden">
                <div className="bg-light p-3 border-bottom">
                    <InputGroup>
                        <InputGroup.Text className="bg-white border-end-0">
                            <FaSearch className="text-muted" />
                        </InputGroup.Text>
                        <Form.Control 
                            type="text" 
                            placeholder="Search by name, phone, or event..." 
                            className="border-start-0 ps-0"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </InputGroup>
                </div>
                
                <Table hover responsive className="align-middle mb-0">
                    <thead className="table-light">
                        <tr>
                            <th className="ps-4 py-3">Guest Name</th>
                            <th>WhatsApp Number</th>
                            <th>Event Attended</th>
                            <th className="pe-4">Date Registered</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredLeads.length === 0 ? (
                            <tr>
                                <td colSpan="4" className="text-center py-5 text-muted">
                                    No leads found. Tell your guests to register via WhatsApp!
                                </td>
                            </tr>
                        ) : (
                            filteredLeads.map(lead => (
                                <tr key={lead.id}>
                                    <td className="ps-4 fw-bold">{lead.guest_name || 'Guest'}</td>
                                    <td className="font-monospace text-primary">{lead.whatsapp_number}</td>
                                    <td><span className="badge bg-secondary">{lead.event_name}</span></td>
                                    <td className="pe-4 text-muted small">{new Date(lead.created_at).toLocaleDateString()}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </Table>
            </Card>
        </Container>
    );
};

export default MyLeads;