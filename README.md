# 🎬 FlickFusion: Movie Booking Website

A full-stack web-based movie ticket reservation system engineered to provide a seamless experience for browsing films, filtering titles, selecting showtimes, picking seats in real time, and completing payments.

---

## 📋 Overview

**FlickFusion** adopts a decoupled three-tier Client-Server architecture built with core **HTML5, CSS, and Vanilla JavaScript** on the frontend and a **Node.js + MySQL** backend. It solves seat concurrency and double-booking challenges by tracking seat availability per movie and screening time, using atomic MySQL database transactions (`START TRANSACTION` / `COMMIT` / `ROLLBACK`) for bookings and cancellations.

---

## ✨ Key Features

* **Movie Listing & Live Search:** Dynamic movie cards displaying ratings and posters (`index.html`), paired with real-time JavaScript search filtering.
* **Showtime Selection:** Dynamic time-slot rendering (`timings.html`) passing movie title, ticket price, and selected screening time via URL parameters.
* **Interactive Seat Map:** Visual seat grid (`booking.html`) distinguishing between **Available**, **Selected**, and **Occupied** seats per movie and showtime, with live total price calculation.
* **Sign-In & Auto-Registration:** Single-step authentication (`/api/signin`) that logs in existing users or automatically creates a new account if the username is unique.
* **Transactional Integrity:** Atomic MySQL transactions ensure bookings (`/api/book`) and cancellations (`/api/cancel`) update both `bookings` and `occupied_seats` tables cleanly without race conditions.
* **Razorpay Payment Integration:** Generates Razorpay orders (`/api/create-razorpay-order`), tracks `PENDING` vs. `PAID` booking states, and verifies payment signatures (`/api/verify-payment`).

---

## 🛠️ Tech Stack

* **Frontend:** HTML5, CSS3, Vanilla JavaScript (Fetch API, `localStorage`)
* **Backend:** Node.js (Native `http` module, `url`, `querystring`)
* **Database:** MySQL (`mysql` driver)
* **Payment Gateway:** Razorpay Test Mode API

---

## 🗄️ Database Schema

The MySQL database (`flickfusion_db`) consists of 3 relational tables:

1. **`users`** — Stores user credentials (`id`, `username`, `password`).
2. **`bookings`** — Stores reservation headers (`id`, `user_name`, `movie_title`, `screening_time`, `seats_booked`, `total_amount`, `booking_date`, `status`).
3. **`occupied_seats`** — Tracks individual booked seats (`id`, `booking_id_fk`, `movie_title`, `screening_time`, `seat_index`) linked to `bookings` via a foreign key.

---

## 🚀 Getting Started

### Prerequisites

* [Node.js](https://nodejs.org "Node.js official download") (v16 or higher)
* [MySQL Server](https://mysql.com "MySQL Community Downloads") (or XAMPP / phpMyAdmin)
* A [Razorpay](https://razorpay.com "Razorpay Developer Dashboard") account (Test Mode API keys)

### Installation & Setup

1. **Clone the repository**
   ```bash
   git clone <your-repository-url>
   cd flickfusion
   ```

2. **Install dependencies**
   ```bash
   npm install mysql razorpay
   ```

3. **Set up the MySQL Database**
   Open MySQL or phpMyAdmin and execute the following SQL statements:
   ```sql
   CREATE DATABASE flickfusion_db;
   USE flickfusion_db;

   CREATE TABLE users (
       id INT AUTO_INCREMENT PRIMARY KEY,
       username VARCHAR(100) UNIQUE NOT NULL,
       password VARCHAR(255) NOT NULL
   );

   CREATE TABLE bookings (
       id INT AUTO_INCREMENT PRIMARY KEY,
       user_name VARCHAR(100) NOT NULL,
       movie_title VARCHAR(150) NOT NULL,
       screening_time VARCHAR(50) NOT NULL,
       seats_booked INT NOT NULL,
       total_amount DECIMAL(10, 2) NOT NULL,
       booking_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   );

   CREATE TABLE occupied_seats (
       id INT AUTO_INCREMENT PRIMARY KEY,
       booking_id_fk INT NOT NULL,
       movie_title VARCHAR(150) NOT NULL,
       screening_time VARCHAR(50) NOT NULL,
       seat_index INT NOT NULL,
       FOREIGN KEY (booking_id_fk) REFERENCES bookings(id) ON DELETE CASCADE
   );
   ```

4. **Configure Database & Razorpay Credentials**
   Update `db_connect.js` and `server.js` with your local MySQL credentials and Razorpay Test API keys:
   ```javascript
   // db_connect.js
   const mysql = require('mysql');
   const connection = mysql.createConnection({
       host: 'localhost',
       user: 'root',
       password: '',
       database: 'flickfusion_db'
   });
   ```

5. **Run the Application**
   * Start the backend API server:
     ```bash
     node server.js
     ```
   * Serve the frontend files (e.g., via VS Code Live Server on `http://127.0.0`).

---

## 📂 Project Structure

```text
├── index.html          # Homepage with movie catalog & live search
├── signin.html         # User sign-in / auto-registration page
├── timings.html        # Screening time-slot selection page
├── booking.html        # Interactive seat map & price calculator
├── payment.html        # Razorpay payment checkout page
├── confirmation.html   # Booking receipt & cancellation page
├── style.css           # Application styling
├── db_connect.js       # MySQL database connection module
└── server.js           # Node.js HTTP server & REST API endpoints
```

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/signin` | Authenticates existing users or auto-registers new usernames |
| `POST` | `/api/book` | Atomically inserts booking record and occupied seat indices |
| `POST` | `/api/cancel` | Rolls back/deletes the user's latest booking and frees occupied seats |
| `POST` | `/api/create-razorpay-order` | Creates a Razorpay order ID for pending bookings |
| `POST` | `/api/verify-payment` | Verifies Razorpay signature and marks booking as `PAID` |

---

## 🔮 Future Scope

* **User Booking History:** Dedicated profile view to list past and upcoming reservations.
* **Admin Dashboard:** Interface for theatre staff to manage movie listings, view seat occupancy, and handle refunds.
* **WebSockets Integration:** Real-time seat lock broadcasting across concurrent users viewing the same screening.

---

