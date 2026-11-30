# NRJ Marketplace

**🇬🇧 English** | [🇫🇷 Français](README.fr.md)

NRJ Marketplace is a web marketplace focused on bringing products from China, France, and Turkey to customers in Congo-Brazzaville.

**Live application:** https://nrj-marketplace.vercel.app

The project combines a customer-facing product catalogue with a dedicated administration area, Supabase-backed services, and an installable Progressive Web App (PWA).

## Features

### Customer experience
- Product catalogue with categories, subcategories, filters, sorting, and pagination
- Product details, image galleries, variants, and recommendations
- Text, voice, and image-based product search
- Shopping cart and favorites, with local persistence and optional synchronization
- Customer accounts and order-related views
- WhatsApp-based ordering
- Customer-to-admin chat, with an AI fallback for product questions
- Responsive interface with light and dark themes

### Administration
- Dedicated admin page with authentication
- Product creation, editing, deletion, and variant management
- Product-import workflow with AI-assisted extraction and classification
- Pricing preparation in XAF, including configurable logistics, duties, fees, margin, and rounding
- Product media workflow using Cloudinary
- Customer chat inbox and conversation controls
- Catalogue and operational statistics

### Platform
- Installable PWA with a web app manifest and Service Worker
- Offline support and managed caching for application assets and product images
- Supabase Auth, PostgreSQL, Realtime, and Edge Functions
- Optional synchronization of cart and favorites with Supabase
- Google Drive and Notion synchronization scripts
- Vercel deployment, including a product Open Graph endpoint

> **Payments note:** Payment-related code and server functions are present, including OpenPay / mobile-money paths. Real payment UI is disabled by default and depends on deployment configuration and backend setup. Do not assume that live payments are enabled in a given environment.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | Vite 8, HTML, CSS, JavaScript ES modules |
| Backend services | Supabase (Auth, PostgreSQL, Realtime, Edge Functions) |
| AI services | Gemini through the Supabase `chat-ai` function and product-import functions |
| Media | Cloudinary product-import media workflow |
| Deployment | Vercel |
| PWA | Web App Manifest, Service Worker, Cache API |
| Testing | Node.js test runner and Playwright-based end-to-end tests |

## Repository structure

The frontend is organized into small feature-oriented modules. The public and admin pages use separate JavaScript entry points.

```text
.
├── index.html                  # Public catalogue
├── admin.html                  # Admin interface
├── vite.config.js              # Vite multi-page build configuration
├── vercel.json                 # Vercel routing
├── package.json
├── public/
│   ├── manifest.webmanifest
│   ├── sw.js                   # Service Worker
│   └── icons and install assets
├── src/
│   ├── css/                    # Base, layout, components, themes
│   └── js/
│       ├── core/               # Configuration and shared state
│       ├── api/                # Backend and product-import API
│       ├── features/           # App, catalogue, admin, chat, product, search
│       ├── services/           # Cart, checkout, payments, sync, search, DB
│       ├── utils/              # Shared utilities
│       ├── main.js             # Public entry point
│       └── admin-main.js       # Admin entry point
├── api/
│   └── og-product.js           # Product Open Graph endpoint
├── supabase/
│   └── functions/              # Chat, orders, payments, product import
├── scripts/                    # Checks, audits, reports, sync utilities
├── test/                       # Unit and integration-oriented tests
└── tests/
    └── e2e/                    # Playwright end-to-end tests
```

## Requirements

- Node.js with a version supported by the installed Vite release
- npm
- A Supabase project for backend features
- Environment configuration for any optional external integrations you enable

Never commit private API keys, service-role credentials, or other secrets. Configure secrets in the appropriate local environment or hosting platform.

## Getting started

Clone the repository and install dependencies:

```bash
git clone https://github.com/Nejb00/nrj-marketplace.git
cd nrj-marketplace
npm install
```

Start the development server:

```bash
npm run dev
```

Vite prints the local development URL in the terminal.

## Available commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the public and admin application for production |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Node.js test suite |
| `npm run test:smoke` | Smoke-test the built application through Vite Preview |
| `npm run check:syntax` | Check JavaScript syntax across the repository |
| `npm run check:business` | Check business invariants |
| `npm run check:migrations` | Check migration drift |
| `npm run check:integrity` | Check data integrity |
| `npm run check:cross` | Check cross-system integrity |
| `npm run check:security` | Run repository security checks |
| `npm run check:rls` | Run Row Level Security audit tests |
| `npm run sync` | Run the Google Drive synchronization script |

Additional focused audit and reporting scripts are available in `package.json` and `scripts/`.

For a smoke test, build the application first:

```bash
npm run build
npm run test:smoke
```

## Build and deployment

Create a production build:

```bash
npm run build
```

Vite builds both `index.html` and `admin.html` as separate entry points into `dist/`. The Supabase client is split into a dedicated vendor chunk. The build also generates a precache manifest used by the Service Worker.

The repository includes Vercel configuration for the product route:

- `/p/:id` is rewritten to `/api/og-product?id=:id`.

Deploy the repository through the configured Vercel project. Verify the required environment variables, Supabase functions, database migrations, and external integration secrets in the target environment before considering a deployment production-ready.

## Supabase functions

The repository currently includes functions for:

- Customer chat AI
- Order creation
- OpenPay payment initiation and callbacks / webhooks
- Product-import analysis, classification, pricing, media upload, publishing, and recovery

Function deployment and secret configuration are managed in the Supabase project. Review each function's source and accompanying README/configuration before deploying changes.

## Development notes

- The public catalogue and admin interface are separate Vite entry points.
- Shared frontend code is grouped by feature and service rather than concentrated in one large entry file.
- Cart and favorites use local persistence, with optional Supabase synchronization.
- The Service Worker manages application-shell, asset, search, and image caches. Cache behavior should be tested when changing offline functionality.
- Payment UI is gated by environment configuration. Backend authorization and provider configuration remain authoritative.
- The repository contains automated tests and operational audit scripts; run the relevant checks when changing business logic, payments, security, migrations, or synchronization.

## Contributing

1. Create a dedicated branch for your change.
2. Keep changes focused and avoid committing secrets or generated build output.
3. Run the relevant tests and checks.
4. Open a pull request with a summary, validation results, and any deployment or migration notes.

---

For project-specific questions or issues, use the repository's GitHub Issues and Pull Requests.
