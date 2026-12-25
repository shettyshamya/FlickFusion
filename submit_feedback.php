<?php
// submit_feedback.php
header('Content-Type: application/json');

// Check if data was sent via POST
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // This is where you would process and save data
    
    http_response_code(200); // Set status to 200 OK
    echo json_encode(['status' => 'success', 'message' => 'Data received!']);
} else {
    // This is why you got 405 when the server couldn't execute the script
    http_response_code(405); 
    echo json_encode(['status' => 'error', 'message' => 'Only POST requests are allowed.']);
}
?>