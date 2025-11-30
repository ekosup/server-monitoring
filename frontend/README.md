# Frontend Modular Structure

Frontend telah di-refaktor menjadi struktur modular dengan proper build tooling.

## Dependencies

- **Alpine.js** - Reactive framework
- **Lucide** - Icon library
- **TailwindCSS** - Utility CSS framework

Semua dependencies di-bundle secara lokal tanpa CDN.

## Struktur Folder

```
frontend/
├── package.json              # Frontend dependencies
├── tailwind.config.js        # Tailwind configuration
│
├── dist/                     # Output build (di-serve oleh Bun)
│   ├── index.html            # Built HTML (hasil build)
│   └── styles.css            # Built Tailwind CSS
│
└── src/                      # Source code modular
    ├── css/
    │   └── input.css         # Tailwind input + custom styles
    │
    ├── js/
    │   ├── bundle.js         # Entry point (Alpine + Lucide init)
    │   ├── state.js          # Initial state & form defaults
    │   ├── api.js            # All API calls centralized
    │   ├── utils.js          # Helper functions
    │   ├── app.js            # Main Alpine.js app entry
    │   └── actions/
    │       ├── server-actions.js      # Server CRUD operations
    │       ├── jump-server-actions.js # Jump server operations
    │       └── docker-actions.js      # Docker container management
    │
    └── templates/
        ├── sidebar.html        # Sidebar component
        ├── server-item.html    # Server list item
        ├── toast.html          # Toast notification
        └── modals/
            ├── add-server-modal.html
            ├── edit-server-modal.html
            ├── add-jump-server-modal.html
            ├── server-info-modal.html
            ├── container-logs-modal.html
            ├── container-stats-modal.html
            ├── docker-images-modal.html
            └── production-confirm-modal.html
```

## Setup

Install dependencies frontend:

```bash
cd frontend && bun install
# atau dari root:
bun install  # akan trigger postinstall
```

## Build

Untuk build frontend dari source modular:

```bash
bun run build:frontend
```

Build process:

1. Bundle JS (Alpine + Lucide + app modules) dengan Bun bundler
2. Build Tailwind CSS dengan minification
3. Gabungkan semua ke single `frontend/dist/index.html`

## Development Workflow

1. Edit file di `frontend/src/`
2. Run `bun run build:frontend`
3. Refresh browser

Untuk watch mode (CSS only):

```bash
cd frontend && bun run watch:css
```

## Keuntungan Struktur Modular

1. **Separation of Concerns**

   - CSS terpisah dari JS dan HTML
   - API calls terpusat di satu file
   - State management terpisah

2. **Reusability**

   - Modal templates bisa di-reuse
   - Utility functions tersentralisasi
   - Actions bisa di-extend

3. **Maintainability**

   - File lebih kecil dan fokus
   - Mudah mencari kode
   - Mudah untuk testing

4. **No Build Tools Required**
   - Tetap simple dengan Bun
   - Tidak perlu Vite/Webpack
   - Build script sederhana dengan TypeScript

## Menambah Komponen Baru

### Modal Baru

1. Buat file di `templates/modals/`
2. Ikuti pattern yang ada
3. Build ulang

### Action Baru

1. Buat file di `js/actions/`
2. Export function yang menerima context
3. Import dan gunakan di `app.js`

### CSS Baru

1. Tambah file di `css/`
2. Otomatis ter-include saat build
