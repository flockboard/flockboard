# Onboarding

parcelpost is a shipment tracking backend with two services: the API and the worker.

## Setup

    npm install
    cp .env.example .env
    npm run start:api   # http://localhost:3000

## Tests

Run `npm run test:unit`.

## Data

Tables: customers, shipments, tracking_events. The worker retries failed jobs up to 5 times.
