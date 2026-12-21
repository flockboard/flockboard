# parcelpost

Shipment tracking backend for small couriers: customers create shipments, we generate
shipping labels, record tracking events and notify customers through webhooks.

## Getting started

    npm install
    cp .env.example .env
    npm run start:api      # http://localhost:3000

## Running tests

    npm run test:unit

## Services

- `src/api`: public REST API (shipments, tracking, webhook subscriptions)
- `src/worker`: background jobs (label generation, webhook delivery)

## Data

Main tables: `customers`, `shipments`, `tracking_events`. See `db/schema.sql`.
