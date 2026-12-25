// server.js (Complete Razorpay Integration)

const http = require('http');
const mysql = require('mysql');
const url = require('url');
const querystring = require('querystring');
const dbConfig = require('./db_connect');

// New Razorpay and Crypto dependencies
const crypto = require('crypto');
const Razorpay = require('razorpay'); 

const PORT = 3000;

// --- Razorpay Key Configuration ---
// !! IMPORTANT: REPLACE 'YOUR_RAZORPAY_SECRET' with your actual Key Secret !!
const RAZORPAY_KEY_ID = "rzp_test_RgL5RXFRNpc7mw"; 
const RAZORPAY_SECRET = "ytkw1QOS6YgbM6YmpWPLVcI2"; 

const razorpayInstance = new Razorpay({
  key_id: RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_SECRET,
});


const queryPromise = (connection, sql, values) => {
    return new Promise((resolve, reject) => {
        connection.query(sql, values, (err, results) => {
            if (err) return reject(err);
            resolve(results);
        });
    });
};


function sendResponse(res, statusCode, data) {
    res.writeHead(statusCode, { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With' 
    });
    res.end(JSON.stringify(data));
}

// Helper Function to parse both JSON (for payment routes) and querystring (for existing routes)
function parseBody(req, body) {
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
        try {
            return JSON.parse(body);
        } catch (e) {
            console.error("JSON parsing failed:", e);
            return {};
        }
    }
    // Default to querystring for form-encoded data (used by signin, book, and cancel)
    return querystring.parse(body);
}


// --- 1. SIGN IN Handler ---
async function handleSignIn(data, res, connection) {
    const { username, password } = data;

    if (!username || !password) {
        return sendResponse(res, 400, { status: 'error', message: 'Username and password are required.' });
    }

    try {
        const sqlCheck = 'SELECT * FROM users WHERE username = ?';
        const results = await queryPromise(connection, sqlCheck, [username]);
        
        if (results.length > 0) {
            if (results[0].password === password) {
                sendResponse(res, 200, { status: 'success', message: 'Sign-in successful.' });
            } else {
                sendResponse(res, 401, { status: 'error', message: 'Invalid username or password.' });
            }
        } else {
            const insertSql = 'INSERT INTO users (username, password) VALUES (?, ?)';
            const result = await queryPromise(connection, insertSql, [username, password]);
            
            sendResponse(res, 200, { 
                status: 'success', 
                message: 'New user created and signed in successfully.', 
                user_id: result.insertId 
            });
        }
    } catch (error) {
        console.error('Authentication/DB Error:', error);
        sendResponse(res, 500, { status: 'error', message: 'Server error during authentication/registration.' });
    }
}


// --- 2. BOOKING Handler ---
async function handleBooking(data, res, connection) {

    const { user, movie, screening_time, seats_count, total, seats_indices } = data;
    
    if (!screening_time || !user) {
        return sendResponse(res, 400, { status: 'error', message: 'Screening time and user are required for booking.' });
    }
    
    let seatIndicesArray;
    try {
        seatIndicesArray = Array.isArray(seats_indices) ? seats_indices : JSON.parse(seats_indices);
    } catch (e) {
        return sendResponse(res, 400, { status: 'error', message: 'Invalid seats_indices format.' });
    }
    
    try {
        await queryPromise(connection, 'START TRANSACTION');

        const sqlBooking = 'INSERT INTO bookings (user_name, movie_title, screening_time, seats_booked, total_amount, payment_status, booking_date) VALUES (?, ?, ?, ?, ?, "PENDING", NOW())';
        const bookingResult = await queryPromise(connection, sqlBooking, [user, movie, screening_time, seats_count, total]);
        const lastBookingId = bookingResult.insertId;

        if (seatIndicesArray && seatIndicesArray.length > 0) {
           
            const seatValues = seatIndicesArray.map(index => [lastBookingId, movie, screening_time, parseInt(index)]);
            const sqlSeats = 'INSERT INTO occupied_seats (booking_id_fk, movie_title, screening_time, seat_index) VALUES ?';
            await queryPromise(connection, sqlSeats, [seatValues]);
        }

        await queryPromise(connection, 'COMMIT');
        
        sendResponse(res, 200, { 
            status: 'success', 
            message: 'Booking saved and pending payment.', 
            booking_id: lastBookingId 
        });

    } catch (error) {
        await queryPromise(connection, 'ROLLBACK');
        console.error('Booking DB Error:', error);
        sendResponse(res, 500, { status: 'error', message:` Booking failed: ${error.message}` });
    }
}


// --- 3. CREATE RAZORPAY ORDER Handler ---
async function handleCreateRazorpayOrder(data, res, connection) {
    try {
        const { amount, booking_id } = data;
        const amountInPaise = Math.round(parseFloat(amount) * 100);

        if (!amountInPaise || amountInPaise < 100 || !booking_id) {
            return sendResponse(res, 400, { message: 'Invalid amount or missing booking ID.' });
        }

        const options = {
            amount: amountInPaise, 
            currency: 'INR',
            receipt: booking_id.toString(), 
            payment_capture: 1 
        };

        const order = await razorpayInstance.orders.create(options);

        const sqlUpdate = 'UPDATE bookings SET razorpay_order_id = ? WHERE id = ? AND payment_status = "PENDING"';
        await queryPromise(connection, sqlUpdate, [order.id, booking_id]);

        sendResponse(res, 200, {
            order_id: order.id,
            currency: order.currency,
            amount: order.amount 
        });

    } catch (error) {
        console.error("Razorpay Order Creation Error:", error);
        sendResponse(res, 500, { status: 'error', message: 'Failed to create Razorpay order.' });
    }
}


// --- 4. VERIFY PAYMENT Handler ---
async function handleVerifyPayment(data, res, connection) {
    const { 
        razorpay_order_id, 
        razorpay_payment_id, 
        razorpay_signature 
    } = data;

    try {
        const sqlFind = 'SELECT id FROM bookings WHERE razorpay_order_id = ?';
        const findResult = await queryPromise(connection, sqlFind, [razorpay_order_id]);

        if (findResult.length === 0) {
             return sendResponse(res, 404, { verified: false, message: 'Order not found internally.' });
        }
        const internalBookingId = findResult[0].id;

        const shasum = crypto.createHmac('sha256', RAZORPAY_SECRET);
        shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
        const digest = shasum.digest('hex');

        if (digest === razorpay_signature) {
            const sqlUpdate = 'UPDATE bookings SET payment_status = "PAID" WHERE id = ?';
            await queryPromise(connection, sqlUpdate, [internalBookingId]);

            sendResponse(res, 200, { verified: true, message: 'Payment verified and booking confirmed!' });
        } else {
            const sqlUpdate = 'UPDATE bookings SET payment_status = "VERIFICATION_FAILED" WHERE id = ?';
            await queryPromise(connection, sqlUpdate, [internalBookingId]);

            sendResponse(res, 400, { verified: false, message: 'Signature verification failed.' });
        }
    } catch (error) {
        console.error("Verification Error:", error);
        sendResponse(res, 500, { verified: false, message: 'Server error during verification.' });
    }
}


// --- 5. CANCELLATION Handler (FIXED to cancel regardless of payment status) ---
async function handleCancellation(data, res, connection) {

    // IMPORTANT: Data must now include movie, user, and time from frontend fix.
    const { movie, user, time } = data; 
    
    // ⚠ CRITICAL LOGGING: Check what the server is receiving
    console.log('Cancellation Data Received:', data);

    if (!movie || !user || !time) {
        return sendResponse(res, 400, { status: 'error', message: `Missing user, movie, or time details for cancellation. Received: ${JSON.stringify(data)} `});
    }

    try {
        await queryPromise(connection, 'START TRANSACTION');
 
        // 🔥 FIX: Find the LATEST booking regardless of payment status
        const sqlFind = 'SELECT id, payment_status FROM bookings WHERE user_name = ? AND movie_title = ? AND screening_time = ? ORDER BY id DESC LIMIT 1';
        const findResult = await queryPromise(connection, sqlFind, [user, movie, time]);

        if (findResult.length === 0) {
            await queryPromise(connection, 'ROLLBACK');
            return sendResponse(res, 404, { status: 'error', message: 'No active booking found to cancel.' });
        }

        const bookingIdToCancel = findResult[0].id;
        const paymentStatus = findResult[0].payment_status; 

        // 1. Delete associated occupied seats (releases the seats)
        const sqlDeleteSeats = 'DELETE FROM occupied_seats WHERE booking_id_fk = ?';
        await queryPromise(connection, sqlDeleteSeats, [bookingIdToCancel]);

        // 2. Delete the booking record
        const sqlDeleteBooking = 'DELETE FROM bookings WHERE id = ?';
        const bookingResult = await queryPromise(connection, sqlDeleteBooking, [bookingIdToCancel]);
        
        if (bookingResult.affectedRows === 0) {
             throw new Error("Booking record not found for deletion.");
        }

        await queryPromise(connection, 'COMMIT');
        sendResponse(res, 200, { status: 'success', message:` Booking (ID: ${bookingIdToCancel}, Status: ${paymentStatus}) successfully cancelled.` });

    } catch (error) {
        await queryPromise(connection, 'ROLLBACK');
        console.error('Cancellation DB Error:', error);
        sendResponse(res, 500, { status: 'error', message:` Cancellation failed due to server error: ${error.message}` });
    }
}


// --- Main Server Setup ---
const server = http.createServer(async (req, res) => {
    const reqUrl = url.parse(req.url, true);
    
    let connection;
    try {
        connection = mysql.createConnection(dbConfig);
        await connection.connect();
    } catch (e) {
        console.error("DB Connection Error:", e);
        return sendResponse(res, 500, { status: 'error', message: 'Database connection failed.' });
    }
    
    // OPTIONS handler for CORS preflight
    if (req.method === 'OPTIONS') {
        sendResponse(res, 200, {});
        return connection.end();
    }

    if (req.method === 'POST' || req.method === 'DELETE') {
        
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });

        req.on('end', async () => {
            const postData = parseBody(req, body); // Use unified parser
            
            if (reqUrl.pathname === '/api/signin' && req.method === 'POST') {
                await handleSignIn(postData, res, connection);
            } else if (reqUrl.pathname === '/api/book' && req.method === 'POST') {
                await handleBooking(postData, res, connection);
            } else if (reqUrl.pathname === '/api/create-razorpay-order' && req.method === 'POST') {
                await handleCreateRazorpayOrder(postData, res, connection);
            } else if (reqUrl.pathname === '/api/verify-payment' && req.method === 'POST') {
                await handleVerifyPayment(postData, res, connection);
            } else if (reqUrl.pathname === '/api/cancel' && req.method === 'DELETE') {
                await handleCancellation(postData, res, connection);
            } else {
                sendResponse(res, 404, { status: 'error', message: 'Endpoint Not Found' });
            }
            connection.end();
        });
    } else {
        sendResponse(res, 404, { status: 'error', message: 'Endpoint Not Found' });
        connection.end();
    }
});

server.listen(PORT, () => {
    console.log(`Node.js server running on http://localhost:${PORT}`);
    console.log(`Available Endpoints: /api/signin, /api/book, /api/create-razorpay-order, /api/verify-payment, /api/cancel`);
});