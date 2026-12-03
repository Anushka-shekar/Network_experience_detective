# Network Experience Detective

Phase 1 is a small React dashboard and Express API for measuring the total elapsed time of one HTTP GET request to a website or API endpoint.

This phase does not measure DNS resolution time, ping, packet loss, or individual network hops. The response time is measured by the backend around the Axios HTTP request.

## Requirements

- Node.js 18 or newer
- npm

## Install

Open a terminal in the project root, then install the backend and frontend dependencies:

```bash
cd backend
npm install
cd ../frontend
npm install